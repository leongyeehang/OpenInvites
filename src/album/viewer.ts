import { getSession } from "@/auth/session";
import { findHostEvent } from "@/events/repository";
import { findRsvpOnThisDevice } from "@/rsvps/guest";
import type { MyRsvp } from "@/rsvps/repository";
import type { AlbumViewer } from "./album";

// Who is in front of an event's album, as the page and its actions decide it: a host of the event
// first, then the guest whose RSVP is on this device, with the host's word on it, what it says and
// its name. Both lookups are cached per request, so the page asking again costs nothing.
export async function albumViewer(eventId: string): Promise<AlbumViewer> {
  const session = await getSession();
  if (session && (await findHostEvent(session.user.id, eventId))) return { kind: "host", hostId: session.user.id };
  return viewerOf(await findRsvpOnThisDevice(eventId));
}

// Someone who does not host the event, by the RSVP on their device.
export function viewerOf(mine: MyRsvp | undefined): Exclude<AlbumViewer, { kind: "host" }> {
  return mine ? { kind: "guest", rsvpId: mine.rsvp.id, approval: mine.rsvp.approval, status: mine.rsvp.status, name: mine.rsvp.name } : { kind: "visitor" };
}
