"use client";

import { AddToAI } from "../_connector";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Resource, walletView } from "@/lib/toll"; // types only, erased at build

type Wallet = NonNullable<Awaited<ReturnType<typeof walletView>>>;
type Source = Resource & { paid_url: string };

const KEY = "toll_token";
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

// Re-keyed on change so the CSS highlight replays.
const Flash = ({ children }: { children: ReactNode }) => (
  <span key={String(children)} className="flash">{children}</span>
);

export default function Home() {
  const [token, setToken] = useState<string | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [advancing, setAdvancing] = useState(false);
  const [listed, setListed] = useState<{ paid_url?: string; id?: string; name?: string; error?: string } | null>(null);

  const saveToken = (t: string | null) => {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
    setToken(t);
    if (!t) setWallet(null);
  };

  // Token from #token=... (then stripped from the URL) or localStorage; ?session= is the Checkout redirect.
  useEffect(() => {
    const fromHash = /token=([^&]+)/.exec(location.hash)?.[1];
    if (fromHash) {
      localStorage.setItem(KEY, decodeURIComponent(fromHash));
      history.replaceState(null, "", location.pathname + location.search);
    }
    setToken(localStorage.getItem(KEY));
    const s = new URLSearchParams(location.search).get("session");
    if (s?.startsWith("cs_")) setSession(s);
  }, []);

  useEffect(() => {
    if (!session) return;
    const started = Date.now();
    const poll = async () => {
      const force = Date.now() - started > 10_000 ? "?force=1" : "";
      const r = await fetch(`/claim/${encodeURIComponent(session)}${force}`).then((r) => r.json()).catch(() => null);
      if (r?.status === "ready" && r.token) {
        saveToken(r.token);
        setSession(null);
        history.replaceState(null, "", location.pathname);
      }
    };
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, [session]);

  useEffect(() => {
    if (!token) return;
    const poll = async () => {
      const r = await fetch("/wallets/me", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
      if (r?.status === 401) saveToken(null);
      else if (r?.ok) setWallet(await r.json());
    };
    poll();
    const id = setInterval(poll, 3000);
    return () => clearInterval(id);
  }, [token]);

  useEffect(() => {
    const poll = () =>
      fetch("/resources").then((r) => r.json()).then((d) => setSources(d.resources ?? [])).catch(() => {});
    poll();
    const id = setInterval(poll, 5000);
    return () => clearInterval(id);
  }, []);

  const advance = async () => {
    setAdvancing(true);
    await fetch("/demo/advance-clock", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    setTimeout(() => setAdvancing(false), 3000); // by then the poll reports clock.status itself
  };

  const listSource = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await fetch("/resources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: f.get("name"), target_url: f.get("target_url"), price: Number(f.get("price")) }),
    }).then((r) => r.json()).catch(() => ({ error: "Request failed" }));
    setListed(r);
  };

  const pasteToken = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const t = String(new FormData(e.currentTarget).get("token") ?? "").trim();
    if (t) saveToken(t);
  };

  const clockBusy = advancing || wallet?.clock?.status === "advancing";
  const spend = Object.entries(wallet?.spend_by_source ?? {});

  return (
    <main>
      <header>
        <h1><a href="/" style={{ color: "inherit", textDecoration: "none" }}>Toll</a> dashboard</h1>
        <p>Let any web source charge AI agents per request. Powered by Stripe Billing. <a href="/agent">Open the agent demo</a></p>
      </header>

      <div className="grid">
        <section className="card" aria-labelledby="wallet-h">
          <h2 id="wallet-h">Raj&rsquo;s wallet</h2>

          {session && <p className="notice" role="status">Payment received, creating wallet…</p>}

          {!token && !session && (
            <p>No wallet yet. An agent&rsquo;s first 402 creates one after a $5 Stripe Checkout top-up.</p>
          )}

          {token && !wallet && <p className="label" role="status">Loading wallet…</p>}

          {wallet && (
            <>
              <p className="label">Balance</p>
              <p className="balance"><Flash>{money(wallet.balance_cents)}</Flash></p>

              <div className="row">
                <label htmlFor="cap">
                  <Flash>{money(wallet.spent_today_cents)}</Flash> of {money(wallet.daily_cap_cents)} today
                </label>
                <span className="label">Per-request limit {money(wallet.max_per_request_cents)}</span>
              </div>
              <progress id="cap" value={wallet.spent_today_cents} max={wallet.daily_cap_cents || 1} />
              {wallet.daily_cap_cents > 0 && wallet.spent_today_cents >= wallet.daily_cap_cents * 0.8 && (
                <p className="notice" role="status">
                  Spending alert: {Math.round((wallet.spent_today_cents / wallet.daily_cap_cents) * 100)}% of today&apos;s cap is used. New requests over the cap wait for your approval.
                </p>
              )}

              <h3>Spend by source</h3>
              {spend.length ? (
                <table>
                  <thead>
                    <tr><th scope="col">Source</th><th scope="col" className="num">Spent</th></tr>
                  </thead>
                  <tbody>
                    {spend.map(([id, cents]) => (
                      <tr key={id}><td>{id}</td><td className="num"><Flash>{money(cents)}</Flash></td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="label">No paid requests yet.</p>
              )}

              <h3>Bill so far</h3>
              <p className="label">Live Stripe invoice preview from meter events. Stripe aggregates usage about a minute behind.</p>
              {wallet.bill_so_far ? (
                <div className="stats">
                  <div>
                    <p className="stat"><Flash>{money(wallet.bill_so_far.subtotal_cents)}</Flash></p>
                    <p className="label">Usage subtotal</p>
                  </div>
                  <div>
                    <p className="stat"><Flash>{money(wallet.bill_so_far.amount_due_cents)}</Flash></p>
                    <p className="label">Due after prepaid credit</p>
                  </div>
                </div>
              ) : (
                <p className="label">No open billing period.</p>
              )}

              <h3>Invoices</h3>
              {wallet.invoices.length ? (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Status</th>
                      <th scope="col" className="num">Usage subtotal</th>
                      <th scope="col" className="num">Amount due</th>
                      <th scope="col">Invoice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wallet.invoices.map((i) => (
                      <tr key={i.id}>
                        <td><Flash>{i.status ?? "—"}</Flash></td>
                        <td className="num">{money(i.subtotal_cents)}</td>
                        <td className="num">{money(i.amount_due_cents)}</td>
                        <td>
                          {i.url ? (
                            <a href={i.url} target="_blank" rel="noopener noreferrer">View Stripe invoice</a>
                          ) : (
                            "Not finalized yet"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="label">No invoices yet.</p>
              )}

              <div className="row">
                <button type="button" onClick={advance} disabled={clockBusy}>Advance clock 1 month (demo)</button>
                {clockBusy && <span role="status">Stripe is advancing time. This takes about a minute, and the invoice appears below on its own.</span>}
              </div>
              <p className="small">Jumps this wallet&rsquo;s Stripe test clock to month end so Stripe issues the real invoice.</p>
            </>
          )}

          {token ? (
            <p className="small">
              <button type="button" className="link" onClick={() => saveToken(null)}>Forget wallet</button>
            </p>
          ) : (
            <form className="inline" onSubmit={pasteToken}>
              <label>
                Paste a wallet token
                <input name="token" autoComplete="off" placeholder="toll_cus_…" />
              </label>
              <button type="submit">Use</button>
            </form>
          )}
        </section>

        <section className="card" aria-labelledby="sources-h">
          <h2 id="sources-h">Sources</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" className="num">Price</th>
                <th scope="col">Paid link</th>
                <th scope="col" className="num">Requests</th>
                <th scope="col" className="num">Earnings</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="num">{money(s.price_cents)}</td>
                  <td><a href={s.paid_url} target="_blank" rel="noopener noreferrer">{s.paid_url}</a></td>
                  <td className="num"><Flash>{s.requests}</Flash></td>
                  <td className="num"><Flash>{money(s.earned_cents)}</Flash></td>
                </tr>
              ))}
              {!sources.length && <tr><td colSpan={5} className="label">No sources listed yet.</td></tr>}
            </tbody>
          </table>

          <h3>List a source</h3>
          <form id="list-source" onSubmit={listSource}>
            <label>Name<input name="name" placeholder="My market data" /></label>
            <label>Target URL<input name="target_url" type="url" required placeholder="https://example.com/data.json" /></label>
            <label>Price in USD<input name="price" type="number" step="0.01" min="0.01" max="100" required placeholder="0.02" /></label>
            <div><button type="submit">List source</button></div>
          </form>
          <div role="status">
            {listed?.paid_url && <p className="notice">Listed. Paid link: <span className="mono">{listed.paid_url}</span></p>}
            {listed?.paid_url && (
              <div aria-label="Add to your site">
                <h3>Add to your site</h3>
                <p className="label">Three ways, from simplest to strongest. Humans keep reading for free.</p>
                <details open>
                  <summary>1. Point AI agents to the paid link (no code)</summary>
                  <pre className="snippet">{`# llms.txt\n- [${listed.name ?? "Paid source"}](${listed.paid_url}): paid access for AI agents\n\n<!-- in your page <head> -->\n<link rel="alternate" type="application/json" title="AI agent access (paid)" href="${listed.paid_url}">`}</pre>
                </details>
                <details>
                  <summary>2. Redirect AI bots to it (5 lines)</summary>
                  <pre className="snippet">{`app.get('/your-page', (req, res, next) => {\n  if (/GPTBot|ClaudeBot|PerplexityBot/i.test(req.get('user-agent') ?? ''))\n    return res.redirect(302, '${listed.paid_url}');\n  next(); // humans still read for free\n});`}</pre>
                </details>
                <details>
                  <summary>3. Toll middleware on your own URL (one line)</summary>
                  <pre className="snippet">{`import { toll } from 'toll-middleware';\n\napp.use('/your-page', toll({ resource: '${listed.id ?? "your-source-id"}' }));`}</pre>
                </details>
              </div>
            )}
            {listed?.error && <p className="error">{listed.error}</p>}
          </div>
        </section>
        <section className="card" aria-labelledby="connector-h">
          <h2 id="connector-h">Add Toll to your AI</h2>
          <AddToAI />
        </section>
      </div>
    </main>
  );
}
