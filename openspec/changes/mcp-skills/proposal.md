# Proposal

## Why

产品 Skill 已经通过匿名 HTTP 和安装索引发出，但 MCP 只把它做成两个普通工具。认识 `io.modelcontextprotocol/skills` 的客户端不会调用 `list_skills`，因此连上 `POST /mcp` 时看不到 `oneself` 的正文和 reference。

## What Changes

- `POST /mcp` 在 `initialize` 里声明 `resources` 和扩展 `io.modelcontextprotocol/skills`（不声明 `directoryRead`）。
- 实现 `skills/list` 与 `skills/get`，只发布 `skill://oneself/SKILL.md`。
- 用 `resources/read` 提供入口和五份 reference。字节与匿名 `GET /skills/oneself/...` 相同，含已写入的 `metadata.oneself_origin`。
- 保留 `list_skills` 和 `get_skill` 工具。不新增操作，不另写一份 Skill 正文。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `protocol`: MCP 除操作工具外，按 Skills 扩展提供唯一产品 Skill。

## Impact

- `apps/server/src/mcp`、`apps/server/src/app/skill-pack.ts`、`docs/ARCHITECTURE.md` 的 MCP 一句说明。
- 不改发现文档、不改产品 Skill 正文、不升级 MCP SDK、不实现 `resources/directory/read`。
