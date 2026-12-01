CREATE TABLE "oauth_clients" (
	"client_id" text PRIMARY KEY NOT NULL,
	"redirect_uris" jsonb NOT NULL,
	"token_endpoint_auth_method" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "oauth_clients_redirect_uris_array" CHECK (jsonb_typeof("oauth_clients"."redirect_uris") = 'array'),
	CONSTRAINT "oauth_clients_token_endpoint_auth_method" CHECK ("oauth_clients"."token_endpoint_auth_method" = 'none'),
	CONSTRAINT "oauth_clients_payload_object" CHECK (jsonb_typeof("oauth_clients"."payload") = 'object')
);
