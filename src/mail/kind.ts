// What an email to a guest is, kept with it in the outbox: mail can wait there most of a day for a
// mail server that is down, and longer once it has failed, and by then some of it is no longer true.
export const MAIL_KINDS = ["announcement", "approval", "cancellation", "confirmation", "dateSet", "followUp", "invitation", "planChange", "promotion", "reminder"] as const;

export type MailKind = (typeof MAIL_KINDS)[number];

// Once the event is called off, only the word that it is, and what the hosts wrote themselves.
export const MOOT_ONCE_CANCELLED: readonly MailKind[] = MAIL_KINDS.filter((kind) => kind !== "cancellation" && kind !== "announcement");

// Once the event has moved, what was sent for the sake of a time and a place that are no longer it.
// The guests who knew them are told of the new ones when a host says so (events/tell-guests.ts).
export const MOOT_ONCE_MOVED: readonly MailKind[] = ["reminder", "planChange"];
