import { Readable } from "node:stream";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { crc32 } from "node:zlib";

// A ZIP archive written as it is sent (APPNOTE.TXT), for an album's photos and videos, which are
// compressed already: each file goes in as it is. Every size is known before a byte is sent, so the
// browser is told how large the archive is and shows how far along it is. An archive, or a file in
// it, past 4 GB is written with the Zip64 fields, which every current system reads.

// `modified` is the wall time to stamp the file with, as "2027-03-06T19:30".
export type ZipEntry = { name: string; size: number; modified: string; open: () => Promise<ReadableStream<Uint8Array>> };

const MAX_16 = 0xffff;
const MAX_32 = 0xffffffff;
// Names are written in UTF-8.
const FLAGS = 0x0800;

type Field = [size: 2 | 4 | 8, value: number];

function record(fields: Field[]): Buffer {
  const buffer = Buffer.alloc(fields.reduce((total, [size]) => total + size, 0));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 8) buffer.writeBigUInt64LE(BigInt(value), at);
    else buffer.writeUIntLE(value, at, size);
    at += size;
  }
  return buffer;
}

function stamp(modified: string): { date: number; time: number } {
  const [year, month, day, hour, minute] = modified.split(/[-T:]/).map(Number);
  return { date: (Math.max(0, year - 1980) << 9) | (month << 5) | day, time: (hour << 11) | (minute << 5) };
}

// What a file's header and its line in the archive's list both say.
function facts(entry: ZipEntry, crc: number, big: boolean): Field[] {
  const { date, time } = stamp(entry.modified);
  const size = entry.size >= MAX_32 ? MAX_32 : entry.size;
  return [[2, big ? 45 : 20], [2, FLAGS], [2, 0], [2, time], [2, date], [4, crc], [4, size], [4, size], [2, Buffer.byteLength(entry.name)]];
}

function header(entry: ZipEntry, crc: number): Buffer {
  const big = entry.size >= MAX_32;
  const extra = big ? record([[2, 1], [2, 16], [8, entry.size], [8, entry.size]]) : Buffer.alloc(0);
  return Buffer.concat([record([[4, 0x04034b50], ...facts(entry, crc, big), [2, extra.length]]), Buffer.from(entry.name), extra]);
}

function listed(entry: ZipEntry, crc: number, offset: number): Buffer {
  const large: Field[] = [...(entry.size >= MAX_32 ? ([[8, entry.size], [8, entry.size]] as Field[]) : []), ...(offset >= MAX_32 ? ([[8, offset]] as Field[]) : [])];
  const extra = large.length > 0 ? record([[2, 1], [2, large.length * 8], ...large]) : Buffer.alloc(0);
  return Buffer.concat([
    record([[4, 0x02014b50], [2, 45], ...facts(entry, crc, large.length > 0), [2, extra.length], [2, 0], [2, 0], [2, 0], [4, 0], [4, Math.min(offset, MAX_32)]]),
    Buffer.from(entry.name),
    extra,
  ]);
}

function ending(count: number, listSize: number, listAt: number): Buffer {
  const big = count >= MAX_16 || listSize >= MAX_32 || listAt >= MAX_32;
  const zip64 = big
    ? record([[4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, count], [8, count], [8, listSize], [8, listAt], [4, 0x07064b50], [4, 0], [8, listAt + listSize], [4, 1]])
    : Buffer.alloc(0);
  const files = Math.min(count, MAX_16);
  return Buffer.concat([zip64, record([[4, 0x06054b50], [2, 0], [2, 0], [2, files], [2, files], [4, Math.min(listSize, MAX_32)], [4, Math.min(listAt, MAX_32)], [2, 0]])]);
}

const chunksOf = async (entry: ZipEntry): Promise<AsyncIterable<Uint8Array>> => Readable.fromWeb((await entry.open()) as NodeStream<Uint8Array>);

export function zipSize(entries: ZipEntry[]): number {
  let at = 0;
  let list = 0;
  for (const entry of entries) {
    list += listed(entry, 0, at).length;
    at += header(entry, 0).length + entry.size;
  }
  return at + list + ending(entries.length, list, at).length;
}

// Each file is read twice, once for the checksum its header opens with, which some readers insist
// on finding there, and once to be sent; never held whole.
export async function* zip(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  const list: Buffer[] = [];
  let at = 0;
  for (const entry of entries) {
    let crc = 0;
    for await (const chunk of await chunksOf(entry)) crc = crc32(chunk, crc);
    const opening = header(entry, crc);
    yield opening;
    let sent = 0;
    for await (const chunk of await chunksOf(entry)) {
      sent += chunk.length;
      yield chunk;
    }
    if (sent !== entry.size) throw new Error(`${entry.name} is ${sent} bytes, not the ${entry.size} the archive says`);
    list.push(listed(entry, crc, at));
    at += opening.length + entry.size;
  }
  const whole = Buffer.concat(list);
  yield whole;
  yield ending(entries.length, whole.length, at);
}
