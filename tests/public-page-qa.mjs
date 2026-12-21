import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const site = new URL("https://kosuke-tsukamoto-website.pages.dev");
const preview = process.env.QA_BASE_URL || "http://127.0.0.1:8765";
const sitemap = await readFile("sitemap.xml", "utf8");
const urls = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => new URL(match[1]));
assert.ok(urls.length, "Sitemap must contain public pages");
assert.equal(new Set(urls.map(url => url.href)).size, urls.length, "Duplicate sitemap URLs");

const failures = [];
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const width of [390, 1440]) {
      const folder = `test-results/first-single/public-pages/${engine.name()}-${width}`;
      await mkdir(folder, { recursive: true });
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === new URL(preview).origin && route.request().method() === "GET"
          ? route.continue() : route.abort();
      });
      for (const [index, url] of urls.entries()) {
        try {
          assert.equal(url.origin, site.origin);
          const response = await page.goto(new URL(url.pathname, preview).href);
          assert.equal(response?.status(), 200);
          const info = await page.evaluate(() => ({
            title: document.title,
            description: document.querySelector('meta[name="description"]')?.content,
            canonical: document.querySelector('link[rel="canonical"]')?.href,
            robots: document.querySelector('meta[name="robots"]')?.content,
            overflow: document.documentElement.scrollWidth - innerWidth,
            jsonld: Array.from(document.querySelectorAll('script[type="application/ld+json"]'), node => node.textContent)
          }));
          await page.screenshot({ path: `${folder}/${String(index + 1).padStart(2, "0")}-${url.pathname.split("/").filter(Boolean).join("-") || "home"}.png`, fullPage: true, animations: "disabled" });
          assert.ok(info.title && info.description, "Missing title or description");
          assert.equal(info.canonical, url.href);
          assert.doesNotMatch(info.robots || "", /\bnoindex\b/i);
          assert.ok(info.overflow <= 1, `Horizontal overflow: ${info.overflow}px`);
          for (const value of info.jsonld) JSON.parse(value);
        } catch (error) {
          failures.push(`${engine.name()} ${width} ${url.pathname}: ${error.message}`);
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
assert.deepEqual(failures, []);
console.log(`Inspected ${urls.length} public pages in two engines at two viewport widths`);
