import { describe, expect, it } from "vitest";
import { BACKGROUNDS } from "./backgrounds";
import { AA, contrast, hexToRgb, NON_TEXT, over, type Rgb, type Rgba } from "./legibility";
import { GALLERY_POSTERS } from "./posters";
import { SWATCHES } from "./swatches";
import { workspaceColours } from "./workspace";

// Every accent an event can lend its pages: each colour's and each gallery poster's own, the
// swatches, and what an upload may be sampled as, from white through a very bright yellow to black.
const ACCENTS = [
  ...new Set([
    ...BACKGROUNDS.map(({ accent }) => accent),
    ...GALLERY_POSTERS.map(({ accent }) => accent),
    ...SWATCHES.map(({ hex }) => hex),
    ...["#ffffff", "#000000", "#808080", "#ffff00", "#00ffff", "#ff00ff", "#00ff00", "#fff8e7", "#0a0a14"],
  ]),
];

const on = (colour: Rgb | Rgba, surface: Rgb): Rgb => (colour.length === 4 ? over(colour, surface) : colour);

// And the deepest point of each poster, which stands in for an accent too pale to be a button.
const DEEP = [...new Set([...BACKGROUNDS, ...GALLERY_POSTERS].map(({ darkest }) => darkest)), "#ffffff", "#000000", "#ffff00"];

describe("workspaceColours", () => {
  it.each(ACCENTS)("reads on every surface of an event's pages, from the accent %s", (accent) => {
    for (const deep of DEEP) reads(accent, deep);
  });

  function reads(accent: string, deep: string) {
    const colours = workspaceColours(accent, deep);
    for (const surface of [colours.ground, colours.panel, colours.inset]) {
      for (const name of ["ink", "muted", "faint", "accentInk", "danger", "attention"] as const) {
        expect(contrast(on(colours[name], surface), surface), name).toBeGreaterThanOrEqual(AA);
      }
      // A button is seen against what it sits on, and so is the ring round one with the focus.
      expect(contrast(colours.accent, surface), "accent").toBeGreaterThanOrEqual(NON_TEXT);
      expect(contrast(colours.ring, surface), "ring").toBeGreaterThanOrEqual(NON_TEXT);
    }
    expect(contrast(colours.onAccent, colours.accent), "onAccent").toBeGreaterThanOrEqual(AA);
  }

  it("keeps an accent that is already strong enough, and tints the ground with it", () => {
    const { accent, ground, panel } = workspaceColours("#3a1b5c", "#101b49");
    expect(accent).toEqual(hexToRgb("#3a1b5c"));
    expect(ground).not.toEqual(panel);
  });

  it("takes the poster's deepest colour where its accent is too pale to be seen on a panel", () => {
    const { accent, accentInk } = workspaceColours("#ffc36b", "#3c1c55");
    expect(accent).toEqual(hexToRgb("#3c1c55"));
    expect(accentInk).toEqual(accent);
  });
});
