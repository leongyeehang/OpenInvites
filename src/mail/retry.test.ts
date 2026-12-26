import { describe, expect, it } from "vitest";
import { nextAttempt } from "./retry";

const now = new Date("2027-03-06T10:00:00Z");
const minutesLater = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

describe("nextAttempt", () => {
  it("tries a failed message again after 1, 5, 15 and 60 minutes, then 4 and 12 hours", () => {
    expect(nextAttempt(1, now)).toEqual(minutesLater(1));
    expect(nextAttempt(2, now)).toEqual(minutesLater(5));
    expect(nextAttempt(3, now)).toEqual(minutesLater(15));
    expect(nextAttempt(4, now)).toEqual(minutesLater(60));
    expect(nextAttempt(5, now)).toEqual(minutesLater(4 * 60));
    expect(nextAttempt(6, now)).toEqual(minutesLater(12 * 60));
  });

  it("gives up after the seventh failure", () => {
    expect(nextAttempt(7, now)).toBeNull();
  });
});
