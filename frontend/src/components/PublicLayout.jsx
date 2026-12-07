import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import useSignupEnabled from "../lib/useSignupEnabled";
import jkuatLogo from "../assets/jkuat-logo.jpg";

export default function PublicLayout() {
  const signupEnabled = useSignupEnabled();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    if (!location.hash) return;
    const id = decodeURIComponent(location.hash.slice(1));
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [location.pathname, location.hash]);

  return (
    <div className="public-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="public-header">
        <Link className="public-brand" to="/">
          <span className="brand-mark brand-logo"><img src={jkuatLogo} alt="JKUAT logo" /></span>
          <span><strong>Accord360</strong><small>Directorate of Linkages (RPE)</small></span>
        </Link>
        <button className="icon-button public-menu-button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label="Open navigation">{open ? <X /> : <Menu />}</button>
        <nav className={`public-nav ${open ? "public-nav-open" : ""}`} onClick={() => setOpen(false)}>
          <NavLink to="/#about">About Linkages</NavLink>
          <NavLink to="/#agreement-types">Agreement Types</NavLink>
          <NavLink to="/#process">Process</NavLink>
          <NavLink to="/#access">Access</NavLink>
          <NavLink to="/#faq">FAQs</NavLink>
          <Link className="secondary-button compact-button" to="/login">Sign in</Link>
          {signupEnabled && <Link className="primary-button compact-button" to="/signup">Create account</Link>}
        </nav>
      </header>
      <main id="main-content"><Outlet /></main>
      <footer className="public-footer">
        <div className="public-footer-grid">
          <div><div className="public-brand footer-brand"><span className="brand-mark brand-logo"><img src={jkuatLogo} alt="JKUAT logo" /></span><span><strong>Accord360</strong><small>Directorate of Linkages (RPE)</small></span></div><p>Supporting transparent, accountable and measurable institutional partnerships at Jomo Kenyatta University of Agriculture and Technology.</p></div>
          <div><h3>Explore</h3><a href="#support">What we support</a><a href="#agreement-types">Agreement types</a><a href="#process">Agreement lifecycle</a><a href="#access">Role-based access</a></div>
          <div><h3>System</h3><Link to="/login">Sign in</Link>{signupEnabled && <Link to="/signup">Create account</Link>}<a href="#faq">Frequently asked questions</a><a href="#help">Help and contact</a></div>
          <div><h3>Accord360</h3><span>Internal agreement-management workspace</span><span>Directorate of Linkages · RPE</span><Link to="/login">System help</Link></div>
        </div>
        <div className="footer-bottom"><span>© 2026 Jomo Kenyatta University of Agriculture and Technology</span><span>Demonstration data for prototype purposes</span></div>
      </footer>
    </div>
  );
}
