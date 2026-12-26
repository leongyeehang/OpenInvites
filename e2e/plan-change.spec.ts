import { expectNoSeriousViolations } from "./axe";
import { createPublished, setWhen, setWhere } from "./events";
import { mailCountTo, mailText, mailTo, newHost } from "./hosts";
import { clientAddress, expect, test, type Browser, type Page } from "./test";

// A new time or place (0.9): the host is asked whether to tell the guests who knew the old one, on
// the editor, until they answer; nothing is sent without their press.

const EVENT = { title: "Ada’s birthday", start: "2027-03-06T19:00", location: "Ah Ma’s house", plusOnes: "0", askEmail: true } as const;
const notice = (page: Page) => page.locator('[data-slot="plan-change"]');

async function reply(browser: Browser, link: string, status: "Going" | "Can’t go", name: string, email?: string) {
  const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await page.goto(link);
  await page.getByRole("button", { name: status }).click();
  await page.getByLabel("Your name").fill(name);
  if (email) await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText(status === "Going" ? "You’re going!" : "We’ll miss you.")).toBeVisible({ timeout: 15_000 });
  await page.context().close();
}

test("the guests who knew the old time are emailed the new one beside it, when the host says so", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "plan-change", EVENT);
  // Nobody has replied yet, so there is nobody to tell.
  await setWhere(host.page, "The park");
  await expect(notice(host.page)).toHaveCount(0);

  // Priya replies to the event at the park, and is told against that, not the house before it.
  const [going, cant, later] = [newHost("told").email, newHost("cant").email, newHost("later").email];
  await reply(browser, host.link, "Going", "Priya Nair", going);
  await reply(browser, host.link, "Can’t go", "Arjun Rao", cant);
  await reply(browser, host.link, "Going", "No Email");
  await setWhen(host.page, { start: "2027-03-07T18:00" });
  await setWhere(host.page, "The beach");
  await expect(notice(host.page)).toContainText("Your guests still have the old time and place.");
  await expect(notice(host.page)).toContainText("1 guest can’t be emailed from here.");
  await expectNoSeriousViolations(host.page, "the plan change notice");
  // Whoever replies now has read the new plan.
  await reply(browser, host.link, "Going", "Mei Lin", later);

  await host.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await notice(host.page).getByRole("button", { name: "Copy a message" }).click();
  await expect(notice(host.page).getByRole("button", { name: "Copied" })).toBeVisible();
  const copied = await host.page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("New place: The beach\nBefore: The park");
  expect(copied).toContain(host.link);

  expect(await mailCountTo(request, going)).toBe(0);
  await notice(host.page).getByRole("button", { name: "Email 1 guest" }).click();
  await expect(notice(host.page)).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(() => mailCountTo(request, going), { timeout: 30_000 }).toBe(1);
  const [mail] = await mailTo(request, going);
  expect(mail.Subject).toBe("New time and place: Ada’s birthday");
  expect(await mailText(request, mail)).toMatch(/New time: Sun.*\nBefore: Sat.*\n\nNew place: The beach\nBefore: The park/);
  expect(await mailCountTo(request, cant)).toBe(0);
  expect(await mailCountTo(request, later)).toBe(0);
  await host.page.reload();
  await expect(notice(host.page)).toHaveCount(0);
  await host.context.close();
});

test("a change taken back needs no telling, and the host can say the guests know", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "plan-back", EVENT);
  const guest = newHost("not-told").email;
  await reply(browser, host.link, "Going", "Priya Nair", guest);
  await setWhere(host.page, "The park");
  await expect(notice(host.page)).toContainText("Your guests still have the old place.");
  await setWhere(host.page, "Ah Ma’s house");
  await expect(notice(host.page)).toHaveCount(0, { timeout: 15_000 });

  await setWhen(host.page, { start: "2027-03-06T20:00" });
  await expect(notice(host.page)).toContainText("Your guests still have the old time.");
  await host.page.reload();
  await notice(host.page).getByRole("button", { name: "They already know" }).click();
  await expect(notice(host.page)).toHaveCount(0, { timeout: 15_000 });
  expect(await mailCountTo(request, guest)).toBe(0);
  await host.context.close();
});
