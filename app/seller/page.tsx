"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Source = { id: string; name: string; price_cents: number; requests: number; earned_cents: number; paid_url: string };
type Me = { email: string; sources: Source[]; requests: number; earned_cents: number; fee_cents: number; payable_cents: number; fee_pct: number };

const KEY = "toll_seller_token";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export default function Seller() {
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [listed, setListed] = useState<Source | null>(null);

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
    form.reset();
    load();
  };

  const signOut = () => { localStorage.removeItem(KEY); setToken(null); setMe(null); setListed(null); };

  return (
    <main>
      <header>
        <h1>Toll for sellers</h1>
        <p>
          Get paid when AI agents read your content. <Link href="/">Home</Link>
          {token && <> · <button type="button" className="link" onClick={signOut}>Sign out</button></>}
        </p>
      </header>

      {!token && (
        <section className="card" aria-labelledby="start-h">
          <h2 id="start-h">Start earning</h2>
          <p>Three steps: create your seller account, list a source with a price, add the paid link to your site. Your earnings show up here as agents pay.</p>
          <form onSubmit={start}>
            <label>Work email<input name="email" type="email" required autoComplete="email" placeholder="you@yoursite.com" /></label>
            <div><button type="submit">Start earning</button></div>
          </form>
          <p className="label">Already listed sources? Enter the same email to come back to your earnings.</p>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      )}

      {token && (
        <div className="grid">
          <section className="card" aria-labelledby="earn-h">
            <h2 id="earn-h">Your earnings</h2>
            <p className="label">{me?.email ?? "Loading…"}</p>
            <div className="stats">
              <div className="stat"><div className="balance">{money(me?.earned_cents ?? 0)}</div><div className="label">Earned from agents</div></div>
              <div className="stat"><div className="balance">{me?.requests ?? 0}</div><div className="label">Paid requests</div></div>
            </div>
            <table>
              <tbody>
                <tr><td>Earned from agents</td><td className="num">{money(me?.earned_cents ?? 0)}</td></tr>
                <tr><td>Toll fee {me?.fee_pct ?? 10}%</td><td className="num">−{money(me?.fee_cents ?? 0)}</td></tr>
                <tr><td><strong>You receive</strong></td><td className="num"><strong>{money(me?.payable_cents ?? 0)}</strong></td></tr>
              </tbody>
            </table>
            <h3>Payouts</h3>
            <p className="notice">
              Bank payouts are not connected yet. Your balance accrues here. Next: connect your bank with Stripe Connect and Toll transfers your share each month.
            </p>
            <div><button type="button" disabled>Send payout (coming with Stripe Connect)</button></div>
          </section>

          <section className="card" aria-labelledby="src-h">
            <h2 id="src-h">Your sources</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col">Paid link</th>
                  <th scope="col" className="num">Requests</th>
                  <th scope="col" className="num">Earned</th>
                </tr>
              </thead>
              <tbody>
                {me?.sources.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="num">{money(s.price_cents)}</td>
                    <td><a href={s.paid_url} target="_blank" rel="noopener noreferrer">{s.paid_url}</a></td>
                    <td className="num">{s.requests}</td>
                    <td className="num">{money(s.earned_cents)}</td>
                  </tr>
                ))}
                {!me?.sources.length && <tr><td colSpan={5} className="label">No sources yet. List your first one below.</td></tr>}
              </tbody>
            </table>

            <h3>List a source</h3>
            <form onSubmit={listSource}>
              <label>Name<input name="name" placeholder="My market data" /></label>
              <label>Page or API URL<input name="target_url" type="url" required placeholder="https://example.com/data.json" /></label>
              <label>Price per request in USD<input name="price" type="number" step="0.01" min="0.01" max="100" required placeholder="0.02" /></label>
              <div><button type="submit">List source</button></div>
            </form>
            {error && <p className="error" role="alert">{error}</p>}

            {listed && (
              <div role="status">
                <p className="notice">Listed. Your paid link: <span className="mono">{listed.paid_url}</span></p>
                <h3>What&apos;s next</h3>
                <ol>
                  <li>
                    <strong>Add the link to your site.</strong> Simplest: one line in your <span className="mono">llms.txt</span>.
                    <pre className="snippet">{`- [${listed.name}](${listed.paid_url}): paid access for AI agents`}</pre>
                    Stronger: redirect AI bots, or one line of middleware on your own URL.
                    <pre className="snippet">{`app.use('/your-page', toll({ resource: '${listed.id}' }));`}</pre>
                  </li>
                  <li>
                    <strong>Test it.</strong> <a href={listed.paid_url} target="_blank" rel="noopener noreferrer">Open your paid link</a> and see the 402 with the price an agent gets.
                  </li>
                  <li>
                    <strong>Watch the money arrive.</strong> Your first agent payment appears on this page, under Your earnings.
                  </li>
                </ol>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
