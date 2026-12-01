# Design

## 选择

Skill 正文只有 `skills/oneself/`。进程启动时 `loadServedSkill` 已经读入这些文件，并只在入口 frontmatter 写入配置的 public origin。MCP 使用这次生成的字节，不在请求时重读磁盘，也不跟随 `Host`。

扩展标识是 `io.modelcontextprotocol/skills`。URI 用 `skill://oneself/...`，最后一段路径是 `oneself`，与 frontmatter 的 `name` 一致。文件清单固定为：

- `SKILL.md`
- `references/context.md`
- `references/public-page.md`
- `references/philosophy.md`
- `references/cognition.md`
- `references/self.md`

`skills/list` 和 `skills/get` 返回同一条记录：原样 frontmatter、每个文件的 `uri`、`size` 和 `sha256:` 摘要。`resultType` 为 `complete`，`cacheScope` 为 `public`，因为内容不随调用者变化。当前 SDK 协商的基线协议最高是 `2025-11-25`，仍带上扩展要求的 `ttlMs` 和 `cacheScope`；不认识这些字段的客户端忽略即可。

`directoryRead` 保持默认 `false`。清单已经列全文件，不实现 `resources/directory/read`。未知 `skills/get` URI 返回 JSON-RPC `-32602`。带 `cursor` 的 `skills/list` 也返回 `-32602`，避免把未知游标当成另一页。

`POST /mcp` 无状态，不会发出 `notifications/resources/list_changed`。SDK 的 `registerResource` 会把 `resources.listChanged` 设成 true；注册完资源后再声明为 false，initialize 里这个字段不为 true。

`skills/list` 和 `skills/get` 的请求 schema 不校验 `params` 形状。缺 params、缺 `uri`、`uri` 不是字符串、`cursor` 不是字符串，都在处理函数里返回 `-32602`，不能落成 SDK 对 ZodError 的 `-32603`。`skills/list` 没有 params，或 params 是空对象，仍然成功。

`list_skills` 和 `get_skill` 继续从操作注册表生成。它们给还不认识该扩展的客户端使用，不替代 `skills/list`。

## 不做

- 不升级 `@modelcontextprotocol/sdk`，不用第二份 Skill 目录。
- 不把 reference 拼进入口，不在 reference 里写 origin。
- 不在 `instructions` 里再指向 Skill。
- 不改 `/.well-known/pcp` 或 agent-skills 索引。

## 失败

- 入口 frontmatter 无法按一层子集解析时，进程在加载 Skill 时失败。注释、列表、块标量、不是正好两格的缩进、第三层、制表符，以及未加引号的布尔、null 和数字，都拒绝，不当成另一种对象。
- 未登记的 Skill URI，以及上述非法参数：`-32602`。
- 未登记的资源 URI：沿用 SDK 对 `resources/read` 的 `-32602`。
