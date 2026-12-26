import sharp, { type Sharp } from "sharp";
import { getStorage } from "@/storage/storage";
import { strippedJpeg } from "./jpeg";
import { sentKey, VIDEO_FILE_NAMES, videoKey } from "./video";
import { imageTypeOf, MAX_PIXELS, pixelProblem, uploadProblem, type UploadProblem } from "@/uploads/validate";

// A photo's files (M4 ticket 11), through the storage interface (ADR-0003), beside the posters'
// and under the same /uploads/{id}/{file} route: the photo at its full size for Download and the
// album's archive (ADR-0010; since 0.9, so photos added before it have none), the photo at up to
// 2048 pixels for the viewer, and a square thumbnail for the album's grid. The file sent is never
// kept as it came: nothing of the camera or the place survives in any of them (jpeg.ts).
export const PHOTO_FILES = {
  full: { file: "photo-full.jpg", type: "image/jpeg" },
  large: { file: "photo.webp", type: "image/webp" },
  thumb: { file: "photo-thumb.webp", type: "image/webp" },
} as const;

export type PhotoFile = keyof typeof PHOTO_FILES;

const NAMES = Object.keys(PHOTO_FILES) as PhotoFile[];
const LARGE = 2048;
const THUMB = 480;

export function photoFileNamed(file: string): PhotoFile | undefined {
  return NAMES.find((name) => PHOTO_FILES[name].file === file);
}

// Where a photo's file is kept: one flat name per file (storage/disk.ts).
export function photoKey(id: string, name: PhotoFile): string {
  return `${id}-${PHOTO_FILES[name].file}`;
}

export function photoUrl(id: string, name: PhotoFile): string {
  return `/uploads/${id}/${PHOTO_FILES[name].file}`;
}

// The photo as processed: the large file's size; the picture's own size as added, upright, for the
// technical line (M8 ticket 07); and the raw EXIF block, which no stored file keeps, for the
// details the host keeps (exif.ts, readExif), when the photo carries one.
type StoredFiles = Omit<Record<PhotoFile, Uint8Array>, "full"> & { full?: Uint8Array };
type ProcessedPhoto = { width: number; height: number; pixels: { width: number; height: number }; exif?: Uint8Array; files: StoredFiles };

// A photo as sent, checked by its content and size, upright, at full size and at the album's two.
export async function processPhoto(bytes: Uint8Array, maxBytes: number): Promise<{ ok: true; photo: ProcessedPhoto } | { ok: false; problem: UploadProblem }> {
  const problem = uploadProblem(bytes, maxBytes);
  if (problem) return { ok: false, problem };
  if (!imageTypeOf(bytes)) return { ok: false, problem: "unsupported" };
  let size: { width: number; height: number };
  let exif: Uint8Array | undefined;
  let orientation: number | undefined;
  let space: string;
  try {
    ({ autoOrient: size, exif, orientation, space } = await sharp(bytes, { limitInputPixels: false }).metadata());
  } catch {
    return { ok: false, problem: "unsupported" };
  }
  const tooMany = pixelProblem(size);
  if (tooMany) return { ok: false, problem: tooMany };
  try {
    const decode = () => sharp(bytes, { limitInputPixels: MAX_PIXELS }).autoOrient().flatten({ background: "#ffffff" }).toColourspace("srgb");
    const large = await decode().resize(LARGE, LARGE, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const thumb = await decode().resize(THUMB, THUMB, { fit: "cover", position: "attention" }).webp({ quality: 74 }).toBuffer();
    // A JPEG keeps the very picture it came with, less what was written about it. Any other kind, one
    // in print colours, which not every browser draws right, and one that does not read as one whole
    // JPEG are encoded once, close to what was sent.
    const kept = imageTypeOf(bytes) === "jpeg" && space !== "cmyk" ? strippedJpeg(bytes, orientation) : undefined;
    const full = kept ?? (await encodedFull(decode, bytes.length));
    return { ok: true, photo: { width: large.info.width, height: large.info.height, pixels: { width: size.width, height: size.height }, exif, files: { full, large: large.data, thumb } } };
  } catch {
    return { ok: false, problem: "unsupported" };
  }
}

// The full size of a photo that cannot be kept as it came. The limits count what was sent (ADR-0010),
// and a small modern file can decode to a picture many times its size as a JPEG, so one that would
// take much more room than it counts for is kept a little less finely, and past that not at all: its
// Download then gives the viewer's copy, as a photo from before 0.9 does.
const LEAST_ROOM = 1024 * 1024;

async function encodedFull(decode: () => Sharp, sent: number): Promise<Uint8Array | undefined> {
  for (const options of [{ quality: 92, chromaSubsampling: "4:4:4" }, { quality: 80 }]) {
    const made = await decode().jpeg(options).toBuffer();
    if (made.length <= Math.max(2 * sent, LEAST_ROOM)) return made;
  }
  return undefined;
}

// A live photo's motion (M8 ticket 08): a few silent seconds of H.264 made by the video queue from
// the clip the photo carried (motion.ts), served beside the photo's files; and that clip as sent,
// kept only until the motion is made or given up, and never served.
export const MOTION_FILE = { file: "motion.mp4", type: "video/mp4" } as const;
export const MOTION_SENT = "motion-sent";

export function motionKey(id: string): string {
  return `${id}-${MOTION_FILE.file}`;
}

export function motionSentKey(id: string): string {
  return `${id}-${MOTION_SENT}`;
}

export function motionUrl(id: string): string {
  return `/uploads/${id}/${MOTION_FILE.file}`;
}

export async function storePhoto(id: string, files: StoredFiles): Promise<void> {
  await Promise.all(NAMES.map((name) => files[name] && getStorage().put(photoKey(id, name), files[name])));
}

// Removes items' files once their rows are gone: every photo name and, since M7 (ticket 05), every
// video name, the file as sent included, and a live photo's motion and its clip as sent (M8 ticket
// 08), since deleting a missing key is not an error on either
// backend and the caller need not know the item's kind. A file that will not go is left where no
// page reaches it, and logged for the operator.
export async function removeItemFiles(ids: string[]): Promise<void> {
  const removals = ids.flatMap((id) => [
    ...NAMES.map((name) => getStorage().delete(photoKey(id, name))),
    ...VIDEO_FILE_NAMES.map((name) => getStorage().delete(videoKey(id, name))),
    getStorage().delete(sentKey(id)),
    getStorage().delete(motionKey(id)),
    getStorage().delete(motionSentKey(id)),
  ]);
  for (const removal of await Promise.allSettled(removals)) {
    if (removal.status === "rejected") console.error("An item's file could not be removed:", removal.reason);
  }
}
