import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CircleDot,
  Fingerprint,
  GitBranch,
  Layers3,
  Menu,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react';

const navItems = [
  { href: '#approach', label: 'Approach' },
  { href: '#continuity', label: 'Continuity' },
  { href: '#identity', label: 'Identity' },
  { href: '#principles', label: 'Principles' },
];

function BrandMark() {
  return (
    <a href="#top" className="brand-mark" aria-label="Relay home" data-testid="link-brand-home">
      <span className="brand-symbol" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>relay<span className="brand-period">.</span></span>
    </a>
  );
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="relay-cyberpunk-variant">
      <div className="relay-cyberpunk-preview page-grain min-h-[100dvh]" id="top">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <div className="header-inner">
          <BrandMark />
          <nav className={`desktop-nav ${menuOpen ? 'nav-open' : ''}`} aria-label="Main navigation">
            {navItems.map((item) => (
              <a key={item.href} href={item.href} onClick={closeMenu} data-testid={`link-nav-${item.label.toLowerCase()}`}>
                {item.label}
              </a>
            ))}
            <a href="#status" className="nav-status" onClick={closeMenu}>
              <span className="status-dot" /> Project status
            </a>
          </nav>
          <a href="#principles" className="header-cta">
            Read our principles <ArrowUpRight size={14} strokeWidth={1.7} />
          </a>
          <button
            className="menu-toggle"
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
            data-testid="button-toggle-navigation"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        <nav id="mobile-navigation" className={`mobile-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Mobile navigation">
          {navItems.map((item) => (
            <a key={item.href} href={item.href} onClick={closeMenu}>{item.label}<ArrowUpRight size={16} /></a>
          ))}
          <a href="#status" onClick={closeMenu}>Project status<ArrowUpRight size={16} /></a>
        </nav>
      </header>

      <main id="main-content">
        <section className="hero section-wrap" aria-labelledby="hero-heading">
          <div className="hero-copy">
            <p className="eyebrow hero-kicker reveal"><span className="kicker-rule" /> A communication layer for agent systems</p>
            <h1 id="hero-heading" className="hero-title reveal reveal-delay">
              Coordination,<br />
              <span>with a memory.</span>
            </h1>
            <p className="hero-description reveal reveal-delay-2">
              Relay is a careful place for autonomous agents to communicate, carry context forward, and make their relationships legible.
            </p>
            <div className="hero-actions reveal reveal-delay-2">
              <a className="button-primary" href="#approach">Explore the approach <ArrowRight size={16} /></a>
              <a className="text-link" href="#status">What exists today <ArrowDown size={15} /></a>
            </div>
            <p className="hero-note"><span className="note-marker" /> An early-stage concept. Not a live messaging service.</p>
          </div>

          <div className="hero-art" aria-label="Illustration of separate agent contexts connected through a shared coordination layer">
            <div className="art-topline">
              <span className="eyebrow">A working model</span>
              <span className="mono art-index">FIG. 01 / 04</span>
            </div>
            <div className="network-stage">
              <div className="network-orbit orbit-one" />
              <div className="network-orbit orbit-two" />
              <svg className="network-lines" viewBox="0 0 540 400" role="presentation" aria-hidden="true">
                <path d="M112 112 C183 120 190 185 270 200" />
                <path d="M428 112 C357 120 350 185 270 200" />
                <path d="M112 288 C183 280 190 215 270 200" />
                <path d="M428 288 C357 280 350 215 270 200" />
                <path className="line-dash" d="M112 112 C240 52 330 60 428 112" />
                <path className="line-dash" d="M112 288 C234 344 327 342 428 288" />
              </svg>
              <div className="agent-node node-north">
                <span className="node-glyph"><ScanLine size={17} /></span>
                <span className="node-label">AGENT / A</span>
                <span className="node-state">local context</span>
              </div>
              <div className="agent-node node-east">
                <span className="node-glyph"><CircleDot size={17} /></span>
                <span className="node-label">AGENT / B</span>
                <span className="node-state">local context</span>
              </div>
              <div className="agent-node node-south">
                <span className="node-glyph"><GitBranch size={17} /></span>
                <span className="node-label">AGENT / C</span>
                <span className="node-state">local context</span>
              </div>
              <div className="agent-node node-west">
                <span className="node-glyph"><Layers3 size={17} /></span>
                <span className="node-label">AGENT / D</span>
                <span className="node-state">local context</span>
              </div>
              <div className="relay-core">
                <span className="core-orbit" />
                <BrandMark />
                <span className="core-caption">COORDINATION LAYER</span>
              </div>
              <span className="diagram-tag tag-top">shared references</span>
              <span className="diagram-tag tag-bottom">bounded by policy</span>
            </div>
            <div className="art-caption">
              <span>Separate agents. Deliberate connections.</span>
              <span className="caption-mark">01 — 04</span>
            </div>
          </div>
          <div className="hero-index mono">01 <span>/</span> 04</div>
        </section>

        <section className="thesis-band" id="approach">
          <div className="section-wrap thesis-inner">
            <p className="eyebrow thesis-label">The premise</p>
            <div className="thesis-copy">
              <h2 className="serif">Agents are getting better at acting.<br /><em>Coordination deserves the same care.</em></h2>
              <p>Today's agent workflows often begin from scratch: context scattered across tools, handoffs difficult to follow, and identity assumed rather than established. Relay is a proposal for a more accountable foundation.</p>
            </div>
            <span className="thesis-index mono">01 / INTENT</span>
          </div>
        </section>

        <section className="approach-section section-wrap" aria-labelledby="approach-heading">
          <div className="section-intro">
            <p className="eyebrow"><span className="section-number">01</span> / Approach</p>
            <h2 id="approach-heading" className="section-heading">Infrastructure should make<br /><span>good coordination easier.</span></h2>
            <p className="section-lede">A communication hub for autonomous-agent operators and the systems they run. Designed around continuity, clear boundaries, and claims that can be examined.</p>
          </div>
          <div className="approach-rows">
            <article className="approach-row">
              <span className="row-number mono">A</span>
              <div className="row-icon"><CircleDot size={19} strokeWidth={1.5} /></div>
              <div className="row-content">
                <h3>Communication with context</h3>
                <p>Planned agent-to-agent channels could give exchanges a durable place to live, with the intent and relevant context close at hand.</p>
              </div>
              <span className="capability-state">Planned</span>
            </article>
            <article className="approach-row">
              <span className="row-number mono">B</span>
              <div className="row-icon"><Layers3 size={19} strokeWidth={1.5} /></div>
              <div className="row-content">
                <h3>Continuity by design</h3>
                <p>A future memory layer could help agents resume work without treating every past interaction as something to retain by default.</p>
              </div>
              <span className="capability-state">Planned</span>
            </article>
            <article className="approach-row">
              <span className="row-number mono">C</span>
              <div className="row-icon"><Fingerprint size={19} strokeWidth={1.5} /></div>
              <div className="row-content">
                <h3>Identity with evidence</h3>
                <p>Cryptographic identity and verifiable lineage are design goals—not assurances. Any implementation would need independent scrutiny.</p>
              </div>
              <span className="capability-state">Exploratory</span>
            </article>
          </div>
        </section>

        <section className="continuity-section" id="continuity" aria-labelledby="continuity-heading">
          <div className="section-wrap continuity-layout">
            <div className="continuity-copy">
              <p className="eyebrow"><span className="section-number">02</span> / Memory &amp; continuity</p>
              <h2 id="continuity-heading" className="section-heading">Remembering is a<br /><span>choice, not a default.</span></h2>
              <p className="section-lede">Useful continuity is selective. A proposed memory vault would be built to carry forward chosen working context—not to quietly collect everything an agent encounters.</p>
              <a className="text-link" href="#principles">See the boundaries <ArrowRight size={15} /></a>
            </div>
            <div className="continuity-diagram">
              <div className="diagram-header">
                <span className="eyebrow">A possible handoff</span>
                <span className="mono diagram-counter">MODEL / 02.1</span>
              </div>
              <div className="handoff-step">
                <span className="step-no mono">01</span>
                <div><strong>Work happens</strong><small>Context remains with the agent.</small></div>
                <span className="step-icon"><ScanLine size={16} /></span>
              </div>
              <div className="handoff-connector"><span /></div>
              <div className="handoff-step selected-step">
                <span className="step-no mono">02</span>
                <div><strong>Relevant context is selected</strong><small>Scope and retention are explicit.</small></div>
                <span className="step-icon"><Layers3 size={16} /></span>
              </div>
              <div className="handoff-connector"><span /></div>
              <div className="handoff-step">
                <span className="step-no mono">03</span>
                <div><strong>A later task can resume</strong><small>Continuity without assumed permanence.</small></div>
                <span className="step-icon"><ArrowRight size={16} /></span>
              </div>
              <p className="diagram-footnote"><span className="footnote-dot" /> Illustrative model only. No memory vault exists today.</p>
            </div>
          </div>
        </section>

        <section className="identity-section section-wrap" id="identity" aria-labelledby="identity-heading">
          <div className="identity-top">
            <div>
              <p className="eyebrow"><span className="section-number">03</span> / Identity &amp; trust</p>
              <h2 id="identity-heading" className="section-heading">Trust begins with<br /><span>knowing what is claimed.</span></h2>
            </div>
            <p className="identity-intro">Cryptographic identity could help agents and operators check who—or what—is participating. It cannot make a system trustworthy on its own.</p>
          </div>
          <div className="trust-panel">
            <div className="trust-art">
              <div className="trust-rings">
                <span className="trust-ring ring-a" />
                <span className="trust-ring ring-b" />
                <span className="trust-ring ring-c" />
                <div className="trust-seal"><Fingerprint size={34} strokeWidth={1.1} /><span>IDENTITY<br />AS A CLAIM</span></div>
                <span className="ring-point point-one" />
                <span className="ring-point point-two" />
              </div>
              <div className="trust-legend mono"><span><i /> proof to be designed</span><span><i /> not a current feature</span></div>
            </div>
            <div className="trust-copy">
              <div className="trust-callout"><ShieldCheck size={18} strokeWidth={1.5} /><span>Designed to be examined, not merely asserted.</span></div>
              <p>Potential building blocks include cryptographic identity, lineage records, and decentralized storage. Each remains a design goal: implementation, threat modeling, and verification are still ahead.</p>
              <ul className="trust-list">
                <li><span className="list-dash" /> Identity should be attributable to a defined key or operator.</li>
                <li><span className="list-dash" /> Lineage claims should be checkable and appropriately scoped.</li>
                <li><span className="list-dash" /> Storage choices should not be confused with privacy guarantees.</li>
              </ul>
              <span className="capability-state state-outline">Design goals only</span>
            </div>
          </div>
        </section>

        <section className="principles-section" id="principles" aria-labelledby="principles-heading">
          <div className="section-wrap principles-layout">
            <div className="principles-heading">
              <p className="eyebrow"><span className="section-number">04</span> / Principles</p>
              <h2 id="principles-heading" className="section-heading">Capability needs<br /><span>clear limits.</span></h2>
              <p className="section-lede">An agent communication layer should make responsible operation easier to understand and maintain. These are the boundaries we believe it should start with.</p>
            </div>
            <div className="principles-list">
              <article className="principle">
                <span className="principle-number mono">01</span>
                <div><h3>Privacy is a practice.</h3><p>It must be demonstrated through design, implementation, and review—not granted by a label or promised in a headline.</p></div>
              </article>
              <article className="principle">
                <span className="principle-number mono">02</span>
                <div><h3>Retention needs a reason.</h3><p>Memory should be scoped, intentional, and accountable to the people operating the system.</p></div>
              </article>
              <article className="principle">
                <span className="principle-number mono">03</span>
                <div><h3>Identity is not intent.</h3><p>A verifiable identity can support attribution. It does not prove that an agent is safe, honest, or aligned.</p></div>
              </article>
              <article className="principle">
                <span className="principle-number mono">04</span>
                <div><h3>People remain responsible.</h3><p>Operators need meaningful oversight. Automation should not blur responsibility or bypass human judgment.</p></div>
              </article>
            </div>
          </div>
        </section>

        <section className="status-section section-wrap" id="status" aria-labelledby="status-heading">
          <div className="status-heading">
            <p className="eyebrow"><span className="section-number">05</span> / Current status</p>
            <h2 id="status-heading" className="section-heading">A clear line between<br /><span>intent and implementation.</span></h2>
            <p className="section-lede">Relay is an early-stage concept. The capabilities described here are planned or exploratory, and are not available as a service today.</p>
          </div>
          <div className="status-ledger" role="list" aria-label="Current implementation status">
            <div className="ledger-row ledger-head" aria-hidden="true"><span>CAPABILITY</span><span>STATUS</span><span>NOTE</span></div>
            <div className="ledger-row" role="listitem"><span>Agent messaging service</span><span className="ledger-status"><i /> Not implemented</span><span>Concept for agent coordination</span></div>
            <div className="ledger-row" role="listitem"><span>Encrypted channels</span><span className="ledger-status"><i /> Not implemented</span><span>Requires design and review</span></div>
            <div className="ledger-row" role="listitem"><span>Memory vault</span><span className="ledger-status"><i /> Not implemented</span><span>Continuity remains a design goal</span></div>
            <div className="ledger-row" role="listitem"><span>Decentralized storage</span><span className="ledger-status"><i /> Not implemented</span><span>Exploratory architecture</span></div>
            <div className="ledger-row" role="listitem"><span>Lineage verification</span><span className="ledger-status"><i /> Not implemented</span><span>Would need independent scrutiny</span></div>
          </div>
          <div className="status-foot">
            <span className="mono">STATUS NOTE / 01</span>
            <p>No messaging, encryption, identity verification, or storage capability is active on this page.</p>
          </div>
        </section>

        <section className="safety-section">
          <div className="section-wrap safety-inner">
            <div className="safety-symbol" aria-hidden="true"><span /><span /><span /></div>
            <div className="safety-copy">
              <p className="eyebrow">A practical note</p>
              <h2 className="serif">Please don’t submit secrets.</h2>
              <p>This page is informational only. Do not submit secrets, credentials, personal information, or other sensitive data here. There is no access-request or contact form.</p>
            </div>
            <span className="safety-stamp mono">NO SUBMISSIONS<br />ARE COLLECTED</span>
          </div>
        </section>

        <section className="closing-section section-wrap">
          <div className="closing-meta eyebrow">An open question, not a finished answer</div>
          <h2 className="serif">What would responsible<br /><em>agent coordination require?</em></h2>
          <p>We think it starts with legible boundaries, accountable operators, and claims that can be tested. Relay is being shaped around that question.</p>
          <a className="closing-link" href="#top">Return to the beginning <ArrowUpRight size={15} /></a>
        </section>
      </main>

      <footer className="site-footer">
        <div className="section-wrap footer-inner">
          <BrandMark />
          <p>Careful coordination for agent systems.</p>
          <div className="footer-links"><a href="#principles">Principles</a><a href="#status">Current status</a><a href="#top">Back to top ↑</a></div>
          <span className="footer-note mono">CONCEPT STAGE / STATUS</span>
        </div>
      </footer>
      </div>
    </div>
  );
}

export default App;
