import { describe, expect, it } from "vitest";
import { feedName, feedStatus, readFeedName } from "./feed";

const RSVP = "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

describe("a feed's name", () => {
  it("is read back only by the site that made it, for the reply it was made for", () => {
    const name = feedName(RSVP, "secret");
    expect(readFeedName(name, "secret")).toBe(RSVP);
    expect(readFeedName(name, "another")).toBeUndefined();
    expect(readFeedName(name.replace("0199", "0198"), "secret")).toBeUndefined();
    for (const other of ["", RSVP, `${RSVP}.ics`, `${RSVP}..ics`, `${name}.ics`, name.slice(0, -4)]) expect(readFeedName(other, "secret"), other).toBeUndefined();
  });
});

describe("feedStatus", () => {
  const going = { status: "going", approval: "approved" };
  it("follows the guest's answer and the event", () => {
    expect(feedStatus({ state: "published" }, going)).toBe("CONFIRMED");
    expect(feedStatus({ state: "published" }, { ...going, status: "maybe" })).toBe("TENTATIVE");
    expect(feedStatus({ state: "published" }, { ...going, status: "waitlisted" })).toBe("TENTATIVE");
    expect(feedStatus({ state: "published" }, { ...going, approval: "pending" })).toBe("TENTATIVE");
    expect(feedStatus({ state: "cancelled" }, going)).toBe("CANCELLED");
    expect(feedStatus({ state: "published" }, { ...going, status: "cant" })).toBeUndefined();
    expect(feedStatus({ state: "published" }, { ...going, approval: "declined" })).toBeUndefined();
    expect(feedStatus({ state: "draft" }, going)).toBeUndefined();
  });
});
