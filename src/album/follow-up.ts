import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { event } from "@/db/schema";
import { eventUrl } from "@/events/slug";
import { featureOn, siteFeatures } from "@/features";
import { inviteUrl } from "@/invites/invite";
import { guestMails } from "@/mail/guest-mail";
import { queueMail } from "@/mail/outbox";
import { followUpDue } from "@/reminders/due";
import { recipients } from "@/rsvps/audience";
import { listMailableRsvps } from "@/rsvps/repository";
import { albumSwitchedOn } from "./album";
import { countPhotos } from "./repository";

const DAY = 24 * 60 * 60 * 1000;

// Queues the email to the guests who came about the album, the morning after (due.ts, followUpDue),
// as the reminders are queued: an event at a time, each claimed, queued and marked in one
// transaction, so it goes once whichever container finds it.
export async function queueDueFollowUps(now: Date): Promise<void> {
  const albumOn = featureOn(await siteFeatures(), "album");
  if (!albumOn) return;
  // For Postgres to find; followUpDue decides. It falls at most thirty hours after the end and stays
  // due for two days, and an all-day event ends up to a day after the time it keeps.
  const ended = sql`coalesce(${event.endsAt}, ${event.startsAt})`;
  const mayBe = and(
    eq(event.state, "published"),
    eq(event.followUpEnabled, true),
    isNull(event.followUpSentAt),
    sql`${ended} <= ${now.toISOString()}::timestamptz`,
    sql`${ended} > ${new Date(now.getTime() - 6 * DAY).toISOString()}::timestamptz`,
  );
  const candidates = await getDb().select({ id: event.id }).from(event).where(mayBe).orderBy(asc(event.id));
  for (const { id } of candidates) {
    try {
      await getDb().transaction(async (tx) => {
        const [claimed] = await tx
          .select()
          .from(event)
          .where(and(eq(event.id, id), mayBe))
          .for("no key update", { skipLocked: true });
        if (!claimed || !albumSwitchedOn(claimed, albumOn) || !followUpDue(claimed, now)) return;
        const guests = recipients(await listMailableRsvps(id, tx), ["going"]);
        const items = await countPhotos(id, "approved", tx);
        const mails = await guestMails(claimed, guests, (guest, t) => {
          const values = { title: claimed.title, items, url: guest.inviteToken ? inviteUrl(guest.inviteToken) : eventUrl(claimed) };
          return { subject: t("Mail.followUp.subject", values), body: t("Mail.followUp.body", values) };
        }, "followUp");
        await queueMail(mails, tx);
        await tx.update(event).set({ followUpSentAt: now }).where(eq(event.id, id));
      });
    } catch (error) {
      console.error(`Mail: could not queue the morning-after email for event ${id}:`, error);
    }
  }
}
