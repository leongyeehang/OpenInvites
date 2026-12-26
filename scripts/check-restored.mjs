// Says what a restored site holds, and whether the files its database names are all there:
//
//   node scripts/check-restored.mjs [--no-pictures]
//
// deploy/backup.sh runs it inside the throwaway copy it restores a backup into, once the app there
// has started and so migrated the database. It only reads. It exits with 1 when a file is missing or
// the database holds nobody. Plain JavaScript with one dependency (postgres), as reset-password.mjs
// is, so it runs in the production image; its test holds the names below to the app's own.
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const PICTURE = ["background.webp", "background-portrait.webp", "poster.webp", "poster-720.webp", "poster-copy.webp", "card.jpg"];

/**
 * The files storage must hold for the album's items and the hosts' pictures. An item still being
 * processed, or that failed, has none the site would show.
 * @param {{ id: string, kind: string, status: string, fullSize: boolean, live: boolean, copies: string[] }[]} items
 * @param {string[]} pictures
 * @returns {string[]}
 */
export function filesNamed(items, pictures) {
  const album = items
    .filter(({ status }) => status === "approved" || status === "pending")
    .flatMap(({ id, kind, fullSize, live, copies }) =>
      (kind === "video"
        ? ["video.mp4", "video-poster.webp", "video-thumb.webp", ...copies.map((size) => `video-${size}.mp4`)]
        : ["photo.webp", "photo-thumb.webp", ...(fullSize ? ["photo-full.jpg"] : []), ...(live ? ["motion.mp4"] : [])]
      ).map((file) => `${id}-${file}`),
    );
  return [...album, ...pictures.flatMap((id) => PICTURE.map((file) => `${id}-${file}`))];
}

/** @param {number} count @param {string} one @param {string} many */
const said = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** @param {boolean} withPictures */
async function main(withPictures) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [held] = await sql`select
      (select count(*)::int from "user") as hosts,
      (select count(*)::int from event) as events,
      (select count(*)::int from rsvp) as replies`;
    console.log(`It holds ${said(held.hosts, "host account", "host accounts")}, ${said(held.events, "event", "events")} and ${said(held.replies, "reply", "replies")}.`);
    if (held.hosts === 0) {
      console.error("Nobody has an account in it, so this is not a backup of a site in use.");
      process.exitCode = 1;
    }
    if (!withPictures) return;

    const items = await sql`select id, kind, status, full_size as "fullSize", live, copies::text[] as copies from photo`;
    const pictures = await sql`select id from upload`;
    const named = filesNamed(/** @type {any} */ (items), pictures.map(({ id }) => id));
    const stored = new Set(await readdir("uploads"));
    const missing = named.filter((file) => !stored.has(file));
    if (missing.length === 0) {
      console.log(named.length === 0 ? "It has no pictures or videos." : `All ${named.length} files of its pictures and videos are there.`);
      return;
    }
    console.error(`${missing.length} of the ${named.length} files of its pictures and videos are missing:`);
    for (const file of missing.slice(0, 10)) console.error(`  ${file}`);
    if (missing.length > 10) console.error(`  and ${missing.length - 10} more`);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(!process.argv.includes("--no-pictures")).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
