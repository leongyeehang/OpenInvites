import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { createDraft, openArrange, openDesign, openMore, openRow, pickDesign, publishInEditor } from "../e2e/events";
import { OPERATOR, PASSWORD, signIn, submitSignUp, verifyEmail } from "../e2e/hosts";
import { clientAddress, expect, test, type Browser, type BrowserContextOptions, type Page } from "../e2e/test";

// `pnpm screenshots`: the pictures in README.md, taken from the app on port 3000 (`pnpm dev`, or
// better the Compose test profile, which is the image an operator runs). A host with a made-up
// name publishes two events through the product, made-up guests answer one, and each picture is
// written to docs/screenshots/ as WebP, small enough to keep in the repository. Run it again when
// the look changes.

const OUT = "docs/screenshots";
const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP: BrowserContextOptions = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
// Everyone is where the events are, so no page shows a second, local time.
const WHERE = { timezoneId: "Asia/Singapore" };

const HOST = { name: "Mei Lin", email: `mei-${Date.now().toString(36)}@example.test` };

const BIRTHDAY = {
  title: "Mei’s 30th",
  start: "2027-06-12T19:00",
  end: "2027-06-12T23:30",
  location: "The Glasshouse, 12 Orchard Lane",
  description: "Dinner, far too much cake, and dancing until late. Bring someone if you like.",
  plusOnes: "2",
};

const FAIR = {
  title: "Night market on the green",
  start: "2027-07-24T17:00",
  end: "2027-07-24T22:00",
  location: "Village green, by the bandstand",
  description: "Street food, string lights, and a band from eight. Everyone is welcome.",
  plusOnes: "4",
};

// A picnic that has happened, whose album fills with the day's pictures (M4 ticket 11).
const PICNIC = {
  title: "Picnic by the reservoir",
  start: "2026-09-12T12:00",
  end: "2026-09-12T17:00",
  location: "MacRitchie Reservoir, the lawn by the boardwalk",
  description: "Bring a blanket and something to share.",
  plusOnes: "2",
};

// A draft for later in the year, on the Candlelight poster, so the dashboard has a shelf of drafts
// (dashboard ticket 05).
const SUPPER = { title: "Supper club, December", start: "2027-12-04T19:30" };

// What the operator calls the instance for the home page's picture (home page ticket 05), which
// always wears the Candlelight poster while it is taken.
const INSTANCE = { name: "Orchard Lane Supper Club", welcomeLine: "Long tables, good food and good company, once a month." };

// The album's pictures: some of the gallery's own posters, standing in for the guests' photos.
const ALBUM = ["string-lights", "picnic", "sunset-sea", "seaside", "sunshine", "bokeh"];

// Who answers the birthday, and how.
const GUESTS = [
  { name: "Arjun Mehta", status: "Going", bringing: 1 },
  { name: "Sofia Reyes", status: "Going", bringing: 0 },
  { name: "Tomás Ortega", status: "Maybe", bringing: 0 },
  { name: "Priya Nair", status: "Going", bringing: 2 },
  { name: "Kenji Sato", status: "Can’t go", bringing: 0 },
  { name: "Lena Fischer", status: "Going", bringing: 0 },
] as const;

test("README screenshots", async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  // Sign-in on a phone, as every signed-out screen looks (M8 ticket 23): one of the site's posters,
  // held still behind glass, with the site's name above the card. Taken first, while the home page
  // keeps its usual set of posters.
  const visitor = await (await someone(browser, PHONE)).newPage();
  await visitor.goto("/sign-in");
  await expect(visitor.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await save(visitor, "sign-in");
  await visitor.context().close();

  const host = await (await someone(browser, DESKTOP)).newPage();
  // An empty instance takes its first account from its setup link, which it prints in its log.
  await host.goto(process.env.SETUP_LINK ?? "/sign-up");
  await submitSignUp(host, HOST);
  await expect(host).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await verifyEmail(host, host.request, HOST.email);

  const birthday = await publish(host, BIRTHDAY);
  for (const guest of GUESTS) await reply(browser, birthday, guest);

  // A guest opens the birthday on a phone: the Birthday template, where every event starts.
  const guest = await (await someone(browser, PHONE)).newPage();
  await guest.goto(birthday);
  await save(guest, "event-birthday");

  // They answer in the sheet that rises over the invitation.
  await guest.getByRole("button", { name: "Going" }).click();
  const sheet = guest.getByRole("dialog", { name: "Your RSVP" });
  await sheet.getByLabel("Your name").fill("Hana Kim");
  await sheet.getByRole("button", { name: "Continue" }).click();
  await sheet.getByRole("radio", { name: "+1" }).click();
  await sheet.getByLabel("Guest 1").fill("Leo");
  await save(guest, "rsvp-sheet");

  // The host's guest list for the birthday.
  await host.goto("/dashboard");
  await host.getByRole("link", { name: BIRTHDAY.title }).click();
  await openMore(host);
  await host.getByRole("link", { name: "Guest list" }).click();
  await expect(host.getByText(GUESTS[0].name)).toBeVisible();
  await save(host, "guest-list");

  // The fair wears the Aurora poster and its look (0.4's Festival template), chosen in the editor's
  // Poster sheet, which is then opened afresh, as a host finds it: on a desktop, a panel beside the
  // invitation.
  const fair = await publish(host, FAIR);
  const fairEditor = host.url();
  await pickDesign(host, "Poster", "Poster", "Aurora", "Gallery");
  const drawer = await openDesign(host, "Poster");
  await expect(drawer.getByRole("radio", { name: "Aurora" })).toBeChecked();
  await save(host, "editor-desktop");
  await host.keyboard.press("Escape");

  await guest.goto(fair);
  await save(guest, "event-festival");

  // The same host on their phone: the invitation is the editor, and the Poster sheet rises over a
  // live copy of it.
  const phoneHost = await (await someone(browser, PHONE, await host.context().storageState())).newPage();
  await phoneHost.goto(fairEditor);
  await expect(phoneHost.getByRole("textbox", { name: "Event title" })).toHaveText(FAIR.title);
  await save(phoneHost, "editor");
  await openDesign(phoneHost, "Poster", "Gallery");
  await save(phoneHost, "poster-sheet");
  await phoneHost.keyboard.press("Escape");

  // Arrange (M8 ticket 25) on the same phone: the sheet risen over the live copy, the Album's row
  // open to its heading, Collapsed and its styles, scrolled to start at the row above it, so its
  // name, its switch and its Move buttons are in sight.
  const arrange = await openArrange(phoneHost);
  await openRow(arrange, "Album");
  await arrange.getByRole("button", { name: "Options for Album" }).evaluate((options) => {
    // The sheet's own scroller alone, so the sheet keeps its heading in sight.
    const above = options.closest("li")?.previousElementSibling;
    const scroller = above?.closest<HTMLElement>(".overflow-y-auto");
    if (above && scroller) scroller.scrollTop += above.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
    // Playwright's press scrolled the sheet itself to reach the row, which a person's tap does not.
    const sheet = options.closest<HTMLElement>('[role="dialog"]');
    if (sheet) sheet.scrollTop = 0;
  });
  await save(phoneHost, "arrange");
  await phoneHost.keyboard.press("Escape");

  // The picnic has happened: its album holds the day's pictures.
  const picnic = await publish(host, PICNIC);
  await phoneHost.goto(picnic);
  const album = phoneHost.locator('[data-slot="album"]');
  const files = readdirSync("public/posters");
  await album.getByLabel("Add photos").setInputFiles(
    ALBUM.map((name) => {
      const file = files.find((each) => each.startsWith(`${name}.`) && each.endsWith(".jpg"))!;
      return { name: `${name}.jpg`, mimeType: "image/jpeg", buffer: readFileSync(`public/posters/${file}`) };
    }),
  );
  await expect(album.getByRole("img")).toHaveCount(ALBUM.length, { timeout: 30_000 });
  await phoneHost.reload();
  await album.scrollIntoViewIfNeeded();
  await phoneHost.evaluate(() => document.querySelector('[data-slot="album"]')?.scrollIntoView({ block: "center" }));
  await save(phoneHost, "album");

  // The host's dashboard on their phone (dashboard ticket 05): the birthday is Next up with its
  // replies, the fair is coming up, the December supper is a draft, and the picnic is past.
  await createDraft(host, SUPPER);
  await pickDesign(host, "Poster", "Poster", "Candlelight", "Gallery");
  await phoneHost.goto("/dashboard");
  await expect(phoneHost.getByRole("region", { name: "Next up", exact: true }).getByText(BIRTHDAY.title)).toBeVisible();
  await save(phoneHost, "dashboard");

  // The home page on a phone, the instance named and always on Candlelight. The operator sets the
  // Home page card for the picture, then puts it back as it was on a new instance, as the browser
  // tests expect `app` to be.
  const operator = await (await someone(browser, DESKTOP)).newPage();
  await signIn(operator, OPERATOR.email, PASSWORD);
  await expect(operator).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  try {
    await setHomePage(operator, { ...INSTANCE, posters: "Always the same poster", poster: "Candlelight" });
    const visitor = await (await someone(browser, PHONE)).newPage();
    await visitor.goto("/");
    await expect(visitor.getByRole("heading", { level: 1, name: INSTANCE.name })).toBeVisible();
    await save(visitor, "home");
  } finally {
    await setHomePage(operator, { name: "", welcomeLine: "", posters: "All gallery posters, a different one each visit" });
  }
});

// The operator's Home page card on Site settings, filled in and saved.
async function setHomePage(operator: Page, home: { name: string; welcomeLine: string; posters: string; poster?: string }) {
  await operator.goto("/instance");
  await operator.getByLabel("Name", { exact: true }).fill(home.name);
  await operator.getByLabel("Welcome line").fill(home.welcomeLine);
  const more = operator.getByRole("button", { name: "More options" });
  if ((await more.getAttribute("aria-expanded")) === "false") await more.click();
  await operator.getByLabel(home.posters).check();
  // The thumbnails' boxes are hidden behind their pictures: a person taps the poster.
  if (home.poster && !(await operator.getByLabel(home.poster).isChecked())) await operator.getByText(home.poster, { exact: true }).click();
  const form = operator.locator("form").filter({ has: operator.getByLabel("Welcome line") });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Saved.")).toBeVisible();
}

// Someone on a device of their own, reaching the instance from an address of their own, so that no
// one's replies count against another's rate limit (e2e/test.ts).
async function someone(browser: Browser, device: BrowserContextOptions, storageState?: BrowserContextOptions["storageState"]) {
  return browser.newContext({ ...device, ...WHERE, storageState, extraHTTPHeaders: { "x-forwarded-for": clientAddress() } });
}

async function publish(host: Page, fields: Parameters<typeof createDraft>[1]) {
  const link = await createDraft(host, fields);
  await publishInEditor(host);
  return link;
}

// A guest answers in the Birthday template's sheet.
async function reply(browser: Browser, link: string, guest: (typeof GUESTS)[number]) {
  const context = await someone(browser, PHONE);
  const page = await context.newPage();
  await page.goto(link);
  await page.getByRole("button", { name: guest.status, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Your RSVP" });
  await sheet.getByLabel("Your name").fill(guest.name);
  if (guest.status !== "Can’t go") {
    await sheet.getByRole("button", { name: "Continue" }).click();
    if (guest.bringing > 0) await sheet.getByRole("radio", { name: `+${guest.bringing}` }).click();
  }
  await sheet.getByRole("button", { name: "Send RSVP" }).click();
  await expect(sheet.getByText(/^https?:\/\/\S+\/r\/\S+$/)).toBeVisible();
  await context.close();
}

// What the screen shows once its pictures, its backdrop's picture and fonts are in and anything
// rising has risen, with the pointer off anything it would light up.
async function save(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
    // The backdrop's picture is a CSS background, not an image of the page's (M8 ticket 18).
    const backdrop = document.querySelector('[data-slot="backdrop"] [style*="url("]');
    const url = backdrop && getComputedStyle(backdrop).backgroundImage.match(/url\("?([^")]+)"?\)/)?.[1];
    if (url) {
      const picture = new Image();
      picture.src = url;
      await picture.decode().catch(() => undefined);
    }
  });
  const png = await page.screenshot({ animations: "disabled" });
  const file = `${OUT}/${name}.webp`;
  const { size } = await sharp(png).webp({ quality: 78, effort: 6 }).toFile(file);
  console.log(`${file}: ${Math.round(size / 1024)} kB`);
}
