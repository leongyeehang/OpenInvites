import { expect, type APIRequestContext, type Browser, type Locator, type Page } from "@playwright/test";
import { signUpVerified } from "./hosts";

export type QuestionFields = {
  prompt: string;
  type?: "text" | "choice" | "multiple" | "yesNo";
  required?: boolean;
  choices?: string;
};

export type DraftFields = {
  title: string;
  start: string;
  end?: string;
  // The When sheet's zone; Asia/Singapore when left out.
  timeZone?: string;
  location?: string;
  description?: string;
  plusOnes?: string;
  requirePlusOneNames?: boolean;
  // The Guests group's Capacity; no capacity when left out.
  capacity?: string;
  // The Guests group's "Approve each guest before they’re on the list"; off when left out.
  approval?: boolean;
  // Email "Optional", as a new event has it: said where a test turns on the guest giving one.
  askEmail?: boolean;
  // The Contact details choices. A new event asks for an email as optional, and for no phone number,
  // when left out.
  email?: "none" | "optional" | "required";
  phone?: "optional" | "required";
  // "Check the email with a code", which the form offers once it asks for an email.
  verifyEmail?: boolean;
  // Reminders are on for a new event; false turns them off.
  reminders?: boolean;
  questions?: QuestionFields[];
  // A theme knob rather than a field of the form: createPublished sets it in the Theme sheet.
  layout?: "Broadsheet" | "Thread";
};

// The event form's approval setting, in its Guests group.
export const APPROVAL = "Approve each guest before they’re on the list";

// Fills the questions editor, on the Settings page, which saves the list as it changes.
export async function addQuestions(page: Page, questions: QuestionFields[]) {
  for (const [index, question] of questions.entries()) {
    await page.getByRole("button", { name: "Add a question" }).click();
    const row = page.locator("form ol > li").nth(index);
    await page.getByLabel(`Question ${index + 1}`, { exact: true }).fill(question.prompt);
    if (question.type) await page.getByLabel(`Question ${index + 1} type`).selectOption(question.type);
    if (question.required) await row.getByRole("checkbox").check();
    if (question.choices) await page.getByLabel(`Question ${index + 1} choices`).fill(question.choices);
  }
}

// The editor (M4 ticket 05): a new event opens as its invitation at /events/<id>/edit, edited in place.
// Each piece is saved as it is made; the top bar's status counts the saves that came back saved,
// so a step waits for its own save rather than an earlier one's "Saved".
export const saveStatus = (page: Page) => page.locator('[data-slot="save-status"]');
const savesSoFar = (page: Page) => saveStatus(page).evaluateAll((all) => all.reduce((sum, each) => sum + Number(each.getAttribute("data-saves") ?? 0), 0));

// The event's own address, without the page of it: `${home(page)}/people` is the People page of the
// event a page is on, or of the address given.
export const home = (at: Page | string) => {
  const url = typeof at === "string" ? at : at.url();
  return /^.*?\/events\/[0-9a-f-]{36}/.exec(url)?.[0] ?? url;
};

// One person's panel on the People page, opened from their line in the list, or in the part of it
// `show` names.
export async function openPerson(page: Page, name: string, show?: string) {
  await page.goto(`${home(page)}/people${show ? `?show=${show}` : ""}`);
  await page.locator('[data-slot="people"]').getByRole("link").filter({ has: page.getByText(name, { exact: true }) }).first().click();
  const panel = page.locator('[data-slot="person"]');
  await expect(panel.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  return panel;
}

// How many people the People page counts under each of its filters, by the filter's name.
export async function expectPeople(page: Page, counts: Record<string, number>) {
  await page.goto(`${home(page)}/people`);
  const filters = page.getByRole("navigation", { name: "Show" });
  for (const [filter, count] of Object.entries(counts)) await expect(filters.getByRole("link", { name: `${filter} ${count}`, exact: true })).toBeVisible();
}

// What the Overview says of who is coming: the headcount, and the places left of the capacity.
export async function expectHeadcount(page: Page, people: string, places?: string) {
  await page.goto(home(page));
  const coming = page.getByRole("region", { name: "Who is coming" });
  await expect(coming).toContainText(people);
  if (places) await expect(coming.getByText(places, { exact: true })).toBeVisible();
}

// Runs a change in the editor, or in Settings or the Album tab, where each part has a status of its
// own, and waits until it is saved.
export async function savedAfter(page: Page, change: () => Promise<unknown>) {
  const before = await savesSoFar(page);
  await change();
  await expect.poll(() => savesSoFar(page), { timeout: 15_000, message: "the editor's save" }).toBeGreaterThan(before);
  await expect(page.locator('[data-slot="save-status"]:is([data-status="saving"], [data-status="failed"])')).toHaveCount(0);
}

// Types the title on the invitation, and finishes it with Enter.
export async function typeTitle(page: Page, title: string) {
  await savedAfter(page, async () => {
    const field = page.getByRole("textbox", { name: "Event title" });
    // The heading is there before it can be typed in.
    await expect(field).toHaveAttribute("contenteditable");
    await field.fill(title);
    await field.press("Enter");
  });
}

// One of the details' sheets, opened from its row, filled, and done.
async function detailSheet(page: Page, row: "When" | "Where" | "About" | "Schedule", fill: (sheet: Locator) => Promise<void>) {
  await page.getByRole("button", { name: new RegExp(`^${row}:`) }).click();
  const sheet = page.getByRole("dialog", { name: row });
  await savedAfter(page, async () => {
    await fill(sheet);
    await sheet.getByRole("button", { name: "Done" }).click();
  });
  await expect(sheet).toBeHidden();
}

export async function setWhen(page: Page, when: { start: string; end?: string; allDay?: boolean; timeZone?: string }) {
  await detailSheet(page, "When", async (sheet) => {
    if (when.allDay !== undefined) await sheet.getByLabel("All day").setChecked(when.allDay);
    await sheet.getByLabel("Starts").fill(when.start);
    await sheet.getByLabel("Ends").fill(when.end ?? "");
    await sheet.getByLabel("Time zone").selectOption(when.timeZone ?? "Asia/Singapore");
  });
}

export async function setWhere(page: Page, location: string) {
  await detailSheet(page, "Where", (sheet) => sheet.getByLabel("Where").fill(location));
}

export async function setAbout(page: Page, description: string) {
  await detailSheet(page, "About", (sheet) => sheet.getByLabel("Description").fill(description));
}

// One item of the schedule as the host types it; its day is the event's when left out, which is
// where a new row starts.
export type ScheduleFields = { day?: string; start: string; end?: string; title: string; place?: string; note?: string };

// The Schedule sheet (M6 ticket 01): each item added after those already there, and how guests'
// pages keep fresh when given, then Done.
export async function setSchedule(page: Page, items: ScheduleFields[], refresh?: "minute" | "reload") {
  await detailSheet(page, "Schedule", async (sheet) => {
    await expect(sheet.getByRole("button", { name: "Add an item" })).toBeVisible();
    const before = await sheet.locator("ol > li").count();
    for (const [index, item] of items.entries()) {
      const n = before + index + 1;
      await sheet.getByRole("button", { name: "Add an item" }).click();
      if (item.day) await sheet.getByLabel(`Day ${n}`, { exact: true }).fill(item.day);
      await sheet.getByLabel(`Start time ${n}`, { exact: true }).fill(item.start);
      if (item.end) await sheet.getByLabel(`End time ${n} (optional)`).fill(item.end);
      await sheet.getByLabel(`Title ${n}`, { exact: true }).fill(item.title);
      if (item.place) await sheet.getByLabel(`Place ${n} (optional)`).fill(item.place);
      if (item.note) await sheet.getByLabel(`Note ${n} (optional)`).fill(item.note);
    }
    if (refresh) await sheet.getByRole("radio", { name: refresh === "minute" ? "Refresh every minute while the event is on" : "Only when the page is opened" }).check();
  });
}

// Times by the real clock (M6 ticket 02), so the server, which draws the schedule's first states,
// and the browser agree: a moment `offset` milliseconds from now as a wall-clock time in UTC, as
// the editor's fields take it ("2026-11-07T14:05"), for an event whose zone is UTC.
export const HOUR = 3_600_000;
export const utcFromNow = (offset: number) => new Date(Date.now() + offset).toISOString().slice(0, 16);

// An item of the schedule starting `start` milliseconds from now, in UTC, and ending `end` from now
// when given. An item ends on its own day, so an end that would fall past midnight is left out.
export function itemFromNow(title: string, start: number, end?: number): ScheduleFields {
  const [day, startTime] = utcFromNow(start).split("T");
  const [endDay, endTime] = end === undefined ? [] : utcFromNow(end).split("T");
  return { day, start: startTime, end: endDay === day ? endTime : undefined, title };
}

// Settings and the Album tab, with every part opened, to read or change.
async function openParts(page: Page, tab: "settings" | "album") {
  await page.goto(`${home(page)}/${tab}`);
  for (const part of await page.locator("details[data-part]").all()) {
    if ((await part.getAttribute("open")) === null) await part.locator("summary").click();
  }
  return page.getByRole("main");
}

export const openSettings = (page: Page) => openParts(page, "settings");
export const openAlbum = (page: Page) => openParts(page, "album");

// The same, changed and saved, and the page the host was on opened again.
async function editParts(page: Page, tab: "settings" | "album", change: (sheet: Locator) => Promise<void>) {
  const before = page.url();
  const parts = await openParts(page, tab);
  await savedAfter(page, async () => {
    await change(parts);
    // A field is sent a moment after the last change to it.
    await page.waitForTimeout(700);
  });
  await page.goto(before);
}

export const editSettings = (page: Page, change: (sheet: Locator) => Promise<void>) => editParts(page, "settings", change);
export const editAlbum = (page: Page, change: (sheet: Locator) => Promise<void>) => editParts(page, "album", change);

// The editor's More, with the event's link, its other pages and what is done to it as a whole.
// From the editor, which is opened first when the host is on another of the event's pages.
export async function openMore(page: Page) {
  if (/\/events\/[0-9a-f-]{36}(?!\/edit)/.test(new URL(page.url()).pathname)) await page.goto(`${home(page)}/edit`);
  await page.getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("dialog", { name: "More" });
  await expect(sheet).toBeVisible();
  return sheet;
}

// The event's link, which Preview opens.
export async function eventLinkIn(page: Page) {
  return (await page.getByRole("link", { name: "Preview" }).getAttribute("href"))!;
}

// Publishes from the editor's top bar, through the page that sets the event up, which leads to Invite
// people, and goes back to the editor.
export async function publishInEditor(page: Page) {
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}\/edit$/);
  const editor = page.url();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page).toHaveURL(/\/publish$/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page).toHaveURL(/\/invite\?published$/, { timeout: 15_000 });
  await page.goto(editor);
}

// Shared steps for tests that need an event. The host must already be signed in and verified.
// New event opens the editor, the event's details are filled in on the invitation and in its
// sheets, and the settings on the Settings page, under the labels the 0.4 form gave them. The page is
// left on the editor.
// The editor each host's page made its event in, so a test can go back to it from anywhere.
const editors = new WeakMap<Page, string>();

export async function toEditor(page: Page) {
  const editor = editors.get(page);
  if (!editor) throw new Error("This page made no event");
  if (page.url() !== editor) await page.goto(editor);
}

export async function createDraft(page: Page, fields: DraftFields) {
  await page.goto("/events/new");
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}\/edit$/, { timeout: 20_000 });
  editors.set(page, page.url());
  await typeTitle(page, fields.title);
  await setWhen(page, { start: fields.start, end: fields.end, timeZone: fields.timeZone });
  if (fields.location) await setWhere(page, fields.location);
  if (fields.description) await setAbout(page, fields.description);
  const email = fields.email === "optional" ? undefined : fields.email;
  const settings =
    fields.plusOnes ||
    fields.requirePlusOneNames ||
    fields.capacity ||
    fields.approval ||
    email ||
    fields.phone ||
    fields.verifyEmail ||
    fields.reminders === false ||
    fields.questions;
  if (settings) {
    await editSettings(page, async (sheet) => {
      if (fields.plusOnes) await sheet.getByLabel("Plus-ones per guest").selectOption(fields.plusOnes);
      if (fields.requirePlusOneNames) await sheet.getByLabel("Ask for each plus-one’s name").check();
      if (fields.capacity) await sheet.getByLabel("Capacity").fill(fields.capacity);
      if (fields.approval) await sheet.getByLabel(APPROVAL).check();
      if (email) await sheet.getByLabel("Email", { exact: true }).selectOption(email);
      if (fields.phone) await sheet.getByLabel("Phone number", { exact: true }).selectOption(fields.phone);
      if (fields.verifyEmail) await sheet.getByLabel("Check the email with a code").check();
      if (fields.reminders === false) await sheet.getByLabel("Remind guests by email (a week before to Maybe, the day before to Going)").uncheck();
      if (fields.questions) await addQuestions(page, fields.questions);
    });
  }
  return eventLinkIn(page);
}

// A host of their own, signed up and verified, with one published event. Guest tests drive the
// event link from the test's own page, so they run at the project's viewport.
export async function createPublished(browser: Browser, request: APIRequestContext, label: string, fields: DraftFields) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const { name, email } = await signUpVerified(page, request, label);
  const link = await createDraft(page, fields);
  await publishInEditor(page);
  if (fields.layout) await chooseLayout(page, link, fields.layout);
  return { context, page, link, name, email };
}

// The editor's design sheets (M4 ticket 06): Poster, Title, Theme and Effect, from the toolbar.
export type DesignSheet = "Poster" | "Title" | "Theme" | "Effect";

export async function openDesign(page: Page, sheet: DesignSheet, tab?: "Gallery" | "Emoji" | "Colour" | "Upload") {
  await page.getByRole("navigation", { name: "Design the invitation" }).getByRole("button", { name: sheet }).click();
  const opened = page.getByRole("dialog", { name: sheet });
  await expect(opened).toBeVisible();
  if (tab) await opened.getByRole("tab", { name: tab }).click();
  return opened;
}

export async function closeDesign(page: Page, sheet: DesignSheet) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: sheet })).toBeHidden();
}

// One choice in a design sheet, saved, and the sheet closed again.
export async function pickDesign(page: Page, sheet: DesignSheet, group: string, name: string | RegExp, tab?: "Gallery" | "Colour") {
  const opened = await openDesign(page, sheet, tab);
  const choice = opened.getByRole("group", { name: group, exact: true }).getByRole("radio", { name, exact: typeof name === "string" });
  if (!(await choice.isChecked())) await savedAfter(page, () => choice.check());
  await closeDesign(page, sheet);
}

// The layout, in the Theme sheet. The host's page is the editor, and stays there.
export async function chooseLayout(page: Page, _link: string, layout: "Poster" | "Broadsheet" | "Thread") {
  await pickDesign(page, "Theme", "Layout", new RegExp(`^${layout}`));
}

// The dashboard's Next up card (dashboard, ticket 03): the host's next event, with how its replies
// stand as chips ("1 going", "0 maybe", "0 can’t go") and the headcount line under them.
export async function nextUp(page: Page) {
  await page.goto("/dashboard");
  return page.getByRole("region", { name: "Next up", exact: true });
}

export async function expectReplies(card: Locator, going: number, maybe: number, cant: number) {
  await expect(card.getByText(`${going} going`, { exact: true })).toBeVisible();
  await expect(card.getByText(`${maybe} maybe`, { exact: true })).toBeVisible();
  await expect(card.getByText(`${cant} can’t go`, { exact: true })).toBeVisible();
}

// The Arrange sheet (M8 ticket 25), from the toolbar: one row per section of the page, in order.
export async function openArrange(page: Page) {
  await page.getByRole("navigation", { name: "Design the invitation" }).getByRole("button", { name: "Arrange" }).click();
  const sheet = page.getByRole("dialog", { name: "Arrange" });
  await expect(sheet).toBeVisible();
  return sheet;
}

// One change in the Arrange sheet, saved, and the sheet closed again.
export async function arrange(page: Page, change: (sheet: Locator) => Promise<void>) {
  const sheet = await openArrange(page);
  await savedAfter(page, () => change(sheet));
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

// A row of the open Arrange sheet opened, for its heading, its Collapsed and its styles (M8 ticket
// 28), unless it is open already.
export async function openRow(sheet: Locator, name: string) {
  const options = sheet.getByRole("button", { name: `Options for ${name}` });
  if ((await options.getAttribute("aria-expanded")) !== "true") await options.click();
  await expect(options).toHaveAttribute("aria-expanded", "true");
}

// Who sees Who's coming, in Arrange (M8 ticket 26): "hidden" is the row switched off; otherwise it
// is switched on if it was off, which starts at guests who have replied, and its open row says who
// sees it. Each change waits for its own save; the sheet is closed again.
export async function setGuestList(page: Page, who: "always" | "afterReply" | "hidden") {
  const sheet = await openArrange(page);
  const on = sheet.getByRole("switch", { name: "Who’s coming" });
  if ((await on.isChecked()) !== (who !== "hidden")) await savedAfter(page, () => on.click());
  await expect(on).toBeChecked({ checked: who !== "hidden" });
  if (who !== "hidden") {
    const options = sheet.getByRole("button", { name: "Options for Who’s coming" });
    if ((await options.getAttribute("aria-expanded")) !== "true") await options.click();
    const choice = sheet.getByRole("radiogroup", { name: "Who sees it" }).getByRole("radio", { name: who === "always" ? "Everyone with the link" : "Guests who have replied" });
    if (!(await choice.isChecked())) await savedAfter(page, () => choice.check());
    await expect(choice).toBeChecked();
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

// The sections of an event page, or of the editor's invitation, in the order they are drawn: each
// one's `data-section`, a section drawn as several pieces in a row counted once.
export async function sectionOrder(page: Page): Promise<string[]> {
  const keys = await page.locator("[data-section]").evaluateAll((elements) => elements.map((element) => element.getAttribute("data-section") ?? ""));
  return keys.filter((key, index) => key !== keys[index - 1]);
}

// Notes and Links (M8 ticket 29), added from Add a section at the foot of Arrange.
export const arrangeSheet = (page: Page) => page.getByRole("dialog", { name: "Arrange" });

// A section added from Arrange (opened if it is not open yet) by one of Add a section's buttons,
// saved, and its own sheet, which opens over the invitation headed by its heading.
export async function addSection(page: Page, button: string, heading = button) {
  const sheet = (await arrangeSheet(page).isVisible()) ? arrangeSheet(page) : await openArrange(page);
  await savedAfter(page, () => sheet.getByRole("button", { name: button, exact: true }).click());
  const opened = page.getByRole("dialog", { name: heading });
  await expect(opened).toBeVisible();
  return opened;
}

// Words written in a Note's sheet, the last of them bold, until the editor draws them.
export async function writeNote(page: Page, note: Locator, words: string, bold: string) {
  await note.getByRole("textbox", { name: "Note" }).click();
  await page.keyboard.type(words);
  await note.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type(bold);
  await expect(page.locator('[data-section^="note:"] strong').filter({ hasText: bold })).toBeVisible({ timeout: 15_000 });
}

// A link written in a row of the Links sheet, added first, until it is saved: an address is sent
// once its field is left (ticket 29's review).
export async function writeLink(page: Page, links: Locator, n: number, label: string, url: string) {
  await links.getByRole("button", { name: "Add a link" }).click();
  await expect(links.getByRole("textbox", { name: `Label of link ${n}`, exact: true })).toBeFocused();
  await links.getByRole("textbox", { name: `Label of link ${n}`, exact: true }).fill(label);
  const address = links.getByRole("textbox", { name: `Address of link ${n}`, exact: true });
  await savedAfter(page, async () => {
    await address.fill(url);
    await address.blur();
  });
}

// A section's own sheet closed, which goes back to Arrange, and Arrange closed.
export async function closeSheets(page: Page) {
  await page.keyboard.press("Escape");
  await expect(arrangeSheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

// The Dress code note's linked words and their address (M8 ticket 31).
export const NOTE_LINK = { words: "the shop", url: "https://shop.example.com/velvet" } as const;

// A page arranged through every part of Arrange, as the Sections pass reads it (M8 ticket 31): the
// Countdown on, a Dress code note whose last words are a link, and a Registry of two links; and
// `collapse` folded away. With the Comments, the Album is moved above them first and they are
// renamed "Guestbook". Every change is saved, and the sheets are closed again.
export async function arrangeWholePage(page: Page, collapse: "Comments" | "Album") {
  const sheet = await openArrange(page);
  if (collapse === "Comments") {
    await savedAfter(page, () => sheet.getByRole("button", { name: "Move Album up" }).click());
    await openRow(sheet, "Comments");
    await savedAfter(page, () => sheet.getByRole("textbox", { name: "Heading" }).fill("Guestbook"));
  } else {
    await openRow(sheet, "Album");
  }
  await savedAfter(page, () => sheet.getByRole("switch", { name: "Collapsed" }).click());
  await savedAfter(page, () => sheet.getByRole("switch", { name: "Countdown" }).click());
  const note = await addSection(page, "Dress code");
  await writeNote(page, note, "Cocktail attire, ", "velvet");
  await note.getByRole("button", { name: "Bold" }).click();
  // The note's link, made as the About sheet makes one: the words chosen, then Add a link, which
  // asks for the address.
  await page.keyboard.type(` from ${NOTE_LINK.words}`);
  for (let at = 0; at < NOTE_LINK.words.length; at++) await page.keyboard.press("Shift+ArrowLeft");
  page.once("dialog", (dialog) => dialog.accept(NOTE_LINK.url));
  await savedAfter(page, () => note.getByRole("button", { name: "Add a link" }).click());
  await expect(note.getByRole("textbox", { name: "Note" }).locator("a")).toHaveText(NOTE_LINK.words);
  await page.keyboard.press("Escape");
  await expect(arrangeSheet(page)).toBeVisible();
  const links = await addSection(page, "Registry");
  await writeLink(page, links, 1, "Our list", "https://www.example.com/registry");
  await writeLink(page, links, 2, "Songs", "https://example.org/songs");
  await closeSheets(page);
}

// The one calendar button in a part of the page, opened: its choices are links inside it.
export async function openCalendar(scope: Page | Locator) {
  const calendar = scope.locator('[data-slot="calendar"]').first();
  if ((await calendar.getAttribute("open")) === null) await calendar.locator("summary").click();
  await expect(calendar).toHaveAttribute("open");
  return calendar;
}
