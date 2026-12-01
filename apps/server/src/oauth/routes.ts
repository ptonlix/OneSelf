import type { SourceGrant } from "@oneself/domain";
import type { Hono } from "hono";

import { isRecord, parseGrants, rateLimited, sendError, sendJson } from "../app/json.ts";
import type { Runtime } from "../app/runtime.ts";
import { oauthErrorPage } from "./page.ts";
import { allowRedirect, registrationError, registrationMetadata } from "./redirect.ts";

export function mountOauth(app: Hono, runtime: Runtime): void {
  app.post("/oauth/device/auth", async (c) => {
    if (!(await runtime.allow("device", runtime.clientAddress(c.req.raw)))) {
      return rateLimited();
    }
    return runtime.oauthRequest(c.req.raw, "/device/auth");
  });
  app.post("/oauth/token", async (c) => runtime.oauthRequest(c.req.raw, "/token"));
  app.post("/oauth/register", async (c) => {
    if (!(await runtime.allow("register", runtime.clientAddress(c.req.raw)))) {
      return rateLimited();
    }
    const text = await c.req.raw.clone().text();
    let parsed: unknown;
    try {
      parsed = text.trim() === "" ? {} : (JSON.parse(text) as unknown);
    } catch {
      return sendError("invalid", "client metadata is invalid");
    }
    if (!isRecord(parsed)) {
      return sendError("invalid", "client metadata is invalid");
    }
    const message = registrationError(parsed);
    if (message !== null) {
      return sendError("invalid", message);
    }
    const request = new Request(c.req.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(registrationMetadata(parsed)),
    });
    return runtime.oauthRequest(request, "/reg");
  });
  app.get("/oauth/authorize", (c) => showAuthorize(c.req.raw, runtime));
  app.post("/oauth/authorize", async (c) => {
    const type = c.req.header("content-type") ?? "";
    if (type.includes("application/json")) {
      return jsonAuthorize(c.req.raw, runtime);
    }
    return submitAuthorize(c.req.raw, runtime);
  });
}

async function showAuthorize(request: Request, runtime: Runtime): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const local = localAuthorizeQuery(query, runtime.origin);
  if (local !== null) {
    return html(oauthErrorPage(local), 400);
  }
  const actor = await runtime.authenticate(request);
  const next = `/oauth/authorize?${queryString(query)}`;
  if (actor.credential.kind !== "owner") {
    return redirect(`/admin/login?next=${encodeURIComponent(next)}`);
  }
  if (
    !(await runtime.oauthClientAllows(
      query.get("client_id") ?? "",
      query.get("redirect_uri") ?? "",
    ))
  ) {
    return html(oauthErrorPage("redirect uri is not allowed"), 400);
  }
  if (actor.mustChangePassword) {
    return redirect(`/admin/password?next=${encodeURIComponent(next)}`);
  }
  return redirect(await approveLocation(runtime, query));
}

async function submitAuthorize(request: Request, runtime: Runtime): Promise<Response> {
  if (request.headers.get("origin") !== runtime.origin) {
    return html(oauthErrorPage("origin is not allowed"), 403);
  }
  const query = new URL(request.url).searchParams;
  const local = localAuthorizeQuery(query, runtime.origin);
  if (local !== null) {
    return html(oauthErrorPage(local), 400);
  }
  const form = new URLSearchParams(await request.text());
  if (form.has("new_password")) {
    const actor = await runtime.authenticate(request);
    if (actor.credential.kind !== "owner" || actor.sessionId === null) {
      return html(oauthErrorPage("authentication required"), 401);
    }
    if (
      !(await runtime.oauthClientAllows(
        query.get("client_id") ?? "",
        query.get("redirect_uri") ?? "",
      ))
    ) {
      return html(oauthErrorPage("redirect uri is not allowed"), 400);
    }
    const changed = await runtime.changePassword(actor, form.get("new_password") ?? "");
    if (!changed.ok) {
      return html(oauthErrorPage(changed.message), changed.error === "unauthorized" ? 401 : 400);
    }
    return redirect(await approveLocation(runtime, query));
  }
  const actor = await runtime.authenticate(request);
  if (actor.credential.kind !== "owner" || actor.sessionId === null) {
    return html(oauthErrorPage("authentication required"), 401);
  }
  if (
    !(await runtime.oauthClientAllows(
      query.get("client_id") ?? "",
      query.get("redirect_uri") ?? "",
    ))
  ) {
    return html(oauthErrorPage("redirect uri is not allowed"), 400);
  }
  const label = (form.get("label") ?? "").trim();
  if (label.length === 0 || label.length > 80) {
    return html(oauthErrorPage("label is invalid"), 400);
  }
  const unrestricted = form.get("unrestricted_data") === "true";
  const known = new Set(await sourceIds(runtime, actor));
  const sources = grantsFromForm(form, known);
  if (!unrestricted && sources === null) {
    return html(oauthErrorPage("grant is invalid"), 400);
  }
  const issued = await runtime.issueBrowserAuthCode(actor, {
    challenge: query.get("code_challenge") ?? "",
    method: query.get("code_challenge_method") ?? "",
    siteWrite: form.get("site_write") === "true",
    unrestrictedData: unrestricted,
    sources: sources ?? [],
    label,
    clientId: query.get("client_id") ?? "",
    redirectUri: query.get("redirect_uri") ?? "",
  });
  if (!issued.ok) {
    return html(oauthErrorPage(issued.message), issued.error === "unauthorized" ? 401 : 400);
  }
  const target = new URL(query.get("redirect_uri") ?? "");
  target.searchParams.set("code", issued.value.code);
  const state = query.get("state");
  if (state !== null) {
    target.searchParams.set("state", state);
  }
  return new Response(null, {
    status: 302,
    headers: { location: target.toString(), "cache-control": "no-store" },
  });
}

async function jsonAuthorize(request: Request, runtime: Runtime): Promise<Response> {
  if (!runtime.oauthAuthorizationCode) {
    return sendError("not_found", "authorization code is not enabled");
  }
  const actor = await runtime.authenticate(request);
  const body = await readBody(request);
  if (
    !isRecord(body) ||
    typeof body.code_challenge !== "string" ||
    typeof body.code_challenge_method !== "string"
  ) {
    return sendError("invalid", "pkce challenge is required");
  }
  const sources = parseGrants(body.sources ?? []);
  if (sources === null || typeof body.site_write !== "boolean") {
    return sendError("invalid", "grant is invalid");
  }
  const issued = await runtime.issueAuthCode(actor, {
    challenge: body.code_challenge,
    method: body.code_challenge_method,
    siteWrite: body.site_write,
    sources,
  });
  if (!issued.ok) {
    return sendError(issued.error, issued.message);
  }
  return sendJson({ code: issued.value.code });
}

function localAuthorizeQuery(query: URLSearchParams, origin: string): string | null {
  const redirectUri = query.get("redirect_uri") ?? "";
  const resource = query.get("resource");
  if (query.get("response_type") !== "code") {
    return "response type is not supported";
  }
  if (!allowRedirect(redirectUri)) {
    return "redirect uri is not allowed";
  }
  if (query.get("code_challenge_method") !== "S256" || (query.get("code_challenge") ?? "") === "") {
    return "pkce challenge is required";
  }
  if (resource !== null && resource !== `${origin}/mcp`) {
    return "resource is invalid";
  }
  return null;
}

async function sourceIds(
  runtime: Runtime,
  actor: Parameters<Runtime["sourcesList"]>[0],
): Promise<string[]> {
  if (actor.credential.kind !== "owner") {
    return [];
  }
  const listed = await runtime.sourcesList(actor);
  if (!listed.ok) {
    return [];
  }
  return listed.value.sources.map((source) => source.id);
}

function grantsFromForm(form: URLSearchParams, known: ReadonlySet<string>): SourceGrant[] | null {
  const grants = new Map<string, SourceGrant>();
  for (const id of form.getAll("read")) {
    if (!known.has(id)) {
      return null;
    }
    grants.set(id, { id, read: true, write: false, visibility: false });
  }
  for (const name of ["write", "visibility"] as const) {
    for (const id of form.getAll(name)) {
      if (!known.has(id)) {
        return null;
      }
      const current = grants.get(id) ?? { id, read: false, write: false, visibility: false };
      grants.set(id, { ...current, [name]: true });
    }
  }
  return [...grants.values()];
}

function queryString(query: URLSearchParams): string {
  return query.toString();
}

async function approveLocation(runtime: Runtime, query: URLSearchParams): Promise<string> {
  const params = new URLSearchParams(query);
  const name = await runtime.oauthClientName(params.get("client_id") ?? "");
  if (name !== null) {
    params.set("client_name", name);
  }
  return `/admin/oauth/approve?${params.toString()}`;
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { location, "cache-control": "no-store" },
  });
}

function html(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === "") {
    return {};
  }
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    return JSON.parse(text) as unknown;
  }
  const params = new URLSearchParams(text);
  const body: Record<string, unknown> = {};
  for (const [key, value] of params) {
    body[key] = value;
  }
  if (typeof body.sources === "string") {
    body.sources = JSON.parse(body.sources) as unknown;
  }
  if (body.site_write === "true") {
    body.site_write = true;
  }
  if (body.site_write === "false") {
    body.site_write = false;
  }
  return body;
}
