// I-141 Stage B0: sign-in for the MCP server, without making anyone sign in to search.
//
// Supabase Auth is the OAuth 2.1 authorization server (Dashboard > Authentication > OAuth Server);
// this server is only the resource server. Claude's "mixed auth" (claude.com/docs/connectors/
// building/lazy-authentication): read tools run without a token, and only a call to a tool in
// SIGN_IN_TOOLS without a valid token gets the HTTP 401 that makes the client open the sign-in.
// A tool result with isError would not: the 401 has to come before the MCP SDK runs.
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/lib/site";

export const MCP_RESOURCE_URL = `${SITE_URL}/api/mcp`;
export const MCP_RESOURCE_METADATA_URL = `${SITE_URL}/.well-known/oauth-protected-resource/api/mcp`;

// Tools that need a signed-in user. Everything else stays anonymous, as in Stage A.
export const SIGN_IN_TOOLS = new Set(["get_me", "submit_event"]);

export function authIssuer(): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
}

export type McpUser = { userId: string; email: string | null; clientId: string };

// Module-level so the JWKS that getClaims() fetches stays cached across calls in a warm instance.
let verifier: ReturnType<typeof createClient> | null = null;
function getVerifier() {
  verifier ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return verifier;
}

// A token counts only if Supabase signed it (ES256, checked against the project's JWKS), it has
// not expired, it comes from this project's Auth, and it carries client_id: that claim marks a
// token issued through the OAuth server, so a copied website session token is not accepted here.
export async function verifyMcpToken(token: string): Promise<AuthInfo | undefined> {
  const { data, error } = await getVerifier().auth.getClaims(token);
  if (error || !data) return undefined;
  const claims = data.claims as Record<string, unknown>;
  if (claims.iss !== authIssuer()) return undefined;
  if (typeof claims.sub !== "string" || typeof claims.client_id !== "string") return undefined;
  const user: McpUser = {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    clientId: claims.client_id,
  };
  return {
    token,
    clientId: user.clientId,
    scopes: typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [],
    expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
    extra: { user },
  };
}

export function mcpUser(authInfo: AuthInfo | undefined): McpUser | null {
  const user = authInfo?.extra?.user as McpUser | undefined;
  return user?.userId ? user : null;
}

// True if this POST body (one JSON-RPC message or a batch) calls a tool in SIGN_IN_TOOLS.
async function callsSignInTool(req: Request): Promise<boolean> {
  if (req.method !== "POST") return false;
  try {
    const body: unknown = await req.clone().json();
    const messages = Array.isArray(body) ? body : [body];
    return messages.some((m) => {
      const msg = m as { method?: unknown; params?: { name?: unknown } };
      return msg?.method === "tools/call" && typeof msg.params?.name === "string" && SIGN_IN_TOOLS.has(msg.params.name);
    });
  } catch {
    return false;
  }
}

function signInChallenge(): Response {
  return new Response(JSON.stringify({ error: "invalid_token", error_description: "Sign in to CI Treasure Hunt to use this tool." }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer error="invalid_token", error_description="Sign in to CI Treasure Hunt to use this tool.", resource_metadata="${MCP_RESOURCE_METADATA_URL}"`,
    },
  });
}

// Wraps the MCP handler. A valid token is attached as req.auth (mcp-handler passes it on to tool
// callbacks as ctx.http.authInfo); a missing or invalid one leaves the request anonymous, unless
// it calls a sign-in tool, which gets the 401. An expired token on a read call just runs
// anonymously; the client refreshes on the next 401.
export function withOptionalSignIn(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const header = req.headers.get("authorization") ?? "";
    const token = /^bearer\s+/i.test(header) ? header.replace(/^bearer\s+/i, "").trim() : "";
    let authInfo: AuthInfo | undefined;
    if (token) {
      try {
        authInfo = await verifyMcpToken(token);
      } catch (e) {
        console.warn(`[mcp] token check failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (!authInfo && (await callsSignInTool(req))) return signInChallenge();
    if (authInfo) (req as Request & { auth?: AuthInfo }).auth = authInfo;
    return handler(req);
  };
}
