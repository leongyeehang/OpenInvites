import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHost } from "@/auth/session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { findHostEvent, type HostEvent } from "@/events/repository";
import { eventUrl } from "@/events/slug";
import { formatDay } from "@/events/time";
import { can } from "@/hosts/role";
import { awaitsInvitation, MAX_INVITES, MAX_LETTER, roomForInvite } from "@/invites/invite";
import { listPastEvents, listPastGuests } from "@/invites/past-guests";
import { listInvites } from "@/invites/repository";
import { ClientMessages } from "@/locale/client-messages";
import { isMailConfigured } from "@/mail/config";
import { FailedMailNotice } from "@/mail/failed-mail-notice";
import { listGuestList } from "@/rsvps/repository";
import { qrSvg } from "@/sharing/qr";
import { Panel, TEXT_LINK } from "@/workspace/panel";
import { eventPage } from "@/workspace/paths";
import { peopleRows, peopleSearch } from "@/workspace/people";
import { ManageHeading, ManageIntro } from "../manage-heading";
import { SendUnsentInvites } from "../people/send-invite";
import { InviteAgain } from "./invite-again";
import { InviteForm, PasteInvites } from "./invite-form";
import { LettersSwitch } from "./letters-switch";
import { ShareActions } from "./share-actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Workspace.frame");
  return { title: t("invite") };
}

// Everything that brings people to an event (event workspace spec, "Inviting people"), where
// publishing leads: the event link with its QR code, inviting people by name, and inviting an earlier
// event's guests again. On an invite-only event the link lets in only those invited, so the page says
// so first and has the link last. Adding people sends nothing: how many have not been sent their
// invitation is said after, with Send, where the site has email and the event is published.
export default async function InvitePage({ params, searchParams }: PageProps<"/events/[id]/invite">) {
  const [host, { id }, { from, published }, t, words, locale] = await Promise.all([requireHost(), params, searchParams, getTranslations("Workspace"), getTranslations("Invites"), getLocale()]);
  const event = await findHostEvent(host.id, id);
  if (!event || !can(event.role, "guests")) notFound();
  const [guests, invites, pastEvents] = await Promise.all([listGuestList(id), listInvites(id), listPastEvents(host.id, id)]);
  // The earlier event whose guests are shown, only ever one of this host's own.
  const chosen = pastEvents.find((each) => each.id === from);
  const pastGuests = chosen ? await listPastGuests(host.id, chosen.id, id) : [];
  const mail = isMailConfigured();
  // Everyone here who has not replied was invited by name.
  const waited = peopleRows(guests, invites).filter(({ standing }) => standing === "noReply");
  const unsent = waited.filter(({ invite }) => invite && awaitsInvitation(invite)).length;
  const share = <ShareLink event={event} mail={mail} />;

  return (
    <>
      <ManageIntro
        heading={<ManageHeading>{published !== undefined && event.state === "published" ? t("invite.published", { title: event.title }) : t("frame.invite")}</ManageHeading>}
      >
        {event.state === "draft" && <p className="text-muted-foreground">{t("invite.draft")}</p>}
      </ManageIntro>
      <FailedMailNotice eventId={id} />
      {event.inviteOnly && (
        <Alert role="note" className="rounded-2xl border-0 bg-attention-soft px-4 py-3 *:data-[slot=alert-title]:text-attention">
          <AlertTitle>{words("inviteOnlyBanner")}</AlertTitle>
          <AlertDescription>
            {/* Each on a line of its own, so no language's sentences are joined with a space. */}
            {!mail && <p>{words("inviteOnlyNoMail")}</p>}
            <p>
              <Link href={`${eventPage(id, "settings")}?open=who`}>{words("inviteOnlySettings")}</Link>
            </p>
          </AlertDescription>
        </Alert>
      )}
      {!event.inviteOnly && share}
      <Panel
        id="by-name"
        heading={t("invite.byName")}
        aside={
          waited.length > 0 && (
            <Link href={`${eventPage(id, "people")}${peopleSearch({ show: "noReply" })}`} className={TEXT_LINK}>
              {t("invite.seePeople", { count: waited.length })}
            </Link>
          )
        }
      >
        <p className="text-sm text-muted-foreground">{t(mail ? "invite.byNameHint" : "invite.byNameHintNoMail")}</p>
        <ClientMessages namespaces={["Invites"]}>
          {/* Kept once they are all sent, so that what it did is still said. */}
          {mail && invites.length > 0 && event.state === "published" && <SendUnsentInvites eventId={id} count={unsent} />}
          {roomForInvite(invites.length) ? (
            <div className="grid items-start gap-8 pt-2 md:grid-cols-2">
              <div className="flex flex-col gap-6">
                <LettersSwitch eventId={id} on={event.lettersEnabled} />
                <InviteForm eventId={id} letters={event.lettersEnabled} maxLetter={MAX_LETTER} />
              </div>
              <PasteInvites eventId={id} />
            </div>
          ) : (
            <p className="text-sm">{words("full", { max: MAX_INVITES })}</p>
          )}
        </ClientMessages>
      </Panel>
      {pastEvents.length > 0 && roomForInvite(invites.length) && (
        <Panel id="again" heading={t("invite.again")}>
          <ClientMessages namespaces={["Invites"]}>
            <InviteAgain
              eventId={id}
              events={pastEvents.map((each) => ({ id: each.id, label: each.startsAt ? `${each.title} · ${formatDay(each.startsAt, each.timeZone, locale)}` : each.title }))}
              from={chosen?.id}
              guests={pastGuests}
            />
          </ClientMessages>
        </Panel>
      )}
      {event.inviteOnly && share}
    </>
  );
}

// The event link: copied, shared through the phone's share sheet, or held up at the door as a code.
async function ShareLink({ event, mail }: { event: HostEvent; mail: boolean }) {
  const [t, words] = await Promise.all([getTranslations("Workspace.invite"), getTranslations("Events.share")]);
  const link = eventUrl(event);
  return (
    <Panel id="share" heading={t("share")}>
      <p className="text-sm text-muted-foreground">{t(!event.inviteOnly ? "shareAnyone" : mail ? "shareInvited" : "shareInvitedNoMail")}</p>
      <p data-slot="event-link" className="font-mono text-sm break-all">
        {link}
      </p>
      <ClientMessages namespaces={["Events.share"]}>
        <ShareActions link={link} title={event.title} />
      </ClientMessages>
      <details className="group/qr">
        <summary className="w-fit cursor-pointer text-sm font-medium underline underline-offset-4">{words("qr")}</summary>
        <div className="flex flex-col gap-2 pt-3">
          <p className="text-sm text-muted-foreground">{words("qrHint")}</p>
          {/* Its name carries the link it encodes, for anyone who cannot scan it. The white tile is the
              code's own, which a scanner needs, whatever the poster. */}
          <div
            role="img"
            aria-label={words("qrLabel", { link })}
            className="w-48 max-w-full rounded-xl bg-white p-3 ring-1 ring-foreground/10 [&>svg]:h-auto [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: qrSvg(link) }}
          />
        </div>
      </details>
    </Panel>
  );
}
