// I-141 Stage B0: OAuth protected resource metadata (RFC 9728) for the MCP server at /api/mcp,
// at the path-aware location clients probe first. Points them at Supabase Auth as the
// authorization server. `resource` must equal the URL as entered in the client, path included.
// The Vercel firewall rule "Bypass bot protection for MCP" already covers the /.well-known/ prefix.
import { metadataCorsOptionsRequestHandler, protectedResourceHandler } from "mcp-handler";
import { authIssuer, MCP_RESOURCE_URL } from "@/lib/mcp/auth";

export const dynamic = "force-static";

const handler = protectedResourceHandler({ authServerUrls: [authIssuer()], resourceUrl: MCP_RESOURCE_URL });
const options = metadataCorsOptionsRequestHandler();

export { handler as GET, options as OPTIONS };
