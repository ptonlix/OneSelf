# Tasks

- [x] 1.1 从已注入 origin 的 Skill 字节生成唯一的 `skill://oneself/SKILL.md` 记录和文件摘要。
- [x] 1.2 `POST /mcp` 声明 resources 与 `io.modelcontextprotocol/skills`，实现 `skills/list`、`skills/get` 和这些文件的 `resources/read`。
- [x] 1.3 用单元测试和 `tests/smoke/mcp-skills.test.ts` 验证字节、origin、未知 URI 和原有工具仍在。未通过前不把对应项标成完成。
- [x] 1.4 `skills/list` 与 `skills/get` 的非法参数返回 `-32602`；`resources.listChanged` 不为 true；frontmatter 子集遇到注释、列表、块标量、错误缩进、第三层、制表符、未加引号的布尔、null 或数字时拒绝。
