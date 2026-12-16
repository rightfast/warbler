import { createServer } from "vite";
import { chromium } from "playwright";
import { exercise } from "./browser.mjs";
import { mkdirSync } from "node:fs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, watch: null },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  for (const width of [1200, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 940 },
      permissions: ["clipboard-read", "clipboard-write"],
      reducedMotion: width === 390 ? "reduce" : "no-preference",
    });
    page.setDefaultTimeout(6000);
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator(".wb-panel").waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (process.argv.includes("--film") && width === 1200) {
      await page.addStyleTag({
        content:
          ".rf-warbler aside{display:none}.rf-warbler{align-items:flex-start;padding-top:24px}",
      });
      mkdirSync(".local/frames", { recursive: true });
      const start = Date.now();
      for (let i = 0; i < 45; i++) {
        await page.waitForTimeout(Math.max(0, start + 100 * i - Date.now()));
        if (i === 7) await page.keyboard.press("5");
        await page.screenshot({
          path: ".local/frames/" + String(i).padStart(2, "0") + ".png",
          clip: { x: 360, y: 0, width: 480, height: 840 },
        });
      }
      await page.reload();
    }
    await exercise({
      page,
      click: (name) => page.getByRole("button", { name, exact: true }).click(),
    });
    console.log("Sample passed at", width);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
