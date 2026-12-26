// The webhooks' one public entry (ADR-0008), for server code alone: the start check, what tells
// them, and the clock's run.
export { webhookConfig } from "./config";
export { sendWebhooks, tellWebhooks } from "./outbox";
