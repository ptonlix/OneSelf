const DENIED_SCHEMES = new Set(["javascript:", "data:", "file:", "blob:", "vbscript:"]);

export function allowRedirect(uri: string): boolean {
  if (uri.length === 0 || uri.length > 2048 || uri.includes("#") || uri.includes("\\")) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }
  if (parsed.username !== "" || parsed.password !== "" || DENIED_SCHEMES.has(parsed.protocol)) {
    return false;
  }
  if (parsed.protocol === "https:") {
    return parsed.hostname !== "" && parsed.hostname !== "localhost";
  }
  if (parsed.protocol === "http:") {
    return isLoopbackHost(parsed.hostname);
  }
  return /^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol);
}

/** Same path and port, both loopback hosts. Token exchange compares the stored URI exactly. */
export function loopbackHostAliases(uris: readonly string[]): string[] {
  const result: string[] = [];
  for (const uri of uris) {
    for (const alias of hostAliases(uri)) {
      if (!result.includes(alias)) {
        result.push(alias);
      }
    }
  }
  return result;
}

function hostAliases(uri: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return [uri];
  }
  if (parsed.protocol !== "http:" || !isLoopbackHost(parsed.hostname)) {
    return [uri];
  }
  return ["127.0.0.1", "localhost"].map((host) => {
    const copy = new URL(uri);
    copy.hostname = host;
    return copy.href;
  });
}

export function redirectMatches(registered: readonly string[], requested: string): boolean {
  if (registered.includes(requested)) {
    return true;
  }
  const requestedKey = loopbackKey(requested, false);
  if (requestedKey === null) {
    return false;
  }
  return registered.some((uri) => {
    const key = loopbackKey(uri, false);
    if (key === null) {
      return false;
    }
    if (key === requestedKey) {
      return true;
    }
    // Only a registration that omitted the port may match another ephemeral port.
    if (uriHasExplicitPort(uri) && uriHasExplicitPort(requested)) {
      return false;
    }
    return loopbackKey(uri, true) === loopbackKey(requested, true);
  });
}

function loopbackKey(uri: string, ignorePort: boolean): string | null {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" || !isLoopbackHost(parsed.hostname)) {
    return null;
  }
  const copy = new URL(uri);
  copy.hostname = "127.0.0.1";
  if (ignorePort) {
    copy.port = "";
  }
  const authority = ignorePort || !uriHasExplicitPort(uri) ? copy.hostname : copy.host;
  return `${copy.protocol}//${authority}${copy.pathname}${copy.search}`;
}

function uriHasExplicitPort(uri: string): boolean {
  const afterScheme = uri.slice(uri.indexOf("://") + 3);
  const authority = afterScheme.split(/[/?#]/, 1)[0] ?? "";
  const host = authority.startsWith("[") ? authority.slice(authority.indexOf("]") + 1) : authority;
  return host.includes(":");
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

export function registrationError(body: unknown): string | null {
  if (typeof body !== "object" || body === null) {
    return "client metadata is invalid";
  }
  const record = body as Record<string, unknown>;
  if ("client_secret" in record) {
    return "client secret is not accepted";
  }
  if (record.token_endpoint_auth_method !== "none") {
    return "client must be public";
  }
  const grants = record.grant_types;
  if (
    grants !== undefined &&
    (!Array.isArray(grants) ||
      grants.some((grant) => grant !== "authorization_code" && grant !== "refresh_token"))
  ) {
    return "grant type is not supported";
  }
  const responses = record.response_types;
  if (
    responses !== undefined &&
    (!Array.isArray(responses) || responses.some((item) => item !== "code"))
  ) {
    return "response type is not supported";
  }
  const redirects = record.redirect_uris;
  if (!Array.isArray(redirects) || redirects.length === 0) {
    return "redirect uri is required";
  }
  if (redirects.some((item) => typeof item !== "string" || !allowRedirect(item))) {
    return "redirect uri is not allowed";
  }
  return null;
}

const REGISTRATION_FIELDS = [
  "redirect_uris",
  "grant_types",
  "response_types",
  "token_endpoint_auth_method",
  "client_name",
] as const;

/** Fields outside this list are dropped so the provider does not fetch them. */
export function registrationMetadata(body: Record<string, unknown>): Record<string, unknown> {
  const metadata: Record<string, unknown> = {};
  for (const field of REGISTRATION_FIELDS) {
    if (field === "client_name") {
      if (typeof body.client_name === "string" && body.client_name.length > 0) {
        metadata.client_name = body.client_name;
      }
      continue;
    }
    if (field in body) {
      metadata[field] = body[field];
    }
  }
  const redirects = metadata.redirect_uris;
  if (Array.isArray(redirects) && redirects.some((item) => isPrivateScheme(item))) {
    metadata.application_type = "native";
  }
  return metadata;
}

function isPrivateScheme(value: unknown): boolean {
  if (typeof value !== "string") {
    return false;
  }
  try {
    const protocol = new URL(value).protocol;
    return protocol !== "https:" && protocol !== "http:";
  } catch {
    return false;
  }
}
