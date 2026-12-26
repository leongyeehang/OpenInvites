import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHost } from "@/auth/session";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { resetLinkAction } from "@/events/actions";
import { findHostEvent } from "@/events/repository";
import { eventUrl } from "@/events/slug";
import { can } from "@/hosts/role";
import { ClientMessages } from "@/locale/client-messages";
import { countRsvpsByEvent } from "@/rsvps/repository";
import { Panel, TEXT_LINK } from "@/workspace/panel";
import { eventPage } from "@/workspace/paths";
import { loadSettings, MeansForGuests, SettingsParts } from "@/workspace/settings/parts";
import { DangerZone } from "../../danger-zone";
import { DuplicateButton } from "../../duplicate-button";
import { KeepsakeLink } from "../keepsake-link";
import { ManageHeading, ManageIntro } from "../manage-heading";
import { CustomLinkForm } from "./custom-link-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Workspace.tabs");
  return { title: t("settings") };
}

// Everything about an event that is not its look (event workspace spec, "Settings"): four parts, each
// folded to its answer, and beside them what those answers mean for guests, the event link, the
// co-hosts, and what a host does to the event as a whole. The album's own options are on its tab.
export default async function SettingsPage({ params, searchParams }: PageProps<"/events/[id]/settings">) {
  const [host, { id }, { open }, t, events] = await Promise.all([requireHost(), params, searchParams, getTranslations("Workspace"), getTranslations("Events")]);
  const event = await findHostEvent(host.id, id);
  if (!event) notFound();
  const [loaded, counts] = await Promise.all([loadSettings(event), countRsvpsByEvent([id])]);
  const replies = counts.get(id);
  const rsvps = replies ? replies.going + replies.maybe + replies.cant + replies.waitlisted + replies.pending + replies.declined : 0;
  const link = eventUrl(event);

  return (
    <>
      <ManageIntro heading={<ManageHeading>{t("tabs.settings")}</ManageHeading>} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <SettingsParts event={event} loaded={loaded} open={typeof open === "string" ? open : undefined} />
        <div className="flex min-w-0 flex-col gap-4">
          <Panel id="means" heading={t("settings.means")}>
            <MeansForGuests facts={loaded.facts} />
          </Panel>

          <Panel id="link" heading={events("manage.link")}>
            <p data-slot="event-link" className="font-mono text-sm break-all">
              {link}
            </p>
            <p className="text-sm text-muted-foreground">{events("share.customLink.guessable")}</p>
            <ClientMessages namespaces={["Events.share.customLink"]}>
              <CustomLinkForm
                eventId={id}
                prefix={eventUrl({ slug: "", customSlug: null })}
                custom={event.customSlug}
                link={event.customSlug ? link : null}
                randomLink={eventUrl({ slug: event.slug, customSlug: null })}
              />
            </ClientMessages>
            <div className="flex flex-col items-start gap-2 border-t border-theme-glass-border pt-4">
              <p className="text-sm text-muted-foreground">{events("share.resetHint")}</p>
              <p className="text-sm text-muted-foreground">{events("share.customLink.resetRetires")}</p>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline">{events("share.reset")}</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <form action={resetLinkAction.bind(null, id)}>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{events("share.resetTitle")}</AlertDialogTitle>
                      <AlertDialogDescription>{events("share.resetText")}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="pt-4">
                      <AlertDialogCancel type="button">{events("manage.keep")}</AlertDialogCancel>
                      <Button type="submit" variant="destructive">
                        {events("share.resetConfirm")}
                      </Button>
                    </AlertDialogFooter>
                  </form>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </Panel>

          {can(event.role, "manageCoHosts") && (
            <Panel id="hosts" heading={events("manage.hosts")}>
              <p className="text-sm text-muted-foreground">{t("settings.hostsHint")}</p>
              <Link href={eventPage(id, "hosts")} className={TEXT_LINK}>
                {t("settings.manageHosts")}
              </Link>
            </Panel>
          )}

          <Panel id="event" heading={t("settings.event")}>
            <ClientMessages namespaces={["Events.manage"]}>
              {event.state !== "draft" && <KeepsakeLink event={event} album={loaded.facts.album} />}
              {can(event.role, "duplicate") && <DuplicateButton eventId={id} label={events("manage.duplicate")} hint={events("manage.duplicateHint")} />}
              <DangerZone eventId={id} title={event.title} cancellable={event.state === "published"} deletable={can(event.role, "delete")} rsvps={rsvps} />
            </ClientMessages>
          </Panel>
        </div>
      </div>
    </>
  );
}
