import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import "dotenv/config";
import { chromium } from "playwright";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const profileDir = path.join(rootDir, "browser-profile");

const url = process.argv[2] || process.env.CHECKIN_URL || "https://www.1point3acres.com/bbs/";
const browserContext = await chromium.launchPersistentContext(profileDir, {
  headless: true,
  channel: process.env.BROWSER_CHANNEL || undefined,
  viewport: { width: 1280, height: 900 }
});

try {
  const page = browserContext.pages()[0] || (await browserContext.newPage());
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);

  const title = await page.title();
  const currentUrl = page.url();
  const bodyText = await page.locator("body").innerText({ timeout: 10000 });
  const interestingElements = await page
    .locator("a, button, input[type=button], input[type=submit]")
    .evaluateAll((elements) =>
      elements
        .map((element) => ({
          tag: element.tagName.toLowerCase(),
          text:
            element.innerText ||
            element.value ||
            element.getAttribute("aria-label") ||
            element.getAttribute("title") ||
            "",
          href: element.href || "",
          id: element.id || "",
          className: element.className || "",
          name: element.getAttribute("name") || ""
        }))
        .filter((item) => /签到|答题|积分|大米|check|sign/i.test(`${item.text} ${item.href} ${item.id} ${item.className} ${item.name}`))
    );

  console.log(JSON.stringify({ title, currentUrl, interestingElements, bodySample: bodyText.slice(0, 1200) }, null, 2));
} finally {
  await browserContext.close();
}
