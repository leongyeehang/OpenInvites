import { getTranslations } from "next-intl/server";
import { albumArchive } from "@/album/archive";
import { getSession } from "@/auth/session";
import { findHostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import { attachment } from "@/lib/attachment";

// Download the album (album/archive.ts), for the event's hosts alone, streamed as it is read from
// storage, so an album of any size needs no room of its own on the server.
export async function GET(_request: Request, context: RouteContext<"/api/events/[id]/album.zip">) {
  const [{ id }, session, t] = await Promise.all([context.params, getSession(), getTranslations("Events.album")]);
  const event = session && (await findHostEvent(session.user.id, id));
  if (!event || !can(event.role, "guests")) return new Response(null, { status: 404 });
  const archive = await albumArchive(event, t("waitingFolder"));
  if (!archive) return new Response(null, { status: 404 });
  return new Response(archive.body, {
    headers: { "Content-Type": "application/zip", "Content-Length": String(archive.size), "Content-Disposition": attachment(`${event.title}.zip`), "Cache-Control": "no-store" },
  });
}
