import { expect, test } from "@playwright/test";
import { SignJWT } from "jose";
import { acceptedGrant, appOrigin } from "../src/lib/app-config";
import { createSessionToken, verifySessionToken } from "../src/lib/auth";
import { privateReport } from "../src/lib/private-metadata";
import { publicOctokit } from "../src/lib/public-octokit";
import { combineLanguages } from "../src/lib/private-report";

test("the public client uses only the app's public credential and disallows changes", async () => {
  const before: Record<string,string | undefined> = { GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET };
  try {
    process.env.GITHUB_CLIENT_ID = "public-client";
    process.env.GITHUB_CLIENT_SECRET = "public-only-test";
    const api = publicOctokit();
    let calls = 0;
    const send: typeof fetch = async (input, init) => {
      calls++;
      expect(String(input)).toBe("https://api.github.com/users/ada");
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Basic " + Buffer.from("public-client:public-only-test").toString("base64"));
      return Response.json({ login: "ada" });
    };
    await api.users.getByUsername({ username: "ada", request: { fetch: send } });
    await expect(api.request("POST /example", { request: { fetch: send } })).rejects.toThrow("Public read rejected");
    expect(calls).toBe(1);
  } finally {
    for (const key of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"]) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
});

const access = { appToken: "ghu_test", userId: 123, appId: 83 };
const installation = { id: 52, app_id: 83, permissions: { metadata: "read" } };
const raw = { id: 11, private: true, visibility: "private", full_name: "ada/signal",
  size: 40, stargazers_count: 8, forks_count: 3, open_issues_count: 7, default_branch: "main",
  pushed_at: "2026-12-01T12:00:00Z", description: "not in output", permissions: { push: true } };

test("only exact grants pass, and private access tokens cannot enter the public client", () => {
  expect(acceptedGrant("metadata", {access_token:"ghu_example",scope:""})).toBe(true);
  expect(acceptedGrant("metadata", {access_token:"gho_example",scope:"repo"})).toBe(false);
  expect(acceptedGrant("profile", {access_token:"gho_example",scope:"read:user,repo"})).toBe(false);
  expect(acceptedGrant("profile", {access_token:"gho_example",scope:"read:user"})).toBe(true);
  for (const token of ["ghu_example","ghp_example","github_pat_example"]) {
    expect(() => publicOctokit(token)).toThrow();
  }
});

test("old signed sessions cannot authenticate and the new session is encrypted and expires", async () => {
  process.env.APP_SESSION_KEY = "test-only-local-playwright-session-key";
  const legacy = await new SignJWT({ githubToken: "old", login:"ada" })
    .setProtectedHeader({alg:"HS256"}).sign(new TextEncoder().encode(process.env.APP_SESSION_KEY));
  expect(await verifySessionToken(legacy)).toBeNull();
  const identity = { login: "ada", userId: 123, avatarUrl: "", appToken: access.appToken };
  const sealed = await createSessionToken(identity);
  expect(sealed.split(".")).toHaveLength(5);
  expect(await verifySessionToken(sealed)).toEqual(identity);
  expect(await verifySessionToken(await createSessionToken(identity,-1))).toBeNull();
  expect(await verifySessionToken(await createSessionToken({...identity, publicToken:"gho_mixed"}))).toBeNull();
});

test("private requests use only three read endpoints and recheck authorization before cache hits", async () => {
  const calls: string[] = [];
  let active = true;
  const send: typeof fetch = async (url, opts) => {
    const u = new URL(String(url));
    expect(u.origin).toBe("https://api.github.com");
    expect(opts?.method).toBe("GET");
    expect(opts?.redirect).toBe("error");
    expect(opts?.cache).toBe("no-store");
    expect(new Headers(opts?.headers).get("Authorization")).toBe("Bearer " + access.appToken);
    calls.push(u.pathname);
    if(u.pathname === "/user/installations") return Response.json({installations: [installation],total_count:1});
    if(u.pathname === "/user/installations/52/repositories") return Response.json({total_count:4,
      repositories:active ? [raw, {...raw,id:12,private:false}, {...raw,id:13,full_name:"ada/.."},
        {...raw,id:14,visibility:"internal"}] : []});
    if(u.pathname === "/repos/ada/signal/languages") return Response.json({TypeScript: 75, Rust: 25});
    throw new Error("unexpected path");
  };
  const report = await privateReport(access,0,send);
  expect(calls).toEqual(["/user/installations","/user/installations/52/repositories","/repos/ada/signal/languages"]);
  expect(report.repos).toHaveLength(1);
  expect(report.repos[0]).toMatchObject({ diskBytes:40960, stars:8, forks:3, openItems:7, branch:"main" });
  expect(JSON.stringify(report)).not.toMatch(/not in output|permissions|ghu_/);
  expect(combineLanguages(report.repos)[0]).toEqual({name:"TypeScript",bytes:75});
  await privateReport(access,0,send);
  expect(calls).toHaveLength(5);
  active=false;
  expect((await privateReport(access,0,send)).repos).toEqual([]);
});

test("a write grant, contents access or a different app stops before any repository requests", async () => {
  for (const item of [{...installation,app_id:82},{...installation,permissions:{ metadata:"read",contents:"read" }},
    {...installation,permissions:{metadata:"read",issues:"write"}},{...installation,permissions:{}}]) {
    let calls=0;
    await expect(privateReport(access,0,async () => {
      calls++;
      return Response.json({installations:[item],total_count:1});
    })).rejects.toMatchObject({status:403});
    expect(calls).toBe(1);
  }
});

test("small sequential batches, permission recheck, token isolation and low-quota cutoff", async () => {
  let active=0, peak=0, reads=0;
  const send: typeof fetch = async (url,options) => {
    const path=new URL(String(url)).pathname;
    if(path==="/user/installations") return Response.json({installations:[installation],total_count:1});
    if(path.endsWith("/repositories")) return Response.json({total_count:21,
      repositories:Array.from({length:21},(_,i)=>({...raw,id:100+i,full_name:"ada/repo-"+i}))});
    reads++;
    peak=Math.max(peak,++active);
    await Promise.resolve();
    active--;
    return Response.json({Go:new Headers(options?.headers).get("Authorization")?.endsWith("other") ? 1 : 10});
  };
  const first = await privateReport(access,0,send);
  expect(first.repos).toHaveLength(20);
  expect(first.more).toBe(true);
  expect((await privateReport(access,20,send)).repos).toHaveLength(1);
  expect(peak).toBe(1);
  expect((await privateReport({...access,appToken:"ghu_other"},20,send)).repos[0].languages?.[0].bytes).toBe(1);
  expect(reads).toBe(22);
  await expect(privateReport(access,0,async ()=>Response.json({installations:[installation],total_count:1},
    {headers:{"x-ratelimit-remaining":"9"}}))).rejects.toMatchObject({status:429});
});

test("legacy hosts move private sessions to the registered domain before creating any OAuth state", async ({request}) => {
  const site = "https://repom.eraycicek.dev";
  for (const host of ["ceky-repo-monitor.vercel.app", "repo-monitor-2.vercel.app"]) {
    expect(appOrigin("https://" + host)).toBe("https://" + host);
    const options = { headers: { host }, maxRedirects: 0 };
    const page = await request.get("/private?installation_id=42&setup_action=install", options);
    expect(page.status()).toBe(307);
    expect(page.headers().location).toBe(site + "/private");
    const start = await request.get("/api/auth/signin?next=private", options);
    expect(start.status()).toBe(307);
    expect(start.headers().location).toBe(site + "/api/auth/signin?next=private");
    expect(start.headers()["set-cookie"]).toBeUndefined();
  }
  const canonical = await request.get("/api/auth/signin?next=private", {
    headers: { host: "repom.eraycicek.dev" }, maxRedirects: 0,
  });
  expect(new URL(canonical.headers().location).searchParams.get("redirect_uri")).toBe(site + "/api/auth/callback");
});

test("no scope request, PKCE, state check and anonymous denial despite legacy token sources", async ({request}) => {
  const start=await request.get("/api/auth/signin?next=private",{maxRedirects:0});
  const target=new URL(start.headers().location);
  expect(target.origin).toBe("https://github.com");
  expect(target.searchParams.has("scope")).toBe(false);
  expect(target.searchParams.get("code_challenge_method")).toBe("S256");
  expect(target.searchParams.get("code_challenge")).toHaveLength(43);
  const response=await request.get("/api/auth/callback?state=wrong&code=invalid",{maxRedirects:0});
  expect(response.headers().location).toContain("/private?auth_error=invalid");
  const invalid=await request.get("/api/private?token=ghp_fake",{headers:{"X-GitHub-Token":"ghp_example"}});
  expect(invalid.status()).toBe(401);
  expect(invalid.headers()["cache-control"]).toContain("no-store");
  expect(await invalid.json()).toEqual({code:"signin"});
});

test("an incomplete GitHub installation can be retried even if the picker returns 404", async ({page, context}) => {
  const install = "https://github.com/apps/repo-monitor-test/installations/new";
  let installed = false;
  const calls: string[] = [];
  await context.route(install, route => route.fulfill({ status: 404, body: "Not found" }));
  await page.route("**/api/private**", route => {
    calls.push(route.request().url());
    return route.fulfill({ json: { login: "ada", connected: installed, install, total: installed ? 1 : 0,
      repos: installed ? [{id:1,fullName:"ada/signal",languages:[],topics:[]}] : [] } });
  });
  await page.route("**/api/rate-limit",route=>route.fulfill({json:{used:3,limit:60,remaining:57,reset:1}}));
  await page.setViewportSize({width:320,height:800});
  await page.goto("/private?installation_id=42&setup_action=install");
  await expect(page.locator(".pm-welcome")).toContainText("kurulum bekleniyor");
  const [picker] = await Promise.all([
    page.waitForEvent("popup"), page.getByRole("link", {name:"GitHub’da repo seç"}).click(),
  ]);
  await expect(picker.locator("body")).toContainText("Not found");
  await picker.close();
  await page.locator(".pm-help summary").click();
  await expect(page.locator(".pm-help a")).toHaveAttribute("href", "https://github.com/settings/installations");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  installed = true;
  await page.getByRole("button", {name:"Kurulumu kontrol et"}).click();
  await expect(page.locator(".pm-row")).toContainText("ada/signal");
  expect(calls.every(url => url.endsWith("/api/private"))).toBe(true);
});

test("a completed installation without private repos opens access settings instead of reinstalling", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("repo-monitor-locale","en"));
  await page.route("**/api/private", route => route.fulfill({json:{login:"ada",connected:true,total:0,repos:[]}}));
  await page.route("**/api/rate-limit",route=>route.fulfill({json:{used:3,limit:60,remaining:57,reset:1}}));
  await page.goto("/private");
  await expect(page.locator(".pm-welcome")).toContainText("No private repositories selected");
  await expect(page.getByRole("link",{name:"Manage access"})).toHaveAttribute("href","https://github.com/settings/installations");
});

test("private view shows code and disk separately, keeps names local to the screen and clears denied data",async ({page}, info)=>{
  let denied=false;
  await page.addInitScript(()=>localStorage.setItem("repo-monitor-gh-token","marker"));
  await page.route("**/api/private",route=>route.fulfill(denied ? {status:403,json:{code:"denied"}} :
    {json:{login:"ada",total:1,connected:true,repos:[{id:1,fullName:"ada/signal",diskBytes:40960,
      stars:8,openItems:7,forks:3,topics:["small"],languages:[{name:"Rust",bytes:75},{name:"Go",bytes:25}]}]}}));
  await page.route("**/api/rate-limit",route=>route.fulfill({json:{used:3,limit:60,remaining:57,reset:1}}));
  await page.goto("/private");
  await expect(page.locator(".pm-summary h2")).toHaveText("100 B");
  await expect(page.locator(".pm-summary")).toContainText("40 KB");
  await expect(page.locator(".pm-summary li").first()).toContainText("%75");
  await page.locator(".pm-row summary").click();
  await expect(page.locator(".pm-detail")).toContainText("Açık issue ve PR");
  await page.locator(".pm").screenshot({path:info.outputPath("private.png")});
  for(const width of [320,390,768,960,1024,1360]){
    await page.setViewportSize({width,height:850});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width)).toBe(true);
  }
  expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).not.toMatch(/ada\/signal|repo-monitor-gh-token/);
  denied=true;
  await page.locator(".pm-actions button").click();
  await expect(page.locator(".pm")).not.toContainText("ada/signal");
  await expect(page.locator(".pm [role=alert]")).toBeVisible();
});
