"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { requireHost } from "@/auth/session";
import { getDb } from "@/db/client";
import { acceptsRsvps } from "@/events/access";
import { findEventBySlug, findHostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import { findInviteOnThisDevice } from "@/invites/device";
import { gateFor } from "@/invites/gate";
import { parseAnswers, type AnswerFields } from "@/questions/answers";
import { listQuestions } from "@/questions/repository";
import type { FormState } from "@/lib/form-state";
import { isMailConfigured } from "@/mail/config";
import { kickMailWorker } from "@/mail/worker";
import { consume } from "@/rate-limit/rate-limit";
import { checkTurnstile } from "@/turnstile/verify";
import { admit } from "./admission";
import { confirmsReply } from "./confirmation";
import { proveEmail } from "./email-code";
import { parseHostEdit, parseRsvpForm, type RsvpFormFields } from "./form";
import { findRsvpOnThisDevice, guestRsvp, type SaveRsvpResult } from "./guest";
import { repliesAtLimit } from "./limit";
import { tellWebhooks } from "@/webhooks";
import { redrawEvent } from "@/workspace/redraw";
import { notifyHostsOfRsvp } from "./notify-hosts";
import { approveAll, approveRsvp, countHeadcount, countItemsOf, declineRsvp, deleteRsvp, editRsvpAsHost, moveToGoing, saveRsvp } from "./repository";
import { rsvpCookieName, rsvpCookieOptions } from "./token";
import { needsCode } from "./verification";
import { eventPaths } from "@/events/slug";

function fields(formData: FormData): RsvpFormFields {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    status: text("status"),
    name: text("name"),
    plusOnes: text("plusOnes"),
    plusOneNames: formData.getAll("plusOneNames").map((value) => (typeof value === "string" ? value : "")),
    email: text("email"),
    phone: text("phone"),
  };
}

// The questions step posts an answer against each question's id, once per pick.
function answersFrom(formData: FormData): AnswerFields {
  const given: AnswerFields = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("answer:") && typeof value === "string") (given[key.slice("answer:".length)] ??= []).push(value);
  }
  return given;
}

// A write of an RSVP that promoted guests from the waitlist, that a host approved, or that is
// confirmed to its guest, queued the email in its transaction: it goes as soon as the action has
// answered.
function sendQueuedMail(mailed: boolean): void {
  if (mailed) after(kickMailWorker);
}

// Every answer counts against the RSVP limit before anything is looked up, so that neither a
// flood of RSVPs nor a search for event links gets far through here. When the host has the email
// proven by a code, an answer is saved only once the guest has entered the code sent to it
// (email-code.ts); until then nothing is written but the code.
//
// When the operator has Turnstile on, every answer passes its check next, before anything else
// (spec, "Turnstile"): the first, "Send it again", and the one with the code, since a wrong, dead
// or made-up code is answered with a new one, sent to whatever address the answer names.
export async function saveRsvpAction(slug: string, formData: FormData): Promise<SaveRsvpResult> {
  const requestHeaders = await headers();
  if (!(await consume("rsvp", requestHeaders)).allowed) return { error: "tooFast" };
  if ((await checkTurnstile(formData, requestHeaders)) === "failed") return { error: "checkFailed" };
  const event = await findEventBySlug(slug);
  if (!event || !acceptsRsvps(event.state)) return { error: "closed" };
  // An invite-only event takes a reply only from a device that is in (invites/gate.ts).
  if ((await gateFor(event)).page !== "invitation") return { error: "closed" };

  const parsed = parseRsvpForm(fields(formData), event);
  if (!parsed.ok) return { error: parsed.error };

  const answers = parseAnswers(answersFrom(formData), await listQuestions(event.id), parsed.input.status);
  if (!answers.ok) return { error: answers.error };

  // Checked again under the event's lock as the reply is written (repository.ts); here first, so
  // that no code is sent for a reply the event cannot take. A guest with no RSVP on this device who
  // opened a personal invite to the event that nobody has replied through replies through it; one
  // who has an RSVP here changes that one, whatever invite they opened (invites/device.ts).
  const mine = await findRsvpOnThisDevice(event.id);
  const invite = mine ? undefined : await findInviteOnThisDevice(event.id);
  if (!mine && (await repliesAtLimit(event.id))) return { error: "limitReached" };
  // So too a Going guest who brings more people than there is room for: they are told how many may
  // come before their email is proven, so no code is sent, nor a right one used up, for a save the
  // event cannot take. Only a guest already Going can be refused so (admission.ts).
  if (mine && event.capacity !== null) {
    const admitted = admit({
      approvalRequired: event.approvalRequired,
      capacity: event.capacity,
      headcount: await countHeadcount(event.id, getDb(), mine.rsvp.id),
      invited: false,
      wanted: parsed.input.status,
      party: 1 + parsed.input.plusOnes,
      current: { status: mine.rsvp.status, approval: mine.rsvp.approval, party: 1 + mine.rsvp.plusOnes },
    });
    if ("refused" in admitted) return { error: "capacityFull", placesLeft: admitted.placesLeft };
  }

  // Once the answer would be taken, its email is proven first when the host asks for it. The email
  // on the guest's personal invite is the host's word for it, so it is proven as it is, with no
  // code (spec, "Contact details").
  const { email } = parsed.input;
  let proven = !!email && email === invite?.email;
  if (!proven && email && needsCode({ verifyEmail: event.verifyEmail, emailField: event.emailField, mailConfigured: isMailConfigured(), email, current: mine?.rsvp })) {
    const proof = await proveEmail(event, email, formData.get("code"), requestHeaders);
    if (proof !== "proven") return proof;
    proven = true;
  }

  // The language the guest answers in is the one their mail about the event is written in.
  const locale = await getLocale();
  // The approval and the capacity decide what the reply becomes, in the transaction that writes it:
  // waiting for the host, Going, on the waitlist, or refused when a Going guest brings more people
  // than there is room for. The answers are saved with it, and the email that confirms it is queued
  // with it, unless this client has caused as many as the instance allows to addresses nobody has
  // proven (rate-limit/config.ts).
  const confirm = isMailConfigured() && confirmsReply(parsed.input, mine?.rsvp) && (proven || (await consume("confirmation", requestHeaders)).allowed);
  const outcome = await saveRsvp(event.id, { ...parsed.input, locale }, mine, proven, invite, { answers: answers.answers, confirm });
  if ("refused" in outcome) {
    return outcome.refused === "capacityFull" ? { error: "capacityFull", placesLeft: outcome.placesLeft } : { error: outcome.refused };
  }
  const { saved, written, previous, waitlistPosition, mailed } = outcome;
  sendQueuedMail(mailed);
  const jar = await cookies();
  if (saved.token && jar.get(rsvpCookieName(event.id))?.value !== saved.token) {
    // A new RSVP, or one this device held only by the personal invite it opened: this device now
    // remembers the guest, so the link finds their answer next time. One saved through a personal
    // invite is remembered by the invite's token, its edit token. A reply made before its invite,
    // held here only through the invite, has no edit token on this device (MyRsvp), and the device
    // keeps finding it through the invite (M6 ticket 08).
    jar.set(rsvpCookieName(event.id), saved.token, rsvpCookieOptions());
  }
  // Once the RSVP is saved and remembered, so that nothing about the hosts' email can undo either.
  // The hosts hear of what the guest did, not of a promotion it led to.
  await notifyHostsOfRsvp(event, previous, written, saved.rsvp);
  // The guest list is a reward for answering, so it unlocks without waiting for a reload.
  for (const path of eventPaths(event)) revalidatePath(path);
  return { saved: guestRsvp(saved, waitlistPosition) };
}

// Withdrawing: the RSVP goes, and so does this device's memory of it. A guest may withdraw from
// an event that no longer takes answers. Counted against the RSVP limit before anything is
// looked up, as an answer is. What the guest added to the album goes with it, so unless they have
// been told (`knowing`), one who added anything is answered with how much, and nothing goes yet.
export async function removeRsvpAction(slug: string, knowing = false): Promise<{ error?: "tooFast"; items?: number }> {
  if (!(await consume("rsvp", await headers())).allowed) return { error: "tooFast" };
  const event = await findEventBySlug(slug);
  if (!event || (await gateFor(event)).page !== "invitation") return {};
  const mine = await findRsvpOnThisDevice(event.id);
  const items = mine && !knowing ? await countItemsOf(mine.rsvp.id) : 0;
  if (items > 0) return { items };
  const { removed, mailed } = mine ? await deleteRsvp(event.id, mine.rsvp.id, "guest") : { removed: undefined, mailed: false };
  sendQueuedMail(mailed);
  (await cookies()).delete(rsvpCookieName(event.id));
  await notifyHostsOfRsvp(event, removed, undefined);
  for (const path of eventPaths(event)) revalidatePath(path);
  return {};
}

// A host changing a guest's RSVP on their own guest list. The host's form carries every field
// it sets, the email and the phone number among them, filled with what is stored, so a save
// keeps what the host left alone.
export async function editGuestAction(
  eventId: string,
  rsvpId: string,
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Guests")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return { error: t("errors.notFound") };

  const parsed = parseHostEdit(fields(formData), event);
  if (!parsed.ok) return { error: t(`errors.${parsed.error}`) };

  const changed = await editRsvpAsHost(event.id, rsvpId, parsed.edit);
  if (changed) {
    sendQueuedMail(changed.mailed);
    await notifyHostsOfRsvp(event, changed.previous, changed.current, changed.stands);
  }
  redrawEvent(eventId);
  return { success: t("saved") };
}

// The host's Move to Going on a waitlisted guest's row (spec, story 145): never refused by the
// capacity. The guest is emailed as a promoted guest is, and the hosts are told as of any change a
// host makes.
export async function moveToGoingAction(eventId: string, rsvpId: string): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return;
  const moved = await moveToGoing(event.id, rsvpId);
  if (moved) {
    sendQueuedMail(moved.mailed);
    await notifyHostsOfRsvp(event, moved.previous, moved.current);
  }
  redrawEvent(eventId);
}

// The host's Approve on a reply waiting for their approval, or one they declined (spec,
// "Approval"): the guest is on the list, Going or on the waitlist as the capacity has it, and is
// emailed. A host's own decision, so the hosts are not emailed about it.
export async function approveGuestAction(eventId: string, rsvpId: string): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return;
  const approved = await approveRsvp(event.id, rsvpId);
  if (approved) {
    sendQueuedMail(approved.mailed);
    await tellWebhooks(event.id, "reply.saved", { reply: approved.current, previous: approved.previous });
  }
  redrawEvent(eventId);
}

// Approve all, where more than one waits: each as one Approve would have it, in the order they
// replied, so those past the capacity join the waitlist, and each who gave an email is told.
export async function approveAllAction(eventId: string): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Workspace.people")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return { error: (await getTranslations("Guests"))("errors.notFound") };
  const { approved, mailed } = await approveAll(event.id);
  sendQueuedMail(mailed);
  redrawEvent(eventId);
  return { success: t("approvedAll", { count: approved }) };
}

// The host's Decline on a reply waiting for their approval (spec, "Approval"). Nobody is emailed:
// the guest's page says so when they return.
export async function declineGuestAction(eventId: string, rsvpId: string): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return;
  const declined = await declineRsvp(event.id, rsvpId);
  if (declined) await tellWebhooks(event.id, "reply.saved", { reply: declined.current, previous: declined.previous });
  redrawEvent(eventId);
}

// A host taking a guest's RSVP off the list. One made through a personal invite takes the invite
// with it (repository.ts, deleteRsvp).
export async function removeGuestAction(eventId: string, rsvpId: string): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return;
  const { removed, mailed } = await deleteRsvp(event.id, rsvpId, "host");
  sendQueuedMail(mailed);
  await notifyHostsOfRsvp(event, removed, undefined);
  redrawEvent(eventId);
}
