import { and, asc, eq, lte, notInArray, sql } from "drizzle-orm";
import { after } from "next/server";
import { randomUUID } from "node:crypto";

import { getDb, type Db } from "@/db/client";
import { event, webhookOutbox } from "@/db/schema";
import { baseUrl } from "@/instance/env";
import { nextAttempt } from "@/mail/retry";
import { webhookConfig } from "./config";
import { webhookBody, webhookSignature, type WebhookData, type WebhookType } from "./payload";

const TIMEOUT_MS = 10_000;

const LEASE_MS = 60_000;
const ROWS_AT_ONCE = 1000;

// Queues a message for each address the operator gave about each thing that happened, from the
// request that made it happen, in its transaction where it has one, or from the clock. Like the
// hosts' email it never throws: what happened is saved whether or not it can be told.
export async function tellWebhooks(eventId: string, type: WebhookType, data: WebhookData | WebhookData[] = {}, { fromClock = false, tx }: { fromClock?: boolean; tx?: Db } = {}): Promise<void> {
  try {
    const { urls } = webhookConfig();
    const each = Array.isArray(data) ? data : [data];
    if (urls.length === 0 || each.length === 0) return;
    // Within a transaction this one is a savepoint, so failing here undoes nothing else.
    await (tx ?? getDb()).transaction(async (own) => {
      const [found] = await own.select().from(event).where(eq(event.id, eventId));
      if (!found) return;
      const at = new Date();
      const rows = each.flatMap((one) =>
        urls.map((url) => {
          const id = randomUUID();
          return { id, eventId, url, body: webhookBody({ id, type, at }, found, `${baseUrl()}/events/${eventId}`, one) };
        }),
      );
      for (let from = 0; from < rows.length; from += ROWS_AT_ONCE) await own.insert(webhookOutbox).values(rows.slice(from, from + ROWS_AT_ONCE));
    });
    if (fromClock) void sendWebhooks();
    else after(sendWebhooks);
  } catch (error) {
    console.error(`Webhooks: could not queue ${type} of event ${eventId}:`, error);
  }
}

// The runs a kick and the clock share, one for each address, on the process's global object as the
// mail worker's is. Each address has its own, so one that does not answer holds up no other.
const SHARED = Symbol.for("openinvites.webhooks");
type Run = { running: boolean; again: boolean };

export async function sendWebhooks(): Promise<void> {
  const { urls, secret } = webhookConfig();
  // A container that was given no address leaves the messages to one that was.
  if (urls.length === 0) return;
  const global = globalThis as { [SHARED]?: Map<string, Run> };
  const runs = (global[SHARED] ??= new Map());
  await Promise.all([dropUnnamed(urls), ...urls.map((url) => sendTo(url, secret, runs))]);
}

async function sendTo(url: string, secret: string | undefined, runs: Map<string, Run>): Promise<void> {
  const run = runs.get(url) ?? { running: false, again: false };
  runs.set(url, run);
  if (run.running) {
    run.again = true;
    return;
  }
  run.running = true;
  try {
    do {
      run.again = false;
      while (await sendOne(url, secret));
    } while (run.again);
  } catch (error) {
    console.error("Webhooks: sending failed:", error);
  } finally {
    run.running = false;
  }
}

// Messages to an address the operator has since taken away go unsent.
async function dropUnnamed(urls: string[]): Promise<void> {
  try {
    await getDb().delete(webhookOutbox).where(and(notInArray(webhookOutbox.url, urls), lte(webhookOutbox.sendAfter, new Date())));
  } catch (error) {
    console.error("Webhooks: could not clear the messages to an address no longer set:", error);
  }
}

// One message. It is claimed by putting it off for longer than an answer may take, so nothing is
// locked while the address is asked and a process that stops halfway leaves it to be sent again;
// then it goes, or is tried on the times an email is (mail/retry.ts), or is dropped once those run out.
async function sendOne(url: string, secret: string | undefined): Promise<boolean> {
  const db = getDb();
  const now = new Date();
  const due = db
    .select({ id: webhookOutbox.id })
    .from(webhookOutbox)
    .where(and(eq(webhookOutbox.url, url), lte(webhookOutbox.sendAfter, now)))
    .orderBy(asc(webhookOutbox.createdAt), asc(webhookOutbox.id))
    .limit(1)
    .for("update", { skipLocked: true });
  const [row] = await db
    .update(webhookOutbox)
    .set({ attempts: sql`${webhookOutbox.attempts} + 1`, sendAfter: new Date(now.getTime() + LEASE_MS) })
    .where(eq(webhookOutbox.id, due))
    .returning();
  if (!row) return false;
  const failure = await post(url, row.body, secret);
  const retryAt = failure && nextAttempt(row.attempts, new Date());
  if (retryAt) await db.update(webhookOutbox).set({ sendAfter: retryAt }).where(eq(webhookOutbox.id, row.id));
  else await db.delete(webhookOutbox).where(eq(webhookOutbox.id, row.id));
  // The address may hold a key, so the log names its host alone.
  if (failure) console.error(`Webhooks: ${new URL(url).host} did not take a message (${failure})${retryAt ? ", which will be tried again" : ` after ${row.attempts} attempts, and it was dropped`}.`);
  return true;
}

// Why it was not taken, or nothing. A redirect is not followed: the operator names where messages go.
async function post(url: string, body: string, secret: string | undefined): Promise<string | undefined> {
  const timestamp = Math.floor(Date.now() / 1000);
  try {
    const response = await fetch(url, {
      method: "POST",
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "OpenInvites",
        "X-OpenInvites-Timestamp": String(timestamp),
        ...(secret ? { "X-OpenInvites-Signature": webhookSignature(secret, timestamp, body) } : {}),
      },
    });
    await response.body?.cancel();
    return response.ok ? undefined : `answered ${response.status}`;
  } catch (error) {
    return error instanceof Error && error.name === "TimeoutError" ? "no answer in time" : "could not be reached";
  }
}
