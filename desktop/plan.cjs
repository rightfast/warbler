const { randomBytes, createHash, randomUUID } = require("node:crypto");
const { createServer } = require("node:http");
const { once } = require("node:events");
const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const permission = "chatgpt.tokens.use.direct";
const random = () => randomBytes(32).toString("base64url");
async function request(url, opts = {}) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    ...opts,
  });
  if (!response.ok) throw Error("Check your ChatGPT connection.");
  return response;
}
async function grant(fields, old, nonce) {
  const received = await (
    await request(issuer + "/api/accounts/oauth/token", {
      method: "POST",
      body: new URLSearchParams({ ...fields, resource }),
    })
  ).json();
  const { client_id } = fields;
  let sub = old?.sub;
  if (nonce || received.id_token) {
    const { jwtVerify, createRemoteJWKSet } = await import("jose");
    const { payload } = await jwtVerify(
      received.id_token,
      createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json")),
      {
        issuer,
        audience: client_id,
        requiredClaims: ["sub", "exp"],
        algorithms: ["RS256"],
      },
    );
    if ((nonce && payload.nonce !== nonce) || (sub && sub !== payload.sub))
      throw Error("Unexpected identity");
    sub = payload.sub;
  }
  const scope = received.scope ?? (!nonce ? old?.scope : "");
  if (
    !sub ||
    !scope?.split(" ").includes(permission) ||
    !received.access_token ||
    !(received.expires_in > 0)
  )
    throw Error("No plan permission");
  return {
    client_id,
    sub,
    scope,
    access: received.access_token,
    refresh: received.refresh_token ?? (!nonce ? old?.refresh : undefined),
    expires: Date.now() + received.expires_in * 1000,
  };
}
async function connect(vault, open) {
  const previous = vault.get("plan");
  const host = vault.get("host") || "urn:uuid:" + randomUUID();
  vault.set("host", host);
  const state = random(),
    nonce = random(),
    verifier = random();
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const redirect_uri = origin + "/auth/callback";
  const params = new URLSearchParams({
    client_id: previous?.client_id || "dynamic_agent_client",
    ...(!previous?.client_id && { agent_name_hint: "Warbler" }),
    ext_agent_host_id: host,
    response_type: "code",
    redirect_uri,
    scope: "openid profile email offline_access resource.invoke " + permission,
    resource,
    state,
    nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  let timer;
  try {
    const fields = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error("Sign-in timed out")), 180000);
      let used = false;
      server.on("request", (req, res) => {
        if (!req.url?.startsWith("/auth/callback?"))
          return res.writeHead(400).end();
        const u = new URL(origin + req.url);
        if (
          used ||
          req.method !== "GET" ||
          req.headers.host !== origin.slice(7) ||
          u.pathname !== "/auth/callback" ||
          u.searchParams.get("state") !== state
        ) {
          res.writeHead(400).end();
          return;
        }
        used = true;
        res
          .writeHead(200, {
            "Content-Type": "text/plain",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          })
          .end("Return to Warbler to check your connection.");
        const code = u.searchParams.get("code"),
          client_id = u.searchParams.get("client_id") || previous?.client_id;
        if (
          u.searchParams.has("error") ||
          !code ||
          !client_id ||
          client_id === "dynamic_agent_client" ||
          (previous?.client_id && client_id !== previous.client_id)
        )
          return reject(Error("Authorization incomplete"));
        resolve({
          code,
          client_id,
          redirect_uri,
          code_verifier: verifier,
          grant_type: "authorization_code",
        });
      });
      open(issuer + "/api/accounts/authorize?" + params).catch(reject);
    });
    vault.set("plan", await grant(fields, previous, nonce));
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}
async function disconnect(vault) {
  const p = vault.get("plan");
  vault.set("plan", null);
  if (p?.refresh)
    await request(issuer + "/api/accounts/oauth/revoke", {
      method: "POST",
      body: new URLSearchParams({
        token: p.refresh,
        token_type_hint: "refresh_token",
        client_id: p.client_id,
      }),
    });
}
async function headers(vault) {
  let p = vault.get("plan");
  if (!p) throw Error("Sign in first");
  if (p.expires < Date.now() + 60000) {
    if (!p.refresh) throw Error("Reconnect");
    const next = await grant(
      {
        client_id: p.client_id,
        grant_type: "refresh_token",
        refresh_token: p.refresh,
      },
      p,
    );
    if (vault.get("plan") !== p) throw Error("Disconnected");
    vault.set("plan", next);
    p = next;
  }
  return {
    Authorization: "Bearer " + p.access,
    "Content-Type": "application/json",
  };
}
async function models(vault) {
  const res = await request(resource + "/models", {
    headers: await headers(vault),
  });
  return (await res.json()).models
    .filter((m) => m.visibility === "list")
    .map((m) => ({ name: m.display_name, id: m.slug }));
}
async function completed(body) {
  let data = "";
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    data += chunk;
    if (data.length > 2000000) throw Error("Oversize event");
    let end;
    while ((end = data.indexOf("\n")) >= 0) {
      const line = data.slice(0, end).trim();
      data = data.slice(end + 1);
      if (!line.startsWith("data:")) continue;
      const event = JSON.parse(line.slice(5));
      if (event.type === "response.completed") return event.response;
      if (
        ["response.failed", "response.incomplete", "error"].includes(event.type)
      )
        throw Error("Incomplete response");
    }
  }
  throw Error("Interrupted response");
}
async function answer(vault, model, input, signal) {
  const res = await request(resource + "/responses", {
    headers: await headers(vault),
    method: "POST",
    signal,
    body: JSON.stringify({
      model,
      store: false,
      stream: true,
      input: [{ role: "user", content: input }],
    }),
  });
  return completed(res.body);
}
module.exports = { connect, disconnect, models, answer, completed };
