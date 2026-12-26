import { expect, test, type Page } from "./test";
import { home, createPublished, openMore, setSchedule } from "./events";
import { PASSWORD } from "./hosts";
import { openMyReply } from "./reply";

// In the event's Settings: the custom link set and shown.
async function setCustomLink(hostPage: Page, custom: string) {
  await hostPage.goto(`${home(hostPage.url())}/settings`);
  await hostPage.getByRole("textbox", { name: "Custom link" }).fill(custom);
  await hostPage.getByRole("button", { name: "Save", exact: true }).click();
  await expect(hostPage.getByText(new RegExp(`/e/${custom}$`))).toBeVisible({ timeout: 15_000 });
}

async function rsvp(page: Page, link: string, name: string) {
  await page.goto(link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible();
}

test("a cancelled event keeps its page, with the news, no way to reply and no schedule", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "cancel", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "0",
  });
  await setSchedule(host.page, [{ day: "2027-03-06", start: "19:30", title: "Dinner" }]);
  await rsvp(page, host.link, "Priya Nair");
  await expect(page.locator('[data-slot="schedule"]').getByText("Dinner")).toBeVisible();

  await openMore(host.page);
  await host.page.getByRole("button", { name: "Cancel event" }).click();
  await expect(host.page.getByText("Cancel “Ada’s birthday”?")).toBeVisible();
  await host.page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(host.page.getByText("Cancelled", { exact: true })).toBeVisible();

  // The invitation is still there, and so is the news.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ada’s birthday" })).toBeVisible();
  await expect(page.getByText("This event is cancelled")).toBeVisible();
  // The notice takes the day's plan's place.
  await expect(page.locator('[data-slot="schedule"]')).toHaveCount(0);
  await openMyReply(page);
  await page.getByRole("button", { name: "Change my answer" }).click();
  await expect(page.getByRole("button", { name: "Going" })).toBeDisabled();
  await expect(page.getByText("This invitation is not taking RSVPs.")).toBeVisible();

  // The host keeps the guest list they already have.
  await host.page.goto(`${home(host.page.url())}/people`);
  await expect(host.page.getByText("Priya Nair")).toBeVisible();

  await host.context.close();
});

test("a host is told what deleting an event costs, and then its links say the event was deleted and no other event takes them", async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const host = await createPublished(browser, request, "delete-event", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "0",
    questions: [{ prompt: "Any dietary needs?", type: "text" }],
  });
  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Any dietary needs?").fill("No nuts");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible();

  // A custom link beside the random one, which the delete retires with it.
  const manage = host.page.url();
  const custom = `adas-birthday-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await setCustomLink(host.page, custom);

  await host.page.goto(manage);
  await openMore(host.page);
  await host.page.getByRole("button", { name: "Delete event" }).click();
  await expect(host.page.getByText("Delete “Ada’s birthday”?")).toBeVisible();
  await expect(host.page.getByText("One RSVP, and the answers with it, are deleted.")).toBeVisible();
  await host.page.getByRole("button", { name: "Delete it" }).click();
  await expect(host.page).toHaveURL(/\/dashboard$/);
  await expect(host.page.getByText("Ada’s birthday")).toHaveCount(0);

  // Both links stay retired, so no other event is ever given them, and say what became of the event.
  for (const link of [host.link, `/e/${custom}`]) {
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "This link is no longer valid" })).toBeVisible();
    await expect(page.getByText("This event has been deleted.")).toBeVisible();
  }
  const other = await createPublished(browser, request, "delete-event-other", { title: "Grace’s picnic", start: "2027-04-10T12:00" });
  await other.page.goto(`${home(other.page.url())}/settings`);
  await other.page.getByRole("textbox", { name: "Custom link" }).fill(custom);
  await other.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(other.page.getByText("That link is taken.")).toBeVisible({ timeout: 15_000 });
  await other.context.close();

  await host.context.close();
});

test("deleting an account takes its events and its guests' answers with it", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "delete-account", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "0",
  });
  await rsvp(page, host.link, "Priya Nair");

  await host.page.goto("/account");
  await host.page.getByRole("button", { name: "Delete account" }).click();
  await host.page.getByRole("alertdialog").getByLabel("Password").fill(PASSWORD);
  await host.page.getByRole("button", { name: "Delete my account" }).click();
  await expect(host.page).toHaveURL(/\/sign-in/);

  await page.goto(host.link);
  await expect(page.getByText("This event has been deleted.")).toBeVisible();
  await host.context.close();
});
