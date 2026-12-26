import type { EventSettings } from "../events/form";

// The three kinds of event a host picks from before publishing (event workspace spec, "Setting up
// and publishing"). A kind is only a quick way to set six settings: which one an event is comes from
// its settings each time and is stored nowhere, so changing a setting by hand simply makes it none.
export const KINDS = ["party", "dinner", "celebration"] as const;

export type Kind = (typeof KINDS)[number];

export type KindSettings = Pick<EventSettings, "inviteOnly" | "capacity" | "plusOnesAllowed" | "requirePlusOneNames" | "approvalRequired" | "emailField">;

const SETTINGS: Record<Kind, KindSettings> = {
  party: { inviteOnly: false, capacity: null, plusOnesAllowed: 1, requirePlusOneNames: false, approvalRequired: false, emailField: "optional" },
  dinner: { inviteOnly: false, capacity: 12, plusOnesAllowed: 1, requirePlusOneNames: true, approvalRequired: true, emailField: "required" },
  celebration: { inviteOnly: true, capacity: null, plusOnesAllowed: 1, requirePlusOneNames: true, approvalRequired: false, emailField: "optional" },
};

// What picking a kind changes. On a site without email, whether guests are asked for theirs is left
// as it is.
export function kindChanges(kind: Kind, mail: boolean): Partial<KindSettings> {
  const { emailField, ...rest } = SETTINGS[kind];
  return mail ? { ...rest, emailField } : rest;
}

// The kind an event is, as its settings stand, or none of the three.
export function kindOf(settings: KindSettings, mail: boolean): Kind | null {
  return KINDS.find((kind) => Object.entries(kindChanges(kind, mail)).every(([field, value]) => settings[field as keyof KindSettings] === value)) ?? null;
}

// Whether a kind asks its own question too: a dinner, of an event that asks none.
export function asksDietary(kind: Kind, questions: number): boolean {
  return kind === "dinner" && questions === 0;
}
