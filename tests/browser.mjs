import assert from "node:assert/strict";
export async function exercise({ page, click }) {
  await page.locator(".wb-bird:visible").last().click();
  await page.locator(".rf-warbler.landing").waitFor();
  await page.getByRole("checkbox").first().check();
  assert.match(
    await page.locator(".wb-scroll [data-in-clip]").first().innerText(),
    /04:31/,
  );
  await click("Pin question 1");
  await page.getByText("Clipped transcript", { exact: true }).click();
  await click("Copy excerpt");
  const excerpt = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(excerpt, /04:31/);
  assert.doesNotMatch(excerpt, /Research the claims|04:09/);
  await click("Copy prompt");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(text, /04:31/);
  assert.doesNotMatch(text, /04:09/);
  await page.locator(".wb-controls button").first().focus();
  await page.keyboard.press("2");
  await page.locator(".rf-warbler.launch").waitFor();
  await page.locator(".rf-warbler.landing").waitFor();
  assert.match(
    await page.locator(".wb-history select option").first().innerText(),
    /03:20/,
  );
  await click("Pick a span");
  await page.locator(".wb-scroll button").last().click();
  await click("Grab selection");
  await page.locator(".rf-warbler.landing").waitFor();
  await click("End call");
  await click("Copy record");
  const record = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(record, /05:12 – 05:12/);
  assert.match(record, /\[x\] ★/);
  const download = page.waitForEvent("download");
  await click("Save .md");
  assert.equal((await download).suggestedFilename(), "warbler.md");
}
