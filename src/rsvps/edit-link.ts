import { baseUrl } from "@/instance/env";
import { inviteUrl } from "@/invites/invite";
import type { HeldBy } from "./repository";

// The link that opens a guest's reply from anywhere, shown to them once they reply and at the foot
// of the email that confirms it. A device holds a reply by its edit token, or through the invite it
// is tied to, or both (repository.ts, MyRsvp), so one of the two links is always there; the invite
// link is the edit link of a reply tied to one (spec, "Personal invite links").
export function editLinkOf(held: HeldBy): string {
  return held.inviteToken !== null ? inviteUrl(held.inviteToken) : `${baseUrl()}/r/${held.token}`;
}
