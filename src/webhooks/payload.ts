import { createHmac } from "node:crypto";

export const WEBHOOK_TYPES = ["event.published", "event.cancelled", "reply.saved", "reply.removed", "comment.added", "album.waiting"] as const;
export type WebhookType = (typeof WEBHOOK_TYPES)[number];

type Reply = { name: string; status: string; approval: string; plusOnes: number };

// What happened, besides the event it happened to. Names and what the page shows, and never an email
// address, a phone number, an answer to a question or any private link.
export type WebhookData = { reply?: Reply; previous?: Reply | null; comment?: { name: string; body: string }; album?: { name: string; photos: number; videos: number } };

type HookedEvent = { id: string; title: string; state: string; startsAt: Date | null; endsAt: Date | null; allDay: boolean; timeZone: string; location: string };

export function webhookBody(message: { id: string; type: WebhookType; at: Date }, event: HookedEvent, manageUrl: string, data: WebhookData): string {
  const only = (reply: Reply): Reply => ({ name: reply.name, status: reply.status, approval: reply.approval, plusOnes: reply.plusOnes });
  return JSON.stringify({
    id: message.id,
    type: message.type,
    at: message.at.toISOString(),
    event: {
      id: event.id,
      title: event.title,
      state: event.state,
      startsAt: event.startsAt?.toISOString() ?? null,
      endsAt: event.endsAt?.toISOString() ?? null,
      allDay: event.allDay,
      timeZone: event.timeZone,
      location: event.location,
      manageUrl,
    },
    ...(data.reply ? { reply: only(data.reply), previous: data.previous ? only(data.previous) : null } : {}),
    ...(data.comment ? { comment: { name: data.comment.name, body: data.comment.body } } : {}),
    ...(data.album ? { album: { name: data.album.name, photos: data.album.photos, videos: data.album.videos } } : {}),
  });
}

// Over the time as well as the body, so a message caught on the way cannot be sent again later.
export function webhookSignature(secret: string, timestamp: number, body: string): string {
  return `v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}
