import Link from "next/link";
import s from "./landing.module.css";

const MCP_URL = "https://toll-eosin.vercel.app/mcp";

const icons = {
  tag: "M3 12V4h8l10 10-8 8L3 12Zm5-4h.01",
  card: "M2 7h20v11H2V7Zm0 4h20M6 15h4",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Zm-3 9l2 2 4-4",
};

const steps = [
  { icon: icons.tag, title: "Put a price on any URL", body: "Paste a link, set a price such as $0.02 per request, and get a paid link back. No API, keys or billing to build." },
  { icon: icons.card, title: "The first paywall is the sign-up", body: "An AI that hits your link gets a 402 it can read. Its human pays $5 once on Stripe Checkout, and that payment creates the wallet." },
  { icon: icons.shield, title: "Your AI pays, you set the limits", body: "Every request is deducted in real time and metered in Stripe. A daily cap stops overspend and asks the human first." },
];

const audiences = [
  {
    title: "For publishers, APIs and research sources",
    bullets: ["Earn from AI traffic you serve for free today", "Charge cents per request, with Toll pooling the payments", "People still read for free; only agents pay"],
  },
  {
    title: "For teams running AI",
    bullets: ["One wallet for every source your AI finds", "One daily cap across all of them", "One Stripe invoice in USD at month end"],
  },
];

const stripe = ["Checkout", "Webhooks", "Customers", "Credit Grants", "Billing Meters", "Metered Subscriptions", "Invoices", "Test Clocks"];

const Icon = ({ d }: { d: string }) => (
  <svg className={s.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export default function Landing() {
  return (
    <div className={s.wrap}>
      <div className={s.glow} aria-hidden="true" />
      <main className={s.page}>
        <header className={s.top}>
          <span className={s.wordmark}><span className={s.logo} aria-hidden="true" />Toll</span>
          <nav aria-label="Main" className={s.nav}>
            <a href="#how">How it works</a>
            <a href="#mcp">Connect your AI</a>
            <Link href="/seller">Sellers</Link>
            <Link href="/dashboard">Wallet</Link>
            <Link className={s.navBtn} href="/agent">Live demo</Link>
          </nav>
        </header>

        <section className={s.hero}>
          <div>
            <p className={s.badge}><span className={s.dot} aria-hidden="true" />Built on Stripe Billing</p>
            <h1 className={s.headline}>Get paid by AI agents, <span className={s.grad}>APIless.</span></h1>
            <p className={s.sub}>
              Toll puts a price on any URL. AI agents pay per request, their humans set the limits, and Stripe moves the money.
            </p>
            <div className={s.cta}>
              <Link className={s.btn} href="/seller">Start earning</Link>
              <a className={`${s.btn} ${s.btnAlt}`} href="#mcp">Add Toll to your AI</a>
            </div>
            <p className={s.fine}>
              Publishers list here. Buyers never visit: their AI meets Toll at the paywall. <Link href="/agent">See a live demo</Link>
            </p>
          </div>

          <figure className={s.window} aria-label="What an AI agent sees when it meets a Toll paywall">
            <div className={s.bar} aria-hidden="true"><i /><i /><i /><span>agent · toll</span></div>
            <pre className={s.code}>
              <span className={s.dim}>GET</span> /r/maya-ev-data{"\n"}
              <span className={s.warn}>402 Payment Required</span>{"\n"}
              {"{ "}<span className={s.key}>&quot;price&quot;</span>: &quot;$0.02&quot;,{"\n"}
              {"  "}<span className={s.key}>&quot;topup_url&quot;</span>: &quot;checkout.stripe.com/…&quot; {"}"}{"\n\n"}
              <span className={s.note}>human pays $5 once on Stripe Checkout</span>{"\n\n"}
              <span className={s.dim}>GET</span> /r/maya-ev-data{"\n"}
              <span className={s.dim}>Authorization:</span> Bearer toll_…{"\n"}
              <span className={s.ok}>200 OK</span>{"\n"}
              <span className={s.dim}>X-Toll-Charged:</span> $0.02{"\n"}
              <span className={s.dim}>X-Toll-Balance:</span> $4.98
            </pre>
          </figure>
        </section>

        <section aria-labelledby="how" className={s.section}>
          <p className={s.eyebrow}>How it works</p>
          <h2 id="how" className={s.h2}>From free scraping to paid requests in three steps</h2>
          <ol className={s.steps}>
            {steps.map((st, i) => (
              <li key={st.title} className={s.card}>
                <div className={s.stepHead}><Icon d={st.icon} /><span className={s.num}>Step {i + 1}</span></div>
                <h3 className={s.h3}>{st.title}</h3>
                <p className={s.body}>{st.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-label="Who it is for" className={`${s.section} ${s.two}`}>
          {audiences.map((a) => (
            <div key={a.title} className={s.card}>
              <h2 className={s.h3}>{a.title}</h2>
              <ul className={s.bullets}>
                {a.bullets.map((b) => <li key={b}>{b}</li>)}
              </ul>
            </div>
          ))}
        </section>

        <section aria-labelledby="mcp" className={`${s.section} ${s.connect}`}>
          <div>
            <p className={s.eyebrow}>Connect your AI</p>
            <h2 id="mcp" className={s.h2}>Add Toll to Claude, ChatGPT or Cursor</h2>
            <p className={s.body}>
              Buyers stay in the AI they already use. Add the Toll connector once, and it can discover paid sources, pay per request and stay inside your budget. The first paywall shows a Stripe Checkout link, and that payment creates the wallet.
            </p>
            <p className={s.tools}>
              <code>toll_list_sources</code><code>toll_fetch</code><code>toll_claim</code><code>toll_wallet</code>
            </p>
          </div>
          <div className={s.install}>
            <div>
              <h3 className={s.label}>Connector URL (ChatGPT and Claude apps: Settings, Connectors, Add custom connector)</h3>
              <pre className={s.pre}><code>{MCP_URL}</code></pre>
            </div>
            <div>
              <h3 className={s.label}>Claude Code</h3>
              <pre className={s.pre}><code>claude mcp add --transport http toll {MCP_URL}</code></pre>
            </div>
            <div>
              <h3 className={s.label}>Cursor (.cursor/mcp.json)</h3>
              <pre className={s.pre}><code>{`{ "mcpServers": { "toll": { "url": "${MCP_URL}" } } }`}</code></pre>
            </div>
          </div>
        </section>

        <section aria-labelledby="stripe" className={`${s.section} ${s.stripe}`}>
          <h2 id="stripe" className={s.eyebrow}>Every dollar runs on Stripe</h2>
          <ul className={s.chips}>
            {stripe.map((x) => <li key={x}>{x}</li>)}
          </ul>
          <p className={s.std}>Every 402 also carries x402-style payment requirements, so agents built for the emerging agent-payment standards can read the price and how to pay.</p>
        </section>

        <footer className={s.footer}>
          <p>Test mode demo. Built for the Stripe x The Product Folks hackathon.</p>
          <a href="https://github.com/himanshu-zapcover/toll">github.com/himanshu-zapcover/toll</a>
        </footer>
      </main>
    </div>
  );
}
