# Spec Delta

## ADDED Requirements

### Requirement: MCP OAuth discovery
`GET /.well-known/oauth-protected-resource` MUST be anonymous and MUST identify the MCP resource as the configured public origin plus `/mcp`, with that same origin as its authorization server. A spoofed `Host` MUST NOT change those URLs. `POST /mcp` without a valid API key, bearer access token, or owner session MUST return HTTP 401, body `{ error: "unauthorized", message }`, and a `WWW-Authenticate` header whose `resource_metadata` is that protected-resource URL.

#### Scenario: Anonymous MCP challenges for OAuth
- **WHEN** a client calls `POST /mcp` without a credential
- **THEN** the status is 401, `error` is `unauthorized`, and `WWW-Authenticate` points at the configured origin's protected-resource metadata
