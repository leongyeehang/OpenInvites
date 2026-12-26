import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { albumState } from "@/album/album";
import { AlbumReminderNotice } from "@/album/album-reminder-notice";
import { albumTotals, countAwaitingByEvent } from "@/album/repository";
import { requireHost } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { waitingFor, type WaitingKind } from "@/dashboard/waiting";
import { findHostEvent, type HostEvent } from "@/events/repository";
import { eventPath } from "@/events/slug";
import { formatDay, formatMoment, formatWhen, isDated } from "@/events/time";
import { featureOn, siteFeatures } from "@/features";
import { can } from "@/hosts/role";
import { instanceLimits } from "@/instance/repository";
import { countUnrepliedByEvent } from "@/invites/repository";
import { ClientMessages } from "@/locale/client-messages";
import { countFailedMailByEvent } from "@/mail/failed";
import { formatOption } from "@/polls/format";
import { leading, pollState, tally } from "@/polls/poll";
import { loadPoll } from "@/polls/repository";
import { listAnswersByGuest, listQuestions } from "@/questions/repository";
import { retentionFloorDays } from "@/retention/floor";
import { deletionDate } from "@/retention/plan";
import { asTally, countRsvps, type RsvpCounts } from "@/rsvps/counts";
import { listGuestList, type HostGuest } from "@/rsvps/repository";
import { Glass } from "@/themes/glass";
import { answerSummaries, isOver, overviewPanels, type AnswerSummary, type Panel as PanelName } from "@/workspace/overview";
import { Panel, TEXT_LINK } from "@/workspace/panel";
import { eventPage } from "@/workspace/paths";
import { peopleSearch, type Show } from "@/workspace/people";
import { PlanChange, planChangeOf } from "@/workspace/plan-change";
import { RefreshWhileWatching } from "@/workspace/refresh-while-watching";
import { DuplicateButton } from "../duplicate-button";
import { KeepsakeLink } from "./keepsake-link";

export async function generateMetadata({ params }: PageProps<"/events/[id]">): Promise<Metadata> {
  const [host, { id }] = await Promise.all([requireHost(), params]);
  const event = await findHostEvent(host.id, id);
  return { title: event?.title };
}

const LATEST = 5;

// The Overview, where a published event opens (event workspace spec, "Overview"): how many are
// coming, what waits for the host, who has just replied and the plan, each leading to the page that
// deals with it, and what guests answered. What is on it and in what order is overview.ts's to say.
// A draft has nobody coming yet, so its front page is the editor. It redraws itself while watched, as
// the guest list always has.
export default async function OverviewPage({ params, searchParams }: PageProps<"/events/[id]">) {
  const [host, { id }, { from }, t, waits, manage, locale] = await Promise.all([
    requireHost(),
    params,
    searchParams,
    getTranslations("Workspace"),
    getTranslations("Host.dashboard.waiting"),
    getTranslations("Events.manage"),
    getLocale(),
  ]);
  const event = await findHostEvent(host.id, id);
  if (!event) notFound();
  if (event.state === "draft") redirect(`${eventPage(id, "edit")}${typeof from === "string" ? `?from=${encodeURIComponent(from)}` : ""}`);

  const now = new Date();
  const switches = await siteFeatures();
  const albumOn = featureOn(switches, "album");
  const album = albumState(event, now, albumOn);
  const [guests, questions, answers, limits, failed, unanswered, awaiting, totals, change, poll] = await Promise.all([
    listGuestList(id),
    listQuestions(id),
    listAnswersByGuest(id),
    instanceLimits(),
    countFailedMailByEvent([id]),
    countUnrepliedByEvent([id]),
    album === "open" ? countAwaitingByEvent([id]) : new Map<string, number>(),
    albumTotals(id),
    planChangeOf(event),
    pollState(event) === "open" ? loadPoll(id) : null,
  ]);
  const over = isOver(event, now);
  const counts = countRsvps(guests.map(asTally));
  const waiting = waitingFor(
    { ...event, counts },
    { failedMail: failed.get(id), unanswered: unanswered.get(id), photos: awaiting.get(id), untold: 0 },
    { over, now, anyDay: true },
  );
  const latest = [...guests].sort((a, b) => b.repliedAt.getTime() - a.repliedAt.getTime());
  const said = answerSummaries(questions, answers, latest.filter(({ status, approval }) => status === "going" && approval === "approved"));
  const items = totals.photos + totals.videos;
  const deletion = deletionDate(event, limits.retentionDays, retentionFloorDays());
  const reminded = albumOn && event.albumRemindedAt !== null && event.albumReminderDays !== null && items > 0;

  const panels: Record<PanelName, () => ReactNode> = {
    empty: () => (
      <Panel id="empty" heading={t("overview.emptyTitle")}>
        <p className="text-muted-foreground">{t("overview.emptyText")}</p>
        {event.state === "published" && (
          <Button asChild className="self-start rounded-full px-5 font-semibold">
            <Link href={eventPage(id, "invite")}>{t("frame.invite")}</Link>
          </Button>
        )}
      </Panel>
    ),
    headcount: () => <Headcount event={event} counts={counts} unanswered={unanswered.get(id) ?? 0} over={over} />,
    waiting: () => (
      <Panel id="waiting" heading={waits("title")}>
        <ul className="flex flex-col divide-y divide-theme-glass-border">
          {waiting.map(({ kind, count }) => (
            <li key={kind}>
              <Link href={WAITING_AT[kind](event)} prefetch={kind === "photos" ? false : undefined} className="flex min-h-12 items-center justify-between gap-3 py-2 font-medium hover:underline">
                <span>{waits(kind, { count })}</span>
                <span aria-hidden>→</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    ),
    latest: () => <Latest event={event} guests={latest.slice(0, LATEST)} locale={locale} />,
    plan: () => <Plan event={event} poll={poll} locale={locale} />,
    answers: () => <Answers eventId={id} answers={said} />,
    album: () => (
      <Panel id="album" heading={t("tabs.album")}>
        <p>{t("overview.albumHolds", { photos: totals.photos, videos: totals.videos })}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href={`${eventPath(event)}#album-heading`} prefetch={false} className={TEXT_LINK}>
            {t("overview.seeAlbum")}
          </Link>
          <Link href={eventPage(id, "album")} className={TEXT_LINK}>
            {t("overview.manageAlbum")}
          </Link>
        </div>
      </Panel>
    ),
    keep: () => (
      <Panel id="keep" heading={t("overview.keep")}>
        <KeepsakeLink event={event} album={albumOn} />
        {can(event.role, "duplicate") && <DuplicateButton eventId={id} label={manage("duplicate")} hint={manage("duplicateHint")} />}
      </Panel>
    ),
  };
  const shown = overviewPanels({ over, replies: guests.length, waiting: waiting.length, album: album === "open" && items > 0, answers: said.length });

  return (
    <>
      <RefreshWhileWatching />
      <h1 className="sr-only">{t("tabs.overview")}</h1>
      {change && (
        <Glass className="p-4">
          <PlanChange eventId={id} change={change} />
        </Glass>
      )}
      {reminded && (
        <ClientMessages namespaces={["Events.album"]}>
          <Glass className="p-4">
            <AlbumReminderNotice eventId={id} album={totals} />
          </Glass>
        </ClientMessages>
      )}
      {deletion && <p className="rounded-2xl bg-attention-soft px-4 py-3 text-sm font-medium text-attention">{manage("deletionDate", { date: formatDay(deletion, event.timeZone, locale) })}</p>}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {shown.map((name) => (
          <Slot key={name}>{panels[name]()}</Slot>
        ))}
      </div>
    </>
  );
}

const Slot = ({ children }: { children: ReactNode }) => children;

// Where each line is dealt with. Photos are approved in the album itself, on the event page.
const WAITING_AT: Record<WaitingKind, (event: HostEvent) => string> = {
  failedMail: ({ id }) => eventPage(id, "people"),
  toApprove: ({ id }) => `${eventPage(id, "people")}${peopleSearch({ show: "pending" })}`,
  photos: (event) => `${eventPath(event)}#album-heading`,
  // Never a line here: the notice at the top of this page says it, with what to do about it.
  untold: ({ id }) => eventPage(id),
  unanswered: ({ id }) => `${eventPage(id, "people")}${peopleSearch({ show: "noReply" })}`,
};

async function Headcount({ event, counts, unanswered, over }: { event: HostEvent; counts: RsvpCounts; unanswered: number; over: boolean }) {
  const t = await getTranslations("Workspace");
  const left = event.capacity === null ? null : Math.max(0, event.capacity - counts.headcount);
  const lines: [Show, number, boolean][] = [
    ["pending", counts.pending, event.approvalRequired],
    ["going", counts.going, true],
    ["waitlisted", counts.waitlisted, event.capacity !== null],
    ["maybe", counts.maybe, true],
    ["noReply", unanswered, false],
    ["cant", counts.cant, true],
    ["declined", counts.declined, false],
  ];
  return (
    <Panel id="headcount" heading={t(over ? "overview.saidGoing" : "overview.coming")}>
      <p>
        <span data-slot="headcount" className="text-5xl font-bold tracking-tight tabular-nums">
          {counts.headcount}
        </span>{" "}
        <span className="text-muted-foreground">{t("overview.people", { count: counts.headcount })}</span>
      </p>
      {left !== null && !over && <p className="text-sm">{t("overview.placesLeft", { left, capacity: event.capacity! })}</p>}
      <ul className="flex flex-wrap gap-2">
        {lines
          .filter(([, count, always]) => always || count > 0)
          .map(([show, count]) => (
            <li key={show}>
              <Link href={`${eventPage(event.id, "people")}${peopleSearch({ show })}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border bg-secondary px-3.5 text-sm hover:underline">
                <span className="font-bold tabular-nums">{count}</span>
                {t(`shows.${show}`)}
              </Link>
            </li>
          ))}
      </ul>
    </Panel>
  );
}

async function Latest({ event, guests, locale }: { event: HostEvent; guests: HostGuest[]; locale: string }) {
  const t = await getTranslations("Workspace");
  const people = eventPage(event.id, "people");
  return (
    <Panel
      id="latest"
      heading={t("overview.latest")}
      aside={
        <Link href={people} className={TEXT_LINK}>
          {t("overview.everyone")}
        </Link>
      }
    >
      <ul className="flex flex-col divide-y divide-theme-glass-border">
        {guests.map((guest) => (
          <li key={guest.id}>
            <Link href={`${people}${peopleSearch({ person: guest.id })}`} className="flex min-h-12 items-center justify-between gap-3 py-2 hover:underline">
              <span className="min-w-0">
                <span className="block font-medium break-words">{guest.name}</span>
                <span className="block text-sm text-muted-foreground">{formatMoment(guest.repliedAt, event.timeZone, locale)}</span>
              </span>
              <span className="shrink-0 text-sm">
                {t(`shows.${guest.approval === "approved" ? guest.status : guest.approval}`)}
                {guest.plusOnes > 0 && ` +${guest.plusOnes}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// When, where and who can open it, with how often it has been. While guests vote on a date, how the
// vote stands, which the editor's date sheet settles.
async function Plan({ event, poll, locale }: { event: HostEvent; poll: Awaited<ReturnType<typeof loadPoll>> | null; locale: string }) {
  const t = await getTranslations("Workspace.overview");
  const tallies = poll ? tally(poll.options, poll.votes, poll.voters) : [];
  const ahead = new Set(leading(tallies));
  const facts: [string, ReactNode][] = [
    [
      t("when"),
      isDated(event) ? (
        formatWhen(event, locale)
      ) : poll ? (
        <>
          {t("votes", { count: poll.voters.length })}
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {poll.options.map((option, index) => (
              <li key={option.id} className={ahead.has(option.id) ? "font-semibold" : undefined}>
                {t("votesFor", { option: formatOption(option, locale), count: tallies[index].yes.length, maybe: tallies[index].ifNeedBe.length })}
              </li>
            ))}
          </ul>
        </>
      ) : (
        t("noDate")
      ),
    ],
    [t("where"), event.location || t("noPlace")],
    [t("whoOpens"), t(event.inviteOnly ? "onlyInvited" : "anyone")],
    [t("opened"), t("openedTimes", { count: event.views })],
  ];
  return (
    <Panel
      id="plan"
      heading={t("plan")}
      aside={
        <Link href={`${eventPage(event.id, "edit")}${poll ? "?sheet=when" : ""}`} className={TEXT_LINK}>
          {t(poll ? "pickDate" : "changePlan")}
        </Link>
      }
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-sm leading-6 text-muted-foreground">{name}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

async function Answers({ eventId, answers }: { eventId: string; answers: AnswerSummary[] }) {
  const [t, format] = await Promise.all([getTranslations("Workspace.overview"), getFormatter()]);
  const people = eventPage(eventId, "people");
  return (
    <Panel id="answers" heading={t("answers")} className="md:col-span-2">
      <p className="text-sm text-muted-foreground">{t("answersHint")}</p>
      <div className="grid gap-5 md:grid-cols-2">
        {answers.map((answer) => (
          <div key={answer.id} className="min-w-0">
            <h3 className="font-medium break-words">{answer.prompt}</h3>
            {answer.kind === "counted" ? (
              <ul className="mt-2 flex flex-col gap-1.5">
                {answer.options.map(({ option, count }) => (
                  <li key={option} className="text-sm">
                    <span className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{answer.yesNo && (option === "yes" || option === "no") ? t(option) : option}</span>
                      <span className="font-semibold tabular-nums">{format.number(count)}</span>
                    </span>
                    <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-secondary">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((count / answer.answered) * 100)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="mt-2 flex flex-col gap-2 text-sm">
                {answer.latest.map(({ guestId, name, text }) => (
                  <li key={guestId}>
                    <span className="block break-words">{text}</span>
                    <Link href={`${people}${peopleSearch({ person: guestId })}`} className="text-muted-foreground hover:underline">
                      {name}
                    </Link>
                  </li>
                ))}
                {answer.answered > answer.latest.length && (
                  <li>
                    <Link href={`${people}${peopleSearch({ show: "going" })}`} className={TEXT_LINK}>
                      {t("moreAnswers", { count: answer.answered - answer.latest.length })}
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
