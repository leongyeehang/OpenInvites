import { MIN_FREE_BYTES } from "@/lib/sizes";

// The site's room for one more upload of `adding` bytes (M7 ticket 02), checked for every upload,
// a host's picture included: within Storage for the site, and, on local disk, with a gigabyte
// still free afterwards (MIN_FREE_BYTES), since a full disk stops the whole site. A disk the app
// cannot see (S3) never refuses. Exactly full is allowed.
export function storageRoom(
  held: { siteBytes: number; freeBytes: number | undefined },
  adding: number,
  maxSiteBytes: number,
): { ok: true } | { ok: false; error: "siteFull" | "diskFull"; limit: number } {
  if (held.siteBytes + adding > maxSiteBytes) return { ok: false, error: "siteFull", limit: maxSiteBytes };
  if (held.freeBytes !== undefined && held.freeBytes - adding < MIN_FREE_BYTES) return { ok: false, error: "diskFull", limit: MIN_FREE_BYTES };
  return { ok: true };
}
