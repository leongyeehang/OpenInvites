import { describe, expect, it } from "vitest";
import { guestsToInviteAgain, likelyAgain, type PastGuest } from "./again";

const guest = (id: string, name: string, email: string | null = null, more: Partial<PastGuest> = {}): PastGuest => ({ id, name, email, phone: null, said: "going", stopped: false, ...more });

describe("guestsToInviteAgain", () => {
  it("leaves out whoever this event has already, by email or, without one, by name", () => {
    const past = [guest("1", "Mei Lin", "mei@example.com"), guest("2", "Dev Patel"), guest("3", "Mei Lin", "other@example.com"), guest("4", "Sam", "sam@example.com")];
    const here = [{ name: "Mei", email: "MEI@example.com" }, { name: " dev patel ", email: "dev@example.com" }];
    expect(guestsToInviteAgain(past, here).map(({ id }) => id)).toEqual(["3", "4"]);
  });

  it("offers someone who replied and was invited once", () => {
    expect(guestsToInviteAgain([guest("1", "Mei Lin", "mei@example.com"), guest("2", "Mei", "mei@example.com", { said: null })], []).map(({ id }) => id)).toEqual(["1"]);
  });

  it("keeps back the address of a guest who stopped email", () => {
    expect(guestsToInviteAgain([guest("1", "Mei Lin", "mei@example.com", { stopped: true })], [])[0]).toMatchObject({ name: "Mei Lin", email: null, stopped: true });
  });

  it("ticks those who came or meant to", () => {
    expect((["going", "maybe", "waitlisted", "cant", null] as const).map((said) => likelyAgain({ said }))).toEqual([true, true, true, false, false]);
  });
});
