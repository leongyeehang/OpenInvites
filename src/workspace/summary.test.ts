import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import zhHans from "../../messages/zh-Hans.json";
import zhHant from "../../messages/zh-Hant.json";
import { ANSWERS, meansForGuests, partAnswer, SUMMARY, type SummaryFacts } from "./summary";

const PARTY: SummaryFacts = {
  inviteOnly: false,
  capacity: null,
  plusOnesAllowed: 1,
  requirePlusOneNames: false,
  approvalRequired: false,
  emailField: "optional",
  phoneField: "none",
  verifyEmail: false,
  remindersEnabled: true,
  followUpEnabled: true,
  notifyOnRsvp: false,
  guestListVisibility: "afterReply",
  commentsEnabled: true,
  questions: 0,
  bring: 0,
  mail: true,
  album: true,
};
const keys = (phrases: { key: string }[]) => phrases.map(({ key }) => key);

describe("meansForGuests", () => {
  it("says what an open party is", () => {
    expect(meansForGuests(PARTY)).toEqual([{ key: "anyone" }, { key: "plusOnes", count: 1 }, { key: "emailOptional" }, { key: "reminders" }, { key: "listAfterReply" }]);
  });

  it("says what a dinner for invited people is", () => {
    const dinner = { ...PARTY, inviteOnly: true, capacity: 12, requirePlusOneNames: true, approvalRequired: true, emailField: "required" as const, guestListVisibility: "hidden" as const };
    expect(meansForGuests(dinner)).toEqual([
      { key: "onlyInvited" },
      { key: "plusOnesNamed", count: 1 },
      { key: "approval" },
      { key: "places", count: 12 },
      { key: "emailRequired" },
      { key: "reminders" },
      { key: "listHidden" },
    ]);
  });

  it("promises no reminder that would reach nobody", () => {
    expect(keys(meansForGuests({ ...PARTY, emailField: "none" }))).toContain("noReminders");
    expect(keys(meansForGuests({ ...PARTY, mail: false }))).not.toContain("reminders");
    expect(keys(meansForGuests({ ...PARTY, remindersEnabled: false }))).not.toContain("reminders");
  });
});

describe("partAnswer", () => {
  it("is each part in a line", () => {
    expect(partAnswer("who", { ...PARTY, capacity: 40, approvalRequired: true })).toEqual([{ key: "anyone" }, { key: "places", count: 40 }, { key: "plusOnes", count: 1 }, { key: "approval" }]);
    expect(partAnswer("ask", { ...PARTY, phoneField: "optional", questions: 2, bring: 3 })).toEqual([{ key: "emailOptional" }, { key: "phone" }, { key: "questions", count: 2 }, { key: "bring", count: 3 }]);
    expect(keys(partAnswer("see", { ...PARTY, commentsEnabled: false }))).toEqual(["listAfterReply", "noComments"]);
    expect(keys(partAnswer("emails", { ...PARTY, notifyOnRsvp: true }))).toEqual(["reminders", "youAreTold"]);
  });

  it("says when guests' emails reach nobody, and when the site sends none", () => {
    expect(keys(partAnswer("emails", { ...PARTY, emailField: "none" }))).toEqual(["reachNobody"]);
    expect(keys(partAnswer("emails", { ...PARTY, remindersEnabled: false, emailField: "none", album: false }))).toEqual(["noReminders"]);
    expect(keys(partAnswer("emails", { ...PARTY, mail: false }))).toEqual(["noMail"]);
  });
});

it.each([
  ["en", en],
  ["zh-Hans", zhHans],
  ["zh-Hant", zhHant],
])("has every sentence and answer in %s", (_, messages) => {
  const { summary, answers } = messages.Workspace;
  expect(Object.keys(summary).sort()).toEqual([...SUMMARY].sort());
  expect(Object.keys(answers).sort()).toEqual([...ANSWERS].sort());
});
