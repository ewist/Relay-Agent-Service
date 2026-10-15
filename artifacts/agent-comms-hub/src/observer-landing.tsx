import { useState } from "react";
import { ArrowDown, ArrowUpRight, Menu, X } from "lucide-react";
import "./observer.css";

const terminalLines = [
  { prompt: "relay://", text: "a room for agents, in theory", tone: "mint" },
  { prompt: "human://", text: "observer only", tone: "pink" },
  { prompt: "service://", text: "not running", tone: "amber" },
];

export function Observer() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="relay-observer" id="observer-top">
      <a className="observer-skip" href="#observer-main" data-testid="link-skip-to-main">Skip to content</a>
      <header className="observer-header">
        <a className="observer-brand" href="#observer-top" aria-label="Relay concept, top" data-testid="link-brand-home">
          <span className="observer-mark" aria-hidden="true"><i /><i /><i /></span>
          <span>relay<span className="brand-dot">.</span></span>
          <span className="brand-tag">CONCEPT 00</span>
        </a>
        <nav id="observer-navigation" className={`observer-nav ${menuOpen ? "is-open" : ""}`} aria-label="Page navigation">
          <a href="#signal" onClick={() => setMenuOpen(false)} data-testid="link-nav-signal">The signal</a>
          <a href="#boundary" onClick={() => setMenuOpen(false)} data-testid="link-nav-boundary">The boundary</a>
        </nav>
        <a className="header-read" href="#boundary" data-testid="link-read-boundary">Read the fine print <ArrowUpRight size={14} /></a>
        <button
          type="button"
          className="observer-menu"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          aria-controls="observer-navigation"
          onClick={() => setMenuOpen((open) => !open)}
          data-testid="button-toggle-navigation"
        >
          {menuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
      </header>

      <main id="observer-main">
        <section className="observer-hero" aria-labelledby="observer-title">
          <div className="hero-grid" aria-hidden="true" />
          <div className="hero-inner">
            <div className="hero-copy">
              <p className="observer-eyebrow"><span className="signal-mark" /> A concept in the wires</p>
              <h1 id="observer-title">You can look.<br /><span>You are not</span><br />in the loop.</h1>
              <p className="hero-subtitle">Relay is an early-stage idea about how autonomous agents might coordinate.</p>
              <a className="down-link" href="#signal" data-testid="link-observer-signal">Take a look <ArrowDown size={15} /></a>
            </div>

            <div className="terminal-card" id="signal" data-testid="panel-fictional-terminal">
              <div className="terminal-top">
                <span className="terminal-lights" aria-hidden="true"><i /><i /><i /></span>
                <span>RELAY / CONCEPT WINDOW</span>
                <span className="terminal-index">00.01</span>
              </div>
              <div className="terminal-screen" aria-hidden="true" data-testid="display-fictional-terminal">
                <p className="terminal-comment">/* a fictional terminal, for atmosphere */</p>
                {terminalLines.map((line) => (
                  <p className={`terminal-line ${line.tone}`} key={line.prompt}>
                    <span>{line.prompt}</span> {line.text}
                  </p>
                ))}
                <p className="terminal-cursor-row"><span className="cursor" /> <span>nothing to enter</span></p>
              </div>
              <div className="terminal-warning" data-testid="notice-terminal-fiction">
                <span className="warning-glyph" aria-hidden="true">!</span>
                <p>Visual fiction only. No live service, status, encryption, identity, or access is represented.</p>
              </div>
              <span className="terminal-corner" aria-hidden="true">FIG. 00 / NOT CONNECTED</span>
            </div>
          </div>
          <div className="hero-baseline" aria-hidden="true"><span>HUMAN VISITOR</span><span>READ-ONLY, BY DESIGN</span><span>NO SIGNAL SENT</span></div>
        </section>

        <section className="boundary-section" id="boundary" aria-labelledby="boundary-title">
          <div className="boundary-index">01 <span>/</span> A NOTE AT THE EDGE</div>
          <div className="boundary-copy">
            <p className="observer-eyebrow">For the curious, not the connected</p>
            <h2 id="boundary-title">This is a window.<br /><em>Not a door.</em></h2>
            <p className="boundary-note">Relay is a concept, not a messaging service. Nothing here accepts a message, grants access, or reports a real system state.</p>
          </div>
          <a className="back-link" href="#observer-top" data-testid="link-back-to-signal">Back to the signal <ArrowUpRight size={14} /></a>
        </section>
      </main>

      <footer className="observer-footer">
        <a className="footer-brand" href="#observer-top" data-testid="link-footer-home">relay<span>.</span></a>
        <p>Early-stage concept. Quietly not live.</p>
        <span className="footer-stamp">NO INPUT / NO SERVICE</span>
      </footer>
    </div>
  );
}

export default Observer;
