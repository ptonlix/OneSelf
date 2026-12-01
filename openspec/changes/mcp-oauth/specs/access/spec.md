# Spec Delta

## MODIFIED Requirements

### Requirement: Device-code OAuth
Production discovery MUST advertise the device code flow and the authorization code flow with PKCE. The authorization server metadata MUST include the authorization endpoint, token endpoint, device authorization endpoint, registration endpoint, S256 as a PKCE method, and `client_id_metadata_document_supported`. Password and implicit grants MUST NOT be accepted. Access tokens MUST last 15 minutes. Refresh tokens MUST be stored only as hashes, rotated on use, and the previous token MUST fail immediately. Reuse of a rotated refresh token MUST revoke the whole grant. The device verification page MUST remain `/admin/device` and MUST require an owner session. A device flow MUST NOT mint an API key. An authorization code MUST be issued only after an owner session approves a label and a data grant by posting the consent form to `/oauth/authorize`, and MUST be bound to that client's registered redirect URI and to the resource `{origin}/mcp`. A token request carrying that resource MUST succeed. A token request carrying a different resource MUST fail. The server MUST NOT redirect to an unregistered or disallowed URI. Loopback `http` redirects MUST include `[::1]` as well as `localhost` and `127.0.0.1`. A registered loopback URI with no explicit port MAY match any ephemeral port; a registered loopback URI that already has a port MUST match that same port. `localhost` and `127.0.0.1` MUST match each other at consent time without being stored as extra redirect URIs. Dynamic registration MUST require `token_endpoint_auth_method` `none`, MUST drop every field outside the registration allowlist, MUST keep a string `client_name` when the client sent one, and MUST set `application_type` to `native` when a redirect uses a private scheme. A dynamically registered client MUST be reloaded after process restart so its refresh token still works, and the reloaded grant client MUST match that refresh token. An anonymous `GET /oauth/authorize` MUST check only the local query rules and MUST NOT resolve the client. After an owner session exists, an `https` client identifier MUST be resolved through the provider so a client metadata document can load; the redirect MUST then match and pass the redirect policy. A metadata fetch failure MUST NOT be required before that owner session exists. While the owner session must change its password, `GET /oauth/authorize` MUST redirect to `/admin/password` and MUST NOT render consent, and approval MUST still be refused. An anonymous caller MUST be redirected to `/admin/login` with `next` set to the original authorize URL. `POST /oauth/register` MUST NOT consume the device-code rate-limit bucket.

#### Scenario: Reused refresh token kills the grant
- **WHEN** a client uses a refresh token that was already rotated
- **THEN** that grant can no longer refresh or call protected operations

#### Scenario: Owner approval redirects the authorization code
- **WHEN** a registered client starts `/oauth/authorize` with S256 PKCE and the owner approves
- **THEN** the browser is sent to that client's redirect URI with the authorization code and the original state

#### Scenario: Token request is bound to the MCP resource
- **WHEN** a client exchanges an approved authorization code and sends `resource` equal to the configured origin plus `/mcp`
- **THEN** the token response succeeds

#### Scenario: A different resource is rejected
- **WHEN** a client exchanges an approved authorization code with any other `resource`
- **THEN** the token request fails

#### Scenario: Registered client refresh survives restart
- **WHEN** a dynamically registered client has a refresh token and the runtime is rebuilt from the persisted grant and client row
- **THEN** that refresh token can be exchanged for a new access token

#### Scenario: Client metadata document is accepted at authorize
- **WHEN** an owner session opens `/oauth/authorize` with an `https` client identifier whose metadata document lists the requested redirect
- **THEN** the request is not rejected as an unregistered redirect

#### Scenario: Anonymous authorize does not fetch client metadata
- **WHEN** an anonymous browser opens `/oauth/authorize` for an `https` client identifier
- **THEN** the response redirects to `/admin/login` without requiring a successful metadata fetch

#### Scenario: Password change blocks consent
- **WHEN** an owner session that must change its password opens `/oauth/authorize`
- **THEN** the response redirects to `/admin/password` and does not render the consent form
- **AND** posting an approval before the password change is refused
