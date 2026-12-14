import { expect, test, type Page } from "@playwright/test";
import type { RepoSnapshotData, Snapshot, UserSnapshotData, WatchItem } from "../src/lib/watchlist";

const day = 86_400_000;
const origin = Date.UTC(2026, 3, 1, 10);
const repo: WatchItem = { id: "repo:atlas/core", type: "repo", label: "atlas/core", addedAt: origin };
const profile: WatchItem = { id: "user:atlas", type: "user", label: "atlas", addedAt: origin };
const data: RepoSnapshotData = {
  stars: 8, forks: 5, watchers: 2, openIssues: 8, openPRs: 3, sizeKb: 4096,
  recentCommits: 32, releaseCount: 1, latestReleaseTag: "v1.0", latestReleaseAt: null,
  contributorCount: 3, pushedAt: "2026-04-01T09:20:00Z",
  topLanguages: [{ name: "TypeScript", value: 68 }, { name: "CSS", value: 32 }],
};
const userData: UserSnapshotData = {
  repoCount: 2, repoNames: ["core", "web"], totalStars: 50, totalForks: 4, totalBytes: 1024,
  following: 4, followers: 23, topLanguages: data.topLanguages,
};

function snapshot(offset: number, changes: Partial<RepoSnapshotData> = {}): Snapshot {
  return { timestamp: origin + offset, type: "repo", watchId: repo.id, data: { ...data, ...changes } };
}

function userCheck(offset: number, changes: Partial<UserSnapshotData> = {}): Snapshot {
  return { timestamp: origin + offset, type: "user", watchId: profile.id, data: { ...userData, ...changes } };
}

test.use({ timezoneId: "Europe/Istanbul" });

test.beforeEach(async ({ context, page }) => {
  await page.clock.setFixedTime(origin + 90 * day);
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
});

// Load the production IndexedDB shape before the application first connects.
async function openWatch(page: Page, snapshots: Snapshot[], watches = [repo], version = 1) {
  await page.goto("/manifest.json");
  await page.evaluate(({ watches, snapshots, version }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("repo-monitor-db", version);
    request.onupgradeneeded = () => {
      const db = request.result;
      const list = db.createObjectStore("watches", { keyPath: "id" });
      watches.forEach((watch) => list.add(watch));
      const store = db.createObjectStore("snapshots", { keyPath: "id", autoIncrement: true });
      store.createIndex("watchId", "watchId");
      snapshots.forEach((item) => store.add(item));
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  }), { watches, snapshots, version });
  await page.goto("/watch");
  await page.locator(".time-toggle").first().click();
}

const picker = (page: Page) => page.locator(".time-picker select");
const row = (page: Page, name: string) => page.locator(".time-comparison tr")
  .filter({ has: page.getByText(name, { exact: true }) });

test("compares real dates, including same-day records, without fetching GitHub", async ({ page }) => {
  let requests = 0;
  page.on("request", (r) => { if (/api\/(analyze|repo-analysis)/.test(r.url())) requests++; });
  await openWatch(page, [
    snapshot(-day, { stars: 150 }), snapshot(2 * day), snapshot(2 * day + 1000, { stars: 13 }),
    snapshot(7 * day, { stars: 21, openIssues: 2, topLanguages: [{ name: "TypeScript", value: 100 }] }),
  ]);
  await expect(picker(page).locator("option")).toHaveCount(2);
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["8", "21", "+13"]);
  await expect(row(page, "Açık issue").locator("td")).toHaveText(["8", "2", "-6"]);
  await expect(row(page, "CSS").locator("td")).toHaveText(["%32", "—"]);
  await page.getByRole("button", { name: "Daha yeni kayıt" }).click();
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["13", "21", "+8"]);
  await expect(page.getByText(/Bugün henüz kontrol/)).toBeVisible();
  await page.getByText("Kontrol geçmişi (3)").click();
  await expect(page.locator(".snapshot-table dl")).toHaveCount(3);
  expect(requests).toBe(0);
});

test("first and second manual checks use the normal cache path and keep a failed check out of history", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/repo-analysis?*", (route) => {
    calls.push(route.request().url());
    if (calls.length === 3) return route.fulfill({ status: 429, json: { code: "rate_limit" } });
    return route.fulfill({ json: { ...data, stars: calls.length, languages: [], releases: [] } });
  });
  await openWatch(page, []);
  const check = page.getByRole("button", { name: "Şimdi kontrol et" });
  await expect(picker(page)).toHaveCount(0);
  await expect(page.locator(".time-empty")).toContainText("Henüz kayıt yok");
  await check.click();
  await expect(page.locator(".time-empty")).toContainText("İlk kayıt hazır");
  await check.click();
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["1", "2", "+1"]);
  await expect(page.getByText(/Bugün henüz kontrol/)).toHaveCount(0);
  await expect(page.locator(".time-latest")).toContainText("Bugünkü son kontrol");
  await check.click();
  await expect(page.locator(".watch-changes .text-danger")).toBeVisible();
  await expect(picker(page).locator("option")).toHaveCount(1);
  expect(calls).toHaveLength(3);
  expect(calls.every((url) => !url.includes("refresh="))).toBe(true);
});

test("a selected record stays selected after a check, and retention drops only the oldest", async ({ page }) => {
  let stars = 100;
  await page.route("**/api/repo-analysis?*", (route) => route.fulfill({
    json: { ...data, stars: stars++, languages: data.topLanguages, releases: [] },
  }));
  await openWatch(page, Array.from({ length: 60 }, (_, i) => snapshot((i + 1) * day, { stars: i + 1 })), [repo], 2);
  await picker(page).selectOption({ index: 1 });
  const check = page.getByRole("button", { name: "Şimdi kontrol et" });
  await check.click();
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["2", "100", "+98"]);
  await expect(picker(page).locator("option")).toHaveCount(59);
  await expect(page.locator(".time-foot")).toContainText("3 Nis 2026");
  await check.click();
  await expect(page.getByText(/Seçtiğin kayıt artık/)).toBeVisible();
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["3", "101", "+98"]);
  await page.reload();
  await page.locator(".time-toggle").click();
  await expect(page.locator(".time-count")).toContainText("60 kayıt");
  await expect(picker(page).locator("option")).toHaveCount(59);
});

test("legacy profile records show uncertainty and known visibility changes cannot produce a false delta", async ({ page }) => {
  await openWatch(page, [
    userCheck(0), userCheck(day, { analysisScope: "owner", repoNames: ["core", "secret-project"] }),
    userCheck(2 * day, { analysisScope: "public", repoNames: ["core", "api"], totalBytes: 3072 }),
  ], [profile]);
  await expect(page.locator(".time-machine")).toContainText("Eski kayıtlarda");
  await expect(row(page, "Kod").locator("td")).toHaveText(["1 KB", "3 KB", "+2 KB"]);
  await expect(page.locator(".time-event")).toContainText("Listeye giren repo 1");
  await picker(page).selectOption({ index: 1 });
  await expect(page.locator(".time-machine")).toContainText("özel repo kapsamı farklı");
  await expect(page.locator(".time-comparison")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("secret-project");
});

test("selects a comparable record when the oldest check had different repository access", async ({ page }) => {
  await openWatch(page, [
    userCheck(0, { analysisScope: "owner", totalStars: 200 }),
    userCheck(day, { analysisScope: "public", totalStars: 51 }),
    userCheck(2 * day, { analysisScope: "public", totalStars: 56 }),
  ], [profile], 2);
  await expect(picker(page)).toHaveValue("2");
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["51", "56", "+5"]);
  await page.getByRole("button", { name: "Daha eski kayıt" }).click();
  await expect(page.locator(".time-comparison")).toHaveCount(0);
  await page.getByRole("button", { name: "Daha yeni kayıt" }).click();
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["51", "56", "+5"]);
});

test("check all stops on quota and does not issue parallel checks", async ({ page }) => {
  let calls = 0;
  await page.route(/\/api\/(analyze|repo-analysis)\?/, (route) => {
    calls++;
    return route.fulfill({ status: 429, json: { code: "rate_limit" } });
  });
  await openWatch(page, [], [repo, profile]);
  const all = page.getByRole("button", { name: "Tümünü kontrol et" });
  await all.click();
  await expect(page.locator(".watch-changes .text-danger")).toHaveCount(1);
  await expect(all).toBeEnabled();
  expect(calls).toBe(1);
});

test("stale cached responses do not become today's history or trigger automatic retries", async ({ page }) => {
  let hits = 0;
  await page.route("**/api/repo-analysis?*", (route) => {
    hits++;
    return route.fulfill({
      headers: { "X-Cache": "STALE" },
      json: { ...data, stars: 200, languages: [], releases: [] },
    });
  });
  await openWatch(page, [snapshot(0), snapshot(day, { stars: 12 })]);
  await page.getByRole("button", { name: "Şimdi kontrol et" }).click();
  await expect(page.getByText(/Eski veri kaydedilmedi/)).toBeVisible();
  await expect(row(page, "Yıldız").locator("td")).toHaveText(["8", "12", "+4"]);
  await expect(page.locator(".time-count")).toHaveText("2 kayıt");
  expect(hits).toBe(1);
});

test("mobile and desktop comparison stays in bounds in both locales", async ({ page }, info) => {
  const checks = Array.from({ length: 22 }, (_, i) => snapshot((i + 1) * day, {
    stars: 21 + i * 3 + (i % 5) * 4, forks: i + 3, sizeKb: 3810 + i * 25,
    openIssues: 28 - i, openPRs: 1 + i % 4, latestReleaseTag: i > 8 ? "v2.1.0" : "v1.9.0",
    pushedAt: new Date(origin + i * day).toISOString(),
    topLanguages: [{ name: "TypeScript", value: 51 + i }, { name: "CSS", value: 36 - i }, { name: "HTML", value: 13 }],
  }));
  await openWatch(page, checks);
  await page.locator(".time-bars button").nth(4).click();
  await expect(picker(page)).toHaveValue("5");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1280, 976, 820, 701, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBeLessThanOrEqual(width);
    if (width === 1280 || width === 390) {
      await page.screenshot({ path: info.outputPath(width + ".png"), fullPage: true });
    }
  }
  await page.evaluate(() => {
    localStorage.setItem("repo-monitor-theme", "dark");
    localStorage.setItem("repo-monitor-locale", "en");
  });
  await page.reload();
  await page.getByRole("button", { name: "Time Machine" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("combobox", { name: "Compare from" })).toBeVisible();
  await expect(page.locator(".time-foot")).toContainText("History starts");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: info.outputPath("dark.png"), fullPage: true });
});
