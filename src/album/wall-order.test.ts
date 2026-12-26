import { describe, expect, it } from "vitest";
import { nextOnWall } from "./wall-order";

describe("nextOnWall", () => {
  it("goes round the album in order once every photo has been on", () => {
    const seen = new Set(["a", "b", "c"]);
    expect(nextOnWall(["a", "b", "c"], seen, "a")).toBe("b");
    expect(nextOnWall(["a", "b", "c"], seen, "c")).toBe("a");
  });

  it("shows a photo just added next, the oldest of several first", () => {
    expect(nextOnWall(["a", "b", "new", "newer"], new Set(["a", "b"]), "a")).toBe("new");
  });

  it("starts again where the photo on now has been deleted, and has nothing for an empty album", () => {
    expect(nextOnWall(["a", "b"], new Set(["a", "b", "gone"]), "gone")).toBe("a");
    expect(nextOnWall([], new Set(["gone"]), "gone")).toBeUndefined();
  });
});
