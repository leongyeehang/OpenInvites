import sharp from "sharp";
import { expectNoSeriousViolations } from "./axe";
import { openPerson, home, createDraft, createPublished, openDesign, openMore, pickDesign, publishInEditor, setWhere, toEditor } from "./events";
import { worstContrast } from "./contrast";
import { newHost, signUpVerified } from "./hosts";
import { sql } from "./instances";
import { backdropPainted } from "./site-look";
import { clientAddress, expect, test, type Page } from "./test";

// The dashboard as a shelf of invitations (dashboard, ticket 03): the soonest published event is
// Next up, with its replies and the ways to manage it; the rest are poster tiles under Coming up,
// Drafts and Past. Every test signs up a host of its own on the shared `app`.

const region = (page: Page, name: "Waiting for you" | "Next up" | "Coming up" | "Drafts" | "Past") => page.getByRole("region", { name, exact: true });

async function cancelInEditor(page: Page) {
  await openMore(page);
  await page.getByRole("button", { name: "Cancel event" }).click();
  await page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
}

test("the soonest published event is Next up, and the others are under Coming up, Drafts and Past", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "shelves");
  await createDraft(page, { title: "Ada’s supper", start: "2027-03-06T19:00" });
  await publishInEditor(page);
  const supper = page.url();
  await createDraft(page, { title: "Spring picnic", start: "2027-04-10T12:00" });
  await publishInEditor(page);
  await createDraft(page, { title: "Not ready yet", start: "2027-03-01T19:00" });
  await createDraft(page, { title: "Last year’s party", start: "2020-01-01T10:00" });

  await page.goto("/dashboard");
  const nextUp = region(page, "Next up");
  await expect(nextUp.getByText("Ada’s supper")).toBeVisible();
  await expect(nextUp.getByText("0 going", { exact: true })).toBeVisible();
  await expect(nextUp.getByText("no one expected yet")).toBeVisible();
  await expect(region(page, "Coming up").getByRole("link", { name: /Spring picnic/ })).toBeVisible();
  await expect(region(page, "Drafts").getByRole("link", { name: /Not ready yet/ })).toContainText("Draft");
  await expect(region(page, "Past").getByRole("link", { name: /Last year’s party/ })).toBeVisible();
  // A draft is never Next up, however soon, and nothing is on two shelves.
  await expect(page.getByText("Not ready yet")).toHaveCount(1);

  await nextUp.getByRole("link", { name: "People" }).click();
  await expect(page).toHaveURL(`${home(supper)}/people`);
  await page.goto("/dashboard");
  await region(page, "Next up").getByRole("link", { name: "Invite", exact: true }).click();
  await expect(page).toHaveURL(`${home(supper)}/invite`);
  await page.goto("/dashboard");
  await region(page, "Next up").getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(supper);
});

test("a reply waiting for approval shows on Next up as one to approve", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "to-approve", { title: "Ada’s supper club", start: "2027-03-06T19:00", approval: true });
  const guest = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await guest.goto(host.link);
  await guest.getByRole("button", { name: "Going", exact: true }).click();
  await guest.getByLabel("Your name").fill("Asha Menon");
  if (await guest.getByRole("button", { name: "Continue" }).isVisible()) {
    await guest.getByRole("button", { name: "Continue" }).click();
    await guest.getByRole("radio", { name: "Just me" }).click();
  }
  await guest.getByRole("button", { name: "Send RSVP" }).click();
  await expect(guest.getByRole("heading", { name: "Your reply is waiting for the host’s approval." })).toBeVisible({ timeout: 15_000 });

  await host.page.goto("/dashboard");
  await expect(region(host.page, "Next up").getByText("1 to approve", { exact: true })).toBeVisible();

  // It is among what waits for the host, which leads to where they answer it, and goes once they have.
  const waiting = region(host.page, "Waiting for you");
  await expect(waiting.getByRole("heading", { level: 3 })).toHaveText(["Ada’s supper club"]);
  await expectNoSeriousViolations(host.page, "a dashboard with something waiting");
  await waiting.getByRole("link", { name: "1 reply to approve" }).click();
  await expect(host.page).toHaveURL(/\/people\?show=pending$/);
  await openPerson(host.page, "Asha Menon", "pending");
  await host.page.getByRole("button", { name: "Approve" }).click();
  await expect(host.page.getByRole("button", { name: "Approve" })).toHaveCount(0, { timeout: 15_000 });
  await host.page.goto("/dashboard");
  await expect(region(host.page, "Next up")).toBeVisible();
  await expect(waiting).toHaveCount(0);
});

test("what waits for a host is in one place: email that failed, a place guests do not know of, and people who have not replied", async ({ browser, request }) => {
  test.slow();
  const soon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const host = await createPublished(browser, request, "waiting", { title: "Ada’s supper club", start: `${soon}T19:00`, location: "The beach", askEmail: true });
  const id = new URL(host.page.url()).pathname.split("/")[2];
  const guest = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await guest.goto(host.link);
  await guest.getByRole("button", { name: "Going", exact: true }).click();
  await guest.getByLabel("Your name").fill("Asha Menon");
  await guest.getByLabel("Email").fill(newHost("asha").email);
  if (await guest.getByRole("button", { name: "Continue" }).isVisible()) {
    await guest.getByRole("button", { name: "Continue" }).click();
    await guest.getByRole("radio", { name: "Just me" }).click();
  }
  await guest.getByRole("button", { name: "Send RSVP" }).click();
  await expect(guest.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
  await guest.context().close();

  await host.page.goto("/dashboard");
  await expect(region(host.page, "Next up")).toBeVisible();
  await expect(region(host.page, "Waiting for you")).toHaveCount(0);

  sql(`insert into invite (event_id, name, token) values ('${id}', 'Priya', '${id}-1'), ('${id}', 'Mei', '${id}-2')`);
  sql(`insert into mail_outbox (event_id, "to", subject, text, kind, mail_token, attempts, last_error, failed_at) select event_id, email, 'You’re going', 'x', 'confirmation', mail_token, 7, '550', now() from rsvp where event_id = '${id}'`);
  await host.page.goto(`/events/${id}/edit`);
  await setWhere(host.page, "The town hall");
  await host.page.goto("/dashboard");
  const waiting = region(host.page, "Waiting for you");
  await expect(waiting.getByRole("link")).toHaveText(["1 email could not be sent", "1 guest does not know the new time or place", "2 invited people have not replied"]);
  await waiting.getByRole("link", { name: "2 invited people" }).click();
  await expect(host.page).toHaveURL(/\/people\?show=noReply$/);
  await host.context.close();
});

test("a cancelled event, however soon, is under Coming up and not Next up", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "cancelled-shelf");
  await createDraft(page, { title: "Called off", start: "2027-02-01T19:00" });
  await publishInEditor(page);
  await cancelInEditor(page);
  await createDraft(page, { title: "Still on", start: "2027-05-01T19:00" });
  await publishInEditor(page);

  await page.goto("/dashboard");
  await expect(region(page, "Next up").getByText("Still on")).toBeVisible();
  await expect(region(page, "Coming up").getByRole("link", { name: /Called off/ })).toContainText("Cancelled");
});

test("a host with no events is offered one way to start", async ({ page, request }) => {
  await signUpVerified(page, request, "first-invitation");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Make your first invitation" })).toBeVisible();
  await expect(region(page, "Next up")).toHaveCount(0);
  await page.getByRole("link", { name: "Start an invitation" }).click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}\/edit$/, { timeout: 20_000 });
});

test("an event with the host's own picture shows that picture on the dashboard", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "tile-upload", { title: "Garden lunch", start: "2027-06-06T12:00" });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#2b6a4a"/><circle cx="400" cy="420" r="220" fill="#f3d27a"/></svg>`;
  const buffer = await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
  await toEditor(host.page);
  await openDesign(host.page, "Poster", "Upload");
  await host.page.getByRole("dialog", { name: "Poster" }).getByLabel("Upload your photo or poster").setInputFiles({ name: "garden.jpg", mimeType: "image/jpeg", buffer });
  await expect
    .poll(async () => (await (await host.page.request.get(host.link)).text()).includes("/uploads/"), { timeout: 20_000 })
    .toBe(true);

  await host.page.goto("/dashboard");
  await expect(region(host.page, "Next up").locator('img[src*="/uploads/"]')).toHaveCount(1);
});

test("on a phone, many past events scroll inside their row, every one reachable by Tab, and a long title wraps", async ({ page, request }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, request, "many-past");
  const long = "The very long name of our neighbourhood’s yearly lantern walk";
  await createDraft(page, { title: long, start: "2027-09-09T19:00" });
  for (let year = 2010; year < 2020; year++) await createDraft(page, { title: `Lantern walk ${year}`, start: `${year}-09-09T19:00` });

  await page.goto("/dashboard");
  const past = region(page, "Past");
  await expect(past.getByRole("link")).toHaveCount(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const row = past.getByRole("list");
  expect(await row.evaluate((list) => list.scrollWidth > list.clientWidth)).toBe(true);

  const last = past.getByRole("link", { name: /Lantern walk 2010/ });
  await past.getByRole("link").first().focus();
  for (let tab = 0; tab < 9; tab++) await page.keyboard.press("Tab");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  // The row scrolls, so it clips what is outside it: there is room above and below a tile for its
  // 3px ring (dashboard leftovers).
  const [rowBox, tileBox] = await Promise.all([row.boundingBox(), last.boundingBox()]);
  expect(tileBox!.y - 3).toBeGreaterThanOrEqual(rowBox!.y);
  expect(tileBox!.y + tileBox!.height + 3).toBeLessThanOrEqual(rowBox!.y + rowBox!.height);
  // Another year's tile names its year (dashboard, final review).
  await expect(last.getByText(/Sep 9, 2010/)).toBeVisible();

  // The long title wraps inside its tile: the tile is no wider than its column.
  const tile = region(page, "Drafts").getByRole("link", { name: new RegExp(long) });
  const [tileWidth, titleWidth] = await tile.evaluate((link) => [link.getBoundingClientRect().width, link.querySelector("p")!.scrollWidth]);
  expect(titleWidth).toBeLessThanOrEqual(tileWidth);
});

// A title of any length leaves a tile its shape (dashboard leftovers): on a tile it stops at three
// lines, and on Next up a long one takes the smaller size, as the event page's poster does. The
// link still carries all of it.
test("a very long title stops at three lines on its tile, and takes the smaller size on Next up", async ({ page, request }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, request, "long-titles");
  const long = "The first annual neighbourhood lantern walk, potluck supper and open-air film night down by the old river mill";
  await createDraft(page, { title: long, start: "2027-03-06T19:00" });
  await publishInEditor(page);
  await createDraft(page, { title: `${long}, again`, start: "2027-04-06T19:00" });

  await page.goto("/dashboard");
  const tile = region(page, "Drafts").getByRole("link", { name: new RegExp(`${long}, again`) });
  const lines = await tile.locator("p").first().evaluate((title) => title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));
  expect(lines).toBeLessThanOrEqual(3.05);
  const nextUpSize = await region(page, "Next up").getByText(long, { exact: true }).evaluate((title) => parseFloat(getComputedStyle(title).fontSize));
  expect(nextUpSize).toBeLessThanOrEqual(30);
});

// The final review measured these by hand (dashboard, final review): the shelf labels over the
// backdrop of a dark poster (M8 ticket 20: in glass), and a tile's wrapped title on a light
// poster, each at 4.5:1 or more.
test("over the backdrop of a dark poster the labels read, and a long title reads on a light poster's tile", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "contrast");
  await createDraft(page, { title: "Disco night", start: "2027-03-06T21:00" });
  await pickDesign(page, "Poster", "Poster", "Disco", "Gallery");
  await publishInEditor(page);
  await createDraft(page, { title: "A birthday cake for Grandma Ada’s ninetieth", start: "2027-05-01T15:00" });
  await pickDesign(page, "Poster", "Poster", "Cake", "Gallery");
  await publishInEditor(page);

  await page.goto("/dashboard");
  await expect(page.locator('[data-slot="backdrop"] [style*="disco-ball-copy"]')).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await backdropPainted(page);
  expect(await worstContrast(region(page, "Next up").getByRole("heading", { name: "Next up" }))).toBeGreaterThanOrEqual(4.5);
  expect(await worstContrast(page.getByRole("heading", { level: 1, name: "Your events" }))).toBeGreaterThanOrEqual(4.5);
  const title = region(page, "Coming up").getByText("A birthday cake for Grandma Ada’s ninetieth");
  expect(await worstContrast(title)).toBeGreaterThanOrEqual(4.5);
});
