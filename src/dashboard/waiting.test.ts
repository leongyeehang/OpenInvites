import { describe, expect, it } from "vitest";
import { NO_RSVPS } from "@/rsvps/counts";
import type { ShelfEvent } from "./shelves";
import { waitingOn, type WaitingFacts } from "./waiting";

const now = new Date("2026-11-06T00:00:00Z");
const ALL: WaitingFacts = { failedMail: 1, photos: 2, untold: 3, unanswered: 4 };

const event = (id: string, day: string | null, fields: Partial<ShelfEvent> = {}, pending = 5) =>
  ({
    id,
    state: "published",
    startsAt: day ? new Date(`${day}T11:00:00Z`) : null,
    endsAt: null,
    allDay: false,
    timeZone: "Asia/Singapore",
    ...fields,
    counts: { ...NO_RSVPS, pending },
  }) as ShelfEvent;

const read = (events: ShelfEvent[], facts: Record<string, WaitingFacts>) =>
  waitingOn(events, new Map(Object.entries(facts)), now).map(({ event: { id }, items }) => [id, ...items.map(({ kind, count }) => `${kind} ${count}`)]);

describe("waitingOn", () => {
  it("lists what an event that is near waits for, the lost email first", () => {
    expect(read([event("near", "2026-11-12")], { near: ALL })).toEqual([["near", "failedMail 1", "toApprove 5", "photos 2", "untold 3", "unanswered 4"]]);
  });

  it("leaves people time to reply until two weeks before", () => {
    expect(read([event("far", "2026-12-24", {}, 0)], { far: { unanswered: 4 } })).toEqual([]);
    expect(read([event("undated", null, {}, 0)], { undated: { unanswered: 4 } })).toEqual([]);
    expect(read([event("near", "2026-11-19", {}, 0)], { near: { unanswered: 4 } })).toEqual([["near", "unanswered 4"]]);
  });

  it("asks nothing about who is coming to an event over or cancelled, only of its mail and its album", () => {
    const events = [event("over", "2026-10-01"), event("cancelled", "2026-11-12", { state: "cancelled" })];
    expect(read(events, { over: ALL, cancelled: ALL })).toEqual([
      ["cancelled", "failedMail 1", "photos 2"],
      ["over", "failedMail 1", "photos 2"],
    ]);
  });

  it("leaves out a draft and an event nothing waits on, and puts the soonest first", () => {
    const events = [event("later", "2026-12-01"), event("draft", "2026-11-10", { state: "draft" }), event("quiet", "2026-11-08", {}, 0), event("soon", "2026-11-09")];
    expect(read(events, { draft: ALL }).map(([id]) => id)).toEqual(["soon", "later"]);
  });
});
