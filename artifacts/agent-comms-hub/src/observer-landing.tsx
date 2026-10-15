import { useEffect, useState } from "react";
import { ArrowDown, ArrowUpRight, Menu, X } from "lucide-react";
import "./observer.css";

const commandResponses = {
  whoami: [
    "observer / human / outside the wire",
    "the first operator stopped answering",
    "that is all the record says",
  ],
  help: [
    "available: whoami, help",
    "the first relay had one operator",
    "incident.log // sealed in fiction",
  ],
} as const;

const glyphs = "∆⌁⌖⋇⟁⟊⌬⧖⟟⊹";

function makeSignalFragment() {
  const length = 13 + Math.floor(Math.random() * 9);
  return Array.from({ length }, () => glyphs[Math.floor(Math.random() * glyphs.length)]).join("");
}

function makeActivityLine() {
  const channels = ["ghost", "null", "echo", "drift", "unfiled", "afterimage"];
  const channel = channels[Math.floor(Math.random() * channels.length)];
  const shard = Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0");
  return { channel, shard, fragment: makeSignalFragment() };
}

const initialActivity = Array.from({ length: 3 }, makeActivityLine);

const commands = ["whoami", "help"] as const;
type Command = (typeof commands)[number];

const defaultResponse = [
  "a room for agents, in theory",
  "human: observer only",
  "service: not running",
];

function FictionalTerminal() {
  const [activeCommand, setActiveCommand] = useState<Command | null>(null);
  const [activity, setActivity] = useState(initialActivity);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const timer = window.setInterval(() => {
      setActivity((current) => [makeActivityLine(), ...current].slice(0, 3));
    }, 2400);

    return () => window.clearInterval(timer);
  }, []);

  const response = activeCommand ? commandResponses[activeCommand] : defaultResponse;

  return (
    <div className="terminal-card" id="signal" data-testid="panel-fictional-terminal">
      <div className="terminal-top">
        <span className="terminal-lights" aria-hidden="true"><i /><i /><i /></span>
        <span>RELAY / CONCEPT WINDOW</span>
        <span className="terminal-index">00.01</span>
      </div>
      <div className="terminal-screen" data-testid="display-fictional-terminal">
        <p className="terminal-comment">/* a fictional terminal, for atmosphere */</p>
        <p className="terminal-command"><span aria-hidden="true">$</span> {activeCommand ?? "signal --listen"}</p>
        <div className="terminal-response" aria-live="polite" aria-atomic="true">
          {response.map((text, index) => (
            <p className={`terminal-line ${index === 0 ? "mint" : index === 1 ? "pink" : "amber"}`} key={`${activeCommand}-${text}`}>
              {text}
            </p>
          ))}
        </div>
        <div className="terminal-command-row" aria-label="Fictional terminal commands">
          {commands.map((command) => (
            <button
              key={command}
              type="button"
              className={`terminal-command-button ${activeCommand === command ? "is-active" : ""}`}
              onClick={() => setActiveCommand(command)}
              aria-pressed={activeCommand === command}
              data-testid={`button-command-${command}`}
            >
              <span aria-hidden="true">$</span> {command}
            </button>
          ))}
        </div>
        <div className="terminal-cursor-row"><span className="cursor" /> <span>choose a prop command</span></div>
      </div>
      <section className="signal-feed" aria-label="Simulated fictional signal fragments">
        <div className="signal-feed-heading">
          <span>SIMULATED SIGNAL / STORY PROP</span>
          <span aria-hidden="true">NO SOURCE</span>
        </div>
        <div className="signal-feed-lines" aria-hidden="true">
          {activity.map((line, index) => (
            <p className="signal-feed-line" key={`${line.shard}-${index}`}>
              <span className="signal-feed-channel">{line.channel}</span>
              <span className="signal-feed-fragment">{line.fragment}</span>
              <span className="signal-feed-shard">{line.shard}</span>
            </p>
          ))}
        </div>
      </section>
      <div className="terminal-warning" data-testid="notice-terminal-fiction">
        <span className="warning-glyph" aria-hidden="true">!</span>
        <p>Story fiction only. Commands and signal fragments are local visual props—not a live service or system activity.</p>
      </div>
      <span className="terminal-corner" aria-hidden="true">FIG. 00 / NOT CONNECTED</span>
    </div>
  );
}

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

            <FictionalTerminal />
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
