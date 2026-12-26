import { expectNoSeriousViolations } from "./axe";
import { createPublished, editSettings, openMore, openSettings } from "./events";
import { closeReply, openMyReply, rsvpSheet } from "./reply";
import { clientAddress, expect, test, type Browser, type Page } from "./test";

// The bring list (0.10): the host writes what they need, a thing a line, in Settings; guests who are
// coming take what they will bring on the event page, and never more than was asked for.

const EVENT = { title: "Ada’s picnic", start: "2027-03-06T12:00", plusOnes: "0" } as const;
const list = (page: Page) => page.locator('[data-section="bring"]');
const thing = (page: Page, name: string) => list(page).locator('[data-slot="bring-thing"]').filter({ hasText: name });

async function visitor(browser: Browser, link: string) {
  const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await page.goto(link);
  return page;
}

async function reply(page: Page, status: "Going" | "Can’t go", name: string) {
  await page.getByRole("button", { name: status }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText(status === "Going" ? "You’re going!" : "We’ll miss you.")).toBeVisible({ timeout: 15_000 });
  await closeReply(page);
}

const write = (page: Page, text: string) => editSettings(page, (sheet) => sheet.getByLabel("What guests can bring").fill(text));

test("guests take what they will bring, never more than is needed, and a change of plan frees it", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "bring", EVENT);
  const priya = await visitor(browser, host.link);
  await expect(list(priya)).toHaveCount(0);
  await write(host.page, "Salad\nDrinks x 3");

  // Someone who has not replied reads what is needed, and is told how to take some.
  await priya.reload();
  await expect(list(priya)).toContainText("Reply that you’re coming to pick what you’ll bring.");
  await expect(thing(priya, "Drinks")).toContainText("3 still needed");
  await expect(list(priya).getByRole("button")).toHaveCount(0);

  await reply(priya, "Going", "Priya Nair");
  await thing(priya, "Salad").getByRole("button", { name: "I’ll bring this Salad" }).click();
  await expect(thing(priya, "Salad")).toContainText("All taken care of · you");
  await thing(priya, "Drinks").getByRole("button", { name: "I’ll bring this Drinks" }).click();
  await thing(priya, "Drinks").getByRole("button", { name: "One more Drinks" }).click();
  await expect(thing(priya, "Drinks")).toContainText("1 needed · you (2)");
  await expectNoSeriousViolations(priya, "an event page with a bring list");

  // Mei's page still offers the last one after Priya has taken it: she is told, and shown it is gone.
  const mei = await visitor(browser, host.link);
  await reply(mei, "Going", "Mei Lin");
  await expect(thing(mei, "Drinks")).toContainText("1 needed · Priya Nair (2)");
  await thing(priya, "Drinks").getByRole("button", { name: "One more Drinks" }).click();
  await expect(thing(priya, "Drinks")).toContainText("All taken care of · you (3)");
  await thing(mei, "Drinks").getByRole("button", { name: "I’ll bring this Drinks" }).click();
  await expect(thing(mei, "Drinks")).toContainText("Someone else has just taken the last one.");
  await expect(thing(mei, "Drinks")).toContainText("All taken care of · Priya Nair (3)");

  // The host reads who brings what, and takes nothing from here.
  await host.page.goto(host.link);
  await expect(thing(host.page, "Salad")).toContainText("Priya Nair");
  await expect(list(host.page).getByRole("button")).toHaveCount(0);

  // Priya can no longer come: what she would have brought is needed again.
  await openMyReply(priya);
  const flow = rsvpSheet(priya);
  await flow.getByRole("button", { name: "Change my answer" }).click();
  await priya.getByRole("button", { name: "Can’t go" }).click();
  await flow.getByRole("button", { name: "Send RSVP" }).click();
  await expect(priya.getByText("We’ll miss you.")).toBeVisible({ timeout: 15_000 });
  await mei.reload();
  await expect(thing(mei, "Drinks")).toContainText("3 still needed");
  await expect(thing(mei, "Salad")).toContainText("1 needed");
  for (const page of [priya, mei]) await page.context().close();
  await host.context.close();
});

test("a thing renamed, or taken off and put back, keeps who brings it, and a duplicate asks afresh", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "bring-edit", EVENT);
  await write(host.page, "Salad\nDrinks");
  const priya = await visitor(browser, host.link);
  await reply(priya, "Going", "Priya Nair");
  await thing(priya, "Drinks").getByRole("button", { name: "I’ll bring this Drinks" }).click();
  await expect(thing(priya, "Drinks")).toContainText("you");

  await write(host.page, "Salad\nSoft drinks");
  await priya.reload();
  await expect(thing(priya, "Soft drinks")).toContainText("All taken care of · you");
  await write(host.page, "Salad");
  await priya.reload();
  await expect(thing(priya, "Soft drinks")).toHaveCount(0);
  await write(host.page, "Salad\nSoft drinks\nCake");
  await priya.reload();
  await expect(thing(priya, "Soft drinks")).toContainText("All taken care of · you");
  await expect(thing(priya, "Cake")).toContainText("1 needed");

  await openMore(host.page);
  await host.page.getByRole("button", { name: "Make a copy" }).click();
  await expect(host.page).toHaveURL(/\?from=/, { timeout: 15_000 });
  const settings = await openSettings(host.page);
  await expect(settings.getByLabel("What guests can bring")).toHaveValue("Salad\nSoft drinks\nCake");
  await priya.context().close();
  await host.context.close();
});
