import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { event, photo } from "@/db/schema";
import { featureOn, siteFeatures } from "@/features";
import { gateFor } from "@/invites/gate";
import { albumState } from "./album";
import { MOTION_FILE, motionKey, PHOTO_FILES, photoFileNamed, photoKey } from "./files";
import { VIDEO_FILES, videoFileNamed, videoKey } from "./video";
import { viewerOf } from "./viewer";
import { albumView, inPhotoScope, photoScope } from "./visibility";

// An album item's file, as the uploads route is asked for it (ADR-0009): served to whoever the album
// shows the item to, and to nobody else, so an address passed on, or kept from before a reply was
// removed or an album closed, opens nothing.

// What a file name under an item's id is, and where it is kept: a photo's file, a live photo's
// motion (M8 ticket 08), or a video's; neither clip as sent is among them, and neither is ever
// served.
function fileNamed(id: string, file: string): { key: string; type: string } | undefined {
  const name = photoFileNamed(file);
  if (name) return { key: photoKey(id, name), type: PHOTO_FILES[name].type };
  if (file === MOTION_FILE.file) return { key: motionKey(id), type: MOTION_FILE.type };
  const video = videoFileNamed(file);
  return video && { key: videoKey(id, video), type: VIDEO_FILES[video].type };
}

export async function albumFile(id: string, file: string): Promise<{ key: string; type: string } | undefined> {
  const named = fileNamed(id, file);
  return named && (await mayOpen(id)) ? named : undefined;
}

// The page's own rules, asked of one item (themes/sections/album-section.tsx). A host opens their
// event's items even while the album is switched off or the event is cancelled, as they can still
// download them (archive.ts).
async function mayOpen(id: string): Promise<boolean> {
  const [found] = await getDb()
    .select({
      item: { status: photo.status, rsvpId: photo.rsvpId },
      event: { id: event.id, state: event.state, startsAt: event.startsAt, inviteOnly: event.inviteOnly, albumEnabled: event.albumEnabled, albumVisibility: event.albumVisibility },
    })
    .from(photo)
    .innerJoin(event, eq(event.id, photo.eventId))
    .where(eq(photo.id, id));
  if (!found) return false;
  const gate = await gateFor(found.event);
  if (gate.isHost) return true;
  if (gate.page !== "invitation" || albumState(found.event, new Date(), featureOn(await siteFeatures(), "album")) !== "open") return false;
  const viewer = viewerOf(gate.mine);
  const view = albumView(found.event, viewer);
  return view !== "locked" && viewer.kind === "guest" && inPhotoScope(photoScope(view, viewer), found.item);
}
