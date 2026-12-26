import { expect, expectNotFoundAsSent, test, type Page } from "./test";
import { createDraft, createPublished, editSettings, expectReplies, nextUp } from "./events";
import { signUpVerified } from "./hosts";
import { openMyReply, replyBar } from "./reply";

// The RSVP flow: the steps and the confirmation in the sheet that rises from the reply bar (its
// own behaviour is rsvp-sheet.spec.ts's). A guest coming back finds their answer in the bar, and
// Change opens it. The guest drives the test's own page, so the whole flow runs at 390 pixels in
// the mobile project and at desktop width in the other.

const EDIT_LINK = /^https?:\/\/\S+\/r\/\S+$/;

// How the host's event stands, on the dashboard's Next up card.
const counts = nextUp;

test("a guest goes, brings someone, and lands on a confirmation with an edit link", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "rsvp-going", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "2",
    requirePlusOneNames: true,
    askEmail: true,
  });

  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByLabel("Email").fill("priya at example");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByText("You can bring up to 2 people.")).toBeVisible();
  await page.getByRole("radio", { name: "+1" }).click();
  await page.getByLabel("Guest 1").fill("Arjun");
  await page.getByRole("button", { name: "Send RSVP" }).click();

  // The address is wrong, so the guest is taken back to the step that holds the field, not left
  // staring at a message about something they cannot see.
  await expect(page.getByText("That does not look like an email address.")).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.getByLabel("Email").fill("priya@example.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Send RSVP" }).click();

  await expect(page.getByText("You’re going!")).toBeVisible();
  await expect(page.getByText("Priya Nair, plus one more.")).toBeVisible();
  await expect(page.getByText("Bringing Arjun.")).toBeVisible();
  await expect(page.getByText("We’ll reach you at priya@example.test.")).toBeVisible();
  await expect(page.getByText(EDIT_LINK)).toBeVisible();

  // The host counts the guest and the person they bring.
  await expectReplies(await counts(host.page), 1, 0, 0);
  await expect((await counts(host.page)).getByText("2 people expected")).toBeVisible();

  // Coming back on the same device finds the answer rather than an empty form.
  await page.reload();
  await expect(replyBar(page)).toContainText("You’re going");
  await openMyReply(page);
  await expect(page.getByText("You’re going!")).toBeVisible();
  await page.getByRole("button", { name: "Edit details" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Priya Nair");
  await expect(page.getByLabel("Email")).toHaveValue("priya@example.test");

  await host.context.close();
});

test("a guest who can’t go answers in one step and is never asked who they are bringing", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "rsvp-cant", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "2",
  });

  await page.goto(host.link);
  await page.getByRole("button", { name: "Can’t go" }).click();
  await page.getByLabel("Your name").fill("Mei Lin");
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await page.getByRole("button", { name: "Send RSVP" }).click();

  await expect(page.getByText("We’ll miss you.")).toBeVisible();
  await expect(page.getByText("Mei Lin, marked as can’t go.")).toBeVisible();

  const upcoming = await counts(host.page);
  await expectReplies(upcoming, 0, 0, 1);
  await expect(upcoming.getByText("no one expected yet")).toBeVisible();

  await host.context.close();
});

test("answering again from the same device replaces the earlier RSVP", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "rsvp-again", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "2",
  });

  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: "+1" }).click();
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible();

  await page.getByRole("button", { name: "Change my answer" }).click();
  await page.getByRole("button", { name: "Maybe" }).click();
  // The name is kept: changing an answer does not ask for it again.
  await expect(page.getByLabel("Your name")).toHaveValue("Priya Nair");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: "Just me" }).click();
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re a maybe.")).toBeVisible();

  // One guest, not two, and a maybe never joins the headcount.
  const upcoming = await counts(host.page);
  await expectReplies(upcoming, 0, 1, 0);
  await expect(upcoming.getByText("no one expected yet")).toBeVisible();

  await host.context.close();
});

test("the edit link opens the RSVP on a device that has never seen the invitation", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "rsvp-editlink", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "0",
  });

  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  const editLink = (await page.getByText(EDIT_LINK).textContent())!.trim();

  const elsewhere = await browser.newContext();
  const elsewherePage = await elsewhere.newPage();
  await elsewherePage.goto(editLink);
  // The token does its work and gets out of the way.
  await expect(elsewherePage).toHaveURL(host.link);
  await expect(replyBar(elsewherePage)).toContainText("You’re going");
  await openMyReply(elsewherePage);
  await expect(elsewherePage.getByText("You’re going!")).toBeVisible();

  await elsewherePage.getByRole("button", { name: "Edit details" }).click();
  await elsewherePage.getByLabel("Your name").fill("Priya N.");
  await elsewherePage.getByRole("button", { name: "Send RSVP" }).click();
  await expect(elsewherePage.getByText("Priya N., just you.")).toBeVisible();

  // Still one guest, and the first device sees the change.
  await expectReplies(await counts(host.page), 1, 0, 0);
  await page.reload();
  await openMyReply(page);
  await expect(page.getByText("Priya N., just you.")).toBeVisible();

  await elsewhere.close();
  await host.context.close();
});

// Notes how the confirmation's Remove stands the moment it is drawn, however soon that changes.
async function watchForRemove(page: Page) {
  await page.evaluate(() => {
    const seen = window as unknown as { removeAsDrawn?: "enabled" | "disabled" };
    new MutationObserver((_, observer) => {
      const remove = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Remove my RSVP");
      if (!remove) return;
      seen.removeAsDrawn = remove.disabled ? "disabled" : "enabled";
      observer.disconnect();
    }).observe(document.body, { subtree: true, childList: true });
  });
}

// The confirmation is drawn as soon as the answer is saved, while the page behind it is still
// being drawn again. Remove is for the RSVP just saved and nothing is being removed, so it is
// there to be pressed from the start: drawn disabled until the page caught up, it was passed
// over by a guest going on by keyboard (keyboard.spec.ts walks to it on each layout).
const ANSWERS = {
  Poster: { going: ["button", "Going"], send: "Send RSVP" },
  Broadsheet: { going: ["radio", "I’ll be there"], send: "Post my reply" },
  Thread: { going: ["button", "Going"], send: "Send" },
} as const;

for (const layout of ["Poster", "Broadsheet", "Thread"] as const) {
  test(`a saved answer's confirmation offers Remove from the moment it is drawn, on the ${layout}`, async ({ page, browser, request }) => {
    test.slow();
    const host = await createPublished(browser, request, `rsvp-remove-ready-${layout.toLowerCase()}`, {
      email: "none",
      title: "Ada’s birthday",
      start: "2027-03-06T19:00",
      plusOnes: "0",
      ...(layout === "Poster" ? {} : { layout }),
    });
    const { going, send } = ANSWERS[layout];

    await page.goto(host.link);
    await page.getByRole(going[0], { name: going[1], exact: true }).click();
    await page.getByLabel("Your name").fill("Priya Nair");
    // The Poster's sheet has finished rising: pressed sooner than a hand could, its button moves
    // out from under the press, which then sends nothing.
    if (layout === "Poster") {
      await page.getByRole("dialog", { name: "Your RSVP" }).evaluate((sheet) => Promise.all(sheet.getAnimations().map((animation) => animation.finished)));
    }
    await watchForRemove(page);
    await page.getByRole("button", { name: send, exact: true }).click();

    await expect(page.getByRole("button", { name: "Remove my RSVP" })).toBeEnabled({ timeout: 15_000 });
    expect(await page.evaluate(() => (window as unknown as { removeAsDrawn?: string }).removeAsDrawn)).toBe("enabled");
    await host.context.close();
  });
}

test("a guest removes their RSVP and the event forgets them", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "rsvp-remove", {
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "0",
  });

  await page.goto(host.link);
  await page.getByRole("button", { name: "Going" }).click();
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("You’re going!")).toBeVisible();

  await page.getByRole("button", { name: "Remove my RSVP" }).click();
  await expect(page.getByText("You’re going!")).toHaveCount(0);
  // The device has forgotten too, so the link opens a fresh invitation.
  await page.reload();
  await expect(page.getByText("You’re going!")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Going" })).toBeEnabled();

  const card = await counts(host.page);
  await expectReplies(card, 0, 0, 0);
  await expect(card.getByText("no one expected yet")).toBeVisible();
  await host.context.close();
});

test("the host's plus-one settings decide what the guest is asked", async ({ page, browser, request }) => {
  test.slow();
  const host = await createPublished(browser, request, "rsvp-settings", {
    email: "none",
    title: "Ada’s birthday",
    start: "2027-03-06T19:00",
    plusOnes: "1",
    requirePlusOneNames: true,
  });

  await page.goto(host.link);
  // No email field: this host did not ask for one.
  await page.getByRole("button", { name: "Going" }).click();
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await page.getByLabel("Your name").fill("Priya Nair");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByText("You can bring one person.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "+2" })).toHaveCount(0);
  await page.getByRole("radio", { name: "+1" }).click();
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("The host would like every guest’s name.")).toBeVisible();

  await page.getByLabel("Guest 1").fill("Arjun");
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("Bringing Arjun.")).toBeVisible();

  // The host changes their mind and allows nobody. The guest can still edit their RSVP: the
  // plus-one they can no longer bring is dropped rather than blocking every save.
  await editSettings(host.page, async () => {
    await host.page.getByLabel("Plus-ones per guest").selectOption("0");
  });

  await page.reload();
  await openMyReply(page);
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByRole("button", { name: "Send RSVP" }).click();
  await expect(page.getByText("Priya Nair, just you.")).toBeVisible();

  await host.context.close();
});

test("a draft takes no RSVPs", async ({ page, request }) => {
  test.slow();
  await signUpVerified(page, request, "rsvp-draft");
  const link = await createDraft(page, { title: "Ada’s birthday", start: "2027-03-06T19:00" });

  await page.goto(link);
  await expect(page.getByRole("button", { name: "Going" })).toBeDisabled();
  await expect(page.getByText("This invitation is not taking RSVPs.")).toBeVisible();
});

test("an edit link nobody was given leads nowhere", async ({ request }) => {
  await expectNotFoundAsSent(await request.get("/r/not-a-real-token", { maxRedirects: 0 }));
  await expectNotFoundAsSent(await request.get("/r/not-a-real-token", { maxRedirects: 0, headers: { "accept-language": "zh-TW" } }), {
    lang: "zh-Hant",
    heading: "找不到頁面",
  });
});
