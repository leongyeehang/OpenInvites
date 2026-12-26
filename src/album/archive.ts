import { Readable } from "node:stream";
import { toWallTime } from "@/events/time";
import type { Event } from "@/events/repository";
import { getStorage } from "@/storage/storage";
import { albumOrderFor } from "./details";
import { withoutUnseen } from "./exif";
import { MOTION_FILE, motionKey, PHOTO_FILES, photoKey } from "./files";
import { listPhotos } from "./repository";
import { VIDEO_FILES, videoKey } from "./video";
import { zip, zipSize, type ZipEntry } from "./zip";

// The whole album as one file for its hosts to keep (ADR-0010): every photo at the largest size
// there is, a live photo's motion beside it, every video as it was added, and what was written under
// them. Named in the album's order, each by who added it. What still waits for approval is in a
// folder of its own, as emptying the album would take it too.

type Item = Awaited<ReturnType<typeof listPhotos>>[number];

// Characters no system refuses in a file's name.
const fileName = (name: string) =>
  [...withoutUnseen(name, " ").replace(/[\\/:*?"<>|]/g, " ").replace(/ {2,}/g, " ")].slice(0, 60).join("").replace(/^[. ]+|[. ]+$/g, "");

export function itemNames(items: Pick<Item, "name" | "status">[], waiting: string): string[] {
  const digits = Math.max(3, String(items.length).length);
  return items.map(({ name, status }, index) => `${status === "pending" ? `${fileName(waiting)}/` : ""}${[String(index + 1).padStart(digits, "0"), fileName(name)].filter(Boolean).join(" ")}`);
}

export async function albumArchive(event: Event, waiting: string): Promise<{ size: number; body: ReadableStream<Uint8Array> } | undefined> {
  const items = (await listPhotos(event.id, "all", albumOrderFor(event))).filter(({ status }) => status === "approved" || status === "pending");
  const names = itemNames(items, waiting);
  const entries = (await Promise.all(items.map((item, index) => entriesOf(item, names[index], event.timeZone)))).flat();
  if (entries.length === 0) return undefined;
  const captions = items.flatMap(({ caption }, index) => (caption ? [`${names[index]}: ${caption}\r\n`] : []));
  if (captions.length > 0) {
    // The mark tells an old Windows editor the text is UTF-8.
    const text = new TextEncoder().encode(`\ufeff${captions.join("")}`);
    entries.push({ name: "captions.txt", size: text.length, modified: toWallTime(new Date(), event.timeZone), open: async () => new Blob([text]).stream() });
  }
  return { size: zipSize(entries), body: Readable.toWeb(Readable.from(zip(entries), { objectMode: false })) as unknown as ReadableStream<Uint8Array> };
}

async function entriesOf(item: Item, name: string, timeZone: string): Promise<ZipEntry[]> {
  const files =
    item.kind === "video"
      ? [{ key: videoKey(item.id, "original"), name: `${name}${extension(VIDEO_FILES.original.file)}` }]
      : [
          item.fullSize ? { key: photoKey(item.id, "full"), name: `${name}${extension(PHOTO_FILES.full.file)}` } : { key: photoKey(item.id, "large"), name: `${name}${extension(PHOTO_FILES.large.file)}` },
          ...(item.live ? [{ key: motionKey(item.id), name: `${name}${extension(MOTION_FILE.file)}` }] : []),
        ];
  const modified = toWallTime(item.takenAt ?? item.createdAt, timeZone);
  const entries = await Promise.all(
    files.map(async ({ key, name }): Promise<ZipEntry[]> => {
      // A file that is gone from storage is left out rather than stopping the rest.
      const found = await getStorage().stat(key);
      if (!found) return [];
      const open = async () => {
        const stream = await getStorage().stream(key);
        if (!stream) throw new Error(`${key} is no longer in storage`);
        return stream;
      };
      return [{ name, size: found.size, modified, open }];
    }),
  );
  return entries.flat();
}

const extension = (file: string) => file.slice(file.lastIndexOf("."));
