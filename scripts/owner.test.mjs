import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ownerGate } from "../apps/web/owner.mjs";

test("owner login, host validation and same-origin writes", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "horolog-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const authorization = "Basic " + Buffer.from("owner:fixture").toString("base64");
  assert.throws(() => ownerGate("http://localhost", folder));
  writeFileSync(join(folder, "auth.sha256"), createHash("sha256").update(authorization).digest("hex"));
  assert.throws(() => ownerGate("http://example.org", folder));
  const origin = "http://localhost:3000";
  const gate = ownerGate(origin, folder);
  const status = (headers, method = "GET") => {
    let result;
    const response = {setHeader(){}, writeHead(code){result = code;return this}, end(){}};
    const allowed = gate({headers: {host: "localhost:3000", ...headers}, method}, response);
    return allowed ? 204 : result;
  };
  assert.equal(status({}), 401);
  assert.equal(status({ authorization: "Basic bad" }), 401);
  assert.equal(status({ authorization }), 204);
  assert.equal(status({ authorization }, "POST"), 403);
  assert.equal(status({ authorization, origin: "https://example.org" }, "PUT"), 403);
  assert.equal(status({ authorization, origin }, "POST"), 204);
  let result;
  const fake = {setHeader(){}, writeHead(code){result = code;return this}, end(){}};
  assert.equal(gate({headers:{authorization, host:"example.org"},method:"GET"},fake), false);
  assert.equal(result,403);
});

test("real HTTP challenge", {skip: process.env.CI !== "true"}, async t => {
  const folder = mkdtempSync(join(tmpdir(), "horolog-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const authorization = "Basic " + Buffer.from("owner:fixture").toString("base64");
  writeFileSync(join(folder, "auth.sha256"), createHash("sha256").update(authorization).digest("hex"));
  const server = createServer((req, res) => { if (gate(req, res)) res.writeHead(204).end(); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const gate = ownerGate(origin, folder);
  const status = async (headers, method = "GET") => (await fetch(origin, {headers, method})).status;
  assert.equal(await status({}), 401);
  assert.equal(await status({ authorization: "Basic bad" }), 401);
  assert.equal(await status({ authorization }), 204);
  assert.equal(await status({ authorization }, "POST"), 403);
  assert.equal(await status({ authorization, origin: "https://example.org" }, "PUT"), 403);
  assert.equal(await status({ authorization, origin }, "POST"), 204);
});
