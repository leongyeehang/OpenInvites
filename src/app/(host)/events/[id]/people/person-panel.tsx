import { Check, X } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HostEvent } from "@/events/repository";
import { formatMoment } from "@/events/time";
import { deleteInviteAction } from "@/invites/actions";
import { canMailInvite, inviteState, inviteUrl, mailStopped, MAX_LETTER } from "@/invites/invite";
import type { ListedInvite } from "@/invites/repository";
import { ClientMessages } from "@/locale/client-messages";
import type { GuestAnswer } from "@/questions/repository";
import type { HostGuest } from "@/rsvps/repository";
import { Glass } from "@/themes/glass";
import type { Person } from "@/workspace/people";
import { CopyInviteLink } from "./copy-invite-link";
import { GuestActions, PEOPLE_HEADING, PERSON_HEADING } from "./guest-panel";
import { LetterField } from "./letter-field";
import { SendInvite } from "./send-invite";
import { ShareInviteLink } from "./share-invite-link";

// Everything about one person (event workspace spec, "People"): what they replied and what the host
// can do about it, then how their invite stands, with its link, its invitation and its letter.
// Removing the reply and deleting the invite stay two things, each asked about in its own words.
export async function PersonPanel({
  event,
  person,
  answers,
  sending,
  shared,
  close,
}: {
  event: HostEvent;
  person: Person;
  answers: GuestAnswer[];
  // Whether an invitation can be emailed at all: the site has mail and the event is published.
  sending: boolean;
  // What a share sheet sends with their link, in the event's language as the email is.
  shared: { title: string; text: string };
  close: string;
}) {
  const t = await getTranslations("Workspace");
  return (
    <section aria-labelledby={PERSON_HEADING} data-slot="person">
      <Glass className="flex flex-col gap-5 p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={PERSON_HEADING} tabIndex={-1} className="text-xl font-bold tracking-tight break-words outline-none">
              {person.name}
            </h2>
            <p className="text-muted-foreground">
              {t(`shows.${person.standing}`)}
              {person.position !== undefined && ` · ${t("people.position", { position: person.position })}`}
            </p>
          </div>
          <Button asChild variant="ghost" size="icon" className="size-10 shrink-0 rounded-full">
            <Link href={close} scroll={false} aria-label={t("people.close")}>
              <X aria-hidden />
            </Link>
          </Button>
        </div>
        {person.guest && <Reply event={event} guest={person.guest} answers={answers} />}
        {person.invite && <Invited event={event} person={person} invite={person.invite} sending={sending} shared={shared} />}
      </Glass>
    </section>
  );
}

async function Reply({ event, guest, answers }: { event: HostEvent; guest: HostGuest; answers: GuestAnswer[] }) {
  const [t, format, locale] = await Promise.all([getTranslations("Guests"), getFormatter(), getLocale()]);
  const named = guest.plusOneNames.filter(Boolean);
  const moment = (when: Date) => formatMoment(when, event.timeZone, locale);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 text-sm">
        {/* The panel's heading says where an approved reply stands; one the host has yet to approve,
            or declined, says here what it answered. */}
        {guest.approval !== "approved" && <p>{t(`group.${guest.status}`)}</p>}
        {guest.plusOnes > 0 && <p>{t("plusOnes", { count: guest.plusOnes })}</p>}
        {named.length > 0 && <p>{t("bringing", { names: format.list(named) })}</p>}
        {guest.mailStoppedAt ? (
          <p>{t("row.mailStopped")}</p>
        ) : (
          guest.email && (
            <p className="break-all">
              <span>{guest.email}</span>
              {/* Beside an address the guest proved with a code (spec, story 156). */}
              {guest.emailVerifiedAt && (
                <>
                  <Check aria-hidden className="ml-1 inline size-3.5 align-[-2px]" />
                  <span className="sr-only"> {t("row.emailChecked")}</span>
                </>
              )}
            </p>
          )
        )}
        {guest.phone && <p className="break-all">{guest.phone}</p>}
        <p className="text-muted-foreground">
          <span>{t("replied", { when: moment(guest.repliedAt) })}</span>
          {guest.updatedAt > guest.repliedAt && <span> · {t("changed", { when: moment(guest.updatedAt) })}</span>}
        </p>
      </div>
      {answers.length > 0 && (
        <dl className="flex flex-col gap-2 text-sm">
          {answers.map((given) => (
            <div key={given.questionId}>
              <dt className="text-muted-foreground">{given.prompt}</dt>
              <dd className="font-medium break-words">{format.list(given.values, { type: "conjunction" })}</dd>
            </div>
          ))}
        </dl>
      )}
      <ClientMessages namespaces={["Guests"]}>
        <GuestActions key={guest.id} eventId={event.id} guest={guest} savedAt={guest.updatedAt.toISOString()} plusOnesAllowed={event.plusOnesAllowed} />
      </ClientMessages>
    </div>
  );
}

async function Invited({ event, person, invite, sending, shared }: { event: HostEvent; person: Person; invite: ListedInvite; sending: boolean; shared: { title: string; text: string } }) {
  const [t, people, locale] = await Promise.all([getTranslations("Invites"), getTranslations("Workspace.people"), getLocale()]);
  const state = inviteState(invite);
  const replied = person.guest !== null;
  const link = inviteUrl(invite.token);
  return (
    <section aria-label={people("invite")} data-slot="person-invite" className={replied ? "flex flex-col gap-3 border-t border-theme-glass-border pt-4" : "flex flex-col gap-3"}>
      {replied && <h3 className="font-medium">{people("invite")}</h3>}
      {person.byEmail && <p className="text-sm">{people("byEmail")}</p>}
      {!replied && (invite.email || invite.phone) && (
        <div className="text-sm">
          {invite.email && <p className="break-all">{invite.email}</p>}
          {invite.phone && <p className="break-all">{invite.phone}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {state !== "replied" && <Badge variant={state === "opened" ? "secondary" : "outline"}>{t(`state.${state}`)}</Badge>}
        {/* The guest used the stop link at the foot of an invitation, or of mail about the reply they
            made through it: nothing more is sent. */}
        {mailStopped(invite) && <Badge variant="outline">{t("stopped")}</Badge>}
        {invite.sentAt && <time dateTime={invite.sentAt.toISOString()}>{t("sentAt", { date: formatMoment(invite.sentAt, event.timeZone, locale) })}</time>}
      </div>
      {/* On an invite-only event, an invite with no email is let in by its link alone, which the host
          should know before passing it on (M6 spec, "The invite list"). */}
      {event.inviteOnly && !invite.email && <p className="text-sm text-attention">{t("linkLetsIn")}</p>}
      <ClientMessages namespaces={["Invites"]}>
        {/* The link is the guest's to reply with; once they have, it is their edit link, theirs alone. */}
        {state !== "replied" && <p className="font-mono text-sm break-all">{link}</p>}
        <div className="flex flex-wrap gap-2">
          {state !== "replied" && <CopyInviteLink link={link} name={invite.name} />}
          {state !== "replied" && <ShareInviteLink link={link} name={invite.name} {...shared} />}
          {sending && canMailInvite(invite) && <SendInvite key={invite.id} eventId={event.id} inviteId={invite.id} name={invite.name} again={invite.sentAt !== null} />}
          {/* Deleting cannot be undone, so it is confirmed. It leaves the reply, if there is one. */}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={t("deleteLabel", { name: invite.name })}>
                {people("deleteInvite")}
              </Button>
            </AlertDialogTrigger>
            <DeleteDialogContent focusAfter={replied ? PERSON_HEADING : PEOPLE_HEADING}>
              <form action={deleteInviteAction.bind(null, event.id, invite.id)}>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("deleteTitle", { name: invite.name })}</AlertDialogTitle>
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
        {event.lettersEnabled && <LetterField key={invite.id} eventId={event.id} inviteId={invite.id} letter={invite.letter} nameId={PERSON_HEADING} maxLetter={MAX_LETTER} />}
      </ClientMessages>
    </section>
  );
}
