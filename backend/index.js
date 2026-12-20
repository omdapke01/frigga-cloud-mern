import "dotenv/config";
import { randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";
import { createApp } from "./app.js";
import { astWorkerPool } from "./intelligence/astWorkerPool.js";

const { MONGODB_URI, MONGODB_DB_NAME = "ninjaclaw_frigga", JWT_SECRET, PORT = 4000 } = process.env;
const production = process.env.NODE_ENV === "production";
let local, client, server;
async function shutdown() {
  server?.close();
  await client?.close();
  await astWorkerPool.terminate();
  await local?.stop({ doCleanup: false });
}

try {
  if (production && (!MONGODB_URI || !JWT_SECRET)) throw new Error("Set MONGODB_URI and JWT_SECRET in production.");
  if (JWT_SECRET && JWT_SECRET.length < 32) throw new Error("Use at least 32 characters for JWT_SECRET.");
  if (!MONGODB_URI) {
    const { startLocalMongo } = await import("./localMongo.js");
    local = await startLocalMongo(true);
  }
  client = new MongoClient(MONGODB_URI || local.getUri(), { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(MONGODB_DB_NAME);
  await db.command({ ping: 1 });
  console.log("MongoDB ping OK", local ? "(local)" : "(configured)");
  const app = await createApp(db, JWT_SECRET || randomBytes(32).toString("hex"));
  server = app.listen(Number(PORT), "127.0.0.1", () => console.log("NinjaClaw API on http://127.0.0.1:" + PORT));
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, shutdown);
} catch (error) {
  console.error("Startup failed.", error.name === "Error" ? error.message : error.name);
  await shutdown();
  process.exitCode = 1;
}
