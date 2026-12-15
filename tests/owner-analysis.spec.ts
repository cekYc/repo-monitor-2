import { expect, test, type Page } from "@playwright/test";
import { createSessionToken, SESSION_COOKIE } from "../src/lib/auth";
import { fetchUserAnalysis } from "../src/lib/github";
import { privateReport } from "../src/lib/private-metadata";
import type { PrivateRepo } from "../src/lib/private-report";
import { buildSampleAnalysis } from "../src/lib/sample-analysis";

test("public stream includes forks only for the verified owner ID and never requests private details", async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async input => {
    const path = new URL(String(input)).pathname;
    calls.push(path);
    if (path === "/users/Ada") return Response.json({ id: 75, login: "Ada" });
    if (path === "/users/Ada/repos") return Response.json([
      { id: 1, name: "base", private: false, fork: false },
      { id: 2, name: "copy", private: false, fork: true },
      { id: 3, name: "internal", private: true, fork: false },
    ]);
    if (path.endsWith("/languages")) return Response.json({ Ruby: 1024 });
    return Response.json([]);
  };
  try {
    const owner = await fetchUserAnalysis("Ada", undefined, undefined, undefined, 75);
    expect(owner.analysisScope).toBe("owner");
    expect(owner.repos.map(r => r.name)).toEqual(["base", "copy"]);
    expect(owner.totalBytes).toBe(2048);
    calls.length = 0;
    await fetchUserAnalysis("Ada", undefined, undefined, undefined, 75);
    expect(calls).toEqual(["/users/Ada", "/users/Ada/repos"]);
    for (const viewer of [undefined, 76]) {
      const report = await fetchUserAnalysis("Ada", undefined, undefined, undefined, viewer);
      expect(report.analysisScope).toBe("public");
      expect(report.repos.map(r => r.name)).toEqual(["base"]);
    }
    expect(calls.join(" ")).not.toContain("internal");
  } finally {
    globalThis.fetch = original;
  }
});

test("owner endpoint rejects a different profile before contacting GitHub", async ({ request }) => {
  const old = process.env.APP_SESSION_KEY;
  try {
    process.env.APP_SESSION_KEY = "test-only-local-playwright-session-key";
    const session = await createSessionToken({ login: "Ada", userId: 75, appToken: "ghu_test", avatarUrl: "" });
    const headers = { cookie: SESSION_COOKIE + "=" + session };
    const auth = await request.get("/api/auth/session", { headers });
    expect((await auth.json()).user).toEqual({ login: "Ada", avatarUrl: "", hasMetadata: true });
    const denied = await request.get("/api/private?profile=other", { headers });
    expect(denied.status()).toBe(403);
    expect(denied.headers()["cache-control"]).toContain("no-store");
    expect((await request.get("/api/private?profile=ada")).status()).toBe(401);
  } finally {
    if (old === undefined) delete process.env.APP_SESSION_KEY;
    else process.env.APP_SESSION_KEY = old;
  }
});

test("only personally owned private metadata is read, including forks and archives", async () => {
  const grant = { id: 11, app_id: 83, permissions: { metadata: "read" }, account: { id: 75 } };
  const project = { id: 1, private: true, full_name: "Ada/private-fork", fork: true, archived: true,
    description: "sample", owner: { id: 75 }, size: 16, unrelated: "redacted" };
  const calls: string[] = [];
  const result = await privateReport({ appToken: "ghu_local", appId: 83, userId: 75, ownerLogin: "ada" },
    0, async url => {
      const path = new URL(String(url)).pathname;
      calls.push(path);
      if (path === "/user/installations") return Response.json({ total_count: 2,
        installations: [grant, { ...grant, id: 22, account: { id: 101 } }] });
      if (path === "/user/installations/11/repositories") return Response.json({ total_count: 5,
        repositories: [project, { ...project, id: 2, owner: { id: 101 } },
          { ...project, id: 3, full_name: "org/other" }, { ...project, id: 4, private: false },
          { ...project, id: 5, owner: null }] });
      return Response.json({ Swift: 300 });
    });
  expect(calls).toEqual(["/user/installations", "/user/installations/11/repositories", "/repos/Ada/private-fork/languages"]);
  expect(result.total).toBe(1);
  expect(result.repos[0]).toMatchObject({ fork: true, archived: true, diskBytes: 16384, description: "sample" });
  expect(JSON.stringify(result)).not.toMatch(/redacted|ghu_local/);
});

const privateRepo: PrivateRepo = {
  id: 90, fullName: "Ada/hidden-project", description: "Internal app", primary: "Swift",
  languages: [{ name: "Swift", bytes: 768 }, { name: "Go", bytes: 256 }],
  diskBytes: 40960, stars: 5, forks: 3, openItems: 7, fork: true, archived: true, license: "MIT",
  created: "2025-03-01T12:00:00Z", updated: "2026-01-01T12:00:00Z", pushed: new Date().toISOString(),
  topics: ["local-only"], branch: "stable",
};

async function mock(page: Page) {
  const state = {
    granted: true, signedIn: true, inventory: "same", count: 1, missing: false,
    offsets: [] as number[], requests: [] as string[],
  };
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    state.requests.push(req.url() + (req.postData() ?? ""));
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/api/auth/session") {
      return route.fulfill({ json: { user: state.signedIn ? { login: "Ada", avatarUrl: "", hasMetadata: true } : null } });
    }
    if (url.pathname === "/api/analyze-stream") {
      const data = buildSampleAnalysis();
      const login = url.searchParams.get("username")!;
      data.user = { ...data.user, login, name: "Ada", bio: null };
      data.analysisScope = state.signedIn && login.toLowerCase() === "ada" ? "owner" : "public";
      data.repos = [{ ...data.repos[0], id: 1, name: "public-app", size: 2, private: false,
        languages: { Go: 1024 }, totalBytes: 1024, languagePercentages: [{ name: "Go", bytes: 1024, value: 100 }] }];
      data.overallLanguages = data.repos[0].languagePercentages;
      data.totalBytes = 1024;
      data.totalRepos = 1;
      return route.fulfill({ contentType: "text/event-stream", body: "event: complete\ndata: " + JSON.stringify(data) + "\n\n" });
    }
    if (url.pathname === "/api/private") {
      expect(url.searchParams.get("profile")).toBe("ada");
      const offset = Number(url.searchParams.get("offset"));
      state.offsets.push(offset);
      if (!state.granted) return route.fulfill({ status: 403, json: { code: "denied" } });
      const repos = Array.from({ length: Math.min(20, state.count - offset) }, (_, i) => ({
        ...privateRepo, id: privateRepo.id + offset + i,
        fullName: privateRepo.fullName + (offset + i || ""),
        languages: state.missing ? null : privateRepo.languages,
        diskBytes: state.missing ? null : privateRepo.diskBytes,
      }));
      return route.fulfill({ json: { repos, login: "Ada", connected: true, total: state.count,
        inventory: offset ? state.inventory : "same", more: state.count > offset + 20 } });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  return state;
}

test("owner scope combines totals, excludes individual repos, keeps exports public and clears revoked data", async ({page}, info) => {
  const state = await mock(page);
  await page.goto("/?user=aDA");
  const sizes = page.locator(".report-summary .repo-sizes b");
  const scope = page.locator(".owner-switch button");
  const hidden = page.locator(".library .repo-row").filter({ hasText: "hidden-project" });
  await expect(sizes).toHaveText(["2 KB", "42 KB"]);
  await expect(page.locator(".figures dd").first()).toHaveText("2");
  await expect(page.locator(".legend")).toContainText("Swift");
  await expect(hidden.locator(".score")).toHaveText("—");
  await page.locator(".report").screenshot({ path: info.outputPath("combined.png") });
  await hidden.locator(".row-actions button").first().click();
  await expect(sizes).toHaveText(["1 KB", "2 KB"]);
  await hidden.locator(".row-actions button").first().click();
  await scope.nth(1).click();
  await expect(hidden).toHaveCount(0);
  await expect(sizes).toHaveText(["1 KB", "2 KB"]);
  await scope.nth(2).click();
  await expect(sizes).toHaveText(["1 KB", "40 KB"]);
  await expect(page.locator(".pulse-panel")).toContainText("Son push tarihine");
  await expect(page.locator(".figures dd").nth(1)).toHaveText("7");
  await hidden.locator(".row-name button.truncate").click();
  await expect(hidden).toContainText("Internal app");
  await expect(hidden).toContainText("stable");
  await expect(hidden).toContainText("768 B");
  await expect(hidden.locator("a")).toHaveCount(1);
  await expect(hidden.locator("a")).toHaveAttribute("href", "https://github.com/Ada/hidden-project");
  for (const width of [320,390,768,960,1360]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width)).toBe(true);
    if (width === 390) await page.locator(".report").screenshot({ path: info.outputPath("mobile.png") });
  }
  await scope.first().click();
  await page.getByRole("button", { name: "PNG için seç" }).click();
  await page.getByRole("button", { name: "Tümünü Seç" }).click();
  await expect(hidden.getByRole("checkbox")).toBeDisabled();
  await expect(page.locator(".library .export-list")).toContainText("public-app");
  await expect(page.locator(".library .export-list")).not.toContainText("hidden-project");
  await page.evaluate(() => {
    new MutationObserver(() => {
      const summary = document.querySelector(".report > .export-list");
      if (summary) document.body.dataset.exportCheck = summary.textContent ?? "";
    }).observe(document.querySelector(".live")!, { childList: true });
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", {name: "Açık repoları indir"}).click();
  expect((await download).suggestedFilename()).toContain(".png");
  const png = await page.locator("body").getAttribute("data-export-check");
  expect(png).toContain("Go");
  expect(png).not.toMatch(/Swift|42 KB|hidden-project/);
  await page.getByRole("button", {name: "İçgörüler"}).click();
  await expect(page.locator(".visibility-split").first()).toContainText("Swift");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/hidden-project|Swift/);
  expect(state.requests.join(" ")).not.toMatch(/hidden-project|Swift/);
  state.granted = false;
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect(page.locator(".live")).not.toContainText("hidden-project");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await page.getByRole("button", {name:"Genel bakış"}).click();
  await expect(page.locator(".owner-status")).toContainText("Erişim doğrulanamadı");
  await expect(sizes).toHaveText(["1 KB", "2 KB"]);
});

test("all pages load automatically and a changing inventory fails closed", async ({ page }) => {
  const state = await mock(page);
  state.count = 41;
  await page.goto("/?user=Ada");
  await expect(page.locator(".figures dd").first()).toHaveText("42");
  expect(state.offsets).toEqual([0,20,40]);
  state.inventory = "different";
  await page.locator(".owner-status button").click();
  await expect(page.locator(".owner-status")).toContainText("yüklenemedi");
  await expect(page.locator(".live")).not.toContainText("hidden-project");
  expect(state.offsets).toEqual([0,20,40,0,20]);
});

test("visitors and other profiles never request the private overlay", async ({ page }) => {
  const state = await mock(page);
  await page.goto("/?user=other");
  await expect(page.locator(".library")).toContainText("public-app");
  state.signedIn = false;
  await page.goto("/?user=Ada");
  await expect(page.locator(".library")).toContainText("public-app");
  await expect(page.locator(".owner-strip")).toHaveCount(0);
  expect(state.offsets).toEqual([]);
});

test("missing measurements are distinct from empty repos in English", async ({ page }) => {
  const state = await mock(page);
  state.missing = true;
  await page.addInitScript(() => localStorage.setItem("repo-monitor-locale", "en"));
  await page.goto("/?user=Ada");
  await page.locator(".owner-switch button").last().click();
  await expect(page.locator(".repo-sizes b")).toHaveText(["—", "—"]);
  await expect(page.locator(".language-panel")).toContainText("Language data is incomplete");
  await expect(page.locator(".row-lang").first()).toContainText("Swift");
});
