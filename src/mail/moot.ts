import { and, eq, exists, inArray, isNotNull, isNull, lte, not, or, sql, type SQL } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { dateVoter, event, invite, mailOutbox, rsvp } from "@/db/schema";
import { MOOT_ONCE_CANCELLED, MOOT_ONCE_MOVED } from "./kind";

// Mail in the outbox that is no longer to be sent, asked again before each attempt (outbox.ts) and
// before a host is shown it as failed (failed.ts): to a guest who has since stopped mail, changed
// their address or taken back their reply; about an event since called off; and a reminder of one
// that has begun. Only mail to guests: mail to hosts and to the operator says what happened, which
// stays true.
export function moot(now: Date): SQL {
  const db = getDb();
  const theirs = (table: typeof rsvp | typeof dateVoter) => exists(db.select({ one: sql`1` }).from(table).where(and(eq(table.mailToken, mailOutbox.mailToken), eq(table.email, mailOutbox.to))));
  const invited = exists(
    db
      .select({ one: sql`1` })
      .from(invite)
      .where(and(eq(invite.mailToken, mailOutbox.mailToken), eq(invite.email, mailOutbox.to), isNull(invite.mailStoppedAt))),
  );
  const about = (is: SQL) => exists(db.select({ one: sql`1` }).from(event).where(and(eq(event.id, mailOutbox.eventId), is)));
  return and(
    isNotNull(mailOutbox.kind),
    or(
      not(or(theirs(rsvp), theirs(dateVoter), invited)!),
      and(inArray(mailOutbox.kind, [...MOOT_ONCE_CANCELLED]), about(eq(event.state, "cancelled"))),
      and(eq(mailOutbox.kind, "reminder"), about(lte(event.startsAt, now))),
    ),
  )!;
}

// Takes out what an event's move has made untrue, in the transaction that moves it. One being sent
// at this moment is left to go rather than waited for.
export async function dropMovedMail(eventId: string, tx: Db): Promise<void> {
  const stale = await tx
    .select({ id: mailOutbox.id })
    .from(mailOutbox)
    .where(and(eq(mailOutbox.eventId, eventId), inArray(mailOutbox.kind, [...MOOT_ONCE_MOVED])))
    .for("update", { skipLocked: true });
  if (stale.length > 0) await tx.delete(mailOutbox).where(inArray(mailOutbox.id, stale.map(({ id }) => id)));
}
