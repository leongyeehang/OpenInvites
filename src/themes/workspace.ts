import { ATTENTION, contrast, css, DANGER, hexToRgb, least, onAccent, over, TONES, type Rgb, type Rgba } from "./legibility";

// The colours of an event's management pages (event workspace spec, "The look"): solid, near-white
// panels on a soft tint of the event's accent, with dark text always. Nothing here is seen through,
// so every pair is known outright. The accent is kept where it can be seen on a panel. One too pale for
// that gives way to the deepest colour of the poster, since a pale colour darkened only turns to mud,
// and either is moved towards the ink only as far as reading needs. The band across the top is the poster itself, and keeps the
// colours a site page is solved with (resolve.ts).
export type WorkspaceColours = {
  ground: Rgb;
  panel: Rgb;
  // Fields and small pieces that sit on a panel.
  inset: Rgb;
  line: Rgba;
  ink: Rgb;
  muted: Rgba;
  faint: Rgba;
  // The fill of the main button, and what is written on it.
  accent: Rgb;
  onAccent: Rgb;
  // The accent where it is set as text.
  accentInk: Rgb;
  ring: Rgb;
  danger: Rgb;
  attention: Rgb;
};

const PANEL: Rgb = [255, 255, 255];
// How much of the accent the ground and the insets take. Enough to belong to the poster, little
// enough that ink reads on them from a black accent.
const GROUND_TINT = 0.09;
const INSET_TINT = 0.045;
// A hair above WCAG's 4.5 and 3, as legibility.ts has it, for rounding to whole channels.
const TEXT = 4.6;
const SHAPE = 3.1;

const whole = (colour: Rgb): Rgb => colour.map(Math.round) as unknown as Rgb;

export function workspaceColours(accentHex: string, deepHex: string): WorkspaceColours {
  const ink = TONES.dark.text;
  const base = hexToRgb(accentHex);
  const tinted = (amount: number) => whole(over([...base, amount], PANEL));
  const [ground, inset] = [tinted(GROUND_TINT), tinted(INSET_TINT)];
  const surfaces = [ground, PANEL, inset];
  const towardsInk = (colour: Rgb, target: number) => {
    const at = (amount: number) => whole(over([...ink, amount], colour));
    return at(least(0, (amount) => surfaces.every((surface) => contrast(at(amount), surface) >= target)));
  };
  const faded = (from: number): Rgba => [...ink, least(from, (alpha) => surfaces.every((surface) => contrast(over([...ink, alpha], surface), surface) >= TEXT))];
  const seen = surfaces.every((surface) => contrast(base, surface) >= SHAPE);
  const strong = seen ? base : towardsInk(hexToRgb(deepHex), TEXT);
  const accent = towardsInk(strong, SHAPE);
  return {
    ground,
    panel: PANEL,
    inset,
    line: [...ink, 0.12],
    ink,
    muted: faded(TONES.dark.muted),
    faint: faded(TONES.dark.faint),
    accent,
    onAccent: onAccent(accent),
    accentInk: towardsInk(strong, TEXT),
    ring: accent,
    danger: towardsInk(DANGER, TEXT),
    attention: towardsInk(ATTENTION, TEXT),
  };
}

// The same colours under the names a site page's scope reads (globals.css, "Site pages"), so that
// every card, field, button and footer made for the glass is drawn solid here with no change of its
// own.
export function workspaceVariables({ accent, background }: { accent: string; background: { darkest: string } }): Record<string, string> {
  const colours = workspaceColours(accent, background.darkest);
  return {
    "--theme-accent": css(colours.accent),
    "--theme-on-accent": css(colours.onAccent),
    "--theme-accent-ink": css(colours.accentInk),
    "--theme-danger-ink": css(colours.danger),
    "--theme-attention-ink": css(colours.attention),
    "--theme-base": css(colours.ground),
    "--theme-text": css(colours.ink),
    "--theme-text-muted": css(colours.muted),
    "--theme-text-faint": css(colours.faint),
    "--theme-glass": css(colours.panel),
    "--theme-glass-strong": css(colours.inset),
    "--theme-glass-border": css(colours.line),
    "--theme-veil": "transparent",
    "--theme-focus-ring": css(colours.ring),
  };
}
