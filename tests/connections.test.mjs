import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  existsSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { vault } from "../desktop/vault.cjs";
import plan from "../desktop/plan.cjs";
import agents from "../desktop/connections.cjs";
import { speech } from "../desktop/scribe.cjs";
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "warbler-fixture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const memory = () => vault("unused", { isEncryptionAvailable: () => false });
const answer = "Check the sample.\nQ: How many?\nQ: When?";
test("secure storage unavailable or locked never writes plaintext", (t) => {
  const file = join(temp(t), "secrets");
  const unavailable = vault(file, { isEncryptionAvailable: () => false });
  unavailable.set("plan", "session");
  assert.equal(existsSync(file), false);
  const fake = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString: (x) => Buffer.from(x).reverse(),
    decryptString: (b) => b.reverse().toString(),
  };
  vault(file, fake).set("plan", "saved");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(vault(file, fake).get("plan"), "saved");
  const locked = vault(file, {
    ...fake,
    decryptString() {
      throw Error();
    },
  });
  locked.set("plan", "temporary");
  assert.equal(vault(file, fake).get("plan"), "saved");
});
test("ChatGPT registration checks state, PKCE, signed identity, grant, model list, refresh and revocation", async (t) => {
  const store = memory(),
    localFetch = global.fetch;
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  let params,
    revoked = false,
    refreshes = 0;
  t.mock.method(global, "fetch", async (url, opts) => {
    const path = new URL(url).pathname;
    if (path.endsWith("/jwks.json"))
      return Response.json({ keys: [{ ...jwk, kid: "demo", alg: "RS256" }] });
    if (path.endsWith("/token")) {
      const form = opts.body;
      assert.equal(form.get("client_id"), "fixture-client");
      if (form.get("grant_type") === "refresh_token") {
        refreshes++;
        return Response.json({
          access_token: "new",
          refresh_token: "rotated",
          expires_in: 3600,
        });
      }
      assert.equal(
        createHash("sha256")
          .update(form.get("code_verifier"))
          .digest("base64url"),
        params.get("code_challenge"),
      );
      const id_token = await new SignJWT({ nonce: params.get("nonce") })
        .setProtectedHeader({ alg: "RS256", kid: "demo" })
        .setIssuer("https://auth.openai.com")
        .setAudience("fixture-client")
        .setSubject("test")
        .setExpirationTime("5m")
        .sign(privateKey);
      return Response.json({
        access_token: "old",
        refresh_token: "first",
        id_token,
        scope: params.get("scope"),
        expires_in: 5,
      });
    }
    if (path.endsWith("/models")) {
      assert.equal(opts.headers.Authorization, "Bearer new");
      return Response.json({
        models: [
          { visibility: "list", slug: "demo", display_name: "Demo" },
          { visibility: "hidden" },
        ],
      });
    }
    if (path.endsWith("/revoke")) {
      revoked = opts.body.get("token") === "rotated";
      return new Response("");
    }
    throw Error("Unexpected network");
  });
  await plan.connect(store, async (url) => {
    params = new URL(url).searchParams;
    const callback = params.get("redirect_uri");
    assert.equal((await localFetch(callback + "?state=wrong")).status, 400);
    await localFetch(
      callback +
        "?code=test&client_id=fixture-client&state=" +
        params.get("state"),
    );
  });
  assert.deepEqual(await plan.models(store), [{ id: "demo", name: "Demo" }]);
  assert.equal(refreshes, 1);
  await plan.disconnect(store);
  assert.ok(revoked);
  assert.equal(store.get("plan"), null);
});
test("ChatGPT never treats partial or failed output as a reply", async () => {
  const body = (type) =>
    new Response(
      "data: " + JSON.stringify({ type, response: { output: [] } }) + "\n\n",
    ).body;
  for (const type of [
    "response.failed",
    "response.incomplete",
    "response.output_text.delta",
  ])
    await assert.rejects(plan.completed(body(type)));
  assert.deepEqual(await plan.completed(body("response.completed")), {
    output: [],
  });
});
test("draft encoding and destination limits", () => {
  const text = "Málaga & \nwhy? #3";
  assert.equal(new URL(agents.draft(text)).searchParams.get("q"), text);
  assert.throws(() => agents.draft(text.repeat(200)));
  assert.throws(() => agents.prompt("", "Why?"));
});
test("provider requests send only selected text and never retry with another key", async (t) => {
  const store = memory();
  store.set("claude", "fake");
  store.set("openai", "fake");
  const urls = [];
  t.mock.method(global, "fetch", async (url, options) => {
    urls.push(url);
    assert.match(options.body, /selected text/);
    if (url.includes("anthropic"))
      return Response.json({ content: [{ text: answer }] });
    return new Response("", { status: 429 });
  });
  const ask = (target) =>
    agents.answer(
      store,
      { text: "selected text", question: "What now?", target },
      new AbortController().signal,
      [],
      [],
    );
  assert.equal((await ask("claude")).questions.length, 2);
  await assert.rejects(ask("openai"));
  await assert.rejects(ask("plan"));
  assert.equal(urls.length, 2);
});
test("agent CLIs receive stdin in a temporary directory and parse structured replies", async (t) => {
  const dir = temp(t),
    before = process.env.PATH;
  process.env.PATH = dir + ":" + before;
  t.after(() => {
    process.env.PATH = before;
  });
  for (const name of ["codex", "opencode"]) {
    const output =
      name === "codex"
        ? answer
        : JSON.stringify({ type: "text", part: { text: answer } });
    writeFileSync(
      join(dir, name),
      '#!/usr/bin/env node\nconst data=require("node:fs").readFileSync(0,"utf8");if(!data.includes("selected words")||process.argv.join().includes("selected words"))process.exit(1);console.log(' +
        JSON.stringify(output) +
        ")",
      { mode: 0o700 },
    );
    const reply = await agents.answer(
      memory(),
      { target: name, question: "Why?", text: "selected words" },
      new AbortController().signal,
      [],
      [],
    );
    assert.equal(reply.questions.length, 2);
  }
});
test("ElevenLabs sockets separate channels, skip silence and close on stop", async () => {
  const sockets = [];
  class Socket extends EventEmitter {
    constructor() {
      super();
      sockets.push(this);
      queueMicrotask(() =>
        this.emit("message", '{"message_type":"session_started"}'),
      );
    }
    send(raw) {
      const data = JSON.parse(raw);
      assert.ok(data.commit);
      assert.equal(data.sample_rate, 16000);
      this.emit(
        "message",
        '{"message_type":"committed_transcript","text":"Fixture"}',
      );
    }
    terminate() {
      this.closed = true;
      this.emit("close");
    }
  }
  const worker = speech("eleven", "fixture", Socket);
  assert.equal(await worker.read(Buffer.alloc(32000), "Mic"), "");
  assert.equal(sockets.length, 0);
  for (const who of ["Mic", "Call", "Mic"])
    assert.equal(await worker.read(Buffer.alloc(32000, 22), who), "Fixture");
  assert.equal(sockets.length, 2);
  worker.close();
  assert.ok(sockets.every((s) => s.closed));
  await assert.rejects(worker.read(Buffer.alloc(3200, 20), "Mic"));
});
test("OpenAI and Deepgram use separate audio requests", async (t) => {
  t.mock.method(global, "fetch", async (url, opts) => {
    if (url.includes("deepgram")) {
      assert.equal(opts.body.subarray(0, 4).toString(), "RIFF");
      return Response.json({
        results: { channels: [{ alternatives: [{ transcript: "Deepgram" }] }] },
      });
    }
    assert.equal(opts.body.get("file").type, "audio/wav");
    return Response.json({ text: "OpenAI" });
  });
  for (const name of ["Deepgram", "OpenAI"]) {
    const worker = speech(name.toLowerCase(), "fake");
    assert.equal(await worker.read(Buffer.alloc(32000, 44), "Mic"), name);
    worker.close();
  }
});
