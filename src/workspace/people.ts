import { tieRepliesToInvites } from "../invites/invite";
import type { ListedInvite } from "../invites/repository";
import type { HostGuest } from "../rsvps/repository";

// The People page's rules (event workspace spec, "People"): one row for each person, whether they
// replied, were invited, or both, with the filters, the search and the order over them. The replies
// and the invites stay two tables; only what the host reads is one list.

export const SHOWS = ["all", "pending", "going", "waitlisted", "maybe", "noReply", "cant", "declined"] as const;

export type Show = (typeof SHOWS)[number];

// Where a person stands: every filter but All names one.
export type Standing = Exclude<Show, "all">;

export type Person = {
  // The reply's id, or the invite's for somebody who has not replied: what the address calls them.
  id: string;
  name: string;
  standing: Standing;
  guest: HostGuest | null;
  invite: ListedInvite | null;
  // Whether the reply came through the event link, and only its email says whose invite it answers.
  byEmail: boolean;
  // Their place on the waitlist, counted from one.
  position?: number;
  // When they replied, or were invited.
  at: Date;
};

const standingOf = (guest: HostGuest): Standing => (guest.approval === "approved" ? guest.status : guest.approval);

const oldestFirst = <T extends { id: string }>(list: T[], when: (each: T) => Date): T[] =>
  [...list].sort((a, b) => when(a).getTime() - when(b).getTime() || (a.id < b.id ? -1 : 1));

// The replies are given in the guest list's order, which has the waitlist in its own. An invite's
// reply is the one the database ties to it; an unanswered one whose email a reply has, in any case,
// is that reply's too, one invite to one reply, the oldest of each first (invites/invite.ts,
// tieRepliesToInvites), as turning invite-only on would tie them.
export function peopleRows(guests: HostGuest[], invites: ListedInvite[]): Person[] {
  const answered = new Map(invites.flatMap((invite) => (invite.rsvpId ? [[invite.rsvpId, invite] as const] : [])));
  const { tied } = tieRepliesToInvites(
    oldestFirst(guests.filter((guest) => !answered.has(guest.id)), (guest) => guest.repliedAt),
    oldestFirst(invites.filter((invite) => !invite.rsvpId), (invite) => invite.createdAt),
  );
  const inviteOf = new Map(invites.map((invite) => [invite.id, invite]));
  const byEmail = new Map(tied.map(({ replyId, inviteId }) => [replyId, inviteOf.get(inviteId)!]));
  const taken = new Set(tied.map(({ inviteId }) => inviteId));

  let waiting = 0;
  const replied = guests.map((guest): Person => {
    const standing = standingOf(guest);
    return {
      id: guest.id,
      name: guest.name,
      standing,
      guest,
      invite: answered.get(guest.id) ?? byEmail.get(guest.id) ?? null,
      byEmail: byEmail.has(guest.id),
      ...(standing === "waitlisted" ? { position: ++waiting } : {}),
      at: guest.repliedAt,
    };
  });
  const unreplied = invites
    .filter((invite) => !invite.rsvpId && !taken.has(invite.id))
    .map((invite): Person => ({ id: invite.id, name: invite.name, standing: "noReply", guest: null, invite, byEmail: false, at: invite.createdAt }));
  return [...replied, ...unreplied];
}

// How many people each filter holds, of everyone, whatever is on the screen.
export function peopleCounts(people: Person[]): Record<Show, number> {
  const counts = Object.fromEntries(SHOWS.map((show) => [show, 0])) as Record<Show, number>;
  counts.all = people.length;
  for (const { standing } of people) counts[standing] += 1;
  return counts;
}

// The filters offered: To approve, Waitlist and Declined only where the event uses them or somebody
// is in them, and always the one that is chosen.
export function showsOffered(event: { approvalRequired: boolean; capacity: number | null }, counts: Record<Show, number>, chosen: Show): Show[] {
  const used: Partial<Record<Show, boolean>> = { pending: event.approvalRequired, declined: event.approvalRequired, waitlisted: event.capacity !== null };
  return SHOWS.filter((show) => used[show] !== false || counts[show] > 0 || show === chosen);
}

// How many rows the page sends at first, and adds each time more are asked for: an operator may let an
// event have thousands of replies.
export const PEOPLE_AT_ONCE = 100;

export type PeopleQuery = { show: Show; q: string; sort: "latest" | "name"; person: string | null; rows: number };

// What the page's address asks for. Anything it does not know is what the page shows unasked.
export function parsePeopleQuery(params: Record<string, string | string[] | undefined>): PeopleQuery {
  const one = (name: string) => (typeof params[name] === "string" ? params[name] : "");
  return {
    show: SHOWS.find((show) => show === one("show")) ?? "all",
    q: one("q").trim().slice(0, 100),
    sort: one("sort") === "name" ? "name" : "latest",
    person: one("person") || null,
    rows: Math.max(PEOPLE_AT_ONCE, Math.min(100_000, /^\d+$/.test(one("rows")) ? Number(one("rows")) : 0)),
  };
}

// The same question as an address, leaving out what is as the page shows it unasked.
export function peopleSearch({ show = "all", q = "", sort = "latest", person = null, rows = PEOPLE_AT_ONCE }: Partial<PeopleQuery>): string {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (q) params.set("q", q);
  if (sort !== "latest") params.set("sort", sort);
  if (rows > PEOPLE_AT_ONCE) params.set("rows", String(rows));
  if (person) params.set("person", person);
  const text = params.toString();
  return text ? `?${text}` : "";
}

const fold = (text: string) => text.normalize("NFKC").toLowerCase();
const digits = (text: string) => text.replace(/\D/g, "");

// Whether a person answers to what the host typed: by a name, theirs or a plus-one's, an email or a
// phone number, which is matched by its digits however either is spaced.
function matches({ name, guest, invite }: Person, q: string): boolean {
  const asked = fold(q);
  const words = [name, guest?.name, invite?.name, ...(guest?.plusOneNames ?? []), guest?.email, invite?.email, guest?.phone, invite?.phone];
  if (words.some((word) => word && fold(word).includes(asked))) return true;
  const number = /^[\d\s()+.-]+$/.test(q) ? digits(q) : "";
  return number.length >= 3 && [guest?.phone, invite?.phone].some((phone) => phone && digits(phone).includes(number));
}

// The people a question asks for, in its order. The waitlist, asked for alone, is in its own order
// whatever else is asked, since that is the order places are given in.
export function filterPeople(people: Person[], { show, q, sort }: Pick<PeopleQuery, "show" | "q" | "sort">, locale: string): Person[] {
  const found = people.filter((person) => (show === "all" || person.standing === show) && (!q || matches(person, q)));
  if (show === "waitlisted") return found;
  if (sort === "name") return found.sort((a, b) => a.name.localeCompare(b.name, locale));
  return found.sort((a, b) => b.at.getTime() - a.at.getTime());
}
