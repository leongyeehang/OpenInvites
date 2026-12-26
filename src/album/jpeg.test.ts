import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processPhoto } from "./files";
import { strippedJpeg } from "./jpeg";

const picture = () =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: "#3366cc" } }).composite([{ input: { create: { width: 20, height: 40, channels: 3, background: "#ff8800" } }, left: 0, top: 0 }]);

// A phone's photo: turned, with a place, a camera, an XMP packet and a colour profile.
const phonePhoto = (options: { progressive?: boolean } = {}) =>
  picture()
    .withIccProfile("p3")
    .withExif({ IFD0: { Make: "SecretCam", Orientation: "6" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "1/1 17/1 30/1" } })
    .withXmp('<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><secret/></x:xmpmeta><?xpacket end="w"?>')
    .jpeg({ quality: 88, ...options })
    .toBuffer();

// A digest of them, as a photo's worth of numbers compared one by one takes a test runner minutes.
const pixels = async (bytes: Uint8Array) =>
  createHash("sha256")
    .update(await sharp(bytes).raw().toBuffer())
    .digest("hex");

describe("strippedJpeg", () => {
  it.each([false, true])("keeps every pixel, the colour profile and which way up it is, and nothing else (progressive: %s)", async (progressive) => {
    const sent = await phonePhoto({ progressive });
    expect(sent.toString("latin1")).toContain("SecretCam");
    const kept = strippedJpeg(sent, 6)!;
    expect(await pixels(kept)).toEqual(await pixels(sent));
    const about = await sharp(kept).metadata();
    expect(about.orientation).toBe(6);
    expect(about.icc).toBeDefined();
    expect(about.xmp).toBeUndefined();
    expect(about.exif!.length).toBe(32);
    expect(Buffer.from(kept).toString("latin1")).not.toMatch(/SecretCam|GPS|xpacket/);
    expect(kept.length).toBeLessThan(sent.length);
  });

  it("drops whatever follows the picture, a motion photo's clip or a second picture", async () => {
    const sent = await phonePhoto();
    const clip = Buffer.concat([sent, Buffer.from("ftypmp42 the clip"), sent]);
    expect(strippedJpeg(clip, 6)).toEqual(strippedJpeg(sent, 6));
  });

  it("writes no Exif block for a picture that is already upright", async () => {
    const kept = strippedJpeg(await picture().jpeg().toBuffer())!;
    expect((await sharp(kept).metadata()).exif).toBeUndefined();
  });

  it("gives nothing for a file cut short, one with no picture in it, or one that is no JPEG", async () => {
    const sent = await phonePhoto();
    expect(strippedJpeg(sent.subarray(0, sent.length - 10))).toBeUndefined();
    expect(strippedJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBeUndefined();
    expect(strippedJpeg(await picture().png().toBuffer())).toBeUndefined();
    expect(strippedJpeg(new Uint8Array())).toBeUndefined();
  });
});

describe("a JPEG made to exhaust memory", () => {
  it("is refused once it has more segments than any picture", async () => {
    const sent = await picture().jpeg().toBuffer();
    const padding = Buffer.alloc(4 * 3_000, Buffer.from([0xff, 0xdb, 0x00, 0x02]));
    expect(strippedJpeg(Buffer.concat([sent.subarray(0, 2), padding, sent.subarray(2)]))).toBeUndefined();
  });
});

describe("processPhoto", () => {
  it("keeps a JPEG at its full size with the pixels it came with", async () => {
    const sent = await picture().resize(3000, 2000).jpeg().toBuffer();
    const processed = await processPhoto(sent, 10_000_000);
    if (!processed.ok) throw new Error(processed.problem);
    expect(processed.photo.width).toBe(2048);
    expect(await sharp(processed.photo.files.full!).metadata()).toMatchObject({ format: "jpeg", width: 3000, height: 2000 });
    expect(await pixels(processed.photo.files.full!)).toEqual(await pixels(sent));
  });

  it("keeps any other kind as a JPEG of the same size", async () => {
    const processed = await processPhoto(await picture().png().toBuffer(), 10_000_000);
    if (!processed.ok) throw new Error(processed.problem);
    expect(await sharp(processed.photo.files.full!).metadata()).toMatchObject({ format: "jpeg", width: 60, height: 40 });
  });

  it("keeps no full size that would take many times the room its upload counts for", async () => {
    // Noise in small tiles: a few kilobytes as a lossless WebP, many megabytes as a JPEG.
    const noise = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#000", noise: { type: "gaussian", mean: 128, sigma: 90 } } }).png().toBuffer();
    const sent = await sharp({ create: { width: 3200, height: 3200, channels: 3, background: "#000" } }).composite([{ input: noise, tile: true }]).webp({ lossless: true }).toBuffer();
    const processed = await processPhoto(sent, 10_000_000);
    if (!processed.ok) throw new Error(processed.problem);
    expect(sent.length).toBeLessThan(500_000);
    expect(processed.photo.files.full).toBeUndefined();
    expect(processed.photo.files.large.length).toBeGreaterThan(0);
  }, 20_000);
});
