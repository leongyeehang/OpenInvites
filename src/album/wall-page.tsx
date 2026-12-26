import type { Event } from "@/events/repository";
import { eventUrl } from "@/events/slug";
import { featureOn, siteFeatures } from "@/features";
import { ClientMessages } from "@/locale/client-messages";
import { qrSvg } from "@/sharing/qr";
import { albumSwitchedOn } from "./album";
import { albumOrderFor } from "./details";
import { photoUrl } from "./files";
import { listPhotos } from "./repository";
import { Wall } from "./wall";

// Whether the event has a wall: while it has an album.
export async function hasWall(event: Event): Promise<boolean> {
  return albumSwitchedOn(event, featureOn(await siteFeatures(), "album"));
}

// The wall's photos: those everyone who sees the album sees, so never one that waits for approval,
// though its host is signed in. Nobody's name is on it, as an album vote may be keeping them back
// (voting/voting.ts).
export async function WallPage({ event }: { event: Event }) {
  const listed = await listPhotos(event.id, "all", albumOrderFor(event));
  const photos = listed.filter(({ kind, status }) => kind === "photo" && status === "approved").map(({ id, caption }) => ({ id, large: photoUrl(id, "large"), caption }));
  return (
    <ClientMessages namespaces={["Wall"]}>
      <Wall eventId={event.id} title={event.title} photos={photos} qr={qrSvg(eventUrl(event))} />
    </ClientMessages>
  );
}
