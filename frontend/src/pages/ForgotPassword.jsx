import { ArrowLeft, KeyRound, LockKeyhole, Mail, ShieldCheck, UserCog } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import jkuatLogo from "../assets/jkuat-logo.jpg";

// Accord 360 has no self-service password reset: an administrator resets
// access. This page explains that and sends no request anywhere.
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);

  function handleSubmit(event) {
    event.preventDefault();
    setAcknowledged(true);
  }

  return (
    <div className="auth-page">
      <div className="auth-brand-panel">
        <Link className="public-brand auth-brand" to="/"><span className="brand-mark brand-logo"><img src={jkuatLogo} alt="JKUAT logo" /></span><span><strong>Accord360</strong><small>Directorate of Linkages (RPE)</small></span></Link>
        <div><span className="hero-kicker">JKUAT partnership portal</span><h1>Get back into your workspace.</h1><p>Password resets are handled by the Accord360 system administrator, so your access stays tied to your approved role.</p></div>
        <ul><li><ShieldCheck /> No reset links are sent from this page</li><li><UserCog /> An administrator restores your access</li><li><LockKeyhole /> Your records and role are unchanged</li></ul>
      </div>
      <main className="auth-form-panel">
        <section className="auth-card">
          <div className="auth-card-head"><span className="auth-logo"><KeyRound /></span><h2>Forgot your password?</h2><p>Enter your official email and we&apos;ll tell you who can reset it.</p></div>
          {acknowledged
            ? <div className="inline-alert info"><ShieldCheck size={18} /><div><strong>Contact the system administrator</strong><p>Ask the Accord360 system administrator in the Directorate of Linkages to reset the password for <b>{email || "your official email"}</b>.</p></div></div>
            : <form onSubmit={handleSubmit}>
                <label className="auth-field"><span>Official email address</span><div><Mail size={18} /><input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@institution.ac.ke" /></div></label>
                <button className="primary-button auth-submit" type="submit">Show me who to contact</button>
              </form>}
          <Link className="auth-back-link" to="/login"><ArrowLeft size={16} /> Back to sign in</Link>
        </section>
      </main>
    </div>
  );
}
