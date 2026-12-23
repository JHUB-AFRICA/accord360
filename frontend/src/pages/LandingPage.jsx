import { ArrowRight, Building2, CheckCircle2, FileCheck2, FileSignature, Gavel, Handshake, LineChart, ShieldCheck, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";

import useSignupEnabled from "../lib/useSignupEnabled";

import heroGate from "../assets/jkuat-gate.jpg";
import heroMonument from "../assets/mmt.png";
import heroMonumentYard from "../assets/mmy.png";
import heroImage1 from "../assets/image1.jpeg";
import heroImage2 from "../assets/image2.jpeg";
import heroImage3 from "../assets/image3.jpeg";
import heroImage4 from "../assets/image4.jpeg";

const heroSlides = [heroGate, heroMonument, heroMonumentYard, heroImage1, heroImage2, heroImage3, heroImage4];
const HERO_SLIDE_INTERVAL = 6000;

const agreementTypes = [
  { code: "MoU", title: "Memorandum of Understanding", text: "A broad framework for academic, research or institutional cooperation." },
  { code: "CRA", title: "Collaborative Research Agreement", text: "A research framework covering protocols, intellectual property, data and project milestones." },
  { code: "CA", title: "Collaboration Agreement", text: "An operational agreement with defined obligations, resources and measurable commitments." }
];

const directorateSupport = [
  { icon: Handshake, title: "Partnership coordination", text: "Strengthening local and international partnerships that support teaching, research, innovation and community engagement." },
  { icon: Gavel, title: "Agreement governance and legal review", text: "Ensuring agreements are reviewed by Linkages and Legal before they are signed." },
  { icon: Building2, title: "Collaboration tracking and institutional records", text: "Keeping one traceable record of each collaboration, its documents and its decisions." },
  { icon: LineChart, title: "Monitoring, renewal and reporting", text: "Following progress and expiry dates of executed agreements, and supporting renewal or archiving." }
];

const process = [
  "Researcher creates an agreement",
  "Researcher submits it to Linkages",
  "Linkages reviews the draft",
  "Legal reviews and approves it",
  "Linkages coordinates signing",
  "The signed agreement is recorded",
  "M&E monitors progress and expiry"
];

export default function LandingPage() {
  const signupEnabled = useSignupEnabled();
  const [slide, setSlide] = useState({ current: 0, previous: null });

  // Warm only the next slide so the first paint is not competing with the
  // whole gallery (the monument PNGs are around 1 MB each).
  useEffect(() => {
    const next = new Image();
    next.src = heroSlides[(slide.current + 1) % heroSlides.length];
  }, [slide.current]);

  useEffect(() => {
    const timer = setInterval(() => setSlide(({ current }) => ({ current: (current + 1) % heroSlides.length, previous: current })), HERO_SLIDE_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <section className="hero-section">
        <div className="hero-backdrop" aria-hidden="true">
          {heroSlides.map((src, index) => (
            <div
              key={src}
              className={`hero-slide ${index === slide.current ? "is-active" : index === slide.previous ? "is-leaving" : ""}`}
              style={{ backgroundImage: `url(${src})` }}
            />
          ))}
        </div>
        <div className="hero-grid">
          <div className="hero-copy">
            <span className="hero-kicker">Directorate of Linkages · RPE</span>
            <h1>A single workspace for managing JKUAT institutional agreements.</h1>
            <p>Accord360 supports JKUAT staff to prepare, review, approve, sign, monitor and renew partnership agreements through a traceable, role-based workflow.</p>
            <div className="hero-actions"><Link className="primary-button large-button" to="/login">Sign in to workspace <ArrowRight size={18} /></Link>{signupEnabled && <Link className="secondary-button large-button" to="/signup">Create an account</Link>}</div>
            {!signupEnabled && <p className="access-note">Need access? Contact your system administrator.</p>}
            <div className="hero-trust"><span><ShieldCheck size={17} /> Role-based access</span><span><FileCheck2 size={17} /> Traceable approvals</span><span><LineChart size={17} /> Measurable outcomes</span></div>
          </div>
          <div className="hero-visual" aria-label="Accord360 workflow preview">
            <div className="hero-visual-header"><span>JKUAT/ACC/2026/0041</span><b>Legal review</b></div>
            <h2>Digital Agriculture Research Collaboration</h2>
            <p>East Africa Institute of Technology</p>
            <div className="hero-status-row"><span className="visual-pill green"><CheckCircle2 size={15} /> Faculty approved</span><span className="visual-pill blue"><Gavel size={15} /> Legal review</span></div>
            <div className="hero-workflow">
              {["Draft generated", "Linkages review", "Legal review", "Signing", "Fully executed"].map((item, index) => <div className={index < 2 ? "done" : index === 2 ? "active" : ""} key={item}><span>{index < 2 ? "✓" : index + 1}</span><b>{item}</b></div>)}
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="public-section two-column-section">
        <div><span className="section-kicker">About Accord360</span><h2>Clear governance for institutional collaboration.</h2><p>Accord360 is an internal system for the Directorate of Linkages within the RPE Division. It gives authorised JKUAT staff one shared record for agreements, reviews, approvals, signing and performance monitoring.</p></div>
        <div className="feature-stack"><article><Building2 /><div><h3>Partnership coordination</h3><p>Maintain consistent institutional records for partners and collaboration agreements.</p></div></article><article><FileSignature /><div><h3>Agreement governance</h3><p>Keep drafting, Linkages review, Legal review and signing activities accountable.</p></div></article><article><LineChart /><div><h3>Monitoring and renewal</h3><p>Track agreement progress, expiry dates, renewals and archived records.</p></div></article></div>
      </section>

      <section id="support" className="public-section">
        <div className="section-heading-public"><span className="section-kicker">What the Directorate supports</span><h2>Part of the RPE mandate for linkages and collaboration.</h2><p>RPE coordinates research, production, extension, technology transfer and community collaboration services. Accord360 supports the Directorate of Linkages in this work.</p></div>
        <div className="agreement-type-grid">{directorateSupport.map(({ icon: Icon, title, text }) => <article key={title}><Icon /><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>

      <section id="agreement-types" className="public-section soft-section">
        <div className="section-heading-public"><span className="section-kicker">Agreement frameworks</span><h2>Supported collaboration instruments</h2><p>Accord360 currently supports the following agreement types. Anything else is recorded as "Other" and classified by Linkages.</p></div>
        <div className="agreement-type-grid agreement-type-grid-3">{agreementTypes.map((item) => <article key={item.code}><h3>{item.title}</h3><p>{item.text}</p></article>)}</div>
      </section>

      <section id="process" className="public-section">
        <div className="section-heading-public"><span className="section-kicker">Agreement lifecycle</span><h2>One connected process from draft to renewal.</h2><p>Each stage has a clear responsible role, a traceable decision and a visible next step.</p></div>
        <div className="public-process">{process.map((item, index) => <div key={item}><span>{index + 1}</span><b>{item}</b></div>)}</div>
        <p className="process-exception"><b>Exception path:</b> at either review stage, an agreement can be returned for correction. Linkages returns it to the researcher, and Legal returns it to Linkages, with the decision recorded.</p>
      </section>

      <section id="access" className="public-section soft-section">
        <div className="eligibility-grid"><div><span className="section-kicker">Role-based access</span><h2>One record, clear responsibility at every stage.</h2><div className="eligibility-list"><span><Users /> Researchers prepare and submit their agreements</span><span><Building2 /> Linkages coordinates review and signing</span><span><Gavel /> Legal reviews agreement terms and approval readiness</span><span><LineChart /> M&E monitors active agreements, expiry and renewal</span></div></div><div className="document-card-public"><h3>Designed for accountability</h3><ul><li>Role-specific workspaces and task queues</li><li>Visible agreement stage and next action</li><li>Recorded review decisions and corrections</li><li>Progress reporting for fully executed agreements</li><li>Expiry, renewal and archive management</li></ul><Link to="/login">Sign in to your workspace <ArrowRight size={16} /></Link></div></div>
      </section>

      <section id="faq" className="public-section">
        <div className="section-heading-public"><span className="section-kicker">Frequently asked questions</span><h2>Using Accord360</h2></div>
        <div className="faq-grid"><details open><summary>Who can create an agreement?</summary><p>Authorised JKUAT researchers create and submit their own agreement records. Linkages, Legal and M&E then work in their role-specific areas of the workflow.</p></details><details><summary>Can an agreement be returned for correction?</summary><p>Yes. Linkages can return a draft to its researcher, and Legal can return it to Linkages. The agreement record keeps a traceable history of each decision.</p></details><details><summary>When does signing begin?</summary><p>Linkages begins signing after Legal approves the agreement. The final signed document is then recorded to mark the agreement as fully executed.</p></details><details><summary>How are active agreements monitored?</summary><p>Researchers submit progress updates for fully executed agreements. M&E follows progress and expiry dates, then supports renewal or archiving when an agreement expires.</p></details></div>
      </section>

      <section id="help" className="public-section soft-section">
        <div className="section-heading-public"><span className="section-kicker">Help and contact</span><h2>Need access or help?</h2><p>Accounts are intended for authorised JKUAT staff. Contact your system administrator for access. Verified Directorate of Linkages contact details will be published here once confirmed.</p></div>
      </section>

      <section className="public-cta"><div><h2>Access your Accord360 workspace.</h2><p>Sign in to continue with your assigned agreements, reviews and monitoring activities.</p></div><div className="hero-actions public-cta-actions"><Link className="primary-button light-button large-button" to="/login">Sign in <ArrowRight size={18} /></Link>{signupEnabled && <Link className="secondary-button large-button" to="/signup">Create an account</Link>}</div></section>
    </>
  );
}
