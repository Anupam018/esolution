// Supabase sign-in + backend API + sync of the tools' saved details.
// The tools themselves are NOT touched: they keep saving to the browser as
// before, and this file copies those saved details to the database and back.
import { createClient } from "@supabase/supabase-js";

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export const cloudEnabled = Boolean(URL && KEY);
export const supabase = cloudEnabled
  ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

// The three things the two tools save in the browser
export const DOC_KEYS = ["aop-agreement-generator-v1", "aop_poa_v1", "rpset"];

/* ---------- helpers ---------- */
// JSON with sorted keys, so database key-order never looks like a change
const canon = (v) =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.keys(x).sort().reduce((o, k) => ((o[k] = x[k]), o), {})
      : x
  );
const readLocal = (key) => {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return null;
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch (e) { return null; }
};

async function token() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

async function call(method, path, body, keepalive = false) {
  const t = await token();
  if (!t) throw new Error("Not signed in");
  const res = await fetch(API + path, {
    method,
    keepalive,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + t },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed (" + res.status + ")");
  return json;
}

/* ---------- sync ---------- */
const synced = {}; // key -> canonical text last known to be in the database

// Call once after sign-in, BEFORE the tools are shown.
// Database copy wins; anything only on this device is uploaded (first-time migration).
export async function pullAll() {
  const { documents } = await call("GET", "/api/documents");
  const remote = Object.fromEntries(documents.map((d) => [d.doc_key, d.data]));
  for (const key of DOC_KEYS) {
    if (remote[key]) {
      try { localStorage.setItem(key, JSON.stringify(remote[key])); } catch (e) {}
      synced[key] = canon(remote[key]);
    } else {
      delete synced[key]; // not in database yet -> pushChanges() will upload local data
    }
  }
  await pushChanges();
}

// Upload whatever changed since last time. Returns number of changes sent.
export async function pushChanges(keepalive = false) {
  let n = 0;
  for (const key of DOC_KEYS) {
    const local = readLocal(key);
    if (local) {
      const c = canon(local);
      if (synced[key] !== c) {
        await call("PUT", "/api/documents/" + key, { data: local }, keepalive);
        synced[key] = c; n++;
      }
    } else if (synced[key] !== undefined && localStorage.getItem(key) == null) {
      await call("DELETE", "/api/documents/" + key, null, keepalive); // tool's "clear" button
      delete synced[key]; n++;
    }
  }
  return n;
}

export function forgetLocal() {
  DOC_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} delete synced[k]; });
}
