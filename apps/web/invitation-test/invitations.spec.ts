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

async function newLobby(page: Page, alias: string) {
  const credential = fixtureCredential("owner", alias);
  execFileSync("pnpm", ["db:seed", "--owner-alias", alias], { cwd: root, stdio: "ignore" });
  await page.goto("/sign-in");
  await page.getByLabel("Sign-in credential").fill(credential);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Interviews", exact: true }).click();
  await page.getByRole("link", { name: "New interview" }).click();
  await page.getByLabel("Assessment", { exact: true }).selectOption({ label: "First occurrence" });
  await page.getByRole("button", { name: "Create interview", exact: true }).click();
  await expect(page).toHaveURL(/\/rooms\/[a-f\d-]+$/);
  await expect(page.getByRole("button", { name: "Copy invitation" })).toBeVisible();
}

async function copied(page: Page) {
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const parsed = new URL(link);
  expect(parsed.pathname).toBe("/join");
  expect(parsed.search).toBe("");
  const token = new URLSearchParams(parsed.hash.slice(1)).get("token");
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new Error("Clipboard invite has no valid fragment.");
  return { link, token };
}

for (const width of [1440, 390]) {
  test(`private invite race and consent at ${width}px`, async ({
    page: owner,
    context,
    browser,
  }, info) => {
    const viewport = { width, height: width === 1440 ? 900 : 844 };
    await owner.setViewportSize(viewport);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await newLobby(owner, `Invite-browser-${width}`);
    const roomUrl = owner.url();
    await owner.getByRole("button", { name: "Copy invitation" }).focus();
    await owner.keyboard.press("Enter");
    await expect(owner.getByText("Invitation copied.", { exact: true })).toBeVisible();
    const first = await copied(owner);
    await owner.reload();
    await expect(owner.getByRole("button", { name: "Revoke invitation" })).toBeVisible();
    await owner.getByRole("button", { name: "Revoke invitation" }).click();
    await expect(owner.getByText("Invitation revoked.", { exact: true })).toBeVisible();
    await owner.getByRole("button", { name: "Copy invitation" }).click();
    await expect(owner.getByText("Invitation copied.", { exact: true })).toBeVisible();
    const old = await copied(owner);
    await owner.getByRole("button", { name: "Replace invitation" }).click();
    await expect(owner.getByText("Replacement invitation copied.", { exact: true })).toBeVisible();
    const current = await copied(owner);
    expect(current.token !== old.token && old.token !== first.token).toBe(true);
    expect((await owner.locator("body").textContent())?.includes(current.token)).toBe(false);
    await audit(owner);
    await owner.screenshot({ path: info.outputPath("owner-invitation.png") });

    const browserOptions = { baseURL: new URL(roomUrl).origin, ignoreHTTPSErrors: true, viewport };
    const profiles = await Promise.all([
      browser.newContext(browserOptions),
      browser.newContext(browserOptions),
    ]);
    const isolated = await Promise.all(profiles.map((profile) => profile.newPage()));
    const [candidate, contender] = isolated;
    if (!candidate || !contender) throw new Error("Expected two independent candidate profiles.");
    try {
      await contender.goto(old.link);
      await expect(contender).toHaveURL(/\/join$/);
      await contender.getByLabel("Display name").fill("Replacement check");
      await contender.getByRole("button", { name: "Join lobby" }).click();
      await expect(contender.getByRole("alert")).toContainText(
        "Ask your interviewer for a new link.",
      );
      await audit(contender);
      await contender.screenshot({ path: info.outputPath("unavailable-invitation.png") });

      const auditRequests: Promise<boolean>[] = [];
      for (const page of [candidate, contender]) {
        page.on("request", (request) => {
          auditRequests.push(
            (async () => {
              const headers = await request.allHeaders();
              const path = new URL(request.url()).pathname;
              return (
                !request.url().includes(current.token) &&
                !JSON.stringify(headers).includes(current.token) &&
                (path === "/v1/invites/redeem" || !request.postData()?.includes(current.token))
              );
            })().catch(() => false),
          );
        });
        await page.goto("/");
        await page.goto(current.link);
        await expect(page).toHaveURL(/\/join$/);
        expect(
          await page.evaluate(() => location.hash === "" && !document.referrer.includes("#token=")),
        ).toBe(true);
        await expect(page.getByRole("checkbox", { name: "Allow AI assistance" })).not.toBeChecked();
      }
      const name = candidate.getByLabel("Display name");
      await name.focus();
      await candidate.keyboard.press("Tab");
      await expect(candidate.getByRole("checkbox", { name: "Allow AI assistance" })).toBeFocused();
      await audit(candidate);
      await candidate.screenshot({ path: info.outputPath("join-disclosure.png") });
      await name.fill("Sample candidate");
      await contender.getByLabel("Display name").fill("Other candidate");

      const results = await Promise.all(
        [candidate, contender].map(async (page) => {
          const result = page.waitForResponse(
            (response) => new URL(response.url()).pathname === "/v1/invites/redeem",
          );
          await page.getByRole("button", { name: "Join lobby" }).click();
          return { page, status: (await result).status() };
        }),
      );
      expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
      const winner = results.find(({ status }) => status === 201)?.page;
      const loser = results.find(({ status }) => status === 409)?.page;
      if (!winner || !loser) throw new Error("Expected one admitted profile.");
      await expect(winner).toHaveURL(roomUrl);
      await expect(loser.getByRole("alert")).toContainText("Ask your interviewer for a new link.");
      await expect(loser).toHaveURL(/\/join$/);
      // Run the additional replay after both races, which share the loopback rate budget.
      if (width === 390) {
        const third = await browser.newContext(browserOptions);
        try {
          const replay = await third.newPage();
          await replay.goto(current.link);
          await replay.getByLabel("Display name").fill("Third candidate");
          await replay.getByRole("button", { name: "Join lobby" }).click();
          await expect(replay.getByRole("alert")).toContainText(
            "Ask your interviewer for a new link.",
          );
          await expect(replay).toHaveURL(/\/join$/);
        } finally {
          await third.close();
        }
      }
      await winner.goBack();
      await expect(winner).toHaveURL(`${new URL(roomUrl).origin}/`);
      await winner.goForward();
      await expect(winner).toHaveURL(roomUrl);
      await expect(winner.getByRole("checkbox", { name: "Allow AI assistance" })).not.toBeChecked();
      await expect(winner.getByText("Given a sorted integer array", { exact: false })).toHaveCount(
        0,
      );
      expect(await winner.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
      await audit(winner);
      await winner.screenshot({ path: info.outputPath("guest-lobby.png") });
      if (width === 1440) {
        await winner.setViewportSize({ width: 1024, height: 768 });
        await audit(winner);
        await winner.screenshot({ path: info.outputPath("guest-lobby-tablet.png") });
        await winner.setViewportSize(viewport);
      }

      await expect(owner.getByText("AI assistance off", { exact: true })).toBeVisible();
      const permission = winner.getByRole("checkbox", { name: "Allow AI assistance" });
      await permission.click();
      await expect(permission).toBeChecked();
      await expect(owner.getByText("AI assistance allowed", { exact: true })).toBeVisible();
      await permission.click();
      await expect(permission).not.toBeChecked();
      await winner.reload();
      await expect(winner.getByRole("checkbox", { name: "Allow AI assistance" })).not.toBeChecked();
      await expect(owner.getByText("AI assistance off", { exact: true })).toBeVisible();
      await audit(owner);
      await owner.screenshot({ path: info.outputPath("owner-lobby-joined.png") });
      expect((await Promise.all(auditRequests)).every(Boolean)).toBe(true);
    } finally {
      await Promise.all(profiles.map((profile) => profile.close()));
    }
  });
}

test("the owner can hide the temporary link when clipboard access fails", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new DOMException("Clipboard unavailable");
        },
      },
    });
  });
  await newLobby(page, "Invite-clipboard-fallback");
  await page.getByRole("button", { name: "Copy invitation" }).click();
  const link = page.getByLabel("Invitation link", { exact: true });
  await expect(link).toBeVisible();
  expect(new URL(await link.inputValue()).pathname).toBe("/join");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await audit(page);
    await page.screenshot({ path: info.outputPath(`copy-fallback-${width}.png`), mask: [link] });
  }
  await page.getByRole("button", { name: "Hide link" }).click();
  await expect(link).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Replace invitation" })).toBeVisible();
  await expect(link).toHaveCount(0);
});
