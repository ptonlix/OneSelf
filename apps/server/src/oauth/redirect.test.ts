import { describe, expect, it } from "vitest";

import {
  allowRedirect,
  loopbackHostAliases,
  redirectMatches,
  registrationError,
  registrationMetadata,
} from "./redirect.ts";

describe("oauth redirect policy", () => {
  it("allows https, loopback http, and private schemes", () => {
    expect(allowRedirect("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(allowRedirect("http://127.0.0.1:4321/callback")).toBe(true);
    expect(allowRedirect("http://localhost:4321/callback")).toBe(true);
    expect(allowRedirect("http://[::1]:4321/callback")).toBe(true);
    expect(allowRedirect("cursor://anysphere.cursor-mcp/oauth/callback")).toBe(true);
  });

  it("treats localhost and 127.0.0.1 as the same loopback callback", () => {
    expect(loopbackHostAliases(["http://127.0.0.1:39053/callback/abc"])).toContain(
      "http://localhost:39053/callback/abc",
    );
    expect(loopbackHostAliases(["http://127.0.0.1:9/callback"])).not.toContain(
      "http://127.0.0.1:57751/callback",
    );
    expect(
      redirectMatches(
        ["http://127.0.0.1:39053/callback/abc"],
        "http://localhost:39053/callback/abc",
      ),
    ).toBe(true);
    expect(
      redirectMatches(
        ["http://127.0.0.1/callback/EL3FpU2s_bzX"],
        "http://127.0.0.1:57751/callback/EL3FpU2s_bzX",
      ),
    ).toBe(true);
    expect(
      redirectMatches(
        ["http://localhost/callback/EL3FpU2s_bzX"],
        "http://127.0.0.1:57751/callback/EL3FpU2s_bzX",
      ),
    ).toBe(true);
  });

  it("does not treat an explicit loopback port as any other port", () => {
    expect(
      redirectMatches(["http://127.0.0.1:9/callback"], "http://127.0.0.1:57751/callback"),
    ).toBe(false);
    expect(
      redirectMatches(["http://localhost:9/callback"], "http://127.0.0.1:57751/callback"),
    ).toBe(false);
    expect(redirectMatches(["http://127.0.0.1:9/callback"], "http://localhost:9/callback")).toBe(
      true,
    );
  });

  it("rejects open redirects and disallowed schemes", () => {
    expect(allowRedirect("http://evil.example/callback")).toBe(false);
    expect(allowRedirect("javascript:alert(1)")).toBe(false);
    expect(allowRedirect("https://claude.ai/callback#token")).toBe(false);
    expect(allowRedirect("file:///tmp/callback")).toBe(false);
  });

  it("rejects registration that asks for a secret or a public http callback", () => {
    expect(
      registrationError({
        redirect_uris: ["http://evil.example/callback"],
        token_endpoint_auth_method: "none",
      }),
    ).toBe("redirect uri is not allowed");
    expect(
      registrationError({
        redirect_uris: ["https://client.example/callback"],
        client_secret: "nope",
      }),
    ).toBe("client secret is not accepted");
    expect(
      registrationError({
        redirect_uris: ["https://client.example/callback"],
      }),
    ).toBe("client must be public");
  });

  it("keeps a public registration allowlist and marks private schemes native", () => {
    expect(
      registrationMetadata({
        redirect_uris: ["cursor://anysphere.cursor-mcp/oauth/callback"],
        token_endpoint_auth_method: "none",
        sector_identifier_uri: "https://client.example/sector",
        jwks_uri: "https://client.example/jwks",
        client_name: "Cursor",
      }),
    ).toEqual({
      redirect_uris: ["cursor://anysphere.cursor-mcp/oauth/callback"],
      token_endpoint_auth_method: "none",
      application_type: "native",
      client_name: "Cursor",
    });
    expect(
      registrationMetadata({
        redirect_uris: ["https://client.example/callback"],
        token_endpoint_auth_method: "none",
      }),
    ).toEqual({
      redirect_uris: ["https://client.example/callback"],
      token_endpoint_auth_method: "none",
    });
  });
});
