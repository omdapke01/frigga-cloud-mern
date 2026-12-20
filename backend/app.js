import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { check, text, createProject, updateEntries } from "./projects.js";
import { createAnalyzer } from "./intelligence/analyze.js";
import { contextOrchestrator } from "./intelligence/contextOrchestrator.js";
import { gemini } from "./ai.js";

export async function createApp(db, secret, generate = gemini) {
  const app = express();
  // An acknowledged save should survive an immediate local mongod restart.
  const journaled = { writeConcern: { w: "majority", j: true } };
  const users = db.collection("users", journaled);
  const projects = db.collection("projects", journaled);
  const analyze = createAnalyzer();
  await users.createIndex({ email: 1 }, { unique: true });
  await projects.createIndex({ ownerId: 1, id: 1 }, { unique: true });
  app.use(helmet({ contentSecurityPolicy: { directives: {
    "worker-src": ["'self'", "blob:"], "font-src": ["'self'", "data:"]
  } } }));
  app.use(express.json({ limit: "700kb" }));
  app.use("/api", rateLimit({ windowMs: 60000, limit: 180 }));
  app.get("/api/health", async (_, res) => {
    await db.command({ ping: 1 });
    res.json({ database: "connected", chat: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post(["/api/auth/register", "/api/auth/login"], rateLimit({ windowMs: 60000, limit: 20 }), async (req, res) => {
    const email = text(req.body?.email, 254, "Email").toLowerCase();
    const password = req.body?.password;
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Enter a valid email.");
    check(typeof password === "string" && password.trim().length >= 8 && Buffer.byteLength(password) <= 72,
      "Use at least 8 characters and at most 72 bytes for your password.");
    const signup = req.path.endsWith("/register");
    let user;
    if (signup) {
      user = { email, id: randomUUID(), hash: await bcrypt.hash(password, 12) };
      await users.insertOne(user);
    } else {
      user = await users.findOne({ email });
      check(user && await bcrypt.compare(password, user.hash), "Incorrect email or password.", 401);
    }
    res.status(signup ? 201 : 200).json({ token: jwt.sign({ sub: user.id }, secret, { expiresIn: "8h" }) });
  });

  app.use("/api", (req, res, next) => {
    try {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      req.ownerId = jwt.verify(token, secret, { algorithms: ["HS256"] }).sub;
    } catch {
      return res.status(401).json({ message: "Please sign in again." });
    }
    next();
  });
  app.get("/api/projects", async (req, res) => {
    res.json(await projects.find({ ownerId: req.ownerId }, { projection: { _id: 0, ownerId: 0 } })
      .sort({ updatedAt: -1 }).toArray());
  });
  app.post("/api/projects", async (req, res) => {
    const project = createProject(req.ownerId, req.body || {});
    await projects.insertOne({ ...project });
    res.status(201).json(project);
  });

  const route = "/api/projects/:id";
  app.use(route, async (req, res, next) => {
    req.project = await projects.findOne({ id: req.params.id, ownerId: req.ownerId });
    check(req.project, "Project not found.", 404);
    check(req.body?.revision === req.project.revision, "Project changed. Copy any drafts and reload.", 409);
    req.selector = { _id: req.project._id, ownerId: req.ownerId, revision: req.project.revision };
    next();
  });
  app.patch(route, async (req, res) => {
    const entries = updateEntries(req.project.entries, req.body);
    const updated = await projects.findOneAndUpdate(req.selector, {
      $set: { entries, updatedAt: new Date() }, $inc: { revision: 1 }
    }, { returnDocument: "after", projection: { _id: 0, ownerId: 0 } });
    check(updated, "Concurrent edit. Copy any drafts and reload.", 409);
    res.json(updated);
  });
  app.delete(route, async (req, res) => {
    const result = await projects.deleteOne(req.selector);
    check(result.deletedCount, "Project changed. Reload before deleting.", 409);
    res.json({ deleted: true });
  });
  app.post(route + "/context", async (req, res) => {
    const { profile, dependencies, language } = await analyze(req.project, req.body.path);
    res.json({ dependencies, language, conventions: profile.conventions,
      examples: profile.exemplars.map(example => example.filePath) });
  });
  app.post(route + "/chat", rateLimit({ windowMs: 60000, limit: 12 }), async (req, res) => {
    const message = text(req.body.message, 3000, "Message");
    const { file, profile, dependencies, language } = await analyze(req.project, req.body.path);
    const { fullPrompt } = contextOrchestrator.buildOrchestratedPrompt({
      message, project: req.project, activeFilePath: file.path, activeFileContent: file.content,
      language, styleProfile: profile, dependencies
    });
    res.json({ reply: await generate(fullPrompt) });
  });
  app.use("/api", (_, res) => res.status(404).json({ message: "Route not found." }));
  app.use(express.static(fileURLToPath(new URL("../frontend/dist", import.meta.url))));
  app.use((error, req, res, next) => {
    if (error.code === 11000) return res.status(409).json({ message: "Email already registered." });
    const status = error.status || 500;
    const fallback = status === 413 ? "Request is too large." : status === 400 ? "Invalid request." : "Request failed. Please retry.";
    res.status(status).json({ message: error.publicMessage || fallback });
  });
  return app;
}
