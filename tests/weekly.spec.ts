import { expect, test, type Page } from "@playwright/test";
import { buildSampleAnalysis } from "../src/lib/sample-analysis";
import { buildWeeklyDigest, watchedChange, DAY_MS } from "../src/lib/weekly";
import type { RepoInfo } from "../src/lib/github";
import type { Snapshot } from "../src/lib/watchlist";

const now = Date.parse("2026-12-14T22:30:00Z");
const end = "2026-12-14";

function project(name: string, counts: Record<string, number>, created = "2025-01-01"): RepoInfo {
  const repo = buildSampleAnalysis().repos[0];
  return {
    ...repo, name, created_at: created + "T08:15:00Z",
    advancedMetrics: { ...repo.advancedMetrics!, commitsByDate: counts, commitDates: Object.keys(counts) },
  };
}

function analysis() {
  const data = buildSampleAnalysis();
  data.user.login = "ada";
  data.repos = [
    project("ui", { "2026-12-07": 4, "2026-12-08": 2, "2026-12-14": 5 }),
    project("service", { "2026-12-02": 3, "2026-12-09": 2 }),
    project("starter", {}, "2026-12-11"),
    project("quiet", { "2026-11-30": 17 }),
  ];
  data.totalRepos = data.repos.length;
  return data;
}

test("calendar weeks include today, cross year boundaries, and do not follow old activity", () => {
  const repo = project("core", { "2025-12-22": 50, "2025-12-23": 11, "2025-12-29": 6,
    "2025-12-30": 2, "2026-01-05": 4, "2026-01-06": 10 });
  const period = buildWeeklyDigest([repo], "2026-01-05", "2026-01-05");
  expect(period.start).toBe("2025-12-30");
  expect(period.current).toMatchObject({ activeDays: 2, count: 6 });
  expect(period.previous.count).toBe(17);
  expect(period.delta).toBe(-11);
  const silent = buildWeeklyDigest([repo], end, end);
  expect(silent.current.count).toBe(0);
  expect(silent.projects).toHaveLength(0);
});

test("new repos count without commits and pre-creation work and contributions stay out", () => {
  const first = project("first", { "2026-12-08": 22 }, "2026-12-10");
  const other = { ...project("other", { [end]: 11 }), isContributed: true };
  const report = buildWeeklyDigest([first, other], end, end);
  expect(report.current).toEqual({ count: 0, created: 1, activeDays: 0, partial: false });
  expect(report.projects.map((p) => p.repo.name)).toEqual(["first"]);
});

test("truncated, missing, date-only and stale reports never produce misleading deltas", () => {
  const repo = project("ui", { "2026-12-06": 97, [end]: 3 });
  const metrics = repo.advancedMetrics!;
  metrics.commitSampleTruncated = true;
  const clipped = buildWeeklyDigest([repo], end, end);
  expect(clipped.previous.partial).toBe(true);
  expect(clipped.current.partial).toBe(false);
  expect(clipped.delta).toBeNull();
  metrics.commitsByDate = undefined;
  metrics.commitDates = [end, end];
  const legacy = buildWeeklyDigest([repo], end, end);
  expect(legacy.current).toMatchObject({ partial: true, count: 1 });
  expect(legacy.delta).toBeNull();
  expect(buildWeeklyDigest([{ ...repo, advancedMetrics: undefined }], end, end).current.partial).toBe(true);
  const stale = buildWeeklyDigest(analysis().repos, end, "2026-12-12");
  expect(stale.current.count).toBe(4);
  expect(stale.days.map((day) => day.partial)).toEqual([false, false, false, false, false, true, true]);
  expect(stale.delta).toBeNull();
});

function check(offset: number, stars: number, watchId = "repo:ada/ui"): Snapshot {
  return { type: "repo", watchId, timestamp: now + offset * DAY_MS, data: {
    stars, forks: 1, watchers: 2, openIssues: 7, openPRs: 1, sizeKb: 16,
    pushedAt: end, recentCommits: 4, topLanguages: [], latestReleaseTag: null, latestReleaseAt: null,
    releaseCount: 1, contributorCount: 2,
  } };
}

test("watch deltas need distinct checks of the same repo inside the window", () => {
  const id = "repo:ada/ui";
  const history = [check(-7, 90), check(-2, 7), check(1, 80), check(-1, 50, "repo:others/ui")];
  expect(watchedChange(history, id, "2026-12-08", now)).toBeNull();
  expect(watchedChange([...history, check(-2, 8)], id, "2026-12-08", now)).toBeNull();
  const diff = watchedChange([...history, check(-6, 4)], id, "2026-12-08", now);
  expect(diff?.metrics).toEqual([{ key: "stars", before: 4, after: 7, delta: 3 }]);
  expect(diff?.from).toBe(now - 6 * DAY_MS);
});

async function open(page: Page, options: {
  sample?: boolean; english?: boolean; watch?: boolean; stale?: boolean; owner?: boolean;
} = {}) {
  await page.clock.setFixedTime(now);
  const data = analysis();
  if (options.owner) {
    data.analysisScope = "owner";
    data.repos.push(...Array.from({ length: 9 }, (_, i) => ({
      ...project("internal-" + i + "-" + "a".repeat(70), { [end]: 1 }), private: true,
    })));
    data.totalRepos = data.repos.length;
  }
  const calls: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.startsWith("/api/")) calls.push(url.pathname);
    if (url.pathname === "/api/analyze-stream") {
      if (options.stale) return route.fulfill({ status: 429, json: { code: "rate_limit" } });
      return route.fulfill({ contentType: "text/event-stream", body: "event: complete\ndata: " + JSON.stringify(data) + "\n\n" });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  if (options.english) await page.addInitScript(() => {
    localStorage.setItem("repo-monitor-locale", "en");
    localStorage.setItem("repo-monitor-theme", "dark");
  });
  if (options.stale) await page.addInitScript(({ data, stamp }) => {
    localStorage.setItem("repo-monitor-cache-v3-ada", JSON.stringify({ data, timestamp: stamp }));
  }, { data, stamp: now - 2 * DAY_MS });
  if (options.watch) {
    await page.goto("/manifest.json");
    await page.evaluate((checks) => new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("repo-monitor-db", 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        const watches = db.createObjectStore("watches", { keyPath: "id" });
        const snapshots = db.createObjectStore("snapshots", { keyPath: "id", autoIncrement: true });
        snapshots.createIndex("watchId", "watchId");
        for (const id of new Set(checks.map((c) => c.watchId))) {
          watches.add({ id, type: "repo", label: id.slice(5), addedAt: 1 });
        }
        for (const entry of checks) snapshots.add(entry);
      };
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    }), [check(-8, 11), check(-4, 3), check(-1, 9), check(-1, 1, "repo:ada/service"),
      check(-6, 1, "repo:other/ui"), check(-1, 99, "repo:other/ui")]);
  }
  await page.goto(options.sample ? "/" : "/?user=ada");
  const target = page.locator(options.sample ? ".preview .weekly-tab" : ".live .weekly-tab");
  await expect(target).toBeVisible();
  // The server-rendered preview can appear before the header has hydrated.
  await expect.poll(() => calls).toEqual(expect.arrayContaining(["/api/auth/session", "/api/rate-limit"]));
  calls.length = 0;
  await target.click();
  await expect(page.locator(".week-bars button")).toHaveCount(7);
  return calls;
}

test.use({ timezoneId: "Europe/Istanbul" });

test("works from the current report and IndexedDB with no new requests or scope mixing", async ({ page }, info) => {
  const calls = await open(page, { watch: true });
  const rows = page.locator(".week-row");
  await expect(page.locator(".week-total b")).toHaveText("9");
  await expect(page.locator(".week-comparison strong")).toHaveText("+2");
  await expect(page.locator(".week-facts dd")).toHaveText(["3", "3", "1"]);
  await expect(rows).toHaveCount(3);
  await expect(page.locator(".week-watch")).toHaveCount(1);
  await expect(page.locator(".week-watch")).toContainText("Yıldız +6");
  await expect(page.locator(".week-watches")).toContainText("1 repo için");
  await page.locator(".report").screenshot({ path: info.outputPath("weekly.png") });
  await page.locator(".week-bars button").last().click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("ui");
  await expect(rows.locator("b")).toHaveText("5");
  await expect(rows.locator(".week-delta")).toHaveText("+1");
  await page.getByRole("button", { name: /Tüm hafta/ }).click();
  await rows.first().locator("button").nth(3).click();
  await expect(rows).toContainText("starter");
  await page.locator(".week-bars button").nth(2).click();
  await expect(page.locator(".week-empty")).toBeVisible();
  await page.locator(".view-tabs button").first().click();
  await page.locator(".repo-row").filter({ has: page.getByRole("button", { name: "ui", exact: true }) })
    .getByRole("button", { name: /hariç tut/ }).click();
  await page.locator(".weekly-tab").click();
  await expect(page.locator(".week-total b")).toHaveText("2");
  await expect(page.locator(".week-watches")).toContainText("1 repo için");
  await expect(page.locator(".week-watch")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("a cached fallback shows missing days and withholds the comparison", async ({ page }) => {
  await open(page, { stale: true });
  await expect(page.locator(".week-total b")).toHaveText("≥4");
  await expect(page.locator(".week-bars button b").last()).toHaveText("—");
  await expect(page.locator(".week-comparison strong")).toHaveCount(0);
  await expect(page.locator(".week-warning")).toContainText("eksik");
});

test("English mobile dark mode, keyboard interaction and responsive navigation", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await open(page, { english: true });
  await expect(page.locator(".weekly-tab")).toHaveText("Weekly digest");
  await page.locator(".week-bars button").first().press("Enter");
  await expect(page.locator(".week-row")).toHaveCount(1);
  await page.locator(".weekly").screenshot({ path: info.outputPath("mobile.png") });
  for (const width of [320, 390, 560, 730, 760, 781, 820, 901, 1024, 1050, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width)).toBe(true);
    expect(await page.locator(".view-tabs").evaluate((e) => e.scrollWidth <= e.clientWidth + 1), String(width)).toBe(true);
  }
  expect(calls).toEqual([]);
});

test("sample week uses its own anchor and never opens user projects", async ({ page }) => {
  const calls = await open(page, { sample: true });
  await expect(page.locator(".week-total b")).toHaveText("28");
  await expect(page.locator(".week-comparison strong")).toHaveText("+15");
  await expect(page.locator(".week-date")).toContainText("Eyl");
  await expect(page.locator(".weekly a")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("long owner lists expand without saving private report details to browser storage", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const calls = await open(page, { owner: true });
  await expect(page.locator(".week-row")).toHaveCount(8);
  await page.getByRole("button", { name: "Tüm projeleri göster" }).click();
  await expect(page.locator(".week-row")).toHaveCount(12);
  await expect(page.locator(".week-name .lucide-lock")).toHaveCount(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("internal-");
  await page.getByRole("button", { name: "Daha az göster" }).click();
  await expect(page.locator(".week-row")).toHaveCount(8);
  expect(calls).toEqual([]);
});
