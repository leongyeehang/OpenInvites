import { describe, expect, it } from "vitest";
import { translatorFor } from "@/locale/messages";
import { planChangeMail, planChangeValues } from "./plan-change-mail";
import { plansAfter } from "./told-plan";

const now = new Date("2027-03-01T08:00:00Z");
const party = { title: "Ada’s birthday", state: "published" as const, startsAt: new Date("2027-03-06T11:00:00Z"), endsAt: null, allDay: false, timeZone: "Asia/Singapore", location: "Ah Ma’s house" };

async function told(change: Partial<typeof party>, locale: "en" | "zh-Hans" | "zh-Hant" = "en") {
  const after = { ...party, ...change };
  return planChangeMail(planChangeValues(after, plansAfter(null, party, after, now)![0], locale, "https://x.example/e/abc")!, await translatorFor(locale));
}

describe("planChangeMail", () => {
  it("gives a new time beside the old one, and the place as it was", async () => {
    const { subject, body } = await told({ startsAt: new Date("2027-03-07T11:00:00Z") });
    expect(subject).toBe("New time: Ada’s birthday");
    expect(body).toMatch(/New time: .*7.*\nBefore: .*6.*\n\nWhere, as before: Ah Ma’s house\n\n/);
  });

  it("gives a new place beside the old one, and the time as it was", async () => {
    const { subject, body } = await told({ location: "The park" });
    expect(subject).toBe("New place: Ada’s birthday");
    expect(body).toMatch(/When, as before: .*\n\nNew place: The park\nBefore: Ah Ma’s house\n\n/);
  });

  it.each(["en", "zh-Hans", "zh-Hant"] as const)("reads whole in %s when both change and the place is taken off", async (locale) => {
    const { body } = await told({ startsAt: new Date("2027-03-07T11:00:00Z"), location: "" }, locale);
    expect(body).not.toMatch(/[{}]|\n\n\n/);
    expect(body).toContain("Ah Ma’s house");
  });
});
