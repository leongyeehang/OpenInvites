// The bring list (CONTEXT.md): what a host asks guests to bring, a thing a line, and how many of each.
// These are the rules alone; the repository keeps who said they would bring what.

export const BRING_LIMITS = { things: 40, name: 80, wanted: 99 } as const;

export type BringThing = { name: string; wanted: number };

export type BringError = "bringTooMany" | "bringTooLong" | "bringWanted";

// "Drinks x 3", "Drinks ×3" and "Drinks * 3" ask for three; a line with no number asks for one. Only at
// the end, after a space, so "Pyrex" and "7x7 cake tin" are names.
const WANTED = /\s[x×*]\s*(\d+)$/i;

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

// What two lines are the same thing by, and what a thing keeps its takers by when the list is saved.
export const sameThing = (name: string) => tidy(name).toLocaleLowerCase("en");

// The host's list as they type it in Settings. A thing written twice is asked for once, with both
// numbers together.
export function parseBringList(text: string): { ok: true; things: BringThing[] } | { ok: false; error: BringError } {
  const things = new Map<string, BringThing>();
  for (const line of text.split(/\r?\n/).map(tidy).filter(Boolean)) {
    const number = line.match(WANTED);
    const name = number ? line.slice(0, number.index).trim() : line;
    const wanted = number ? Number(number[1]) : 1;
    if ([...name].length > BRING_LIMITS.name) return { ok: false, error: "bringTooLong" };
    const thing = { name, wanted: wanted + (things.get(sameThing(name))?.wanted ?? 0) };
    if (thing.wanted < 1 || thing.wanted > BRING_LIMITS.wanted) return { ok: false, error: "bringWanted" };
    things.set(sameThing(name), { ...thing, name: things.get(sameThing(name))?.name ?? name });
  }
  return things.size > BRING_LIMITS.things ? { ok: false, error: "bringTooMany" } : { ok: true, things: [...things.values()] };
}

export function bringListText(things: BringThing[]): string {
  return things.map(({ name, wanted }) => (wanted > 1 ? `${name} x ${wanted}` : name)).join("\n");
}

export type StoredThing = { id: string; name: string; removed: boolean };

// Which stored thing each line now is, so that who said they would bring it is kept. By its name
// first, one taken off the list before included. Then a line that matches nothing, in the place of a
// thing whose line is gone, is that thing renamed: Settings saves as the host types, so "Drinks"
// becomes "Soft drinks" by way of every word between. Undefined is a new thing.
export function matchThings(stored: StoredThing[], things: BringThing[]): (string | undefined)[] {
  const byName = new Map(stored.map((each) => [sameThing(each.name), each.id]));
  const matched = things.map(({ name }) => byName.get(sameThing(name)));
  const taken = new Set(matched);
  const listed = stored.filter((each) => !each.removed);
  return matched.map((id, at) => {
    if (id) return id;
    const there = listed[at];
    return listed.length === things.length && there && !taken.has(there.id) ? there.id : undefined;
  });
}

// Who may say they will bring something: a guest whose reply says they are coming, or may be, once
// the host has let them in. Someone waiting for a place is asked for nothing yet.
export function brings(reply: { status: string; approval: string }): boolean {
  return reply.approval === "approved" && (reply.status === "going" || reply.status === "maybe");
}
