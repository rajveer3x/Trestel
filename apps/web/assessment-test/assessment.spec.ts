import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixtureCredential } from "../../../scripts/auth-fixtures.ts";

async function signIn(page: Page, alias: string, role: "owner" | "operator" = "owner") {
  await page.goto("/sign-in");
  await page.getByLabel("Sign-in credential").fill(fixtureCredential(role, alias));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(role === "owner" ? /\/account$/ : /\/ops$/);
}

async function audit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(report.violations).toEqual([]);
}

for (const width of [1440, 390]) {
  test(`author, preview and resolve a stale draft at ${width}px`, async ({
    page,
    context,
  }, info) => {
    const viewport = { width, height: width === 1440 ? 900 : 844 };
    await page.setViewportSize(viewport);
    await signIn(page, `Draft-browser-${width}`);
    await page.screenshot({ path: info.outputPath("account-entry.png") });
    await page.getByRole("link", { name: "Assessments" }).click();
    await expect(page.getByText("You have no assessments yet.")).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("library-empty.png") });
    await page.getByRole("link", { name: "New assessment" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/assessments\/new$/);
    const save = page.getByRole("button", { name: "Save draft" });
    const title = page.getByLabel("Title", { exact: true });
    await expect(title).toBeVisible();
    await page.screenshot({ path: info.outputPath("editor-new.png") });
    await title.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Problem statement", { exact: true })).toBeFocused();
    await title.fill("Count distinct values");
    await page
      .getByLabel("Problem statement", { exact: true })
      .fill("Count distinct values. <script>PRIVATE_EXECUTION_CANARY</script>");
    await page.getByLabel("Constraints", { exact: true }).fill("At most 100 integers.");
    await page.getByLabel("Duration (minutes)").fill("42");
    await page
      .getByLabel("Starter code", { exact: true })
      .fill("function count(values) { return 0; }");
    await page.getByLabel("Reference source", { exact: true }).fill("PRIVATE_REFERENCE_CANARY");
    await page.getByRole("button", { name: "Add public case" }).click();
    await page.getByRole("button", { name: "Add hidden case" }).click();
    await page.getByLabel("Public case 1 input (JSON)").fill(' { "values": [2, 2, 3] } ');
    await page.getByLabel("Public case 1 expected output (JSON)").fill("2");
    const hiddenInput = page.getByLabel("Hidden case 2 input (JSON)");
    await hiddenInput.fill("{");
    await page.getByLabel("Hidden case 2 expected output (JSON)").fill('"PRIVATE_EXPECTED_CANARY"');
    for (const dimension of ["Correctness", "Termination", "Complexity", "Testing"]) {
      await page
        .getByLabel(`${dimension} · demonstrated`)
        .fill(`Demonstrates ${dimension.toLowerCase()}.`);
      await page
        .getByLabel(`${dimension} · strong`)
        .fill(`Explains ${dimension.toLowerCase()} precisely.`);
    }
    await save.click();
    await expect(page.getByRole("alert")).toHaveText(/valid JSON.*case 2/);
    await expect(page.getByRole("alert")).toBeInViewport();
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(title).toHaveValue("Count distinct values");
    await expect(hiddenInput).toHaveValue("{");
    await audit(page);
    await page.screenshot({ path: info.outputPath("editor-validation.png") });
    await hiddenInput.fill('"PRIVATE_INPUT_CANARY"');
    await save.click();
    await expect(page).toHaveURL(/\/assessments\/[a-f\d-]+$/);
    const url = page.url();
    await page.reload();
    await expect(title).toHaveValue("Count distinct values");
    await expect(page.getByLabel("Constraints", { exact: true })).toHaveValue(
      "At most 100 integers.",
    );
    await expect(page.getByLabel("Duration (minutes)")).toHaveValue("42");
    await expect(page.getByLabel("Reference source", { exact: true })).toHaveValue(
      "PRIVATE_REFERENCE_CANARY",
    );
    await expect(page.getByLabel("Complexity · strong")).toHaveValue(
      "Explains complexity precisely.",
    );
    await expect(hiddenInput).toHaveValue('"PRIVATE_INPUT_CANARY"');
    await page.getByRole("button", { name: "Candidate preview", exact: true }).click();
    const preview = page.getByRole("complementary", { name: "Candidate preview" });
    await expect(preview).toContainText("1 hidden case");
    await expect(preview).toContainText("At most 100 integers.");
    await expect(preview).toContainText("function count");
    await expect(preview).toContainText('{"values": [2, 2, 3]}');
    await expect(preview).toContainText("<script>PRIVATE_EXECUTION_CANARY</script>");
    await expect(preview.locator("script")).toHaveCount(0);
    await expect(preview).not.toContainText(
      /PRIVATE_REFERENCE_CANARY|PRIVATE_INPUT_CANARY|PRIVATE_EXPECTED_CANARY|Rubric/,
    );
    await audit(page);
    await page.screenshot({ path: info.outputPath("candidate-preview.png") });
    await expect(preview).toHaveAttribute("tabindex", "0");
    if (width === 1440) {
      await page.setViewportSize({ width: 1024, height: 768 });
      await audit(page);
      await page.screenshot({ path: info.outputPath("candidate-preview-tablet.png") });
      await page.setViewportSize(viewport);
    }

    await page.getByRole("button", { name: "Show published versions" }).click();
    await expect(page.getByText("No published versions yet.")).toBeVisible();
    await page.getByRole("heading", { name: "Published versions" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("publication-history.png") });

    const second = await context.newPage();
    await second.setViewportSize(viewport);
    await second.goto(url);
    const secondTitle = second.getByLabel("Title", { exact: true });
    await expect(secondTitle).toHaveValue("Count distinct values");
    await title.fill("Winning title");
    await secondTitle.fill("Local title to copy");
    await save.click();
    await expect(page.getByRole("status").filter({ hasText: "Last saved" })).toBeVisible();
    const conflict = second.waitForResponse(
      (response) =>
        response.request().method() === "PUT" && response.url().includes("/v1/assessments/"),
    );
    await second.getByRole("button", { name: "Save draft" }).click();
    expect((await conflict).status()).toBe(409);
    await expect(second.getByRole("heading", { name: "Draft conflict" })).toBeVisible();
    await expect(secondTitle).toHaveValue("Local title to copy");
    await second.getByRole("button", { name: "Copy local draft" }).click();
    await expect(second.getByText("Local draft copied.")).toBeVisible();
    expect(await second.evaluate(() => navigator.clipboard.readText())).toContain(
      "Local title to copy",
    );
    await audit(second);
    await second.screenshot({ path: info.outputPath("editor-conflict.png") });
    await second.getByRole("button", { name: "Reload latest draft" }).click();
    await expect(secondTitle).toHaveValue("Winning title");
    await expect(second.getByRole("heading", { name: "Draft conflict" })).toHaveCount(0);

    await page.getByRole("link", { name: "Assessments" }).click();
    await expect(page.getByRole("link", { name: "Winning title" })).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("library-drafts.png") });

    const visitor = await context
      .browser()
      ?.newContext({ baseURL: new URL(url).origin, ignoreHTTPSErrors: true, viewport });
    if (!visitor) throw new Error("Expected an independent browser context.");
    try {
      const foreign = await visitor.newPage();
      await signIn(foreign, `Foreign-draft-${width}`);
      await foreign.goto(url);
      await expect(foreign.getByRole("alert")).toHaveText("Assessment not found.");
      await expect(foreign.getByLabel("Reference source", { exact: true })).toHaveCount(0);
      await audit(foreign);
      await foreign.screenshot({ path: info.outputPath("foreign-draft.png") });
    } finally {
      await visitor.close();
    }
  });
}

test("library search covers loaded entries and pagination fetches the next page", async ({
  page,
}) => {
  await signIn(page, "Browser-assessment-pagination");
  const identity = await (await page.request.get("/v1/session")).json();
  const origin = new URL(page.url()).origin;
  for (let index = 1; index <= 26; index++) {
    const response = await page.request.post("/v1/assessments", {
      headers: { Origin: origin, "X-CSRF-Token": identity.csrfToken },
      data: {
        title: `Practice task ${index}`,
        prompt: "Return a number.",
        starter: "",
        referenceSource: "",
        durationMin: 30,
        cases: [],
        rubric: [],
      },
    });
    expect(response.status()).toBe(201);
  }
  await page.goto("/assessments");
  await expect(page.getByRole("link", { name: "Practice task 26", exact: true })).toBeVisible();
  await page.getByLabel("Search loaded assessments").fill("Practice task 1");
  await expect(page.getByRole("link", { name: "Practice task 1", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("link", { name: "Practice task 1", exact: true })).toBeVisible();
});

test("operator cannot open the owner library", async ({ page }) => {
  await signIn(page, "Browser-assessment-operator", "operator");
  await page.goto("/assessments");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
});
