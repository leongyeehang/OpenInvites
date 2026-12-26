import { describe, expect, it } from "vitest";
import { itemNames } from "./archive";

const by = (name: string, status: "approved" | "pending" = "approved") => ({ name, status });

describe("itemNames", () => {
  it("numbers the items in order and says who added each, in any script", () => {
    expect(itemNames([by("Mei Lin"), by("陈美玲")], "Waiting")).toEqual(["001 Mei Lin", "002 陈美玲"]);
  });

  it("writes no name a system would refuse, or that climbs out of the folder", () => {
    expect(itemNames([by("../../etc/passwd"), by('A/B: "C"?'), by(" ... "), by("x".repeat(80))], "Waiting")).toEqual(["001 etc passwd", "002 A B C", "003", `004 ${"x".repeat(60)}`]);
  });

  it("puts what waits for approval in a folder of its own, still numbered with the rest", () => {
    expect(itemNames([by("Ada"), by("Bea", "pending")], "Waiting for approval")).toEqual(["001 Ada", "Waiting for approval/002 Bea"]);
  });
});
