import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixtureCredential, root } from "../../../scripts/auth-fixtures.ts";

async function signIn(page: Page, alias: string, installSeed = false) {
  const credential = fixtureCredential("owner", alias);
  if (installSeed)
    execFileSync("pnpm", ["db:seed", "--owner-alias", alias], { cwd: root, stdio: "ignore" });
  await page.goto("/sign-in");
  await page.getByLabel("Sign-in credential").fill(credential);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
}

async function choosePublication(page: Page) {
  await page.getByRole("link", { name: "New interview" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/interviews\/new$/);
  const assessment = page.getByLabel("Assessment", { exact: true });
  await assessment.selectOption({ label: "First occurrence" });
  await expect(page.getByLabel("Published version")).toHaveValue(/^[a-f0-9-]{36}$/);
}

async function audit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
}

for (const width of [1440, 390]) {
  test(`owner creates, reopens and protects a lobby at ${width}px`, async ({
    page,
    browser,
  }, info) => {
    const viewport = { width, height: width === 1440 ? 900 : 844 };
    await page.setViewportSize(viewport);
    await signIn(page, `Busy-owner-${width}`, true);
    await page.screenshot({ path: info.outputPath("account.png") });
    await page.getByRole("link", { name: "Interviews", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No interviews yet" })).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("first-visit.png") });

    await choosePublication(page);
    await audit(page);
    await page.screenshot({ path: info.outputPath("publication-picker.png") });
    const create = page.getByRole("button", { name: "Create interview" });
    await create.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/rooms\/[a-f\d-]+$/);
    const url = page.url();
    await expect(page.getByRole("heading", { name: "First occurrence" })).toBeVisible();
    await expect(page.getByText("Version 1")).toBeVisible();
    await expect(page.getByText("30 minutes")).toBeVisible();
    await expect(page.getByText("JavaScript")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Waiting for a candidate to join.");
    await audit(page);
    await page.screenshot({ path: info.outputPath("lobby.png") });
    if (width === 1440) {
      await page.setViewportSize({ width: 1024, height: 768 });
      await audit(page);
      await page.screenshot({ path: info.outputPath("lobby-tablet.png") });
      await page.setViewportSize(viewport);
    }
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.getByRole("button", { name: "Refresh status" })).toBeEnabled();
    await page.getByRole("link", { name: "Interviews", exact: true }).click();
    await expect(page.getByRole("link", { name: "First occurrence" })).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("dashboard.png") });
    await page.getByLabel("Interview status").selectOption("ended");
    await expect(page.getByRole("heading", { name: "No interviews in this status" })).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("empty-filter.png") });
    await page.getByLabel("Interview status").selectOption("lobby");
    await page.getByRole("link", { name: "First occurrence" }).click();
    await expect(page).toHaveURL(url);

    const isolated = { baseURL: new URL(url).origin, ignoreHTTPSErrors: true, viewport };
    const ownerProfile = await browser.newContext(isolated);
    const foreignProfile = await browser.newContext(isolated);
    try {
      const fresh = await ownerProfile.newPage();
      await signIn(fresh, `Busy-owner-${width}`);
      await fresh.getByRole("link", { name: "Interviews", exact: true }).click();
      await fresh.getByRole("link", { name: "First occurrence" }).click();
      await expect(fresh).toHaveURL(url);

      const foreign = await foreignProfile.newPage();
      await signIn(foreign, `Foreign-interview-${width}`);
      await foreign.goto(url);
      await expect(foreign.getByRole("alert")).toHaveText("This interview room is unavailable.");
      await expect(foreign.getByText("First occurrence")).toHaveCount(0);
      await expect(foreign.getByRole("heading", { name: "Participants" })).toHaveCount(0);
      await audit(foreign);
      await foreign.screenshot({ path: info.outputPath("foreign-room.png") });
    } finally {
      await ownerProfile.close();
      await foreignProfile.close();
    }
  });
}

test("a committed but lost response reopens the lobby through an exact list lookup", async ({
  page,
}) => {
  await signIn(page, "Interview-response-lost", true);
  await page.goto("/interviews");
  await choosePublication(page);
  let posts = 0;
  let createdId = "";
  await page.route("**/v1/rooms", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts++;
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    createdId = (await response.json()).id;
    await route.abort("failed");
  });
  const lookup = page.waitForRequest(
    (request) =>
      request.method() === "GET" && new URL(request.url()).searchParams.has("creationKey"),
  );
  await page
    .getByRole("button", { name: "Create interview" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await lookup;
  await expect(page).toHaveURL(/\/rooms\/[a-f\d-]+$/);
  expect(page.url()).toContain(createdId);
  expect(posts).toBe(1);
});

test("an unconfirmed create checks the list before retrying with the same key", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "Interview-response-retry", true);
  await page.goto("/interviews");
  await choosePublication(page);
  const requests: string[] = [];
  const keys: (string | undefined)[] = [];
  await page.route(/\/v1\/rooms(?:$|\?)/, async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      requests.push("post");
      keys.push(request.headers()["idempotency-key"]);
      if (keys.length === 1) return route.abort("failed");
    } else if (new URL(request.url()).searchParams.has("creationKey")) {
      requests.push("check");
      if (requests.length === 2) return route.fulfill({ status: 503, json: {} });
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "Create interview" }).click();
  await expect(page.getByRole("alert")).toContainText("Check again before retrying");
  await audit(page);
  await page.screenshot({ path: info.outputPath("uncertain-create.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await audit(page);
  await page.screenshot({ path: info.outputPath("uncertain-create-desktop.png") });
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("alert")).toContainText("No interview was found");
  expect(keys).toHaveLength(1);
  await page.getByRole("button", { name: "Retry creation" }).click();
  await expect(page).toHaveURL(/\/rooms\/[a-f\d-]+$/);
  expect(requests).toEqual(["post", "check", "check", "check", "post"]);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

test("Load more opens a second page and a reopened lobby shows the persisted guest", async ({
  page,
}, info) => {
  const versionId = process.env.TRESTEL_TEST_PUBLICATION;
  const roomId = process.env.TRESTEL_TEST_GUEST_ROOM;
  if (!versionId || !roomId) throw new Error("Expected interview fixtures.");
  await signIn(page, "Interview-owner");
  const { csrfToken } = await (await page.request.get("/v1/session")).json();
  const headers = { Origin: new URL(page.url()).origin, "X-CSRF-Token": csrfToken };
  for (let i = 0; i < 22; i++) {
    const created = await page.request.post("/v1/rooms", { headers, data: { versionId } });
    expect(created.status()).toBe(201);
  }
  await page.goto("/interviews");
  const results = page.getByRole("list", { name: "Saved interviews" });
  await expect(results.getByRole("listitem")).toHaveCount(25);
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(results.getByRole("listitem")).toHaveCount(26);
  await expect(page.getByRole("button", { name: "Load more", exact: true })).toHaveCount(0);

  await page.goto(`/rooms/${roomId}`);
  await expect(page.getByRole("status")).toHaveText("Candidate has joined the lobby.");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await audit(page);
    await page.screenshot({ path: info.outputPath(`lobby-joined-${width}.png`) });
  }
});
