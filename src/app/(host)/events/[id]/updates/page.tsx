import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { deleteAnnouncementAction } from "@/announcements/actions";
import { listAnnouncements } from "@/announcements/repository";
import { requireHost } from "@/auth/session";
import { DeleteDialogContent } from "@/components/delete-dialog-content";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { findHostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import { formatMoment, formatWhen, isDated } from "@/events/time";
import { ClientMessages } from "@/locale/client-messages";
import { isMailConfigured } from "@/mail/config";
import { FailedMailNotice } from "@/mail/failed-mail-notice";
import { Glass } from "@/themes/glass";
import { votingDraft } from "@/voting";
import { eventPage } from "@/workspace/paths";
import { PlanChange, planChangeOf } from "@/workspace/plan-change";
import { ManageHeading, ManageIntro } from "../manage-heading";
import { AnnouncementForm } from "./announcement-form";
import { eventUrl } from "@/events/slug";

// The page's heading, where the focus goes once an announcement is deleted, since its Delete
// button goes with it.
const HEADING = "announcements-heading";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Announcements");
  return { title: t("title") };
}

// The host's announcements for one event (spec, "Announcements"): the form that posts one, then
// every one posted, newest first, with when it went and to whom, each of which can be taken down.
// Times are in the event's own zone, as on the guest list. A draft another part of the app wrote
// for the host, named by `?draft=` (the album vote's "Tell guests voting is open", M8 ticket 14),
// starts the form, for the host to change and send. On the event's poster (layout.tsx), the heading
// and the lines under it sit on the veil, the form in a glass panel and the announcements in
// another (M8 ticket 21). A new time or place the guests have not been told of is said here too
// (events/plan-change-notice.tsx).
export default async function AnnouncementsPage({ params, searchParams }: PageProps<"/events/[id]/updates">) {
  const [host, { id }, { draft: named }, t, locale, format] = await Promise.all([
    requireHost(),
    params,
    searchParams,
    getTranslations("Announcements"),
    getLocale(),
    getFormatter(),
  ]);
  const event = await findHostEvent(host.id, id);
  if (!event) notFound();
  // A draft has nobody to tell yet.
  if (event.state === "draft") redirect(eventPage(event.id, "edit"));
  const announcements = await listAnnouncements(event.id);
  const mail = isMailConfigured();
  // The reminder "Send a reminder now" fills in, in the host's language: the event's time in its
  // own zone (the date alone for an all-day event), and where, when the host said.
  const reminder = t("reminderDraft", {
    title: event.title,
    when: isDated(event) ? formatWhen(event, locale) : "",
    located: event.location ? "yes" : "no",
    location: event.location,
    url: eventUrl(event),
  });
  const change = await planChangeOf(event);
  const draft = can(event.role, "announcements") ? await votingDraft(event, typeof named === "string" ? named : undefined, locale) : undefined;

  return (
    <>
      <ManageIntro
        heading={
          <ManageHeading id={HEADING}>
            {t("title")}
          </ManageHeading>
        }
      >
        <div className="flex flex-col gap-2 text-muted-foreground">
          <p>{t("explainer")}</p>
          {event.emailField === "none" && <p>{t("askEmailHint")}</p>}
          {!mail && <p>{t("noMail")}</p>}
        </div>
      </ManageIntro>
      <FailedMailNotice eventId={event.id} />
      {change && (
        <Glass className="p-4">
          <PlanChange eventId={event.id} change={change} />
        </Glass>
      )}

      <Glass className="p-4 md:p-5">
        <ClientMessages namespaces={["Announcements"]}>
          <AnnouncementForm eventId={event.id} reminder={reminder} mail={mail} draft={draft} />
        </ClientMessages>
      </Glass>

      {announcements.length > 0 && (
        // One panel holding every announcement, divided by the glass's edge, not one each.
        <Glass>
          <ul className="flex flex-col divide-y divide-theme-glass-border">
            {announcements.map((each) => {
              const when = formatMoment(each.createdAt, event.timeZone, locale);
              return (
                <li key={each.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="text-sm text-muted-foreground">
                      <time dateTime={each.createdAt.toISOString()}>{when}</time>
                      {/* Without mail nothing was sent to anyone; the page says so above. */}
                      {mail && <> · {t("sentTo", { audience: format.list(each.audience.map((status) => t(`status.${status}`))) })}</>}
                    </p>
                    {/* Taking one down cannot be undone, so it is confirmed. Its button says when it
                        was posted, as every announcement has one. */}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="sm" aria-label={t("deleteLabel", { time: when })}>
                          {t("delete")}
                        </Button>
                      </AlertDialogTrigger>
                      <DeleteDialogContent focusAfter={HEADING}>
                        <form action={deleteAnnouncementAction.bind(null, event.id, each.id)}>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
                            <AlertDialogDescription>{t("deleteText")}</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter className="pt-4">
                            <AlertDialogCancel type="button">{t("keep")}</AlertDialogCancel>
                            <Button type="submit" variant="destructive">
                              {t("deleteConfirm")}
                            </Button>
                          </AlertDialogFooter>
                        </form>
                      </DeleteDialogContent>
                    </AlertDialog>
                  </div>
                  <p className="mt-2 break-words whitespace-pre-wrap">{each.body}</p>
                </li>
              );
            })}
          </ul>
        </Glass>
      )}
    </>
  );
}
