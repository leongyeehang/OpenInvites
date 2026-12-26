import { describe, expect, it } from "vitest";
import { keepsakePage, type Keepsake } from "./keepsake-page";

const KEPT: Keepsake = {
  lang: "en",
  title: "Ada’s <party>",
  when: "Saturday, March 6, 2027",
  location: "The town hall",
  hosts: "Hosted by Ada",
  description: "Come & dance",
  poster: "photos/poster.jpg",
  colours: { base: "#fff", text: "#111", accent: "#c60" },
  schedule: [{ day: null, items: [{ time: "8:00 PM", title: "Cake", place: "", note: "" }] }],
  guests: ["Mei Lin +1"],
  announcements: [],
  comments: [{ name: "Mei", when: "March 7", body: '<img src=x onerror="alert(1)">' }],
  album: [
    { kind: "photo", file: "photos/001 Mei #1.webp", by: "Mei", caption: 'The "cake"' },
    { kind: "video", file: "photos/002 Dev.mp4", still: "photos/002 Dev.webp", by: "Dev", caption: null },
  ],
  words: { schedule: "Schedule", guests: "Who said they were going", announcements: "From the host", comments: "Comments", album: "Photos", by: (name) => `Added by ${name}`, photo: (name) => `A photo by ${name}`, kept: "Kept" },
};

describe("the keepsake's page", () => {
  it("writes what people wrote as words, never as markup", () => {
    const page = keepsakePage(KEPT);
    expect(page).toContain("<h1>Ada’s &lt;party&gt;</h1>");
    expect(page).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(page).toContain('alt="The &quot;cake&quot;"');
    expect(page).not.toContain("onerror=\"");
  });

  it("points at the files beside it, whatever is in their names, and at nothing else", () => {
    const page = keepsakePage(KEPT);
    expect(page).toContain('src="photos/001%20Mei%20%231.webp"');
    expect(page).toContain('poster="photos/002%20Dev.webp"');
    expect(page).not.toMatch(/(src|href|poster)="(https?:|\/)/);
    expect(page).not.toContain("<script");
  });

  it("leaves out a part with nothing in it", () => {
    expect(keepsakePage(KEPT)).not.toContain("From the host");
    expect(keepsakePage({ ...KEPT, album: [], comments: [], guests: [], schedule: [], poster: undefined })).not.toMatch(/<h2>|class="pictured"/);
  });
});
