import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixtureCredential, root } from "../../../scripts/auth-fixtures.ts";

async function audit(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function timerSeconds(page: Page) {
  const text = await page.getByRole("timer").textContent();
  const match = /^(\d+):(\d{2})$/.exec(text ?? "");
  if (!match) throw new Error("Expected a minutes and seconds countdown.");
  return Number(match[1]) * 60 + Number(match[2]);
}

for (const width of [1440, 390]) {
  test(`start, reload and close on ${width}px`, async ({ page: owner, context, browser }, info) => {
    const viewport = { width, height: width === 1440 ? 900 : 844 };
    await owner.setViewportSize(viewport);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const alias = `Lifecycle-browser-${width}`;
    const credential = fixtureCredential("owner", alias);
    execFileSync("pnpm", ["db:seed", "--owner-alias", alias], {
      cwd: root,
      stdio: "ignore",
    });
    await owner.goto("/sign-in");
    await owner.getByLabel("Sign-in credential").fill(credential);
    await owner.getByRole("button", { name: "Sign in", exact: true }).click();
    await owner.getByRole("link", { name: "Interviews", exact: true }).click();
    await owner.getByRole("link", { name: "New interview" }).click();
    await owner
      .getByLabel("Assessment", { exact: true })
      .selectOption({ label: "First occurrence" });
    await owner.getByRole("button", { name: "Create interview", exact: true }).click();
    await expect(owner).toHaveURL(/\/rooms\/[a-f\d-]+$/);
    const roomUrl = owner.url();
    const start = owner.getByRole("button", { name: "Start interview" });
    await expect(start).toHaveCount(0);
    await owner.getByRole("button", { name: "Copy invitation" }).click();
    await expect(owner.getByText("Invitation copied.")).toBeVisible();
    const invitation = await owner.evaluate(() => navigator.clipboard.readText());
    const guest = await browser.newContext({
      baseURL: new URL(roomUrl).origin,
      ignoreHTTPSErrors: true,
      viewport,
    });
    try {
      await guest.addInitScript(() => {
        const now = Date.now;
        Date.now = () => now() + 60 * 60 * 1000;
      });
      const candidate = await guest.newPage();
      await candidate.goto(invitation);
      await candidate.getByLabel("Display name").fill("Candidate");
      await candidate.getByRole("button", { name: "Join lobby" }).click();
      await expect(candidate).toHaveURL(roomUrl);
      await expect(candidate.getByText("Waiting for the interviewer to start.")).toBeVisible();
      await expect(candidate.getByRole("button", { name: "Start interview" })).toHaveCount(0);
      await expect(candidate.getByRole("heading", { name: "Problem", exact: true })).toHaveCount(0);
      await candidate.screenshot({
        path: info.outputPath("candidate-waiting.png"),
      });

      await expect(start).toBeVisible();
      await owner.route("**/v1/rooms/*/start", (route) => route.abort(), {
        times: 1,
      });
      await start.focus();
      await owner.keyboard.press("Enter");
      await expect(owner.getByRole("alert")).toContainText("Couldn’t start the interview.");
      await expect(start).toBeFocused();
      await audit(owner);
      await owner.screenshot({
        path: info.outputPath("owner-start-error.png"),
      });
      await owner.keyboard.press("Enter");
      await expect(
        owner.getByRole("heading", { name: "First occurrence", exact: true }),
      ).toBeFocused();
      await expect(owner.getByRole("timer")).toBeVisible();
      await expect(candidate.getByRole("timer")).toBeVisible();
      const beforeReload = await timerSeconds(candidate);
      await expect.poll(() => timerSeconds(owner)).toBeLessThan(beforeReload - 1);
      await candidate.reload();
      await expect(candidate.getByRole("timer")).toBeVisible();
      expect(await timerSeconds(candidate)).toBeLessThan(beforeReload);
      expect(
        Math.abs((await timerSeconds(candidate)) - (await timerSeconds(owner))),
      ).toBeLessThanOrEqual(2);
      const visibleProblem = (page: Page) => page.locator(".room-prompt");
      await expect(visibleProblem(owner)).toContainText("Given a sorted integer array");
      await expect(visibleProblem(candidate)).toHaveText(
        (await visibleProblem(owner).textContent()) ?? "",
      );
      await expect(candidate.getByRole("heading", { name: "Execution limits" })).toBeVisible();
      await expect(candidate.getByRole("button", { name: "End interview" })).toHaveCount(0);
      await audit(candidate);
      await candidate.screenshot({
        path: info.outputPath("candidate-live.png"),
      });

      if (width === 1440) {
        const separator = owner.getByRole("separator", {
          name: "Resize problem pane",
        });
        await separator.focus();
        const before = Number(await separator.getAttribute("aria-valuenow"));
        await owner.keyboard.press("ArrowRight");
        expect(Number(await separator.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
      } else {
        const code = owner.getByRole("tab", { name: "Code" });
        await owner.getByRole("tab", { name: "Problem" }).focus();
        await owner.keyboard.press("ArrowLeft");
        await owner.keyboard.press("Enter");
        await expect(code).toHaveAttribute("aria-selected", "true");
        await expect(owner.getByRole("heading", { name: "Starter code" })).toBeVisible();
      }
      await audit(owner);
      await owner.screenshot({ path: info.outputPath("owner-live.png") });

      const end = owner.getByRole("button", {
        name: "End interview",
        exact: true,
      });
      await end.focus();
      await owner.keyboard.press("Enter");
      const dialog = owner.getByRole("dialog", { name: "End the interview?" });
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
      await owner.screenshot({
        path: info.outputPath("owner-end-confirmation.png"),
      });
      await owner.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
      await expect(end).toBeFocused();
      await expect(owner.getByRole("timer")).toBeVisible();
      await owner.keyboard.press("Enter");
      await owner.keyboard.press("Tab");
      await expect(
        dialog.getByRole("button", { name: "End interview", exact: true }),
      ).toBeFocused();
      await owner.keyboard.press("Enter");
      await expect(owner.getByText("Ended · Read-only", { exact: true })).toBeVisible();

      const roomResponse = candidate.waitForResponse((response) =>
        response.url().endsWith(new URL(roomUrl).pathname),
      );
      await candidate.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await roomResponse;
      await expect(candidate.getByText("Ended · Read-only", { exact: true })).toBeVisible();
      await owner.reload();
      await candidate.reload();
      for (const page of [owner, candidate]) {
        await expect(page.getByText("Ended · Read-only", { exact: true })).toBeVisible();
        await expect(page.getByRole("timer")).toHaveCount(0);
        await expect(visibleProblem(page)).toContainText("Given a sorted integer array");
        if (width === 390) await page.getByRole("tab", { name: "Code" }).click();
        await expect(page.getByRole("heading", { name: "Final code" })).toBeVisible();
        await expect(page.locator(".room-source")).toContainText("function firstOccurrence");
      }
      await audit(candidate);
      await candidate.screenshot({
        path: info.outputPath("candidate-ended.png"),
      });
    } finally {
      await guest.close();
    }
  });
}
