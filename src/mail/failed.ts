import { and, asc, desc, inArray, isNotNull, lt, not, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import { mailOutbox } from "@/db/schema";
import { moot } from "./moot";

// The email the worker gave up on (mail/outbox.ts), kept so that the people who asked for it to be
// sent learn that it was not: an event's hosts, of the mail to its guests, and the operator, of all
// of it. Either tries it again, which starts its attempts afresh, or a host dismisses it.

const KEPT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// An event's, to its guests, that still hold: a notification to one of its hosts, or a report about it
// to the operator, is not theirs to see or to chase, and neither is mail nobody is owed any more.
const toGuestsOf = (...eventIds: string[]): SQL => and(inArray(mailOutbox.eventId, eventIds), isNotNull(mailOutbox.failedAt), isNotNull(mailOutbox.kind), not(moot(new Date())))!;

export type FailedMail = { subject: string; addresses: string[] };

// Each email by its subject, with who it was for, in the order they failed, and how many in all.
export async function failedMailOf(eventId: string): Promise<{ count: number; mails: FailedMail[] }> {
  const rows = await getDb().select({ subject: mailOutbox.subject, to: mailOutbox.to }).from(mailOutbox).where(toGuestsOf(eventId)).orderBy(asc(mailOutbox.failedAt), asc(mailOutbox.id));
  const bySubject = Map.groupBy(rows, ({ subject }) => subject);
  return { count: rows.length, mails: [...bySubject].map(([subject, sent]) => ({ subject, addresses: [...new Set(sent.map(({ to }) => to))] })) };
}

// How many, for each of a host's events that has any (dashboard/waiting.ts).
export async function countFailedMailByEvent(eventIds: string[]): Promise<Map<string, number>> {
  if (eventIds.length === 0) return new Map();
  const rows = await getDb()
    .select({ eventId: mailOutbox.eventId, failed: sql<number>`count(*)::int` })
    .from(mailOutbox)
    .where(toGuestsOf(...eventIds))
    .groupBy(mailOutbox.eventId);
  return new Map(rows.map(({ eventId, failed }) => [eventId!, failed]));
}

const AGAIN = { failedAt: null, attempts: 0, sendAfter: sql`now()` };

export async function retryFailedMailOf(eventId: string): Promise<void> {
  await getDb().update(mailOutbox).set(AGAIN).where(toGuestsOf(eventId));
}

export async function dismissFailedMailOf(eventId: string): Promise<void> {
  await getDb().delete(mailOutbox).where(toGuestsOf(eventId));
}

// The site's, for the operator: how many, and what the mail server last said, which is where a
// wrong password or a refused sender shows.
export async function failedMail(): Promise<{ count: number; lastError: string | null }> {
  const held = and(isNotNull(mailOutbox.failedAt), not(moot(new Date())));
  const [[{ count }], [latest]] = await Promise.all([
    getDb().select({ count: sql<number>`count(*)::int` }).from(mailOutbox).where(held),
    getDb().select({ lastError: mailOutbox.lastError }).from(mailOutbox).where(held).orderBy(desc(mailOutbox.failedAt)).limit(1),
  ]);
  return { count, lastError: latest?.lastError ?? null };
}

export async function retryAllFailedMail(): Promise<void> {
  await getDb().update(mailOutbox).set(AGAIN).where(isNotNull(mailOutbox.failedAt));
}

// The hour's sweep (mail/worker.ts): a failure nobody acted on is not kept for ever, as it holds a
// guest's address and what was written to them; nor is one that no longer holds, such as to a guest
// who has since taken back their reply.
export async function forgetOldFailures(now: Date): Promise<void> {
  await getDb().delete(mailOutbox).where(and(isNotNull(mailOutbox.failedAt), or(lt(mailOutbox.failedAt, new Date(now.getTime() - KEPT_DAYS * DAY)), moot(now))));
}
