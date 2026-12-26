import { expectNoSeriousViolations } from "./axe";
import { createDraft, createPublished, publishInEditor } from "./events";
import { allMailTo, mailText, newHost } from "./hosts";
import { closeReply } from "./reply";
import { clientAddress, expect, test } from "./test";

// Inviting past guests again (0.10): on a new event's Invites, the host picks an earlier event of
// theirs and ticks whom to invite. Nobody this event has already is offered, nothing is sent, and a
// guest who stopped email comes without their address.

test("the guests of an earlier event are invited to the next, but for the address of one who stopped email", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "again", { title: "Ada’s supper", start: "2027-03-06T19:00", plusOnes: "0", askEmail: true });
  const guests = [
    { name: "Priya Nair", answer: "Going", email: newHost("again-priya").email },
    { name: "Mei Lin", answer: "Going", email: newHost("again-mei").email },
    { name: "Dev Patel", answer: "Can’t go", email: "" },
  ];
  for (const { name, answer, email } of guests) {
    const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
    await page.goto(host.link);
    await page.getByRole("button", { name: answer }).click();
    await page.getByLabel("Your name").fill(name);
    if (email) await page.getByLabel(/^Email/).fill(email);
    await page.getByRole("button", { name: "Send RSVP" }).click();
    await expect(page.getByText(answer === "Going" ? "You’re going!" : "We’ll miss you.")).toBeVisible({ timeout: 15_000 });
    await closeReply(page);
    await page.context().close();
  }
  // Mei stops email about the supper, from the foot of her confirmation.
  await expect.poll(async () => (await allMailTo(request, guests[1].email)).length, { timeout: 30_000 }).toBe(1);
  const [confirmation] = await allMailTo(request, guests[1].email);
  const stop = (await mailText(request, confirmation)).match(/https?:\/\/\S+\/m\/[A-Za-z0-9]{24}/)![0];
  const mei = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await mei.goto(stop);
  await mei.getByRole("button", { name: "Stop emails about this event" }).click();
  await expect(mei.getByText("Done. You will get no more email about Ada’s supper.")).toBeVisible({ timeout: 15_000 });
  await mei.context().close();

  const page = host.page;
  await createDraft(page, { title: "Ada’s next supper", start: "2027-06-05T19:00", plusOnes: "0" });
  const manage = page.url();
  await publishInEditor(page);
  await page.goto(`${manage}/invites`);
  await page.getByLabel("Invite guests from an earlier event").selectOption({ label: "Ada’s supper · March 6, 2027" });
  await page.getByRole("button", { name: "Show guests" }).click();
  const list = page.getByRole("list", { name: "Guests to invite again" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByRole("checkbox", { name: /^Priya Nair/ })).toBeChecked();
  await expect(list.getByRole("checkbox", { name: /^Dev Patel/ })).not.toBeChecked();
  await expect(list.getByRole("listitem").filter({ hasText: "Mei Lin" })).toContainText("Going · stopped email, so share their link yourself");
  await expect(list).not.toContainText(guests[1].email);
  await expectNoSeriousViolations(page, "the guests of an earlier event");

  await page.getByRole("button", { name: "Make 2 links" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Made 2 links." })).toBeVisible({ timeout: 15_000 });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  const row = (name: string) => page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) }).filter({ hasText: "/i/" });
  await expect(row("Priya Nair")).toContainText(guests[0].email);
  await expect(row("Mei Lin")).not.toContainText("@");
  // Made, and not sent: only Priya can be sent one.
  await expect(page.getByRole("button", { name: "Send to everyone not yet sent (1)" })).toBeVisible();
  await host.context.close();
});
