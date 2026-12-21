import type { Page } from "@playwright/test";

// Fills the hosted Sigilen login page. The page is identifier-first:
//   /login  — input#username "Email, username or phone" + Continue (#login-submit)
//   then    — input#password + Continue
// with a possible consent step afterwards. Selectors match that DOM but fall
// back to role/label queries so a one-page form or copy change still works.
export async function loginOnHostedPage(page: Page, email: string, password: string): Promise<void> {
  const submit = page.locator("#login-submit")
    .or(page.getByRole("button", { name: /continue|next|sign in|log in/i }));

  const emailBox = page.locator("#username")
    .or(page.getByLabel(/email|username|phone/i))
    .or(page.getByRole("textbox", { name: /email|username/i }));
  await emailBox.waitFor({ state: "visible", timeout: 30_000 });
  await emailBox.fill(email);

  const passwordBox = page.locator("#password")
    .or(page.getByLabel(/password/i))
    .or(page.getByRole("textbox", { name: /password/i }));
  if (await passwordBox.isVisible().catch(() => false)) {
    // one-page form
    await passwordBox.fill(password);
    await submit.first().click();
  } else {
    // identifier-first: submit the email, then the password appears
    await submit.first().click();
    await passwordBox.waitFor({ state: "visible", timeout: 30_000 });
    await passwordBox.fill(password);
    await submit.first().click();
  }

  // Post-login steps the tenant may insert (progressive profile, terms boxes,
  // consent): handle whichever appear, until we leave the hosted page.
  for (let step = 0; step < 4; step++) {
    if (page.url().includes("localhost")) return;
    const company = page.getByRole("textbox", { name: /^company$/i });
    const tosBox = page.getByRole("checkbox", { name: /agree|terms|privacy|read/i });
    const allow = page.getByRole("button", { name: /allow|accept|authorize|consent/i });
    const continueBtn = page.getByRole("button", { name: /continue|next|save/i });
    try {
      if (await company.isVisible()) {
        await company.fill("Demo Co");
        const jobTitle = page.getByRole("textbox", { name: /job title/i });
        if (await jobTitle.isVisible().catch(() => false)) await jobTitle.fill("Engineer");
        await continueBtn.first().click();
      } else if (await tosBox.first().isVisible()) {
        for (const box of await tosBox.all()) {
          if (!(await box.isChecked())) await box.check();
        }
        await continueBtn.first().click();
      } else if (await allow.first().isVisible()) {
        await allow.first().click();
      } else {
        await page.waitForTimeout(1500);
      }
    } catch {
      // element raced a navigation — loop and re-evaluate
    }
    await page.waitForTimeout(1000);
  }
}
