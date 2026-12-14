import { expect, test, type Page } from "@playwright/test";
import { loadPublicProfile } from "../src/lib/public-profile";
import { publicSummary, selection, showcasePath, type Showcase } from "../src/lib/showcase";
import { buildSampleAnalysis } from "../src/lib/sample-analysis";

const login = "ada";
const account = { login: "Ada", id: 31, name: "Ada Deniz", bio: "Developer tools and web interfaces.",
  private_gists: 4000, total_private_repos: 337, owned_private_repos: 18, public_repos: 1024 };
function project(id: number, name: string) {
  return {
    id, name, description: "Project " + name, stargazers_count: id, forks_count: id + 1,
    language: id === 1 ? "Go" : "Rust", pushed_at: new Date().toISOString(), fork: false,
    private: false, visibility: "public", owner: { login, id: account.id },
  };
}

const projects = [project(1, "tools"), project(2, "renderer"), project(3, "core"), project(4, "library")];
const secret = { ...project(5, "secret-customer"), language: "SecretLang", private: true,
  visibility: "private", stargazers_count: 700000 };
const headers = { etag: '"public-only"' };
const fixture = (rows: unknown[] = projects): typeof fetch => async (url) =>
  Response.json(String(url).includes("/repos?") ? rows : account, { headers });

test("only anonymous, explicitly public owned projects can affect the response, selection or totals", async () => {
  const calls: string[] = [];
  const result = await loadPublicProfile("Ada", async (url, init) => {
    calls.push(String(url));
    const outgoing = new Headers(init?.headers);
    expect(outgoing.has("cookie")).toBe(false);
    expect(outgoing.has("authorization")).toBe(false);
    expect(outgoing.has("x-github-token")).toBe(false);
    expect(init).toMatchObject({ cache: "no-store", credentials: "omit", redirect: "error" });
    return fixture([
      projects[0], secret, { ...secret, private: false }, { ...secret, visibility: "public" },
      { ...secret, private: false, visibility: undefined }, { ...projects[1], fork: true },
      { ...projects[2], owner: { id: 40, login } }, { ...projects[3], owner: { id: 31, login: "other" } },
    ])(url);
  });
  expect(calls).toHaveLength(2);
  expect(calls[1]).toContain("type=owner");
  expect(result.projects.map((p) => p.name)).toEqual(["tools"]);
  expect(publicSummary(result)).toEqual({ stars: 1, languages: [["Go", 1]], recent: 1 });
  expect(JSON.stringify(result)).not.toMatch(/secret|SecretLang|700000|private|public_repos/);
  expect(selection(result.projects, "secret-customer,does-not-exist")).toEqual([]);
  expect(showcasePath(result.login, result.projects)).toMatch(/^\/p\/Ada\?pick=[0-9a-f]{16}$/);
});

test("a public-to-private change removes the project even for a previously copied link", async () => {
  const old = await loadPublicProfile(login, fixture([projects[0], project(5, "previously-public")]));
  const id = old.projects[1].key;
  const current = await loadPublicProfile(login, fixture([projects[0], secret]));
  expect(selection(current.projects, id)).toEqual([]);
  expect(publicSummary(current).stars).toBe(1);
  expect(JSON.stringify(current)).not.toContain("previously-public");
  const renamed = await loadPublicProfile(login, fixture([project(1, "renamed")]));
  expect(selection(renamed.projects, old.projects[0].key)[0].name).toBe("renamed");
});

test("ETags require GitHub confirmation, concurrent reads share requests and errors never serve cached data", async () => {
  const prior = await loadPublicProfile(login, fixture());
  let calls = 0;
  const confirm: typeof fetch = async (_, init) => {
    calls++;
    expect(new Headers(init?.headers).get("if-none-match")).toBe('"public-only"');
    return new Response(null, { status: 304 });
  };
  const [first, second] = await Promise.all([loadPublicProfile(login, confirm), loadPublicProfile("ADA", confirm)]);
  expect(calls).toBe(2);
  expect(second.projects).toEqual(first.projects);
  expect(first.projects).toEqual(prior.projects);
  await expect(loadPublicProfile(login, async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  await expect(loadPublicProfile(login, async () => new Response(null, { status: 429 }))).rejects.toMatchObject({ status: 429 });
  await expect(loadPublicProfile("../ada", confirm)).rejects.toMatchObject({ status: 400 });
  expect(calls).toBe(2);
});

test("pages are read in sequence, duplicate IDs are counted once, low quota stops pagination", async () => {
  const calls: string[] = [];
  let active = 0;
  let peak = 0;
  const profile = await loadPublicProfile(login, async (url) => {
    const parsed = new URL(String(url));
    calls.push(parsed.pathname);
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    const page = parsed.searchParams.get("page");
    if (!page) return Response.json(account);
    return Response.json(page === "1" ? [projects[0]] : [projects[0], projects[3], secret], {
      headers: { link: '<https://example.invalid/>; rel="next"', "x-ratelimit-remaining": page === "1" ? "44" : "2" },
    });
  });
  expect(calls).toHaveLength(3);
  expect(peak).toBe(1);
  expect(profile.projects).toHaveLength(2);
  expect(profile.partial).toBe(true);
});

async function intercept(page: Page, response: () => Showcase | number, english = false) {
  const requests: string[] = [];
  await page.addInitScript(({ english }) => {
    localStorage.setItem("repo-monitor-gh-token", "marker-only");
    localStorage.setItem("repo-monitor-cache-v3-ada", JSON.stringify({ name: "secret-customer" }));
    if (english) {
      localStorage.setItem("repo-monitor-locale", "en");
      localStorage.setItem("repo-monitor-theme", "dark");
    }
  }, { english });
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.startsWith("/api/")) requests.push(url.pathname);
    if (url.pathname === "/api/public-profile") {
      expect(req.headers()["x-github-token"]).toBeUndefined();
      expect(await req.headerValue("cookie")).toBeNull();
      expect(url.searchParams.size).toBe(1);
      const data = response();
      return typeof data === "number" ? route.fulfill({ status: data, json: {} }) : route.fulfill({ json: data });
    }
    if (url.pathname === "/api/analyze-stream") {
      const data = buildSampleAnalysis();
      data.user.login = "ada";
      data.analysisScope = "owner";
      data.repos[0].private = true;
      data.repos[0].name = "secret-customer";
      return route.fulfill({ contentType: "text/event-stream", body: "event: complete\ndata: " + JSON.stringify(data) + "\n\n" });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  return requests;
}

test("owner analysis opens a session-free page, picker updates only the shared link and survives reload", async ({ page, context }, info) => {
  const data = await loadPublicProfile(login, fixture([...projects, secret]));
  await context.addCookies([{ name: "viewer", value: "active", url: "http://127.0.0.1:3438/" }]);
  await page.addInitScript(() => {
    let value = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (text: string) => { value = text; },
      readText: async () => value,
    } });
  });
  const calls = await intercept(page, () => data);
  await page.goto("/?user=ada");
  await expect(page.locator(".library")).toContainText("secret-customer");
  const open = page.getByRole("link", { name: "Herkese açık vitrini aç" });
  await expect(open).toHaveAttribute("href", "/p/ada");
  calls.length = 0;
  await open.click();
  const names = page.locator(".folio-list h3");
  await expect(names).toHaveText(["library", "core", "renderer"]);
  await expect(page.locator(".folio-meta dd")).toHaveText(["4", "10", "4"]);
  await expect(page.locator("body")).not.toContainText("secret-customer");
  await expect(page.locator(".mast")).toHaveCount(0);
  await page.getByRole("button", { name: "Projeleri seç" }).click();
  await page.getByRole("button", { name: "Seçimden çıkar · core" }).click();
  await page.getByRole("searchbox").fill("TOOLS");
  await page.locator(".folio-options button").click();
  await page.getByRole("button", { name: "Yukarı taşı · tools" }).click();
  await page.getByRole("button", { name: "Uygula" }).click();
  await expect(names).toHaveText(["library", "tools", "renderer"]);
  await page.getByRole("button", { name: "Bağlantıyı kopyala" }).click();
  await expect(page.getByText("Bağlantı kopyalandı")).toBeVisible();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared).toBe(page.url());
  expect(shared).not.toMatch(/library|renderer|tools|secret|token/);
  expect(calls).toEqual(["/api/public-profile"]);
  await page.goto(shared);
  await expect(names).toHaveText(["library", "tools", "renderer"]);
  await expect(page.locator(".folio-list a").first()).toHaveAttribute("href", "https://github.com/Ada/library");
  await page.locator(".showcase").screenshot({ path: info.outputPath("desktop.png") });
});

test("English dark mode, viewport bounds and manual copying without clipboard permission", async ({ page }, info) => {
  const data = await loadPublicProfile(login, fixture(projects));
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  const calls = await intercept(page, () => ({ ...data, partial: true }), true);
  await page.goto("/p/ada");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.locator(".folio-manual input")).toHaveValue(/\/p\/Ada\?pick=/);
  await expect(page.getByRole("status")).toContainText("Partial list");
  await page.getByRole("button", { name: "Choose projects" }).click();
  await page.getByRole("button", { name: "Remove from selection · library" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".folio-list h3").first()).toHaveText("library");
  for (const width of [320, 390, 680, 710, 840, 1024]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width)).toBe(true);
    if (width === 390) await page.locator(".showcase").screenshot({ path: info.outputPath("mobile.png") });
  }
  expect(calls).toEqual(["/api/public-profile"]);
});

test("no stale or name-based fallback for a hidden project, failure or unknown owner", async ({ page }) => {
  const data = await loadPublicProfile(login, fixture());
  let reply: Showcase | number = data;
  await intercept(page, () => reply);
  await page.goto("/p/ada?pick=" + data.projects[0].key);
  await expect(page.locator(".folio-list h3")).toHaveText("tools");
  reply = { ...data, projects: [data.projects[2]] };
  await page.reload();
  await expect(page.locator(".folio-empty")).toContainText("artık görüntülenemiyor");
  await expect(page.locator(".folio-list li")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Project tools");
  await expect(page.locator('a[href$="/tools"]')).toHaveCount(0);
  await expect(page.locator(".folio-meta dd")).toHaveText(["1", "3", "1"]);
  await expect(page.locator(".folio-languages")).not.toContainText("Go");
  reply = 502;
  await page.reload();
  const message = page.getByRole("main").getByRole("alert");
  await expect(message).toContainText("doğrulanamadı");
  await expect(page.locator(".folio-list")).toHaveCount(0);
  reply = 404;
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(message).toContainText("bulunamadı");
});

test("example is isolated from live profiles and never generates fake destinations", async ({ page }) => {
  const calls = await intercept(page, () => 502);
  await page.goto("/p");
  await expect(page.locator(".folio-list li")).toHaveCount(3);
  await expect(page.locator(".folio-list a, .folio-meta button")).toHaveCount(0);
  expect(calls).toEqual([]);
});
