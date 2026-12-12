import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium, expect, test, type Page } from "@playwright/test";

const viewport = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
] as const;
const root = fileURLToPath(new URL("../../../", import.meta.url));
const origin = `https://localhost:${process.env.TRESTEL_WEB_PORT ?? 5173}`;
const preview = `https://localhost:${process.env.TRESTEL_PREVIEW_PORT ?? 4173}`;
const apiPort = process.env.TRESTEL_API_PORT ?? 3000;
let api: ChildProcess | undefined;

async function startApi() {
  const child = spawn(
    process.execPath,
    [
      "--conditions=development",
      "--env-file=.env.example",
      "--env-file-if-exists=.env",
      "apps/api/src/main.ts",
    ],
    { cwd: root, stdio: "ignore" },
  );
  api = child;
  await expect
    .poll(async () => {
      expect(child.exitCode).toBeNull();
      return fetch(`http://127.0.0.1:${apiPort}/health/live`)
        .then((response) => response.status)
        .catch(() => 0);
    })
    .toBe(200);
}
async function stopApi() {
  if (!api || api.exitCode !== null || api.signalCode !== null) return;
  const exited = once(api, "exit");
  api.kill("SIGTERM");
  const [code] = await exited;
  expect(code).toBe(0);
}
test.beforeAll(startApi);
test.afterAll(stopApi);

async function assertFits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
}
async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

for (const size of viewport) {
  test(`responsive gallery and baseline at ${size.width}px`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await page.goto("/dev/ui");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "First occurrence in a sorted array",
    );
    await assertFits(page);
    if (size.width === 1440) await expect(page.getByRole("separator")).toHaveCount(2);
    if (size.width === 1024) {
      await expect(page.getByRole("separator")).toHaveCount(0);
      await expect(page.getByRole("region", { name: "JavaScript code preview" })).toBeVisible();
    }
    if (process.platform === "darwin" && process.arch === "arm64") {
      await expect(page).toHaveScreenshot(`room-${size.width}.png`, { maxDiffPixelRatio: 0.01 });
    } else {
      await page.screenshot({ path: info.outputPath(`room-${size.width}.png`) });
    }
    await audit(page);

    await page.getByRole("tab", { name: "Results" }).click();
    const revision = page.getByText(/^r7_01/);
    await expect(revision).toBeVisible();
    const bounds = await revision.boundingBox();
    expect(bounds).not.toBeNull();
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(size.width);
    await page.getByText("Public output · 64 KiB").click();
    expect((await page.getByLabel("Public output").textContent())?.length).toBe(65_536);
    await assertFits(page);
  });
}

test("keyboard order, focus return, resizing and reduced motion", async ({ page }) => {
  await page.setViewportSize(viewport[0]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/ui");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "First occurrence in a sorted array",
  );
  const skip = page.getByRole("link", { name: "Skip to content" });
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#room-workspace")).toBeFocused();
  const opener = page.getByRole("button", { name: "Preview dialog" });
  await page.keyboard.press("Tab");
  await expect(opener).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await audit(page);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(await opener.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");

  const handle = page.getByRole("separator", { name: "Resize problem pane" });
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", "28");
  await page.reload();
  await expect(handle).toHaveAttribute("aria-valuenow", "28");
  await page.getByRole("button", { name: "Reset layout" }).click();
  await expect(handle).toHaveAttribute("aria-valuenow", "26");
  const code = page.getByRole("region", { name: "JavaScript code preview" });
  await code.evaluate((el) => {
    el.setAttribute("data-preserve", "true");
  });
  await page.setViewportSize(viewport[2]);
  const tab = page.getByRole("tab", { name: "Code" });
  await tab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Problem" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(code).toHaveAttribute("data-preserve", "true");
});

test("separate role previews show appropriate panes", async ({ browser }) => {
  const owner = await browser.newContext({ ignoreHTTPSErrors: true });
  const candidate = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    const ownerPage = await owner.newPage();
    const candidatePage = await candidate.newPage();
    await Promise.all([
      ownerPage.goto(`${origin}/dev/ui`),
      candidatePage.goto(`${origin}/dev/ui`),
    ]);
    await ownerPage.getByRole("tab", { name: "Notes" }).click();
    await expect(ownerPage.getByLabel("Private note")).toBeVisible();
    await candidatePage.getByLabel("Preview role").selectOption("candidate");
    await expect(candidatePage.getByRole("tab", { name: "Notes" })).toHaveCount(0);
    await expect(candidatePage.getByText(/Ask the candidate to explain/)).toHaveCount(0);
    await candidatePage.getByLabel("Preview state").selectOption("reconnect");
    await expect(candidatePage.getByText(/Your unsynced edits/)).toBeVisible();
    await candidatePage.getByLabel("Preview state").selectOption("slow");
    await expect(candidatePage.getByText(/Your submission is queued/)).toBeVisible();
  } finally {
    await Promise.all([owner.close(), candidate.close()]);
  }
});

test("200% browser zoom reflows at 1440px", async () => {
  const directory = mkdtempSync(join(tmpdir(), "trestel-zoom-"));
  writeFileSync(
    join(directory, "manifest.json"),
    JSON.stringify({
      name: "Local zoom check",
      version: "1.0",
      manifest_version: 3,
      background: { service_worker: "zoom.js" },
    }),
  );
  writeFileSync(join(directory, "zoom.js"), "chrome.runtime.onInstalled.addListener(() => {});");
  try {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      ignoreHTTPSErrors: true,
      viewport: null,
      args: [
        `--disable-extensions-except=${directory}`,
        `--load-extension=${directory}`,
        "--window-size=1440,900",
      ],
    });
    try {
      const page = await context.newPage();
      await page.goto(`${origin}/dev/ui`);
      const before = await page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }));
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(async () => {
        type ZoomApi = {
          tabs: {
            query: (options: { active: boolean }) => Promise<{ id: number }[]>;
            setZoom: (id: number, zoom: number) => Promise<void>;
          };
        };
        const chrome = (globalThis as unknown as { chrome: ZoomApi }).chrome;
        const [tab] = await chrome.tabs.query({ active: true });
        if (!tab) throw new Error("Missing zoom test tab");
        await chrome.tabs.setZoom(tab.id, 2);
      });
      await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(before.dpr * 2);
      expect(await page.evaluate(() => innerWidth)).toBeCloseTo(before.width / 2, 0);
      await expect(page.getByRole("tab", { name: "Code" })).toBeVisible();
      await assertFits(page);
    } finally {
      await context.close();
    }
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test("API outage and retry preserve form data", async ({ page }, info) => {
  await page.goto("/dev/ui");
  await page.getByRole("button", { name: "Workspace" }).click();
  const field = page.getByLabel("Interview title");
  await page.getByRole("button", { name: "Preview feedback" }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("Array search practice");
  await expect(page.getByText("API available")).toBeVisible();
  await stopApi();
  try {
    await page.getByRole("button", { name: "Retry connection" }).click();
    await expect(page.getByText(/API unavailable/)).toBeVisible();
    await expect(field).toHaveValue("Array search practice");
    await audit(page);
    await page.screenshot({ path: info.outputPath("workspace-offline.png"), fullPage: true });
    await page.setViewportSize(viewport[2]);
    await assertFits(page);
    await audit(page);
    await page.screenshot({ path: info.outputPath("workspace-offline-phone.png"), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
  } finally {
    await startApi();
  }
  await page.getByRole("button", { name: "Retry connection" }).click();
  await expect(page.getByText("API available")).toBeVisible();
  await expect(field).toHaveValue("Array search practice");
  for (const [value, message] of [
    ["expired", "Invitation expired"],
    ["conflict", "Review changed"],
    ["dismissed", "Hint dismissed"],
  ] as const) {
    await page.getByLabel("Feedback example").selectOption(value);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Simulate view error" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "This view could not load" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry view" }).click();
  await expect(page.getByText("This panel can recover independently.")).toBeVisible();
  await expect(field).toHaveValue("Array search practice");
  await page.getByRole("button", { name: "Preview feedback" }).click();
  await expect(page.getByText(/Preview complete/)).toBeVisible();

  await page.route("**/health/live", (route) => route.fulfill({ status: 403 }));
  await page.getByRole("button", { name: "Retry connection" }).click();
  await expect(page.getByText("Permission required to reach the API.")).toBeVisible();
});

test("production excludes the development route and fixture chunk", async ({ page }) => {
  await page.goto(`${preview}/dev/ui`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Trestel" }).click();
  await expect(page.getByRole("heading", { name: "Trestel" })).toBeVisible();
  const files = readdirSync("dist/assets").filter((name) => name.endsWith(".js"));
  for (const file of files) {
    expect(readFileSync(join("dist/assets", file), "utf8")).not.toMatch(
      /First occurrence in a sorted array|Component gallery|PRIVATE_REFERENCE_CANARY/,
    );
  }
});

test("same-origin proxy keeps the room socket path, origin and subprotocol", async ({ page }) => {
  const upstream = createServer();
  upstream.listen(3001, "127.0.0.1");
  await once(upstream, "listening");
  const received = new Promise<{
    path: string | undefined;
    origin: string | undefined;
    protocol: string | undefined;
  }>((resolve) => {
    upstream.once("upgrade", (request, socket) => {
      const key = request.headers["sec-websocket-key"];
      if (typeof key !== "string") {
        socket.destroy();
        return;
      }
      const accept = createHash("sha1")
        .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest("base64");
      resolve({
        path: request.url,
        origin: request.headers.origin,
        protocol: request.headers["sec-websocket-protocol"],
      });
      socket.end(
        [
          "HTTP/1.1 101 Switching Protocols",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Accept: ${accept}`,
          "Sec-WebSocket-Protocol: trestel.v1",
          "",
          "",
        ].join("\r\n"),
      );
    });
  });
  try {
    await page.goto("/");
    const path = "/v1/rooms/123e4567-e89b-42d3-a456-426614174000/socket";
    const protocol = await page.evaluate(async (route) => {
      const socket = new WebSocket(`wss://${location.host}${route}`, "trestel.v1");
      return new Promise<string>((resolve, reject) => {
        socket.addEventListener(
          "open",
          () => {
            resolve(socket.protocol);
            socket.close();
          },
          { once: true },
        );
        socket.addEventListener("error", reject, { once: true });
      });
    }, path);
    expect(protocol).toBe("trestel.v1");
    expect(await received).toEqual({ path, origin, protocol });
    const apiReply = await page.request.get("/v1/session");
    expect(apiReply.status()).toBe(401);
    expect(await apiReply.json()).toMatchObject({ code: "session_required" });
  } finally {
    await new Promise<void>((resolve, reject) =>
      upstream.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
