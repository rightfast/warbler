import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { archive } from "../desktop/records.cjs";
import { chunkBytes } from "../desktop/engine.cjs";
import { grab, cues, notes, prompt, attachReply } from "../src/model.ts";
// Generate local speech only. No microphone or network. Keep WAVs out of Git.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { listener } from "../desktop/listener.cjs";
const dir = resolve(".local/warbler");
const dest = join(dir, "samples");
mkdirSync(dest, { recursive: true });
const fixtures = [
  [
    "numbers",
    "Eight percent of sixteen hundred people finished setup.",
    /(eight|8).*?(sixteen hundred|1,?600)/i,
  ],
  [
    "names",
    "Maya and Ben are meeting in Birmingham on Friday.",
    /maya.*ben.*friday/i,
  ],
  [
    "technical",
    "The database migration needs a rollback plan.",
    /database.*rollback/i,
  ],
  ["pause", "Wait. Who is taking notes today?", /notes/i],
  [
    "budget",
    "The budget is five hundred dollars. What does that include?",
    /budget.*(five hundred|500)/i,
  ],
];
const results = [];
const temp = mkdtempSync(join(tmpdir(), "warbler-"));
const files = archive(temp);
try {
  for (const precise of [false, true]) {
    const worker = listener(
      join(dir, "build/bin/warbler-listener"),
      join(dir, "build/bin/whisper-cli"),
      join(dir, `ggml-${precise ? "small" : "base"}.en-q5_1.bin`),
      () => {
        throw Error("Listener failed");
      },
      false,
    );
    try {
      for (const [id, text, match] of fixtures) {
        const file = join(dest, id + ".wav");
        if (process.platform === "darwin")
          execFileSync("say", [
            "--file-format=WAVE",
            "--data-format=LEI16@16000",
            "-o",
            file,
            text,
          ]);
        else {
          const local = resolve(".local/voice/usr");
          const synth = join(local, "bin/espeak-ng");
          const bundled = existsSync(synth);
          execFileSync(
            bundled ? synth : "espeak-ng",
            ["-w", file + ".raw.wav", text],
            bundled
              ? {
                  env: {
                    ...process.env,
                    ESPEAK_DATA_PATH: join(local, "share"),
                    LD_LIBRARY_PATH: join(local, "lib"),
                  },
                }
              : {},
          );
          execFileSync("ffmpeg", [
            "-loglevel",
            "error",
            "-y",
            "-i",
            file + ".raw.wav",
            "-ar",
            "16000",
            "-ac",
            "1",
            file,
          ]);
        }
        const wav = readFileSync(file),
          i = wav.indexOf("data");
        if (i < 0) throw Error("Invalid WAV");
        const pcm = wav.subarray(i + 8, i + 8 + wav.readUInt32LE(i + 4));

        const start = performance.now();
        const lines = [
          { t: 0, who: "You", text: "Earlier topic." },
          { t: 220, who: "You", text: "One more thing." },
        ];
        for (let j = 0; j < pcm.length;) {
          const frame = pcm.subarray(j);
          const size = chunkBytes(frame) || frame.length;
          const heard = await worker.read(frame.subarray(0, size));
          if (heard)
            lines.push({ t: 310 + j / 32000, who: "Call", text: heard });
          j += size;
        }
        const clip = grab(lines, 260, 320);
        const result = clip.lines.map((l) => l.text).join(" ");
        const finding = cues(clip);
        const ms = Math.round(performance.now() - start);
        assert(result.trim());
        assert.equal(finding.questions.length, 2);
        assert(!prompt(clip).includes("One more thing"));
        assert.equal(grab(lines, 200, 320).lines.length, clip.lines.length + 1);
        assert.equal(grab(lines, 20, 320).lines.length, clip.lines.length + 1);
        const pending = {
          ...clip,
          finding,
          threadRequest: id,
          asked: [0],
          pinned: [1],
        };
        assert.equal(attachReply(pending, "stale", finding), pending);
        const done = attachReply(pending, id, {
          answer: "Fixture reply",
          questions: ["Why?", "When?"],
        });
        const recordName =
          new Date(results.length).toISOString().replaceAll(":", "-") + ".md";
        files.write(recordName, notes(lines, [done]));
        const saved = files.read(recordName);
        for (const word of [
          "Fixture reply",
          "[x]",
          "★",
          clip.lines.at(-1).text,
        ])
          assert(saved.includes(word));
        const row = {
          id,
          precise,
          ms,
          target: match.test(result),
          result,
          cue: finding.answer,
        };
        results.push(row);
        console.log(row);
        if (ms > 2000)
          console.warn(
            `Over 2s goal: ${id} (${precise ? "precise" : "fast"}) took ${ms}ms`,
          );
      }
    } finally {
      worker.close();
    }
  }
  writeFileSync(join(dir, "rehearsal.json"), JSON.stringify(results, null, 2));
  for (const precise of [false, true]) {
    const times = results
      .filter((row) => row.precise === precise)
      .map((row) => row.ms)
      .sort((a, b) => a - b);
    assert.equal(times.length, fixtures.length);
    const hits = results.filter(
      (row) => row.precise === precise && row.target,
    ).length;
    assert.ok(hits >= 3, `Only ${hits} speech targets recognized`);
    const median = times[Math.floor(times.length / 2)];
    const budget =
      process.env.GITHUB_ACTIONS === "true" && process.platform === "linux"
        ? precise
          ? 12000
          : 3000
        : precise
          ? 5000
          : 2000;
    const mode = precise ? "Precise" : "Fast";
    console.log(`${mode} median: ${median}ms (budget ${budget}ms)`);
    assert.ok(median <= budget, `${mode} median exceeded ${budget}ms`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
