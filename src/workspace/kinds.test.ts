import { describe, expect, it } from "vitest";
import { asksDietary, KINDS, kindChanges, kindOf, type KindSettings } from "./kinds";

// What a new event is made with, on a site that sends email (events/editor-actions.ts).
const NEW: KindSettings = { inviteOnly: false, capacity: null, plusOnesAllowed: 1, requirePlusOneNames: false, approvalRequired: false, emailField: "optional" };

describe("the kinds of event", () => {
  it("are set as the spec's table has them", () => {
    expect(kindChanges("party", true)).toEqual(NEW);
    expect(kindChanges("dinner", true)).toEqual({ inviteOnly: false, capacity: 12, plusOnesAllowed: 1, requirePlusOneNames: true, approvalRequired: true, emailField: "required" });
    expect(kindChanges("celebration", true)).toEqual({ inviteOnly: true, capacity: null, plusOnesAllowed: 1, requirePlusOneNames: true, approvalRequired: false, emailField: "optional" });
  });

  it("are known from the settings: a new event is an open party, and one changed by hand is none", () => {
    expect(kindOf(NEW, true)).toBe("party");
    expect(kindOf({ ...NEW, plusOnesAllowed: 3 }, true)).toBeNull();
    for (const kind of KINDS) expect(kindOf({ ...NEW, ...kindChanges(kind, true) }, true)).toBe(kind);
  });

  it("leave email alone on a site without it", () => {
    expect(kindChanges("dinner", false)).not.toHaveProperty("emailField");
    expect(kindOf({ ...NEW, emailField: "none" }, false)).toBe("party");
    expect(kindOf({ ...NEW, emailField: "none" }, true)).toBeNull();
  });

  it("ask about food for a dinner that asks nothing yet, and never otherwise", () => {
    expect(asksDietary("dinner", 0)).toBe(true);
    expect(asksDietary("dinner", 1)).toBe(false);
    expect(asksDietary("party", 0)).toBe(false);
  });
});
