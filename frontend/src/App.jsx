import React, { useEffect, useRef, useState } from "react";
import ToolFrame from "./ToolFrame.jsx";
import Login from "./Login.jsx";
import { cloudEnabled, supabase, pullAll, pushChanges, forgetLocal } from "./cloud.js";
import aopB64 from "./tools/AOP_Agreement_Generator_v24.html?b64";
import rpB64 from "./tools/RP_Remuneration_App.html?b64";

const TOOLS = [
  { id: "aop", label: "PG Agreement & POA", short: "Agreement", b64: aopB64 },
  { id: "rp", label: "RP Remuneration", short: "Remuneration", b64: rpB64 },
];

const SYNC_EVERY_MS = 3000;

export default function App() {
  // session: undefined = checking, null = signed out, object = signed in
  const [session, setSession] = useState(cloudEnabled ? undefined : null);
  const [ready, setReady] = useState(!cloudEnabled);   // tools may be shown
  const [status, setStatus] = useState(cloudEnabled ? "" : "local");
  const [active, setActive] = useState(() => {
    try { return localStorage.getItem("shell-active-tool") || "aop"; } catch (e) { return "aop"; }
  });
  const busy = useRef(false);

  /* ---- who is signed in ---- */
  useEffect(() => {
    if (!cloudEnabled) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  /* ---- after sign-in: load saved details from the database, then show tools ---- */
  const uid = session?.user?.id;
  useEffect(() => {
    if (!cloudEnabled) return;
    if (!uid) { setReady(false); return; }
    let dead = false;
    setReady(false); setStatus("Loading your saved details...");
    pullAll()
      .then(() => { if (!dead) { setReady(true); setStatus("saved"); } })
      .catch((e) => { if (!dead) { setReady(true); setStatus("offline"); console.error(e); } });
    return () => { dead = true; };
  }, [uid]);

  /* ---- keep the database up to date while the tools are used ---- */
  useEffect(() => {
    if (!cloudEnabled || !uid || !ready) return;
    const run = async (keepalive = false) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const n = await pushChanges(keepalive);
        if (n) setStatus("saved");
      } catch (e) { setStatus("offline"); }
      finally { busy.current = false; }
    };
    const id = setInterval(() => run(), SYNC_EVERY_MS);
    const onHide = () => { if (document.visibilityState === "hidden") run(true); };
    const onLeave = () => run(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onLeave);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [uid, ready]);

  const pick = (id) => {
    setActive(id);
    try { localStorage.setItem("shell-active-tool", id); } catch (e) {}
    if (cloudEnabled && uid) pushChanges().catch(() => {});
  };

  const signOut = async () => {
    try { await pushChanges(); } catch (e) {}
    forgetLocal();                       // don't leave one user's details on a shared device
    await supabase.auth.signOut();
  };

  /* ---- screens ---- */
  if (cloudEnabled && session === undefined) return <div className="center">Loading...</div>;
  if (cloudEnabled && !session) return <Login />;

  const label = { saved: "Saved to cloud", offline: "Offline - will retry", local: "Saved on this device only" }[status] || status;

  return (
    <div className="shell">
      <nav className="tabs" role="tablist" aria-label="Tools">
        <span className="brand">E-Solution Point</span>
        {TOOLS.map((t) => (
          <button key={t.id} role="tab" aria-selected={active === t.id}
            className={"tab" + (active === t.id ? " on" : "")} onClick={() => pick(t.id)}>
            <span className="lg">{t.label}</span><span className="sm">{t.short}</span>
          </button>
        ))}
        <span className="spacer" />
        <span className={"sync " + (status === "offline" ? "bad" : "")} aria-live="polite">{label}</span>
        {cloudEnabled && (
          <button className="out" onClick={signOut} title={session?.user?.email}>Sign out</button>
        )}
      </nav>
      <main className="stage">
        {!ready ? (
          <div className="center">{status}</div>
        ) : (
          // Both tools stay mounted so nothing typed is lost when switching tabs.
          // They are created only after the saved details are loaded, so they start with them.
          TOOLS.map((t) => (
            <ToolFrame key={t.id} b64={t.b64} title={t.label} active={active === t.id} />
          ))
          
        )}
      </main>
    </div>
  );
}
