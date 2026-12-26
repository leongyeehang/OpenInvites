import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { webhookConfigFromEnv } from "./config";
import { webhookBody, webhookSignature } from "./payload";

describe("webhookConfigFromEnv", () => {
  it("sends nothing anywhere unless it is told where", () => {
    expect(webhookConfigFromEnv({})).toEqual({ urls: [], secret: undefined });
    expect(webhookConfigFromEnv({ WEBHOOK_URL: "  " }).urls).toEqual([]);
  });

  it("reads several addresses, each once", () => {
    expect(webhookConfigFromEnv({ WEBHOOK_URL: "http://ha.local:8123/api/webhook/x, https://n8n.example/hook\nhttps://n8n.example/hook" }).urls).toEqual(["http://ha.local:8123/api/webhook/x", "https://n8n.example/hook"]);
  });

  it("refuses what is no address, without repeating it", () => {
    for (const url of ["n8n.example/key-123", "file:///key-123", "https://user:key-123@n8n.example"]) {
      expect(() => webhookConfigFromEnv({ WEBHOOK_URL: url })).toThrow(/^WEBHOOK_URL (?!.*key-123)/);
    }
    expect(() => webhookConfigFromEnv({ WEBHOOK_SECRET: "short" })).toThrow("WEBHOOK_SECRET must be at least 16 characters");
  });
});

describe("a webhook's message", () => {
  const event = { id: "e", title: "Ada’s party", state: "published", startsAt: new Date("2027-03-06T11:00:00Z"), endsAt: null, allDay: false, timeZone: "Asia/Singapore", location: "", slug: "secret-link", description: "" };

  it("says what happened, and nothing of a reply beyond what the page shows", () => {
    const reply = { name: "Mei", status: "going", approval: "approved", plusOnes: 1, email: "mei@example.com", phone: "123", mailToken: "token" };
    const body = webhookBody({ id: "1", type: "reply.saved", at: new Date("2027-01-01T00:00:00Z") }, event, "https://x.example/events/e", { reply, previous: null });
    expect(JSON.parse(body)).toEqual({
      id: "1",
      type: "reply.saved",
      at: "2027-01-01T00:00:00.000Z",
      event: { id: "e", title: "Ada’s party", state: "published", startsAt: "2027-03-06T11:00:00.000Z", endsAt: null, allDay: false, timeZone: "Asia/Singapore", location: "", manageUrl: "https://x.example/events/e" },
      reply: { name: "Mei", status: "going", approval: "approved", plusOnes: 1 },
      previous: null,
    });
  });

  it("is signed over its time and its body", () => {
    expect(webhookSignature("a secret of some length", 1_800_000_000, "{}")).toBe(`v1=${createHmac("sha256", "a secret of some length").update("1800000000.{}").digest("hex")}`);
  });
});
