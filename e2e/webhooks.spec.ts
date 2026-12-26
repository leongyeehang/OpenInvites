import { createHmac } from "node:crypto";
import { createPublished } from "./events";
import { newHost } from "./hosts";
import { closeReply, openMyReply, rsvpSheet } from "./reply";
import { clientAddress, expect, test, type APIRequestContext } from "./test";

// Webhooks (0.10, ADR-0011): the test instance has one address set (compose.yaml, `hooks`), which
// keeps what it is sent. Every test's events reach it, so this reads its own event's.

type Kept = { path: string; headers: Record<string, string>; body: string };

const SECRET = "test-profile-only-webhook-secret";

async function sentAbout(request: APIRequestContext, eventId: string) {
  const kept = (await (await request.get("http://localhost:8026")).json()) as Kept[];
  return kept.map((each) => ({ ...each, message: JSON.parse(each.body) })).filter(({ message }) => message.event.id === eventId);
}

test("the operator's other app is told of an event, a reply and a comment, signed, and with no way to reach a guest", async ({ browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "webhooks", { title: "Ada’s birthday", start: "2027-03-06T19:00", plusOnes: "0", askEmail: true });
  const id = new URL(host.page.url()).pathname.split("/")[2];
  const guest = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": clientAddress() } })).newPage();
  const { email } = newHost("webhooks-mei");
  await guest.goto(host.link);
  await guest.getByRole("button", { name: "Going" }).click();
  await guest.getByLabel("Your name").fill("Mei Lin");
  await guest.getByLabel("Email").fill(email);
  await guest.getByRole("button", { name: "Send RSVP" }).click();
  await expect(guest.getByText("You’re going!")).toBeVisible({ timeout: 15_000 });
  await closeReply(guest);
  await guest.getByLabel("Add a comment").fill("See you there");
  await guest.getByRole("button", { name: "Post" }).click();

  // A change the hosts are not emailed about.
  await expect(guest.getByText("See you there")).toBeVisible();
  await openMyReply(guest);
  await rsvpSheet(guest).getByRole("button", { name: "Edit details" }).click();
  await rsvpSheet(guest).getByLabel("Your name").fill("Mei Lin Tan");
  await rsvpSheet(guest).getByRole("button", { name: "Send RSVP" }).click();

  await expect.poll(async () => (await sentAbout(request, id)).map(({ message }) => message.type), { timeout: 20_000 }).toEqual(["event.published", "reply.saved", "comment.added", "reply.saved"]);
  const sent = await sentAbout(request, id);
  expect(sent[1].message).toMatchObject({ event: { title: "Ada’s birthday", state: "published" }, reply: { name: "Mei Lin", status: "going", approval: "approved", plusOnes: 0 }, previous: null });
  expect(sent[2].message.comment).toEqual({ name: "Mei Lin", body: "See you there" });
  expect(sent[3].message).toMatchObject({ reply: { name: "Mei Lin Tan" }, previous: { name: "Mei Lin" } });
  for (const { path, headers, body } of sent) {
    expect(path).toBe("/openinvites");
    expect(headers["x-openinvites-signature"]).toBe(`v1=${createHmac("sha256", SECRET).update(`${headers["x-openinvites-timestamp"]}.${body}`).digest("hex")}`);
    expect(body).not.toContain(email);
    expect(body).not.toContain(new URL(host.link).pathname);
  }
  await Promise.all([host.context.close(), guest.context().close()]);
});
