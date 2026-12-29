// Copyright (c) 2026 Udjat contributors. All rights reserved.
// Run npm run test:browser with the backend Python environment and Chrome installed.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const dir = mkdtempSync(join(tmpdir(), "udjat-browser-"));
const env = {
  ...process.env, UDJAT_DATA_SOURCE: "snapshot", UDJAT_SKIP_WARMUP: "1",
  UDJAT_ACCOUNTS_DB: join(dir, "accounts.sqlite3"), UDJAT_REDIS_URL: "", HF_TOKEN: "",
  PYTHONPATH: ["Backend", "src", process.env.PYTHONPATH].filter(Boolean).join(delimiter),
};
let server;
async function start() {
  execFileSync("python", ["Backend/manage_accounts.py", "migrate"], { env });
  server = spawn("python", ["-m", "uvicorn", "app:app", "--host", "127.0.0.1",
    "--port", "0", "--no-access-log"], { env });
  server.stdout.pipe(process.stdout);
  server.stderr.pipe(process.stderr);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Preview startup timeout")), 45000);
    server.once("exit", () => { clearTimeout(timeout); reject(Error("Preview exited")); });
    server.stderr.on("data", chunk => {
      const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (url) { clearTimeout(timeout); resolve(url[0]); }
    });
  });
}

async function run(origin, mobile) {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    ignoreDefaultArgs: mobile ? ["--disable-popup-blocking"] : [],
  });
  try {
    const ctx = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce",
    });
    const errors = [], destinations = [], catalog = [];
    await ctx.route("**/*", route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) {
        if (mobile && url.pathname.endsWith(".mp3")) return route.abort();
        if (url.pathname.startsWith("/flights/")) return route.fulfill({json: []});
        if (["/museums", "/hotels", "/restaurants", "/attractions"].includes(url.pathname)) catalog.push(url.pathname);
        return route.continue();
      }
      if (req.isNavigationRequest()) {
        destinations.push({ url: req.url(), referrer: req.headers().referer });
        return route.fulfill({ contentType: "text/html", body: "<title>Booking test</title>" });
      }
      return route.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(9000);
    page.on("pageerror", e => { errors.push(e.message); console.error(e); });
    page.on("response", r => { if (r.status() >= 400) errors.push(r.url() + " " + r.status()); });
    await page.addInitScript(() => {
      window.print = () => { window.printed = true; };
      Object.defineProperty(navigator, "share", { value: undefined });
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async url => { window.copied = url; } } });
    });
    const el = selector => page.locator(selector).first();
    const click = selector => el(selector).click();
    try {
      await page.goto(origin + "/site/#/login?next=planner");
      const theme = () => el("html").getAttribute("data-theme");
      const before = await theme();
      await click(".theme-toggle");
      assert.notEqual(await theme(), before);
      const sound = () => page.evaluate(() => window.UdjatSound.stats());
      await page.waitForFunction(() => window.UdjatSound?.stats().bgPlaying);
      assert.equal((await sound()).musicSource, mobile ? "synth" : "recording");
      const initialVolume = (await sound()).bgGain;
      await page.evaluate(() => window.UdjatSound.setDucked(true));
      assert.ok((await sound()).bgGain < initialVolume);
      await page.evaluate(() => window.UdjatSound.setDucked(false));
      await click("#sound-toggle");
      assert.equal((await sound()).bgPlaying, false);
      assert.equal(await el("#sound-toggle").getAttribute("aria-pressed"), "false");
      await click("#sound-toggle");
      await page.waitForFunction(() => window.UdjatSound.stats().bgPlaying);
      if (mobile) await click("#lang-toggle");
      assert.equal(await el("html").getAttribute("lang"), mobile ? "ar" : "en");
      if (mobile) await page.getByRole("heading", { name: "حسابي في أوجات" }).waitFor();
      const password = "Only for local tests 42";
      if (!mobile) {
        await click('[data-auth-tab="register"]');
        for (const [key, value] of Object.entries({ fname: "Test", lname: "User", user: "traveler",
          email: "traveler@example.org", pass: password, pass2: password })) {
          await el("#reg-" + key).fill(value);
        }
        await click('[data-toggle-pass="reg-pass"]');
        assert.equal(await el("#reg-pass").getAttribute("type"), "text");
        await click("#reg-submit");
      } else {
        await el("#login-id").fill("traveler");
        await el("#login-pass").fill(password);
        await click("#login-submit");
      }
      await el("#budget").fill("800");
      for (const code of ["EGP", "EUR", "USD"]) {
        await el("#currency").selectOption(code);
        assert.equal(await el("#currency").inputValue(), code);
      }
      await click("#wz-next");
      await click('[data-for="days"] [data-d="1"]');
      assert.equal(await el("#days").inputValue(), "5");
      await click('[data-for="days"] [data-d="-1"]');
      await click("#wz-prev");
      await click("#wz-next");
      assert.equal(await el("#days").inputValue(), "4");
      if (mobile) await el("#days").fill("1");
      await click("#wz-next");
      await click("#wz-back");
      await click('.wz-dots [data-i="2"]');
      await click("#wz-next");
      await click(".adv-chip");
      assert.ok(await el(".adv-chip.on").isVisible());
      await click(".adv-chip");
      await click("#wz-next");
      await click("#go");
      await el("[data-pick-pkg]").waitFor({timeout: 30000});
      assert.equal(await page.locator("[data-pick-pkg]").count(), 3);
      await click('[data-pkg-idx="1"] [data-pick-pkg]');
      await click('[data-pkg-idx="0"] [data-pick-pkg]');
      await click("[data-act=print]");
      assert.ok(await page.evaluate(() => window.printed));
      await click("[data-act=share]");
      assert.match(await page.evaluate(() => window.copied), /#\/planner\?.*pkg=saver/);
      const bookingLinks = () => page.locator(".booking-hub .booking-links a.btn:not(.ghost)").evaluateAll(links =>
        [...new Set(links.map(link => link.href))]);
      const urls = await bookingLinks();
      assert.ok(urls.length > 3);
      if (!mobile) assert.ok(urls.length > 11);
      assert.ok((await el("[data-book-all]").textContent()).includes("(" + urls.length + ")"));
      // Simulate a fully blocked first click. Retrying must still start at the first link.
      await page.evaluate(() => { window.originalOpen = window.open; window.open = () => null; });
      await click("[data-book-all]");
      assert.match(await el("#book-all-status").textContent(), /\b0\b/);
      assert.equal(ctx.pages().length, 1);
      await page.evaluate(() => { window.open = window.originalOpen; });
      await click("[data-book-all]");
      console.log({ mobile, requests: catalog.length, links: urls.length, status: await el("#book-all-status").textContent() });
      if (mobile) {
        assert.equal(ctx.pages().length, 2);
        for (let i = 1; i < urls.length; i++) {
          assert.ok((await el("[data-book-all]").textContent()).includes("(" + (urls.length - i) + ")"));
          await click("[data-book-all]");
        }
      }
      assert.equal(await el("#book-all-status").textContent(), mobile
        ? `تم فتح جميع الصفحات (${urls.length}).` : `Opened all ${urls.length} booking pages.`);
      for (let i = 0; i < 50 && destinations.length < urls.length; i++) await delay(100);
      assert.deepEqual(destinations.map(d => d.url).sort(), urls.sort());
      assert.ok(destinations.every(d => !d.referrer));
      await Promise.all(ctx.pages().slice(1).map(async tab => {
        await tab.waitForURL(/^https?:/);
        assert.ok(await tab.evaluate(() => !window.opener && !document.referrer));
        await tab.close();
      }));
      await click("[data-act=save-trip]");
      await el("#save-trip-title").fill("Local test");
      await click("#save-trip-form button");
      await click("#save-trip-msg a");
      await click("[data-open-trip]");
      await el("#saved-trip-preview [data-book-all]").waitFor();
      assert.deepEqual((await bookingLinks()).sort(), urls);
      const popup = ctx.waitForEvent("page");
      await click("[data-booking-link]");
      const single = await popup;
      await single.waitForURL(/^https?:/);
      assert.ok(urls.includes(single.url()));
      await single.close();
      await click("[data-del-trip]");
      await el("[data-trip-row]").waitFor({ state: "detached" });
      assert.equal(await el("#saved-trip-preview").isVisible(), false);
      if (mobile) await click(".menu-btn");
      await click('[data-nav="museums"]');
      await click('.chip[data-city]:not([data-city=""])');
      assert.ok(await el('.chip.on[data-city]:not([data-city=""])').isVisible());
      await click('.chip[data-city=""]');
      if (!mobile) {
        await click('#list a[href^="#/museum/"]');
        for (const action of ["like", "wishlist", "visit"]) {
          await click(`[data-sig="${action}"]`);
          await el(`.on[data-sig="${action}"]`).waitFor();
        }
        await click('[data-nav="artifacts"]');
        await el("#dyn").selectOption({ index: 1 });
        assert.equal(await page.locator("#list .cat-group").count(), 1);
        await click('#list a[href^="#/artifact/"]');
        await el(".artifact-info").waitFor();
        await click('[data-nav="people"]');
        await click("#talk");
        await click('#list a[href^="#/person/"]');
        await el(".person-info").waitFor();
      }
      if (mobile) await click(".menu-btn");
      await click('[data-nav="hotels"]');
      await el("#sort").selectOption("rating");
      assert.equal(await el("#sort").inputValue(), "rating");
      if (mobile) await click(".menu-btn");
      await click(mobile ? "#nav-auth-link" : "#top-auth-btn");
      await click("#logout-btn");
      await page.waitForFunction(() => !localStorage.getItem("udjat-auth-v1"));
      assert.deepEqual(errors, []);
      console.log(mobile ? "Arabic mobile passed" : "English desktop passed");
    } catch (e) {
      console.error(errors, (await el("#app").innerText()).slice(0, 450));
      throw e;
    }
  } finally { await browser.close(); }
}

try {
  const origin = await start();
  await run(origin, false);
  await run(origin, true);
} finally {
  if (server && server.exitCode === null) {
    const stopped = once(server, "exit");
    server.kill();
    await stopped;
  }
  rmSync(dir, { recursive: true, force: true });
}
