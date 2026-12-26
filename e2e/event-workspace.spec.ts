import { APPROVAL, createDraft, createPublished, type DraftFields, expectHeadcount, expectPeople, home, openAlbum, openPerson, openSettings, savedAfter } from "./events";
import { expectVisibleFocus, tabTo } from "./focus";
import { latestMailTo, newHost, signUpVerified } from "./hosts";
import { clientAddress, expect, test, type Browser, type Page } from "./test";

// One place to run an event (event workspace spec): publishing an event as one of three kinds, the
// addresses its pages had before, what a co-host is shown, two hosts changing different parts of the
// settings at once, everyone who waits approved together, and People by keyboard. Each test runs at
// 390 pixels in the mobile project and at desktop width in the other.

const EVENT = { title: "Ada’s birthday", start: "2027-03-06T19:00" } satisfies DraftFields;
const SAVED = { timeout: 15_000 };

// A guest on a device of their own, at an address of their own.
async function newGuest(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } });
  return context.newPage();
}

// A guest who says Going, alone, giving the email when there is one.
async function replies(browser: Browser, link: string, name: string, email?: string): Promise<Page> {
  const page = await newGuest(browser);
  await page.goto(link);
  await page.getByRole("button", { name: "Going", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Your RSVP" });
  await sheet.getByLabel("Your name").fill(name);
  if (email) await sheet.getByLabel("Email").fill(email);
  await sheet.getByRole("button", { name: "Send RSVP" }).click();
  // Sent, the form gives way to what became of the reply.
  await expect(sheet.getByRole("button", { name: "Send RSVP" })).toHaveCount(0, SAVED);
  return page;
}

// A page is never wider than the screen it is on, whatever is on it.
async function expectNoSidewaysScroll(page: Page, where: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0);
}

const kind = (page: Page, name: string) => page.getByRole("group", { name: "The closest kind of event" }).getByRole("radio", { name, exact: true });

// What each kind of event says to a host in its parts' one-line answers, and to guests in the summary.
const KINDS = [
  {
    name: "Open party",
    who: "Anyone with the link · No limit · 1 plus-one each",
    ask: "Email optional",
    means: ["Anyone with the link can open the invitation and reply.", "Each guest can bring 1 person.", "Guests are asked for an email, and can leave it out."],
  },
  {
    name: "Sit-down dinner",
    who: "Anyone with the link · 12 places · 1 plus-one each · You approve each guest",
    ask: "Email required · 1 question",
    means: ["There are 12 places. After that, guests join a waitlist.", "Each guest can bring 1 person, and gives their name.", "You approve each guest before they are on the list.", "Guests must give an email."],
  },
  {
    name: "Private celebration",
    who: "Only people you invite · No limit · 1 plus-one each",
    ask: "Email optional",
    means: ["Only people you invite can open the invitation.", "Each guest can bring 1 person, and gives their name."],
  },
] as const;

for (const { name, who, ask, means } of KINDS) {
  test(`a host publishes an event as the kind “${name}”, reading what it means for guests`, async ({ page, request }) => {
    test.slow();
    await signUpVerified(page, request, "kind");
    await createDraft(page, EVENT);
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page).toHaveURL(/\/publish$/, SAVED);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`How should ${EVENT.title} work?`);
    // A new event is an Open party until its host picks another.
    await expect(kind(page, "Open party")).toBeChecked();
    if (name !== "Open party") await savedAfter(page, () => kind(page, name).check());
    await expect(kind(page, name)).toBeChecked();

    const answer = (part: string) => page.locator(`[data-part="${part}"] [data-slot="part-answer"]`);
    await expect(answer("who")).toHaveText(who, SAVED);
    await expect(answer("ask")).toHaveText(ask);
    for (const sentence of means) await expect(page.getByText(sentence, { exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page, "the page that sets the event up");

    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(page).toHaveURL(/\/invite\?published$/, SAVED);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${EVENT.title} is published`);

    // Published, it opens on its Overview, and there is nothing left to set up.
    await page.goto(home(page));
    await expect(page.getByRole("region", { name: "No replies yet" })).toBeVisible();
    await page.goto(`${home(page)}/publish`);
    await expect(page).not.toHaveURL(/\/publish$/);
  });
}

test("a kind is no longer picked once a setting is not its own, and picking one keeps the host's questions", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "kind-own");
  await createDraft(page, { ...EVENT, questions: [{ prompt: "Song request?" }] });
  await page.goto(`${home(page)}/publish`);
  await savedAfter(page, () => kind(page, "Sit-down dinner").check());
  await page.locator('[data-part="ask"] > summary').click();
  await expect(page.getByLabel("Question 1", { exact: true })).toHaveValue("Song request?");
  await expect(page.getByLabel("Question 2", { exact: true })).toHaveCount(0);

  await page.locator('[data-part="who"] > summary').click();
  await savedAfter(page, () => page.getByLabel("Plus-ones per guest").selectOption("3"));
  for (const { name } of KINDS) await expect(kind(page, name)).not.toBeChecked();
});

test("a private celebration, from publishing it to a guest's reply", async ({ page, browser, request }) => {
  test.slow();
  await signUpVerified(page, request, "private");
  const link = await createDraft(page, EVENT);
  await page.goto(`${home(page)}/publish`);
  await savedAfter(page, () => kind(page, "Private celebration").check());
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page).toHaveURL(/\/invite\?published$/, SAVED);

  // The link lets nobody in by itself, so the page says so first, and offers the list before the link.
  await expect(page.getByRole("note").filter({ hasText: "Invite-only is on: only these people can open the invitation." })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Invite people by name", "Share the link"]);
  await expect(page.getByText("It works only for people on your invite list, who prove their email with a code.")).toBeVisible();

  const email = newHost("private-mei").email;
  await page.getByLabel("Name", { exact: true }).fill("Mei Lin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Make link" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Made a link/ })).toHaveText("Made a link for Mei Lin.", SAVED);
  await expectPeople(page, { All: 1, "No reply": 1 });

  // Mei opens the link, proves her email, and replies.
  const guest = await newGuest(browser);
  await guest.goto(link);
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("A private invitation");
  await guest.getByLabel("Your email").fill(email);
  await guest.getByRole("button", { name: "Send me a code" }).click();
  await guest.getByLabel("Code", { exact: true }).fill((await latestMailTo(request, email)).match(/^([0-9]{6})\r?$/m)![1]);
  await guest.getByRole("button", { name: "Open the invitation" }).click();
  await guest.getByRole("button", { name: "Going", exact: true }).click();
  const sheet = guest.getByRole("dialog", { name: "Your RSVP" });
  await expect(sheet.getByLabel("Your name")).toHaveValue("Mei Lin");
  await sheet.getByRole("button", { name: "Continue" }).click();
  await sheet.getByRole("radio", { name: "Just me" }).click();
  await sheet.getByRole("button", { name: "Send RSVP" }).click();
  await expect(sheet.getByText("You’re going!")).toBeVisible(SAVED);

  // One person still: invited, and going.
  await expectPeople(page, { All: 1, Going: 1, "No reply": 0 });
  const panel = await openPerson(page, "Mei Lin");
  await expect(panel.locator('[data-slot="person-invite"]')).toBeVisible();
  await expectHeadcount(page, "1 person expected");
  await guest.context().close();
});

test("the addresses an event's pages had before lead to where each is now, with what they asked for", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "old-addresses", EVENT);
  const event = home(host.page);
  for (const [before, now] of [
    ["/guests", "/people"],
    ["/invites", "/people?show=noReply"],
    ["/invites?from=0194f0a0-0000-7000-8000-000000000001", "/invite?from=0194f0a0-0000-7000-8000-000000000001"],
    ["/share", "/invite"],
    ["/announcements", "/updates"],
    ["/announcements?draft=voting", "/updates?draft=voting"],
    ["?sheet=settings", "/settings?sheet=settings"],
  ]) {
    await host.page.goto(`${event}${before}`);
    await expect(host.page, before).toHaveURL(`${event}${now}`);
    await expect(host.page.getByRole("main"), before).toHaveCount(1);
  }
  await host.context.close();
});

test("every page of an event fits a phone, and its tabs lead to each other", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "tabs", { ...EVENT, title: "Ada’s thirtieth birthday and housewarming supper on the roof", location: "Block 12 Orchard Road, the roof garden behind the third lift lobby" });
  const page = host.page;
  await page.goto(home(page));
  const event = home(page);
  const tabs = page.getByRole("navigation", { name: "This event" });
  await expect(tabs.getByRole("link")).toHaveText(["Overview", "People", "Updates", "Album", "Settings"]);
  for (const [tab, path] of [
    ["People", "/people"],
    ["Updates", "/updates"],
    ["Album", "/album"],
    ["Settings", "/settings"],
    ["Overview", ""],
  ]) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(page).toHaveURL(`${event}${path}`);
    await expect(tabs.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    await expectNoSidewaysScroll(page, tab);
  }
  for (const path of ["/invite", "/hosts"]) {
    await page.goto(`${event}${path}`);
    await expectNoSidewaysScroll(page, path);
  }
  await host.context.close();
});

test("a co-host runs the event as its owner does, but neither deletes it nor manages its hosts", async ({ browser, request }) => {
  test.slow();
  const owner = await createPublished(browser, request, "workspace-owner", EVENT);
  await owner.page.goto(`${home(owner.page)}/hosts`);
  await owner.page.getByRole("button", { name: "Make a co-host link" }).click();
  const made = owner.page.getByRole("textbox", { name: "Co-host link" });
  await expect(made).toBeVisible(SAVED);
  const page = await newGuest(browser);
  await signUpVerified(page, request, "workspace-co-host");
  await page.goto(await made.inputValue());
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(home(owner.page), SAVED);

  const band = page.locator('[data-slot="event-band"]');
  await expect(band.getByText("Co-host", { exact: true })).toBeVisible();
  for (const name of ["Preview", "Edit invitation", "Write an update", "Invite people"]) await expect(band.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "This event" }).getByRole("link")).toHaveText(["Overview", "People", "Updates", "Album", "Settings"]);
  const settings = await openSettings(page);
  await savedAfter(page, () => settings.getByLabel(APPROVAL).check());
  await expect(settings.getByRole("button", { name: "Cancel event" })).toBeVisible();
  await expect(settings.getByRole("button", { name: "Delete event" })).toHaveCount(0);
  await expect(settings.getByRole("link", { name: "Manage hosts" })).toHaveCount(0);
  await expect(settings.getByRole("link", { name: "Leave this event" })).toBeVisible();
  await Promise.all([owner.context.close(), page.context().close()]);
});

test("two hosts changing different parts of the settings at once keep each other's change", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "two-hosts", EVENT);
  const other = await host.context.newPage();
  await other.goto(host.page.url());
  // Both pages are open on the settings as they were before either changed them.
  const [mine, theirs] = [await openSettings(host.page), await openSettings(other)];
  await savedAfter(host.page, () => mine.getByLabel("Plus-ones per guest").selectOption("4"));
  await savedAfter(other, () => theirs.getByLabel("Phone number", { exact: true }).selectOption("optional"));

  const after = await openSettings(host.page);
  await expect(after.getByLabel("Plus-ones per guest")).toHaveValue("4");
  await expect(after.getByLabel("Phone number", { exact: true })).toHaveValue("optional");
  await host.context.close();
});

test("who sees the guest list, chosen twice in a row by keyboard, ends as chosen last", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "two-choices", EVENT);
  const page = host.page;
  // From everyone with the link, two presses of the arrow, faster than the first can be saved.
  const list = (name: string) => page.getByRole("group", { name: "Who sees who’s coming" }).getByRole("radio", { name, exact: true });
  await openSettings(page);
  await savedAfter(page, () => list("Everyone with the link").check());
  await savedAfter(page, async () => {
    await list("Everyone with the link").focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
  });
  await expect(list("Only the hosts")).toBeChecked();
  await openSettings(page);
  await expect(list("Only the hosts")).toBeChecked();
  await host.context.close();
});

test("a question added to a published event keeps its answers when the host goes on in the same form", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "question-id", { ...EVENT, plusOnes: "0" });
  const page = host.page;
  const settings = await openSettings(page);
  await savedAfter(page, async () => {
    await settings.getByRole("button", { name: "Add a question" }).click();
    await settings.getByLabel("Question 1", { exact: true }).fill("Song request?");
  });
  const guest = await newGuest(browser);
  await guest.goto(host.link);
  await guest.getByRole("button", { name: "Going", exact: true }).click();
  const sheet = guest.getByRole("dialog", { name: "Your RSVP" });
  await sheet.getByLabel("Your name").fill("Priya Nair");
  await sheet.getByRole("button", { name: "Continue" }).click();
  await sheet.getByLabel("Song request?").fill("Dancing Queen");
  await sheet.getByRole("button", { name: "Send RSVP" }).click();
  await expect(sheet.getByText("You’re going!")).toBeVisible(SAVED);

  // The host, still in the question they added, changes another control of the same part.
  await savedAfter(page, () => settings.getByLabel("Phone number", { exact: true }).selectOption("optional"));
  const panel = await openPerson(page, "Priya Nair");
  await expect(panel.getByText("Dancing Queen")).toBeVisible();
  await Promise.all([host.context.close(), guest.context().close()]);
});

test("a host approves everyone waiting at once: in the order they replied, past the capacity onto the waitlist, each told by email", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "approve-all", { ...EVENT, plusOnes: "0", capacity: "2", approval: true });
  const page = host.page;
  const names = ["Arjun Rao", "Bea Lim", "Chen Wei"];
  const emails = names.map((_, index) => newHost(`approve-all-${index}`).email);
  for (const [index, name] of names.entries()) await (await replies(browser, host.link, name, emails[index])).context().close();

  await expectPeople(page, { "To approve": 3 });
  await page.goto(`${home(page)}/people?show=pending`);
  await page.getByRole("button", { name: "Approve all 3" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Approve 3 replies?" });
  await expect(confirm).toContainText("Once all 2 places are taken, the rest join the waitlist.");
  await expect(confirm).toContainText("Guests who gave an email are told.");
  // Not now changes nothing.
  await confirm.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("button", { name: "Approve all 3" })).toBeVisible();
  // For a host who asked for less motion the dialog has no closing animation, and must still send.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Approve all 3" }).click();
  await confirm.getByRole("button", { name: "Approve all", exact: true }).click();
  await expect(page.getByText("Approved 3 replies.")).toBeVisible(SAVED);

  await expectPeople(page, { Going: 2, Waitlist: 1 });
  await page.goto(`${home(page)}/people?show=waitlisted`);
  await expect(page.locator('[data-slot="people"]').getByRole("listitem")).toHaveText([/Chen Wei/]);
  await expectHeadcount(page, "2 people expected", "No places left of 2");
  expect(await latestMailTo(request, emails[0])).toContain("You’re in: the host approved your reply");
  expect(await latestMailTo(request, emails[2])).toContain("waitlist");
  await host.context.close();
});

test("a host finds a person, opens them and goes back to the list by keyboard alone", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "people-keyboard", { ...EVENT, plusOnes: "0" });
  for (const name of ["Priya Nair", "Tom Baker"]) await (await replies(browser, host.link, name)).context().close();
  const page = host.page;
  await page.goto(`${home(page)}/people`);
  const rows = page.locator('[data-slot="people"]').getByRole("listitem");
  await expect(rows).toHaveCount(2);

  await tabTo(page, page.getByRole("searchbox"));
  await page.keyboard.type("priya");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=priya/);
  await expect(rows).toHaveCount(1);
  const row = page.locator('[data-slot="people"]').getByRole("link", { name: /^Priya Nair/ });
  await tabTo(page, row);
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  const panel = page.locator('[data-slot="person"]');
  await expect(panel.getByRole("heading", { level: 2, name: "Priya Nair" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("link", { name: "Close" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(row).toBeFocused();
  // Back is the browser's: the person again, then the list as it was searched.
  await page.goBack();
  await expect(panel).toBeVisible();

  // Nobody by that name.
  await page.goto(`${home(page)}/people?q=nobody`);
  await expect(page.getByText("Nobody here matches “nobody”.")).toBeVisible();
  await host.context.close();
});

test("the Album tab says when the host has the album switched off, and switches it on again", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "album-tab", EVENT);
  const page = host.page;
  await page.getByRole("navigation", { name: "Design the invitation" }).getByRole("button", { name: "Arrange" }).click();
  await savedAfter(page, () => page.getByRole("dialog", { name: "Arrange" }).getByRole("switch", { name: "Album" }).click());
  const album = await openAlbum(page);
  await expect(album.getByText("The album is switched off", { exact: true })).toBeVisible();
  await album.getByRole("button", { name: "Switch it on" }).click();
  await expect(album.getByText("The album is switched off", { exact: true })).toHaveCount(0, SAVED);
  await host.context.close();
});

test("the Overview says who is coming, what waits and what guests answered, each leading to where it is dealt with", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "overview", { ...EVENT, plusOnes: "0", capacity: "10", location: "12 Orchard Road", questions: [{ prompt: "How will you come?", type: "choice", choices: "Train, Car" }] });
  const page = host.page;
  // Mei is invited by her email, then replies through the event link with it, as she types it.
  const email = newHost("overview-mei").email;
  await page.goto(`${home(page)}/invite`);
  for (const [name, address] of [["Mei Lin", email], ["Dev Patel"]]) {
    await page.getByLabel("Name", { exact: true }).fill(name);
    if (address) await page.getByLabel("Email", { exact: true }).fill(address);
    await page.getByRole("button", { name: "Make link" }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Made a link/ })).toHaveText(`Made a link for ${name}.`, SAVED);
  }
  const guest = await newGuest(browser);
  await guest.goto(host.link);
  await guest.getByRole("button", { name: "Going", exact: true }).click();
  const sheet = guest.getByRole("dialog", { name: "Your RSVP" });
  await sheet.getByLabel("Your name").fill("Mei Lin");
  await sheet.getByLabel("Email").fill(email.toUpperCase());
  await sheet.getByRole("button", { name: "Continue" }).click();
  await sheet.getByText("Train", { exact: true }).click();
  await sheet.getByRole("button", { name: "Send RSVP" }).click();
  await expect(sheet.getByText("You’re going!")).toBeVisible(SAVED);

  await expectHeadcount(page, "1 person expected", "9 places left of 10");
  await expect(page.getByRole("region", { name: "The plan" })).toContainText("12 Orchard Road");
  await expect(page.getByRole("region", { name: "Answers" }).getByRole("listitem").filter({ hasText: "Train" })).toContainText("1");
  // Only Dev is waited for, however far off the party is: Mei is one person, and has replied.
  const waiting = page.getByRole("region", { name: "Waiting for you" });
  await expect(waiting.getByRole("listitem")).toHaveCount(1);
  await waiting.getByRole("link").click();
  await expect(page).toHaveURL(/\/people\?show=noReply$/);
  await expect(page.locator('[data-slot="people"]').getByRole("listitem")).toHaveText([/Dev Patel/]);
  await expectPeople(page, { All: 2, Going: 1, "No reply": 1 });

  await page.goto(home(page));
  await page.getByRole("region", { name: "Latest replies" }).getByRole("link", { name: /^Mei Lin/ }).click();
  const panel = page.locator('[data-slot="person"]');
  await expect(panel.getByRole("heading", { level: 2, name: "Mei Lin" })).toBeVisible();
  await expect(panel.getByText("They replied through the event link, with the email you invited.")).toBeVisible();
  await Promise.all([host.context.close(), guest.context().close()]);
});

test("an event that is over opens on who said they were going and what can be kept, and invites nobody more", async ({ browser, request }) => {
  const host = await createPublished(browser, request, "overview-over", { title: "Ada’s garden party", start: "2026-01-10T16:00", plusOnes: "0" });
  const page = host.page;
  await page.goto(home(page));
  await expect(page.getByRole("region", { name: "Who said they were going" })).toContainText("0 people expected");
  const keep = page.getByRole("region", { name: "Keep the day" });
  await expect(keep.getByRole("link", { name: "Download a keepsake" })).toBeVisible();
  await expect(keep.getByRole("button", { name: "Make a copy" })).toBeVisible();
  await expect(page.getByRole("region", { name: "No replies yet" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Invite people" })).toHaveCount(0);
  await page.goto(`${home(page)}/people`);
  await expect(page.getByText("Nobody is here yet.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Invite people" })).toHaveCount(0);
  await host.context.close();
});

test("Emails says when it would reach nobody, and asks guests for an email at a press", async ({ browser, request }) => {
  const host = await createPublished(browser, request, "reach-nobody", { ...EVENT, email: "none" });
  const page = host.page;
  const settings = await openSettings(page);
  await expect(settings.getByText("Guests get none of these: they are not asked for an email.")).toBeVisible();
  await savedAfter(page, () => settings.getByRole("button", { name: "Ask for an email (optional)" }).click());
  await expect(settings.getByText("Guests get none of these: they are not asked for an email.")).toHaveCount(0, SAVED);
  await expect(settings.getByLabel("Email", { exact: true })).toHaveValue("optional");
  await host.context.close();
});

test("a copy of an event set up by hand is no kind until its host picks one", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "copy-kind", { ...EVENT, plusOnes: "3" });
  const page = host.page;
  const settings = await openSettings(page);
  await settings.getByRole("button", { name: "Make a copy" }).click();
  await expect(page).toHaveURL(/\/edit\?/, SAVED);
  await page.goto(`${home(page)}/publish`);
  for (const { name } of KINDS) await expect(kind(page, name)).not.toBeChecked();
  await expect(page.locator('[data-part="who"] [data-slot="part-answer"]')).toHaveText("Anyone with the link · No limit · Up to 3 plus-ones each");
  await host.context.close();
});
