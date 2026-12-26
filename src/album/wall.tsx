"use client";

import { Maximize, Minimize, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { nextOnWall } from "./wall-order";

export type WallPhoto = { id: string; large: string; caption: string | null };

const TURN_MS = 8_000;
const REFRESH_MS = 10_000;

const CONTROL = "inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white";

const watchFullScreen = (told: () => void) => {
  document.addEventListener("fullscreenchange", told);
  return () => document.removeEventListener("fullscreenchange", told);
};

// The album on a television or a projector at the party: one photo after another, a new one within
// a turn of being added, and the code that opens the event for whoever wants theirs up there too.
// It asks the server for what is new, and asks the screen to stay on while it shows.
export function Wall({ eventId, title, photos, qr }: { eventId: string; title: string; photos: WallPhoto[]; qr: string }) {
  const t = useTranslations("Wall");
  const router = useRouter();
  const [on, setOn] = useState<string | undefined>(photos[0]?.id);
  // What the album held when the wall was opened is shown in turn; only what comes after goes first.
  const seen = useRef(new Set(photos.map(({ id }) => id)));
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  });

  useEffect(() => {
    const refresh = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(refresh);
  }, [router]);

  useEffect(() => {
    if (on) seen.current.add(on);
    const turn = setTimeout(() => setOn(nextOnWall(latest.current.map(({ id }) => id), seen.current, on)), TURN_MS);
    return () => clearTimeout(turn);
  }, [on, photos]);

  useEffect(() => {
    // A browser without wake locks, or one that refuses, leaves the screen to its own settings. One
    // is let go whenever the page is hidden, so it is asked for again when it shows.
    const stayOn = () => {
      if (document.visibilityState === "visible") void navigator.wakeLock?.request("screen").catch(() => {});
    };
    stayOn();
    document.addEventListener("visibilitychange", stayOn);
    return () => document.removeEventListener("visibilitychange", stayOn);
  }, []);

  const full = useSyncExternalStore(
    watchFullScreen,
    () => document.fullscreenElement !== null,
    () => false,
  );
  // The photo on now, or the first when it has just been deleted or nothing had been added yet.
  const shown = photos.find(({ id }) => id === on) ?? photos[0];

  return (
    <main className="dark fixed inset-0 z-50 flex flex-col bg-black text-white landscape:flex-row" data-slot="photo-wall">
      <h1 className="sr-only">{t("heading", { title })}</h1>
      <div className="relative min-h-0 flex-1">
        {shown ? (
          <figure key={shown.id} className="absolute inset-0 flex flex-col items-center justify-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-1000">
            {/* eslint-disable-next-line @next/next/no-img-element -- served whole from the uploads route, already sized */}
            <img src={shown.large} alt={shown.caption ?? t("photo")} className="min-h-0 w-full flex-1 object-contain" />
            {shown.caption && <figcaption className="px-6 py-3 text-center text-xl text-balance break-words sm:text-2xl">{shown.caption}</figcaption>}
          </figure>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="text-4xl font-semibold text-balance break-words">{title}</p>
            <p className="text-xl text-white/80">{t("empty")}</p>
          </div>
        )}
      </div>
      {/* Beside the photo on a wide screen, in the room most photos leave there, and under it on a
          tall one; never over it. It grows with the screen, to be scanned from across a room. */}
      <div className="flex items-center gap-4 p-4 landscape:flex-col landscape:justify-end">
        <div className="w-24 shrink-0 rounded-xl bg-white p-2 landscape:w-[max(6rem,12vw)] [&>svg]:h-auto [&>svg]:w-full" aria-hidden dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="max-w-36 text-base font-medium text-balance landscape:max-w-[max(6rem,12vw)] landscape:text-center landscape:text-[max(1rem,1.3vw)]">{t("scan")}</p>
      </div>
      <div className="absolute top-4 right-4 flex gap-2 opacity-60 focus-within:opacity-100 hover:opacity-100">
        <button type="button" className={CONTROL} aria-label={t(full ? "leaveFullScreen" : "fullScreen")} onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})}>
          {full ? <Minimize className="size-5" aria-hidden /> : <Maximize className="size-5" aria-hidden />}
        </button>
        <Link href={`/events/${eventId}`} className={CONTROL} aria-label={t("close")}>
          <X className="size-5" aria-hidden />
        </Link>
      </div>
    </main>
  );
}
