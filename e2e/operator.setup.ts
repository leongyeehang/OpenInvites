import { expect, test as setup } from "./test";
import { setupLink } from "./instances";
import { dismissOperatorWelcome, mailCountTo, OPERATOR, PASSWORD, signIn, signUp, toSiteSettings, verifyEmail } from "./hosts";

// Every other spec signs up hosts of its own, so `app` runs with registration open. Its operator
// opens it here, on the instance settings page, as a person would: signing in to the account an
// earlier run left, or making the first account with the setup link in the app's log. It verifies
// its email too, as the specs that sign it in expect.
setup("the operator opens registration to everyone", async ({ page, request }) => {
  const noAccount = page.getByText("That email and password do not match.");
  const unverified = page.getByText("Verify your email");
  const mails = await mailCountTo(request, OPERATOR.email);
  await signIn(page, OPERATOR.email, PASSWORD);
  await expect(page.getByRole("banner").or(noAccount)).toBeVisible({ timeout: 15_000 });
  if (await noAccount.isVisible()) await signUp(page, OPERATOR, process.env.SETUP_LINK ?? setupLink("app"));
  else if (await unverified.isVisible()) await page.getByRole("button", { name: "Resend email" }).click();
  // An account that is made or verified here has only now become the operator, and is welcomed.
  const welcomed = (await noAccount.isVisible()) || (await unverified.isVisible());
  if (await unverified.isVisible()) await verifyEmail(page, request, OPERATOR.email, mails);

  await page.goto("/dashboard");
  if (welcomed) await dismissOperatorWelcome(page);
  await toSiteSettings(page);
  await page.getByLabel("Open", { exact: true }).check();
  // The Limits card has a Save button too: this one is the Registration form's.
  await page.locator("form").filter({ has: page.getByLabel("Open", { exact: true }) }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
});
