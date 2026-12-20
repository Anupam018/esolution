import React, { useState } from "react";
import { supabase } from "./cloud.js";

export default function Login() {
  const [mode, setMode] = useState("in"); // in | up | reset
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ t: "", err: false });

  const say = (t, err = false) => setMsg({ t, err });

  async function submit(e) {
    e.preventDefault();
    setBusy(true); say("");
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "up") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) say("Account created. Check your email to confirm, then sign in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        say("Password reset link sent to your email.");
      }
    } catch (err) {
      say(err.message || "Something went wrong.", true);
    } finally { setBusy(false); }
  }

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <h1>E-Solution Point</h1>
        <p className="sub">{mode === "in" ? "Sign in to open your saved details on any device." : mode === "up" ? "Create your account." : "Reset your password."}</p>

        <label htmlFor="em">Email</label>
        <input id="em" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />

        {mode !== "reset" && (<>
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" required minLength={6}
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </>)}

        <button className="go" disabled={busy}>
          {busy ? "Please wait..." : mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send reset link"}
        </button>

        {msg.t && <p className={"note" + (msg.err ? " err" : "")} role="status">{msg.t}</p>}

        <div className="links">
          {mode !== "in" && <button type="button" onClick={() => { setMode("in"); say(""); }}>Sign in</button>}
          {mode !== "up" && <button type="button" onClick={() => { setMode("up"); say(""); }}>Create account</button>}
          {mode !== "reset" && <button type="button" onClick={() => { setMode("reset"); say(""); }}>Forgot password?</button>}
        </div>
      </form>
    </div>
  );
}
