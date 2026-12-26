import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { getDb, type Db } from "@/db/client";
import { event, hostInvitation, instanceSettings, user } from "@/db/schema";
import { chunks } from "@/lib/chunks";
import { staleMarks } from "@/retention/plan";
import { findGalleryPoster, type GalleryPosterId } from "@/themes/posters";
import type { HomePage, HomePosterMode } from "./home";
import { hostInvitationExpiry } from "./host-invitation";
import { hashHostInvitationToken } from "./host-invitation-token";
import type { Limits } from "./limits";
import type { OperatorSeat, RegistrationMode } from "./registration";

// The instance settings row always exists: the migration that made the table put it there.

export async function registrationMode(): Promise<RegistrationMode> {
  const [settings] = await getDb().select({ mode: instanceSettings.registrationMode }).from(instanceSettings);
  return settings.mode;
}

export async function setRegistrationMode(mode: RegistrationMode): Promise<void> {
  await getDb().update(instanceSettings).set({ registrationMode: mode });
}

// Cached per request: the settings page and the checks that act on a limit may both ask.
export const instanceLimits = cache(async (): Promise<Limits> => {
  const [settings] = await getDb()
    .select({
      maxEventsPerHost: instanceSettings.maxEventsPerHost,
      maxRsvpsPerEvent: instanceSettings.maxRsvpsPerEvent,
      maxPhotosPerEvent: instanceSettings.maxPhotosPerEvent,
      retentionDays: instanceSettings.retentionDays,
      maxPhotoMb: instanceSettings.maxPhotoMb,
      maxVideoMb: instanceSettings.maxVideoMb,
      maxVideoMinutes: instanceSettings.maxVideoMinutes,
      maxEventStorageMb: instanceSettings.maxEventStorageMb,
      maxSiteStorageMb: instanceSettings.maxSiteStorageMb,
      albumReminderDefaultDays: instanceSettings.albumReminderDefaultDays,
    })
    .from(instanceSettings);
  return settings;
});

// The Storage card's switch (M7 ticket 03): whether a lighter copy is made of videos that need
// one. Read when a video is processed (ticket 06), through the caller's `db` where it has one.
export async function videoProcessing(db: Db = getDb()): Promise<boolean> {
  const [settings] = await db.select({ on: instanceSettings.videoProcessing }).from(instanceSettings);
  return settings.on;
}

// The site's video caps, read by the queue outside any request (ticket 06).
export async function videoLimits(db: Db = getDb()): Promise<{ maxVideoMb: number; maxVideoMinutes: number }> {
  const [row] = await db.select({ maxVideoMb: instanceSettings.maxVideoMb, maxVideoMinutes: instanceSettings.maxVideoMinutes }).from(instanceSettings);
  return row;
}

export async function setVideoProcessing(on: boolean): Promise<void> {
  await getDb().update(instanceSettings).set({ videoProcessing: on });
}

// The Storage card's 4K switch (M8 ticket 04): whether a 4K original that is not H.264 also gets a
// 4K copy that plays everywhere. Read when a video's sizes are worked out.
export async function videoFourKCopy(db: Db = getDb()): Promise<boolean> {
  const [settings] = await db.select({ on: instanceSettings.videoFourKCopy }).from(instanceSettings);
  return settings.on;
}

export async function setVideoFourKCopy(on: boolean): Promise<void> {
  await getDb().update(instanceSettings).set({ videoFourKCopy: on });
}

// The worker container's heartbeat (ticket 08): written every minute by the worker, read by the
// Storage card.
export async function videoWorkerSeenAt(): Promise<Date | undefined> {
  const [row] = await getDb().select({ seenAt: instanceSettings.videoWorkerSeenAt }).from(instanceSettings);
  return row.seenAt ?? undefined;
}

export async function markVideoWorkerSeen(now: Date): Promise<void> {
  await getDb().update(instanceSettings).set({ videoWorkerSeenAt: now });
}

// Cached per request: the header, the page and the settings card may all ask. Posters that have
// left the gallery since they were chosen are dropped as they are read.
export const homePage = cache(async (): Promise<HomePage> => {
  const [settings] = await getDb()
    .select({
      instanceName: instanceSettings.instanceName,
      welcomeLine: instanceSettings.welcomeLine,
      posters: instanceSettings.homePosters,
      posterIds: instanceSettings.homePosterIds,
      showOperator: instanceSettings.showOperator,
    })
    .from(instanceSettings);
  return {
    ...settings,
    // The column's check keeps it to the three modes.
    posters: settings.posters as HomePosterMode,
    posterIds: settings.posterIds.filter((id): id is GalleryPosterId => findGalleryPoster(id) !== undefined),
  };
});

export async function setHomePage(page: HomePage): Promise<void> {
  await getDb()
    .update(instanceSettings)
    .set({
      instanceName: page.instanceName,
      welcomeLine: page.welcomeLine,
      homePosters: page.posters,
      homePosterIds: page.posterIds,
      showOperator: page.showOperator,
    });
}

// Saving the period takes off every retention mark it no longer bears out (retention/plan.ts,
// staleMarks): with Keep forever all of them, so that a period set again later warns the hosts
// afresh and gives them their 30 days again, rather than deleting at its first sweep an event warned
// before (spec, "Retention"). Updating the row waits for a sweep under way, which holds it shared,
// so the marks that sweep makes are among those read here, and the next sweep waits for this one.
export async function setInstanceLimits(limits: Limits): Promise<void> {
  const now = new Date();
  await getDb().transaction(async (tx) => {
    await tx.update(instanceSettings).set(limits);
    const marked = await tx
      .select({
        id: event.id,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        allDay: event.allDay,
        timeZone: event.timeZone,
        retentionWarnedAt: event.retentionWarnedAt,
      })
      .from(event)
      .where(isNotNull(event.retentionWarnedAt));
    for (const ids of chunks(staleMarks(marked, now, limits.retentionDays), 1000)) {
      await tx.update(event).set({ retentionWarnedAt: null }).where(inArray(event.id, ids));
    }
  });
}

// Cached per request: the header and the page both ask.
export const isOperator = cache(async (hostId: string): Promise<boolean> => {
  const [settings] = await getDb().select({ operatorId: instanceSettings.operatorId }).from(instanceSettings);
  return settings.operatorId === hostId;
});

// Whether this host is the operator and has not yet been shown the welcome sheet on their
// dashboard. Not cached: dismissing it must show on the very next read.
export async function operatorToWelcome(hostId: string): Promise<boolean> {
  const [settings] = await getDb()
    .select({ operatorId: instanceSettings.operatorId, welcomedId: instanceSettings.welcomedOperatorId })
    .from(instanceSettings);
  return settings.operatorId === hostId && settings.welcomedId !== hostId;
}

export async function markOperatorWelcomed(hostId: string): Promise<void> {
  await getDb().update(instanceSettings).set({ welcomedOperatorId: hostId });
}

// The operator account's email, which is where reports go (not OPERATOR_CONTACT_EMAIL, the public
// address); nothing while the instance has no operator.
export async function operatorEmail(): Promise<string | undefined> {
  const [row] = await getDb()
    .select({ email: user.email })
    .from(instanceSettings)
    .innerJoin(user, eq(user.id, instanceSettings.operatorId));
  return row?.email;
}

// The operator's display name, for "Run by" on the home page; null while the instance has no
// operator.
export async function operatorName(): Promise<string | null> {
  const [row] = await getDb()
    .select({ name: user.name })
    .from(instanceSettings)
    .innerJoin(user, eq(user.id, instanceSettings.operatorId));
  return row?.name ?? null;
}

export async function hasAccounts(): Promise<boolean> {
  const [any] = await getDb().select({ id: user.id }).from(user).limit(1);
  return any !== undefined;
}

// A sign-up with the setup link that finds the instance empty takes it, in one statement: the settings row is locked
// while it is written, so of two first sign-ups at once only one sees no claim and makes it. The
// claim is kept until that account exists (seatFirstAccount below). The same email may claim again,
// should its first try have failed before the account was made.
export async function claimEmptyInstance(email: string): Promise<boolean> {
  const claimed = await getDb()
    .update(instanceSettings)
    .set({ firstAccountEmail: email })
    .where(
      and(
        sql`not exists (select 1 from ${user})`,
        or(isNull(instanceSettings.firstAccountEmail), eq(instanceSettings.firstAccountEmail, email)),
      ),
    )
    .returning({ id: instanceSettings.id });
  return claimed.length > 0;
}

// "Run by" is the operator's own consent to be named on the home page, so it does not pass to
// whoever takes the seat next: whenever the seat changes hands it is turned off in the same update,
// and stays as it was when the seat stays where it is.
const showOperatorAfter = (newOperator: SQL) =>
  sql`case when ${instanceSettings.operatorId} is not distinct from ${newOperator} then ${instanceSettings.showOperator} else false end`;

// Once a new host's account exists: if it took the empty instance, it becomes the operator,
// unless the account OPERATOR_EMAIL names was seated in the meantime. There is one operator
// whatever happens: it is one column.
export async function seatFirstAccount(host: { id: string; email: string }): Promise<void> {
  await getDb()
    .update(instanceSettings)
    .set({
      operatorId: sql`coalesce(${instanceSettings.operatorId}, ${host.id}::uuid)`,
      showOperator: showOperatorAfter(sql`coalesce(${instanceSettings.operatorId}, ${host.id}::uuid)`),
      firstAccountEmail: null,
    })
    .where(eq(instanceSettings.firstAccountEmail, host.email));
}

// The account OPERATOR_EMAIL names takes the operator's seat as operatorEmailSeat allows: in place
// of whoever holds it, or only while nobody does, which the statement itself checks.
export async function takeOperatorSeat(hostId: string, seat: OperatorSeat): Promise<void> {
  if (seat === "none") return;
  await getDb()
    .update(instanceSettings)
    .set({ operatorId: hostId, showOperator: showOperatorAfter(sql`${hostId}::uuid`) })
    .where(seat === "takeIfEmpty" ? isNull(instanceSettings.operatorId) : undefined);
}

export async function findAccountByEmail(email: string): Promise<{ id: string; emailVerified: boolean } | undefined> {
  const [found] = await getDb().select({ id: user.id, emailVerified: user.emailVerified }).from(user).where(eq(user.email, email));
  return found;
}

export type HostInvitation = typeof hostInvitation.$inferSelect;

export async function createHostInvitation(tokenHash: string, email: string | null, now: Date): Promise<void> {
  await getDb().insert(hostInvitation).values({ tokenHash, email, createdAt: now, expiresAt: hostInvitationExpiry(now) });
}

export async function listHostInvitations(): Promise<HostInvitation[]> {
  return getDb().select().from(hostInvitation).orderBy(desc(hostInvitation.createdAt));
}

export async function findHostInvitation(token: string): Promise<HostInvitation | undefined> {
  const [found] = await getDb()
    .select()
    .from(hostInvitation)
    .where(eq(hostInvitation.tokenHash, hashHostInvitationToken(token)));
  return found;
}

// Uses up a pending host invitation for this sign-up, or finds it unusable, in one statement: of
// two sign-ups racing on one link, the second finds it already used. The conditions are
// hostInvitationState's "pending".
export async function redeemHostInvitation(token: string, email: string, now: Date): Promise<boolean> {
  const used = await getDb()
    .update(hostInvitation)
    .set({ usedAt: now, usedByEmail: email })
    .where(
      and(
        eq(hostInvitation.tokenHash, hashHostInvitationToken(token)),
        isNull(hostInvitation.usedAt),
        isNull(hostInvitation.revokedAt),
        gt(hostInvitation.expiresAt, now),
      ),
    )
    .returning({ id: hostInvitation.id });
  return used.length > 0;
}

// Only an invitation nobody has used can be revoked; one used a moment earlier stays used.
export async function revokeHostInvitation(id: string, now: Date): Promise<void> {
  await getDb()
    .update(hostInvitation)
    .set({ revokedAt: now })
    .where(and(eq(hostInvitation.id, id), isNull(hostInvitation.usedAt), isNull(hostInvitation.revokedAt)));
}
