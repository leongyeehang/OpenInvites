import { albumFile } from "@/album/serve";
import { isUuid } from "@/lib/uuid";
import { parseRange } from "@/storage/range";
import { getStorage } from "@/storage/storage";
import { RENDITIONS, renditionKey, renditionNamed } from "@/uploads/renditions";

// A host's picture, as the page asks for it (uploads/renditions.ts), or an album item's file
// (album/serve.ts). Served by the application from the storage interface whichever backend holds
// it, so an S3 bucket can stay private. Every upload has a new id, so what is behind a URL never
// changes. A host's picture is on the invitation for anyone who opens it, link previews included, so
// anyone may keep it for a year. An album item is for those the album shows it to (ADR-0009): only
// their own browser keeps it, for an hour, and then asks again, which costs no file when it may.
// Since M7 (ticket 04) the file is streamed, never read whole, and a Range header is answered with
// 206, which is how a browser's player seeks in a video.

type Served = { key: string; type: string; size: number; cache: string };

async function locate(id: string, file: string): Promise<Served | undefined> {
  if (!isUuid(id)) return undefined;
  const rendition = renditionNamed(file);
  const named = rendition ? { key: renditionKey(id, rendition), type: RENDITIONS[rendition].type } : await albumFile(id, file);
  if (!named) return undefined;
  const found = await getStorage().stat(named.key);
  return found && { ...named, size: found.size, cache: rendition ? "public, max-age=31536000, immutable" : "private, max-age=3600" };
}

const headers = (served: Served, more: Record<string, string> = {}) => ({
  "Content-Type": served.type,
  "Accept-Ranges": "bytes",
  "Cache-Control": served.cache,
  ETag: `"${served.key}"`,
  "X-Content-Type-Options": "nosniff",
  ...more,
});

// Not kept by anything: whoever replies in a moment may be shown what they were refused.
const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, context: RouteContext<"/uploads/[id]/[file]">) {
  const { id, file } = await context.params;
  const served = await locate(id, file);
  if (!served) return notFound();
  // The file behind an address never changes, so a browser that has it has it still.
  if (request.headers.get("if-none-match")?.includes(`"${served.key}"`)) return new Response(null, { status: 304, headers: headers(served) });
  const range = parseRange(request.headers.get("range"), served.size);
  if (range === "unsatisfiable") return new Response(null, { status: 416, headers: headers(served, { "Content-Range": `bytes */${served.size}` }) });
  const body = await getStorage().stream(served.key, range);
  if (!body) return notFound();
  if (range) {
    return new Response(body, { status: 206, headers: headers(served, { "Content-Range": `bytes ${range.start}-${range.end}/${served.size}`, "Content-Length": String(range.end - range.start + 1) }) });
  }
  return new Response(body, { status: 200, headers: headers(served, { "Content-Length": String(served.size) }) });
}

// Next would otherwise answer HEAD by running GET, which opens a stream for nothing.
export async function HEAD(_request: Request, context: RouteContext<"/uploads/[id]/[file]">) {
  const { id, file } = await context.params;
  const served = await locate(id, file);
  if (!served) return notFound();
  return new Response(null, { status: 200, headers: headers(served, { "Content-Length": String(served.size) }) });
}
