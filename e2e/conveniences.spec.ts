import { expect, test, type Locator } from "./test";
import { createDraft, createPublished, openMore, setWhen, openCalendar } from "./events";
import { signUpVerified } from "./hosts";
import { closeReply, openMyReply, rsvpSheet } from "./reply";

const EVENT = {
  title: "Ada’s birthday",
  start: "2027-03-06T19:00",
  end: "2027-03-06T22:00",
  location: "Ah Ma’s house, 3rd floor",
  description: "Bring nothing.",
  plusOnes: "0",
} as const;

test("a guest can put the event straight into their calendar", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "calendar", EVENT);
  await page.goto(host.link);

  // The file itself: the right instant, the title, and the way back to the invitation.
  const file = await request.get(`${host.link}/calendar.ics`);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("text/calendar");
  expect(file.headers()["content-disposition"]).toContain(".ics");
  const ics = await file.text();
  expect(ics).toContain("SUMMARY:Ada’s birthday");
  expect(ics).toContain("DTSTART:20270306T110000Z");
  expect(ics).toContain("DTEND:20270306T140000Z");
  expect(ics).toContain("LOCATION:Ah Ma’s house\\, 3rd floor");
  expect(ics).toContain(`URL:${host.link}`);
  expect(ics).toContain("UID:");

  // The link a guest actually taps hands the file over.
  const download = page.waitForEvent("download");
  const calendar = await openCalendar(page);
  await calendar.getByRole("link", { name: "Apple Calendar, or another app" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);

  // And the two that live on the web, prefilled.
  const google = calendar.getByRole("link", { name: "Google Calendar" });
  await expect(google).toHaveAttribute("href", /calendar\.google\.com/);
  await expect(google).toHaveAttribute("href", /dates=20270306T110000Z%2F20270306T140000Z/);
  const outlook = calendar.getByRole("link", { name: "Outlook" });
  await expect(outlook).toHaveAttribute("href", /outlook\.live\.com/);
  await expect(outlook).toHaveAttribute("href", /startdt=2027-03-06T11%3A00%3A00.000Z/);

  await host.context.close();
});

test("the calendar links stack in the Poster's column, however wide the screen", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "calendar-widths", EVENT);
  const links = ["Apple Calendar, or another app", "Google Calendar", "Outlook"].map((name) => page.getByRole("link", { name }));
  // Read once the tiles have risen into place (the backdrop's endless drift aside).
  const boxes = async () => {
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    return Promise.all(links.map(async (link) => (await link.boundingBox())!));
  };

  await page.setViewportSize({ width: 560, height: 900 });
  await page.goto(host.link);
  await openCalendar(page);
  const narrow = await boxes();
  for (const [above, below] of [narrow.slice(0, 2), narrow.slice(1, 3)]) expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);

  // The page stays a phone's width on a wider screen, so they stay stacked there too, one line each.
  await page.setViewportSize({ width: 1280, height: 900 });
  const wide = await boxes();
  for (const [above, below] of [wide.slice(0, 2), wide.slice(1, 3)]) expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
  for (const box of wide) expect(box.height).toBe(44);

  await host.context.close();
});

// The place matters more than the calendar (event workspace spec, "The invitation, for guests").
test("the invitation says when, then where, then offers one calendar button, by keyboard and without scripts", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "calendar-order", EVENT);
  await page.goto(host.link);
  const details = page.locator('[data-slot="details"]');
  const top = async (part: Locator) => (await part.boundingBox())!.y;
  const [when, where, button] = [details.getByRole("heading", { name: "When" }), details.getByRole("heading", { name: "Where" }), details.locator('[data-slot="calendar"] summary')];
  await expect(button).toHaveText("Add to calendar");
  expect(await top(where)).toBeGreaterThan(await top(when));
  expect(await top(button)).toBeGreaterThan(await top(where));
  const choices = details.getByRole("link", { name: /Calendar|Outlook/ });
  await expect(choices).toHaveCount(0);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(choices).toHaveCount(3);
  await page.keyboard.press("Tab");
  await expect(details.getByRole("link", { name: "Apple Calendar, or another app" })).toBeFocused();

  const plain = await browser.newContext({ javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto(host.link);
  // By key, as Playwright waits on the page's own frames before it clicks, and there are no scripts.
  await still.locator('[data-slot="calendar"] summary').first().press("Enter");
  await expect(still.getByRole("link", { name: "Google Calendar" }).first()).toBeVisible();
  await plain.close();
  await host.context.close();
});

test("a cancelled event is not offered to anyone's calendar", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "calendar-cancelled", EVENT);
  await openMore(host.page);
  await host.page.getByRole("button", { name: "Cancel event" }).click();
  await host.page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(host.page.getByText("Cancelled", { exact: true })).toBeVisible();

  await page.goto(host.link);
  await expect(page.getByText("This event is cancelled")).toBeVisible();
  await expect(page.locator('[data-slot="calendar"]')).toHaveCount(0);
  expect((await request.get(`${host.link}/calendar.ics`)).status()).toBe(404);

  await host.context.close();
});

test("a draft's calendar file is as private as its page", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "calendar-draft");
  const link = await createDraft(page, { title: "Quiet", start: "2027-05-01T12:00" });
  expect((await request.get(`${link}/calendar.ics`)).status()).toBe(404);
});

test("the page counts down and opens the venue in a maps app", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "countdown", EVENT);
  await page.goto(host.link);

  await expect(page.getByText(/^Starts in \d+ days$/)).toBeVisible();
  const maps = page.getByRole("link", { name: "Open in Maps" });
  await expect(maps).toHaveAttribute("href", /google\.com\/maps\/search/);
  await expect(maps).toHaveAttribute("href", /3rd%20floor/);

  await host.context.close();
});

test("a guest in another zone is told what the time is where they are", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "zones", EVENT);

  const elsewhere = await browser.newContext({ timezoneId: "America/New_York" });
  const elsewherePage = await elsewhere.newPage();
  await elsewherePage.goto(host.link);
  // 19:00 in Singapore is 06:00 the same morning in New York.
  await expect(elsewherePage.getByText(/where you are/)).toContainText("6:00");
  await elsewhere.close();

  // A guest in the event's own zone is told nothing they already know.
  const athome = await browser.newContext({ timezoneId: "Asia/Singapore" });
  const athomePage = await athome.newPage();
  await athomePage.goto(host.link);
  await expect(athomePage.getByText(/where you are/)).toHaveCount(0);
  await athome.close();

  await host.context.close();
});

test("a guest who has just replied is offered the calendar there and then", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "calendar-done", { ...EVENT });

  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Your RSVP" }).getByText("Add to calendar", { exact: true })).toBeVisible();

  // Someone who cannot come is not offered a calendar entry for it.
  await page.getByRole("button", { name: "Change my answer" }).click();
  await page.getByRole("button", { name: "Can’t go" }).click();
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("We’ll miss you.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Your RSVP" }).getByText("Add to calendar", { exact: true })).toHaveCount(0);
  // The page's own details still offer it.
  await closeReply(page);
  await expect(page.getByText("Add to calendar", { exact: true })).toHaveCount(1);

  await host.context.close();
});

// The calendar feed (0.10): a guest who has replied can have their calendar follow the event. What
// the app reads follows the host's changes, the guest's answer, and a cancellation.
test("a guest's calendar can follow the event, whatever becomes of it", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "feed", EVENT);
  await page.goto(host.link);
  await expect(page.locator('a[href^="webcal:"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
  await closeReply(page);

  await openCalendar(page);
  const address = (await page.getByRole("link", { name: "in your calendar app" }).first().getAttribute("href"))!;
  expect(address).toMatch(/^webcal:\/\/.+\/calendar\/[0-9a-f-]{36}\.[\w-]{32}\.ics$/);
  await expect(page.getByRole("link", { name: "in Google Calendar" }).first()).toHaveAttribute("href", `https://calendar.google.com/calendar/r?${new URLSearchParams({ cid: address })}`);
  // Read with none of the guest's cookies, as an app does.
  const url = address.replace("webcal:", "http:");
  const read = async () => (await request.get(url)).text();
  expect(await read()).toContain("STATUS:CONFIRMED");
  expect(await read()).toContain("DTSTART:20270306T110000Z");
  expect((await request.get(url.replace(/.\.ics$/, (end) => `${end[0] === "A" ? "B" : "A"}.ics`))).status()).toBe(404);

  await setWhen(host.page, { start: "2027-03-07T19:00" });
  expect(await read()).toContain("DTSTART:20270307T110000Z");

  await openMyReply(page);
  const flow = rsvpSheet(page);
  await flow.getByRole("button", { name: "Change my answer" }).click();
  await page.getByRole("button", { name: "Can’t go" }).click();
  await flow.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("We’ll miss you.")).toBeVisible({ timeout: 15_000 });
  expect(await read()).not.toContain("VEVENT");
  await host.context.close();
});
