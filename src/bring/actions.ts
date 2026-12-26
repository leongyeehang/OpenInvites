"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { findEventBySlug } from "@/events/repository";
import { eventPaths } from "@/events/slug";
import { gateFor } from "@/invites/gate";
import { isUuid } from "@/lib/uuid";
import { consume } from "@/rate-limit/rate-limit";
import { findRsvpOnThisDevice } from "@/rsvps/guest";
import { brings } from "./list";
import { takesBring } from "./open";
import { changeBring } from "./repository";

export type BringRefusal = "tooFast" | "closed" | "full";

// A guest says they will bring one more of a thing, or one fewer. Counted as a vote is, before
// anything is looked up: a tap each, so a few of them must not use up a guest's replies. It is the reply on this device that brings it, never a name posted.
export async function bringAction(slug: string, itemId: string, change: 1 | -1): Promise<{ error?: BringRefusal }> {
  if (!(await consume("vote", await headers())).allowed) return { error: "tooFast" };
  const event = await findEventBySlug(slug);
  if (!event || !isUuid(itemId) || (change !== 1 && change !== -1)) return { error: "closed" };
  if ((await gateFor(event)).page !== "invitation" || !takesBring(event, new Date())) return { error: "closed" };
  const mine = await findRsvpOnThisDevice(event.id);
  if (!mine || !brings(mine.rsvp)) return { error: "closed" };
  const outcome = await changeBring(event.id, itemId, mine.rsvp.id, change);
  for (const path of eventPaths(event)) revalidatePath(path);
  return outcome === "saved" ? {} : { error: outcome === "full" ? "full" : "closed" };
}
