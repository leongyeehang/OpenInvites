import { describe, expect, it } from "vitest";
import { waitingFor } from "../dashboard/waiting";
import type { Question } from "../questions/question";
import { answerSummaries, isOver, overviewPanels } from "./overview";

const NOW = new Date("2027-03-01T00:00:00Z");
const at = (iso: string) => new Date(iso);

describe("overviewPanels", () => {
  const before = { over: false, replies: 3, waiting: 1, album: true, answers: 1 };

  it("puts who is coming first, then what waits, before the event", () => {
    expect(overviewPanels(before)).toEqual(["headcount", "waiting", "latest", "plan", "answers"]);
    expect(overviewPanels({ ...before, waiting: 0, answers: 0 })).toEqual(["headcount", "latest", "plan"]);
  });

  it("is one panel in place of two while nobody has replied", () => {
    expect(overviewPanels({ ...before, replies: 0, answers: 0 })).toEqual(["empty", "waiting", "plan"]);
  });

  it("puts what is left of the event first once it is over", () => {
    expect(overviewPanels({ ...before, over: true })).toEqual(["album", "headcount", "keep", "waiting", "latest", "plan", "answers"]);
    expect(overviewPanels({ over: true, replies: 0, waiting: 0, album: false, answers: 0 })).toEqual(["headcount", "keep", "plan"]);
  });
});

describe("isOver", () => {
  const event = { startsAt: at("2027-02-28T10:00:00Z"), endsAt: at("2027-02-28T12:00:00Z"), allDay: false, timeZone: "UTC" };
  it("is once the event has ended, and never without a date", () => {
    expect(isOver(event, NOW)).toBe(true);
    expect(isOver({ ...event, endsAt: at("2027-03-01T01:00:00Z") }, NOW)).toBe(false);
    expect(isOver({ ...event, startsAt: null, endsAt: null }, NOW)).toBe(false);
  });
});

describe("what waits on one event", () => {
  const event = { state: "published" as const, startsAt: at("2027-06-01T10:00:00Z"), counts: { pending: 2 } };
  it("counts who has not replied however far off it is, on its own Overview alone", () => {
    expect(waitingFor(event, { unanswered: 4 }, { over: false, now: NOW, anyDay: true })).toEqual([
      { kind: "toApprove", count: 2 },
      { kind: "unanswered", count: 4 },
    ]);
    expect(waitingFor(event, { unanswered: 4 }, { over: false, now: NOW })).toEqual([{ kind: "toApprove", count: 2 }]);
  });
  it("asks nothing about who is coming once it is over or cancelled", () => {
    expect(waitingFor(event, { unanswered: 4, failedMail: 1 }, { over: true, now: NOW, anyDay: true })).toEqual([{ kind: "failedMail", count: 1 }]);
    expect(waitingFor({ ...event, state: "cancelled" }, { unanswered: 4 }, { over: false, now: NOW, anyDay: true })).toEqual([]);
  });
});

describe("answerSummaries", () => {
  const question = (id: string, type: Question["type"], options: string[] = []): Question => ({ id, type, prompt: `${id}?`, options, required: false });
  const given = (questionId: string, ...values: string[]) => ({ questionId, prompt: "", values });
  const coming = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase() }));

  it("counts choices, several choices and yes or no, those nobody gave included", () => {
    const answers = { a: [given("food", "Fish"), given("games", "Tag", "Darts"), given("kids", "yes")], b: [given("food", "Fish"), given("games", "Tag")], gone: [given("food", "Beef")] };
    expect(answerSummaries([question("food", "choice", ["Beef", "Fish"]), question("games", "multiple", ["Tag", "Darts"]), question("kids", "yesNo")], answers, coming)).toEqual([
      { id: "food", prompt: "food?", answered: 2, kind: "counted", yesNo: false, options: [{ option: "Beef", count: 0 }, { option: "Fish", count: 2 }] },
      { id: "games", prompt: "games?", answered: 2, kind: "counted", yesNo: false, options: [{ option: "Tag", count: 2 }, { option: "Darts", count: 1 }] },
      { id: "kids", prompt: "kids?", answered: 1, kind: "counted", yesNo: true, options: [{ option: "yes", count: 1 }, { option: "no", count: 0 }] },
    ]);
  });

  it("keeps the latest three written answers and says how many there are", () => {
    const answers = Object.fromEntries(coming.map(({ id }) => [id, [given("song", `song ${id}`)]]));
    const [song] = answerSummaries([question("song", "text")], answers, coming);
    expect(song).toMatchObject({ answered: 4, kind: "written", latest: [{ guestId: "a", name: "A", text: "song a" }, { text: "song b" }, { text: "song c" }] });
  });

  it("leaves out a question nobody coming answered, and still counts an option taken away since", () => {
    expect(answerSummaries([question("song", "text")], {}, coming)).toEqual([]);
    const [food] = answerSummaries([question("food", "choice", ["Fish"])], { a: [given("food", "Beef")] }, coming);
    expect(food).toMatchObject({ options: [{ option: "Fish", count: 0 }, { option: "Beef", count: 1 }] });
  });
});
