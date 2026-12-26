// Webhooks (CONTEXT.md): the addresses the operator has the site tell when something happens
// (WEBHOOK_URL), and the secret each message is signed with (WEBHOOK_SECRET). The operator's alone to set, never a host's:
// the server itself makes the request, from inside the operator's network (ADR-0011).
export type WebhookConfig = { urls: string[]; secret: string | undefined };

// The messages never hold an address, which may carry a key of its own.
export function webhookConfigFromEnv(env: Record<string, string | undefined>): WebhookConfig {
  const urls = [...new Set((env.WEBHOOK_URL ?? "").split(/[\s,]+/).filter(Boolean))];
  for (const url of urls) {
    const parsed = URL.canParse(url) ? new URL(url) : undefined;
    if (!parsed || !/^https?:$/.test(parsed.protocol)) throw new Error("WEBHOOK_URL must be one or more http:// or https:// addresses, separated by spaces");
    if (parsed.username || parsed.password) throw new Error("WEBHOOK_URL must not hold a user name or password; use WEBHOOK_SECRET");
  }
  const secret = env.WEBHOOK_SECRET?.trim() || undefined;
  if (secret && secret.length < 16) throw new Error("WEBHOOK_SECRET must be at least 16 characters");
  return { urls, secret };
}

export const webhookConfig = (): WebhookConfig => webhookConfigFromEnv(process.env);
