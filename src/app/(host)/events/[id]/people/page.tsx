import { ChevronRight, Download, Search } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHost } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { acceptsRsvps } from "@/events/access";
import { findHostEvent, type HostEvent } from "@/events/repository";
import { formatMoment } from "@/events/time";
import { can } from "@/hosts/role";
import { awaitsInvitation, canMailInvite } from "@/invites/invite";
import { listInvites } from "@/invites/repository";
import { cn } from "@/lib/utils";
import { ClientMessages } from "@/locale/client-messages";
import { translatorFor } from "@/locale/messages";
import { isMailConfigured } from "@/mail/config";
import { FailedMailNotice } from "@/mail/failed-mail-notice";
import { listAnswersByGuest } from "@/questions/repository";
import { listGuestList } from "@/rsvps/repository";
import { Glass } from "@/themes/glass";
import { isOver } from "@/workspace/overview";
import { TEXT_LINK } from "@/workspace/panel";
import { eventPage } from "@/workspace/paths";
import { filterPeople, parsePeopleQuery, PEOPLE_AT_ONCE, peopleCounts, peopleRows, peopleSearch, showsOffered, type PeopleQuery, type Person, type Show } from "@/workspace/people";
import { RefreshWhileWatching } from "@/workspace/refresh-while-watching";
import { ManageHeading, ManageIntro } from "../manage-heading";
import { ApproveAll } from "./approve-all";
import { PEOPLE_HEADING } from "./guest-panel";
import { PanelFocus } from "./panel-focus";
import { PersonPanel } from "./person-panel";
import { SendUnsentInvites } from "./send-invite";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Workspace.tabs");
  return { title: t("people") };
}

// Everyone who replied and everyone invited who has not, one row each (event workspace spec,
// "People"): filters with their numbers, a search, and a person's own panel, beside the list on a
// desktop and in its place on a phone. The filter, the search, the order and the open person are all
// in the address, so Back works and any line elsewhere can lead straight to what it is about. The
// server works out the list (workspace/people.ts) and sends a hundred rows at a time. The page
// redraws itself while the host watches.
export default async function PeoplePage({ params, searchParams }: PageProps<"/events/[id]/people">) {
  const [host, { id }, asked, t, locale] = await Promise.all([requireHost(), params, searchParams, getTranslations("Workspace"), getLocale()]);
  const event = await findHostEvent(host.id, id);
  if (!event || !can(event.role, "guests")) notFound();

  const query = parsePeopleQuery(asked);
  const [guests, invites, answers, theirs] = await Promise.all([listGuestList(id), listInvites(id), listAnswersByGuest(id), translatorFor(event.locale)]);
  const people = peopleRows(guests, invites);
  const counts = peopleCounts(people);
  const found = filterPeople(people, query, locale);
  // An invite's own id leads to whoever it turned out to be.
  const open = query.person ? people.find((person) => person.id === query.person || person.invite?.id === query.person) : undefined;
  const mail = isMailConfigured();
  const sending = mail && event.state === "published";
  const unsent = people.filter(({ standing, invite }) => standing === "noReply" && invite && awaitsInvitation(invite)).length;
  const to = (change: Partial<PeopleQuery>) => `${eventPage(id, "people")}${peopleSearch({ ...query, person: null, ...change })}`;

  return (
    <>
      <RefreshWhileWatching />
      <PanelFocus />
      <ManageIntro heading={<ManageHeading id={PEOPLE_HEADING}>{t("tabs.people")}</ManageHeading>} />
      <FailedMailNotice eventId={id} />
      <div className={cn("grid items-start gap-4", open && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]")}>
        <div className={cn("flex min-w-0 flex-col gap-4", open && "max-lg:hidden")}>
          <Filters shows={showsOffered(event, counts, query.show)} counts={counts} chosen={query.show} to={to} />
          <div className="flex flex-wrap items-center gap-3">
            {/* A question asked of the page itself, so it works without JavaScript and Back undoes it. */}
            <Form action={eventPage(id, "people")} role="search" className="flex min-w-56 flex-1 gap-2">
              {query.show !== "all" && <input type="hidden" name="show" value={query.show} />}
              {query.sort !== "latest" && <input type="hidden" name="sort" value={query.sort} />}
              <Input key={query.q} type="search" name="q" defaultValue={query.q} aria-label={t("people.search")} placeholder={t("people.search")} autoComplete="off" className="h-11 rounded-full px-4" />
              <Button type="submit" variant="outline" className="h-11 rounded-full px-4">
                <Search aria-hidden />
                {t("people.find")}
              </Button>
            </Form>
            {query.show !== "waitlisted" && found.length > 1 && (
              <p className="flex gap-3 text-sm">
                {(["latest", "name"] as const).map((sort) => (
                  <Link key={sort} href={to({ sort })} scroll={false} aria-current={query.sort === sort || undefined} className={query.sort === sort ? "font-semibold" : TEXT_LINK}>
                    {t(`people.sort.${sort}`)}
                  </Link>
                ))}
              </p>
            )}
          </div>
          <ClientMessages namespaces={["Workspace.people", "Invites"]}>
            {query.show === "pending" && <ApproveAll eventId={id} waiting={counts.pending} capacity={event.capacity} mail={mail && acceptsRsvps(event.state)} />}
            {query.show === "noReply" &&
              mail &&
              people.some(({ standing, invite }) => standing === "noReply" && invite && canMailInvite(invite)) &&
              (sending ? <SendUnsentInvites eventId={id} count={unsent} /> : <p className="text-sm text-muted-foreground">{t("people.sendWhenPublished")}</p>)}
          </ClientMessages>
          <List event={event} people={found.slice(0, query.rows)} query={query} everyone={people.length} open={open} locale={locale} to={to} />
          {found.length > query.rows && (
            <Link href={to({ rows: query.rows + PEOPLE_AT_ONCE })} scroll={false} className={cn(TEXT_LINK, "self-center p-2")}>
              {t("people.more", { shown: query.rows, count: found.length })}
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
            <p className="text-sm text-muted-foreground">{t("people.live")}</p>
            {people.length > 0 && (
              <Button asChild variant="outline" size="sm">
                <a href={`/api/events/${id}/guests.csv`} download>
                  <Download aria-hidden />
                  {t("people.download")}
                </a>
              </Button>
            )}
          </div>
        </div>
        {open && (
          <div className="lg:sticky lg:top-4">
            <PersonPanel
              event={event}
              person={open}
              answers={(open.guest && answers[open.guest.id]) ?? []}
              sending={sending}
              shared={{ title: event.title, text: theirs("Mail.invitation.subject", { host: host.name, title: event.title }) }}
              close={to({})}
            />
          </div>
        )}
      </div>
    </>
  );
}

// One line on a desktop; on a phone it wraps, so that no number is out of sight.
async function Filters({ shows, counts, chosen, to }: { shows: Show[]; counts: Record<Show, number>; chosen: Show; to: (change: Partial<PeopleQuery>) => string }) {
  const t = await getTranslations("Workspace");
  return (
    <nav aria-label={t("people.filters")}>
      <ul className="flex flex-wrap gap-1.5">
        {shows.map((show) => (
          <li key={show}>
            <Link
              href={to({ show, rows: PEOPLE_AT_ONCE })}
              scroll={false}
              aria-current={show === chosen ? "true" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-theme-glass-border px-3.5 text-sm font-medium",
                show === chosen ? "bg-primary text-primary-foreground" : "bg-card hover:border-theme-text",
              )}
            >
              {t(`shows.${show}`)} <span className="tabular-nums">{counts[show]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

async function List({
  event,
  people,
  query,
  everyone,
  open,
  locale,
  to,
}: {
  event: HostEvent;
  people: Person[];
  query: PeopleQuery;
  everyone: number;
  open: Person | undefined;
  locale: string;
  to: (change: Partial<PeopleQuery>) => string;
}) {
  const t = await getTranslations("Workspace");
  if (people.length === 0) {
    return (
      <Glass className="flex flex-col items-start gap-3 p-4 md:p-5">
        <p className="text-muted-foreground">{t(everyone === 0 ? "people.empty" : query.q ? "people.notFound" : "people.nobody", { q: query.q })}</p>
        {everyone === 0 && event.state !== "cancelled" && !isOver(event, new Date()) && (
          <Button asChild variant="outline">
            <Link href={eventPage(event.id, "invite")}>{t("frame.invite")}</Link>
          </Button>
        )}
      </Glass>
    );
  }
  const ordered = query.show === "waitlisted";
  const rows = people.map((person) => (
    <li key={person.id}>
      <Link
        id={`person-${person.id}`}
        href={to({ person: person.id })}
        scroll={false}
        aria-current={person === open ? "true" : undefined}
        className={cn("flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-secondary md:px-5", person === open && "bg-secondary")}
      >
        {/* The waitlist's own list numbers itself for a screen reader; the number is for the eye. */}
        {person.position !== undefined && (
          <span aria-hidden={ordered || undefined} className="text-muted-foreground tabular-nums">
            {person.position}.
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{person.name}</span>
          <span className="block text-sm text-muted-foreground">{formatMoment(person.at, event.timeZone, locale)}</span>
        </span>
        <span className="shrink-0 text-right text-sm">
          <span className="block">{t(`shows.${person.standing}`)}</span>
          {person.guest && person.guest.plusOnes > 0 && <span className="block text-muted-foreground">{t("people.party", { count: person.guest.plusOnes + 1 })}</span>}
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  ));
  const className = "flex flex-col divide-y divide-theme-glass-border overflow-hidden rounded-3xl";
  return <Glass data-slot="people">{ordered ? <ol className={className}>{rows}</ol> : <ul className={className}>{rows}</ul>}</Glass>;
}
