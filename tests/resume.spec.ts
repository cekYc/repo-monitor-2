import { expect, test, type Page } from "@playwright/test";
import { Octokit } from "@octokit/rest";
import { buildSampleAnalysis } from "../src/lib/sample-analysis";
import { incomplete, lastCommit, nextStep, recentProjects, type ResumeScan } from "../src/lib/resume";
import { cachedResume, scanResume } from "../src/lib/resume-scan";
import { serverCache } from "../src/lib/cache";

function fixture(overrides: Partial<ResumeScan> = {}): ResumeScan {
  return {
    checkedAt: Date.now(), defaultBranch: "trunk", pulls: [], issues: [], branches: [],
    limited: false, moreBranches: false, moreWork: false, ...overrides,
  };
}

const pull = { number: 16, title: "Toolbar keyboard navigation" };
const issue = { number: 4, title: "Keep focus on tab change" };

test("open PR, then issue, then compare a non-default branch, never a guess from inactivity", () => {
  const scan = fixture({ pulls: [pull], issues: [issue], branches: ["fix/lists#1"] });
  expect(nextStep(scan)?.path).toBe("/pull/16");
  expect(nextStep({ ...scan, pulls: [] })?.path).toBe("/issues/4");
  expect(nextStep({ ...scan, issues: [], pulls: [] })?.path).toBe("/compare/trunk...fix%2Flists%231");
  expect(nextStep(fixture())).toBeNull();
  const [first, second, third, fourth] = buildSampleAnalysis().repos;
  const repos = recentProjects([{ ...first, archived: true }, second, { ...third, isContributed: true }, fourth]);
  expect(repos).toEqual([fourth, second]);
  expect(lastCommit({ ...first, lastCommitAt: null })).toBeNull();
  expect(lastCommit({ ...first, lastCommitAt: undefined })).toBeNull();
});

function client(fetch: (url: string) => Promise<Response>) {
  return new Octokit({ request: { fetch }, log: { debug() {}, info() {}, warn() {}, error() {} } });
}

test("reads GitHub sequentially, separates PRs and issues and excludes matching tips", async () => {
  const paths: string[] = [];
  let active = 0;
  let peak = 0;
  const api = client(async (url) => {
    const path = new URL(url).pathname;
    paths.push(path);
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    if (path.endsWith("/issues")) {
      expect(new URL(url).searchParams.get("state")).toBe("open");
      return Response.json([issue, { ...pull, pull_request: {} }], { headers: { link: '<url>; rel="next"' } });
    }
    return Response.json([
      { name: "trunk", commit: { sha: "a" } },
      { name: "merged", commit: { sha: "a" } },
      { name: "feature", commit: { sha: "b" } },
    ]);
  });
  const result = await scanResume(api, "ada", "ui", "trunk");
  expect(paths).toEqual(["/repos/ada/ui/issues", "/repos/ada/ui/branches"]);
  expect(peak).toBe(1);
  expect(result.pulls).toEqual([pull]);
  expect(result.issues).toEqual([issue]);
  expect(result.branches).toEqual(["feature"]);
  expect(result.moreWork).toBe(true);
  expect(incomplete(result)).toBe(true);
});

test("quota, denied branches and old reports return partial evidence safely", async () => {
  for (const status of [200, 403, 429]) {
    let calls = 0;
    const api = client(async () => {
      calls++;
      return Response.json(status === 200 ? [issue] : { message: "API rate limit exceeded" },
        { status, headers: { "x-ratelimit-remaining": status === 200 ? "3" : "0" } });
    });
    const result = await scanResume(api, "ada", "ui", "main");
    expect(calls).toBe(1);
    expect(result.limited).toBe(true);
    expect(result.branches).toBeNull();
    expect(nextStep(result)?.kind).toBe(status === 200 ? "issue" : undefined);
  }
  const old = client(async (url) => {
    if (url.includes("/branches")) return Response.json({ message: "Denied" }, { status: 403 });
    if (url.includes("/issues")) return Response.json([]);
    return Response.json({ default_branch: "current" });
  });
  const partial = await scanResume(old, "ada", "ui", null);
  expect(partial.defaultBranch).toBe("current");
  expect(incomplete(partial)).toBe(true);
  expect(partial.branches).toBeNull();
  expect(nextStep(partial)).toBeNull();
});

test("simultaneous checks share one scan, cached checks are free and errors release the lock", async () => {
  const key = "test:resume";
  let calls = 0;
  const run = async () => { calls++; return fixture(); };
  try {
    await Promise.all([cachedResume(key, run), cachedResume(key, run)]);
    await cachedResume(key, run);
    expect(calls).toBe(1);
    serverCache.delete(key);
    await expect(cachedResume(key, async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    await cachedResume(key, run);
    expect(calls).toBe(2);
  } finally {
    serverCache.delete(key);
  }
});

async function open(page: Page, options: { sample?: boolean; limited?: boolean; english?: boolean } = {}) {
  const data = buildSampleAnalysis();
  data.user.login = "ada";
  data.analysisScope = "owner";
  data.repos[0].private = true;
  const calls: string[] = [];
  let pending = 0;
  let peak = 0;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/api/analyze-stream") {
      return route.fulfill({ contentType: "text/event-stream", body: "event: complete\ndata: " + JSON.stringify(data) + "\n\n" });
    }
    if (url.pathname === "/api/resume") {
      expect(url.search).toBe("");
      expect(route.request().method()).toBe("POST");
      const { repo, owner, defaultBranch } = route.request().postDataJSON();
      expect(owner).toBe("ada");
      expect(defaultBranch).toBe("main");
      calls.push(repo);
      peak = Math.max(peak, ++pending);
      await new Promise((resolve) => setTimeout(resolve, 20));
      pending--;
      const result = repo === "rust-diffs" ? fixture({ pulls: [pull], issues: [issue], branches: ["fix"] })
        : repo === "atlas-ui" ? fixture({ issues: [issue], branches: null, limited: !!options.limited })
        : repo === "pulse-collector" ? fixture({ branches: ["new-ui"] }) : fixture();
      return route.fulfill({ json: result });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  if (options.english) await page.addInitScript(() => {
    localStorage.setItem("repo-monitor-locale", "en");
    localStorage.setItem("repo-monitor-theme", "dark");
  });
  await page.goto(options.sample ? "/" : "/?user=ada");
  await page.locator((options.sample ? ".preview" : ".live") + " .resume-tab").click();
  await expect(page.locator(".resume-row")).toHaveCount(6);
  expect(calls).toHaveLength(0);
  return { calls, peak: () => peak };
}

test("scans five at a time, links to the next step, keeps filters and tab switches local", async ({ page }, info) => {
  const { calls, peak } = await open(page);
  const view = page.locator(".resume");
  const rows = view.locator(".resume-row");
  await view.locator(".resume-header button").click();
  await expect(view.getByRole("status")).toContainText("5/6");
  expect(calls).toHaveLength(5);
  expect(peak()).toBe(1);
  await expect(rows.first().locator(".resume-next > a")).toHaveAttribute("href", "https://github.com/ada/rust-diffs/pull/16");
  await expect(rows.nth(1).locator(".resume-next > a")).toHaveAttribute("href", "https://github.com/ada/atlas-ui/issues/4");
  await expect(rows.nth(1)).toContainText("Kısmi sonuç");
  await expect(rows.nth(2).locator(".resume-next > a")).toHaveAttribute("href", "https://github.com/ada/pulse-collector/compare/trunk...new-ui");
  await view.screenshot({ path: info.outputPath("desktop.png") });
  await view.getByRole("button", { name: /Açık iş bulunanlar/ }).click();
  await expect(rows).toHaveCount(3);
  await view.getByRole("searchbox").fill("RUST");
  await expect(rows).toHaveCount(1);
  await page.locator(".view-tabs button").first().click();
  await page.locator(".resume-tab").click();
  await expect(rows).toHaveCount(1);
  expect(calls).toHaveLength(5);
  await view.getByRole("searchbox").clear();
  await view.locator(".resume-header button").click();
  await expect(view.getByRole("status")).toContainText("6/6");
  expect(new Set(calls).size).toBe(6);
});

test("quota stops the queue after the current repo and keeps the observed evidence", async ({ page }) => {
  const { calls } = await open(page, { limited: true });
  await page.locator(".resume-header button").click();
  await expect(page.locator(".resume-warning")).toContainText("kotasını");
  expect(calls).toEqual(["rust-diffs", "atlas-ui"]);
  await expect(page.locator(".resume-status")).toContainText("2/6");
  await expect(page.locator(".resume-row").nth(1)).toContainText(issue.title);
});

test("one repo on mobile, English and dark, without leaking private results to storage", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { calls } = await open(page, { english: true });
  await page.getByRole("button", { name: "Check · atlas-ui", exact: true }).click();
  await expect(page.locator(".resume-status")).toContainText("1/6");
  expect(calls).toEqual(["atlas-ui"]);
  await expect(page.locator(".resume")).toContainText("Partial results");
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(stored).not.toContain(issue.title);
  await page.locator(".resume").screenshot({ path: info.outputPath("mobile.png") });
  for (const width of [320, 390, 760, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 810 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator(".view-tabs").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
});

test("sample recommendations stay local without GitHub links", async ({ page }) => {
  const { calls } = await open(page, { sample: true });
  await expect(page.locator(".resume [data-kind]")).toHaveCount(3);
  await expect(page.locator(".resume a")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("stop cancels the queue, and truncated counts do not imply zero open PRs", async ({ page }) => {
  await open(page);
  let calls = 0;
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/resume", async (route) => {
    calls++;
    if (calls === 1) await hold;
    await route.fulfill({ json: fixture({ issues: [issue], moreWork: true }) });
  });
  await page.locator(".resume-header button").click();
  await expect.poll(() => calls).toBe(1);
  await page.getByRole("button", { name: "Durdur" }).click();
  release();
  await expect(page.locator(".resume-status")).toContainText("0/6");
  await page.locator(".resume-row").first().getByRole("button").click();
  await expect(page.locator(".resume-status")).toContainText("1/6");
  const evidence = page.locator(".resume-evidence").first();
  await expect(evidence).toContainText("PR —");
  await expect(evidence).toContainText("Issue ≥1");
  expect(calls).toBe(2);
});

test("the resume API rejects malformed repository references before contacting GitHub", async ({ request }) => {
  const res = await request.post("/api/resume", { data: { owner: "ada", repo: "../other" } });
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({ code: "bad_request" });
});
