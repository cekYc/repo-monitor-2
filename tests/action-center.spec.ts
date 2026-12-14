import { expect, test, type Page } from "@playwright/test";
import { Octokit } from "@octokit/rest";
import { buildSampleAnalysis } from "../src/lib/sample-analysis";
import { healthActions, healthReport, scoreRepo, type CheckResults, type HealthResult } from "../src/lib/health";
import { cachedHealth, githubStatus, scanHealth } from "../src/lib/health-scan";
import { serverCache } from "../src/lib/cache";

const passing: CheckResults = {
  hasReadme: true, hasLicense: true, hasDescription: true, hasCI: true,
  recentUpdate: true, lowIssueRatio: true,
};
const result = (name: string, changes: Partial<CheckResults> = {}) =>
  scoreRepo(name, { ...passing, ...changes });

function report(): HealthResult {
  return {
    ...healthReport("atlas", [
      result("rust-diffs", { hasCI: false, lowIssueRatio: false }),
      result("atlas-ui", { hasReadme: false, hasDescription: false }),
      result("pulse-collector", { hasLicense: false, recentUpdate: false }),
      result("site"),
    ]),
    checkedAt: Date.UTC(2026, 11, 14, 9, 30),
  };
}

test("weights come from the health checks, with no tasks for unknown or passing checks", () => {
  const missing = result("demo", {
    hasReadme: false, hasCI: false, hasLicense: false, hasDescription: false,
    recentUpdate: false, lowIssueRatio: false,
  });
  expect(missing.score).toBe(0);
  expect(result("ok").score).toBe(100);
  expect(healthActions([missing, result("ok"), result("unverified", { hasCI: null })]))
    .toEqual([
      { repo: "demo", key: "hasReadme", points: 25 },
      { repo: "demo", key: "hasLicense", points: 20 },
      { repo: "demo", key: "hasCI", points: 20 },
      { repo: "demo", key: "hasDescription", points: 15 },
      { repo: "demo", key: "recentUpdate", points: 10 },
      { repo: "demo", key: "lowIssueRatio", points: 10 },
    ]);
  expect(report().repos.map((repo) => repo.score)).toEqual([100, 70, 70, 60]);
  expect(report().overallScore).toBe(75);
});

test("concurrent scans share one request, rechecks respect the cache and retry failed scans", async () => {
  const key = "test:health:atlas";
  let calls = 0;
  const scan = async () => {
    calls++;
    return report();
  };
  try {
    const results = await Promise.all([cachedHealth(key, false, scan), cachedHealth(key, true, scan)]);
    expect(results.map(({ status }) => status)).toEqual(["MISS", "HIT"]);
    expect((await cachedHealth(key, true, scan)).status).toBe("HIT");
    expect(calls).toBe(1);
    serverCache.set(key, report(), -1, 60_000);
    expect((await cachedHealth(key, false, scan)).status).toBe("STALE");
    expect((await cachedHealth(key, true, scan)).status).toBe("MISS");
    expect(calls).toBe(2);
    serverCache.delete(key);
    await expect(cachedHealth(key, false, async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    expect((await cachedHealth(key, false, scan)).status).toBe("MISS");
    expect(calls).toBe(3);
    expect(githubStatus({ status: 403, message: "Access denied" })).toBe(403);
    expect(githubStatus({ status: 403, message: "API rate limit exceeded" })).toBe(429);
  } finally {
    serverCache.delete(key);
  }
});

test("GitHub checks are sequential, ignore forks and private repos, and stop on quota", async () => {
  const calls: string[] = [];
  let inFlight = 0;
  let peak = 0;
  const projects = ["ok", "missing", "partial", "limit", "after", "fork", "private"].map((name) => ({
    name, description: "Demo", default_branch: "main", license: { key: "mit" },
    fork: name === "fork", private: name === "private", pushed_at: new Date().toISOString(),
    stargazers_count: 0, open_issues_count: name === "missing" ? 2 : 1,
  }));
  const api = new Octokit({ request: { fetch: async (url: string) => {
    const path = new URL(url).pathname;
    calls.push(path);
    inFlight++;
    peak = Math.max(inFlight, peak);
    await new Promise((resolve) => setTimeout(resolve, 1));
    inFlight--;
    if (path === "/users/atlas/repos") return Response.json(projects);
    if (path.endsWith("/missing/readme")) return Response.json({ message: "Not Found" }, { status: 404 });
    if (path.endsWith("/partial/readme")) return Response.json({ message: "Unavailable" }, { status: 503 });
    if (path.endsWith("/limit/readme")) return Response.json({ message: "Quota" }, { status: 429 });
    if (path.endsWith("/readme")) return Response.json({ name: "README.md" });
    return Response.json({
      tree: path.includes("/ok/") ? [{ path: ".github/workflows/test.yml" }] : [],
      truncated: path.includes("/partial/"),
    });
  } }, log: { debug() {}, info() {}, warn() {}, error() {} } });
  const data = await scanHealth(api, "atlas");
  expect(peak).toBe(1);
  expect(calls).toHaveLength(8);
  expect(calls.at(-1)).toBe("/repos/atlas/limit/readme");
  expect(data.limited).toBe(true);
  expect(data.repos).toHaveLength(5);
  expect(data.repos.find((repo) => repo.name === "ok")?.score).toBe(100);
  expect(data.repos.find((repo) => repo.name === "partial")?.checks).toMatchObject({ hasReadme: null, hasCI: null });
  expect(healthActions(data.repos).map(({ repo, key }) => [repo, key])).toEqual([
    ["missing", "hasReadme"], ["missing", "hasCI"], ["missing", "lowIssueRatio"],
  ]);
});

async function openHealth(page: Page, getResult: () => HealthResult, english = false) {
  const analysis = buildSampleAnalysis();
  analysis.user.login = "atlas";
  analysis.user.name = "Atlas";
  const requests: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/api/analyze-stream") {
      return route.fulfill({
        contentType: "text/event-stream",
        body: "event: complete\ndata: " + JSON.stringify(analysis) + "\n\n",
      });
    }
    if (url.pathname === "/api/health-score") {
      requests.push(url.search);
      return route.fulfill({ json: getResult(), headers: { "X-Cache": "HIT" } });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  if (english) await page.addInitScript(() => {
    localStorage.setItem("repo-monitor-locale", "en");
    localStorage.setItem("repo-monitor-theme", "dark");
  });
  await page.goto("/?user=atlas");
  await page.locator(".report.live .view-tabs").getByRole("button", { name: english ? "Health" : "Sağlık" }).click();
  expect(requests).toHaveLength(0);
  await page.getByRole("button", { name: english ? "Run checks" : "Kontrolleri çalıştır" }).click();
  await expect(page.locator(".action-center")).toBeVisible();
  return requests;
}

test("the live list reuses the same report, filters and links to the relevant GitHub pages", async ({ page }, info) => {
  const requests = await openHealth(page, report);
  const jobs = page.locator(".action-center li");
  await expect(jobs).toHaveCount(6);
  await expect(page.locator(".action-points")).toHaveText(["+25 puan", "+20 puan", "+20 puan", "+15 puan", "+10 puan", "+10 puan"]);
  await expect(jobs.first()).toContainText("README ekle");
  await expect(jobs.first().locator("a")).toHaveAttribute("href", "https://github.com/atlas/atlas-ui");
  await expect(jobs.filter({ hasText: "CI iş" }).locator("a")).toHaveAttribute("href", "https://github.com/atlas/rust-diffs/actions");
  await expect(jobs.filter({ hasText: "Açık işleri" }).locator("a")).toHaveAttribute("href", "https://github.com/atlas/rust-diffs/issues");
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".reports:not([hidden])").screenshot({ path: info.outputPath("desktop.png") });
  await page.getByRole("searchbox", { name: "Repo ara" }).fill("RUST");
  await expect(jobs).toHaveCount(2);
  await page.locator(".check-bars button").first().click();
  await expect(page.getByText("Bu filtrelere uygun iş yok")).toBeVisible();
  await page.getByRole("button", { name: "Filtreleri temizle" }).click();
  await page.getByRole("combobox", { name: "Tüm kontroller" }).selectOption("hasCI");
  await expect(jobs).toHaveCount(1);
  await page.getByRole("button", { name: "Kontrol tablosu" }).click();
  await expect(page.locator(".health-matrix tbody tr")).toHaveCount(1);
  await expect(page.locator(".health-matrix")).toContainText("rust-diffs");
  await page.getByRole("button", { name: "Yalnızca eksikler" }).click();
  await expect(page.locator(".health-matrix tbody tr")).toHaveCount(3);
  await page.getByRole("button", { name: /Eylem merkezi/ }).click();
  await expect(jobs).toHaveCount(6);
  await page.locator(".view-tabs button").first().click();
  await page.getByRole("button", { name: "Sağlık", exact: true }).click();
  await expect(jobs).toHaveCount(6);
  expect(requests).toEqual(["?username=atlas"]);
});

test("a fresh check removes resolved tasks and unverified checks never become actions", async ({ page }) => {
  let data = healthReport("atlas", [result("site", { hasReadme: null, hasCI: false })]);
  const requests = await openHealth(page, () => data);
  await expect(page.locator(".health-warning")).toContainText("1 kontrol doğrulanamadı");
  await expect(page.locator(".action-center li")).toHaveCount(1);
  await page.getByRole("button", { name: "Kontrol tablosu" }).click();
  await expect(page.locator(".health-matrix [aria-label='Doğrulanamadı']")).toHaveCount(1);
  await page.getByRole("button", { name: /Eylem merkezi/ }).click();
  await page.locator(".action-filters select").selectOption("hasCI");
  data = healthReport("atlas", [result("site", { hasReadme: null })]);
  await page.getByRole("button", { name: "Yeniden kontrol et" }).click();
  await expect(page.getByText("Doğrulanmış eksik yok")).toBeVisible();
  data = healthReport("atlas", [result("site")]);
  await page.getByRole("button", { name: "Yeniden kontrol et" }).click();
  await expect(page.getByText("Tüm kontroller geçti")).toBeVisible();
  await expect(page.locator(".health-warning")).toHaveCount(0);
  expect(requests).toEqual(["?username=atlas", "?username=atlas&refresh=1", "?username=atlas&refresh=1"]);
});

test("repeated work groups by check, expands locally and fits mobile in English dark mode", async ({ page }, info) => {
  const data = healthReport("atlas", Array.from({ length: 12 }, (_, index) =>
    result("long-name-for-a-repository-" + index, { hasReadme: false, hasCI: false })
  ));
  const requests = await openHealth(page, () => data, true);
  await expect(page.locator(".action-center li")).toHaveCount(2);
  await expect(page.locator(".action-projects a")).toHaveCount(8);
  await expect(page.locator(".action-points")).toHaveText(["+25 pts per repo", "+20 pts per repo"]);
  await expect(page.locator("html")).toHaveClass(/dark/);
  for (const width of [1024, 760, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBeLessThanOrEqual(width);
    if (width === 390) {
      await page.locator(".health-work").scrollIntoViewIfNeeded();
      await page.locator(".health-work").screenshot({ path: info.outputPath("mobile.png") });
    }
  }
  await page.getByRole("button", { name: /Show more/ }).first().click();
  await expect(page.locator(".action-projects a")).toHaveCount(16);
  await expect(page.locator(".action-projects a").first()).toHaveAttribute("href", "https://github.com/atlas/long-name-for-a-repository-0");
  await page.getByRole("button", { name: "Show less" }).click();
  await page.getByRole("combobox", { name: "All checks" }).selectOption("hasCI");
  await expect(page.locator(".action-center li")).toHaveCount(1);
  await expect(page.locator(".action-projects a")).toHaveCount(4);
  expect(requests).toHaveLength(1);
});

test("sample health is interactive without API checks or outbound task links", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/**", (route) => {
    if (route.request().url().includes("/api/health-score")) calls++;
    return route.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Sağlık" }).click();
  await expect(page.locator(".action-center li").first()).toBeVisible();
  await expect(page.locator(".action-center a")).toHaveCount(0);
  await expect(page.locator(".grade-panel")).toContainText("77");
  expect(calls).toBe(0);
});
