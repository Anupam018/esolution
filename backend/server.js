/**
 * E-Solution Point Tools - backend
 *
 * Small Express API in front of Supabase. The browser signs in with Supabase
 * Auth, then sends its access token here as "Authorization: Bearer <token>".
 * Every database call is made WITH THAT TOKEN, so the Row Level Security
 * rules in supabase/schema.sql decide what each user can see. The server
 * never needs the service-role key.
 *
 *   GET    /api/health
 *   GET    /api/documents                      all saved documents of the user
 *   GET    /api/documents/:key                 one document
 *   PUT    /api/documents/:key   { data }      create / update
 *   DELETE /api/documents/:key
 *   GET    /api/documents/:key/history         last 30 older versions
 *   POST   /api/documents/:key/restore/:id     bring an older version back
 *
 * If ../frontend/dist exists it is also served at "/", so one command
 * (npm start) runs the whole app.
 */
import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
const PORT = Number(process.env.PORT) || 3001;
const CORS_ORIGINS = (process.env.CORS_ORIGINS || "*").split(",").map((s) => s.trim()).filter(Boolean);

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_ANON_KEY. Copy .env.example to .env and fill them in.");
  process.exit(1);
}

// The only documents the two tools use (same names as in schema.sql)
const DOC_KEYS = new Set(["aop-agreement-generator-v1", "aop_poa_v1", "rpset"]);

/* A Supabase client that acts as the signed-in user (so RLS applies). */
const clientFor = (token) =>
  createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

/* ---------- auth middleware ---------- */
async function requireUser(req, res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return res.status(401).json({ error: "Please sign in." });

  const db = clientFor(token);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return res.status(401).json({ error: "Session expired. Please sign in again." });

  req.user = data.user;
  req.db = db;
  next();
}

const checkKey = (req, res, next) => {
  if (!DOC_KEYS.has(req.params.key)) return res.status(400).json({ error: "Unknown document key." });
  next();
};

const fail = (res, error, code = 500) => {
  console.error(error?.message || error);
  res.status(code).json({ error: error?.message || "Server error" });
};

/* ---------- app ---------- */
const app = express();
app.disable("x-powered-by");
app.use(
  cors({
    origin: CORS_ORIGINS.includes("*") ? true : CORS_ORIGINS,
    methods: ["GET", "PUT", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

const api = express.Router();
api.use(requireUser);

// all documents of this user
api.get("/documents", async (req, res) => {
  const { data, error } = await req.db
    .from("app_documents")
    .select("doc_key, data, version, updated_at")
    .order("doc_key");
  if (error) return fail(res, error);
  res.json({ documents: data });
});

// one document
api.get("/documents/:key", checkKey, async (req, res) => {
  const { data, error } = await req.db
    .from("app_documents")
    .select("doc_key, data, version, updated_at")
    .eq("doc_key", req.params.key)
    .maybeSingle();
  if (error) return fail(res, error);
  if (!data) return res.status(404).json({ error: "Not saved yet." });
  res.json(data);
});

// create or update
api.put("/documents/:key", checkKey, async (req, res) => {
  const body = req.body?.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "Body must be { \"data\": { ... } }" });
  }
  const { data, error } = await req.db
    .from("app_documents")
    .upsert(
      { user_id: req.user.id, doc_key: req.params.key, data: body },
      { onConflict: "user_id,doc_key" }
    )
    .select("doc_key, version, updated_at")
    .single();
  if (error) return fail(res, error);
  res.json(data);
});

// delete (the tools' "clear saved details" buttons)
api.delete("/documents/:key", checkKey, async (req, res) => {
  const { error } = await req.db.from("app_documents").delete().eq("doc_key", req.params.key);
  if (error) return fail(res, error);
  res.json({ deleted: true });
});

// older versions
api.get("/documents/:key/history", checkKey, async (req, res) => {
  const { data, error } = await req.db
    .from("app_documents_history")
    .select("id, version, saved_at, data")
    .eq("doc_key", req.params.key)
    .order("saved_at", { ascending: false })
    .limit(30);
  if (error) return fail(res, error);
  res.json({ history: data });
});

// bring an older version back (it becomes the newest version)
api.post("/documents/:key/restore/:id", checkKey, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad history id." });

  const { data: old, error: e1 } = await req.db
    .from("app_documents_history")
    .select("data")
    .eq("id", id)
    .eq("doc_key", req.params.key)
    .maybeSingle();
  if (e1) return fail(res, e1);
  if (!old) return res.status(404).json({ error: "Version not found." });

  const { data, error } = await req.db
    .from("app_documents")
    .upsert(
      { user_id: req.user.id, doc_key: req.params.key, data: old.data },
      { onConflict: "user_id,doc_key" }
    )
    .select("doc_key, data, version, updated_at")
    .single();
  if (error) return fail(res, error);
  res.json(data);
});

app.use("/api", api);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

/* ---------- serve the built React app, if present ---------- */
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "../frontend/dist");
if (fs.existsSync(path.join(dist, "index.html"))) {
  app.use(express.static(dist));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err, _req, res, _next) => fail(res, err, err.status || 500));

app.listen(PORT, () => console.log(`E-Solution backend running on http://localhost:${PORT}`));
