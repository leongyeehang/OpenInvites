import { describe, expect, it } from "vitest";
import { translatorFor } from "@/locale/messages";
import { confirmationMail, confirmsReply } from "./confirmation";

const party = { title: "Ada’s birthday", startsAt: new Date("2027-03-06T11:00:00Z"), endsAt: null, allDay: false, timeZone: "Asia/Singapore", location: "Ah Ma’s house" };
const reply = { name: "Mei", status: "going" as const, approval: "approved" as const, plusOnes: 1, locale: "en" as const };

describe("confirmsReply", () => {
  const going = { status: "going" as const, email: "mei@example.com" };
  const before = (email: string | null, approval: "approved" | "declined" = "approved", status: "going" | "cant" = "going") => ({ email, approval, status });

  it("confirms a new reply with an email, and one that adds or changes it", () => {
    expect(confirmsReply(going, undefined)).toBe(true);
    expect(confirmsReply(going, before(null))).toBe(true);
    expect(confirmsReply(going, before("old@example.com"))).toBe(true);
  });

  it("confirms one who could not come and now can, whose address has had no email", () => {
    expect(confirmsReply(going, before("mei@example.com", "approved", "cant"))).toBe(true);
    expect(confirmsReply({ ...going, status: "cant" }, before("mei@example.com", "approved", "cant"))).toBe(false);
  });

  it("does not confirm the same address again, a reply with none, one that can’t come, or one declined", () => {
    expect(confirmsReply(going, before("mei@example.com"))).toBe(false);
    expect(confirmsReply({ status: "going", email: null }, undefined)).toBe(false);
    expect(confirmsReply({ ...going, status: "cant" }, undefined)).toBe(false);
    expect(confirmsReply(going, before(null, "declined"))).toBe(false);
  });
});

describe("confirmationMail", () => {
  it("says what the guest said, when and where, and gives their own link", async () => {
    const { subject, body } = confirmationMail(party, reply, "https://x.example/r/token", await translatorFor("en"));
    expect(subject).toBe("You’re going: Ada’s birthday");
    expect(body).toContain("You’re going to Ada’s birthday. That’s you and 1 plus-one.\n\nWhen: ");
    expect(body).toContain("\nWhere: Ah Ma’s house\n\n");
    expect(body.endsWith("\nhttps://x.example/r/token")).toBe(true);
  });

  it("says a reply waits for approval, or that its guest is on the waitlist, not that they are going", async () => {
    const t = await translatorFor("en");
    expect(confirmationMail(party, { ...reply, approval: "pending" }, "u", t).body).toContain("is waiting for the host’s approval");
    expect(confirmationMail(party, { ...reply, status: "waitlisted" }, "u", t).body).toContain("You’re on the waitlist for Ada’s birthday");
  });

  it.each(["en", "zh-Hans", "zh-Hant"] as const)("reads whole in %s with no date and no place yet", async (locale) => {
    const { body } = confirmationMail({ ...party, startsAt: null as never, location: "" }, { ...reply, plusOnes: 0, locale }, "https://x.example/r/token", await translatorFor(locale));
    expect(body).not.toMatch(/[{}]|\n\n\n|null/);
  });
});
