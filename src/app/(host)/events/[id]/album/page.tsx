import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { albumState } from "@/album/album";
import { AlbumKeeping, SwitchAlbumOn } from "@/album/album-controls";
import { AlbumReminderNotice } from "@/album/album-reminder-notice";
import { ffmpegStatus } from "@/album/ffmpeg";
import { albumTotals, countAwaitingByEvent } from "@/album/repository";
import { AlbumDetailsForm, AlbumForm } from "@/album/settings-forms";
import { requireHost } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { findHostEvent } from "@/events/repository";
import { eventPath } from "@/events/slug";
import { featureOn, siteFeatures } from "@/features";
import { instanceLimits } from "@/instance/repository";
import { ClientMessages } from "@/locale/client-messages";
import { Glass } from "@/themes/glass";
import { VotingSettings } from "@/voting";
import { Panel, TEXT_LINK } from "@/workspace/panel";
import { eventPage } from "@/workspace/paths";
import { SaveStatus, SavingProvider } from "@/workspace/saving";
import { Part } from "@/workspace/settings/part";
import { ManageHeading, ManageIntro } from "../manage-heading";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Workspace.tabs");
  return { title: t("album") };
}

// The album's options, for the hosts (event workspace spec, "Album and Updates"). The album itself is
// on the event page, where guests see it and where a host approves what waits. Nothing here while the
// operator has the Album off; a host who has it off in Arrange is offered to switch it on.
export default async function AlbumPage({ params }: PageProps<"/events/[id]/album">) {
  const [host, { id }, t, form, waits, switches] = await Promise.all([
    requireHost(),
    params,
    getTranslations("Workspace"),
    getTranslations("Events.form"),
    getTranslations("Host.dashboard.waiting"),
    siteFeatures(),
  ]);
  const event = await findHostEvent(host.id, id);
  if (!event || !featureOn(switches, "album")) notFound();
  const videos = featureOn(switches, "videos");
  const state = albumState(event, new Date(), true);
  const [totals, awaiting, limits, voting] = await Promise.all([albumTotals(id), state === "open" ? countAwaitingByEvent([id]) : new Map<string, number>(), instanceLimits(), VotingSettings({ event })]);
  const waiting = awaiting.get(id) ?? 0;
  const items = totals.photos + totals.videos;
  const reminded = event.albumRemindedAt !== null && event.albumReminderDays !== null && items > 0;

  return (
    <ClientMessages namespaces={["Events.form", "Events.album", "Editor", "Voting", "Workspace.album"]}>
      <ManageIntro heading={<ManageHeading>{t("tabs.album")}</ManageHeading>}>
        <p className="text-muted-foreground">{t("album.intro")}</p>
      </ManageIntro>
      {!event.albumEnabled && (
        <Panel id="off" heading={t("album.off")}>
          <p className="text-sm text-muted-foreground">{t("album.offText")}</p>
          <SavingProvider>
            <SwitchAlbumOn eventId={id} />
          </SavingProvider>
        </Panel>
      )}
      {reminded && (
        <Glass className="p-4 md:p-5">
          <AlbumReminderNotice eventId={id} album={totals} />
        </Glass>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel id="photos" heading={form("album.title")}>
          {state === "open" || items > 0 ? (
            <p>{t("overview.albumHolds", { photos: totals.photos, videos: totals.videos })}</p>
          ) : (
            // A cancelled event's album never opens.
            event.state !== "cancelled" && <p>{t("album.notOpen")}</p>
          )}
          {waiting > 0 && (
            <Button asChild className="self-start rounded-full px-4">
              <Link href={`${eventPath(event)}#album-heading`} prefetch={false}>
                {waits("photos", { count: waiting })}
              </Link>
            </Button>
          )}
          {event.albumEnabled && (
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {state === "open" && (
                <Link href={`${eventPath(event)}#album-heading`} prefetch={false} className={TEXT_LINK}>
                  {t("overview.seeAlbum")}
                </Link>
              )}
              <Link href={eventPage(id, "wall")} className={TEXT_LINK}>
                {t("album.wall")}
              </Link>
            </div>
          )}
          <SavingProvider>
            <AlbumKeeping key={String(event.albumReminderDays)} eventId={id} album={totals} reminderDays={event.albumReminderDays} />
          </SavingProvider>
        </Panel>
        <Panel id="who" heading={t("album.who")}>
          <SavingProvider>
            <AlbumForm eventId={id} settings={event} />
          </SavingProvider>
        </Panel>
      </div>
      <Part name="details" title={t(videos ? "album.details" : "album.detailsNoVideos")} answer={t(videos && event.albumVideosAllowed ? "album.videosOn" : "album.videosOff")}>
        <AlbumDetailsForm eventId={id} settings={event} videos={videos} siteVideo={{ maxMinutes: limits.maxVideoMinutes, maxMb: limits.maxVideoMb, available: ffmpegStatus().available }} />
      </Part>
      {voting && (
        <SavingProvider>
          <Glass className="flex flex-col gap-4 p-4 md:p-5">
            {voting}
            <SaveStatus />
          </Glass>
        </SavingProvider>
      )}
    </ClientMessages>
  );
}
