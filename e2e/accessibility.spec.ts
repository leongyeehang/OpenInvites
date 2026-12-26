import sharp from "sharp";
import { expectNoSeriousViolations } from "./axe";
import { hostWithShelves } from "./dashboard";
import {
  savedAfter, openSettings, openPerson, home, addSection,
  arrange,
  arrangeWholePage,
  chooseLayout,
  closeDesign,
  closeSheets,
  createDraft,
  createPublished,
  type DraftFields,
  openDesign,
  NOTE_LINK,
  openArrange,
  openMore,
  openRow,
  pickDesign,
  publishInEditor,
  sectionOrder,
  setSchedule,
  toEditor,
  writeLink,
  writeNote
} from "./events";
import { homeBar, openHome } from "./home";
import { latestMailTo, newHost, openAccountMenu, OPERATOR, PASSWORD, signIn, signUpVerified } from "./hosts";
import { clientAddress, expect, test, type APIRequestContext, type Browser, type Locator, type Page } from "./test";
import { closeReply, openMyReply } from "./reply";

// Ticket 20: axe-core finds nothing serious or critical on any page a person meets, at 390px and
// at desktop width (the two projects), and on the event page in both text tones. Each check is
// e2e/axe.ts's, the same everywhere.

const EVENT = {
  title: "Ada’s birthday",
  start: "2027-03-06T19:00",
  location: "Ah Ma’s house",
  description: "Bring nothing but yourself.",
  plusOnes: "2",
  questions: [
    { prompt: "Any allergies?", required: true },
    { prompt: "Staying for dinner?", type: "yesNo" },
  ],
} satisfies DraftFields;

const ALT = "A garden at dusk, strung with paper lanterns";

// An event a guest answers with their name alone, inline on the page.
const SIMPLE = { title: "Ada’s birthday", start: "2027-03-06T19:00", plusOnes: "0" } satisfies DraftFields;

// The host's editor, where the look is changed (M4 ticket 06).
async function openDrawer(page: Page) {
  await toEditor(page);
  return page;
}

// What a guest's browser is sent for the page, which is the saved theme.
async function guestHtml(request: APIRequestContext, link: string) {
  return (await request.get(link)).text();
}

// The host sets the text tone in the editor's Theme sheet, as the page's darkness (light text is
// on the Dark page), and it is saved before a guest looks: the page a guest is sent says so.
async function chooseTone(editor: Page, request: APIRequestContext, link: string, tone: "Light" | "Dark") {
  await toEditor(editor);
  await pickDesign(editor, "Theme", "Page", tone === "Light" ? "Dark" : "Light");
  await expect.poll(() => guestHtml(request, link), { timeout: 15_000 }).toContain(`data-tone="${tone.toLowerCase()}"`);
}

// The host posts an announcement from the event's announcements page.
async function announce(hostPage: Page, manage: string, text: string) {
  await hostPage.goto(`${home(manage)}/updates`);
  const message = hostPage.getByLabel("Message");
  await message.fill(text);
  await hostPage.getByRole("button", { name: "Send", exact: true }).click();
  await expect(message).toHaveValue("", { timeout: 15_000 });
}

// Someone who may comment posts one on the event page already open, where the box is in sight (on
// the Thread, once its comments bubble is open).
async function comment(page: Page, text: string) {
  const box = page.getByLabel("Add a comment");
  await box.fill(text);
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(box).toHaveValue("", { timeout: 15_000 });
}

// A guest's own comment: its delete dialog is read, then the comment is deleted, and the focus is
// on `heading`, the comments' heading, rather than lost to the document.
async function deleteOwnComment(page: Page, text: string, heading: Locator, where: string) {
  const item = page.getByRole("listitem").filter({ hasText: text });
  await item.getByRole("button", { name: /^Delete / }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoSeriousViolations(page, `${where}: the delete dialog`);
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete it" }).click();
  await expect(item).toHaveCount(0, { timeout: 15_000 });
  await expect(heading).toBeFocused();
}

// The host calls the event off from the editor's More.
async function cancel(hostPage: Page, manage: string) {
  await hostPage.goto(manage);
  await openMore(hostPage);
  await hostPage.getByRole("button", { name: "Cancel event" }).click();
  await hostPage.getByRole("button", { name: "Cancel the event" }).click();
  await expect(hostPage.getByText("Cancelled", { exact: true })).toBeVisible({ timeout: 15_000 });
}

// A garden at dusk, light enough that the text tone turns dark by itself.
async function photo() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600">
    <rect width="100%" height="100%" fill="#f3ead8"/>
    <circle cx="300" cy="400" r="160" fill="#f8c9a0"/><circle cx="900" cy="1100" r="220" fill="#e4ecd6"/>
  </svg>`;
  return { name: "garden.jpg", mimeType: "image/jpeg", buffer: await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer() };
}

test("the pages anyone can open: home, signing up and in, the legal pages, too fast, and not found", async ({ page }) => {
  test.slow();
  for (const [path, heading] of [
    ["/", "OpenInvites"],
    ["/sign-up", "Create your host account"],
    ["/sign-in", "Sign in"],
    ["/forgot-password", "Reset your password"],
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of use"],
    ["/too-fast", "You’re going too fast"],
    ["/e/abcdefghij", "Page not found"],
    ["/no-such-page", "Page not found"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSeriousViolations(page, path);
  }
});

// Home page, ticket 05: the home page as `app` draws it, Open and with no name set, under a light
// gallery poster and a dark one. Its other two states, before the first account and Invitation
// only, need an instance of their own: e2e/home-page.spec.ts checks them the same way.
for (const poster of ["Balloons", "Disco"] as const) {
  test(`the home page, with registration Open, under the ${poster} poster`, async ({ page }) => {
    await openHome(page, poster);
    await expect(page.getByRole("heading", { level: 1, name: "OpenInvites" })).toBeVisible();
    await expect(homeBar(page).getByRole("link")).toHaveText(["Create an account", "Sign in"]);
    await expectNoSeriousViolations(page, `the home page, Open, under ${poster}`);
  });
}

test("a host's own pages: the dashboard, the account page and its menu, New event, the share screen and the guest list", async ({ page, browser, request }) => {
  test.slow();
  await signUpVerified(page, request, "a11y-host");
  await page.goto("/dashboard");
  await expectNoSeriousViolations(page, "the dashboard, empty");
  // The frame of every signed-in page (dashboard, ticket 02): another host page on the host
  // ground, and the account menu open. Account's Backdrop card is on Automatic.
  await page.goto("/account");
  await expectNoSeriousViolations(page, "the account page");
  await openAccountMenu(page);
  await expectNoSeriousViolations(page, "the account menu, open");
  await page.keyboard.press("Escape");

  // New event as it stands before it opens the editor: it sends for its draft as soon as it is on
  // screen, and that post is held unanswered (M8 ticket 20).
  await page.route("**/events/new", async (route) => {
    if (route.request().method() !== "POST") await route.continue();
  });
  await page.goto("/events/new");
  await expect(page.getByText("Starting your invitation…")).toBeVisible();
  await expectNoSeriousViolations(page, "New event, starting the invitation");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  const link = await createDraft(page, EVENT);
  await publishInEditor(page);
  const manage = page.url();

  await page.goto("/dashboard");
  await expectNoSeriousViolations(page, "the dashboard, with an event");

  await page.goto(`${home(manage)}/invite`);
  await expect(page.getByRole("heading", { level: 1, name: "Invite people" })).toBeVisible();
  await expectNoSeriousViolations(page, "the share screen");

  // One guest answers, so the list has someone on it.
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(link);
  await guestPage.getByRole("button", { name: "Going" }).click();
  const sheet = guestPage.getByRole("dialog", { name: "Your RSVP" });
  await sheet.getByLabel("Your name").fill("Priya Nair");
  await sheet.getByRole("button", { name: "Continue" }).click();
  await sheet.getByRole("button", { name: "Continue" }).click();
  await sheet.getByLabel(/Any allergies/).fill("None");
  await sheet.getByRole("button", { name: "Send RSVP" }).click();
  await expect(sheet.getByText("You’re going!")).toBeVisible();
  await guest.close();

  await page.goto(home(manage));
  await expect(page.getByRole("region", { name: "Who is coming" })).toContainText("1 person expected");
  await expectNoSeriousViolations(page, "the Overview, one guest going");
  await page.goto(`${home(manage)}/settings`);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expectNoSeriousViolations(page, "Settings, every part folded");
  await page.goto(`${home(manage)}/people`);
  await expect(page.getByText("Priya Nair")).toBeVisible();
  await expectNoSeriousViolations(page, "the guest list");
  await openPerson(page, "Priya Nair");
  await expectNoSeriousViolations(page, "a guest's panel");
  await page.getByRole("button", { name: "Edit" }).click();
  await expectNoSeriousViolations(page, "the guest list, editing a guest");
});

// The editor (M4 ticket 05): a blank invitation, each of its sheets open, publishing refused, and
// published. Tests of their own, apart from the host's other pages above, as axe reads each sheet
// over the event page's fixed backdrop a view at a time, the Settings sheet alone up to 35 s beside
// another test (M8 tickets 21 and 23); one sheet a test, each with a host of its own, so that each
// stays well inside its time beside another test (review of M8 ticket 25).
test("the editor: a blank invitation, and publishing it refused", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "a11y-editor");
  await page.goto("/events/new");
  await expect(page.getByRole("textbox", { name: "Event title" })).toBeVisible({ timeout: 20_000 });
  await expectNoSeriousViolations(page, "the editor, a blank invitation");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Add a title first.")).toBeVisible();
  await expectNoSeriousViolations(page, "the editor, publishing refused");
});

const EDITOR_SHEETS: [name: string, opener: (page: Page) => Locator][] = [
  ["When", (page) => page.getByRole("button", { name: /^When:/ })],
  ["Where", (page) => page.getByRole("button", { name: /^Where:/ })],
  ["About", (page) => page.getByRole("button", { name: /^About:/ })],
  ["More", (page) => page.getByRole("button", { name: "More" })],
];

// What the sheet over the invitation held is now a page (event workspace spec): a draft's Settings,
// every part open and a question added, then the page that sets it up as it is published.
test("a draft's Settings, every part open, and the page that publishes it", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "a11y-draft-settings");
  await createDraft(page, EVENT);
  const settings = await openSettings(page);
  await settings.getByRole("button", { name: "Add a question" }).click();
  await expectNoSeriousViolations(page, "a draft's Settings, every part open");
  await page.goto(`${home(page)}/people`);
  await expectNoSeriousViolations(page, "a draft's People, nobody yet");
  await page.goto(`${home(page)}/publish`);
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeVisible();
  await expectNoSeriousViolations(page, "the page that sets an event up");
});

for (const [name, opener] of EDITOR_SHEETS) {
  test(`the editor's ${name} sheet, on a blank invitation`, async ({ page, request }) => {
    test.slow();
    await signUpVerified(page, request, `a11y-editor-${name.toLowerCase()}`);
    await page.goto("/events/new");
    await expect(page.getByRole("textbox", { name: "Event title" })).toBeVisible({ timeout: 20_000 });
    await opener(page).click();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await expectNoSeriousViolations(page, `the editor's ${name} sheet`);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name })).toBeHidden();
  });
}

test("the editor, published", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "a11y-editor-published");
  await createDraft(page, EVENT);
  await publishInEditor(page);
  await expectNoSeriousViolations(page, "the editor, published");
});

// M8 ticket 22: Account with its Backdrop card, a poster chosen and saved, so that the card's chosen
// state and the confirmation are read too.
test("the account page with the Backdrop card, a poster chosen", async ({ page, request }) => {
  await signUpVerified(page, request, "a11y-backdrop");
  await page.goto("/account");
  const card = page.locator("#backdrop");
  await card.getByText("Aurora", { exact: true }).click();
  await expect(card.getByRole("radio", { name: "Aurora", exact: true })).toBeChecked();
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByText("Backdrop saved.")).toBeVisible({ timeout: 15_000 });
  await expectNoSeriousViolations(page, "the account page, a backdrop chosen");
  // Account's two Saves, Display name's and the Backdrop card's, are told apart for a screen reader,
  // each described by its card's title (M8 ticket 23).
  const saves = page.getByRole("main").getByRole("button", { name: "Save", exact: true });
  await expect(saves).toHaveCount(2);
  await expect(saves.first()).toHaveAccessibleDescription("Display name");
  await expect(card.getByRole("button", { name: "Save", exact: true })).toHaveAccessibleDescription("Backdrop");
});

// The dashboard with an event on every shelf (dashboard, ticket 05): Next up with a reply to approve,
// Coming up, Drafts and Past, at the project's width.
test("the dashboard with an event on every shelf", async ({ browser, request }) => {
  test.slow();
  const host = await hostWithShelves(browser, request, "a11y-shelves");
  await expect(host.page.getByRole("region", { name: "Next up", exact: true }).getByText("1 to approve", { exact: true })).toBeVisible();
  await expectNoSeriousViolations(host.page, "the dashboard, every shelf");
  await host.context.close();
});

test("the instance settings page, and its Limits card refusing a value and with Keep forever ticked", async ({ page }) => {
  test.slow();
  await signIn(page, OPERATOR.email, PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await page.goto("/instance");
  await expect(page.getByRole("heading", { level: 1, name: "Site settings" })).toBeVisible();
  await expectNoSeriousViolations(page, "the instance settings page");

  // A value the server refuses, which the browser's own check would stop first; nothing is saved,
  // as every other spec shares this instance's limits.
  const limits = page.locator("form").filter({ has: page.getByLabel("Events per host") });
  await limits.evaluate((form) => form.setAttribute("novalidate", ""));
  await page.getByLabel("Replies per event").fill("0");
  await limits.getByRole("button", { name: "Save" }).click();
  await expect(limits.getByText("Enter a whole number from 1 to 100,000 for replies per event.")).toBeVisible();
  await expectNoSeriousViolations(page, "the Limits card, a value refused");
  // Ticked and not saved.
  await page.reload();
  await page.getByLabel("Keep forever").check();
  await expect(page.getByLabel("Keep events for")).toBeDisabled();
  await expectNoSeriousViolations(page, "the Limits card, Keep forever ticked");
});

// M8 ticket 23: Site settings with a confirmation open, Clear the album on the Storage card, not
// confirmed. A photo in an album of the test's own first, so that the card lists one to clear.
test("Site settings with a confirmation open: clearing one of the biggest albums, not confirmed", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-album", { title: "Ada’s picnic", start: "2026-01-10T19:00" });
  await host.page.goto(host.link);
  const album = host.page.locator('[data-slot="album"]');
  const photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#2f6b3a" } }).jpeg().toBuffer();
  await album.getByLabel(/^Add photos/).setInputFiles({ name: "one.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(album.getByRole("button", { name: /^Photo 1 by / })).toBeVisible({ timeout: 30_000 });
  await host.context.close();

  await signIn(page, OPERATOR.email, PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await page.goto("/instance");
  await page.locator("#storage").getByRole("button", { name: "Clear the album" }).first().click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Delete them" })).toBeVisible();
  await expectNoSeriousViolations(page, "Site settings, clearing an album to be confirmed");
  await dialog.getByRole("button", { name: "Never mind" }).click();
  await expect(dialog).toBeHidden();
});

// M8 ticket 23: the five pages where a host manages one event (ticket 21), on a gallery poster's
// picture rather than a colour, each wearing it.
test("an event's pages on a picture poster: its guest list, invites, share, hosts and announcements", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-event-pages", SIMPLE);
  await pickDesign(host.page, "Poster", "Poster", "Disco", "Gallery");
  const manage = host.page.url();
  for (const [path, heading] of [
    ["people", "People"],
    ["invite", "Invite people"],
    ["settings", "Settings"],
    ["hosts", "Hosts"],
    ["updates", "Updates"],
  ] as const) {
    await host.page.goto(`${home(manage)}/${path}`);
    await expect(host.page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(host.page.locator('[data-slot="backdrop"] [style*="disco-ball-copy"]')).toHaveCount(1);
    await expectNoSeriousViolations(host.page, `the event's ${path} page, on the Disco poster`);
  }
  await host.context.close();
});

// M8 ticket 23: the notice a guest meets on a link the host has reset (M8 ticket 18).
test("the page a link the host has reset leads to", async ({ page, browser, request }) => {
  const host = await createPublished(browser, request, "a11y-retired", SIMPLE);
  await host.page.goto(`${home(host.page.url())}/settings`);
  await host.page.getByRole("button", { name: "Reset the link" }).click();
  await host.page.getByRole("button", { name: "Reset it" }).click();
  await expect(host.page.getByText(host.link, { exact: true })).toHaveCount(0, { timeout: 15_000 });
  await page.goto(host.link);
  await expect(page.getByRole("heading", { level: 1, name: "This link is no longer valid" })).toBeVisible();
  await expectNoSeriousViolations(page, "a link the host has reset");
  await host.context.close();
});

// Bottom sheets over a live copy in the mobile project, side panels in the desktop one: each
// design sheet, and each of the Poster's tabs, in each text tone, a test each with an event of its
// own, so that each stays well inside its time beside another test (review of M8 ticket 25).
const DESIGN_SHEETS = [["Poster", "Gallery"], ["Poster", "Emoji"], ["Poster", "Colour"], ["Poster", "Upload"], ["Title"], ["Theme"], ["Effect"]] as const;

for (const tone of ["Light", "Dark"] as const) {
  for (const [sheet, tab] of DESIGN_SHEETS) {
    const where = `the ${sheet} sheet${tab ? `, ${tab}` : ""}, ${tone.toLowerCase()} tone`;
    test(`the editor's design sheets: ${where}`, async ({ browser, request }) => {
      test.slow();
      const host = await createPublished(browser, request, `a11y-drawer-${sheet}${tab ?? ""}-${tone}`.toLowerCase(), EVENT);
      await chooseTone(host.page, request, host.link, tone);
      await openDesign(host.page, sheet, tab);
      await expectNoSeriousViolations(host.page, where);
      await closeDesign(host.page, sheet);
      await host.context.close();
    });
  }
}

test("the event page with the host's picture as the poster, in both text tones, described", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const host = await createPublished(browser, request, "a11y-picture", EVENT);
  const drawer = host.page;
  const upload = await openDesign(host.page, "Poster", "Upload");
  await upload.getByLabel("Upload your photo or poster").setInputFiles(await photo());
  await expect(upload.getByLabel("Describe your picture")).toBeVisible({ timeout: 20_000 });
  await upload.getByLabel("Describe your picture").fill(ALT);
  await upload.getByLabel("Describe your picture").press("Enter");
  await expect.poll(() => guestHtml(request, host.link), { timeout: 15_000 }).toContain(ALT);
  await expectNoSeriousViolations(host.page, "the Poster sheet, with the host's picture");
  await closeDesign(host.page, "Poster");

  // The picture is the poster, light enough for dark text, and itself carries the description,
  // read once.
  await page.goto(host.link);
  await expect(page.locator("[data-tone]")).toHaveAttribute("data-tone", "dark");
  const poster = page.locator('[data-slot="poster-card"] img');
  await expect(poster).toHaveAccessibleName(ALT);
  await expect(page.getByRole("img", { name: ALT })).toHaveCount(1);
  await expectNoSeriousViolations(page, "the event page, poster mode, dark tone");

  await chooseTone(drawer, request, host.link, "Light");
  await page.reload();
  await expectNoSeriousViolations(page, "the event page, poster mode, light tone");

  await chooseTone(drawer, request, host.link, "Dark");
  await page.reload();

  await pickDesign(drawer, "Title", "Title placement", "On the poster");
  await expect.poll(() => guestHtml(request, host.link), { timeout: 15_000 }).toContain("--theme-title-scrim");
  await page.reload();
  await expectNoSeriousViolations(page, "the event page, poster mode, the title on the poster, dark tone");

  await host.context.close();
});

test("a draft, as a guest and as its host, and a cancelled event, in both text tones", async ({ page, browser, request }) => {
  test.slow();
  const context = await browser.newContext();
  const hostPage = await context.newPage();
  await signUpVerified(hostPage, request, "a11y-states");
  const link = await createDraft(hostPage, EVENT);
  const manage = hostPage.url();

  await page.goto(link);
  await expect(page.getByRole("heading", { level: 1, name: "This invitation isn’t ready yet" })).toBeVisible();
  await expectNoSeriousViolations(page, "a draft, as a guest sees it");
  // Only its host sees the draft's page, so its tone is set and read there.
  await hostPage.goto(link);
  await expectNoSeriousViolations(hostPage, "a draft, as its host sees it, light tone");
  await toEditor(hostPage);
  // Dark text is the Light page's.
  await pickDesign(hostPage, "Theme", "Page", "Light");
  await hostPage.goto(link);
  await expect(hostPage.locator("[data-tone]")).toHaveAttribute("data-tone", "dark");
  await expectNoSeriousViolations(hostPage, "a draft, as its host sees it, dark tone");

  await hostPage.goto(manage);
  await publishInEditor(hostPage);
  await openMore(hostPage);
  await hostPage.getByRole("button", { name: "Cancel event" }).click();
  await hostPage.getByRole("button", { name: "Cancel the event" }).click();
  await expect(hostPage.getByText("Cancelled", { exact: true })).toBeVisible();
  await page.goto(link);
  await expect(page.getByText("This event is cancelled")).toBeVisible();
  await expectNoSeriousViolations(page, "a cancelled event, dark tone");
  await hostPage.goto(link);
  await chooseTone(await openDrawer(hostPage), request, link, "Light");
  await page.reload();
  await expectNoSeriousViolations(page, "a cancelled event, light tone");

  await context.close();
});

// Every step of the RSVP flow, as a guest sees it, and the confirmation. `flow` is where the steps
// appear: the page itself inline, the sheet in the Sheet style.
async function everyStep(page: Page, flow: Locator | Page, where: string) {
  await expectNoSeriousViolations(page, `${where}: the RSVP buttons`);
  await page.getByRole("button", { name: "Going" }).click();
  await expect(flow.getByLabel("Your name")).toBeVisible();
  await expectNoSeriousViolations(page, `${where}: the name step`);
  await flow.getByLabel("Your name").fill("Priya Nair");
  await flow.getByRole("button", { name: "Continue" }).click();
  await flow.getByRole("radio", { name: "+1" }).click();
  await flow.getByLabel("Guest 1").fill("Arjun");
  await expectNoSeriousViolations(page, `${where}: the plus-ones step`);
  await flow.getByRole("button", { name: "Continue" }).click();
  await expect(flow.getByLabel(/Any allergies/)).toBeVisible();
  await expectNoSeriousViolations(page, `${where}: the questions step`);
  await flow.getByLabel(/Any allergies/).fill("None");
  await flow.getByRole("button", { name: "Send RSVP" }).click();
  await expect(flow.getByText("You’re going!")).toBeVisible();
  await expectNoSeriousViolations(page, `${where}: the confirmation`);
}

for (const style of ["Sheet"] as const) {
  test(`the RSVP flow in the ${style} style, every step and the confirmation, in both text tones`, async ({ browser, request }) => {
    // Ten pages to read, each a view at a time.
    test.setTimeout(180_000);
    const host = await createPublished(browser, request, `a11y-${style.toLowerCase()}`, { ...EVENT });
    await host.page.goto(host.link);
    const drawer = await openDrawer(host.page);
    for (const tone of ["Light", "Dark"] as const) {
      await chooseTone(drawer, request, host.link, tone);
      // A guest of their own for each tone, who has not answered yet.
      const guest = await browser.newContext();
      const page = await guest.newPage();
      await page.goto(host.link);
      const flow = page.getByRole("dialog", { name: "Your RSVP" });
      await everyStep(page, flow, `the ${style} RSVP flow, ${tone.toLowerCase()} tone`);
      await guest.close();
    }
    await host.context.close();
  });
}

// The Broadsheet layout (ticket 12): the event page with the host's announcement, every state of
// its ballot and the receipt, with the guest list and the comments open, and a guest's comment
// deleted, in both text tones; then a cancelled event.
test("the Broadsheet layout: the event page, its ballot and the receipt, the announcements and the comments, in both text tones, and cancelled", async ({
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  const host = await createPublished(browser, request, "a11y-broadsheet", { ...EVENT, layout: "Broadsheet" });
  const manage = host.page.url();
  await announce(host.page, manage, "The gate code is 1234.");
  await host.page.goto(host.link);
  await comment(host.page, "Doors open at seven.");
  const drawer = await openDrawer(host.page);
  for (const tone of ["Light", "Dark"] as const) {
    await chooseTone(drawer, request, host.link, tone);
    // A guest of their own for each tone, who has not answered yet.
    const guest = await browser.newContext();
    const page = await guest.newPage();
    await page.goto(host.link);
    const where = `the Broadsheet, ${tone.toLowerCase()} tone`;
    await expectNoSeriousViolations(page, `${where}: the page and the ballot`);
    await page.getByRole("radio", { name: "I’ll be there" }).check();
    await page.getByLabel("Your name").fill("Priya Nair");
    await page.getByRole("button", { name: "One guest more" }).click();
    await page.getByLabel("Guest 1").fill("Arjun");
    await page.getByRole("radio", { name: "Yes" }).check();
    // The required question is left, so the ballot says so.
    await page.getByRole("button", { name: "Post my reply" }).click();
    await expect(page.getByText("The host would like an answer to this one.")).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: the ballot filled in, with a refusal`);
    await page.getByLabel(/Any allergies/).fill("None");
    await page.getByRole("button", { name: "Post my reply" }).click();
    await expect(page.getByText("You’re going!")).toBeVisible();
    await expect(page.getByLabel("Add a comment")).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: the receipt, the guest list and the comments`);
    await comment(page, "See you there!");
    await deleteOwnComment(page, "See you there!", page.getByRole("heading", { name: "Comments" }), where);
    await guest.close();
  }

  await host.page.goto(manage);
  await openMore(host.page);
  await host.page.getByRole("button", { name: "Cancel event" }).click();
  await host.page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(host.page.getByText("Cancelled", { exact: true })).toBeVisible({ timeout: 15_000 });
  const visitor = await browser.newContext();
  const page = await visitor.newPage();
  await page.goto(host.link);
  await expect(page.getByText("This event is cancelled")).toBeVisible();
  await expectNoSeriousViolations(page, "the Broadsheet, a cancelled event, dark tone");
  await visitor.close();
  await host.context.close();
});

// The Thread layout (ticket 13): the event page with the host's announcement and every kind of
// turn of its conversation, then the done bubble with the guest list and the comments open, and a
// guest's comment deleted, in both text tones; then a cancelled event.
test("the Thread layout: the event page, each turn of the conversation and the done bubble, the announcements and the comments, in both text tones, and cancelled", async ({
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  const host = await createPublished(browser, request, "a11y-thread", { ...EVENT, layout: "Thread", email: "none" });
  const manage = host.page.url();
  await announce(host.page, manage, "The gate code is 1234.");
  await host.page.goto(host.link);
  await host.page.locator('[data-slot="comments"] summary').click();
  await comment(host.page, "Doors open at seven.");
  const drawer = await openDrawer(host.page);
  for (const tone of ["Light", "Dark"] as const) {
    await chooseTone(drawer, request, host.link, tone);
    // A guest of their own for each tone, who has not answered yet.
    const guest = await browser.newContext();
    const page = await guest.newPage();
    await page.goto(host.link);
    const where = `the Thread, ${tone.toLowerCase()} tone`;
    await expectNoSeriousViolations(page, `${where}: the page and the ask`);
    await page.getByRole("button", { name: "Going", exact: true }).click();
    await page.getByLabel("Your name").fill("Priya Nair");
    await expectNoSeriousViolations(page, `${where}: the name in the composer`);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("button", { name: "+1", exact: true })).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: the plus-one chips`);
    await page.getByRole("button", { name: "+1", exact: true }).click();
    await expect(page.getByLabel("Any allergies?")).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: a written answer in the composer`);
    await page.getByLabel("Any allergies?").fill("None");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("button", { name: "Yes", exact: true })).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: yes or no as chips, with Skip`);
    await page.getByRole("button", { name: "Yes", exact: true }).click();
    await expect(page.locator('[data-slot="done"]')).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-slot="comments"] summary').click();
    await expect(page.getByLabel("Add a comment")).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: the done bubble, who's coming and the comments`);
    await comment(page, "See you there!");
    await deleteOwnComment(page, "See you there!", page.locator('[data-slot="comments"] summary h2'), where);
    await guest.close();
  }

  await host.page.goto(manage);
  await openMore(host.page);
  await host.page.getByRole("button", { name: "Cancel event" }).click();
  await host.page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(host.page.getByText("Cancelled", { exact: true })).toBeVisible({ timeout: 15_000 });
  const visitor = await browser.newContext();
  const page = await visitor.newPage();
  await page.goto(host.link);
  await expect(page.getByText("This event is cancelled")).toBeVisible();
  await expectNoSeriousViolations(page, "the Thread, a cancelled event, dark tone");
  await visitor.close();
  await host.context.close();
});

// The Broadsheet and the Thread in the host's order (M8 ticket 27), as the sections spec arranges
// them: the Broadsheet with its Album moved above the comments, the Thread with its two
// announcements moved above the schedule; each read by a guest who has not replied.
test("the Broadsheet arranged, the Album above the comments", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-broadsheet-arranged", { ...EVENT, description: "Bring a jumper.", layout: "Broadsheet" });
  await setSchedule(host.page, [{ start: "20:00", title: "Cake" }]);
  await arrange(host.page, (sheet) => sheet.getByRole("button", { name: "Move Album up" }).click());
  const guest = await browser.newContext();
  const page = await guest.newPage();
  await page.goto(host.link);
  await expect(page.locator('[data-section="album"] + [data-section="comments"]')).toBeVisible();
  await expectNoSeriousViolations(page, "the Broadsheet, arranged");
  await guest.close();
  await host.context.close();
});

test("the Thread arranged, its announcements above the schedule", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-thread-arranged", { ...EVENT, description: "Bring a jumper.", layout: "Thread" });
  const manage = host.page.url();
  await setSchedule(host.page, [{ start: "20:00", title: "Cake" }]);
  await announce(host.page, manage, "The gate code is 1234.");
  await announce(host.page, manage, "Parking is on Mill Lane.");
  await host.page.goto(manage);
  await arrange(host.page, async (sheet) => {
    const up = sheet.getByRole("button", { name: "Move Announcements up" });
    // Each saved before the next, so that the guest below finds all three.
    for (const place of [5, 4, 3]) {
      await savedAfter(host.page, () => up.click());
      await expect(sheet.locator('[aria-live="polite"]')).toHaveText(`Announcements, ${place} of 9`);
    }
  });
  const guest = await browser.newContext();
  const page = await guest.newPage();
  await page.goto(host.link);
  await expect(page.locator('[data-slot="announcement"] + [data-slot="announcement"] + [data-section="schedule"]')).toBeVisible();
  await expectNoSeriousViolations(page, "the Thread, arranged");
  await guest.close();
  await host.context.close();
});

// A collapsed section in each layout (M8 ticket 28): the schedule, folded away, then opened by a
// guest who has not replied. A test for each layout.
for (const layout of ["Poster", "Broadsheet", "Thread"] as const) {
  test(`the ${layout} with a collapsed section, closed and opened`, async ({ browser, request }) => {
    test.slow();
    const host = await createPublished(browser, request, `a11y-collapsed-${layout.toLowerCase()}`, { ...EVENT, layout: layout === "Poster" ? undefined : layout });
    await setSchedule(host.page, [{ start: "20:00", title: "Cake" }]);
    await arrange(host.page, async (sheet) => {
      await sheet.getByRole("button", { name: "Options for Schedule" }).click();
      await sheet.getByRole("switch", { name: "Collapsed" }).click();
    });
    const guest = await browser.newContext();
    const page = await guest.newPage();
    await page.goto(host.link);
    const schedule = page.locator('details[data-slot="schedule"]');
    await expect(schedule.locator('summary [data-slot="section-count"]')).toHaveText("1 item");
    await expectNoSeriousViolations(page, `the ${layout}, the schedule collapsed`);
    await schedule.locator("summary").click();
    await expect(schedule).toContainText("Cake");
    await expectNoSeriousViolations(page, `the ${layout}, the collapsed schedule opened`);
    await guest.close();
    await host.context.close();
  });
}

// A guest's page with a Note and Links in each layout (M8 ticket 29), one link with no label of its
// own, as a guest reads them who has not replied. A test for each layout.
for (const layout of ["Poster", "Broadsheet", "Thread"] as const) {
  test(`the ${layout} with a Note and Links`, async ({ browser, request }) => {
    test.slow();
    const host = await createPublished(browser, request, `a11y-note-links-${layout.toLowerCase()}`, { ...EVENT, layout: layout === "Poster" ? undefined : layout });
    await writeNote(host.page, await addSection(host.page, "Dress code"), "Cocktail attire, ", "velvet");
    await host.page.keyboard.press("Escape");
    const links = await addSection(host.page, "Registry");
    await writeLink(host.page, links, 1, "Our list", "https://www.example.com/registry");
    await writeLink(host.page, links, 2, "", "example.org/songs");
    await closeSheets(host.page);
    const guest = await browser.newContext();
    const page = await guest.newPage();
    await page.goto(host.link);
    await expect(page.locator('[data-slot="note"] strong')).toHaveText("velvet");
    await expect(page.locator('[data-slot="links"]').getByRole("link")).toHaveCount(2);
    await expectNoSeriousViolations(page, `the ${layout}, a Note and Links`);
    await guest.close();
    await host.context.close();
  });
}

// A page arranged through every part of Arrange (M8 ticket 31), in each layout: the Album above
// the Comments, the Comments renamed and collapsed, the Countdown on, a Note with a link and Links of
// two. Read by a guest who has replied, so the Comments are hers to open (locked, they would be
// drawn open): folded, then opened. She replies on the Poster, before the layout is chosen. A test
// for each layout, two reads each.
for (const layout of ["Poster", "Broadsheet", "Thread"] as const) {
  test(`the ${layout} arranged in every way, its renamed Comments collapsed and then opened`, async ({ browser, request }) => {
    test.slow();
    const host = await createPublished(browser, request, `a11y-arranged-${layout.toLowerCase()}`, SIMPLE);
    const guest = await newGuest(browser);
    await replyGoing(guest, "Poster", host.link, "Priya Nair");
    await expect(guest.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
    await arrangeWholePage(host.page, "Comments");
    if (layout !== "Poster") await chooseLayout(host.page, host.link, layout);

    await guest.goto(host.link);
    await expect(guest.locator("[data-layout]")).toHaveAttribute("data-layout", layout.toLowerCase());
    const order = await sectionOrder(guest);
    expect(order.indexOf("album"), "the Album above the Comments").toBeLessThan(order.indexOf("comments"));
    await expect(guest.locator('[data-section="countdown"]')).toBeVisible();
    await expect(guest.locator('[data-slot="note"]').getByRole("link", { name: new RegExp(`^${NOTE_LINK.words}`) })).toBeVisible();
    await expect(guest.locator('[data-slot="links"]').getByRole("link")).toHaveCount(2);
    const comments = guest.locator('details[data-slot="comments"]');
    await expect(comments.locator("summary").getByRole("heading", { name: "Guestbook" })).toBeVisible();
    await expect(comments).not.toHaveAttribute("open");
    await expectNoSeriousViolations(guest, `the ${layout} arranged, the Guestbook collapsed`);
    await comments.locator("summary").click();
    await expect(comments).toHaveAttribute("open", "");
    await expect(comments.getByLabel("Add a comment")).toBeVisible();
    await expectNoSeriousViolations(guest, `the ${layout} arranged, the Guestbook opened`);
    await Promise.all([guest.context().close(), host.context.close()]);
  });
}

// The editor's Arrange sheet open on the row with every field (M8 ticket 31): Who's coming, its
// switch, who sees it, its heading, Collapsed and its styles; with Add a section at the sheet's foot.
test("the editor's Arrange sheet open on Who's coming, with every field, and Add a section", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-arrange-every-field", SIMPLE);
  const sheet = await openArrange(host.page);
  await openRow(sheet, "Who’s coming");
  await expect(sheet.getByRole("switch", { name: "Who’s coming" })).toBeChecked();
  await expect(sheet.getByRole("radiogroup", { name: "Who sees it" })).toBeVisible();
  await expect(sheet.getByRole("textbox", { name: "Heading" })).toBeVisible();
  await expect(sheet.getByRole("switch", { name: "Collapsed" })).toBeVisible();
  await expect(sheet.getByRole("radiogroup", { name: "Style" })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Add a section" })).toBeVisible();
  await expectNoSeriousViolations(host.page, "the Arrange sheet, Who’s coming open");
  await host.context.close();
});

// The Note's sheet and the Links' sheet over the editor, each written in (M8 ticket 31).
test("the editor's Note sheet and Links sheet, each written in", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-note-links-sheets", SIMPLE);
  const note = await addSection(host.page, "Dress code");
  await writeNote(host.page, note, "Cocktail attire, ", "velvet");
  await expectNoSeriousViolations(host.page, "the Note sheet");
  await host.page.keyboard.press("Escape");
  const links = await addSection(host.page, "Registry");
  await writeLink(host.page, links, 1, "Our list", "https://www.example.com/registry");
  await writeLink(host.page, links, 2, "Songs", "https://example.org/songs");
  await expectNoSeriousViolations(host.page, "the Links sheet, two links");
  await host.context.close();
});

// The comments on the Poster (ticket 06), with the host's announcement above them: locked for a
// guest who has not replied, open with the form once they have, a guest's own deleted, and on a
// cancelled event, which keeps them and takes no more. A test for each text tone.
for (const tone of ["Light", "Dark"] as const) {
  test(`the Poster's comments, locked, open, deleting one, and cancelled, with the host's announcement, in the ${tone.toLowerCase()} tone`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000);
    const host = await createPublished(browser, request, `a11y-comments-${tone.toLowerCase()}`, SIMPLE);
    const manage = host.page.url();
    await host.page.goto(host.link);
    await chooseTone(await openDrawer(host.page), request, host.link, tone);
    await announce(host.page, manage, "The gate code is 1234.");
    await host.page.goto(host.link);
    await comment(host.page, "Doors open at seven.");
    const where = `the Poster's comments, ${tone.toLowerCase()} tone`;

    const guest = await browser.newContext();
    const page = await guest.newPage();
    await page.goto(host.link);
    await expect(page.getByText("Reply to join the conversation")).toBeVisible();
    await expectNoSeriousViolations(page, `${where}: locked, under the host's announcement`);

    await page.getByRole("button", { name: "Going" }).click();
    await page.getByLabel("Your name").fill("Priya Nair");
    await page.getByRole("button", { name: "Send RSVP" }).click();
    await expect(page.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
    await closeReply(page);
    await comment(page, "See you there!");
    await expectNoSeriousViolations(page, `${where}: open, with the host's comment, the guest's and the form`);
    await deleteOwnComment(page, "See you there!", page.getByRole("heading", { name: "Comments" }), where);

    await cancel(host.page, manage);
    await page.reload();
    await expect(page.getByText("This event is cancelled")).toBeVisible();
    await expect(page.getByLabel("Add a comment")).toHaveCount(0);
    await expectNoSeriousViolations(page, `${where}: a cancelled event's, without the form`);
    await guest.close();
    await host.context.close();
  });
}

// The announcements page (ticket 03): empty, its form filled with "Send a reminder now", an
// announcement posted, and its delete dialog. Without mail its boxes are disabled, but the
// instance without mail (`app-no-mail`) is the fresh instance registration-without-mail.spec.ts
// signs its first operator up on, so no host is made there.
test("the announcements page: empty, a reminder drafted, an announcement posted, and its delete dialog", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-announcements", SIMPLE);
  const page = host.page;
  const manage = page.url();
  await page.goto(`${home(manage)}/updates`);
  await expect(page.getByRole("heading", { level: 1, name: "Updates" })).toBeVisible();
  await expectNoSeriousViolations(page, "the announcements page, none posted");

  await page.getByRole("button", { name: "Send a reminder now" }).click();
  await expect(page.getByLabel("Message")).toHaveValue(/A reminder: Ada’s birthday is coming up\./);
  await expectNoSeriousViolations(page, "the announcements page, a reminder drafted");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByLabel("Message")).toHaveValue("", { timeout: 15_000 });
  await expect(page.getByRole("status")).toBeVisible();
  await expectNoSeriousViolations(page, "the announcements page, one posted");

  await page.getByRole("button", { name: /^Delete the update from / }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoSeriousViolations(page, "the announcements page, the delete dialog");
  await host.context.close();
});

// Co-hosts (ticket 05): the hosts page as the owner, alone, with a co-host link made, and with a
// co-host and a link waiting, and its remove dialog; the co-host link page signed out, as the
// owner, to a host about to accept, and once used; and the co-host's own hosts page, manage page
// and dashboard.
test("the hosts page and the co-host link page, as the owner, a co-host, a signed-out visitor and a host accepting", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const owner = await createPublished(browser, request, "a11y-owner", SIMPLE);
  const manage = owner.page.url();
  await owner.page.goto(`${home(manage)}/hosts`);
  await expect(owner.page.getByRole("heading", { level: 1, name: "Hosts" })).toBeVisible();
  await expectNoSeriousViolations(owner.page, "the hosts page, the owner alone");
  await owner.page.getByRole("button", { name: "Make a co-host link" }).click();
  const made = owner.page.getByRole("textbox", { name: "Co-host link" });
  await expect(made).toBeVisible({ timeout: 15_000 });
  await expectNoSeriousViolations(owner.page, "the hosts page, a co-host link made");
  const link = await made.inputValue();

  const visitor = await browser.newContext();
  const visitorPage = await visitor.newPage();
  await visitorPage.goto(link);
  await expect(visitorPage.getByRole("link", { name: "Sign in to accept this co-host link" })).toBeVisible();
  await expectNoSeriousViolations(visitorPage, "the co-host link page, signed out");

  await owner.page.goto(link);
  await expect(owner.page.getByText("This is your own event.")).toBeVisible();
  await expectNoSeriousViolations(owner.page, "the co-host link page, the owner's own");

  const coHostContext = await browser.newContext();
  const coHost = await coHostContext.newPage();
  await signUpVerified(coHost, request, "a11y-co-host");
  await coHost.goto(link);
  await expect(coHost.getByRole("button", { name: "Accept" })).toBeVisible();
  await expectNoSeriousViolations(coHost, "the co-host link page, a host about to accept");
  await coHost.getByRole("button", { name: "Accept" }).click();
  await expect(coHost).toHaveURL(home(manage), { timeout: 15_000 });
  await expectNoSeriousViolations(coHost, "the Overview, as a co-host");
  await coHost.goto("/dashboard");
  await expectNoSeriousViolations(coHost, "the dashboard, with a co-hosted event");
  await coHost.goto(`${home(manage)}/hosts`);
  await expect(coHost.getByRole("button", { name: "Leave this event" })).toBeVisible();
  await expectNoSeriousViolations(coHost, "the hosts page, as a co-host");

  await visitorPage.reload();
  await expect(visitorPage.getByText("This co-host link has already been used. Ask the host for a new one.")).toBeVisible();
  await expectNoSeriousViolations(visitorPage, "the co-host link page, used");

  await owner.page.goto(`${home(manage)}/hosts`);
  await owner.page.getByRole("button", { name: "Make a co-host link" }).click();
  await expect(owner.page.getByRole("textbox", { name: "Co-host link" })).toBeVisible({ timeout: 15_000 });
  await owner.page.reload();
  await expect(owner.page.getByRole("button", { name: "Revoke" })).toBeVisible();
  await expectNoSeriousViolations(owner.page, "the hosts page, a co-host and a link waiting");
  await owner.page.getByRole("button", { name: "Remove" }).click();
  await expect(owner.page.getByRole("alertdialog")).toBeVisible();
  await expectNoSeriousViolations(owner.page, "the hosts page, the remove dialog");

  for (const context of [visitor, coHostContext, owner.context]) await context.close();
});

// The stop-email page (ticket 02), from the link in a guest's email: with the email on file, once
// stopped, and opened again with nothing to stop.
test("the stop-email page, with an email on file, once stopped, and with nothing to stop", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-stop", { ...SIMPLE, askEmail: true });
  const email = newHost("a11y-stop-guest").email;
  const guest = await browser.newContext();
  const page = await guest.newPage();
  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText(`We’ll reach you at ${email}.`)).toBeVisible({ timeout: 15_000 });

  // Cancelling sends the guest the first email about the event, which carries the link.
  await cancel(host.page, host.page.url());
  const stop = (await latestMailTo(request, email)).match(/https?:\/\/\S+\/m\/[A-Za-z0-9]{24}/)![0];
  await page.goto(stop);
  await expect(page.getByRole("button", { name: "Stop emails about this event" })).toBeVisible();
  await expectNoSeriousViolations(page, "the stop-email page");
  await page.getByRole("button", { name: "Stop emails about this event" }).click();
  await expect(page.getByText("Done. You will get no more email about Ada’s birthday.")).toBeVisible({ timeout: 15_000 });
  await expectNoSeriousViolations(page, "the stop-email page, stopped");
  await page.reload();
  await expect(page.getByText("No email is on file for this event.")).toBeVisible();
  await expectNoSeriousViolations(page, "the stop-email page, nothing to stop");
  await guest.close();
  await host.context.close();
});

// The sign-in link form (ticket 07) once it has sent a link, and the sign-in page a link that has
// expired leads to. The form itself is read with the sign-in page, above.
test("the sign-in link form, sent, and the sign-in page after a link that has expired", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email for the sign-in link").fill(newHost("a11y-link").email);
  await page.getByRole("button", { name: "Send me the link" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists here, we sent a sign-in link to");
  await expectNoSeriousViolations(page, "the sign-in page, a sign-in link sent");
  await page.goto("/sign-in?linkError=1");
  await expect(page.getByText("That sign-in link has expired or was already used.")).toBeVisible();
  await expectNoSeriousViolations(page, "the sign-in page, a sign-in link expired");
});

// M3 (ticket 11): what M3 added, in every layout it shows in. Each guest is on a device of their
// own, reaching the instance from an address of their own, so that the replies of several guests in
// one test never share the RSVP rate limit.
const LAYOUTS = ["Poster", "Broadsheet", "Thread"] as const;
type Layout = (typeof LAYOUTS)[number];

// An event a guest answers with their name alone, in the layout; the Poster's inline.
const inLayout = (layout: Layout): DraftFields => (layout === "Poster" ? SIMPLE : { ...SIMPLE, layout });

async function newGuest(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } });
  return context.newPage();
}

// A Going reply in the layout, with the email when one is given, sent.
async function replyGoing(page: Page, layout: Layout, link: string, name: string, email?: string) {
  await page.goto(link);
  if (layout === "Broadsheet") {
    await page.getByRole("radio", { name: "I’ll be there", exact: true }).check();
    await page.getByLabel("Your name").fill(name);
    if (email) await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Post my reply" }).click();
  } else if (layout === "Thread") {
    await page.getByRole("button", { name: "Going", exact: true }).click();
    await page.getByLabel("Your name").fill(name);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    if (email) {
      await page.getByLabel("Email").fill(email);
      await page.getByRole("button", { name: "Send", exact: true }).click();
    }
  } else {
    await page.getByRole("button", { name: "Going", exact: true }).click();
    await page.getByLabel("Your name").fill(name);
    if (email) await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send RSVP" }).click();
  }
}

// How a guest's reply stands, as the layout says it: the heading of the Poster's confirmation and
// of the Broadsheet's receipt, or the Thread's done bubble, in its own voice and by first name.
function standing(page: Page, layout: Layout, first: string, as: "pending" | "waitlisted" | "declined") {
  if (layout !== "Thread") {
    const heading = { pending: "Your reply is waiting for the host’s approval.", waitlisted: "You’re on the waitlist, number 1.", declined: "The host wasn’t able to accept your reply." };
    return page.getByRole("heading", { name: heading[as] });
  }
  const line = {
    pending: `Thanks, ${first}! I’ll check with the host and let you know.`,
    waitlisted: `The party’s full right now, ${first}, but you’re number 1 on the waitlist.`,
    declined: "The host wasn’t able to accept your reply.",
  };
  return page.locator('[data-slot="done"]').filter({ hasText: line[as] });
}

// The code step (ticket 05) in each layout, on an event that proves the guest's email: as it opens,
// and with a wrong code refused.
for (const layout of LAYOUTS) {
  test(`the code step on the ${layout}, as it opens and with a wrong code refused`, async ({ browser, request }) => {
    test.slow();
    const host = await createPublished(browser, request, `a11y-code-${layout.toLowerCase()}`, { ...inLayout(layout), email: "optional", verifyEmail: true });
    const email = newHost("a11y-code-guest").email;
    const page = await newGuest(browser);
    await replyGoing(page, layout, host.link, "Priya Nair", email);
    const code = page.getByLabel("Code");
    await expect(code).toBeFocused({ timeout: 15_000 });
    // "Send it again" waits, unavailable but in the tab order, and the code step's polite region
    // has said once how long for (ticket 12).
    await expect(page.getByRole("button", { name: "Send it again", exact: true })).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator('[aria-live="polite"]').filter({ hasText: "You can send another code in 30 seconds." })).toHaveCount(1);
    await expectNoSeriousViolations(page, `the ${layout}'s code step`);

    const sent = (await latestMailTo(request, email)).match(/^([0-9]{6})\r?$/m)![1];
    await code.fill(String((Number(sent) + 1) % 1_000_000).padStart(6, "0"));
    await page.getByRole("button", { name: layout === "Thread" ? "Send" : "Confirm", exact: true }).click();
    await expect(page.getByText("That code isn’t right. 4 tries left.")).toBeVisible({ timeout: 15_000 });
    await expectNoSeriousViolations(page, `the ${layout}'s code step, a wrong code refused`);
    await page.context().close();
    await host.context.close();
  });
}

// Ticket 12 (after 0.4, review): the Poster's code step while "Send it again" waits, and once it
// may be pressed. The button says it is unavailable (aria-disabled, which keeps it in the tab
// order: e2e/keyboard.spec.ts tabs to it). The seconds tick on it, outside any live region, so a
// guest typing the code is not interrupted every second; the code step's polite region speaks as
// the wait starts and as it ends, and keeps still in between.
test("the code step on the Poster with the resend countdown running, and once it has run out", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-resend", { ...inLayout("Poster"), email: "optional", verifyEmail: true });
  const page = await newGuest(browser);
  await replyGoing(page, "Poster", host.link, "Priya Nair", newHost("a11y-resend-guest").email);
  await expect(page.getByLabel("Code")).toBeFocused({ timeout: 15_000 });
  const again = page.getByRole("button", { name: "Send it again", exact: true });
  const said = page.locator('[aria-live="polite"]').filter({ hasText: /^You can send/ });
  await expect(again).toHaveAttribute("aria-disabled", "true");
  await expect(said).toHaveText("You can send another code in 30 seconds.");
  await expect(page.locator("[aria-live]").filter({ hasText: /Send it again in/ })).toHaveCount(0);
  await expectNoSeriousViolations(page, "the Poster's code step, the resend countdown running");

  // A second later the button reads one less, and the region has not spoken again.
  await expect(again).not.toHaveText("Send it again in 30s");
  await expect(said).toHaveText("You can send another code in 30 seconds.");
  // The thirty seconds run out, as the email-code spec waits for them, and the region says so.
  await expect(again).toHaveText("Send it again", { timeout: 40_000 });
  await expect(again).toHaveAttribute("aria-disabled", "false");
  await expect(said).toHaveText("You can send it again now.");
  await page.context().close();
  await host.context.close();
});

// Ticket 12 (after 0.4): a host who asks for a phone number, optionally, is given one by a guest on
// the Poster, and the host's guest list shows it; both pages are read.
test("the Poster asking for a phone number, the confirmation that shows it, and the host's guest list with it", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-phone", { ...inLayout("Poster"), phone: "optional" });
  const page = await newGuest(browser);
  await page.goto(host.link);
  await page.getByRole("button", { name: "Going", exact: true }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByLabel("Phone number").fill("(02) 555-1234");
  await expect(page.getByText("Optional. Only the hosts see it.", { exact: true })).toBeVisible();
  await expectNoSeriousViolations(page, "the Poster's name step, with the phone number asked for");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("Phone: (02) 555-1234", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expectNoSeriousViolations(page, "the Poster's confirmation, with the phone number");

  const panel = await openPerson(host.page, "Priya Nair", "going");
  await expect(panel.getByText("(02) 555-1234", { exact: true })).toBeVisible();
  await expectNoSeriousViolations(host.page, "the host's guest list, a guest's phone number shown");
  await page.context().close();
  await host.context.close();
});

// Capacity and approval (tickets 06 and 07) in each layout: the event full, as a guest whose reply
// will wait for the host finds it; the reply waiting; approved onto the waitlist; declined. And the
// host's guest list with its sections, before and after the host decides.
for (const layout of LAYOUTS) {
  test(`the ${layout} full, and its confirmations waiting for approval, on the waitlist and declined, with the guest list's sections`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const host = await createPublished(browser, request, `a11y-standing-${layout.toLowerCase()}`, { ...inLayout(layout), email: "none", capacity: "1", approval: true });
    // The host's word on a reply waiting for it, and where it leaves them.
    const decide = async (name: string, button: "Approve" | "Decline", lands: string) => {
      const panel = await openPerson(host.page, name, "pending");
      await panel.getByRole("button", { name: button }).click();
      await expect(panel.locator("h2 + p")).toContainText(lands, { timeout: 15_000 });
    };
    const [arjun, bea, chen] = [await newGuest(browser), await newGuest(browser), await newGuest(browser)];
    const where = `the ${layout}`;

    // Arjun takes the one place once the host approves him.
    await replyGoing(arjun, layout, host.link, "Arjun Rao");
    await expect(standing(arjun, layout, "Arjun", "pending")).toBeVisible({ timeout: 15_000 });
    await decide("Arjun Rao", "Approve", "Going");

    // Bea finds the event full, then waits for the host; so does Chen.
    await bea.goto(host.link);
    await expect(bea.getByText("This event is full. A Going reply joins the waitlist once the host approves it.")).toBeVisible();
    await expectNoSeriousViolations(bea, `${where}, full, to a guest whose reply waits for the host`);
    await replyGoing(bea, layout, host.link, "Bea Lim");
    await expect(standing(bea, layout, "Bea", "pending")).toBeVisible({ timeout: 15_000 });
    await expectNoSeriousViolations(bea, `${where}: a reply waiting for the host's approval`);
    await replyGoing(chen, layout, host.link, "Chen Wei");
    await expect(standing(chen, layout, "Chen", "pending")).toBeVisible({ timeout: 15_000 });

    await host.page.goto(`${home(host.page)}/people?show=pending`);
    await expect(host.page.getByRole("button", { name: "Approve all 2" })).toBeVisible();
    await expectNoSeriousViolations(host.page, `${where}'s guest list, two replies waiting for approval`);

    // Approved, Bea waits for a place; Chen is declined.
    await decide("Bea Lim", "Approve", "Waitlist");
    await decide("Chen Wei", "Decline", "Declined");
    await host.page.goto(`${home(host.page)}/people`);
    await expectNoSeriousViolations(host.page, `${where}'s guest list, with the waitlist and a reply declined`);
    await bea.reload();
    if (layout === "Poster") await openMyReply(bea);
    await expect(standing(bea, layout, "Bea", "waitlisted")).toBeVisible();
    await expectNoSeriousViolations(bea, `${where}: on the waitlist`);
    await chen.reload();
    if (layout === "Poster") await openMyReply(chen);
    await expect(standing(chen, layout, "Chen", "declined")).toBeVisible();
    await expectNoSeriousViolations(chen, `${where}: declined`);

    for (const page of [arjun, bea, chen]) await page.context().close();
    await host.context.close();
  });
}

// Personal invite links (ticket 08): Invite people with none made, an invite refused and one made;
// and the panel of the person invited, with their link to copy, its invitation sent, and its delete
// dialog.
test("inviting people: none made, one refused, one made, then the panel of the person invited and its delete dialog", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-invites", { ...SIMPLE, askEmail: true });
  const page = host.page;
  const manage = page.url();
  await page.goto(`${home(manage)}/invite`);
  await expect(page.getByRole("heading", { level: 1, name: "Invite people" })).toBeVisible();
  await expectNoSeriousViolations(page, "the invites page, none made");

  await page.getByLabel("Name", { exact: true }).fill("Mei Lin");
  await page.getByLabel("Email", { exact: true }).fill("not an address");
  await page.getByRole("button", { name: "Make link" }).click();
  await expect(page.getByText("That does not look like an email address.")).toBeVisible({ timeout: 15_000 });
  await expectNoSeriousViolations(page, "the invites page, an invite refused");
  await page.getByLabel("Email", { exact: true }).fill(newHost("a11y-invitee").email);
  await page.getByRole("button", { name: "Make link" }).click();
  await expect(page.getByRole("status")).toHaveText("Made a link for Mei Lin.", { timeout: 15_000 });
  await expectNoSeriousViolations(page, "the invites page, one made");
  await page.goto(`${home(manage)}/people?show=noReply`);
  await expect(page.getByRole("button", { name: "Send to everyone not yet sent (1)" })).toBeVisible();
  await expectNoSeriousViolations(page, "the people who have not replied");
  await openPerson(page, "Mei Lin");
  await expectNoSeriousViolations(page, "someone invited, with their link to copy");
  // Its invitation emailed (M6 ticket 06): Sent, Send again, and what happened said in their panel.
  await page.getByRole("button", { name: "Send the invitation to Mei Lin", exact: true }).click();
  await expect(page.getByText("Invitation sent to Mei Lin.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Send the invitation to Mei Lin again" })).toBeVisible();
  await expectNoSeriousViolations(page, "the invites page, an invitation sent");

  await page.getByRole("button", { name: "Delete the invite for Mei Lin" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoSeriousViolations(page, "the invites page, the delete dialog");
  await page.getByRole("alertdialog").getByRole("button", { name: "Never mind" }).click();
  await host.context.close();
});

// Reports (ticket 02): the report form, with a reason refused and once sent, and the operator's
// reports page.
test("the report form, a reason refused and a report sent, and the reports page", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "a11y-report", SIMPLE);
  await page.goto(host.link);
  await page.getByRole("contentinfo").getByRole("link", { name: "Report this event" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Report Ada’s birthday" })).toBeVisible();
  await expectNoSeriousViolations(page, "the report form");
  const reason = page.getByLabel("What’s wrong with this page?");
  await reason.fill("Too short.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Tell us a little more: at least 20 characters.")).toBeVisible();
  await expectNoSeriousViolations(page, "the report form, a reason refused");
  const words = `This page is not what it says it is (a11y ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}).`;
  await reason.fill(words);
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thank you. Your report has reached whoever runs this site.")).toBeVisible({ timeout: 15_000 });
  await expectNoSeriousViolations(page, "the report form, sent");

  const operator = await browser.newContext();
  const operatorPage = await operator.newPage();
  await signIn(operatorPage, OPERATOR.email, PASSWORD);
  await expect(operatorPage).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await operatorPage.goto("/instance/reports");
  await expect(operatorPage.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  await expect(operatorPage.getByRole("listitem").filter({ hasText: words })).toBeVisible();
  await expectNoSeriousViolations(operatorPage, "the reports page");
  // Its delete dialog is the one the invites page's is (read above): over a page as long as every
  // run's reports make this one, read a view at a time under the dialog, it would take minutes.
  await operator.close();
  await host.context.close();
});

// The bot check (ticket 09) on `app-social`, which runs with Cloudflare's always-pass test keys:
// the sign-up page with the widget, once it has passed. Its controls are Cloudflare's, in a frame
// of its own; the group around it and its name are the app's.
test.describe("on an instance whose operator has set Turnstile's keys", () => {
  test.use({ baseURL: "http://localhost:3001" });

  test("the sign-up page with the bot check, passed", async ({ page }) => {
    await page.goto("/sign-up");
    await expect(page.getByRole("group", { name: "Bot check" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 15_000 });
    await expectNoSeriousViolations(page, "the sign-up page, with the bot check");
  });
});
