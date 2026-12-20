import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server-core";

// This launches the real mongod binary, with an isolated disposable DB for tests.
export async function startLocalMongo(persistent = false) {
  const dbPath = fileURLToPath(new URL("../.local/data", import.meta.url));
  if (persistent) await mkdir(dbPath, { recursive: true });
  return MongoMemoryServer.create({
    binary: { downloadDir: fileURLToPath(new URL("../.local/bin", import.meta.url)) },
    instance: { ip: "127.0.0.1", storageEngine: "wiredTiger", ...(persistent && { dbPath }) }
  });
}
