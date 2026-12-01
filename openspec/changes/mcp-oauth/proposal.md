# Proposal

## Why

Claude、Cursor 这类 MCP 客户端不会代填 API Key，也不会走设备码。它们要未登录的 `POST /mcp` 返回 401，并按授权码加 PKCE 在浏览器里让所属人批准。

## What Changes

- 授权服务器元数据公布授权码、PKCE、动态客户端注册和 client ID 元数据文档。设备码仍在。
- 增加受保护资源元数据。未登录的 `POST /mcp` 返回 401 和 `WWW-Authenticate`。
- `GET/POST /oauth/authorize` 让已登录的所属人批准标签、数据范围和可选的 `site:write`，再把授权码重定向回客户端。
- 不接受密码模式和 implicit。访问令牌仍是 15 分钟，刷新令牌仍轮换。

## Capabilities

### Modified Capabilities

- `access`: 发现文档不再只广告设备码。授权码加 PKCE 对 MCP 客户端可用。
- `protocol`: 无凭据的 MCP 请求返回 HTTP 401，并指向受保护资源元数据。

## Impact

- `apps/server/src/oauth`、发现文档、`POST /mcp`。不新增依赖，不改 `docs/PRD.md`。
