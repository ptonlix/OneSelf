import { createHash } from "node:crypto";

import { expect, it } from "vitest";

import { boot, mcpToolNames, ORIGIN, owner } from "./support.js";

const headers = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

let authCookie = "";

it("serves the oneself skill through the MCP skills extension", async () => {
  const server = await boot();
  authCookie = await owner(server);
  const init = await rpc(server, "initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  const capabilities = init.capabilities as {
    resources?: { listChanged?: boolean };
    extensions?: Record<string, { directoryRead?: boolean }>;
  };
  expect(capabilities.resources).toBeDefined();
  expect(capabilities.resources?.listChanged).not.toBe(true);
  expect(capabilities.extensions?.["io.modelcontextprotocol/skills"]).toEqual({});

  const listed = await rpc(server, "skills/list", {});
  const skills = listed.skills as ListedSkill[];
  expect(listed.resultType).toBe("complete");
  expect(listed.cacheScope).toBe("public");
  expect(listed.ttlMs).toEqual(expect.any(Number));
  expect(listed.ttlMs as number).toBeGreaterThan(0);
  expect(skills.map((skill) => skill.uri)).toEqual(["skill://oneself/SKILL.md"]);
  expect(skills[0]?.frontmatter.compatibility).toBe("OneSelf PCP。");
  expect(skills[0]?.frontmatter.metadata).toEqual({
    author: "oneself",
    version: "6",
    oneself_origin: ORIGIN,
  });

  const omitted = await post(server, "skills/list", undefined, true);
  expect(omitted.status).toBe(200);
  expect(omitted.error).toBeUndefined();
  expect(omitted.result?.resultType).toBe("complete");

  const got = await rpc(server, "skills/get", { uri: "skill://oneself/SKILL.md" });
  const skill = got.skill as ListedSkill;
  expect(skill.uri).toEqual(skills[0]?.uri);
  expect(skill.frontmatter).toEqual(skills[0]?.frontmatter);
  expect(skill.resources).toEqual(skills[0]?.resources);

  for (const resource of skills[0]?.resources ?? []) {
    const path = resource.uri.slice("skill://oneself/".length);
    const httpText = await (
      await server.request(`/skills/oneself/${path}`, { headers: { host: "evil.example" } })
    ).text();
    const read = await rpc(server, "resources/read", { uri: resource.uri });
    const content = (read.contents as { text?: string; mimeType?: string }[])[0];
    expect(content?.mimeType).toBe("text/markdown");
    expect(content?.text).toBe(httpText);
    expect(Buffer.byteLength(content?.text ?? "")).toBe(resource.size);
    expect(resource.digest).toBe(
      `sha256:${createHash("sha256")
        .update(content?.text ?? "")
        .digest("hex")}`,
    );
    if (path === "SKILL.md") {
      expect(content?.text).toContain(`oneself_origin: "${ORIGIN}"`);
    } else {
      expect(content?.text).not.toContain(ORIGIN);
    }
  }

  const malformed: { method: string; params?: Record<string, unknown>; omitParams?: boolean }[] = [
    { method: "skills/get", omitParams: true },
    { method: "skills/get", params: {} },
    { method: "skills/get", params: { uri: 1 } },
    { method: "skills/get", params: { uri: null } },
    { method: "skills/list", params: { cursor: 1 } },
    { method: "skills/list", params: { cursor: null } },
    { method: "skills/list", params: { cursor: "next" } },
    { method: "skills/get", params: { uri: "skill://other/SKILL.md" } },
  ];
  for (const call of malformed) {
    const error = await rpcError(server, call.method, call.params, call.omitParams === true);
    expect(error.code).toBe(-32602);
    expect(JSON.stringify(error)).not.toContain("ZodError");
  }
  const directory = await rpcError(server, "resources/directory/read", {
    uri: "skill://oneself",
  });
  expect(directory.code).toBe(-32601);

  const names = await mcpToolNames(server, { cookie: authCookie });
  expect(names).toContain("list_skills");
  expect(names).toContain("get_skill");
});

type ListedSkill = {
  uri: string;
  frontmatter: {
    compatibility?: string;
    metadata?: { author?: string; version?: string; oneself_origin?: string };
  };
  resources: { uri: string; digest: string; size: number }[];
};

async function rpc(
  server: Awaited<ReturnType<typeof boot>>,
  method: string,
  params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const body = await post(server, method, params, false);
  expect(body.status).toBe(200);
  expect(body.error).toBeUndefined();
  return body.result ?? {};
}

async function rpcError(
  server: Awaited<ReturnType<typeof boot>>,
  method: string,
  params: Record<string, unknown> | undefined,
  omitParams = false,
): Promise<{ code?: number; message?: string }> {
  const body = await post(server, method, params, omitParams);
  return body.error ?? {};
}

async function post(
  server: Awaited<ReturnType<typeof boot>>,
  method: string,
  params: Record<string, unknown> | undefined,
  omitParams: boolean,
): Promise<{
  status: number;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}> {
  const payload: Record<string, unknown> = { jsonrpc: "2.0", id: 1, method };
  if (!omitParams) {
    payload.params = params ?? {};
  }
  const response = await server.request("/mcp", {
    method: "POST",
    headers: { ...headers, cookie: authCookie },
    body: JSON.stringify(payload),
  });
  const body = (await response.json()) as {
    result?: Record<string, unknown>;
    error?: { code?: number; message?: string };
  };
  return { status: response.status, ...body };
}
