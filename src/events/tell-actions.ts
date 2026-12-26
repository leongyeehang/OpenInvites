"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { requireHost } from "@/auth/session";
import type { FormState } from "@/lib/form-state";
import { isMailConfigured } from "@/mail/config";
import { kickMailWorker } from "@/mail/worker";
import { consume } from "@/rate-limit/rate-limit";
import { findHostEvent } from "./repository";
import { markPlanTold, tellGuestsOfChange } from "./tell-guests";

// The host's answer to "your guests still have the old time" (plan-change-notice.tsx): email them,
// or say there is no need. Either takes the notice away, for every host of the event.
export async function tellGuestsAction(eventId: string): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Events.planChange")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !isMailConfigured()) return undefined;
  // Counted once however many guests it reaches, as an announcement is.
  if (!(await consume("mail", await headers())).allowed) return { error: t("tooFast") };
  if ((await tellGuestsOfChange(host.id, event.id)) > 0) after(kickMailWorker);
  revalidatePath(`/events/${event.id}`);
  return undefined;
}

export async function guestsKnowAction(eventId: string): Promise<void> {
  const host = await requireHost();
  await markPlanTold(host.id, eventId);
  revalidatePath(`/events/${eventId}`);
}
