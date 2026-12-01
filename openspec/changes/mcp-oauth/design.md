# Design

## 选择

仍用现有的 OIDC 提供方发访问令牌和刷新令牌。授权码加 PKCE 在生产打开，设备码保留。静态客户端 `oneself` 仍只服务原来的测试回调。MCP 客户端用动态注册，或使用 https 的 client ID 元数据文档。

`POST /mcp` 没有有效的 API Key、Bearer 或所属人 Cookie 时，直接返回 401 `{ error: "unauthorized" }`，并带 `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource"`。不再把匿名请求送进工具调用。

浏览器打开 `GET /oauth/authorize`。先只检查回调是否允许、PKCE 和 resource 这些本地规则，不解析客户端。没有所属人会话时 302 到 `/admin/login?next=/oauth/authorize?<原查询>`。会话仍须改密时 302 到 `/admin/password?next=...`。登录或改密之后，管理端按 `next` 回到 `GET /oauth/authorize`。这时才解析客户端；通过后 302 到 `/admin/oauth/approve`，查询串保留 `client_id`、`redirect_uri`、PKCE 和 `state`，有登记的 `client_name` 时一并带上。同意表单仍 POST 到 `/oauth/authorize`。所属人填写标签，选择全部数据权限或当时列出的 source 三档，以及可选的 `site:write`。批准后 302 到已登记的 `redirect_uri`，带上 `code` 和 `state`。重定向只允许 https、本机 http，或非 `javascript`/`data`/`file` 的私有 scheme。未登记的回调不跳转。

`resource` 如果出现，必须是 `{origin}/mcp`。发出的授权码带上这个 resource。刷新令牌从授权码复制它。令牌请求带上同一个 resource 可以换票；换成别的 resource 则失败。

动态注册的客户端写入 `oauth_clients`（`client_id`、回调、`token_endpoint_auth_method`，以及提供方重新加载客户端所需的元数据）。进程重启后从这张表和 `oauth_grants` 恢复。Grant 的 `clientId` 取已保存刷新载荷里的 `clientId`，没有时才是设备码客户端 `oneself`。

客户端解析发生在已有所属人会话的 `GET /oauth/authorize`，以及该会话的同意 POST。https 的 client ID 元数据文档因此能加载，但匿名探测不会去抓它，元数据抓取失败也不拦登录跳转。回调必须通过重定向策略。登记的本机 http 若没有写端口，授权时可以换成任意临时端口；写了端口就必须是同一个端口。`localhost` 与 `127.0.0.1` 在授权时视为同一个本机回调。保存客户端时只为同一路径和同一端口补上另一个本机主机名，供令牌交换做精确比对，不因此放宽端口。

注册必须带 `token_endpoint_auth_method: none`。允许列表以外的字段丢掉，不转发给提供方，避免它去抓 `sector_identifier_uri` 或 `jwks_uri`。`client_name` 留在允许列表里，同意页能显示它。回调里有私有 scheme 时，`application_type` 设为 `native`。

所属人会话仍须改密时，`GET /oauth/authorize` 转到 `/admin/password`，不展示同意页。在改密完成前，批准请求仍然拒绝。匿名或非所属人提交 `new_password` 返回 401，不进入同意。

`POST /oauth/register` 使用单独的进程内限流范围，不占用设备码的额度。

## 不做

- 不改设备码页，不把授权码换成 API Key。
- 不实现密码模式或 implicit。
- 不改 PRD 正文。未归档前以这份变更为准。

## 失败

- 本地查询不合法：`GET /oauth/authorize` 返回 400，不重定向，也不解析客户端。
- 已登录后回调与客户端不符：返回 400，不进入同意页。
- 未登录不能批准。仍须改密时也不展示同意表单，批准请求拒绝。
- 令牌交换失败仍是 OAuth 错误 JSON。resource 不对是 `invalid_target`。
