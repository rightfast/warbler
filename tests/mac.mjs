import { listener } from "../desktop/listener.cjs";
import { _electron as electron } from "playwright";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import engine from "../desktop/engine.cjs";
assert.equal(process.platform, "darwin");
const local = resolve(".local/warbler");
const root = join(
  local,
  "releases/Warbler-darwin-" + process.arch + "/Warbler.app/Contents",
);
const wav = readFileSync(join(local, "whisper.cpp-1.8.3/samples/jfk.wav"));
const result = await engine.transcribe(
  join(root, "Resources/whisper-cli"),
  join(root, "Resources/ggml-base.en-q5_1.bin"),
  wav.subarray(wav.indexOf("data") + 8),
);
assert.match(result, /Americans/i);
for (const model of ["ggml-base.en-q5_1.bin", "ggml-small.en-q5_1.bin"]) {
  let fallback = false;
  const worker = listener(
    join(root, "Resources/warbler-listener"),
    join(root, "Resources/whisper-cli"),
    join(root, "Resources", model),
    () => (fallback = true),
  );
  try {
    const start = wav.indexOf("data") + 8;
    for (let i = 0; i < 2; i++)
      assert.match(
        await worker.read(wav.subarray(start, start + 160000)),
        /Americans/i,
      );
    assert.equal(fallback, false);
  } finally {
    worker.close();
  }
}
const temp = mkdtempSync(join(tmpdir(), "warbler-preview-"));
const app = await electron.launch({
  executablePath: join(root, "MacOS/Warbler"),
  args: ["--user-data-dir=" + temp],
  env: { ...process.env, OPENAI_API_KEY: "" },
});
try {
  const page = await app.firstWindow();
  await page.getByText("Before you listen").waitFor();
  assert.ok(
    await page.getByRole("button", { name: "Start listening" }).isDisabled(),
  );
  assert.ok(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isAlwaysOnTop(),
    ),
  );
  for (const label of ["Settings", "Meetings"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.getByRole("button", { name: "← Back to setup" }).click();
  }
  const bounds = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].getBounds(),
    );
  const start = await bounds();
  for (let cycle = 0; cycle < 10; cycle++)
    for (const name of ["Collapse panel", "Expand panel"]) {
      await page.getByRole("button", { name }).click();
      await page.waitForFunction(
        (h) => window.innerHeight === h,
        name === "Collapse panel" ? 76 : start.height,
      );
      const { x, y } = await bounds();
      assert.deepEqual([x, y], [start.x, start.y]);
    }
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(340, 420),
  );
  await page.waitForFunction(() => innerWidth === 340 && innerHeight === 420);
  assert.ok(
    await page
      .getByRole("button", { name: "Start listening" })
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Replace both device methods before setup. Never touch a real input.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        enumerateDevices: async () => [
          { deviceId: "fixture", kind: "audioinput", label: "Mock input" },
        ],
        getUserMedia: async (options) => {
          if (options.audio.deviceId?.exact !== "fixture")
            throw new DOMException("Unavailable", "NotFoundError");
          throw new DOMException("Denied", "NotAllowedError");
        },
      },
    });
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Try a sample call");
  const grabSample = page.getByRole("button", {
    name: "Grab the last minute",
    exact: true,
  });
  await grabSample.waitFor();
  assert.ok(
    await grabSample.evaluate(
      (el) => el.getBoundingClientRect().bottom <= innerHeight,
    ),
  );
  await grabSample.click();
  await page.getByText("Who did we count each time?").waitFor();
  await click("Back to setup");
  assert(
    await page.getByRole("button", { name: "Start listening" }).isDisabled(),
  );
  await click("Settings");
  await page.getByLabel("Listen to").selectOption("mic");
  await page
    .getByRole("combobox", { name: "Microphone", exact: true })
    .selectOption("fixture");
  await click("Done");
  await page.locator("input[type=checkbox]").last().check();
  await click("Start listening");
  await page.getByText(/Allow Warbler in System Settings/).waitFor();
  assert(
    await page.getByRole("button", { name: "Start listening" }).isEnabled(),
  );
  console.log("Mac panel, consent gate and offline speech fixture passed");
} finally {
  await app.close();
  rmSync(temp, { recursive: true, force: true });
}
