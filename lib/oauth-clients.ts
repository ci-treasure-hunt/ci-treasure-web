// I-141 Stage B0: which apps may receive a CI Treasure Hunt sign-in through the OAuth server.
//
// Dynamic client registration is on (Claude needs it), so anyone can register an app under any
// name, "Claude" included. The name on the consent page therefore proves nothing; where the sign-in
// is sent afterwards does. A token only ever goes to the registered redirect URI, so approving is
// limited to the redirect targets below: an app registered with its own callback is refused here,
// whatever it calls itself. Add a platform only after checking its real callback URL.

type AllowedClient = { label: string; matches: (url: URL) => boolean };

const ALLOWED_CLIENTS: AllowedClient[] = [
  {
    // claude.ai web, Claude Desktop and the mobile apps all use this one callback.
    label: "Claude",
    matches: (u) => u.protocol === "https:" && u.hostname === "claude.ai" && u.pathname === "/api/mcp/auth_callback",
  },
  {
    // Claude Code and other local clients: a loopback callback on any port, which only the person's
    // own computer can receive.
    label: "an app on this computer (such as Claude Code)",
    matches: (u) => u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"),
  },
];

export function allowedClientLabel(redirectUri: string): string | null {
  try {
    const url = new URL(redirectUri);
    return ALLOWED_CLIENTS.find((c) => c.matches(url))?.label ?? null;
  } catch {
    return null;
  }
}

export function redirectHost(redirectUri: string): string {
  try {
    return new URL(redirectUri).host;
  } catch {
    return redirectUri.slice(0, 80);
  }
}
