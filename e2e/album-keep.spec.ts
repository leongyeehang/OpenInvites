import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { expectNoSeriousViolations } from "./axe";
import { openAlbum, home, createPublished, openSettings } from "./events";
import { mailCountTo, mailText, mailTo, newHost } from "./hosts";
import { sql } from "./instances";
import { closeReply, openMyReply } from "./reply";
import { clientAddress, expect, test, type Browser, type Page } from "./test";

// Memories you keep, and that stay with those they are for (0.9; ADR-0009, ADR-0010): an item's file
// opens only for who the album shows it to; a photo keeps its full size; the hosts download the
// whole album and the guest list; the photo wall; and the email the morning after.

const PAST = { title: "Ada’s garden party", start: "2026-01-10T16:00", plusOnes: "0" };
const album = (page: Page) => page.locator('[data-slot="album"]');

async function photo(name: string, colour: string, width = 3000, height = 2000) {
  const picture = sharp({ create: { width, height, channels: 3, background: colour } }).withExif({ IFD0: { Make: "SecretCam" }, IFD3: { GPSLatitudeRef: "N" } });
  return { name, mimeType: "image/jpeg", buffer: await picture.jpeg().toBuffer() };
}

async function guestGoing(browser: Browser, link: string, name: string, email?: string): Promise<Page> {
  const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await page.goto(link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill(name);
  if (email) await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
  await closeReply(page);
  return page;
}

async function add(page: Page, ...photos: Awaited<ReturnType<typeof photo>>[]) {
  await album(page).getByLabel(/^Add photos/).setInputFiles(photos);
  for (const { name } of photos) await expect(album(page).getByRole("status")).toContainText(`${name}: added`, { timeout: 20_000 });
}

test("a photo opens only for those the album shows it to, at its full size, and goes with its guest once they know", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "album-private", PAST);
  const priya = await guestGoing(browser, host.link, "Priya Nair");
  await add(priya, await photo("garden.jpg", "#2f6b3a"));
  const mei = await guestGoing(browser, host.link, "Mei Tan");
  await album(mei).getByRole("button", { name: "Photo 1 by Priya Nair" }).click();
  const viewer = mei.getByRole("dialog", { name: "Photo 1 of 1" });
  const download = (await viewer.getByRole("link", { name: "Download" }).getAttribute("href"))!;
  expect(download).toMatch(/\/uploads\/[0-9a-f-]{36}\/photo-full\.jpg$/);

  const full = await mei.request.get(download);
  expect(full.headers()["cache-control"]).toBe("private, max-age=3600");
  const kept = await full.body();
  expect(await sharp(kept).metadata()).toMatchObject({ width: 3000, height: 2000, format: "jpeg" });
  expect(kept.toString("latin1")).not.toContain("SecretCam");

  // The address alone opens nothing, for a stranger or for the host of another event.
  const files = ["photo-full.jpg", "photo.webp", "photo-thumb.webp"].map((file) => download.replace("photo-full.jpg", file));
  const other = await createPublished(browser, request, "album-other", PAST);
  for (const file of files) {
    expect((await request.get(file)).status()).toBe(404);
    expect((await other.page.request.get(file)).status()).toBe(404);
    expect((await host.page.request.get(file)).status()).toBe(200);
  }

  // Mei's reply gone, it no longer opens for her.
  await mei.keyboard.press("Escape");
  await openMyReply(mei);
  await mei.getByRole("button", { name: "Remove my RSVP" }).click();
  await expect(mei.getByRole("button", { name: "Going" }).first()).toBeVisible({ timeout: 15_000 });
  for (const file of files) expect((await mei.request.get(file)).status()).toBe(404);

  // Priya is told her photo goes with her reply, and it stays when she thinks again.
  await priya.reload();
  await openMyReply(priya);
  const asked: string[] = [];
  priya.once("dialog", (dialog) => (asked.push(dialog.message()), void dialog.dismiss()));
  await priya.getByRole("button", { name: "Remove my RSVP" }).click();
  await expect.poll(() => asked).toEqual(["The photo or video you added to the album goes too. Remove your RSVP?"]);
  await expect(priya.getByRole("button", { name: "Remove my RSVP" })).toBeEnabled();
  expect((await host.page.request.get(files[0])).status()).toBe(200);
  priya.once("dialog", (dialog) => void dialog.accept());
  await priya.getByRole("button", { name: "Remove my RSVP" }).click();
  await expect(priya.getByRole("button", { name: "Going" }).first()).toBeVisible({ timeout: 15_000 });
  expect((await host.page.request.get(files[0])).status()).toBe(404);
  await Promise.all([host.context.close(), other.context.close(), priya.context().close(), mei.context().close()]);
});

// The names in an archive's list, which each start with the list's own mark.
function namesIn(archive: Buffer): string[] {
  const names: string[] = [];
  for (let at = archive.indexOf("PK\x01\x02", 0, "latin1"); at !== -1; at = archive.indexOf("PK\x01\x02", at + 4, "latin1")) names.push(archive.toString("utf8", at + 46, at + 46 + archive.readUInt16LE(at + 28)));
  return names;
}

test("the hosts, and nobody else, download the whole album and the guest list", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "album-zip", { ...PAST, askEmail: true });
  const editor = host.page.url();
  const id = home(editor).split("/").pop()!;
  const priya = await guestGoing(browser, host.link, "=Priya", newHost("csv").email);
  const [garden, cake] = [await photo("garden.jpg", "#2f6b3a"), await photo("cake.jpg", "#c0506a", 800, 600)];
  // One after the other: the album is in the order they were added.
  await add(priya, garden);
  await add(priya, cake);

  await host.page.goto(editor);
  const settings = await openAlbum(host.page);
  const [zip] = await Promise.all([host.page.waitForEvent("download"), settings.getByRole("link", { name: "Download the album" }).click()]);
  expect(zip.suggestedFilename()).toBe("Ada’s garden party.zip");
  const archive = await readFile((await zip.path())!);
  expect(namesIn(archive)).toEqual(["001 =Priya.jpg", "002 =Priya.jpg"]);
  const first = archive.subarray(30 + archive.readUInt16LE(26) + archive.readUInt16LE(28), 30 + archive.readUInt16LE(26) + archive.readUInt16LE(28) + archive.readUInt32LE(18));
  expect(await sharp(first).metadata()).toMatchObject({ width: 3000, height: 2000 });

  await host.page.goto(`${home(editor)}/people`);
  const [list] = await Promise.all([host.page.waitForEvent("download"), host.page.getByRole("link", { name: "Download list" }).click()]);
  expect(list.suggestedFilename()).toBe("Ada’s garden party.csv");
  const rows = (await readFile((await list.path())!, "utf8")).split("\r\n");
  expect(rows[0]).toBe("\ufeffName,Status,Plus-ones,Names of plus-ones,Email,Phone number,Replied");
  expect(rows[1]).toMatch(/^'=Priya,Going,0,,csv-\S+@example\.test,,\d{4}-\d\d-\d\d \d\d:\d\d$/);

  const other = await createPublished(browser, request, "album-zip-other", PAST);
  for (const file of ["album.zip", "guests.csv"]) for (const who of [request, priya.request, other.page.request]) expect((await who.get(`/api/events/${id}/${file}`)).status()).toBe(404);
  await Promise.all([host.context.close(), other.context.close(), priya.context().close()]);
});

test("the hosts download a keepsake that opens without the site, with nothing private in it", async ({ browser, request }, info) => {
  test.slow();
  const host = await createPublished(browser, request, "keepsake", { ...PAST, location: "The town hall", description: "Come & dance", askEmail: true });
  const id = home(host.page).split("/").pop()!;
  const email = newHost("keepsake-priya").email;
  const priya = await guestGoing(browser, host.link, "Priya <Nair>", email);
  await add(priya, await photo("garden.jpg", "#2f6b3a"));
  await priya.getByLabel("Add a comment").fill("What a night!");
  await priya.getByRole("button", { name: "Post" }).click();
  await expect(priya.getByText("What a night!")).toBeVisible({ timeout: 15_000 });

  const [zip] = await Promise.all([host.page.waitForEvent("download"), (await openSettings(host.page)).getByRole("link", { name: "Download a keepsake" }).click()]);
  expect(zip.suggestedFilename()).toBe("Ada’s garden party keepsake.zip");
  const archive = await readFile((await zip.path())!);
  expect(namesIn(archive)).toEqual(["index.html", "photos/001 Priya Nair.webp"]);

  // Unpacked and opened as a file, with no network at all.
  const folder = info.outputPath("keepsake");
  let at = 0;
  while (archive.readUInt32LE(at) === 0x04034b50) {
    const [size, named, extra] = [archive.readUInt32LE(at + 18), archive.readUInt16LE(at + 26), archive.readUInt16LE(at + 28)];
    const file = join(folder, archive.toString("utf8", at + 30, at + 30 + named));
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, archive.subarray(at + 30 + named + extra, at + 30 + named + extra + size));
    at += 30 + named + extra + size;
  }
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  await page.goto(pathToFileURL(join(folder, "index.html")).href);
  await expect(page.getByRole("heading", { level: 1, name: "Ada’s garden party" })).toBeVisible();
  for (const words of ["The town hall", "Come & dance", "What a night!"]) await expect(page.getByText(words)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who said they were going" }).locator("..")).toContainText("Priya <Nair>");
  const kept = page.getByRole("img", { name: "A photo added by Priya <Nair>" });
  await kept.scrollIntoViewIfNeeded();
  await expect.poll(() => kept.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(1000);
  expect(await page.content()).not.toContain(email);
  await expectNoSeriousViolations(page, "the keepsake");
  await context.close();

  // What the host keeps from guests stays out of what they may pass on.
  sql(`update event set album_uploader_names = 'never', guest_list_visibility = 'hidden', comments_enabled = false where id = '${id}'`);
  const kept2 = await (await host.page.request.get(`/api/events/${id}/keepsake.zip`)).body();
  expect(namesIn(kept2)).toEqual(["index.html", "photos/001.webp"]);
  expect(kept2.toString("utf8")).toContain("A photo from the album");
  for (const words of ["Priya", "What a night!"]) expect(kept2.toString("utf8")).not.toContain(words);

  for (const who of [request, priya.request]) expect((await who.get(`/api/events/${id}/keepsake.zip`)).status()).toBe(404);
  await Promise.all([host.context.close(), priya.context().close()]);
});

test("the photo wall shows a photo soon after a guest adds it, with the code to add more", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "photo-wall", PAST);
  const editor = host.page.url();
  await (await openAlbum(host.page)).getByRole("link", { name: "Photo wall" }).click();
  const wall = host.page.getByRole("main");
  await expect(wall).toContainText("Photos will appear here as guests add them.");
  await expect(wall).toContainText("Scan to add your photos");
  await expectNoSeriousViolations(host.page, "the empty photo wall");

  const priya = await guestGoing(browser, host.link, "Priya Nair");
  await add(priya, await photo("garden.jpg", "#2f6b3a"));
  await expect(wall.getByRole("img", { name: "A photo from the album" })).toBeVisible({ timeout: 30_000 });
  await expect(wall).not.toContainText("Priya");
  await wall.getByRole("link", { name: "Back to the event" }).click();
  await expect(host.page).toHaveURL(home(editor));

  // Only a host's: a guest who tries the address is sent to sign in.
  await priya.goto(`${home(editor)}/wall`);
  await expect(priya).toHaveURL(/\/sign-in/);
  await Promise.all([host.context.close(), priya.context().close()]);
});

test("the guests who came are written to the morning after with the way to the album, once", async ({ browser, request }) => {
  test.setTimeout(4 * 60_000);
  // Over since yesterday, or the day before while it is not yet ten: due from ten the morning after,
  // for two days, in the event's zone.
  const ended = new Date(Date.now() - 30 * 3_600_000).toISOString().slice(0, 10);
  const host = await createPublished(browser, request, "morning-after", { title: "Ada’s garden party", start: `${ended}T01:00`, timeZone: "UTC", plusOnes: "0", askEmail: true });
  const id = home(host.page).split("/").pop()!;
  const email = newHost("came").email;
  const priya = await guestGoing(browser, host.link, "Priya Nair", email);
  await add(priya, await photo("garden.jpg", "#2f6b3a"));
  // Published only now, it is nobody's news; as if it had been published before the party, it is.
  sql(`update event set published_at = now() - interval '9 days' where id = '${id}'`);
  await expect.poll(() => mailCountTo(request, email), { timeout: 150_000, intervals: [5_000] }).toBe(1);
  const [mail] = await mailTo(request, email);
  expect(mail.Subject).toBe("Photos from Ada’s garden party");
  const text = await mailText(request, mail);
  expect(text).toContain("There is # photo".replace("#", "1"));
  // The path alone: `app-social` shares this database, and whichever clock comes first writes the
  // email with its own address.
  expect(text).toContain(new URL(host.link).pathname);
  expect(sql(`select follow_up_sent_at is not null from event where id = '${id}'`).trim()).toBe("t");
  await Promise.all([host.context.close(), priya.context().close()]);
});
