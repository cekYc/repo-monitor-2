import { expect, test, type Page } from "@playwright/test";
import { buildSampleAnalysis } from "../src/lib/sample-analysis";
import { hasName, resolveMembers, type ProjectCollection } from "../src/lib/collections";

function report(login = "atlas") {
  const data = buildSampleAnalysis();
  data.user.login = login;
  data.repos.forEach((repo, index) => { repo.id = index + 1; });
  return data;
}

async function mock(page: Page, data = report()) {
  const calls: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.startsWith("/api/")) calls.push(url.pathname);
    if (url.pathname === "/api/analyze-stream") {
      return route.fulfill({
        contentType: "text/event-stream",
        body: "event: complete\ndata: " + JSON.stringify(data) + "\n\n",
      });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  return calls;
}

const dialog = (page: Page) => page.getByRole("dialog");
const bar = (page: Page) => page.locator(".collection-bar");
const chip = (page: Page, name: string) => bar(page).locator(".folder-strip button").filter({ hasText: name });
const rows = (page: Page) => page.locator(".library > .repo-row");
const button = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true });

async function create(page: Page, name: string, repos: string[]) {
  await bar(page).getByRole("button", { name: "Yeni koleksiyon" }).click();
  await dialog(page).getByRole("textbox").fill(name);
  for (const repo of repos) await dialog(page).getByRole("checkbox", { name: repo }).check();
  await button(page, "Oluştur").click();
  await expect(dialog(page)).toHaveCount(0);
}

test("old report keys resolve without dropping temporarily missing members", () => {
  const folder: ProjectCollection = { id: 1, name: "İş", color: "gold", members: ["name:atlas-ui", "id:870"] };
  expect(hasName([folder], " iş ")).toBe(true);
  expect(hasName([folder], "iş", 1)).toBe(false);
  expect(resolveMembers([folder], report().repos)[0].members).toEqual(["id:1", "id:870"]);
});

test("local folders survive reload, share repos, filter the table and leave totals and exclusions alone", async ({ page }, info) => {
  const calls = await mock(page);
  await page.goto("/?user=atlas");
  await expect(page.locator(".live .collection-bar")).toBeVisible();
  const summary = page.locator(".report-summary");
  const original = await summary.innerText();
  const before = [...calls];
  await create(page, "  Araçlar  ", ["atlas-ui", "rust-diffs"]);
  await expect(rows(page)).toHaveCount(2);
  await rows(page).filter({ hasText: "atlas-ui" }).locator(".repo-folder").click();
  await expect(dialog(page).getByRole("checkbox", { name: "Araçlar" })).toBeChecked();
  await dialog(page).getByRole("textbox").fill("Yayında");
  await button(page, "Kaydet").click();
  await expect(chip(page, "Yayında")).toContainText("1");
  await chip(page, "Yayında").click();
  await expect(rows(page)).toHaveCount(1);
  expect(await summary.innerText()).toBe(original);
  await rows(page).getByRole("button", { name: "Genel dağılımdan hariç tut" }).click();
  await chip(page, "Araçlar").click();
  await expect(rows(page).filter({ hasText: "atlas-ui" })).toHaveClass(/excluded/);
  await page.getByRole("searchbox", { name: "Listede filtrele" }).fill("RUST");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("rust-diffs");
  await page.getByRole("searchbox", { name: "Listede filtrele" }).clear();
  await chip(page, "Koleksiyonsuz").click();
  await expect(rows(page)).toHaveCount(4);
  expect(calls).toEqual(before);
  await page.reload();
  await chip(page, "Tümü").click();
  await expect(rows(page)).toHaveCount(6);
  await page.locator(".library").screenshot({ path: info.outputPath("desktop.png") });
  await chip(page, "Yayında").click();
  await rows(page).locator(".repo-folder").click();
  await dialog(page).getByRole("checkbox", { name: "Yayında" }).uncheck();
  await button(page, "Kaydet").click();
  await expect(page.getByText("Bu koleksiyonda görünür repo yok")).toBeVisible();
  await chip(page, "Araçlar").click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Katkılar" }).click();
  await expect(bar(page)).toHaveCount(0);
});

test("rename, reject duplicates, cancel and confirm deletion without losing repositories", async ({ page }) => {
  const calls = await mock(page);
  await page.goto("/");
  await rows(page).filter({ hasText: "atlas-ui" }).locator(".repo-folder").click();
  await expect(dialog(page).getByRole("checkbox", { name: "atlas-ui" })).toBeChecked();
  await dialog(page).getByRole("textbox").fill("  ");
  await expect(button(page, "Oluştur")).toBeDisabled();
  await dialog(page).getByRole("textbox").fill("Beta");
  await button(page, "Oluştur").click();
  await create(page, "İş", ["atlas-ui", "rust-diffs"]);
  await bar(page).getByRole("button", { name: /Koleksiyonu düzenle/ }).click();
  await dialog(page).getByRole("textbox").fill(" beta ");
  await expect(dialog(page).getByRole("alert")).toBeVisible();
  await expect(button(page, "Kaydet")).toBeDisabled();
  await dialog(page).getByRole("textbox").fill("Deneme");
  await button(page, "Mavi").click();
  await dialog(page).getByRole("checkbox", { name: "rust-diffs" }).uncheck();
  await button(page, "Kaydet").click();
  await expect(bar(page).locator(".current-folder")).toHaveAttribute("data-tone", "blue");
  await expect(rows(page)).toHaveCount(1);
  await bar(page).getByRole("button", { name: /Koleksiyonu düzenle/ }).click();
  await button(page, "Koleksiyonu sil").click();
  await button(page, "Vazgeç").click();
  await button(page, "Koleksiyonu sil").click();
  await button(page, "Koleksiyonu sil").click();
  await expect(chip(page, "Deneme")).toHaveCount(0);
  await expect(chip(page, "Beta")).toContainText("1");
  await expect(rows(page)).toHaveCount(6);
  expect(calls.filter((path) => path.includes("analyze"))).toEqual([]);
});

test("owner folders follow repo IDs, stay separate from public and other profiles and store no private names", async ({ page }) => {
  const data = report();
  data.analysisScope = "owner";
  data.repos[0].private = true;
  await mock(page, data);
  await page.goto("/?user=atlas");
  await expect(page.locator(".live .collection-bar")).toBeVisible();
  await create(page, "Yerel", ["atlas-ui"]);
  const saved = await page.evaluate(async () => new Promise<string>((resolve, reject) => {
    const request = indexedDB.open("repo-monitor-collections");
    request.onsuccess = () => {
      const db = request.result;
      const query = db.transaction("libraries").objectStore("libraries").getAll();
      query.onsuccess = () => { db.close(); resolve(JSON.stringify(query.result)); };
      query.onerror = () => reject(query.error);
    };
  }));
  expect(saved).not.toContain("atlas-ui");
  expect(saved).toContain("id:1");
  data.repos[0].name = "renamed";
  await page.reload();
  await chip(page, "Yerel").click();
  await expect(rows(page)).toContainText("renamed");
  data.user.login = "other";
  await page.goto("/?user=other");
  await expect(page.locator(".live .collection-bar")).toBeVisible();
  await expect(chip(page, "Yerel")).toHaveCount(0);
  data.user.login = "atlas";
  data.analysisScope = "public";
  data.repos.shift();
  await page.goto("/?user=atlas");
  await expect(page.locator(".live .collection-bar")).toBeVisible();
  await expect(chip(page, "Yerel")).toHaveCount(0);
  await expect(page.locator(".library")).not.toContainText("renamed");
});

test("mobile, English, dark mode and bulk editing across pages", async ({ page }, info) => {
  const data = report();
  const repo = data.repos[0];
  data.repos.push(...Array.from({ length: 9 }, (_, i) => ({ ...repo, id: 100 + i, name: "web-" + i })));
  await mock(page, data);
  await page.addInitScript(() => {
    localStorage.setItem("repo-monitor-locale", "en");
    localStorage.setItem("repo-monitor-theme", "dark");
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?user=atlas");
  await page.locator(".live .library").getByRole("button", { name: "Next" }).click();
  await bar(page).getByRole("button", { name: "New collection" }).click();
  await dialog(page).getByRole("textbox").fill("Client projects");
  await dialog(page).getByRole("searchbox").fill("WEB-");
  await button(page, "Select visible").click();
  await dialog(page).getByRole("searchbox").clear();
  await expect(dialog(page).locator("input:checked")).toHaveCount(9);
  await dialog(page).screenshot({ path: info.outputPath("mobile.png") });
  await button(page, "Create").click();
  await expect(rows(page)).toHaveCount(9);
  const picker = bar(page).getByRole("combobox", { name: "Collections" });
  await picker.selectOption("unfiled");
  await expect(rows(page)).toHaveCount(6);
  await picker.selectOption({ label: "Client projects · 9" });
  await expect(rows(page)).toHaveCount(9);
  for (const width of [320, 390, 760, 1024]) {
    await page.setViewportSize({ width, height: 810 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await bar(page).getByRole("button", { name: /Edit collection/ }).click();
    expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
  }
});

test("storage denial leaves a working repo table and retry", async ({ page }) => {
  await mock(page);
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, version) {
      if (name === "repo-monitor-collections" && !sessionStorage.getItem("retry")) {
        throw new DOMException("blocked", "SecurityError");
      }
      return open.call(this, name, version);
    };
  });
  await page.goto("/");
  await expect(page.locator(".collection-notice")).toBeVisible();
  await expect(rows(page)).toHaveCount(6);
  await page.evaluate(() => sessionStorage.setItem("retry", "1"));
  await page.locator(".collection-notice button").click();
  await create(page, "Recovered", ["atlas-ui"]);
  await expect(rows(page)).toHaveCount(1);
});

test("another tab cannot overwrite newer edits with an old dialog", async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await mock(tab);
    await tab.goto("/");
    await bar(tab).getByRole("button", { name: "Yeni koleksiyon" }).click();
    await dialog(tab).getByRole("textbox").fill(tab === page ? "First" : "Second");
  }
  await button(page, "Oluştur").click();
  await expect(chip(page, "First")).toBeVisible();
  await button(other, "Oluştur").click();
  await expect(other.locator(".collection-notice")).toContainText("başka bir sekmede");
  await expect(chip(other, "First")).toBeVisible();
  await expect(chip(other, "Second")).toHaveCount(0);
});

test("a failed write keeps the unsaved selection available for retry", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  await bar(page).getByRole("button", { name: "Yeni koleksiyon" }).click();
  await dialog(page).getByRole("textbox").fill("Yeniden");
  await dialog(page).getByRole("checkbox", { name: "atlas-ui" }).check();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      if (this.transaction.db.name === "repo-monitor-collections") {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return request;
    };
  });
  await button(page, "Oluştur").click();
  await expect(dialog(page).getByRole("alert")).toContainText("Kaydedilemedi");
  await expect(dialog(page).getByRole("checkbox", { name: "atlas-ui" })).toBeChecked();
  await expect(chip(page, "Yeniden")).toHaveCount(0);
  await button(page, "Oluştur").click();
  await expect(chip(page, "Yeniden")).toContainText("1");
});
