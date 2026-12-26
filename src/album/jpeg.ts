// A JPEG with everything taken out but the picture (ADR-0010): the very pixels the camera wrote,
// never encoded again, and none of what it wrote about them. What may stay is listed, not what must
// go, so a kind of metadata nobody thought of is left out too: the picture's own tables and scans,
// its colour profile, and which way up it is, in a block written here. Everything after the
// picture's end goes with the rest: a motion photo's clip, a second picture, a gain map.

const SOS = 0xda;
const EOI = 0xd9;
// The frame, Huffman and arithmetic tables, quantisation tables, line count and restart interval.
const PICTURE = new Set([...Array.from({ length: 16 }, (_, index) => 0xc0 + index).filter((marker) => marker !== 0xc8), 0xdb, 0xdc, 0xdd, SOS]);

const reads = (segment: Uint8Array, label: string) => [...label].every((char, index) => segment[4 + index] === char.charCodeAt(0));

function stays(marker: number, segment: Uint8Array): boolean {
  if (PICTURE.has(marker)) return true;
  // JFIF's own header, when it carries no thumbnail; the colour profile; and Adobe's note of how the
  // colours are stored, without which some pictures come out wrong.
  if (marker === 0xe0) return segment.length === 18 && reads(segment, "JFIF\0");
  if (marker === 0xe2) return reads(segment, "ICC_PROFILE\0");
  return marker === 0xee && segment.length === 16 && reads(segment, "Adobe");
}

// An Exif block that says one thing, which way up the picture is.
const upright = (orientation: number) =>
  Uint8Array.from([0xff, 0xe1, 0, 34, ...[..."Exif\0\0MM\0*"].map((char) => char.charCodeAt(0)), 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);

// Many times what any camera or editor writes, scans of a progressive picture included. Each one kept
// takes memory, however little it holds, and a file can be made of millions.
const MOST_SEGMENTS = 2_000;

// Nothing for a file that does not read as one whole JPEG, which the caller encodes afresh instead.
export function strippedJpeg(bytes: Uint8Array, orientation = 1): Uint8Array | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  const kept = [bytes.subarray(0, 2), ...(orientation > 1 && orientation <= 8 ? [upright(orientation)] : [])];
  let scans = 0;
  let at = 2;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    // Any number of 0xff may fill the space before a marker.
    while (bytes[at + 1] === 0xff) at++;
    const marker = bytes[at + 1];
    if (marker === EOI) return scans > 0 ? joined([...kept, bytes.subarray(at, at + 2)]) : undefined;
    const length = at + 3 < bytes.length ? bytes[at + 2] * 256 + bytes[at + 3] : 0;
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) return undefined;
    const segment = bytes.subarray(at, end);
    if (stays(marker, segment)) kept.push(segment);
    if (kept.length > MOST_SEGMENTS) return undefined;
    at = end;
    if (marker !== SOS) continue;
    scans++;
    // The scan runs to the next marker: 0xff in it is followed by a zero, or by a restart's number.
    for (;;) {
      at = bytes.indexOf(0xff, at);
      if (at === -1 || at + 1 >= bytes.length) return undefined;
      const next = bytes[at + 1];
      if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
      at += next === 0xff ? 1 : 2;
    }
    kept.push(bytes.subarray(end, at));
  }
  return undefined;
}

function joined(parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
