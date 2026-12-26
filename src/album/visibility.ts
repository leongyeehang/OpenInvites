import type { AlbumViewer } from "./album";

// Who sees an event's album, as the host chooses (M6 spec, "The album: who sees it, and approval"):
// every guest who may add to it, which is today's rule and the default; only the guests who are
// Going; or nobody but the hosts. The database enum is built from this list.
export const ALBUM_VISIBILITIES = ["replied", "going", "hosts"] as const;

export type AlbumVisibility = (typeof ALBUM_VISIBILITIES)[number];

// A photo waits for a host while the host approves photos before they show; every other is
// approved. A video (M7 ticket 05) is processing from its upload until ffmpeg is done with it, and
// failed when ffmpeg could not read it or it was over the length cap; a failed item counts for
// nothing. The database enum is built from this list too.
export const PHOTO_STATUSES = ["pending", "approved", "processing", "failed"] as const;

export type PhotoStatus = (typeof PHOTO_STATUSES)[number];

// What the album shows this viewer: every photo it may see, only the photos they added themselves
// (a guest who may add but not see), or how many there are and nothing more.
export type AlbumView = "open" | "own" | "locked";

// The hosts see every album. A guest whose reply the host has not approved, or someone who has
// not replied, sees none. Otherwise the host's choice: under `going` a guest whose status is Going
// sees the album, and a waitlisted reply is not Going, as the headcount counts it; under `hosts`
// no guest does. A guest who may add but not see sees their own photos.
export function albumView(event: { albumVisibility: AlbumVisibility }, viewer: AlbumViewer): AlbumView {
  if (viewer.kind === "host") return "open";
  if (viewer.kind === "visitor" || viewer.approval !== "approved") return "locked";
  if (event.albumVisibility === "replied") return "open";
  if (event.albumVisibility === "going") return viewer.status === "going" ? "open" : "own";
  return "own";
}

// Which photos are listed for a viewer the album is not locked to: every one for a host, pending
// or not; for a guest who sees the album, the approved ones and their own, which they see waiting;
// for a guest shown only their own, those alone.
export type PhotoScope = "all" | { approved: true; own: string } | { own: string };

export function photoScope(view: Exclude<AlbumView, "locked">, viewer: Exclude<AlbumViewer, { kind: "visitor" }>): PhotoScope {
  if (viewer.kind === "host") return "all";
  return view === "open" ? { approved: true, own: viewer.rsvpId } : { own: viewer.rsvpId };
}

// Whether one item is within it, as listing them decides it (repository.ts, inScope), for a file
// asked for by its address (serve.ts).
export function inPhotoScope(scope: PhotoScope, item: { status: PhotoStatus; rsvpId: string | null }): boolean {
  if (scope === "all") return true;
  return ("approved" in scope && item.status === "approved") || item.rsvpId === scope.own;
}

// The status a new photo is added with: pending, from a guest, while the host approves photos; a
// host's own photos are approved at once, as are everyone's while approval is off.
export function photoStatusFor(event: { albumApprovalRequired: boolean }, viewer: AlbumViewer): PhotoStatus {
  return photoStatusForOwner(event, viewer.kind === "guest" ? "guest" : "host");
}

// The same, from who owns the item, for a video finished by the queue (M7 ticket 06), where the
// owner is a column, not a viewer.
export function photoStatusForOwner(event: { albumApprovalRequired: boolean }, owner: "host" | "guest"): PhotoStatus {
  return event.albumApprovalRequired && owner === "guest" ? "pending" : "approved";
}
