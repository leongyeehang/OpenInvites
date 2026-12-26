import { expectNoSeriousViolations } from "./axe";
import { home, createPublished, openMore } from "./events";
import { mailCountTo, newHost } from "./hosts";
import { sql } from "./instances";
import { clientAddress, expect, test, type Browser, type Page } from "./test";

// An email the worker gave up on (0.9) is kept, and the event's hosts are told on the pages they send
// from. Giving up takes the better part of a day, so the test puts one there as the worker leaves it.
// Mail to a guest is known by their reply's mail token; mail to a host or the operator has none.
const giveUpOn = (eventId: string, to: string, kind?: "announcement" | "reminder") =>
  sql(`insert into mail_outbox (id, event_id, "to", subject, text, kind, mail_token, attempts, last_error, failed_at) values (gen_random_uuid(), '${eventId}', '${to}', 'Lost letter', 'Hello.', ${kind ? `'${kind}', (select mail_token from rsvp where event_id = '${eventId}' and email = '${to}')` : "null, null"}, 7, '550 no such user', now())`);

async function reply(browser: Browser, link: string, email: string): Promise<Page> {
  const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  await page.goto(link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText(`We’ll reach you at ${email}.`)).toBeVisible({ timeout: 15_000 });
  return page;
}

test("a host is told of email to guests that could not be sent, and tries it again or dismisses it", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "failed-mail", { title: "Ada’s birthday", start: "2027-03-06T19:00", plusOnes: "0", askEmail: true });
  const editor = host.page.url();
  const id = home(editor).split("/").pop()!;
  const [guest, gone] = [newHost("lost").email, newHost("gone").email];
  const notice = host.page.getByRole("note").filter({ hasText: "could not be sent" });

  const [priya, mei] = [await reply(browser, host.link, guest), await reply(browser, host.link, gone)];
  // Mail to a host, or a report about the event to the operator, is not theirs to see.
  giveUpOn(id, host.email);
  giveUpOn(id, "operator@example.test");
  await host.page.goto(`${home(editor)}/people`);
  await expect(host.page.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(notice).toHaveCount(0);

  giveUpOn(id, guest, "announcement");
  for (const page of ["/updates", "/invite", "/people"]) {
    await host.page.goto(`${home(editor)}${page}`);
    await expect(notice).toContainText(`1 email could not be sent, after trying for most of a day.“Lost letter”, to ${guest}`);
  }
  await expectNoSeriousViolations(host.page, "the failed mail notice");
  await notice.getByRole("button", { name: "Try again" }).click();
  await expect(notice).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(() => mailCountTo(request, guest), { timeout: 30_000 }).toBe(1);

  giveUpOn(id, gone, "announcement");
  await host.page.reload();
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toHaveCount(0, { timeout: 15_000 });
  expect(await mailCountTo(request, gone)).toBe(0);
  expect(sql(`select count(*) from mail_outbox where event_id = '${id}' and "to" = '${gone}' and failed_at is not null`).trim()).toBe("0");

  // Mail nobody is owed any more is neither shown nor sent: to a guest who took back their reply, and
  // about an event since called off.
  giveUpOn(id, gone, "announcement");
  await mei.getByRole("button", { name: "Remove my RSVP" }).click();
  await expect(mei.getByRole("button", { name: "Going" }).first()).toBeVisible({ timeout: 15_000 });
  await host.page.reload();
  await expect(host.page.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await host.page.goto(editor);
  await openMore(host.page);
  await host.page.getByRole("button", { name: "Cancel event" }).click();
  await host.page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(host.page.getByText("Cancelled", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => mailCountTo(request, guest), { timeout: 30_000 }).toBe(2);
  sql(`insert into mail_outbox (id, event_id, "to", subject, text, kind, mail_token) values (gen_random_uuid(), '${id}', '${guest}', 'Tomorrow', 'Hello.', 'reminder', (select mail_token from rsvp where event_id = '${id}' and email = '${guest}'))`);
  await expect.poll(() => sql(`select count(*) from mail_outbox where event_id = '${id}' and kind = 'reminder'`).trim(), { timeout: 90_000, intervals: [3_000] }).toBe("0");
  expect(await mailCountTo(request, guest)).toBe(2);
  await Promise.all([host.context.close(), priya.context().close(), mei.context().close()]);
});
