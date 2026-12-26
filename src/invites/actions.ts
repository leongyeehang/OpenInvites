"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { requireHost, type Host } from "@/auth/session";
import { getDb } from "@/db/client";
import { findHostEvent, setLettersEnabled, type HostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import type { FormState } from "@/lib/form-state";
import { isUuid } from "@/lib/uuid";
import { isMailConfigured } from "@/mail/config";
import { guestMails } from "@/mail/guest-mail";
import { queueMail } from "@/mail/outbox";
import { kickMailWorker } from "@/mail/worker";
import { consume } from "@/rate-limit/rate-limit";
import { invitationMail } from "./invitation-mail";
import { MAX_INVITES, parseInvite, parseInviteLines, parseLetter } from "./invite";
import { listPastGuests } from "./past-guests";
import { createInvite, createInvites, deleteInvite, findInviteById, listUnsentInvites, markInvitesSent, updateInviteLetter, type SentInvite } from "./repository";

// A host's personal invites are part of who is coming, so whoever may manage the guest list may
// make and delete them (hosts/role.ts). Both pages that show them are drawn again: the invites
// page, and the guest list, whose Invited section lists those nobody has replied through.
function revalidateInvites(eventId: string): void {
  revalidatePath(`/events/${eventId}/invites`);
  revalidatePath(`/events/${eventId}/guests`);
}

// What a form posted under a name, or nothing.
function posted(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// Making one personal invite: a name and, if the host gives them, an email and a phone (spec,
// "Personal invite links"; M6 spec, "The invite list"), and the host's letter when the event has
// personal letters on, which is when the form offers one. The link is on the invites page from
// then on, for the host to copy.
export async function createInviteAction(eventId: string, _: FormState, formData: FormData): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Invites")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return { error: t("errors.notFound") };

  const parsed = parseInvite({
    name: posted(formData, "name"),
    email: posted(formData, "email"),
    phone: posted(formData, "phone"),
    letter: event.lettersEnabled ? posted(formData, "letter") : "",
  });
  if (!parsed.ok) return { error: t(`errors.${parsed.error}`) };

  const made = await createInvite(event.id, parsed.invite);
  if (!made) return { error: t("full", { max: MAX_INVITES }) };
  revalidateInvites(event.id);
  return { success: t("made", { name: made.name }) };
}

// "Add several" (M6 spec, "The invite list"): one person per line, made all at once or, when a
// line is wrong or the event cannot carry them all, not at all, saying which line or why.
export async function createInvitesAction(eventId: string, _: FormState, formData: FormData): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Invites")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return { error: t("errors.notFound") };

  const parsed = parseInviteLines(posted(formData, "people"));
  if (!parsed.ok) return { error: t("errors.line", { line: parsed.line, error: t(`errors.${parsed.error}`) }) };

  const made = await createInvites(event.id, parsed.invites);
  if (!made) return { error: t("errors.tooManyAtOnce", { max: MAX_INVITES }) };
  revalidateInvites(event.id);
  return { success: t("madeMany", { count: made.length }) };
}

// Inviting guests of an earlier event again: an invite each for those the host ticked, all at once or
// not at all. Whom they may invite is read again here, never taken from the form, so nobody is
// invited twice and an address its guest stopped stays behind. Nothing is sent until the host sends it.
export async function inviteAgainAction(eventId: string, fromEventId: string, _: FormState, formData: FormData): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Invites")]);
  if (!isUuid(fromEventId)) return { error: t("errors.notFound") };
  const [event, from] = await Promise.all([findHostEvent(host.id, eventId), findHostEvent(host.id, fromEventId)]);
  if (!event || !from || !can(event.role, "guests") || !can(from.role, "guests")) return { error: t("errors.notFound") };

  const ticked = new Set(formData.getAll("person"));
  const made = await createInvites(event.id, async (tx) =>
    (await listPastGuests(host.id, from.id, event.id, tx)).filter(({ id }) => ticked.has(id)).map(({ name, email, phone }) => ({ name, email, phone, letter: "" })),
  );
  if (!made) return { error: t("errors.tooManyAtOnce", { max: MAX_INVITES }) };
  if (made.length === 0) return { error: t("again.nobodyTicked") };
  revalidateInvites(event.id);
  return { success: t("madeMany", { count: made.length }) };
}

// What saving a letter did: why not, or that it was saved, with the letter as it was kept, which
// the field then shows (letter-field.tsx).
export type LetterState = (NonNullable<FormState> & { letter?: string }) | undefined;

// The host's letter to one guest (M6 spec, "Personal letters"), written on its row of the invites
// page; an empty one takes the letter away.
export async function saveLetterAction(eventId: string, id: string, _: LetterState, formData: FormData): Promise<LetterState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Invites")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests") || !isUuid(id)) return { error: t("errors.notFound") };

  const parsed = parseLetter(posted(formData, "letter"));
  if (!parsed.ok) return { error: t(`errors.${parsed.error}`) };
  if (!(await updateInviteLetter(event.id, id, parsed.letter))) return { error: t("errors.inviteGone") };
  revalidateInvites(event.id);
  return { success: t("letterSaved"), letter: parsed.letter };
}

// Personal letters on or off for the event, from the switch at the top of the invites page.
export async function setLettersEnabledAction(eventId: string, on: boolean): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return;
  await setLettersEnabled(event.id, on === true);
  revalidateInvites(event.id);
}

// Marks the invitations as sent and queues them, in one transaction, so none is ever marked that
// was not queued. Each is in the event's language, which the host writes the letters in, and ends
// with the invitation's footer and its stop link (M6 spec, "The invitation email"). The host who
// sends them is the one who invited the guest. One the mail server will not take is said later, on
// this page (mail/failed.ts).
async function sendInvitations(event: HostEvent, host: Host, ids: string[], options?: { unsentOnly: boolean }): Promise<SentInvite[]> {
  const sent = await getDb().transaction(async (tx) => {
    const marked = await markInvitesSent(event.id, ids, new Date(), options, tx);
    const guests = marked.map((invite) => ({ ...invite, locale: event.locale }));
    await queueMail(await guestMails(event, guests, (invite, t) => invitationMail(event, invite, host.name, t), "invitation"), tx);
    return marked;
  });
  if (sent.length > 0) after(kickMailWorker);
  return sent;
}

// The invitation emailed to one guest, from the Send on their row, or again from Send again
// (M6 spec, "The invitation email"): only when the site has mail, while the event is published
// (a draft's link does not open yet), and to an invite with an email whose guest has not stopped
// mail. An invite deleted meanwhile, from another tab, is said to be gone, and costs nothing;
// otherwise the send counts once against the mail limit, before anything is written.
export async function sendInviteAction(eventId: string, id: string): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Invites")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests") || !isUuid(id)) return { error: t("errors.notFound") };
  if (!isMailConfigured()) return { error: t("errors.noMail") };
  if (event.state !== "published") return { error: t("sendWhenPublished") };
  if (!(await findInviteById(event.id, id))) return { error: t("errors.inviteGone") };

  if (!(await consume("mail", await headers())).allowed) return { error: t("errors.tooFast") };
  const [sent] = await sendInvitations(event, host, [id]);
  if (!sent) return { error: t("errors.noMail") };
  revalidateInvites(event.id);
  return { success: t("sent", { name: sent.name }) };
}

// "Send to everyone not yet sent": the invitation emailed to every invite with an email that has
// never had one, nobody has replied through, and whose guest has not stopped mail, counted once
// against the mail limit however many it reaches; when there is nobody, nothing is sent and
// nothing counted.
export async function sendUnsentInvitesAction(eventId: string): Promise<FormState> {
  const [host, t] = await Promise.all([requireHost(), getTranslations("Invites")]);
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests")) return { error: t("errors.notFound") };
  if (!isMailConfigured()) return { error: t("errors.noMail") };
  if (event.state !== "published") return { error: t("sendWhenPublished") };

  const unsent = await listUnsentInvites(event.id);
  if (unsent.length === 0) return { success: t("sentCount", { count: 0 }) };
  if (!(await consume("mail", await headers())).allowed) return { error: t("errors.tooFast") };
  const sent = await sendInvitations(
    event,
    host,
    unsent.map((each) => each.id),
    { unsentOnly: true },
  );
  revalidateInvites(event.id);
  return { success: t("sentCount", { count: sent.length }) };
}

// The link stops working; a reply made with it stays on the guest list (repository.ts).
export async function deleteInviteAction(eventId: string, id: string): Promise<void> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "guests") || !isUuid(id)) return;
  await deleteInvite(event.id, id);
  revalidateInvites(event.id);
}
