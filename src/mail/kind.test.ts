import { describe, expect, it } from "vitest";
import { MAIL_KINDS, MOOT_ONCE_CANCELLED, MOOT_ONCE_MOVED } from "./kind";

describe("mail that no longer holds", () => {
  it("is all but the cancellation itself and the hosts' own words once an event is called off", () => {
    expect(MAIL_KINDS.filter((kind) => !MOOT_ONCE_CANCELLED.includes(kind))).toEqual(["announcement", "cancellation"]);
  });

  it("is never the confirmation when an event moves, as it carries the guest's edit link", () => {
    expect(MOOT_ONCE_MOVED).toEqual(["reminder", "planChange"]);
  });
});
