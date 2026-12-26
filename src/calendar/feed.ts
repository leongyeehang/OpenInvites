import { createHmac, timingSafeEqual } from "node:crypto";
import { authSecret, baseUrl } from "@/instance/env";
import { isUuid } from "@/lib/uuid";
import type { EntryStatus } from "./ics";

// The calendar feed (CONTEXT.md): a private address that a guest's calendar app reads by itself, so a
// change of plan reaches their calendar. An app sends no cookie, so the address says whose reply it
// is and carries a mark made from AUTH_SECRET that only this site can make. Nothing is stored for
// it, it opens nothing but the calendar, and it ends when the reply does.
const markOf = (rsvpId: string, secret: string) => createHmac("sha256", secret).update(`openinvites calendar feed ${rsvpId}`).digest("base64url").slice(0, 32);

export function feedName(rsvpId: string, secret: string = authSecret()): string {
  return `${rsvpId}.${markOf(rsvpId, secret)}.ics`;
}

// The reply a feed's name is for, when this site made the name.
export function readFeedName(name: string, secret: string = authSecret()): string | undefined {
  const [rsvpId, mark, ending, ...rest] = name.split(".");
  if (!isUuid(rsvpId) || ending !== "ics" || rest.length > 0) return undefined;
  const given = Buffer.from(mark);
  const expected = Buffer.from(markOf(rsvpId, secret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? rsvpId : undefined;
}

// webcal: is what a phone or a computer hands to its calendar app. Google's is a page, which takes
// the same address and reads it from Google's own servers.
export function feedLinks(rsvpId: string): { app: string; google: string } {
  const app = `${baseUrl()}/calendar/${feedName(rsvpId)}`.replace(/^https?:/, "webcal:");
  return { app, google: `https://calendar.google.com/calendar/r?${new URLSearchParams({ cid: app })}` };
}

// How the event stands in the guest's calendar: there while they are coming, marked unsure while
// they may be or are waiting, called off with the event, and gone if they are not coming.
export function feedStatus(event: { state: string }, reply: { status: string; approval: string }): EntryStatus | undefined {
  if (reply.status === "cant" || reply.approval === "declined") return undefined;
  if (event.state === "cancelled") return "CANCELLED";
  if (event.state !== "published") return undefined;
  return reply.status === "going" && reply.approval === "approved" ? "CONFIRMED" : "TENTATIVE";
}
