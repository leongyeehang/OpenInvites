import { describe, expect, it } from "vitest";
import type { ListedInvite } from "../invites/repository";
import type { HostGuest } from "../rsvps/repository";
import { filterPeople, parsePeopleQuery, peopleCounts, peopleRows, peopleSearch, showsOffered } from "./people";

const day = (n: number) => new Date(Date.UTC(2027, 0, n));

const guest = (id: string, more: Partial<HostGuest> = {}): HostGuest => ({
  id,
  name: id,
  status: "going",
  approval: "approved",
  plusOnes: 0,
  plusOneNames: [],
  email: null,
  emailVerifiedAt: null,
  phone: null,
  mailStoppedAt: null,
  repliedAt: day(2),
  updatedAt: day(2),
  ...more,
});

const invite = (id: string, more: Partial<ListedInvite> = {}): ListedInvite => ({
  id,
  name: id,
  email: null,
  phone: null,
  letter: "",
  token: id,
  openedAt: null,
  rsvpId: null,
  sentAt: null,
  mailStoppedAt: null,
  createdAt: day(1),
  status: null,
  replyMailStoppedAt: null,
  ...more,
});

const show = (people: ReturnType<typeof peopleRows>) => people.map(({ id, standing, invite: theirs, byEmail }) => [id, standing, theirs?.id ?? null, byEmail]);

describe("peopleRows", () => {
  it("is one row for a guest who replied through their invite, and one for an invite nobody answered", () => {
    expect(show(peopleRows([guest("r1")], [invite("i1", { rsvpId: "r1" }), invite("i2")]))).toEqual([
      ["r1", "going", "i1", false],
      ["i2", "noReply", "i2", false],
    ]);
  });

  it("knows an invited person by their email, in any case, when they replied through the event link", () => {
    expect(show(peopleRows([guest("r1", { email: "Mei@Example.test" })], [invite("i1", { email: "mei@example.TEST" })]))).toEqual([["r1", "going", "i1", true]]);
  });

  it("gives one reply one invite: the first made, leaving the other unanswered", () => {
    const invites = [invite("i2", { email: "mei@example.test", createdAt: day(3) }), invite("i1", { email: "mei@example.test", createdAt: day(1) })];
    expect(show(peopleRows([guest("r1", { email: "mei@example.test" })], invites))).toEqual([
      ["r1", "going", "i1", true],
      ["i2", "noReply", "i2", false],
    ]);
  });

  it("never takes an answered invite for another guest with the same email", () => {
    const guests = [guest("r1", { email: "mei@example.test" }), guest("r2", { email: "mei@example.test" })];
    expect(show(peopleRows(guests, [invite("i1", { email: "mei@example.test", rsvpId: "r1" })]))).toEqual([
      ["r1", "going", "i1", false],
      ["r2", "going", null, false],
    ]);
  });

  it("stands a reply by the host's word first, and numbers the waitlist in the order given", () => {
    const people = peopleRows(
      [guest("w1", { status: "waitlisted" }), guest("w2", { status: "waitlisted" }), guest("p", { approval: "pending" }), guest("d", { approval: "declined" }), guest("c", { status: "cant" })],
      [],
    );
    expect(people.map(({ standing, position }) => [standing, position])).toEqual([
      ["waitlisted", 1],
      ["waitlisted", 2],
      ["pending", undefined],
      ["declined", undefined],
      ["cant", undefined],
    ]);
  });
});

describe("peopleCounts and showsOffered", () => {
  it("counts everyone, however many there are", () => {
    const guests = Array.from({ length: 730 }, (_, n) => guest(`r${n}`, { status: n % 2 ? "going" : "maybe" }));
    const counts = peopleCounts(peopleRows(guests, [invite("i1")]));
    expect(counts).toMatchObject({ all: 731, going: 365, maybe: 365, noReply: 1, pending: 0 });
  });

  it("offers To approve, Waitlist and Declined only where they are used, somebody is there, or they are chosen", () => {
    const none = peopleCounts([]);
    const open = { approvalRequired: false, capacity: null };
    expect(showsOffered(open, none, "all")).toEqual(["all", "going", "maybe", "noReply", "cant"]);
    expect(showsOffered({ approvalRequired: true, capacity: 12 }, none, "all")).toEqual(["all", "pending", "going", "waitlisted", "maybe", "noReply", "cant", "declined"]);
    expect(showsOffered(open, { ...none, waitlisted: 1 }, "all")).toContain("waitlisted");
    expect(showsOffered(open, none, "pending")).toContain("pending");
  });
});

describe("filterPeople", () => {
  const people = peopleRows(
    [
      guest("r1", { name: "Zoë Tan", plusOneNames: ["", "Arjun Rao"], plusOnes: 2, repliedAt: day(5) }),
      guest("r2", { name: "adam", email: "Adam@Example.test", repliedAt: day(3) }),
      guest("r3", { name: "Bea", status: "waitlisted", phone: "+65 9123 4567", repliedAt: day(9) }),
      guest("r4", { name: "Cy", status: "waitlisted", repliedAt: day(1) }),
    ],
    [invite("i1", { name: "陈小美", createdAt: day(7) })],
  );
  const ids = (question: Partial<Parameters<typeof filterPeople>[1]>) => filterPeople(people, { show: "all", q: "", sort: "latest", ...question }, "en").map(({ id }) => id);

  it("is latest first, or by name", () => {
    expect(ids({})).toEqual(["r3", "i1", "r1", "r2", "r4"]);
    expect(ids({ sort: "name" }).slice(0, 4)).toEqual(["r2", "r3", "r4", "r1"]);
  });

  it("keeps the waitlist in its own order", () => {
    expect(ids({ show: "waitlisted" })).toEqual(["r3", "r4"]);
    expect(ids({ show: "waitlisted", sort: "name" })).toEqual(["r3", "r4"]);
  });

  it("finds a person by a plus-one's name, an email in any case, a number however it is spaced, or a Chinese name", () => {
    expect(ids({ q: "arjun" })).toEqual(["r1"]);
    expect(ids({ q: "ADAM@" })).toEqual(["r2"]);
    expect(ids({ q: "91234567" })).toEqual(["r3"]);
    expect(ids({ q: "小美" })).toEqual(["i1"]);
    expect(ids({ q: "nobody" })).toEqual([]);
  });

  it("searches within a filter", () => {
    expect(ids({ show: "noReply", q: "adam" })).toEqual([]);
  });
});

describe("the page's address", () => {
  it("reads what it knows and shows everyone for the rest", () => {
    expect(parsePeopleQuery({ show: "noReply", q: "  mei ", sort: "name", person: "p1" })).toEqual({ show: "noReply", q: "mei", sort: "name", person: "p1", rows: 100 });
    expect(parsePeopleQuery({ show: "everything", q: ["a", "b"], sort: "size" })).toEqual({ show: "all", q: "", sort: "latest", person: null, rows: 100 });
    expect(parsePeopleQuery({ rows: "300" }).rows).toBe(300);
    expect(parsePeopleQuery({ rows: "-5" }).rows).toBe(100);
  });

  it("writes only what was asked", () => {
    expect(peopleSearch({})).toBe("");
    expect(peopleSearch({ rows: 200 })).toBe("?rows=200");
    expect(peopleSearch({ show: "pending", q: "a&b", sort: "name", person: "p1" })).toBe("?show=pending&q=a%26b&sort=name&person=p1");
  });
});
