import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { feedStatus, readFeedName } from "@/calendar/feed";
import { buildFeed } from "@/calendar/ics";
import { getDb } from "@/db/client";
import { event, rsvp } from "@/db/schema";
import { eventUrl } from "@/events/slug";
import { isDated } from "@/events/time";

// A guest's calendar feed (calendar/feed.ts), read by their calendar app. An app gives up on a
// calendar it cannot find, so a guest who is not coming, who may yet change their mind, gets an
// empty one. On an invite-only event it needs the invite the reply is tied to, as the page does.
export async function GET(_request: Request, { params }: RouteContext<"/calendar/[name]">) {
  const rsvpId = readFeedName((await params).name);
  if (!rsvpId) notFound();
  const [found] = await getDb().select({ reply: rsvp, event }).from(rsvp).innerJoin(event, eq(event.id, rsvp.eventId)).where(eq(rsvp.id, rsvpId));
  if (!found || (found.event.inviteOnly && !found.reply.inviteId)) notFound();
  const status = feedStatus(found.event, found.reply);
  const entry = status && isDated(found.event) ? { event: found.event, link: eventUrl(found.event), status } : undefined;
  return new Response(buildFeed(found.event.title, entry), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
