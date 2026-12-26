import { home, APPROVAL, createPublished, type DraftFields, editSettings, expectHeadcount, expectPeople, openPerson } from "./events";
import { latestMailTo, linkIn, newHost } from "./hosts";
import { clientAddress, expect, test, type Browser, type Page } from "./test";
import { closeReply, openMyReply } from "./reply";

// Ticket 07 (M3): approval. With approval on, a reply waits for the host; the guest sees the
// invitation and their own reply, but not the guest list or the comments, until the host approves
// it, which applies the capacity and tells the guest by email. A declined guest is told on the
// page and nowhere else. Every guest is on a device of their own, reaching the instance from an
// address of their own. Each test runs at 390 pixels in the mobile project and at desktop width
// in the other.

const WAITING = "Your reply is waiting for the host’s approval.";
const LIST_WAITING = "Once the host approves your reply you’ll see who’s coming.";
const COMMENTS_WAITING = "Once the host approves your reply you can join the conversation.";
const DECLINED = "The host wasn’t able to accept your reply.";

const SUPPER = { title: "Ada’s supper club", start: "2027-03-06T19:00", plusOnes: "1", askEmail: true, approval: true } satisfies DraftFields;

// A guest on a device of their own.
async function newGuest(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } });
  return context.newPage();
}

// A Going reply on the Poster's steps: the name (and an email), then who they bring when the event
// allows plus-ones, then Send.
async function replyGoing(page: Page, link: string, name: string, email?: string) {
  await page.goto(link);
  await page.getByRole("button", { name: "Going", exact: true }).click();
  await page.getByLabel("Your name").fill(name);
  if (email) await page.getByLabel("Email").fill(email);
  if (await page.getByRole("button", { name: "Continue" }).isVisible()) {
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("radio", { name: "Just me" }).click();
  }
  await page.getByRole("button", { name: "Send RSVP" }).click();
}

// The host's word on one guest, in the panel opened from the part of the People page the guest is in.
async function decide(hostPage: Page, from: "pending" | "declined", name: string, button: "Approve" | "Decline") {
  const panel = await openPerson(hostPage, name, from);
  await panel.getByRole("button", { name: button }).click();
  await expect(panel.getByRole("button", { name: button })).toHaveCount(0, { timeout: 15_000 });
}

// The host turns approval on or off in the event's Settings.
async function setApproval(hostPage: Page, manage: string, on: boolean) {
  await hostPage.goto(manage);
  await editSettings(hostPage, async () => {
    await hostPage.getByLabel(APPROVAL).setChecked(on);
  });
}

async function closeAll(...pages: Page[]) {
  for (const page of pages) await page.context().close();
}

test("a reply waits for the host, who approves it with an email; a guest waiting or declined can neither read nor post comments, even by a crafted request, until approved", async ({
  browser,
  request,
}) => {
  test.slow();
  const host = await createPublished(browser, request, "approval-walk", SUPPER);
  const manage = host.page.url();
  const guests = `${home(manage)}/people`;
  const [asha, mei, visitor] = [await newGuest(browser), await newGuest(browser), await newGuest(browser)];
  const ashaEmail = newHost("approval-asha").email;

  // Asha replies Going: her reply waits, the guest list and the comments stay locked for her with
  // their own lines, and there is no comment form.
  await replyGoing(asha, host.link, "Asha Menon", ashaEmail);
  await expect(asha.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  await expect(asha.getByText(LIST_WAITING)).toBeVisible();
  await expect(asha.getByText(COMMENTS_WAITING)).toBeVisible();
  await expect(asha.getByLabel("Add a comment")).toHaveCount(0);
  // The host is told she is waiting for them.
  await expect
    .poll(() => latestMailTo(request, host.email), { timeout: 30_000, message: "the host told Asha is waiting" })
    .toContain("Asha Menon replied to Ada’s supper club: Going, and is waiting for your approval.");

  // The host sees her under To approve, first of the filters, and the dashboard counts her.
  await host.page.goto("/dashboard");
  await expect(host.page.getByRole("region", { name: "Next up", exact: true }).getByText("1 to approve", { exact: true })).toBeVisible();
  await host.page.goto(guests);
  await expect(host.page.getByRole("navigation", { name: "Show" }).getByRole("link").nth(1)).toHaveText("To approve 1");
  await expectPeople(host.page, { "To approve": 1, Going: 0 });
  await decide(host.page, "pending", "Asha Menon", "Approve");
  await openPerson(host.page, "Asha Menon", "going");
  // The host's decision is not a change of hers: her panel says when she replied, and no more.
  const ashaRow = host.page.locator('[data-slot="person"]');
  await expect(ashaRow).toContainText("Replied");
  await expect(ashaRow).not.toContainText("Changed");

  await expectPeople(host.page, { "To approve": 0, Going: 1 });

  // Back on her page she is Going with the list open, and Mailpit has "You're in" with the event's
  // path.
  await asha.reload();
  await openMyReply(asha);
  await expect(asha.getByRole("heading", { name: "You’re going!" })).toBeVisible();
  await closeReply(asha);
  await expect(asha.getByText("1 person expected")).toBeVisible();
  await expect(asha.getByLabel("Add a comment")).toBeVisible();
  const mail = await latestMailTo(request, ashaEmail);
  expect(mail).toContain("You’re in: the host approved your reply to Ada’s supper club.");
  expect(mail).toContain("You said Going.");
  expect(new URL(linkIn(mail)).pathname).toBe(new URL(host.link).pathname);

  // Asha's comment, caught on its way to the server and stopped there, to be sent again exactly as
  // it was from other browsers.
  const comment = "Who’s bringing dessert?";
  let sent: { headers: Record<string, string>; body: Buffer } | undefined;
  await asha.route(host.link, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent = { headers: route.request().headers(), body: route.request().postDataBuffer()! };
    await route.abort();
  });
  await asha.getByLabel("Add a comment").fill(comment);
  await asha.getByRole("button", { name: "Post", exact: true }).click();
  await expect.poll(() => sent !== undefined).toBe(true);
  await asha.unrouteAll({ behavior: "ignoreErrors" });
  const replay = async (from: Page) => {
    const response = await from.request.post(host.link, {
      headers: Object.fromEntries(
        ["next-action", "next-router-state-tree", "content-type", "accept", "origin"]
          .filter((name) => sent!.headers[name] !== undefined)
          .map((name) => [name, sent!.headers[name]]),
      ),
      data: sent!.body,
    });
    expect(response.ok()).toBe(true);
    return response.text();
  };
  // Someone who has not replied is refused.
  await visitor.goto(host.link);
  expect(await replay(visitor)).toContain('"error":"closed"');

  // Mei replies Going, and waits. The page she is sent holds nobody's name, and her crafted
  // comment is refused as the visitor's was.
  await replyGoing(mei, host.link, "Mei Lin");
  await expect(mei.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  expect(await (await mei.request.get(host.link)).text()).not.toContain("Asha Menon");
  expect(await replay(mei)).toContain('"error":"closed"');
  // The list Asha sees leaves Mei out while she waits, in its names and in its count.
  await asha.reload();
  await expect(asha.getByText("1 person expected")).toBeVisible();
  await expect(asha.getByText("Mei Lin")).toHaveCount(0);

  // The host declines her: her page says so, with the list and the comments still locked, and her
  // crafted comment is still refused.
  await decide(host.page, "pending", "Mei Lin", "Decline");
  await openPerson(host.page, "Mei Lin", "declined");
  await expectPeople(host.page, { Declined: 1 });
  await mei.reload();
  await openMyReply(mei);
  await expect(mei.getByRole("heading", { name: DECLINED })).toBeVisible();
  await expect(mei.getByRole("button", { name: "Change my answer" })).toBeVisible();
  await expect(mei.getByRole("button", { name: "Remove my RSVP" })).toBeVisible();
  await expect(mei.getByLabel("Add a comment")).toHaveCount(0);
  expect(await (await mei.request.get(host.link)).text()).not.toContain("Asha Menon");
  expect(await replay(mei)).toContain('"error":"closed"');

  // No comment appeared from any of it; the same post from Asha's browser is taken, so what was
  // refused was the action itself. The list Asha sees still leaves Mei out, declined.
  await asha.reload();
  await expect(asha.getByText(comment)).toHaveCount(0);
  await expect(asha.getByText("1 person expected")).toBeVisible();
  await expect(asha.getByText("Mei Lin")).toHaveCount(0);
  expect(await replay(asha)).toContain('"posted":true');
  await asha.reload();
  await expect(asha.getByText(comment)).toHaveCount(1);

  // The host changes their mind and approves Mei from Declined: the list and the comments open.
  await decide(host.page, "declined", "Mei Lin", "Approve");
  await openPerson(host.page, "Mei Lin", "going");
  await mei.reload();
  await openMyReply(mei);
  await expect(mei.getByRole("heading", { name: "You’re going!" })).toBeVisible();
  await expect(mei.getByText("2 people expected")).toBeVisible();
  await expect(mei.getByText(comment)).toBeVisible();

  await closeAll(asha, mei, visitor, host.page);
});

test("approving applies the capacity, with the waitlist's email, and turning approval off approves the reply still waiting, in turn", async ({
  browser,
  request,
}) => {
  test.slow();
  const host = await createPublished(browser, request, "approval-capacity", { ...SUPPER, title: "Supper for one", plusOnes: "0", capacity: "1" });
  const manage = host.page.url();
  const guests = `${home(manage)}/people`;
  const [arjun, bea, chen, dev] = [await newGuest(browser), await newGuest(browser), await newGuest(browser), await newGuest(browser)];
  const beaEmail = newHost("approval-bea").email;
  const chenEmail = newHost("approval-chen").email;
  const devEmail = newHost("approval-dev").email;

  // Two Going replies wait, and neither takes the one place while it waits.
  await replyGoing(arjun, host.link, "Arjun Rao");
  await expect(arjun.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  await replyGoing(bea, host.link, "Bea Lim", beaEmail);
  await expect(bea.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  await expect(bea.getByText(/^This event is full\./)).toHaveCount(0);

  // Arjun approved takes the place; Bea approved after him waits for one, and is told her place.
  await host.page.goto(guests);
  await expectHeadcount(host.page, "0 people expected", "1 place left of 1");
  await decide(host.page, "pending", "Arjun Rao", "Approve");
  await openPerson(host.page, "Arjun Rao", "going");
  await decide(host.page, "pending", "Bea Lim", "Approve");
  await openPerson(host.page, "Bea Lim", "waitlisted");
  await expectHeadcount(host.page, "1 person expected", "No places left of 1");
  await expectPeople(host.page, { Going: 1, Maybe: 0, "Can’t go": 0, Waitlist: 1 });
  const beaMail = await latestMailTo(request, beaEmail);
  expect(beaMail).toContain("The host approved your reply to Supper for one, but the event is full, so you’re number 1 on the waitlist.");
  expect(new URL(linkIn(beaMail)).pathname).toBe(new URL(host.link).pathname);
  await bea.reload();
  await openMyReply(bea);
  await expect(bea.getByRole("heading", { name: "You’re on the waitlist, number 1." })).toBeVisible();

  // The event is full now. A guest whose reply waits for the host is told it joins the waitlist once
  // approved.
  await chen.goto(host.link);
  await expect(chen.getByText("This event is full. A Going reply joins the waitlist once the host approves it.")).toBeVisible();
  await expect(chen.getByText("This event is full. You can join the waitlist.")).toHaveCount(0);

  // Chen's reply and then Dev's wait when the host turns approval off: both are approved, in the
  // order they replied, behind Bea.
  await replyGoing(chen, host.link, "Chen Wei", chenEmail);
  await expect(chen.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  await replyGoing(dev, host.link, "Dev Patel", devEmail);
  await expect(dev.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  await setApproval(host.page, manage, false);
  expect(await latestMailTo(request, chenEmail)).toContain("so you’re number 2 on the waitlist.");
  expect(await latestMailTo(request, devEmail)).toContain("so you’re number 3 on the waitlist.");
  await chen.reload();
  await openMyReply(chen);
  await expect(chen.getByRole("heading", { name: "You’re on the waitlist, number 2." })).toBeVisible();
  await dev.reload();
  await openMyReply(dev);
  await expect(dev.getByRole("heading", { name: "You’re on the waitlist, number 3." })).toBeVisible();
  await expectPeople(host.page, { Waitlist: 3 });
  await expect(host.page.getByRole("link", { name: /^To approve/ })).toHaveCount(0);

  // Turning it on again changes no reply.
  await setApproval(host.page, manage, true);
  await expectPeople(host.page, { "To approve": 0, Going: 1, Waitlist: 3 });

  await closeAll(arjun, bea, chen, dev, host.page);
});

test("the Broadsheet confirms a reply waiting for the host, which still waits once changed, then says it was declined, and one replied again waits again", async ({
  browser,
  request,
}) => {
  test.slow();
  const host = await createPublished(browser, request, "approval-broadsheet", {
    layout: "Broadsheet",
    title: "Supper at Mei’s",
    start: "2027-03-06T19:00",
    plusOnes: "0",
    approval: true,
  });
  const priya = await newGuest(browser);

  const reply = async () => {
    await priya.getByRole("radio", { name: "I’ll be there", exact: true }).check();
    await priya.getByLabel("Your name").fill("Priya Nair");
    await priya.getByRole("button", { name: "Post my reply" }).click();
    await expect(priya.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  };
  await priya.goto(host.link);
  await reply();
  await expect(priya.getByText(WAITING)).toHaveCount(1);
  await expect(priya.getByText(LIST_WAITING)).toBeVisible();

  // Changed to Maybe, the reply still waits, and the host is told it still waits.
  await priya.getByRole("button", { name: "Change answer" }).click();
  await priya.getByRole("radio", { name: "Maybe", exact: true }).check();
  await priya.getByRole("button", { name: "Post my reply" }).click();
  await expect(priya.getByRole("heading", { name: WAITING })).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(() => latestMailTo(request, host.email), { timeout: 30_000, message: "the host told Priya's changed reply still waits" })
    .toContain("Priya Nair’s reply to Supper at Mei’s is now Maybe. It is still waiting for your approval.");

  await decide(host.page, "pending", "Priya Nair", "Decline");
  await openPerson(host.page, "Priya Nair", "declined");
  await priya.reload();
  await expect(priya.getByRole("heading", { name: DECLINED })).toBeVisible();

  // Changed to Can't go, the reply is still declined, and the host is told so.
  await priya.getByRole("button", { name: "Change answer" }).click();
  await priya.getByRole("radio", { name: "Can’t make it", exact: true }).check();
  await priya.getByRole("button", { name: "Post my reply" }).click();
  await expect(priya.getByRole("heading", { name: DECLINED })).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(() => latestMailTo(request, host.email), { timeout: 30_000, message: "the host told Priya's changed reply is still declined" })
    .toContain("Priya Nair’s declined reply to Supper at Mei’s is now Can’t go. They are not on the guest list unless you approve the reply.");

  // Withdrawn and sent again, the reply waits for the host again.
  await priya.getByRole("button", { name: "Remove my RSVP" }).click();
  await expect(priya.getByRole("radio", { name: "I’ll be there", exact: true })).not.toBeChecked();
  await reply();

  await closeAll(priya, host.page);
});

test("the Thread promises to ask the host, then says the reply was declined, in its own voice, and counts neither among the replies", async ({
  browser,
  request,
}) => {
  test.slow();
  const host = await createPublished(browser, request, "approval-thread", {
    layout: "Thread",
    email: "none",
    title: "Ada’s party",
    start: "2027-03-06T15:00",
    plusOnes: "0",
    approval: true,
  });
  const guests = `${home(host.page.url())}/people`;
  const [mei, priya] = [await newGuest(browser), await newGuest(browser)];
  const doneBubble = (page: Page) => page.locator('[data-slot="done"]');
  const replyAlone = async (page: Page, name: string) => {
    await page.goto(host.link);
    await page.getByRole("button", { name: "Going", exact: true }).click();
    await page.getByLabel("Your name").fill(name);
    await page.getByRole("button", { name: "Send", exact: true }).click();
  };
  // What an approved guest's page counts: the replies in its header, and the names in its list.
  const countedFor = async (page: Page) => {
    await page.reload();
    await expect(page.getByText("Invitation · 1 reply", { exact: true })).toBeVisible();
    await expect(page.locator('[data-slot="guests"]').getByText("Priya Nair")).toHaveCount(0);
  };

  // Mei is approved, so her page shows the replies.
  await replyAlone(mei, "Mei Lin");
  await expect(doneBubble(mei)).toContainText("Thanks, Mei! I’ll check with the host and let you know.", { timeout: 15_000 });
  await decide(host.page, "pending", "Mei Lin", "Approve");
  await openPerson(host.page, "Mei Lin", "going");
  await mei.reload();
  await expect(doneBubble(mei)).toContainText("You’re in, Mei!");

  // Priya's reply waits: the Thread promises to ask, and Mei's page counts only Mei.
  await replyAlone(priya, "Priya Nair");
  const promise = "Thanks, Priya! I’ll check with the host and let you know.";
  await expect(doneBubble(priya)).toContainText(promise, { timeout: 15_000 });
  await expect(priya.getByText(promise)).toHaveCount(1);
  await expect(priya.getByText(LIST_WAITING)).toBeVisible();
  await countedFor(mei);

  // Declined, Priya is told so in the Thread's done bubble, and still not counted.
  await decide(host.page, "pending", "Priya Nair", "Decline");
  await openPerson(host.page, "Priya Nair", "declined");
  await priya.reload();
  await expect(doneBubble(priya)).toContainText(DECLINED);
  await expect(priya.getByRole("button", { name: "Edit my details" })).toBeVisible();
  await countedFor(mei);

  await closeAll(mei, priya, host.page);
});
