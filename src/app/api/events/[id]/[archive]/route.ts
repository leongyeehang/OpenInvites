import { getTranslations } from "next-intl/server";
import { albumArchive } from "@/album/archive";
import { keepsakeArchive } from "@/album/keepsake";
import { getSession } from "@/auth/session";
import { findHostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import { attachment } from "@/lib/attachment";

// What the event's hosts, and they alone, take away with them: album.zip, every photo and video
// (album/archive.ts), and keepsake.zip, the event as a page to keep (album/keepsake.ts). Streamed
// as it is read from storage, so an album of any size needs no room of its own on the server.
export async function GET(_request: Request, context: RouteContext<"/api/events/[id]/[archive]">) {
  const [{ id, archive: asked }, session, t] = await Promise.all([context.params, getSession(), getTranslations("Events")]);
  if (asked !== "album.zip" && asked !== "keepsake.zip") return new Response(null, { status: 404 });
  const event = session && (await findHostEvent(session.user.id, id));
  if (!event || !can(event.role, "guests")) return new Response(null, { status: 404 });
  const keepsake = asked === "keepsake.zip";
  const archive = keepsake ? await keepsakeArchive(event) : await albumArchive(event, t("album.waitingFolder"));
  if (!archive) return new Response(null, { status: 404 });
  const name = keepsake ? t("manage.keepsakeFile", { title: event.title }) : event.title;
  return new Response(archive.body, {
    headers: { "Content-Type": "application/zip", "Content-Length": String(archive.size), "Content-Disposition": attachment(`${name}.zip`), "Cache-Control": "no-store" },
  });
}
