import { describe, expect, it } from "vitest";
import { dayPhase, happeningUntil } from "./day";

// 19:00 to 22:00 on 6 March in Singapore, which is 11:00 to 14:00 UTC.
const party = { startsAt: new Date("2027-03-06T11:00:00Z"), endsAt: new Date("2027-03-06T14:00:00Z"), allDay: false, timeZone: "Asia/Singapore" };

describe("dayPhase", () => {
  it("turns with the day where the event is, then with its start and its end", () => {
    expect(dayPhase(party, new Date("2027-03-05T15:59:59Z"))).toBe("before");
    expect(dayPhase(party, new Date("2027-03-05T16:00:00Z"))).toBe("today");
    expect(dayPhase(party, new Date("2027-03-06T11:00:00Z"))).toBe("now");
    expect(dayPhase(party, new Date("2027-03-06T14:00:00Z"))).toBe("after");
  });

  it("is happening all through an all-day event, and over at its midnight", () => {
    const beach = { startsAt: new Date("2027-04-09T16:00:00Z"), endsAt: null, allDay: true, timeZone: "Asia/Singapore" };
    expect(dayPhase(beach, new Date("2027-04-09T16:00:00Z"))).toBe("now");
    expect(dayPhase(beach, new Date("2027-04-10T16:00:00Z"))).toBe("after");
  });
});

describe("happeningUntil", () => {
  it("takes an event with no end to last its day out", () => {
    expect(happeningUntil({ ...party, endsAt: null })).toEqual(new Date("2027-03-06T17:00:00Z"));
    // From noon in Singapore, until its midnight.
    expect(happeningUntil({ ...party, startsAt: new Date("2027-03-06T04:00:00Z"), endsAt: null })).toEqual(new Date("2027-03-06T16:00:00Z"));
  });

  it("takes a late one with no end to go on past midnight", () => {
    // 23:00 in Singapore, until 05:00.
    expect(happeningUntil({ ...party, startsAt: new Date("2027-03-06T15:00:00Z"), endsAt: null })).toEqual(new Date("2027-03-06T21:00:00Z"));
  });
});
