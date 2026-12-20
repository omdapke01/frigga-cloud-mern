import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { startLocalMongo } from "../localMongo.js";
import { createApp } from "../app.js";
import { astWorkerPool } from "../intelligence/astWorkerPool.js";
import { extractDiffHunks, applyDiffHunks } from "../intelligence/diffEngine.js";
import { createAnalyzer } from "../intelligence/analyze.js";
import { updateEntries } from "../projects.js";

let mongo, client, server, url, token, prompt;
const account = { email: "demo@example.org", password: randomUUID() };

async function request(method, route, body, status = 200, auth = token) {
  const response = await fetch(url + route, { method,
    headers: { "content-type": "application/json", authorization: "Bearer " + auth },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  assert.equal(response.status, status, route + " " + (data.message || ""));
  return data;
}

before(async () => {
  mongo = await startLocalMongo();
  client = await MongoClient.connect(mongo.getUri());
  const app = await createApp(client.db("integration"), randomUUID(), async value => {
    prompt = value;
    return "test reply";
  });
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/api";
  token = (await request("POST", "/auth/register", account, 201)).token;
});

after(async () => {
  server?.close();
  await client?.close();
  await mongo?.stop();
  await astWorkerPool.terminate();
});

test("health checks MongoDB, signup validates, login issues a working JWT", async () => {
  assert.equal((await request("GET", "/health")).database, "connected");
  await request("POST", "/auth/register", account, 409);
  await request("POST", "/auth/register", { ...account, password: "short" }, 400);
  await request("POST", "/auth/login", { ...account, password: randomUUID() }, 401);
  const login = await request("POST", "/auth/login", account);
  await request("GET", "/projects", undefined, 200, login.token);
  await request("GET", "/projects", undefined, 401, "invalid");
});

test("project ownership protects both edits and dependency metadata", async () => {
  const { id } = await request("POST", "/projects", { name: "Private" }, 201);
  const other = await request("POST", "/auth/register", { ...account, email: "other@example.org" }, 201);
  assert.deepEqual(await request("GET", "/projects", undefined, 200, other.token), []);
  await request("POST", "/projects/" + id + "/context", { revision: 0, path: "index.js" }, 404, other.token);
  await request("PATCH", "/projects/" + id, { revision: 0, action: "delete", path: "index.js" }, 404, other.token);
});

test("folders, save, reload, stale edits, rename collisions, recursive deletion", async () => {
  const { id } = await request("POST", "/projects", { name: "Edits" }, 201);
  const route = "/projects/" + id;
  const edit = (revision, action, path, fields, status) => request("PATCH", route, { revision, action, path, ...fields }, status);
  await edit(0, "create", "../bad.js", { type: "file" }, 400);
  await edit(0, "create", "src/file.js", { type: "file" });
  await edit(1, "save", "src/file.js", { content: "saved" });
  await edit(1, "save", "src/file.js", { content: "stale" }, 409);
  await edit(2, "rename", "src", { newPath: "index.js" }, 409);
  await edit(2, "rename", "src", { newPath: "lib" });
  const project = (await request("GET", "/projects")).find(p => p.id === id);
  assert.equal(project.entries.find(e => e.path === "lib/file.js").content, "saved");
  assert.equal((await edit(3, "delete", "lib")).entries.length, 1);
  await request("DELETE", route, { revision: 4 });
  assert.ok(!(await request("GET", "/projects")).some(p => p.id === id));
});

test("preview matches the actual prompt, ignores unrelated code and invalidates on save", async () => {
  const { id } = await request("POST", "/projects", { name: "Shop", sample: true }, 201);
  const route = "/projects/" + id;
  const body = { revision: 0, path: "checkout.js" };
  const preview = await request("POST", route + "/context", body);
  assert.deepEqual(preview.dependencies.map(d => [d.filePath, d.hop, d.via]),
    [["cart.js", 1, "checkout.js"], ["tax.js", 2, "cart.js"]]);
  assert.equal(preview.conventions.oopAndPatterns.primaryParadigm, "functional_modular");
  await request("POST", route + "/chat", { ...body, message: "Explain the total" });
  for (const d of preview.dependencies) assert.ok(prompt.includes(d.signaturesSummary));
  assert.doesNotMatch(prompt, /unused.js|0\.18/);
  await request("PATCH", route, { revision: 0, action: "save", path: "cart.js", content: "export function total(p) { return p; }" });
  const next = await request("POST", route + "/context", { ...body, revision: 1 });
  assert.deepEqual(next.dependencies.map(d => d.filePath), ["cart.js"]);
});

for (const [label, source, expected] of [
  ["standard declaration", "export function tax(price) { return price * 0.18; }", "function tax(price)"],
  ["expression arrow", "export const tax = (price) => price * 0.18;", "tax(price)"],
  ["block arrow", "export const tax = price => { return price * 0.18; };", "tax(price)"],
  ["nested callback", "export const total = (items) => items.map(x => x.price);", "total(items)"],
  ["typed arrow", "export const cost = (qty: number, rate: number): number => qty * rate;", "cost(qty: number, rate: number): number"]
]) {
  test("dependency summary for " + label, async () => {
    const path = label === "typed arrow" ? "cost.ts" : "cost.js";
    const entries = [
      { type: "file", path: "index.js", content: "import './" + path + "';" },
      { type: "file", path, content: source }
    ];
    const { dependencies } = await createAnalyzer()({ entries }, "index.js");
    assert.equal(dependencies[0].signaturesSummary, expected);
  });
}

test("the saved arrow signature reaches both preview and chat without its body", async () => {
  const { id } = await request("POST", "/projects", { name: "Arrow example", sample: true }, 201);
  const route = "/projects/" + id;
  await request("PATCH", route, { revision: 0, action: "save", path: "tax.js",
    content: "export const tax = (price) => price * 0.18;" });
  const body = { path: "checkout.js", revision: 1 };
  const preview = await request("POST", route + "/context", body);
  const tax = preview.dependencies.find(item => item.filePath === "tax.js");
  assert.equal(tax.signaturesSummary, "tax(price)");
  await request("POST", route + "/chat", { ...body, message: "Explain the price" });
  // The instructions mention this tag inline. Only the data block has standalone delimiters.
  const section = prompt.match(/^<dependency_signatures>\n([\s\S]*?)^<\/dependency_signatures>$/m)?.[1];
  assert.ok(section?.includes(tax.signaturesSummary));
  assert.doesNotMatch(section, /0\.18|=>/);
});

test("Style DNA keeps the bound arrow source while the graph uses its signature", async () => {
  const arrow = "({ price }: Cart) => price * 0.18";
  const parsed = await astWorkerPool.parseFile("tax.ts", "export const tax = " + arrow + ";");
  const tax = parsed.nodes.find(node => node.symbolPath === "tax");
  assert.equal(tax.code, arrow);
  assert.equal(tax.arrowSignature, "tax({ price }: Cart)");
});

test("cycles stop at the active file, sensitive files are blocked", async () => {
  const project = { entries: [
    { path: "a.js", content: "import './b.js';", type: "file" },
    { path: "b.js", content: "import './a.js';", type: "file" },
    { path: ".env", content: "private", type: "file" }
  ] };
  const analyze = createAnalyzer();
  assert.deepEqual((await analyze(project, "a.js")).dependencies.map(d => d.filePath), ["b.js"]);
  await assert.rejects(analyze(project, ".env"), { status: 403 });
  assert.throws(() => updateEntries([], { action: "create", path: "", type: "file" }));
});

test("diffs preserve CRLF, reject partial or ambiguous patches", () => {
  const patch = "<<<<<<< SEARCH\nbefore\n=======\nafter\n>>>>>>> REPLACE";
  const { hunks } = extractDiffHunks(patch);
  assert.equal(applyDiffHunks("before\r\n", hunks).patchedContent, "after\r\n");
  assert.equal(applyDiffHunks("before\nbefore", hunks).ok, false);
  assert.equal(extractDiffHunks(patch + "\n<<<<<<< SEARCH\n").hasDiff, false);
});

test("only the two nearest import levels contribute, even after a rename", async () => {
  const entries = ["a", "b", "c", "d"].map((name, i, list) => ({
    type: "file", path: name + ".ts", content: (i < 3 ? "import './" + list[i+1] + "';\n" : "") +
      "export function " + name + "(n: number) { return n; }"
  }));
  const project = { id: "chain", ownerId: "demo", revision: 1, entries };
  const analyze = createAnalyzer();
  const paths = async () => (await analyze(project, "a.ts")).dependencies.map(item => item.filePath);
  assert.deepEqual(await paths(), ["b.ts", "c.ts"]);
  project.entries = updateEntries(entries, { action: "rename", path: "c.ts", newPath: "other.ts" });
  project.revision++;
  assert.deepEqual(await paths(), ["b.ts"]);
});

test("the database retains saved data across a MongoDB restart", async () => {
  const instance = await startLocalMongo();
  let connection, restartApi;
  try {
    connection = await MongoClient.connect(instance.getUri());
    const app = await createApp(connection.db("restart"), randomUUID());
    restartApi = app.listen(0, "127.0.0.1");
    await once(restartApi, "listening");
    const base = "http://127.0.0.1:" + restartApi.address().port + "/api";
    const post = async (path, body, jwt) => {
      const response = await fetch(base + path, { method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + jwt },
        body: JSON.stringify(body) });
      assert.equal(response.status, 201);
      return response.json();
    };
    const user = await post("/auth/register", account);
    await post("/projects", { name: "checkout", sample: true }, user.token);
    await connection.close();
    await instance.stop({ doCleanup: false });
    await instance.start();
    connection = await MongoClient.connect(instance.getUri());
    const found = await connection.db("restart").collection("projects").findOne({});
    assert.equal(found?.name, "checkout");
    assert.equal(found.entries[0].path, "checkout.js");
  } finally {
    restartApi?.close();
    await connection?.close();
    await instance.stop();
  }
});
