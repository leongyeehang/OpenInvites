import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { event, invite, rsvp } from "@/db/schema";
import { hostedBy } from "@/hosts/repository";
import { guestsToInviteAgain, type PastGuest } from "./again";

export type PastEvent = { id: string; title: string; startsAt: Date | null; timeZone: string };

// The host's other events with somebody to invite again, the latest first.
export async function listPastEvents(hostId: string, eventId: string): Promise<PastEvent[]> {
  const db = getDb();
  return db
    .select({ id: event.id, title: event.title, startsAt: event.startsAt, timeZone: event.timeZone })
    .from(event)
    .where(
      and(
        hostedBy(hostId),
        ne(event.id, eventId),
        or(exists(db.select({ id: rsvp.id }).from(rsvp).where(eq(rsvp.eventId, event.id))), exists(db.select({ id: invite.id }).from(invite).where(eq(invite.eventId, event.id)))),
      ),
    )
    .orderBy(sql`${event.startsAt} desc nulls last`, desc(event.createdAt));
}

// Who of an earlier event the host may invite to this one (again.ts). A guest whose reply the host
// declined is not offered. Both events are the caller's to have checked.
export async function listPastGuests(hostId: string, fromEventId: string, eventId: string, db: Db = getDb()): Promise<PastGuest[]> {
  const [replied, invited, invitedHere, repliedHere, stoppedInvites] = await Promise.all([
    db
      .select({ id: rsvp.id, name: rsvp.name, email: rsvp.email, phone: rsvp.phone, said: rsvp.status, stoppedAt: rsvp.mailStoppedAt })
      .from(rsvp)
      .where(and(eq(rsvp.eventId, fromEventId), inArray(rsvp.approval, ["approved", "pending"])))
      .orderBy(asc(rsvp.name), asc(rsvp.id)),
    db
      .select({ id: invite.id, name: invite.name, email: invite.email, phone: invite.phone, stoppedAt: invite.mailStoppedAt })
      .from(invite)
      .where(and(eq(invite.eventId, fromEventId), isNull(invite.rsvpId)))
      .orderBy(asc(invite.name), asc(invite.id)),
    db.select({ name: invite.name, email: invite.email }).from(invite).where(eq(invite.eventId, eventId)),
    db.select({ name: rsvp.name, email: rsvp.email }).from(rsvp).where(eq(rsvp.eventId, eventId)),
    // A stop takes the address off a reply (rsvps/repository.ts), so the only addresses left of
    // those who stopped are on invites.
    db
      .select({ email: invite.email })
      .from(invite)
      .innerJoin(event, eq(event.id, invite.eventId))
      .leftJoin(rsvp, eq(rsvp.id, invite.rsvpId))
      .where(and(hostedBy(hostId), isNotNull(invite.email), or(isNotNull(invite.mailStoppedAt), isNotNull(rsvp.mailStoppedAt)))),
  ]);
  const stopped = new Set(stoppedInvites.map(({ email }) => email!.trim().toLowerCase()));
  const past = [...replied, ...invited.map((each) => ({ ...each, said: null }))].map(({ stoppedAt, ...each }) => ({
    ...each,
    stopped: stoppedAt !== null || (each.email !== null && stopped.has(each.email.trim().toLowerCase())),
  }));
  return guestsToInviteAgain(past, [...invitedHere, ...repliedHere]);
}
