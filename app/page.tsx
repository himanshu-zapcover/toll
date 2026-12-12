import Link from "next/link";
import s from "./landing.module.css";

const steps = [
  ["List a URL with a price", "A seller pastes a URL, sets a USD price such as $0.02 per request, and gets a paid link."],
  ["The first block is the sign-up", "An agent that hits the link gets a 402 it can read. Its human pays $5 once on Stripe Checkout and a wallet is created, with no account."],
  ["Agents pay per request, within a budget", "Every call is deducted in real time and metered in Stripe. A daily cap stops overspend and asks the human. One Stripe invoice at month end."],
];

const audiences = [
  ["For sellers", ["No API or billing to build", "Charge amounts too small for cards, because Toll pools them", "Humans still browse free"]],
  ["For buyers and their AI", ["One wallet for every source", "One daily cap across all sellers", "One Stripe invoice in USD"]],
] as const;

const stripe = ["Checkout", "Webhooks", "Customers", "Credit Grants", "Billing Meters", "metered Subscriptions", "Invoices", "Test Clocks"];

export default function Landing() {
  return (
    <main className={s.page}>
      <header className={s.top}>
        <span className={s.wordmark}>Toll</span>
        <nav aria-label="Main" className={s.nav}>
          <a href="#mcp">Add Toll to your AI</a>
          <Link href="/dashboard">Manage wallet</Link>
          <Link href="/agent">Live demo</Link>
        </nav>
      </header>

      <section className={s.hero}>
        <h1 className={s.headline}>Get paid by AI agents, APIless.</h1>
        <p className={s.sub}>
          Put a price on any URL. AI agents pay per request from one wallet, and you get paid through Stripe. No API, no keys, no billing to build.
        </p>
        <div className={s.cta}>
          <Link className={s.btn} href="/dashboard#list-source">I sell data</Link>
          <a className={`${s.btn} ${s.btnAlt}`} href="#mcp">Add Toll to your AI</a>
        </div>
        <p className={s.sub}>
          Sellers list here. Buyers never visit: their AI meets Toll at the paywall.{" "}
          <Link href="/dashboard">Manage wallet</Link> · <Link href="/agent">See a live demo</Link>
        </p>
      </section>

      <section aria-labelledby="how" className={s.section}>
        <h2 id="how" className={s.h2}>How it works</h2>
        <ol className={s.steps}>
          {steps.map(([title, body], i) => (
            <li key={title} className="card">
              <span className={s.num} aria-hidden="true">{i + 1}</span>
              <h3 className={s.h3}>{title}</h3>
              <p className={s.body}>{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Who it is for" className={`${s.section} ${s.two}`}>
        {audiences.map(([title, bullets]) => (
          <div key={title} className="card">
            <h2 className={s.h2}>{title}</h2>
            <ul className={s.bullets}>
              {bullets.map((b) => <li key={b}>{b}</li>)}
            </ul>
          </div>
        ))}
      </section>

      <section aria-labelledby="mcp" className={s.section}>
        <h2 id="mcp" className={s.h2}>Add Toll to your AI</h2>
        <p className={s.body}>Buyers stay in Claude, ChatGPT or Cursor. Add the Toll connector (MCP) once, and your AI can discover paid sources, pay per request and stay inside your budget. The first paywall it meets shows you a Stripe Checkout link, and that payment creates your wallet.</p>
        <pre className={s.pre}><code>https://toll-eosin.vercel.app/mcp</code></pre>
        <div className={s.steps}>
          <div>
            <h3 className={s.h3}>Claude Code</h3>
            <pre className={s.pre}><code>claude mcp add --transport http toll https://toll-eosin.vercel.app/mcp</code></pre>
          </div>
          <div>
            <h3 className={s.h3}>Cursor (.cursor/mcp.json)</h3>
            <pre className={s.pre}><code>{`{
  "mcpServers": {
    "toll": { "url": "https://toll-eosin.vercel.app/mcp" }
  }
}`}</code></pre>
          </div>
          <div>
            <h3 className={s.h3}>ChatGPT and Claude apps</h3>
            <p className={s.body}>Settings, Connectors, Add custom connector, paste the URL above.</p>
          </div>
        </div>
        <p className={s.body}>Tools: <code>toll_list_sources</code>, <code>toll_fetch</code>, <code>toll_claim</code>, <code>toll_wallet</code>.</p>
      </section>

      <section aria-labelledby="stripe" className={`${s.section} ${s.stripe}`}>
        <h2 id="stripe" className="label">Built on Stripe</h2>
        <ul className={s.chips}>
          {stripe.map((x) => <li key={x}>{x}</li>)}
        </ul>
      </section>

      <footer className={s.footer}>
        <p>Test mode demo. Built for the Stripe x The Product Folks hackathon.</p>
        <a href="https://github.com/himanshu-zapcover/toll">github.com/himanshu-zapcover/toll</a>
      </footer>
    </main>
  );
}
