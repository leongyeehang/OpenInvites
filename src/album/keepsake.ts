import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { listAnnouncements } from "@/announcements/repository";
import { listComments } from "@/comments/repository";
import { eventHosts } from "@/events/hosts";
import type { Event } from "@/events/repository";
import { formatDay, formatMoment, formatWhen, isDated, toInstant, toWallTime } from "@/events/time";
import { featureOn, siteFeatures } from "@/features";
import { baseUrl } from "@/instance/env";
import { translatorFor } from "@/locale/messages";
import { listPublicGuestList } from "@/rsvps/repository";
import { scheduleDays } from "@/schedule/clock";
import { listSchedule } from "@/schedule/repository";
import { parseArrangement, sectionOn } from "@/sections";
import { resolveTheme, TONE_BASE, TONE_TEXT } from "@/themes/resolve";
import { renditionKey } from "@/uploads/renditions";
import { findEventUpload } from "@/uploads/repository";
import { themeUpload } from "@/uploads/uploads";
import { nameShownTo } from "@/voting";
import { albumSwitchedOn } from "./album";
import { archiveOf, extension, itemNames, storedEntry, textEntry } from "./archive";
import { albumOrderFor } from "./details";
import { PHOTO_FILES, photoKey } from "./files";
import { keepsakePage, type KeptItem } from "./keepsake-page";
import { listPhotos } from "./repository";
import { copyName, VIDEO_FILES, videoKey } from "./video";
import type { ZipEntry } from "./zip";

// The keepsake (CONTEXT.md): the event as a page to keep, in one ZIP with its photos and videos beside
// it, which opens in a browser with no site behind it. It has what the page shows guests: the
// invitation, what the hosts and guests wrote, who said they were going by name, and the approved
// photos at the size the page shows them, each left out where the host has it off or hidden, and
// who added a photo unnamed where guests are not told. Only an album kept from some guests is in it
// whole, which More says (editor/top-bar.tsx). No email, phone number or answer is in it, so a host
// can pass it on. It is in the event's language.
const FOLDER = "photos";

export async function keepsakeArchive(event: Event): Promise<{ size: number; body: ReadableStream<Uint8Array> }> {
  const [t, items, comments, announcements, guests, schedule, hosts, upload, switches] = await Promise.all([
    translatorFor(event.locale),
    listPhotos(event.id, "all", albumOrderFor(event)),
    listComments(event.id),
    listAnnouncements(event.id),
    listPublicGuestList(event.id),
    listSchedule(event.id),
    eventHosts(event.id),
    findEventUpload(event.id),
    siteFeatures(),
  ]);
  const arrangement = parseArrangement(event.sections);
  const { locale, timeZone } = event;
  const now = new Date();
  const modified = toWallTime(now, timeZone);
  const theme = resolveTheme(event.theme, upload ? themeUpload(upload) : null);

  const entries: ZipEntry[] = [];
  const add = (entry: ZipEntry | undefined) => (entry ? (entries.push(entry), entry.name) : undefined);
  const poster = add(
    theme.upload && upload
      ? await storedEntry(renditionKey(upload.id, "poster"), `${FOLDER}/poster.webp`, modified)
      : theme.gallery
        ? textEntry(`${FOLDER}/poster.jpg`, modified, await readFile(join(process.cwd(), "public", theme.gallery.card)))
        : undefined,
  );

  const named = nameShownTo(featureOn(switches, "voting"), event, { kind: "visitor" }, now);
  const inAlbum = albumSwitchedOn(event, featureOn(switches, "album")) ? items.filter(({ status }) => status === "approved") : [];
  const approved = inAlbum.map((item) => ({ ...item, name: named(item) ? item.name : "" }));
  const names = itemNames(approved, "");
  const album: KeptItem[] = [];
  for (const [index, item] of approved.entries()) {
    const name = `${FOLDER}/${names[index]}`;
    const taken = toWallTime(item.takenAt ?? item.createdAt, timeZone);
    const file = item.kind === "video" ? playedFile(item.copies) : undefined;
    const kept = add(file ? await storedEntry(videoKey(item.id, file), `${name}${extension(VIDEO_FILES[file].file)}`, taken) : await storedEntry(photoKey(item.id, "large"), `${name}${extension(PHOTO_FILES.large.file)}`, taken));
    if (!kept) continue;
    const still = file && add(await storedEntry(videoKey(item.id, "poster"), `${name}${extension(VIDEO_FILES.poster.file)}`, taken));
    album.push({ kind: item.kind, file: kept, still: still || undefined, by: item.name || null, caption: item.caption });
  }

  const days = sectionOn(arrangement, "schedule") ? scheduleDays(schedule) : [];
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone });
  const at = (day: string, wall: string) => time.format(toInstant(`${day}T${wall}`, timeZone));
  const page = keepsakePage({
    lang: locale,
    title: event.title,
    when: isDated(event) ? formatWhen(event, locale) : null,
    location: event.location,
    hosts: t("EventPage.hostedBy", { hosts: new Intl.ListFormat(locale, { type: "conjunction" }).format(hosts.map(({ name }) => name)) }),
    description: event.description,
    poster,
    colours: { base: TONE_BASE[theme.textTone], text: TONE_TEXT[theme.textTone], accent: theme.accent },
    schedule: days.map(({ day, items: held }) => ({
      day: days.length > 1 ? formatDay(toInstant(`${day}T12:00`, timeZone), timeZone, locale) : null,
      items: held.map((item) => ({ time: [item.startTime, item.endTime].flatMap((wall) => (wall ? [at(day, wall)] : [])).join(" – "), title: item.title, place: item.place, note: item.note })),
    })),
    guests: (event.guestListVisibility === "hidden" ? [] : guests).filter(({ status }) => status === "going").map(({ name, plusOnes }) => (plusOnes > 0 ? `${name} +${plusOnes}` : name)),
    announcements: (sectionOn(arrangement, "announcements") ? announcements : []).map((each) => ({ when: formatMoment(each.createdAt, timeZone, locale), body: each.body })).reverse(),
    comments: (event.commentsEnabled ? comments : []).map((each) => ({ name: each.name, when: formatMoment(each.createdAt, timeZone, locale), body: each.body })),
    album,
    words: {
      schedule: t("Keepsake.schedule"),
      guests: t("Keepsake.guests"),
      announcements: t("EventPage.announcements"),
      comments: t("Keepsake.comments"),
      album: t("Keepsake.album"),
      by: (name) => t("Keepsake.by", { name }),
      photo: (name) => (name === null ? t("Keepsake.photoUnnamed") : t("Keepsake.photo", { name })),
      kept: t("Keepsake.kept", { site: new URL(baseUrl()).host, date: formatDay(now, timeZone, locale) }),
    },
  });
  return archiveOf([textEntry("index.html", modified, new TextEncoder().encode(page)), ...entries]);
}

// The largest copy made to play anywhere, or else the video as it was added.
function playedFile(copies: readonly ("2160p" | "1080p" | "720p")[]): keyof typeof VIDEO_FILES {
  const size = (["1080p", "720p", "2160p"] as const).find((each) => copies.includes(each));
  return size ? copyName(size) : "original";
}
