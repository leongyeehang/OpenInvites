import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { bringClaim, bringItem, rsvp } from "@/db/schema";
import { bringListText, matchThings, type BringThing } from "./list";

// Who brings what is counted from the replies as they stand: someone who can no longer come, or whom
// the host has not let in, brings nothing, though what they said is kept in case they change their
// answer back (list.ts, brings).
const coming = and(inArray(rsvp.status, ["going", "maybe"]), eq(rsvp.approval, "approved"));

export type BringRow = { id: string; name: string; wanted: number; takers: { rsvpId: string; name: string; count: number }[] };

export async function listBring(eventId: string): Promise<BringRow[]> {
  const [items, takers] = await Promise.all([
    getDb()
      .select({ id: bringItem.id, name: bringItem.name, wanted: bringItem.wanted })
      .from(bringItem)
      .where(and(eq(bringItem.eventId, eventId), isNull(bringItem.removedAt)))
      .orderBy(asc(bringItem.position), asc(bringItem.id)),
    getDb()
      .select({ itemId: bringClaim.itemId, rsvpId: bringClaim.rsvpId, name: rsvp.name, count: bringClaim.count })
      .from(bringClaim)
      .innerJoin(bringItem, eq(bringItem.id, bringClaim.itemId))
      .innerJoin(rsvp, eq(rsvp.id, bringClaim.rsvpId))
      .where(and(eq(bringItem.eventId, eventId), coming))
      .orderBy(asc(bringClaim.createdAt), asc(bringClaim.id)),
  ]);
  const byItem = Map.groupBy(takers, ({ itemId }) => itemId);
  return items.map((item) => ({ ...item, takers: (byItem.get(item.id) ?? []).map(({ rsvpId, name, count }) => ({ rsvpId, name, count })) }));
}

// The list as the host's Settings shows it.
export async function bringText(eventId: string): Promise<string> {
  return bringListText(await listThings(eventId));
}

function listThings(eventId: string): Promise<BringThing[]> {
  return getDb()
    .select({ name: bringItem.name, wanted: bringItem.wanted })
    .from(bringItem)
    .where(and(eq(bringItem.eventId, eventId), isNull(bringItem.removedAt)))
    .orderBy(asc(bringItem.position), asc(bringItem.id));
}

// Saves the host's list whole, in the transaction that saves the settings beside it, which holds the
// event's lock. A thing off the list is put aside rather than deleted, so that a line cut and pasted
// back, with a save between, still has who said they would bring it.
export async function saveBring(eventId: string, things: BringThing[], tx: Db): Promise<void> {
  const stored = await tx
    .select({ id: bringItem.id, name: bringItem.name, removedAt: bringItem.removedAt })
    .from(bringItem)
    .where(eq(bringItem.eventId, eventId))
    .orderBy(asc(bringItem.position), asc(bringItem.id));
  const ids = matchThings(stored.map(({ id, name, removedAt }) => ({ id, name, removed: removedAt !== null })), things);
  const gone = stored.filter(({ id, removedAt }) => !ids.includes(id) && removedAt === null).map(({ id }) => id);
  if (gone.length > 0) {
    const claimed = tx.select({ id: bringClaim.itemId }).from(bringClaim).where(inArray(bringClaim.itemId, gone));
    await tx.update(bringItem).set({ removedAt: sql`now()` }).where(and(inArray(bringItem.id, gone), inArray(bringItem.id, claimed)));
    await tx.delete(bringItem).where(and(inArray(bringItem.id, gone), isNull(bringItem.removedAt)));
  }
  for (const [position, thing] of things.entries()) {
    const id = ids[position];
    if (id) await tx.update(bringItem).set({ ...thing, position, removedAt: null }).where(eq(bringItem.id, id));
    else await tx.insert(bringItem).values({ eventId, ...thing, position });
  }
}

// A duplicate asks for the same things, of guests of its own.
export async function copyBring(fromEventId: string, toEventId: string): Promise<void> {
  const things = await listThings(fromEventId);
  if (things.length > 0) await getDb().insert(bringItem).values(things.map((thing, position) => ({ eventId: toEventId, ...thing, position })));
}

// One more of a thing, or one fewer, for this guest. The thing's row is locked while what is taken is
// counted, so of two guests reaching for the last one at once, one is told it has gone.
export async function changeBring(eventId: string, itemId: string, rsvpId: string, change: 1 | -1): Promise<"saved" | "full" | "gone"> {
  return getDb().transaction(async (tx) => {
    const [item] = await tx
      .select({ wanted: bringItem.wanted })
      .from(bringItem)
      .where(and(eq(bringItem.id, itemId), eq(bringItem.eventId, eventId), isNull(bringItem.removedAt)))
      .for("update");
    if (!item) return "gone";
    const mine = and(eq(bringClaim.itemId, itemId), eq(bringClaim.rsvpId, rsvpId));
    if (change === -1) {
      await tx.delete(bringClaim).where(and(mine, eq(bringClaim.count, 1)));
      await tx.update(bringClaim).set({ count: sql`${bringClaim.count} - 1` }).where(mine);
      return "saved";
    }
    const [{ taken }] = await tx
      .select({ taken: sql<number>`coalesce(sum(${bringClaim.count}), 0)::int` })
      .from(bringClaim)
      .innerJoin(rsvp, eq(rsvp.id, bringClaim.rsvpId))
      .where(and(eq(bringClaim.itemId, itemId), coming));
    if (taken >= item.wanted) return "full";
    await tx
      .insert(bringClaim)
      .values({ itemId, rsvpId, count: 1 })
      .onConflictDoUpdate({ target: [bringClaim.itemId, bringClaim.rsvpId], set: { count: sql`${bringClaim.count} + 1` } });
    return "saved";
  });
}
