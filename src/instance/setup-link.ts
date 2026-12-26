import { createHmac, timingSafeEqual } from "node:crypto";
import { authSecret, baseUrl } from "./env";
import { hasAccounts } from "./repository";

// The setup link: how the first account is made, and so who becomes the operator (CONTEXT.md). An
// instance with no account prints it in its log at every start, which only whoever runs the server
// reads, so a stranger who finds the address first cannot take the instance. It is kept nowhere: the
// token is made from AUTH_SECRET, so it is the same after a restart, and it opens nothing once there
// is an account (proxy.ts, setup/[token], admission.ts).
export function setupToken(secret: string): string {
  return createHmac("sha256", secret).update("openinvites setup link").digest("base64url").slice(0, 32);
}

export function isSetupToken(token: string | null | undefined, secret: string = authSecret()): boolean {
  const expected = Buffer.from(setupToken(secret));
  const given = Buffer.from(token ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// One line, so that searching the log for "/setup/" finds the whole of it.
export async function announceSetupAtStart(): Promise<void> {
  if (await hasAccounts()) return;
  console.info(`Nobody runs this site yet. Create its operator account at ${baseUrl()}/setup/${setupToken(authSecret())}`);
}
