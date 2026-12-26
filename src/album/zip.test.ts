import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { zip, zipSize, type ZipEntry } from "./zip";

const GB = 1024 ** 3;
const entry = (name: string, text: string): ZipEntry => ({ name, size: Buffer.byteLength(text), modified: "2027-03-06T19:30", open: async () => new Blob([text]).stream() });

async function written(entries: ZipEntry[]): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of zip(entries)) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// The files an archive's list names, each read back from where the list says it is.
function read(archive: Buffer): { name: string; text: string; crc: number; date: number; time: number }[] {
  const end = archive.length - 22;
  expect(archive.readUInt32LE(end)).toBe(0x06054b50);
  let at = archive.readUInt32LE(end + 16);
  return Array.from({ length: archive.readUInt16LE(end + 10) }, () => {
    expect(archive.readUInt32LE(at)).toBe(0x02014b50);
    const [time, date, crc, size] = [archive.readUInt16LE(at + 12), archive.readUInt16LE(at + 14), archive.readUInt32LE(at + 16), archive.readUInt32LE(at + 24)];
    const [nameLength, extraLength, offset] = [archive.readUInt16LE(at + 28), archive.readUInt16LE(at + 30), archive.readUInt32LE(at + 42)];
    const name = archive.toString("utf8", at + 46, at + 46 + nameLength);
    expect(archive.readUInt32LE(offset)).toBe(0x04034b50);
    const start = offset + 30 + archive.readUInt16LE(offset + 26) + archive.readUInt16LE(offset + 28);
    at += 46 + nameLength + extraLength;
    return { name, text: archive.toString("utf8", start, start + size), crc, date, time };
  });
}

describe("zip", () => {
  it("holds each file as it is, under its name in any script, stamped with its time", async () => {
    const files = [entry("001 Mei Lin.jpg", "a photo"), entry("002 陈美玲.mp4", "a video"), entry("empty.txt", "")];
    const archive = await written(files);
    expect(archive.length).toBe(zipSize(files));
    expect(read(archive).map(({ name, text }) => [name, text])).toEqual([["001 Mei Lin.jpg", "a photo"], ["002 陈美玲.mp4", "a video"], ["empty.txt", ""]]);
    const [first] = read(archive);
    expect(first.crc).toBe(crc32("a photo"));
    expect([first.date >> 9, (first.date >> 5) & 15, first.date & 31, first.time >> 11, (first.time >> 5) & 63]).toEqual([2027 - 1980, 3, 6, 19, 30]);
  });

  it("makes room for the larger fields once a file, or the archive, passes 4 GB", () => {
    const sized = (size: number): ZipEntry => ({ ...entry("a", ""), size });
    const plain = 2 * (30 + 1) + 2 * (46 + 1) + 22;
    expect(zipSize([sized(GB), sized(GB)])).toBe(2 * GB + plain);
    // The first file's header and line each grow, the second's line says where it starts, and the
    // archive's end is said again in full.
    expect(zipSize([sized(5 * GB), sized(GB)])).toBe(6 * GB + plain + 20 + 20 + 12 + 76);
  });

  it("stops rather than send an archive whose sizes are wrong", async () => {
    await expect(written([{ ...entry("a", "short"), size: 99 }])).rejects.toThrow("5 bytes, not the 99");
  });
});
