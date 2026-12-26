import { describe, expect, it } from "vitest";
import { MIN_FREE_BYTES } from "@/lib/sizes";
import { storageRoom } from "./room";

// M7 ticket 02: the site's storage and the disk, checked for every upload, posters included.
describe("storageRoom", () => {
  const GB = 1024 * 1024 * 1024;

  it("takes an upload that keeps the site within its storage, exactly full included", () => {
    expect(storageRoom({ siteBytes: 10 * GB, freeBytes: 50 * GB }, 5 * GB, 50 * GB)).toEqual({ ok: true });
    expect(storageRoom({ siteBytes: 45 * GB, freeBytes: 50 * GB }, 5 * GB, 50 * GB)).toEqual({ ok: true });
  });

  it("refuses what would take the site past its storage, naming the limit", () => {
    expect(storageRoom({ siteBytes: 46 * GB, freeBytes: undefined }, 5 * GB, 50 * GB)).toEqual({ ok: false, error: "siteFull", limit: 50 * GB });
  });

  it("refuses what would leave the disk under a gigabyte free, and never refuses for a disk it cannot see", () => {
    expect(storageRoom({ siteBytes: 0, freeBytes: 1.5 * GB }, 0.6 * GB, 50 * GB)).toEqual({ ok: false, error: "diskFull", limit: MIN_FREE_BYTES });
    expect(storageRoom({ siteBytes: 0, freeBytes: 1.5 * GB }, 0.5 * GB, 50 * GB)).toEqual({ ok: true });
    expect(storageRoom({ siteBytes: 0, freeBytes: undefined }, 100 * GB, 500 * GB)).toEqual({ ok: true });
  });
});
