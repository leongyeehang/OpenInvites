import { describe, expect, it } from "vitest";
import { movedSince, planReadAt, plansAfter } from "./told-plan";

const at = (hour: number) => new Date(Date.UTC(2027, 2, 1, hour));
const party = {
  state: "published" as const,
  startsAt: new Date("2027-03-06T11:00:00Z") as Date | null,
  endsAt: null as Date | null,
  allDay: false,
  timeZone: "Asia/Singapore",
  location: "Ah Ma’s house",
};
const later = { ...party, startsAt: new Date("2027-03-06T12:00:00Z") };
const elsewhere = { ...party, location: "The park" };

describe("plansAfter", () => {
  it("keeps the plan a change replaced, and until when it was the plan", () => {
    const plans = plansAfter(null, party, later, at(8));
    expect(plans).toEqual([{ startsAt: "2027-03-06T11:00:00.000Z", endsAt: null, allDay: false, timeZone: "Asia/Singapore", location: "Ah Ma’s house", until: at(8).toISOString() }]);
    expect(movedSince(plans![0], later)).toEqual({ when: true, where: false });
  });

  it("changes nothing when a save moves nothing", () => {
    const plans = plansAfter(null, party, later, at(8));
    expect(plansAfter(plans, later, { ...later }, at(9))).toEqual(plans);
    expect(plansAfter(null, party, { ...party }, at(8))).toBeNull();
  });

  it("counts a new time zone as a new time, as the page then says another hour", () => {
    const abroad = { ...party, timeZone: "Europe/London" };
    expect(movedSince(plansAfter(null, party, abroad, at(8))![0], abroad)).toEqual({ when: true, where: false });
  });

  it("keeps nothing for a draft, a cancelled event, a first date, or an event that is over", () => {
    expect(plansAfter(null, { ...party, state: "draft" }, { ...later, state: "draft" }, at(8))).toBeNull();
    expect(plansAfter(null, { ...party, state: "cancelled" }, { ...later, state: "cancelled" }, at(8))).toBeNull();
    expect(plansAfter(null, { ...party, startsAt: null }, later, at(8))).toBeNull();
    expect(plansAfter(null, party, elsewhere, new Date("2027-03-09T00:00:00Z"))).toBeNull();
  });
});

describe("the plan each guest read", () => {
  // Moved at eight to a later hour, and at ten to the park as well.
  const both = { ...later, location: "The park" };
  const plans = plansAfter(plansAfter(null, party, later, at(8)), later, both, at(10));

  it("is the first for whoever replied before every change: two changes, told as one", () => {
    expect(movedSince(planReadAt(plans, at(7))!, both)).toEqual({ when: true, where: true });
  });

  it("is the one between for whoever replied between, who is told only what moved after", () => {
    expect(movedSince(planReadAt(plans, at(9))!, both)).toEqual({ when: false, where: true });
  });

  it("is what the page says for whoever replied after", () => {
    expect(planReadAt(plans, at(11))).toBeUndefined();
    expect(planReadAt(null, at(7))).toBeUndefined();
  });

  it("needs no telling for the first once a change is taken back, but does for the one between", () => {
    const back = plansAfter(plansAfter(null, party, elsewhere, at(8)), elsewhere, party, at(10));
    expect(movedSince(planReadAt(back, at(7))!, party)).toBeUndefined();
    expect(movedSince(planReadAt(back, at(9))!, party)).toEqual({ when: false, where: true });
  });
});
