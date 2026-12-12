"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import s from "./seller.module.css";

type Source = { id: string; name: string; price_cents: number; requests: number; earned_cents: number; paid_url: string };
type Me = { email: string; sources: Source[]; requests: number; earned_cents: number; fee_cents: number; payable_cents: number; fee_pct: number };

const KEY = "toll_seller_token";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={s.copy}
      onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export default function Seller() {
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [listed, setListed] = useState<Source | null>(null);
  const [price, setPrice] = useState("");
  const [tab, setTab] = useState(0);

  useEffect(() => setToken(localStorage.getItem(KEY)), []);

  const load = useCallback(async () => {
    if (!token) return;
    const r = await fetch("/sellers/me", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (r.status === 401) { localStorage.removeItem(KEY); setToken(null); return; }
    if (r.ok) setMe(await r.json());
  }, [token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000); // earnings tick up as agents pay
    return () => clearInterval(t);
  }, [load]);

  const start = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    const r = await fetch("/sellers/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: new FormData(e.currentTarget).get("email") }),
    }).then((r) => r.json()).catch(() => ({ error: "Request failed" }));
    if (!r.token) return setError(r.error ?? "Could not sign in");
    localStorage.setItem(KEY, r.token);
    setToken(r.token);
  };

  const listSource = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    const form = e.currentTarget;
    const f = new FormData(form);
    const r = await fetch("/resources", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: f.get("name"), target_url: f.get("target_url"), price: Number(f.get("price")) }),
    }).then((r) => r.json()).catch(() => ({ error: "Request failed" }));
    if (!r.paid_url) return setError(r.error ?? "Could not list the source");
    setListed(r);
    setPrice("");
    setTab(0);
    form.reset();
    load();
  };

  const signOut = () => { localStorage.removeItem(KEY); setToken(null); setMe(null); setListed(null); };

  const sources = me?.sources ?? [];
  const avg = sources.length ? Math.round(sources.reduce((n, x) => n + x.price_cents, 0) / sources.length) : 0;
  const max = Math.max(1, ...sources.map((x) => x.requests));
  const p = Number(price);
  const snippets = listed
    ? [
        { name: "llms.txt", code: `- [${listed.name}](${listed.paid_url}): paid access for AI agents` },
        { name: "Redirect", code: `app.get('/your-page', (req, res, next) => {\n  if (/GPTBot|ClaudeBot|PerplexityBot/i.test(req.get('user-agent') ?? ''))\n    return res.redirect(302, '${listed.paid_url}');\n  next(); // humans still read for free\n});` },
        { name: "Middleware", code: `import { toll } from 'toll-middleware';\n\napp.use('/your-page', toll({ resource: '${listed.id}' }));` },
      ]
    : [];

  return (
    <div className={s.page}>
      <header className={s.top}>
        <Link className={s.brand} href="/">Toll</Link>
        <span className={s.badge}>Seller</span>
        <span className={s.spacer} />
        {token && me && (
          <>
            <span className={s.avatar} aria-hidden="true">{me.email[0]?.toUpperCase()}</span>
            <span className={s.email}>{me.email}</span>
          </>
        )}
        <Link className={s.navLink} href="/">Home</Link>
        {token && <button type="button" className={s.navLink} onClick={signOut}>Sign out</button>}
      </header>

      {!token && (
        <section className={`${s.card} ${s.start}`} aria-labelledby="start-h">
          <h1 id="start-h">Start earning from AI agents</h1>
          <p className={s.muted}>Create your seller account, list a source with a price, and add the paid link to your site. Earnings show up here as agents pay.</p>
          <form onSubmit={start} className={s.form}>
            <label>Work email<input name="email" type="email" required autoComplete="email" placeholder="you@yoursite.com" /></label>
            <button type="submit" className={s.primary}>Start earning</button>
          </form>
          <p className={s.help}>Already a seller? Enter the same email to come back to your earnings.</p>
          {error && <p className={s.error} role="alert">{error}</p>}
        </section>
      )}

      {token && (
        <div className={s.grid}>
          <div className={s.col}>
            <section className={s.card} aria-labelledby="earn-h">
              <h2 id="earn-h" className={s.eyebrow}>Earned from AI agents</h2>
              <p className={s.hero}>{money(me?.earned_cents ?? 0)}</p>
              <div className={s.tiles}>
                <div><strong>{me?.requests ?? 0}</strong><span>Paid requests</span></div>
                <div><strong>{sources.length}</strong><span>Sources</span></div>
                <div><strong>{money(avg)}</strong><span>Average price</span></div>
              </div>
              {sources.length > 0 && (
                <div className={s.bars} aria-label="Requests by source">
                  {sources.map((x) => (
                    <div key={x.id} className={s.barRow}>
                      <span>{x.name}</span>
                      <span className={s.track}><span className={s.fill} style={{ width: `${(x.requests / max) * 100}%` }} /></span>
                      <span className={s.num}>{x.requests}</span>
                    </div>
                  ))}
                </div>
              )}
              <dl className={s.receipt}>
                <div><dt>Earned</dt><dd>{money(me?.earned_cents ?? 0)}</dd></div>
                <div><dt>Toll fee {me?.fee_pct ?? 10}%</dt><dd>−{money(me?.fee_cents ?? 0)}</dd></div>
                <div className={s.total}><dt>You receive</dt><dd>{money(me?.payable_cents ?? 0)}</dd></div>
              </dl>
            </section>

            <section className={`${s.card} ${s.payout}`} aria-labelledby="pay-h">
              <span className={s.stripeMark} aria-hidden="true">S</span>
              <div>
                <h2 id="pay-h">Connect your bank with Stripe <span className={s.soon}>Coming soon</span></h2>
                <p className={s.muted}>Your balance accrues here. With Stripe Connect, Toll transfers your share to your bank every month.</p>
              </div>
            </section>
          </div>

          <div className={s.col}>
            <section className={s.card} aria-labelledby="src-h">
              <h2 id="src-h">Your sources</h2>
              {sources.length ? (
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th scope="col">Source</th>
                      <th scope="col" className={s.num}>Price</th>
                      <th scope="col" className={s.num}>Requests</th>
                      <th scope="col" className={s.num}>Earned</th>
                      <th scope="col"><span className={s.sr}>Paid link</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((x) => (
                      <tr key={x.id}>
                        <td><span className={s.live} aria-hidden="true" />{x.name}<span className={s.liveText}>Live</span></td>
                        <td className={s.num}>{money(x.price_cents)}</td>
                        <td className={s.num}>{x.requests}</td>
                        <td className={s.num}>{money(x.earned_cents)}</td>
                        <td className={s.num}><Copy text={x.paid_url} label="Copy link" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className={s.empty}>
                  <span aria-hidden="true">🔗</span>
                  <p>No sources yet. List your first one below and get a paid link in seconds.</p>
                </div>
              )}
            </section>

            <section className={s.card} aria-labelledby="list-h">
              <h2 id="list-h">List a source</h2>
              <p className={s.muted}>Any page or API you already serve. People keep reading for free; only AI agents pay.</p>
              <form onSubmit={listSource} className={s.form}>
                <label>Name<input name="name" placeholder="My market data" /></label>
                <label>Page or API URL<input name="target_url" type="url" required placeholder="https://example.com/data.json" /></label>
                <label>
                  Price per request in USD
                  <input name="price" type="number" step="0.01" min="0.01" max="100" required placeholder="0.02" value={price} onChange={(e) => setPrice(e.target.value)} />
                </label>
                <p className={s.help}>{p > 0 ? `$${p.toFixed(2)} / request · $${(p * 1000).toFixed(0)} per 1,000 requests` : "For example $0.02 / request · $20 per 1,000 requests"}</p>
                <button type="submit" className={s.primary}>List source</button>
              </form>
              {error && <p className={s.error} role="alert">{error}</p>}
            </section>

            {listed && (
              <section className={s.card} role="status" aria-labelledby="next-h">
                <h2 id="next-h">What&apos;s next</h2>
                <ol className={s.stepper}>
                  <li className={s.done}>
                    <strong>Source listed</strong>
                    <div className={s.linkRow}><code>{listed.paid_url}</code><Copy text={listed.paid_url} /></div>
                  </li>
                  <li>
                    <strong>Add it to your site</strong>
                    <div className={s.tabs} role="tablist">
                      {snippets.map((sn, i) => (
                        <button key={sn.name} type="button" role="tab" aria-selected={tab === i} className={tab === i ? s.tabOn : s.tab} onClick={() => setTab(i)}>{sn.name}</button>
                      ))}
                    </div>
                    <div className={s.codeBox}>
                      <pre>{snippets[tab].code}</pre>
                      <Copy text={snippets[tab].code} />
                    </div>
                  </li>
                  <li>
                    <strong>Test it</strong>
                    <p className={s.muted}><a href={listed.paid_url} target="_blank" rel="noopener noreferrer">Open your paid link</a> and see the 402 with the price an agent gets.</p>
                  </li>
                  <li>
                    <strong>Watch the money arrive</strong>
                    <p className={s.muted}>Your first agent payment appears on this page, under Earned from AI agents.</p>
                  </li>
                </ol>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
