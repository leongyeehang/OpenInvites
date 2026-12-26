import type { EventSettings } from "../events/form";
import type { GuestListVisibility } from "../rsvps/visibility";

// What an event's settings mean, in words (event workspace spec, "Setting up and publishing" and
// "Settings"): the sentences under "What this means for guests", and the short answer each settings
// part shows while it is folded. Each is the name of a whole sentence or phrase in the message files
// ("Workspace.summary", "Workspace.answers") with what it counts, so that no language's words are put
// together from pieces.

export type SummaryFacts = Pick<
  EventSettings,
  | "inviteOnly"
  | "capacity"
  | "plusOnesAllowed"
  | "requirePlusOneNames"
  | "approvalRequired"
  | "emailField"
  | "phoneField"
  | "verifyEmail"
  | "remindersEnabled"
  | "followUpEnabled"
  | "notifyOnRsvp"
> & {
  guestListVisibility: GuestListVisibility;
  commentsEnabled: boolean;
  questions: number;
  bring: number;
  // What the site can do: send email, and hold albums.
  mail: boolean;
  album: boolean;
};

export const SUMMARY = [
  "onlyInvited",
  "anyone",
  "places",
  "alone",
  "plusOnes",
  "plusOnesNamed",
  "approval",
  "emailRequired",
  "emailOptional",
  "reminders",
  "noReminders",
  "listAlways",
  "listAfterReply",
  "listHidden",
] as const;

export const ANSWERS = [
  "anyone",
  "onlyInvited",
  "places",
  "noLimit",
  "plusOnes",
  "approval",
  "emailRequired",
  "emailOptional",
  "noEmail",
  "phone",
  "questions",
  "bring",
  "listAlways",
  "listAfterReply",
  "listHidden",
  "comments",
  "noComments",
  "reminders",
  "noReminders",
  "reachNobody",
  "noMail",
  "youAreTold",
] as const;

export type Phrase<Key extends string> = { key: Key; count?: number };

// Whether an email the site sends by itself can reach a guest at all: the site sends email, and
// guests are asked where to.
export function mailReachesGuests({ mail, emailField }: Pick<SummaryFacts, "mail" | "emailField">): boolean {
  return mail && emailField !== "none";
}

const LIST = { always: "listAlways", afterReply: "listAfterReply", hidden: "listHidden" } as const;

export function meansForGuests(facts: SummaryFacts): Phrase<(typeof SUMMARY)[number]>[] {
  const { inviteOnly, capacity, plusOnesAllowed, requirePlusOneNames, approvalRequired, emailField, remindersEnabled, guestListVisibility, mail } = facts;
  return [
    { key: inviteOnly ? "onlyInvited" : "anyone" },
    plusOnesAllowed === 0 ? { key: "alone" } : { key: requirePlusOneNames ? "plusOnesNamed" : "plusOnes", count: plusOnesAllowed },
    ...(approvalRequired ? [{ key: "approval" } as const] : []),
    ...(capacity === null ? [] : [{ key: "places", count: capacity } as const]),
    ...(emailField === "none" ? [] : [{ key: emailField === "required" ? "emailRequired" : "emailOptional" } as const]),
    ...(mail && remindersEnabled ? [{ key: mailReachesGuests(facts) ? "reminders" : "noReminders" } as const] : []),
    { key: LIST[guestListVisibility] },
  ];
}

export type AnsweredPart = "who" | "ask" | "see" | "emails";

export function partAnswer(part: AnsweredPart, facts: SummaryFacts): Phrase<(typeof ANSWERS)[number]>[] {
  switch (part) {
    case "who":
      return [
        { key: facts.inviteOnly ? "onlyInvited" : "anyone" },
        facts.capacity === null ? { key: "noLimit" } : { key: "places", count: facts.capacity },
        { key: "plusOnes", count: facts.plusOnesAllowed },
        ...(facts.approvalRequired ? [{ key: "approval" } as const] : []),
      ];
    case "ask":
      return [
        { key: facts.emailField === "required" ? "emailRequired" : facts.emailField === "optional" ? "emailOptional" : "noEmail" },
        ...(facts.phoneField === "none" ? [] : [{ key: "phone" } as const]),
        ...(facts.questions > 0 ? [{ key: "questions", count: facts.questions } as const] : []),
        ...(facts.bring > 0 ? [{ key: "bring", count: facts.bring } as const] : []),
      ];
    case "see":
      return [{ key: LIST[facts.guestListVisibility] }, { key: facts.commentsEnabled ? "comments" : "noComments" }];
    case "emails": {
      if (!facts.mail) return [{ key: "noMail" }];
      const toGuests = facts.remindersEnabled || (facts.album && facts.followUpEnabled);
      return [
        { key: toGuests && !mailReachesGuests(facts) ? "reachNobody" : facts.remindersEnabled ? "reminders" : "noReminders" },
        ...(facts.notifyOnRsvp ? [{ key: "youAreTold" } as const] : []),
      ];
    }
  }
}
