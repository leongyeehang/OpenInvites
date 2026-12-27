import { expectNoSeriousViolations } from "./axe";
import { arrange, createPublished, HOUR, openRow, setSchedule, toEditor, utcFromNow } from "./events";
import { expect, test, type Page } from "./test";

// 0.13: the invitation on its day. The top of the page says what a guest needs of it then, in every
// layout, by their own clock; the sections stay where the host put them.

const day = (page: Page) => page.locator('[data-slot="day"]');
const LINK = "Open in Maps";

for (const layout of ["Poster", "Broadsheet", "Thread"] as const) {
  test(`an invitation turns with its day, on the ${layout}`, async ({ page, browser, request }) => {
    test.slow();
    const host = await createPublished(browser, request, `day-${layout.toLowerCase()}`, {
      title: "Ada’s birthday",
      start: "2027-03-06T19:00",
      end: "2027-03-06T23:00",
      location: "12 Orchard Road",
      plusOnes: "0",
      ...(layout === "Poster" ? {} : { layout }),
    });
    await toEditor(host.page);
    await setSchedule(host.page, [{ start: "20:00", title: "Cake" }]);
    // The device's clock, in Singapore's time: the page is drawn by the server's, then follows it.
    const at = async (singapore: string) => {
      await page.clock.setFixedTime(new Date(`${singapore}+08:00`));
      await page.goto(host.link);
      await expect(page.getByRole("heading", { name: "Ada’s birthday", level: 1 })).toBeVisible();
    };

    // Until its day, the invitation is as it was, with nothing at its top, and no space left for it.
    await at("2027-03-05T23:59:00");
    await expect(page.getByText("Starts in 19 hours").or(page.getByText("hours to go")).first()).toBeVisible();
    await expect(day(page)).toHaveCount(0);

    await at("2027-03-06T09:00:00");
    await expect(day(page)).toContainText("It’s today");
    await expect(day(page)).toContainText("12 Orchard Road");
    await expect(day(page).getByRole("link", { name: LINK })).toHaveAttribute("href", /Orchard/);
    await expect(day(page).getByRole("button", { name: "Go to the album" })).toHaveCount(0);
    await expectNoSeriousViolations(page, `the ${layout} on its day`);

    // The schedule is a press away, for the keyboard too, collapsed or not.
    await day(page).getByRole("button", { name: "See the schedule" }).press("Enter");
    await expect(page.locator('[data-section="schedule"]')).toBeFocused();
    await expect(page.getByText("Cake", { exact: true })).toBeInViewport();

    await at("2027-03-06T21:00:00");
    await expect(day(page)).toContainText("Happening now");
    await expect(day(page).getByRole("link", { name: LINK })).toBeVisible();

    // Over: the way there is no longer any use.
    await at("2027-03-06T23:00:00");
    await expect(day(page)).toContainText("This has ended");
    await expect(day(page)).not.toContainText("Orchard");
    await expect(day(page).getByRole("link", { name: LINK })).toHaveCount(0);
    await host.context.close();
  });
}

test("an event that is over leads to its album and offers no calendar, and opens a collapsed one", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "day-over", { title: "Ada’s picnic", start: "2026-01-10T12:00", end: "2026-01-10T15:00", location: "East Coast Park", plusOnes: "0" });
  await page.goto(host.link);
  await expect(day(page)).toContainText("This has ended");
  await expect(page.getByText("Add to calendar", { exact: true })).toHaveCount(0);
  await day(page).getByRole("button", { name: "Go to the album" }).click();
  await expect(page.locator('[data-section="album"]')).toBeFocused();
  await expect(page.locator('[data-section="album"]')).toBeInViewport();

  await toEditor(host.page);
  await arrange(host.page, async (sheet) => {
    await openRow(sheet, "Album");
    await sheet.getByRole("switch", { name: "Collapsed" }).click();
  });
  // As the host, to whom the album is open: one locked to its viewer is never folded away.
  await host.page.goto(host.link);
  const album = host.page.locator('details[data-section="album"]');
  await expect(album).toBeVisible();
  await expect(album).not.toHaveAttribute("open");
  await day(host.page).getByRole("button", { name: "Go to the album" }).click();
  await expect(album).toHaveAttribute("open", "");
  await expect(album).toBeFocused();
  await host.context.close();
});

// Before 0.13 the page said "This has ended" the moment such an event began.
test("an event with no end is happening once it starts, not over", async ({ page, browser, request }) => {
  const host = await createPublished(browser, request, "day-open-ended", { title: "Ada’s open house", start: utcFromNow(-HOUR), timeZone: "UTC", plusOnes: "0" });
  await page.goto(host.link);
  await expect(day(page)).toContainText("Happening now");
  await expect(day(page).getByRole("button", { name: "Go to the album" })).toBeVisible();
  await expect(page.getByText("This has ended")).toHaveCount(0);
  await host.context.close();
});
