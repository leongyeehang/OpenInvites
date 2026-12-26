import { openPerson, home, createPublished, editSettings, setWhen } from "./events";
import { allMailTo, mailText, newHost } from "./hosts";
import { closeReply, openMyReply, replyBar } from "./reply";
import { expect, test, type APIRequestContext, type Page } from "./test";

// The email that confirms a guest's reply (0.9): once for each address they give, with when, where
// and their own link, which until then was shown once, on the device they replied from.

const EVENT = { title: "Ada’s birthday", start: "2027-03-06T19:00", location: "Ah Ma’s house", plusOnes: "0", askEmail: true } as const;

async function reply(page: Page, link: string, status: "Going" | "Maybe" | "Can’t go", email: string) {
  await page.goto(link);
  await page.getByRole("button", { name: status }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText(`We’ll reach you at ${email}.`)).toBeVisible({ timeout: 15_000 });
}

const mailCount = (request: APIRequestContext, email: string, count: number) =>
  expect.poll(async () => (await allMailTo(request, email)).length, { timeout: 30_000, message: `${count} emails to ${email}` }).toBe(count);

test("a guest who gives an email is sent their reply with the link that opens it anywhere, once", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "confirmation", EVENT);
  const email = newHost("confirmed").email;
  await reply(page, host.link, "Going", email);

  await mailCount(request, email, 1);
  const [mail] = await allMailTo(request, email);
  expect(mail.Subject).toBe("You’re going: Ada’s birthday");
  const text = await mailText(request, mail);
  expect(text).toContain("Hi Priya Nair,");
  expect(text).toContain("When: Sat");
  expect(text).toContain("Where: Ah Ma’s house");
  expect(text).toMatch(/To stop emails about this event: \S+\/m\//);

  // The link opens the event as them on another device, as it does for whoever lost the page.
  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(text.match(/https?:\/\/\S+\/r\/\S+/)![0]);
  await expect(replyBar(elsewhere)).toContainText("You’re going");

  // Changing the answer with the same address sends nothing more; a new address is told.
  await openMyReply(elsewhere);
  await elsewhere.getByRole("button", { name: "Change my answer" }).click();
  await elsewhere.getByRole("button", { name: "Maybe" }).click();
  await elsewhere.getByRole("button", { name: "Send RSVP" }).click();
  await expect(elsewhere.getByText("You’re a maybe.")).toBeVisible({ timeout: 15_000 });
  const second = newHost("confirmed-again").email;
  await elsewhere.getByRole("button", { name: "Edit details" }).click();
  await elsewhere.getByLabel("Email").fill(second);
  await elsewhere.getByRole("button", { name: "Send RSVP" }).click();
  await expect(elsewhere.getByText(`We’ll reach you at ${second}.`)).toBeVisible({ timeout: 15_000 });
  await mailCount(request, second, 1);
  expect((await allMailTo(request, second))[0].Subject).toBe("You’re a maybe: Ada’s birthday");
  expect(await allMailTo(request, email)).toHaveLength(1);
  await Promise.all([host.context.close(), elsewhere.context().close()]);
});

test("a guest who can’t come is sent nothing, and one who waits for approval is told so", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "confirmation-pending", { ...EVENT, approval: true });
  const [cant, waiting] = [newHost("cant").email, newHost("waiting").email];
  for (const [status, email] of [["Can’t go", cant], ["Going", waiting]] as const) {
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(host.link);
    await guest.getByRole("button", { name: status }).click();
    await guest.getByLabel("Your name").fill("Mei Lin");
    await guest.getByLabel("Email").fill(email);
    await guest.getByRole("button", { name: "Send RSVP" }).click();
    await expect(guest.getByText(`We’ll reach you at ${email}.`)).toBeVisible({ timeout: 15_000 });
    await guest.context().close();
  }
  await mailCount(request, waiting, 1);
  expect((await allMailTo(request, waiting))[0].Subject).toBe("Your reply to Ada’s birthday is with the host");
  // The outbox sends in the order it was given mail, so theirs would have come first.
  expect(await allMailTo(request, cant)).toEqual([]);
  await host.context.close();
});

// The reply and its answers are saved together, so a question the host takes off while a guest is
// answering it can no longer leave a reply its guest has no link to.
test("a reply is saved whole when the host removes a question the guest is answering", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "question-gone", { title: "Ada’s birthday", start: "2027-03-06T19:00", plusOnes: "0", questions: [{ prompt: "Any dietary needs?" }, { prompt: "A song for the playlist?" }] });
  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Any dietary needs?").fill("No peanuts");
  await page.getByLabel("A song for the playlist?").fill("Home");

  await editSettings(host.page, async (sheet) => {
    await sheet.getByRole("button", { name: "Remove question" }).first().click();
  });

  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
  await closeReply(page);
  await page.reload();
  await expect(replyBar(page)).toContainText("You’re going");
  await host.page.goto(`${home(host.page)}/people`);
  await expect(host.page.getByText("Priya Nair")).toHaveCount(1);
  await openPerson(host.page, "Priya Nair");
  await expect(host.page.getByText("Home", { exact: true })).toBeVisible();
  await expect(host.page.getByText("No peanuts")).toHaveCount(0);
  await host.context.close();
});

// A calendar given the file again after the host moves the event takes it for the newer one.
test("the calendar file counts up with each change", async ({ page, browser, request }) => {
  const host = await createPublished(browser, request, "ics-sequence", EVENT);
  const sequence = async () => Number((await (await page.request.get(`${host.link}/calendar.ics`)).text()).match(/^SEQUENCE:(\d+)/m)![1]);
  const before = await sequence();
  // The count is in whole seconds, and the event was published just now.
  await page.waitForTimeout(1_000);
  await setWhen(host.page, { start: "2027-03-07T19:00" });
  expect(await sequence()).toBeGreaterThan(before);
  await host.context.close();
});
