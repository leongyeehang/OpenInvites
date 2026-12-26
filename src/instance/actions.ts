"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { ffmpegStatus } from "@/album/ffmpeg";
import { notifyHostsOfClearedAlbum } from "@/album/notify-hosts";
import { kickVideoQueue } from "@/album/queue";
import { emptyAlbum } from "@/album/repository";
import { queueMissingSizes } from "@/album/sizes";
import { requireOperator } from "@/auth/session";
import { findEventById } from "@/events/repository";
import { eventPaths } from "@/events/slug";
import { FEATURES, setFeature } from "@/features";
import type { FormState } from "@/lib/form-state";
import { isUuid } from "@/lib/uuid";
import { isMailConfigured } from "@/mail/config";
import { consume } from "@/rate-limit/rate-limit";
import { findStrayFiles, removeStrayFiles } from "@/storage/strays";
import { sendHostInvitationEmail } from "./emails";
import { generateHostInvitationToken, hashHostInvitationToken, hostInvitationLink } from "./host-invitation-token";
import { parseHomePage, type HomePageField } from "./home";
import { parseLimits } from "./limits";
import { isRegistrationMode } from "./registration";
import { createHostInvitation, markOperatorWelcomed, revokeHostInvitation, setHomePage, setInstanceLimits, setRegistrationMode, setVideoFourKCopy, setVideoProcessing, videoProcessing } from "./repository";
import { redrawEvent } from "@/workspace/redraw";

// Every action here is the operator's alone; anyone else is told the page does not exist.

// Read on every sign-up, so a change takes effect at once, without a restart.
export async function setRegistrationModeAction(_: FormState, formData: FormData): Promise<FormState> {
  await requireOperator();
  const t = await getTranslations("Instance.registration");
  const mode = formData.get("mode");
  if (!isRegistrationMode(mode)) return { error: t("unknown") };
  await setRegistrationMode(mode);
  revalidatePath("/instance");
  return { success: t("saved") };
}

// An error says which field it belongs to, so the form shows it beside that field.
export type HomePageFormState = { error?: string; field?: HomePageField; success?: string } | undefined;

// The welcome sheet on the operator's dashboard, whichever way it is closed: it never comes back.
export async function dismissOperatorWelcomeAction(): Promise<void> {
  const operator = await requireOperator();
  await markOperatorWelcomed(operator.id);
  revalidatePath("/dashboard");
}

// Read when the home page is drawn, so a change shows at once.
export async function setHomePageAction(_: HomePageFormState, formData: FormData): Promise<HomePageFormState> {
  await requireOperator();
  const t = await getTranslations("Instance.homePage");
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = parseHomePage({
    instanceName: text("instanceName"),
    welcomeLine: text("welcomeLine"),
    posters: text("posters"),
    posterIds: formData.getAll("posterIds").filter((id): id is string => typeof id === "string"),
    showOperator: formData.get("showOperator") === "on",
  });
  if (!parsed.ok) {
    const error = parsed.field === "posters" ? t(`errors.posters.${parsed.reason}`) : t(`errors.${parsed.field}.tooLong`);
    return { error, field: parsed.field };
  }
  await setHomePage(parsed.page);
  revalidatePath("/instance");
  return { success: t("saved") };
}

// Read each time a limit is checked, so a change takes effect at once, as the registration mode does;
// the retention period at the clock's next sweep.
export async function setInstanceLimitsAction(_: FormState, formData: FormData): Promise<FormState> {
  await requireOperator();
  const t = await getTranslations("Instance.limits");
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = parseLimits({
    maxEventsPerHost: text("maxEventsPerHost"),
    maxRsvpsPerEvent: text("maxRsvpsPerEvent"),
    maxPhotosPerEvent: text("maxPhotosPerEvent"),
    retentionDays: text("retentionDays"),
    keepForever: formData.get("keepForever") === "on",
    maxPhotoMb: text("maxPhotoMb"),
    maxVideoMb: text("maxVideoMb"),
    maxVideoMinutes: text("maxVideoMinutes"),
    maxEventStorageGb: text("maxEventStorageGb"),
    maxSiteStorageGb: text("maxSiteStorageGb"),
    albumReminderDefaultDays: text("albumReminderDefaultDays"),
    remindNever: formData.get("remindNever") === "on",
  });
  if (!parsed.ok) return { error: t(`${parsed.field}Invalid`) };
  await setInstanceLimits(parsed.limits);
  revalidatePath("/instance");
  return { success: t("saved") };
}

// The Storage card's switches (M7 ticket 03; the 4K copy, M8 ticket 04), read when a video is
// processed, so a change counts for the next clip; Make missing sizes brings older videos up to it.
export async function setVideoProcessingAction(_: FormState, formData: FormData): Promise<FormState> {
  await requireOperator();
  const t = await getTranslations("Instance.storage");
  await setVideoProcessing(formData.get("videoProcessing") === "on");
  await setVideoFourKCopy(formData.get("videoFourKCopy") === "on");
  revalidatePath("/instance");
  return { success: t("saved") };
}

// Make missing sizes (M8 ticket 04): how many videos were queued for the sizes they lack. Nothing
// is queued while processing is off or this server has no usable ffmpeg, as the button is then
// not offered.
type MissingSizesState = { queued: number } | undefined;

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the form's action, which takes the state and the form, carries nothing to read
export async function queueMissingSizesAction(_: MissingSizesState, _formData: FormData): Promise<MissingSizesState> {
  await requireOperator();
  if (!(await videoProcessing()) || !ffmpegStatus().available) return { queued: 0 };
  const queued = await queueMissingSizes();
  after(() => void kickVideoQueue());
  revalidatePath("/instance");
  return { queued };
}

// The Features card (M8 ticket 01): each feature's switch, read wherever the feature shows or acts,
// so every page the site draws may change: all of them are refreshed.
export async function setFeaturesAction(_: FormState, formData: FormData): Promise<FormState> {
  await requireOperator();
  const t = await getTranslations("Instance.features");
  for (const id of FEATURES) await setFeature(id, formData.get(id) === "on");
  revalidatePath("/", "layout");
  return { success: t("saved") };
}

// The link is handed back to the operator's page this once; only its hash is kept.
export type HostInvitationFormState = { error?: string; link?: string; sentTo?: string } | undefined;

export async function createHostInvitationAction(_: HostInvitationFormState, formData: FormData): Promise<HostInvitationFormState> {
  await requireOperator();
  const t = await getTranslations("Instance.invitations");
  const posted = formData.get("email");
  const email = typeof posted === "string" ? posted.trim().toLowerCase() : "";
  // The box is only offered when the instance has mail; without it there is nothing to send with.
  const send = formData.get("send") === "on" && isMailConfigured();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: t("invalidEmail") };
  if (send && !email) return { error: t("emailToSend") };
  // Sending it is mail like any other, counted before the invitation is made.
  if (send && !(await consume("mail", await headers())).allowed) return { error: t("tooFast") };

  const token = generateHostInvitationToken();
  await createHostInvitation(hashHostInvitationToken(token), email || null, new Date());
  revalidatePath("/instance");
  const link = hostInvitationLink(token);
  if (!send) return { link };
  try {
    await sendHostInvitationEmail(email, link);
  } catch (error) {
    console.error(error);
    return { link, error: t("notSent") };
  }
  return { link, sentTo: email };
}

export async function revokeHostInvitationAction(id: string): Promise<void> {
  await requireOperator();
  if (!isUuid(id)) return;
  await revokeHostInvitation(id, new Date());
  revalidatePath("/instance");
}

// Clearing one of the biggest albums from the Storage card (M7 ticket 10), after a confirmation
// that names what goes: the album's hosts are emailed, and the pages that showed it are refreshed.
export async function clearAlbumAsOperatorAction(eventId: string): Promise<void> {
  await requireOperator();
  if (!isUuid(eventId)) return;
  const found = await findEventById(eventId);
  if (!found) return;
  const went = await emptyAlbum(found.id);
  await notifyHostsOfClearedAlbum(found, went);
  redrawEvent(found.id);
  for (const path of ["/instance", "/dashboard", ...eventPaths(found)]) revalidatePath(path);
}

// The stray-file check (storage/strays.ts): what the check found, or what a removal did.
export type StrayFilesState = { files: { key: string; size: number }[]; total: number; removed?: number } | undefined;

export async function findStrayFilesAction(): Promise<StrayFilesState> {
  await requireOperator();
  return findStrayFiles();
}

// Removes the keys the check listed, as the form carries them back; nothing the check did not
// name is removed, since only a storage key's shape is accepted and the keys came from the listing.
export async function removeStrayFilesAction(_: StrayFilesState, formData: FormData): Promise<StrayFilesState> {
  await requireOperator();
  let keys: unknown;
  try {
    keys = JSON.parse(String(formData.get("keys") ?? "[]"));
  } catch {
    keys = [];
  }
  const removed = await removeStrayFiles(Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string") : []);
  revalidatePath("/instance");
  return { files: [], total: 0, removed };
}

