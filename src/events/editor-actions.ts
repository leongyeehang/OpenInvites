"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireHost, type Host } from "@/auth/session";
import { BRING_LIMITS, parseBringList, saveBring } from "@/bring";
import type { Db } from "@/db/client";
import { hostNeedsVerification } from "@/auth/verification";
import { featureOn, siteFeatures } from "@/features";
import { can } from "@/hosts/role";
import type { FormState } from "@/lib/form-state";
import { isMailConfigured } from "@/mail/config";
import { guestMails } from "@/mail/guest-mail";
import { queueMail } from "@/mail/outbox";
import { instanceLimits } from "@/instance/repository";
import { kickMailWorker } from "@/mail/worker";
import { parseOptions, pollState, whenOf, type OptionInput } from "@/polls/poll";
import { countVoters, dropUnvotedPoll, findOption, openPoll, pickDate } from "@/polls/repository";
import { parseQuestions } from "@/questions/question";
import { listQuestions, saveQuestions } from "@/questions/repository";
import { EMPTY_RICH_TEXT, parseRichText, richTextToPlain } from "@/rich-text/rich-text";
import { parseArrangementChange, sectionFeature, sectionId } from "@/sections";
import { saveSchedule } from "@/schedule/repository";
import { parseSchedule, parseScheduleRefresh } from "@/schedule/schedule";
import { isSettingsPart, parseWhen, partChanges, type SettingsFields, type SettingsPart, type WhenFields } from "./form";
import { eventsOwnedAtLimit } from "./limit";
import { missingToPublish } from "./publish";
import { changeEventArrangement, createEvent, findHostEvent, publishEvent, updateEvent, type Event, type EventChanges, type HostEvent } from "./repository";
import { eventPaths, eventUrl } from "./slug";
import { tellWebhooks } from "@/webhooks";
import { asksDietary, kindChanges, KINDS, type Kind } from "@/workspace/kinds";
import { eventPage } from "@/workspace/paths";
import { redrawEvent } from "@/workspace/redraw";
import { formatWhen, isTimeZone } from "./time";

// The editor's actions (M4 spec, "The editor"): a new event starts as a blank draft, and each piece
// of it is saved on its own as the host makes it, through the rules the 0.4 form followed
// (events/form.ts). Each answers whether it saved, and why not, which the editor says beside what
// was being saved.

// A refusal can name the control it is about, so the editor says it beside that control.
export type SaveResult = { saved: true } | { saved: false; error: string; field?: "capacity" | "questions" | "bring" };

// A new event: a draft with no title and no date, the settings 0.4's form started with, and the
// look every event starts with (themes/theme.ts), dated later in the editor, which it opens in.
// The zone is the host's device's, which the browser posts, until the date sheet says otherwise.
// The operator's limit on events per host applies here, as the form's did. Comments and who sees
// Who's coming, which Arrange switches (M8 ticket 26), start as the columns' defaults: on, and
// guests who have replied. A guest's email is asked for, as optional, wherever the site can send mail:
// reminders are on from the start, and without an address they would reach nobody (event workspace
// spec, "Setting up and publishing"). Events from before keep what they have.
export async function newEventAction(_: FormState, formData: FormData): Promise<FormState> {
  const host = await requireHost();
  const t = await getTranslations("Events");
  if (hostNeedsVerification(host)) return { error: t("verify.text", { email: host.email }) };
  const owned = await eventsOwnedAtLimit(host.id);
  if (owned !== undefined) return { error: t("errors.limitReached", { count: owned }) };
  const zone = formData.get("timeZone");
  const limits = await instanceLimits();
  const created = await createEvent(host.id, {
    title: "",
    startsAt: null,
    endsAt: null,
    allDay: false,
    timeZone: typeof zone === "string" && isTimeZone(zone) ? zone : "UTC",
    location: "",
    description: "",
    descriptionRich: EMPTY_RICH_TEXT,
    plusOnesAllowed: 1,
    requirePlusOneNames: false,
    capacity: null,
    approvalRequired: false,
    emailField: isMailConfigured() ? "optional" : "none",
    phoneField: "none",
    verifyEmail: false,
    notifyOnRsvp: true,
    remindersEnabled: true,
    followUpEnabled: true,
    notifyOnComment: true,
    albumVisibility: "replied",
    albumApprovalRequired: false,
    notifyOnPhoto: true,
    albumVideosAllowed: true,
    albumMaxVideoMinutes: null,
    albumMaxVideoMb: null,
    albumCopySizes: ["1080p", "720p"],
    albumKeepTakenAt: false,
    albumKeepCamera: false,
    albumOrder: "added",
    inviteOnly: false,
    // When to be reminded about the album, the site's default (M7 ticket 09).
    albumReminderDays: limits.albumReminderDefaultDays,
    locale: await getLocale(),
  });
  redirect(eventPage(created.id, "edit"));
}

// The event a host may edit, or nothing, answered as an event that is not theirs would be.
async function editable(id: string) {
  const host = await requireHost();
  const event = await findHostEvent(host.id, id);
  return event && can(event.role, "edit") ? { host, event } : undefined;
}

// Saves one piece, refreshing every page that shows the event, and kicks the mail worker when a
// change queued mail (a capacity raised, approval turned off).
async function save(hostId: string, event: Event, changes: Partial<EventChanges>, alongside?: (tx: Db) => Promise<void>): Promise<SaveResult> {
  const saved = await updateEvent(hostId, event.id, { ...changes, locale: await getLocale() }, alongside);
  if (!saved) return { saved: false, error: (await getTranslations("Events"))("errors.notFound") };
  if (saved.mailed) after(kickMailWorker);
  for (const path of eventPaths(saved.updated)) revalidatePath(path);
  redrawEvent(event.id);
  return { saved: true };
}

// The title, typed on the invitation. A draft's may be empty for now; a published event keeps one.
export async function saveTitleAction(id: string, title: string): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found) return { saved: false, error: t("errors.notFound") };
  const trimmed = title.trim();
  if (!trimmed && found.event.state !== "draft") return { saved: false, error: t("errors.titleRequired") };
  return save(found.host.id, found.event, { title: trimmed });
}

// When it happens, from the date sheet.
export async function saveWhenAction(id: string, fields: WhenFields): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found) return { saved: false, error: t("errors.notFound") };
  const when = parseWhen(fields);
  if (!when.ok) return { saved: false, error: t(`errors.${when.error}`) };
  // A date set by hand replaces a poll nobody has voted on; one with votes is decided by picking.
  if (pollState(found.event) === "open") {
    if ((await countVoters(found.event.id)) > 0) return { saved: false, error: t("errors.pollHasVotes") };
    await dropUnvotedPoll(found.event.id);
  }
  return save(found.host.id, found.event, when.when);
}

// "Not sure yet? Let guests vote" (M4 ticket 09): the date becomes a poll of two to six
// candidates. A draft, or a published event already polling, may; candidates change only while
// nobody has voted.
export async function savePollAction(id: string, posted: OptionInput[]): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found) return { saved: false, error: t("errors.notFound") };
  const { event } = found;
  if (event.state === "cancelled" || pollState(event) === "closed" || (event.state === "published" && pollState(event) !== "open")) {
    return { saved: false, error: t("errors.pollNotNow") };
  }
  const options = parseOptions(posted);
  if (!options.ok) return { saved: false, error: t(`errors.${options.error}`) };
  if ((await openPoll(event.id, options.options)) === "hasVotes") return { saved: false, error: t("errors.pollHasVotes") };
  for (const path of eventPaths(event)) revalidatePath(path);
  redrawEvent(event.id);
  return { saved: true };
}

// The schedule, from its sheet (M6 ticket 01): its items as typed, saved as a whole in day-and-time
// order, and how guests' open pages pick up a change. A refusal names the row it is about.
export async function saveScheduleAction(id: string, posted: { items: unknown; refresh: unknown }): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found) return { saved: false, error: t("errors.notFound") };
  const { event } = found;
  const schedule = parseSchedule(posted?.items);
  if (!schedule.ok) return { saved: false, error: t(`errors.${schedule.error}`, { n: schedule.n ?? 0 }) };
  const refresh = parseScheduleRefresh(posted?.refresh);
  if (!refresh) return { saved: false, error: t("errors.scheduleInvalid") };
  await saveSchedule(event.id, schedule.items, refresh);
  for (const path of eventPaths(event)) revalidatePath(path);
  redrawEvent(event.id);
  return { saved: true };
}

// "Pick this date": the candidate becomes the event's date, the poll closes for good, and every
// voter who gave an email is told, in the language they voted in, with the link to reply.
export async function pickDateAction(id: string, optionId: string): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found) return { saved: false, error: t("errors.notFound") };
  const { event } = found;
  const option = await findOption(event.id, optionId);
  if (!option || pollState(event) !== "open") return { saved: false, error: t("errors.pollNotNow") };
  const when = parseWhen(whenOf(option, event.timeZone));
  if (!when.ok) return { saved: false, error: t(`errors.${when.error}`) };
  const time = { ...when.when, timeZone: event.timeZone };
  const url = eventUrl(event);
  const picked = await pickDate(event.id, when.when, async (voters, tx) => {
    const mails = await guestMails(event, voters, (voter, mail) => ({
      subject: mail("Mail.dateSet.subject", { title: event.title }),
      body: mail("Mail.dateSet.body", { name: voter.name, title: event.title, when: formatWhen(time, voter.locale), url }),
    }), "dateSet");
    await queueMail(mails, tx);
  });
  if (!picked) return { saved: false, error: t("errors.pollNotNow") };
  after(kickMailWorker);
  for (const path of eventPaths(event)) revalidatePath(path);
  redrawEvent(event.id);
  return { saved: true };
}

// Where, from its sheet: a place, an address or a link, or nothing.
export async function saveLocationAction(id: string, location: string): Promise<SaveResult> {
  const found = await editable(id);
  if (!found) return { saved: false, error: (await getTranslations("Events"))("errors.notFound") };
  return save(found.host.id, found.event, { location: location.trim() });
}

// The description, from its sheet's rich-text editor, which posts its document as JSON.
export async function saveDescriptionAction(id: string, posted: string): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found) return { saved: false, error: t("errors.notFound") };
  let raw: unknown = { blocks: [] };
  if (posted) {
    try {
      raw = JSON.parse(posted);
    } catch {
      return { saved: false, error: t("errors.descriptionUnreadable") };
    }
  }
  const description = parseRichText(raw);
  if (!description.ok) return { saved: false, error: t(`errors.${description.error}`) };
  return save(found.host.id, found.event, { description: richTextToPlain(description.doc), descriptionRich: description.doc });
}

// One part of the settings (event workspace spec, "Saving"), from the page that shows it: only what
// that part drew is changed, whatever else has been saved since the page was opened (events/form.ts,
// partChanges). What guests are asked carries its questions and bring list with it.
export async function saveSettingsPartAction(id: string, part: SettingsPart, formData: FormData): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found || !isSettingsPart(part)) return { saved: false, error: t("errors.notFound") };
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const ticked = (name: string) => formData.get(name) === "on";
  const fields: SettingsFields = {
    plusOnesAllowed: text("plusOnesAllowed"),
    requirePlusOneNames: ticked("requirePlusOneNames"),
    capacity: text("capacity"),
    approvalRequired: ticked("approvalRequired"),
    emailField: text("emailField"),
    phoneField: text("phoneField"),
    verifyEmail: ticked("verifyEmail"),
    notifyOnRsvp: ticked("notifyOnRsvp"),
    remindersEnabled: ticked("remindersEnabled"),
    followUpEnabled: ticked("followUpEnabled"),
    notifyOnComment: ticked("notifyOnComment"),
    albumVisibility: text("albumVisibility"),
    albumApprovalRequired: ticked("albumApprovalRequired"),
    notifyOnPhoto: ticked("notifyOnPhoto"),
    albumVideosAllowed: ticked("albumVideosAllowed"),
    albumMaxVideoMinutes: text("albumMaxVideoMinutes"),
    albumMaxVideoMb: text("albumMaxVideoMb"),
    albumCopySizes: formData.getAll("albumCopySizes").filter((each) => typeof each === "string"),
    albumKeepTakenAt: ticked("albumKeepTakenAt"),
    albumKeepCamera: ticked("albumKeepCamera"),
    albumOrder: text("albumOrder"),
    // Who can open it is two choices to press, not a box.
    inviteOnly: text("inviteOnly") === "yes",
  };
  const switches = await siteFeatures();
  const on = { album: featureOn(switches, "album"), videos: featureOn(switches, "videos") };
  const parsed = partChanges(part, fields, text("drawn").split(/\s+/), found.event, on);
  if (!parsed.ok) return { saved: false, error: t(`errors.${parsed.error}`), field: parsed.error === "capacityInvalid" ? "capacity" : undefined };
  if (part !== "ask") return save(found.host.id, found.event, parsed.changes);

  let posted: unknown = null;
  try {
    posted = JSON.parse(text("questions") || "[]");
  } catch {
    // Refused below, as anything else that is not a list of questions is.
  }
  const questions = parseQuestions(posted);
  if (!questions.ok) return { saved: false, error: t(`errors.${questions.error}`), field: "questions" };
  const bring = parseBringList(text("bring"));
  if (!bring.ok) return { saved: false, error: t(`errors.${bring.error}`, BRING_LIMITS), field: "bring" };
  return save(found.host.id, found.event, parsed.changes, async (tx) => {
    if (formData.has("questions")) await saveQuestions(found.event.id, questions.questions, tx);
    if (formData.has("bring")) await saveBring(found.event.id, bring.things, tx);
  });
}

// Setting a draft up as one of the three kinds (event workspace spec): the kind's own settings and
// nothing else, with its question for a dinner that asks none.
export async function applyKindAction(id: string, kind: Kind): Promise<SaveResult> {
  const found = await editable(id);
  const t = await getTranslations("Events");
  if (!found || found.event.state !== "draft" || !KINDS.includes(kind)) return { saved: false, error: t("errors.notFound") };
  const prompt = (await getTranslations("Workspace.kinds"))("dietary");
  return save(found.host.id, found.event, kindChanges(kind, isMailConfigured()), async (tx) => {
    if (asksDietary(kind, (await listQuestions(id, tx)).length)) await saveQuestions(id, [{ type: "text", prompt, options: [], required: false, position: 0 }], tx);
  });
}

// "Ask for an email", offered where the site would write to guests and none is asked for.
export async function askForEmailAction(id: string): Promise<SaveResult> {
  const found = await editable(id);
  if (!found) return { saved: false, error: (await getTranslations("Events"))("errors.notFound") };
  return found.event.emailField === "none" ? save(found.host.id, found.event, { emailField: "optional" }) : { saved: true };
}

// One change from the Arrange sheet (M8 ticket 25): a section moved, switched, or (later tickets)
// renamed, collapsed, styled, added or written. Every co-host may, as every co-host designs the
// page. Nothing posted is trusted beyond what parseArrangementChange reads, and the change is
// applied under the event's row lock to the page as it stands (events/repository.ts). A Note or
// Links added answers with its key, made here, so the sheet can open it. The page is then drawn
// again, so the editor's invitation and every guest's page follow.
export type ArrangeResult = { saved: true; key?: string } | { saved: false; error: string };

export async function arrangeAction(eventId: string, posted: unknown): Promise<ArrangeResult> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, eventId);
  if (!event || !can(event.role, "design")) return { saved: false, error: (await getTranslations("Events"))("errors.notFound") };
  const t = await getTranslations("Editor.arrange");
  const parsed = parseArrangementChange(posted, sectionId);
  if (!parsed.ok) return { saved: false, error: t(`errors.${parsed.error}`) };
  // Where the site has a section's feature off (the Album), the sheet has no row for it, so nothing
  // may change it (M8 ticket 27): not even a change posted by hand. The registry says which feature.
  const feature = "key" in parsed.change ? sectionFeature(parsed.change.key) : undefined;
  if (feature && !featureOn(await siteFeatures(), feature)) return { saved: false, error: t("errors.notOffered") };
  const changed = await changeEventArrangement(host.id, event.id, parsed.change);
  if (!changed) return { saved: false, error: (await getTranslations("Events"))("errors.notFound") };
  if (!changed.ok) return { saved: false, error: t(`errors.${changed.error}`) };
  for (const path of eventPaths(event)) revalidatePath(path);
  refresh();
  const { change } = parsed;
  return change.type === "addNote" || change.type === "addLinks" ? { saved: true, key: `${change.type === "addNote" ? "note" : "links"}:${change.id}` } : { saved: true };
}

// Publishing needs a title and a date (M4 spec, "The editor"): which is missing is said, and the
// editor puts the focus on it. With both, Publish in the editor goes on to how the event should work,
// where it is published (event workspace spec, "Setting up and publishing").
export type PublishResult = { missing: "title" | "date"; error: string } | undefined;

async function publishable(id: string): Promise<{ host: Host; event: HostEvent; refusal: PublishResult }> {
  const host = await requireHost();
  const event = await findHostEvent(host.id, id);
  if (!event || !can(event.role, "publish")) redirect("/dashboard");
  const missing = missingToPublish(event);
  const t = await getTranslations("Editor");
  return { host, event, refusal: missing && { missing, error: t(missing === "title" ? "publishing.needsTitle" : "publishing.needsDate") } };
}

export async function setUpAction(id: string): Promise<PublishResult> {
  const { event, refusal } = await publishable(id);
  if (refusal) return refusal;
  redirect(eventPage(event.id, "publish"));
}

// A published event goes on to inviting people, which says that it is published.
export async function publishAction(id: string): Promise<PublishResult> {
  const { host, event, refusal } = await publishable(id);
  if (refusal) return refusal;
  if (await publishEvent(host.id, id)) await tellWebhooks(id, "event.published");
  for (const path of eventPaths(event)) revalidatePath(path);
  redrawEvent(id);
  redirect(`${eventPage(id, "invite")}?published`);
}
