import { execFileSync } from "node:child_process";
import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
const local = resolve(".local/warbler");
const temp = mkdtempSync(join(tmpdir(), "warbler-rehearsal-"));
const audio = readFileSync(join(local, "whisper.cpp-1.8.3/samples/jfk.wav"));
writeFileSync(
  join(temp, "sample.raw"),
  audio.subarray(audio.indexOf("data") + 8),
);
writeFileSync(
  join(temp, "pactl"),
  `#!/bin/sh
echo '[{"name":"fixture.monitor","description":"Output"},{"name":"fixture-mic","description":"Test microphone"},{"name":"missing","description":"Disconnected"}]'
`,
  { mode: 0o755 },
);
writeFileSync(
  join(temp, "parec"),
  `#!/bin/sh
case "$*" in
 *--device=missing*) exit 1 ;;
 *--device=fixture-mic*) tail -c 160000 "$REHEARSAL/sample.raw" ;;
 *MONITOR*) head -c 206000 "$REHEARSAL/sample.raw" ;;
 *) exit 1 ;;
esac
exec sleep 60
`,
  { mode: 0o755 },
);
// Only an isolated CLI fixture may receive the edited test excerpt.
writeFileSync(
  join(temp, "t3"),
  `#!/usr/bin/env node
const fs=require("node:fs");
const args=process.argv.slice(2);
if(args[1]==="list"){console.log(JSON.stringify([{threadId:"fixture-id",title:"Practice",status:"idle",model:"fixture",runtimeMode:"approval-required"},{threadId:"busy",title:"Busy",status:"running"}]));process.exit(0)}
const text=fs.readFileSync(0,"utf8");
if(args.slice(0,7).join(" ")!=="thread send fixture-id - --wait --json --output-schema"||!fs.existsSync(args[7])||!text.includes("Only these words")||text.includes("Americans"))process.exit(2);
setTimeout(()=>console.log(JSON.stringify({output:{requestId:text.match(/requestId ([a-f0-9-]+)/)[1],answer:"Fixture response",questions:["When?","Who?"]}})),450)
`,
  { mode: 0o755 },
);
const plugin = process.argv.includes("--omarchy");
const app = await electron.launch({
  executablePath: join(local, "releases/Warbler-linux-x64/Warbler"),
  args: [
    "--user-data-dir=" + temp,
    "--class=Warbler",
    plugin ? "--ozone-platform=wayland" : "--ozone-platform=x11",
  ],
  env: {
    ...process.env,
    WARBLER_OMARCHY: plugin ? "1" : "0",
    REHEARSAL: temp,
    PATH: temp + ":" + process.env.PATH,
    OPENAI_API_KEY: "",
  },
});
let diagnostics = "";
app.process().stderr.on("data", (data) => (diagnostics += data));
let anchor;
async function verifySurface(height) {
  if (!plugin) return;
  for (let i = 0; i < 30; i++) {
    const client = JSON.parse(execFileSync("hyprctl", ["clients", "-j"])).find(
      (c) => c.pid === app.process().pid,
    );
    if (
      client?.size[1] === height &&
      client.floating &&
      client.pinned &&
      !client.xwayland
    ) {
      anchor ??= client.at;
      if (client.at.every((v, i) => v === anchor[i])) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(
    "Expected a pinned Wayland surface at the same corner with height " +
      height,
  );
}
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  page.on("pageerror", console.error);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Before you listen").waitFor();
  const height = await page.evaluate(() => innerHeight);
  await verifySurface(height);
  for (let i = 0; i < (plugin ? 10 : 1); i++) {
    await click("Collapse panel");
    await verifySurface(76);
    await click("Expand panel");
    await verifySurface(height);
  }
  assert.equal(await page.getByText("Research with OpenAI").count(), 0);
  await click("Settings");
  await click("Assistants");
  await page.getByText("API keys", { exact: true }).click();
  await page.getByLabel("API key", { exact: true }).fill("fixture-only");
  await click("Save key");
  await page.getByRole("button", { name: "Remove key" }).waitFor();
  await click("← Back to setup");
  const consent = page.getByLabel("Everyone agreed to this.");
  await consent.check();
  const speech = page.getByRole("combobox", { name: "Transcription" });
  await speech.selectOption("openai");
  assert.equal(await consent.isChecked(), false);
  await page.getByText(/OpenAI receives audio/).waitFor();
  await speech.selectOption("");
  await click("Settings");
  await click("Assistants");
  await page.getByText("API keys", { exact: true }).click();
  await click("Remove key");
  await page
    .getByRole("button", { name: "Remove key" })
    .waitFor({ state: "detached" });
  await click("← Back to setup");
  await click("Try a sample call");
  assert.equal(await page.getByText("Key removed.").count(), 0);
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
  await click("Storage & updates");
  const automatic = page.getByLabel(
    "Check GitHub and download updates automatically",
  );
  await automatic.click();
  await page.waitForFunction(
    () => !document.querySelector(".wb-update input").checked,
  );
  await page.getByText("Check for updates", { exact: true }).waitFor();
  await automatic.click();
  await page.waitForFunction(
    () => document.querySelector(".wb-update input").checked,
  );
  await click("Audio");
  await page.getByLabel("Double-check clips").check();
  const mic = page.getByRole("combobox", { name: "Microphone", exact: true });
  await mic.selectOption("fixture-mic");
  assert.equal(await mic.locator("option").count(), 3);
  await click("Done");
  assert(
    await page.getByRole("button", { name: "Start listening" }).isDisabled(),
  );
  await page.locator("input[type=checkbox]").last().check();
  await click("Start listening");
  await page.locator(".wb-scroll b").nth(1).waitFor();
  assert.match(await page.innerText(".wb-scroll"), /Americans/i);
  if (plugin) {
    const state = join(process.env.HOME, ".local/state/warbler/status");
    assert.equal(readFileSync(state, "utf8"), "local");
    execFileSync(
      join(process.env.HOME, ".local/bin/warbler"),
      ["--user-data-dir=" + temp, "--clip=1"],
      { env: { ...process.env, OPENAI_API_KEY: "" }, timeout: 6000 },
    );
  } else await click("Grab 1 min");
  await page
    .getByText("Clip checked on this device.")
    .waitFor({ timeout: 90000 });
  await page.getByText(/Local clip/).waitFor();
  await page.getByText("Clipped transcript").click();
  assert.ok((await page.locator("article details p").count()) >= 2);

  await click("Ask about this clip");
  await page.getByText("Copy & open ChatGPT web", { exact: true }).waitFor();
  await page.getByLabel("Destination").selectOption("thread");
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: ["/tmp/fixture"],
    });
  });
  await click("Choose a T3 project");
  await page.getByLabel("T3 thread").selectOption("fixture-id");
  assert.equal(await page.getByLabel("T3 thread").locator("option").count(), 2);
  await page.locator(".wb-review summary").click();
  await page.getByLabel("Review the excerpt").fill("Only these words");
  await click("Send excerpt to T3");
  await click("Back to call");
  await page.getByRole("button", { name: "View reply" }).waitFor();
  assert.equal(await page.locator("article").count(), 0);
  await click("View reply");
  await page.getByText("Fixture response", { exact: false }).waitFor();
  assert.ok(
    await page
      .getByRole("button", { name: "Ask again" })
      .evaluate((n) => n.getBoundingClientRect().bottom <= innerHeight),
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Pin question 1", exact: true })
      .count(),
    0,
  );
  await click("Pin question 3");
  await page.keyboard.press("Escape");
  await page.locator(".wb-scroll").waitFor();
  const inject = async (start, count) =>
    page.evaluate(
      ([start, count]) => {
        for (let i = start; i < start + count; i++)
          window.dispatchEvent(
            new CustomEvent("warbler", {
              detail: {
                line: {
                  t: 1,
                  id: "sim" + i,
                  who: "Call",
                  text: "Test line " + i,
                },
              },
            }),
          );
      },
      [start, count],
    );
  await inject(0, 18);
  const live = page.locator(".wb-scroll");
  await page.getByText("Test line 17", { exact: false }).first().waitFor();
  await live.evaluate((n) => {
    n.focus();
    n.scrollTop = 48;
  });
  await page.getByText("Back to live", { exact: true }).waitFor();
  await inject(18, 6);
  await page.getByText("Back to live · 6").waitFor();
  assert.equal(await live.evaluate((n) => n.scrollTop), 48);
  await click("Back to live · 6");
  assert.ok(
    await live.evaluate(
      (n) => n.scrollHeight - n.scrollTop - n.clientHeight < 2,
    ),
  );
  await click("Grab 1 min");
  await click("Use live text now");
  await page.getByText("Used the live transcript.").waitFor();
  const folder = join(temp, "Meetings");
  assert.match(
    readFileSync(join(folder, readdirSync(folder)[0]), "utf8"),
    /Interrupted call/,
  );
  await click("End call");
  await page.getByText("Saved in Meetings.").waitFor();
  if (plugin) {
    assert.equal(
      readFileSync(
        join(process.env.HOME, ".local/state/warbler/status"),
        "utf8",
      ),
      "idle",
    );
    assert.doesNotMatch(diagnostics, /not compatible with Vulkan/);
  }
  const dir = join(temp, "Meetings");
  const text = readFileSync(join(dir, readdirSync(dir)[0]), "utf8");
  assert.match(text, /T3 Code — Fixture response/);
  assert.match(text, /★ When/);
  assert.match(text, /Mic —/);
  assert.match(text, /Call —/);
  assert.match(text, /Can you give me an example/);
  await click("New call");
  await click("Meetings");
  await page.getByLabel("Search meetings").fill("Fixture response");
  await page.locator(".wb-file").first().click();
  assert.match(await page.innerText(".wb-files pre"), /Fixture response/);
  await click("Delete meeting");
  await click("Delete permanently");
  await page.getByText("No matching meetings.").waitFor();
  await click("← Back to setup");
  await click("Settings");
  assert.equal(await mic.inputValue(), "fixture-mic");
  await page.getByLabel("Listen to").selectOption("call");
  await page.getByLabel("Speech recognition").selectOption("precise");
  assert.equal(await mic.count(), 0);
  await click("Storage & updates");
  await page.getByLabel("Save text during and after calls").uncheck();
  await click("Done");
  await page.locator("input[type=checkbox]").last().check();
  await click("Start listening");
  await page.locator(".wb-scroll b").first().waitFor();
  await click("End call");
  await page.getByText("Ended", { exact: true }).waitFor();
  assert.deepEqual(readdirSync(folder), []);
  await click("New call");
  await click("Settings");
  await page.getByLabel("Listen to").selectOption("mic");
  await mic.selectOption("missing");
  await click("Done");
  await page.locator("input[type=checkbox]").last().check();
  await click("Start listening");
  await page.getByText(/Mic audio unavailable/).waitFor();
  await click("New call");
  await page.getByText("Before you listen").waitFor();
  assert.deepEqual(readdirSync(folder), []);
  console.log(
    "Linux panel passed · two fixture channels, local transcription, clip, saved record",
  );
} finally {
  await app
    .evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
    )
    .catch(() => {});
  await app.close();
  rmSync(temp, { recursive: true, force: true });
}
