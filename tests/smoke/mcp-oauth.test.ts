import { createHash, randomBytes } from "node:crypto";

import { expect, it } from "vitest";

import { boot, ORIGIN, readJson } from "./support.js";

it("lets an MCP client log in with authorization code and PKCE", async () => {
  const server = await boot();
  const anonymous = await server.request("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  expect(anonymous.status).toBe(401);
  expect((await readJson(anonymous)).error).toBe("unauthorized");
  expect(anonymous.headers.get("www-authenticate")).toBe(
    `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`,
  );
  const metadata = await readJson(
    await server.request("/.well-known/oauth-protected-resource", {
      headers: { host: "evil.example" },
    }),
  );
  expect(metadata).toEqual({
    resource: `${ORIGIN}/mcp`,
    authorization_servers: [ORIGIN],
    bearer_methods_supported: ["header"],
  });

  const redirectUri = "http://127.0.0.1:9876/callback";
  const registered = await server.request("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({
      client_name: "test",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      sector_identifier_uri: "https://client.example/sector.json",
      jwks_uri: "https://client.example/jwks",
    }),
  });
  expect(registered.status, await registered.clone().text()).toBe(201);
  const client = await readJson(registered);
  const clientId = client.client_id;
  expect(typeof clientId).toBe("string");
  expect(client.token_endpoint_auth_method).toBe("none");
  expect(client.client_secret).toBeUndefined();
  expect(client.sector_identifier_uri).toBeUndefined();
  expect(client.jwks_uri).toBeUndefined();

  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: String(clientId),
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "xyz",
    resource: `${ORIGIN}/mcp`,
  });
  const anonymousGet = await server.request(`/oauth/authorize?${query.toString()}`, {
    redirect: "manual",
  });
  expect(anonymousGet.status).toBe(302);
  const loginNext = anonymousGet.headers.get("location") ?? "";
  expect(loginNext.startsWith("/admin/login?next=")).toBe(true);
  const authorizePath = decodeURIComponent(
    new URL(loginNext, ORIGIN).searchParams.get("next") ?? "",
  );
  expect(authorizePath.startsWith("/oauth/authorize?")).toBe(true);
  expect(new URL(authorizePath, ORIGIN).searchParams.get("client_id")).toBe(clientId);

  const loginPage = await server.request(loginNext);
  expect(loginPage.status).toBe(200);
  expect(loginPage.headers.get("content-type") ?? "").toContain("text/html");

  const login = await server.request("/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ login: "owner", password: "initial-password" }),
  });
  expect(login.status, await login.clone().text()).toBe(200);
  const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  expect(cookie).toContain("oneself_session=");
  const beforeChange = await server.request(authorizePath, {
    headers: { cookie },
    redirect: "manual",
  });
  expect(beforeChange.status).toBe(302);
  const passwordNext = beforeChange.headers.get("location") ?? "";
  expect(passwordNext.startsWith("/admin/password?next=")).toBe(true);
  expect(decodeURIComponent(new URL(passwordNext, ORIGIN).searchParams.get("next") ?? "")).toBe(
    authorizePath,
  );
  const refused = await server.request(`/oauth/authorize?${query.toString()}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: ORIGIN,
      cookie,
    },
    body: new URLSearchParams({ label: "laptop", unrestricted_data: "true" }),
  });
  expect(refused.status).toBe(400);
  expect(await refused.text()).toContain("password change required");
  const changed = await server.request("/admin/password", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, cookie },
    body: JSON.stringify({ password: "new-password" }),
  });
  expect(changed.status, await changed.clone().text()).toBe(200);
  const afterChange = await server.request(authorizePath, {
    headers: { cookie },
    redirect: "manual",
  });
  expect(afterChange.status).toBe(302);
  const approveLocation = afterChange.headers.get("location") ?? "";
  expect(approveLocation.startsWith("/admin/oauth/approve?")).toBe(true);
  const approveQuery = new URL(approveLocation, ORIGIN).searchParams;
  expect(approveQuery.get("client_id")).toBe(clientId);
  expect(approveQuery.get("redirect_uri")).toBe(redirectUri);
  expect(approveQuery.get("code_challenge")).toBe(challenge);
  expect(approveQuery.get("state")).toBe("xyz");
  expect(approveQuery.get("client_name")).toBe("test");
  const approved = await server.request(`/oauth/authorize?${query.toString()}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: ORIGIN,
      cookie,
    },
    body: new URLSearchParams({ label: "laptop", unrestricted_data: "true" }),
  });
  expect(approved.status, await approved.clone().text()).toBe(302);
  const location = new URL(approved.headers.get("location") ?? "");
  expect(location.origin + location.pathname).toBe(redirectUri);
  expect(location.searchParams.get("state")).toBe("xyz");
  const code = location.searchParams.get("code");
  expect(code).toBeTruthy();

  const token = await readJson(
    await server.request("/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code ?? "",
        redirect_uri: redirectUri,
        client_id: String(clientId),
        code_verifier: verifier,
        resource: `${ORIGIN}/mcp`,
      }),
    }),
  );
  expect(typeof token.access_token).toBe("string");
  expect(token.expires_in).toBe(15 * 60);
  const authed = await server.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${String(token.access_token)}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "test", version: "0" },
      },
    }),
  });
  expect(authed.status, await authed.clone().text()).toBe(200);

  const badVerifier = randomBytes(32).toString("base64url");
  const badChallenge = createHash("sha256").update(badVerifier).digest("base64url");
  const badQuery = new URLSearchParams(query);
  badQuery.set("code_challenge", badChallenge);
  const badApproved = await server.request(`/oauth/authorize?${badQuery.toString()}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: ORIGIN,
      cookie,
    },
    body: new URLSearchParams({ label: "laptop", unrestricted_data: "true" }),
  });
  expect(badApproved.status, await badApproved.clone().text()).toBe(302);
  const badCode = new URL(badApproved.headers.get("location") ?? "").searchParams.get("code");
  const badToken = await server.request("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: badCode ?? "",
      redirect_uri: redirectUri,
      client_id: String(clientId),
      code_verifier: badVerifier,
      resource: "https://evil.example/mcp",
    }),
  });
  expect(badToken.status).toBe(400);
  expect((await readJson(badToken)).error).toBe("invalid_target");

  const grants = server.runtime.oauthGrants();
  const clients = server.runtime.oauthClients();
  expect(clients.some((item) => item.clientId === clientId)).toBe(true);
  const refresh = String(token.refresh_token);
  await server.close();
  const restarted = await boot({ seedGrants: grants, seedClients: clients });
  const refreshed = await readJson(
    await restarted.request("/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refresh,
        client_id: String(clientId),
        resource: `${ORIGIN}/mcp`,
      }),
    }),
  );
  expect(typeof refreshed.access_token).toBe("string");
  await restarted.close();
});

it("registers a native public client and does not share the device rate limit", async () => {
  const server = await boot();
  const missing = await server.request("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ redirect_uris: ["https://client.example/callback"] }),
  });
  expect(missing.status).toBe(400);
  expect((await readJson(missing)).message).toBe("client must be public");

  const native = await server.request("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      redirect_uris: ["cursor://anysphere.cursor-mcp/oauth/callback"],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      jwks_uri: "https://client.example/jwks",
    }),
  });
  expect(native.status, await native.clone().text()).toBe(201);
  const client = await readJson(native);
  expect(client.application_type).toBe("native");
  expect(client.token_endpoint_auth_method).toBe("none");
  expect(client.client_secret).toBeUndefined();
  expect(client.jwks_uri).toBeUndefined();

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const device = await server.request("/oauth/device/auth", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(device.status).toBe(200);
  }
  const blocked = await server.request("/oauth/device/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  expect(blocked.status).toBe(429);
  const still = await server.request("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      redirect_uris: ["https://client.example/callback"],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(still.status, await still.clone().text()).toBe(201);
  await server.close();
});

it("accepts an https client metadata document without using the public network", async () => {
  const clientId = "https://client.example/oauth/client.json";
  const redirectUri = "https://client.example/callback";
  const original = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
    if (url === clientId) {
      return new Response(
        JSON.stringify({
          client_id: clientId,
          redirect_uris: [redirectUri],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        }),
        {
          status: 200,
          headers: { "content-type": "application/json", "cache-control": "max-age=60" },
        },
      );
    }
    return original(input, init);
  };
  const server = await boot();
  try {
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: "challenge",
      code_challenge_method: "S256",
    });
    let metadataFetches = 0;
    let failMetadata = true;
    const guarded = globalThis.fetch;
    globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      if (url === clientId) {
        metadataFetches += 1;
        if (failMetadata) {
          return new Response("unavailable", { status: 503 });
        }
      }
      return guarded(input, init);
    };
    const anonymous = await server.request(`/oauth/authorize?${query.toString()}`, {
      redirect: "manual",
    });
    expect(anonymous.status).toBe(302);
    expect(anonymous.headers.get("location") ?? "").toContain("/admin/login?next=");
    expect(metadataFetches).toBe(0);
    failMetadata = false;

    const login = await server.request("/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ login: "owner", password: "initial-password" }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
    const allowed = await server.request(`/oauth/authorize?${query.toString()}`, {
      headers: { cookie },
      redirect: "manual",
    });
    expect(allowed.status).toBe(302);
    expect(allowed.headers.get("location") ?? "").toContain("/admin/password?next=");
    expect(metadataFetches).toBeGreaterThan(0);

    query.set("redirect_uri", "https://client.example/other");
    const rejected = await server.request(`/oauth/authorize?${query.toString()}`, {
      headers: { cookie },
      redirect: "manual",
    });
    expect(rejected.status).toBe(400);
    expect(await rejected.text()).toContain("redirect uri is not allowed");
  } finally {
    globalThis.fetch = original;
    await server.close();
  }
});
