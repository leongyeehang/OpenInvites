"use client";

import { ArrowDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { dayPhase } from "@/events/day";
import type { EventTime } from "@/events/time";
import { useClock } from "@/events/use-clock";
import { Glass } from "@/themes/glass";
import { MapLink } from "./viewer";

const JUMP = "inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-medium underline decoration-theme-accent underline-offset-4 hover:opacity-80";

// To a section of the page: opened, if the host collapsed it, and the keyboard and a screen reader
// taken there too.
function jumpTo(section: string) {
  const target = document.querySelector<HTMLElement>(`[data-section="${section}"]`);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

// What a guest needs of the invitation on the day, at its top in every layout (0.13 spec): on the
// day, when and where, the way there and the schedule; while it happens, the album too; and once it
// is over, that it is, and the album. Before the day there is nothing. The page is drawn by the
// server's time and then follows the device's, so one left open turns with the day. The sections
// stay where the host put them. `when` is written on the server, as the schedule's times are.
export function DayNotice({ time, now: serverNow, when, location, schedule, album }: { time: EventTime; now: Date; when: string; location: string; schedule: boolean; album: boolean }) {
  const t = useTranslations("EventPage");
  const phase = dayPhase(time, useClock(serverNow));
  if (phase === "before") return null;

  const over = phase === "after";
  const toAlbum = album && phase !== "today";
  return (
    <Glass strong data-slot="day" data-phase={phase} className="rounded-2xl px-4 py-3 text-sm">
      <p className="font-medium">{t(phase === "today" ? "day.today" : over ? "ended" : "happeningNow")}</p>
      {!over && <p className="break-words text-theme-text-muted">{location ? `${when} · ${location}` : when}</p>}
      {((!over && (location || schedule)) || toAlbum) && (
        <div className="flex flex-wrap gap-x-5 [&_a]:mt-0">
          {!over && location && <MapLink location={location} />}
          {!over && schedule && (
            <button type="button" onClick={() => jumpTo("schedule")} className={JUMP}>
              {t("day.schedule")} <ArrowDown className="size-4" aria-hidden />
            </button>
          )}
          {toAlbum && (
            <button type="button" onClick={() => jumpTo("album")} className={JUMP}>
              {t("day.album")} <ArrowDown className="size-4" aria-hidden />
            </button>
          )}
        </div>
      )}
    </Glass>
  );
}
