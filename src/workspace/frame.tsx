import { CalendarDays, Eye, MapPin, Megaphone, Pencil, UserPlus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { PageFooter } from "@/components/page-footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HostEvent } from "@/events/repository";
import { eventPath } from "@/events/slug";
import { formatWhen, isDated } from "@/events/time";
import type { SiteLook } from "@/instance/site-look";
import { cn } from "@/lib/utils";
import { pollState } from "@/polls/poll";
import { Backdrop } from "@/themes/backdrop";
import { TITLE_FONTS } from "@/themes/fonts";
import { PosterTile } from "@/themes/poster-tile";
import { resolveTheme, themeVariables } from "@/themes/resolve";
import { TITLE_FONT_CLASSES } from "@/themes/title-fonts";
import { workspaceVariables } from "@/themes/workspace";
import { isOver } from "./overview";
import { eventPage } from "./paths";
import { EventTabs } from "./tabs";

// What every management page of an event sits in (event workspace spec, "The frame" and "The look"):
// across the top a band of the event's own poster, its copy blurred behind, with the site's header,
// the title, when and where, and the buttons a host presses most; under it the tabs, then the page on
// solid panels over a soft tint of the poster's colour. The band is a site page's scope of its own
// inside the page's (globals.css), so what is on the poster is solved against the poster and what is
// on the panels against the panels.
export async function WorkspaceFrame({ event, look, album, header, children }: { event: HostEvent; look: SiteLook; album: boolean; header: ReactNode; children: ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations("Workspace"), getLocale()]);
  const resolved = resolveTheme(look.theme, look.upload, "site");
  const light = resolved.textTone === "light";
  const draft = event.state === "draft";
  const inviting = event.state === "published" && !isOver(event, new Date());
  const title = event.title || t("frame.untitled");
  const when = isDated(event) ? formatWhen(event, locale) : pollState(event) === "open" ? t("frame.voting") : t("frame.noDate");
  const at = (segment: "people" | "updates" | "album" | "settings") => ({ segment, href: eventPage(event.id, segment), label: t(`tabs.${segment}`) });
  const tabs = [
    ...(draft ? [] : [{ segment: null, href: eventPage(event.id), label: t("tabs.overview") }]),
    at("people"),
    ...(draft ? [] : [at("updates")]),
    ...(album ? [at("album")] : []),
    at("settings"),
  ];
  return (
    <div
      data-slot="site-page"
      data-tone="dark"
      className={cn("site-page workspace flex min-h-dvh flex-col bg-theme-base font-sans text-theme-text", TITLE_FONT_CLASSES[resolved.font.key])}
      style={workspaceVariables(resolved) as CSSProperties}
    >
      <div data-slot="event-band" data-tone={resolved.textTone} className={cn("site-page relative isolate text-theme-text", light && "dark")} style={themeVariables(resolved) as CSSProperties}>
        <Backdrop theme={resolved} effect="none" still contained />
        {header}
        {/* On a surface of its own, as everything set on a poster is (legibility.ts, SITE_SURFACES). */}
        <div className="mx-auto w-full max-w-5xl px-4 pt-5 pb-6">
          <div data-slot="glass" className="flex flex-col gap-4 rounded-3xl border border-theme-glass-border bg-theme-glass p-4 backdrop-blur-xl md:p-5">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <PosterTile theme={look.theme} upload={look.upload} sizes="6rem" priority className="w-16 shrink-0 md:w-24" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <p data-slot="event-title" className={cn("font-title text-2xl leading-tight break-words md:text-3xl", TITLE_FONTS[event.theme.font].className)}>
                    {title}
                  </p>
                  {event.state !== "published" && <Badge variant={draft ? "secondary" : "destructive"}>{t(draft ? "frame.draft" : "frame.cancelled")}</Badge>}
                  {event.role === "coHost" && <Badge variant="secondary">{t("frame.coHost")}</Badge>}
                </div>
                <p className="flex items-start gap-1.5 text-sm text-theme-text-muted">
                  <CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {when}
                </p>
                {event.location && (
                  <p className="flex items-start gap-1.5 text-sm text-theme-text-muted">
                    <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <span className="line-clamp-2 min-w-0 break-words">{event.location}</span>
                  </p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex md:pl-28">
              <Action href={eventPath(event)} icon={<Eye aria-hidden />} outside>
                {t("frame.preview")}
              </Action>
              <Action href={eventPage(event.id, "edit")} icon={<Pencil aria-hidden />} main={draft}>
                {t(draft ? "frame.continue" : "frame.edit")}
              </Action>
              {!draft && (
                <Action href={eventPage(event.id, "updates")} icon={<Megaphone aria-hidden />}>
                  {t("frame.update")}
                </Action>
              )}
              {inviting && (
                <Action href={eventPage(event.id, "invite")} icon={<UserPlus aria-hidden />} main>
                  {t("frame.invite")}
                </Action>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl px-4 pt-4">
        <EventTabs label={t("tabs.label")} tabs={tabs} />
      </div>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 pt-4 pb-10">{children}</main>
      <PageFooter themed />
    </div>
  );
}

// One button of the band. Preview is not fetched ahead: the event page counts every request against
// its rate limit.
function Action({ href, icon, main = false, outside = false, children }: { href: string; icon: ReactNode; main?: boolean; outside?: boolean; children: ReactNode }) {
  return (
    <Button asChild variant={main ? "default" : "outline"} className="h-auto min-h-10 rounded-full px-3.5 py-1.5 font-semibold whitespace-normal">
      <Link href={href} prefetch={outside ? false : undefined}>
        {icon}
        {children}
      </Link>
    </Button>
  );
}
