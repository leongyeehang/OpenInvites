import { ArrowUpRight, CalendarPlus, ChevronDown, Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { CalendarEvent } from "@/calendar/calendar";
import { googleCalendarHref, outlookHref } from "@/calendar/links";
import { cn } from "@/lib/utils";
import { BUBBLE_CHIP } from "@/themes/thread-bubble";

const OPTION =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-theme-glass-strong px-3 py-1.5 text-sm font-medium hover:bg-theme-glass";

// The guest's own calendar, behind one button (event workspace spec, "The invitation, for guests"):
// the file for the apps that take one, prefilled entries for the two that live on the web, and, for
// a guest who has replied, a calendar that follows the event. The button is a native disclosure's,
// so it opens by keyboard and before any script has run; it is never given `open`, so a refresh
// leaves the guest's choice alone. Open, the choices sit side by side from the sm breakpoint.
// `inCard` sizes them by the card they are in instead, for the Broadsheet's ballot, which is
// narrower than the screen: side by side only once that card gives each one line. `chips` makes it
// a chip of the Thread's done bubble, which sits among its other chips and takes a line of its own
// once open.
export async function AddToCalendar({ event, link, feed, inCard = false, chips = false }: { event: CalendarEvent; link: string; feed?: { app: string; google: string }; inCard?: boolean; chips?: boolean }) {
  const t = await getTranslations("EventPage");
  const option = chips ? BUBBLE_CHIP : OPTION;
  return (
    <details data-slot="calendar" className={cn("group", chips ? "open:basis-full" : inCard && "@container")}>
      <summary className={cn(option, "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <CalendarPlus className="size-4" aria-hidden /> {t("addToCalendar")}
        <ChevronDown className="size-4 shrink-0 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-200" aria-hidden />
      </summary>
      <div className={cn("mt-2", chips ? "flex flex-wrap gap-2" : inCard ? "grid gap-2 @lg:grid-cols-3" : "grid gap-2 sm:grid-cols-3")}>
        <a href={`${link}/calendar.ics`} download className={option}>
          <Download className="size-4 shrink-0" aria-hidden /> {t("calendarFile")}
        </a>
        <a href={googleCalendarHref(event, link)} target="_blank" rel="noreferrer" className={option}>
          {t("googleCalendar")} <ArrowUpRight className="size-4" aria-hidden />
        </a>
        <a href={outlookHref(event, link)} target="_blank" rel="noreferrer" className={option}>
          {t("outlook")} <ArrowUpRight className="size-4" aria-hidden />
        </a>
      </div>
      {/* For a guest who has replied: a calendar that follows the event instead of a copy of it (feed.ts). */}
      {feed && (
        <p className={cn("pt-2 text-theme-text-muted", chips ? "text-xs" : "text-sm")}>
          {t.rich("followCalendar", {
            app: (words) => (
              <a href={feed.app} className="font-medium text-theme-text underline underline-offset-2">
                {words}
              </a>
            ),
            google: (words) => (
              <a href={feed.google} target="_blank" rel="noreferrer" className="font-medium text-theme-text underline underline-offset-2">
                {words}
              </a>
            ),
          })}
        </p>
      )}
    </details>
  );
}
