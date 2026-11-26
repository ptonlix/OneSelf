# Spec Delta

## ADDED Requirements

### Requirement: MCP skills extension
`POST /mcp` MUST declare the `resources` capability and the extension `io.modelcontextprotocol/skills`. That extension object MUST NOT set `directoryRead` to true. `resources.listChanged` MUST NOT be true. The server MUST implement `skills/list` and `skills/get` for exactly one skill, whose URI is `skill://oneself/SKILL.md`. The entry frontmatter MUST be the served `SKILL.md` frontmatter, including `metadata.oneself_origin` set to the configured public origin. `resources` MUST list `SKILL.md` and `references/context.md`, `references/public-page.md`, `references/philosophy.md`, `references/cognition.md`, and `references/self.md`, each with its raw byte length and a `sha256:` digest of those bytes. `resources/read` of each listed URI MUST return those bytes as `text/markdown`, equal to the corresponding anonymous `GET /skills/oneself/...` body. A spoofed `Host` MUST NOT change the origin or the bytes. `skills/list` and `skills/get` results MUST set `resultType` to `complete` and `cacheScope` to `public`. `skills/get` for any other URI, and `skills/list` with a cursor, MUST return JSON-RPC `-32602`. Malformed `skills/get` params (missing params, a missing `uri`, or a non-string `uri`) and a non-string `skills/list` cursor MUST also return JSON-RPC `-32602`. `skills/list` with missing params or an empty params object MUST succeed. `resources/directory/read` MUST remain unrecognized. `list_skills` and `get_skill` MUST remain MCP tools. The server MUST NOT serve a second skill body.

#### Scenario: Initialize advertises the extension
- **WHEN** a client initializes MCP
- **THEN** the server capabilities include `resources` and `extensions["io.modelcontextprotocol/skills"]` without `directoryRead: true`, and `resources.listChanged` is not true

#### Scenario: Listed skill matches the anonymous entry
- **WHEN** a client calls `skills/list` and then `resources/read` for `skill://oneself/SKILL.md`
- **THEN** the only skill URI is `skill://oneself/SKILL.md`, its digest matches the read bytes, and those bytes equal `GET /skills/oneself/SKILL.md` including the configured `oneself_origin`

#### Scenario: Reference bytes match HTTP
- **WHEN** a client reads `skill://oneself/references/context.md`
- **THEN** the bytes equal `GET /skills/oneself/references/context.md` and do not contain a different origin

#### Scenario: Unknown skill URI is invalid params
- **WHEN** a client calls `skills/get` with a URI other than `skill://oneself/SKILL.md`
- **THEN** the JSON-RPC error code is `-32602`

#### Scenario: Malformed skill params are invalid params
- **WHEN** a client calls `skills/get` without params, without `uri`, or with a non-string `uri`, or calls `skills/list` with a non-string `cursor`
- **THEN** the JSON-RPC error code is `-32602`

#### Scenario: Skill list without a cursor succeeds
- **WHEN** a client calls `skills/list` with missing params or an empty params object
- **THEN** the call succeeds

#### Scenario: Existing skill tools stay
- **WHEN** a client lists MCP tools
- **THEN** `list_skills` and `get_skill` are present
