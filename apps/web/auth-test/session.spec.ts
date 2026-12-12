import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixtureCredential } from "../../../scripts/auth-fixtures.ts";

async function audit(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
}

for (const width of [1440, 390]) {
  test(`HTTPS sign-in, refresh, and cross-tab logout at ${width}px`, async ({
    page,
    context,
  }, info) => {
    const alias = `Browser-owner-${width}`;
    const credential = fixtureCredential("owner", alias);
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("home.png") });
    await page.goto("/account");
    await expect(page).toHaveURL(/\/sign-in$/);
    const field = page.getByLabel("Sign-in credential");
    const signIn = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(field).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("sign-in.png") });
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(field).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(signIn).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert")).toHaveText("Enter your sign-in credential.");
    await audit(page);
    await page.screenshot({ path: info.outputPath("sign-in-validation.png") });

    await field.fill(credential);
    const result = page.waitForResponse(
      (response) =>
        response.url().endsWith("/v1/session") && response.request().method() === "POST",
    );
    await field.press("Enter");
    const exchange = await result;
    expect(exchange.status()).toBe(200);
    expect(await exchange.headerValue("cache-control")).toBe("no-store");
    const setCookie = (await exchange.headerValue("set-cookie")) ?? "";
    expect(
      /^__Host-trestel=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=14400$/.test(
        setCookie,
      ),
    ).toBeTruthy();
    expect(await page.evaluate(() => document.cookie.includes("__Host-trestel"))).toBeFalsy();
    const cookies = await context.cookies();
    expect(
      cookies.some(
        (cookie) =>
          cookie.name === "__Host-trestel" &&
          cookie.httpOnly &&
          cookie.secure &&
          cookie.sameSite === "Lax" &&
          cookie.path === "/" &&
          cookie.domain === "localhost",
      ),
    ).toBeTruthy();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByText(alias)).toBeVisible();
    await page.reload();
    await expect(page.getByText(alias)).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("signed-in.png") });

    const second = await context.newPage();
    await second.goto("/account");
    await expect(second.getByText(alias)).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(second).toHaveURL(/\/sign-in$/);
    await expect(second.getByText(alias)).toHaveCount(0);
    expect(
      (await context.cookies()).some((cookie) => cookie.name === "__Host-trestel"),
    ).toBeFalsy();
    expect(await second.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

    await field.fill(credential);
    await signIn.click();
    await expect(page.getByRole("alert")).toHaveText(/invalid, expired or already used/);
    await page.screenshot({ path: info.outputPath("sign-in-recovery.png") });
    await field.fill(fixtureCredential("owner", alias));
    await signIn.click();
    await expect(page.getByText(alias)).toBeVisible();
    await expect(second.getByText(alias)).toBeVisible();
  });
}

test("operator account and owner route denial", async ({ page }, info) => {
  const alias = "Browser-operator";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in");
  await page.getByLabel("Sign-in credential").fill(fixtureCredential("operator", alias));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/ops$/);
  await expect(page.getByRole("heading", { name: "Operator account" })).toBeVisible();
  await audit(page);
  await page.screenshot({ path: info.outputPath("operator-account.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await audit(page);
  await page.screenshot({
    path: info.outputPath("operator-account-desktop.png"),
  });
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: info.outputPath("owner-route-denied-desktop.png"),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await audit(page);
  await page.screenshot({ path: info.outputPath("owner-route-denied.png") });
  await page.getByRole("link", { name: "Go to your account" }).click();
  await expect(page.getByText(alias)).toBeVisible();
});

test("the HTTPS proxy replaces forwarded IPs before applying the login limit", async ({ page }) => {
  const response = (ip: number) =>
    page.request.post("/v1/session", {
      headers: {
        Origin: new URL(page.url()).origin,
        "X-Forwarded-For": `192.0.2.${ip}`,
      },
      data: { credential: "invalid" },
    });
  await page.goto("/sign-in");
  // The recovery checks have used two failures in this process. Additional requests reach the cap.
  let limited = false;
  for (let ip = 1; ip <= 7; ip++) {
    const result = await response(ip);
    if (limited) expect(result.status()).toBe(429);
    else expect([409, 429]).toContain(result.status());
    if (result.status() === 429) {
      limited = true;
      expect(Number(result.headers()["retry-after"])).toBeGreaterThan(0);
    }
  }
  expect(limited).toBe(true);
});
