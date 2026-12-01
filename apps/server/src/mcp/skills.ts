import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { isRecord } from "../app/json.ts";
import type { McpSkillRecord } from "../app/skill-pack.ts";
import type { Runtime } from "../app/runtime.ts";

const SKILL_TTL_MS = 300_000;

// params 保持 unknown。SDK 把 schema 抛出的 ZodError 写成 -32603，非法参数要在处理函数里返回 -32602。
const ListSkillsRequestSchema = z.object({
  method: z.literal("skills/list"),
  params: z.unknown().optional(),
});

const GetSkillRequestSchema = z.object({
  method: z.literal("skills/get"),
  params: z.unknown().optional(),
});

export function registerMcpSkills(mcp: McpServer, runtime: Runtime): void {
  const skill = runtime.mcpSkill();
  for (const file of skill.files) {
    mcp.registerResource(
      file.path === "SKILL.md" ? "oneself" : file.path,
      file.uri,
      {
        mimeType: "text/markdown",
        ...(file.path === "SKILL.md" ? { description: skill.frontmatter.description } : {}),
      },
      () => ({
        contents: [
          {
            uri: file.uri,
            mimeType: "text/markdown",
            text: new TextDecoder().decode(file.data),
          },
        ],
      }),
    );
  }
  // registerResource 会广告 listChanged。这条连接无状态，不会发 notifications/resources/list_changed。
  mcp.server.registerCapabilities({
    resources: { listChanged: false },
    extensions: {
      "io.modelcontextprotocol/skills": {},
    },
  });
  mcp.server.setRequestHandler(ListSkillsRequestSchema, (request) => {
    const cursor = listCursor(request.params);
    if (cursor !== undefined) {
      throw new McpError(ErrorCode.InvalidParams, "unknown cursor");
    }
    return skillResult(skill);
  });
  mcp.server.setRequestHandler(GetSkillRequestSchema, (request) => {
    const uri = skillUri(request.params);
    if (uri !== skill.uri) {
      throw new McpError(ErrorCode.InvalidParams, `No skill is served at ${uri}`);
    }
    return {
      resultType: "complete" as const,
      skill: skillEntry(skill),
      ttlMs: SKILL_TTL_MS,
      cacheScope: "public" as const,
    };
  });
}

function listCursor(params: unknown): string | undefined {
  if (params === undefined) {
    return undefined;
  }
  if (!isRecord(params) || !isOptionalString(params.cursor)) {
    throw new McpError(ErrorCode.InvalidParams, "invalid params");
  }
  return params.cursor;
}

function skillUri(params: unknown): string {
  if (!isRecord(params) || typeof params.uri !== "string") {
    throw new McpError(ErrorCode.InvalidParams, "invalid params");
  }
  return params.uri;
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function skillResult(skill: McpSkillRecord) {
  return {
    resultType: "complete" as const,
    skills: [skillEntry(skill)],
    ttlMs: SKILL_TTL_MS,
    cacheScope: "public" as const,
  };
}

function skillEntry(skill: McpSkillRecord) {
  return {
    uri: skill.uri,
    frontmatter: skill.frontmatter,
    resources: skill.resources,
  };
}
