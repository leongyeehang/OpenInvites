"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { requireHost, requireOperator } from "@/auth/session";
import { findHostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import type { FormState } from "@/lib/form-state";
import { consume } from "@/rate-limit/rate-limit";
import { dismissFailedMailOf, retryAllFailedMail, retryFailedMailOf } from "./failed";
import { kickMailWorker } from "./worker";

// Every management page may show the notice (failed-mail-notice.tsx), so each is drawn again.
const redraw = (eventId: string) => revalidatePath(`/events/${eventId}`, "layout");

export async function retryFailedMailAction(eventId: string): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("FailedMail")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return undefined;
  // It sends mail, so it counts against the mail limit as sending an invitation does.
  if (!(await consume("mail", await headers())).allowed) return { error: t("tooFast") };
  await retryFailedMailOf(event.id);
  after(kickMailWorker);
  redraw(event.id);
  return { success: t("retrying") };
}

export async function dismissFailedMailAction(eventId: string): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return;
  await dismissFailedMailOf(event.id);
  redraw(event.id);
}

export async function retryAllFailedMailAction(): Promise<void> {
  await requireOperator();
  await retryAllFailedMail();
  after(kickMailWorker);
  revalidatePath("/instance");
}
