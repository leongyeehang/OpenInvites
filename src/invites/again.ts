import type { SavedStatus } from "@/rsvps/form";

// Inviting past guests again: who of an earlier event's people a host may invite to this one. The
// rules alone; the repository reads them (past-guests.ts).

// Someone of the earlier event: a guest who replied, with what they said, or one invited who never
// did. `stopped` is one who used the stop link of the earlier event, or
// whose invite to any other of the host's events says they stopped its email. A stop through a reply
// takes the address off it, so a stop of a third event's email made there is not known here: the
// link promised to stop that event's alone.
export type PastGuest = { id: string; name: string; email: string | null; phone: string | null; said: SavedStatus | null; stopped: boolean };

type Person = { name: string; email: string | null };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// By email where both have one, or else by name: two people called Mei with an email each are two.
const samePerson = (a: Person, b: Person) => (a.email && b.email ? same(a.email, b.email) : same(a.name, b.name));

// Each of them once, but for those this event has already. Whoever stopped email is offered
// without their address, so the host can pass them their link by hand and the site writes to them
// no more.
export function guestsToInviteAgain(past: PastGuest[], here: Person[]): PastGuest[] {
  const offered: PastGuest[] = [];
  const seen: Person[] = [...here];
  for (const guest of past) {
    if (seen.some((person) => samePerson(person, guest))) continue;
    seen.push(guest);
    offered.push(guest.stopped ? { ...guest, email: null } : guest);
  }
  return offered;
}

// Ticked when the list is first shown: those who came, or meant to.
export const likelyAgain = ({ said }: Pick<PastGuest, "said">): boolean => said === "going" || said === "maybe" || said === "waitlisted";
