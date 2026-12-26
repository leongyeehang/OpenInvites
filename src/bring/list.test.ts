import { describe, expect, it } from "vitest";
import { BRING_LIMITS, bringListText, brings, matchThings, parseBringList } from "./list";

const things = (text: string) => {
  const parsed = parseBringList(text);
  return parsed.ok ? parsed.things.map(({ name, wanted }) => `${wanted} ${name}`) : parsed.error;
};

describe("parseBringList", () => {
  it("reads a thing a line, and how many of it after an x", () => {
    expect(things("Salad\n  Drinks  x 3 \r\n\nIce ×2\nChairs *12")).toEqual(["1 Salad", "3 Drinks", "2 Ice", "12 Chairs"]);
  });

  it("leaves an x that is part of a name alone", () => {
    expect(things("Pyrex\nPyrex2\n7x7 cake tin\nBox x")).toEqual(["1 Pyrex", "1 Pyrex2", "1 7x7 cake tin", "1 Box x"]);
  });

  it("asks once for a thing written twice", () => {
    expect(things("Drinks\ndrinks x 2")).toEqual(["3 Drinks"]);
  });

  it("refuses what is too long, too many, or no number of things", () => {
    expect(things("a".repeat(BRING_LIMITS.name + 1))).toBe("bringTooLong");
    expect(things("Drinks x 0")).toBe("bringWanted");
    expect(things("Drinks x 100")).toBe("bringWanted");
    expect(things(Array.from({ length: BRING_LIMITS.things + 1 }, (_, n) => `Thing ${n}`).join("\n"))).toBe("bringTooMany");
    expect(things("")).toEqual([]);
  });

  it("reads back what it writes", () => {
    const list = [{ name: "Salad", wanted: 1 }, { name: "Drinks", wanted: 3 }];
    expect(parseBringList(bringListText(list))).toEqual({ ok: true, things: list });
  });
});

describe("matchThings", () => {
  const stored = [
    { id: "s", name: "Salad", removed: false },
    { id: "d", name: "Drinks", removed: false },
    { id: "i", name: "Ice", removed: true },
  ];
  const match = (...names: string[]) => matchThings(stored, names.map((name) => ({ name, wanted: 1 })));

  it("knows a thing by its name, wherever it is moved and however it is cased", () => {
    expect(match("drinks", "Salad")).toEqual(["d", "s"]);
  });

  it("takes a line changed in place as the thing renamed, and one more or one fewer as a new list", () => {
    expect(match("Salad", "Soft drinks")).toEqual(["s", "d"]);
    expect(match("Salad", "Drinks", "Cake")).toEqual(["s", "d", undefined]);
    expect(match("Cake")).toEqual([undefined]);
  });

  it("brings back a thing taken off before", () => {
    expect(match("Salad", "Drinks", "Ice")).toEqual(["s", "d", "i"]);
  });
});

describe("brings", () => {
  it("is for a guest who is coming or may be, once let in", () => {
    expect(brings({ status: "going", approval: "approved" })).toBe(true);
    expect(brings({ status: "maybe", approval: "approved" })).toBe(true);
    for (const reply of [{ status: "cant", approval: "approved" }, { status: "waitlisted", approval: "approved" }, { status: "going", approval: "pending" }, { status: "going", approval: "declined" }]) expect(brings(reply)).toBe(false);
  });
});
