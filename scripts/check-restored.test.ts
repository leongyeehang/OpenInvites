import { describe, expect, it } from "vitest";
import { MOTION_FILE, PHOTO_FILES } from "@/album/files";
import { VIDEO_FILES } from "@/album/video";
import { RENDITIONS } from "@/uploads/renditions";
import { filesNamed } from "./check-restored.mjs";

const photo = { id: "p", kind: "photo", status: "approved", fullSize: true, live: false, copies: [] };
const video = { id: "v", kind: "video", status: "approved", fullSize: false, live: false, copies: ["1080p", "720p"] };

describe("the files a restored database names", () => {
  it("asks for each file a photo has, under the names the app gives them", () => {
    const { full, large, thumb } = PHOTO_FILES;
    expect(filesNamed([photo], []).sort()).toEqual([full, large, thumb].map(({ file }) => `p-${file}`).sort());
    // One from before 0.9 has no full size; a live one has its motion.
    expect(filesNamed([{ ...photo, fullSize: false }], [])).not.toContain(`p-${full.file}`);
    expect(filesNamed([{ ...photo, live: true }], [])).toContain(`p-${MOTION_FILE.file}`);
  });

  it("asks for a video's original, its stills, and the copies it has", () => {
    const { original, copy1080, copy720, poster, thumb } = VIDEO_FILES;
    expect(filesNamed([video], []).sort()).toEqual([original, copy1080, copy720, poster, thumb].map(({ file }) => `v-${file}`).sort());
  });

  it("asks for nothing of a video still being processed or that failed", () => {
    for (const status of ["processing", "failed"]) expect(filesNamed([{ ...video, status }], [])).toEqual([]);
  });

  it("asks for a waiting photo as for one shown", () => {
    expect(filesNamed([{ ...photo, status: "pending" }], [])).toHaveLength(3);
  });

  it("asks for every size of a host's picture", () => {
    expect(filesNamed([], ["u"]).sort()).toEqual(Object.values(RENDITIONS).map(({ file }) => `u-${file}`).sort());
  });
});
