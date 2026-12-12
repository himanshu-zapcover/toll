"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import s from "./agent.module.css";
import { AddToAI } from "../_connector";

type Action = { label: string; run?: () => void; href?: string; secondary?: boolean };
type Msg = { id: number; who: "agent" | "raj" | "detail" | "error" | "card"; text: string; hint?: string; actions?: Action[] };
type Paywall = { topup_url?: string; claim_url?: string; price?: string };
type Reply = { status: number; headers: Headers; text: string; json: Record<string, unknown> | null };

const TOKEN_KEY = "toll_token";
const RESUME_KEY = "toll_agent_resume"; // chat transcript kept while the tab is away at Stripe Checkout
const QUESTION = "What does the EV charging market in Europe look like?";
const INTRO: Msg = { id: 0, who: "agent", text: "Hi Raj. I'm your research agent. Ask me something." };
const STEPS = [
  { id: "maya-ev-data", say: "Researching. I found a paid source: Maya's EV charging market data." },
  { id: "nordic-grid-stats", say: "Found another source from a different publisher. Paying from the same wallet. No new sign-up." },
  // A seller's own URL behind toll-middleware, not a toll link.
  { id: "maya-ev-data", path: "/demo-seller/ev-report", say: "Found a report on a publisher's own site, behind Toll middleware. Same wallet again, paying by myself." },
  { id: "ev-premium-report", say: "One premium source left: the EV charging 2027 premium report." },
];
const TEST_CARD = "Test card 4242 4242 4242 4242, any future date, any CVC.";

type J = Record<string, unknown> | null;
const big = (n: unknown) => (typeof n === "number" ? (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : `${Math.round(n / 1000)}k`) : "?");
/** What the agent actually received, as a short readable excerpt of the paid JSON. */
function excerpt(j: J, charged: string): string {
  if (!j) return "";
  const lines = [str(j.title) || "Paid source", `Publisher: ${str(j.publisher) || "Independent publisher"}`];
  const rows = Array.isArray(j.countries) ? (j.countries as Record<string, unknown>[]) : [];
  if (j.europe_total_public_points) {
    lines.push(`Public charge points, Europe: ${big(j.europe_total_public_points)} (+${j.yoy_growth_pct}% YoY)`);
    lines.push(`Top markets: ${rows.slice(0, 3).map((c) => `${c.country} ${big(c.public_points)}`).join(", ")}`);
  }
  const head = j.ev_charging_headroom as Record<string, unknown> | undefined;
  if (head) {
    lines.push(`Spare peak capacity: ${head.spare_peak_capacity_gw} GW · EV charging is ${head.share_of_peak_load_from_ev_charging_pct}% of peak load`);
    lines.push(`Most constrained area: ${head.most_constrained_area}`);
  }
  if (j.public_charge_points_2026) lines.push(`Public charge points 2026: ${big(j.public_charge_points_2026)} (+${j.growth_pct}% YoY)`);
  if (str(j.highlight)) lines.push(str(j.highlight));
  if (Array.isArray(j.findings)) for (const f of (j.findings as string[]).slice(0, 3)) lines.push(`• ${f}`);
  const fc = j.forecast_2027 as Record<string, unknown> | undefined;
  if (fc) lines.push(`2027 forecast: ${big(fc.public_points)} points · ${fc.fast_share_pct}% fast chargers · €${fc.market_size_eur_bn}bn market`);
  lines.push(`Paid ${charged} · via Toll`);
  return lines.join("\n");
}

const NAMES: Record<string, string> = {
  "/r/maya-ev-data": "Maya's EV data",
  "/r/nordic-grid-stats": "Nordic Grid Institute",
  "/demo-seller/ev-report": "Maya's own site",
  "/r/ev-premium-report": "ChargeScope premium report",
};
/** Product view of an HTTP log line. The raw line stays available in Developer view. */
function chip(text: string, src: string): { icon: string; kind: "ok" | "lock"; label: string } | null {
  if (text.startsWith("GET")) return null;
  const paid = /^200 OK · charged (\S+) · balance (\S+)/.exec(text);
  if (paid) return { icon: "✓", kind: "ok", label: `Paid ${src} · ${paid[1]} · balance ${paid[2]}` };
  if (text.startsWith("402 Payment Required")) return { icon: "🔒", kind: "lock", label: `${src} · ${text.split("· ")[1] ?? ""} · payment needed` };
  if (text.startsWith("402")) return { icon: "🔒", kind: "lock", label: `${src} · paused by your spending limit` };
  return { icon: "•", kind: "lock", label: text };
}

/** Agent text, typed out, with [n] citations linking to the source cards. Full text is laid out from the start so nothing jumps. */
function Rich({ text, animate }: { text: string; animate: boolean }) {
  const [n, setN] = useState(() =>
    animate && typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : text.length,
  );
  useEffect(() => {
    if (n >= text.length) return;
    const t = setTimeout(() => setN((x) => x + 4), 16);
    return () => clearTimeout(t);
  }, [n, text.length]);
  const cite = (part: string, i: number) =>
    /^\[\d\]$/.test(part) ? <a key={i} className={s.cite} href={`#src-${part[1]}`}>{part}</a> : part;
  return (
    <>
      {text.slice(0, n).split(/(\[\d\])/).map(cite)}
      {n < text.length && <span style={{ visibility: "hidden" }}>{text.slice(n)}</span>}
    </>
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const str = (v: unknown) => (typeof v === "string" ? v : "");
const money = (cents: unknown) => (typeof cents === "number" ? `$${(cents / 100).toFixed(2)}` : "");
/** API URLs may carry another origin (BASE_URL); always call the same origin the page is on. */
const samePath = (url: string) => {
  const u = new URL(url, window.location.origin);
  return u.pathname + u.search;
};

async function call(path: string, token?: string | null): Promise<Reply> {
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
  const text = await res.text();
  let json: Reply["json"] = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

export default function AgentPage() {
  const [msgs, setMsgs] = useState<Msg[]>([INTRO]);
  const [input, setInput] = useState(QUESTION);
  const [started, setStarted] = useState(false);
  const nextId = useRef(1);
  const tokenRef = useRef<string | null>(null);
  const gen = useRef(0); // bumped on reset so in-flight steps stop appending
  const spent = useRef({ cents: 0, calls: 0 });
  const endRef = useRef<HTMLDivElement>(null);

  const msgsRef = useRef<Msg[]>(msgs);
  useEffect(() => {
    msgsRef.current = msgs;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  // Back from Stripe Checkout (/agent?session=cs_...): restore the chat, claim the token, carry on.
  const resumed = useRef(false);
  const animFrom = useRef(1); // the greeting (id 0) is server-rendered, so it is not typed
  useEffect(() => {
    const session = new URLSearchParams(window.location.search).get("session");
    if (!session || resumed.current) return;
    resumed.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    let i = 0;
    try {
      const saved = JSON.parse(sessionStorage.getItem(RESUME_KEY) ?? "null") as { i: number; spent: typeof spent.current; msgs: Msg[] } | null;
      if (saved) {
        i = saved.i;
        spent.current = saved.spent;
        nextId.current = Math.max(0, ...saved.msgs.map((m) => m.id)) + 1;
        animFrom.current = nextId.current; // restored messages appear at once
        setMsgs(saved.msgs);
      }
    } catch {}
    sessionStorage.removeItem(RESUME_KEY);
    startedRef.current = true;
    setStarted(true);
    setInput("");
    void poll(gen.current, i, { claim_url: `/claim/${encodeURIComponent(session)}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Append a message unless the chat was reset since generation `g`. */
  async function say(g: number, who: Msg["who"], text: string, extra?: Pick<Msg, "hint" | "actions">) {
    if (g !== gen.current) return;
    const id = nextId.current++;
    setMsgs((m) => [...m, { id, who, text, ...extra }]);
    await sleep(600);
  }

  /** Buttons are single-use: the first click removes them, so no step can run twice. */
  function click(msgId: number, a: Action) {
    if (clicked.current.has(msgId)) return;
    clicked.current.add(msgId);
    setMsgs((m) => m.map((x) => (x.id === msgId ? { ...x, actions: undefined } : x)));
    a.run?.();
  }
  const clicked = useRef(new Set<number>());

  async function fail(g: number, what: string, r: Reply | null, err: unknown, retry: () => void) {
    const why = r ? `HTTP ${r.status}. ${str(r.json?.error)} ${str(r.json?.message)}`.trim() : `Network error. ${String(err)}`;
    await say(g, "error", `${what} failed: ${why}`, { actions: [{ label: "Try again", run: retry }] });
  }

  const seen = useRef({ paths: new Set<string>(), balance: "" }); // for the closing summary
  async function buy(g: number, i: number, quiet = false) {
    const step = STEPS[i];
    if (!step) return finish(g);
    const path = ("path" in step && step.path) || `/r/${step.id}`;
    const url = `${path}?return=agent`; // so Checkout sends the human back to this chat
    const next = () => void buy(g, i + 1);
    // Memory first: another Toll tab can clear localStorage, and that must not lose the wallet mid-run.
    const token = tokenRef.current ?? localStorage.getItem(TOKEN_KEY);
    tokenRef.current = token;
    if (!quiet) await say(g, "agent", step.say);
    await say(g, "detail", `GET ${path}${token ? "  (Authorization: Bearer …)" : "  (no token)"}`);
    if (g !== gen.current) return;

    let r: Reply;
    try {
      r = await call(url, token);
    } catch (e) {
      return fail(g, `GET ${path}`, null, e, () => void buy(g, i, true));
    }
    const reason = str(r.json?.reason) || str(r.json?.error);
    const price = str(r.json?.price) || money(r.json?.price_cents) || "this price";

    if (r.status === 200) {
      const charged = r.headers.get("x-toll-charged") ?? "?";
      spent.current.cents += Math.round(parseFloat(charged.replace("$", "")) * 100) || 0;
      spent.current.calls += 1;
      seen.current.paths.add(path);
      seen.current.balance = r.headers.get("x-toll-balance") ?? "";
      await say(g, "detail", `200 OK · charged ${charged} · balance ${r.headers.get("x-toll-balance") ?? "?"}`);
      const j = r.json;
      const finding =
        (i === 3 ? str(j?.summary) || str(j?.title) : str(j?.title) || str(j?.summary)) ||
        r.text.replace(/\s+/g, " ").slice(0, 140);
      await say(g, "agent", `Got it: ${finding}`);
      if (j) await say(g, "card", excerpt(j, charged));
      return next();
    }

    if (r.status === 402 && reason === "payment_required" && r.json?.topup_url && r.json?.claim_url) {
      localStorage.removeItem(TOKEN_KEY); // a stored token that still gets the paywall is stale
      tokenRef.current = null;
      await say(g, "detail", `402 Payment Required · ${price} per request`);
      const p = r.json as Paywall;
      return say(
        g,
        "agent",
        `This source costs ${price} per request and I have no wallet yet. 2 paid sources need about $0.30. Add $5 with a $2/day cap to continue?`,
        { hint: TEST_CARD, actions: [{ label: "Add $5 with Stripe Checkout", run: () => void pay(g, i, p) }] },
      );
    }

    if (r.status === 402 && (reason === "daily_cap_exceeded" || reason === "per_request_limit_exceeded") && r.json?.approve_url) {
      const approveUrl = str(r.json.approve_url);
      await say(g, "detail", `402 · ${reason}`);
      const limit =
        reason === "daily_cap_exceeded"
          ? `would break your ${money(r.json.daily_cap_cents) || "$2.00"} daily cap`
          : "is over your per-request limit";
      return say(
        g,
        "agent",
        `${i === 3 ? "The premium report" : "This source"} costs ${price}, which ${limit}. Toll blocked it. Allow ${price} for this ${i === 3 ? "report" : "request"}?`,
        {
          actions: [
            { label: `Approve ${price}`, run: () => void approve(g, i, approveUrl) },
            {
              label: "Skip",
              secondary: true,
              run: () => void say(g, "raj", "Skip it.").then(next),
            },
          ],
        },
      );
    }

    if (r.status === 402 && reason === "insufficient_balance") {
      await say(g, "detail", `402 · ${reason}`);
      return say(g, "agent", `The wallet balance is too low for this ${price} request. Add another $5 to continue?`, {
        hint: TEST_CARD,
        actions: [{ label: "Add $5 with Stripe Checkout", run: () => void pay(g, i, null) }],
      });
    }

    return fail(g, `GET ${path}`, r, null, () => void buy(g, i, true));
  }

  /** Go to Stripe Checkout in this tab. Checkout returns to /agent?session=..., where the chat resumes. */
  async function pay(g: number, i: number, known: Paywall | null) {
    let p = known;
    if (!p) {
      // insufficient_balance carries no topup_url: an unauthenticated call mints a fresh one.
      try {
        const r = await call(`/r/${STEPS[i].id}?return=agent`);
        if (r.status !== 402 || !r.json?.topup_url) return fail(g, "Creating the top-up", r, null, () => void pay(g, i, null));
        p = r.json as Paywall;
        localStorage.removeItem(TOKEN_KEY);
      } catch (e) {
        return fail(g, "Creating the top-up", null, e, () => void pay(g, i, null));
      }
    }
    await say(g, "agent", "Opening Stripe Checkout…");
    if (g !== gen.current) return;
    sessionStorage.setItem(
      RESUME_KEY,
      JSON.stringify({ i, spent: spent.current, msgs: msgsRef.current.map(({ actions: _a, hint: _h, ...m }) => m) }),
    );
    window.location.href = p.topup_url!;
  }

  async function poll(g: number, i: number, p: Paywall) {
    await say(g, "agent", "Checking your payment with Stripe…");
    const claim = samePath(p.claim_url!);
    const started = Date.now();
    while (g === gen.current) {
      const waited = Date.now() - started;
      if (waited > 5 * 60_000) {
        return say(g, "error", "No payment seen after 5 minutes.", {
          actions: [
            { label: "Keep waiting", run: () => void poll(g, i, p) },
            { label: "Open Checkout again", secondary: true, run: () => void pay(g, i, null) },
          ],
        });
      }
      // after 20s stop relying on the webhook and let /claim fulfil the session itself
      const r = await call(claim + (waited > 20_000 ? `${claim.includes("?") ? "&" : "?"}force=1` : "")).catch(() => null);
      if (g !== gen.current) return;
      if (r?.json?.status === "ready" && str(r.json.token)) {
        localStorage.setItem(TOKEN_KEY, str(r.json.token));
        tokenRef.current = str(r.json.token);
        await say(g, "raj", "Paid $5.");
        await say(g, "agent", "Wallet funded. Stripe told Toll you paid, and I have my token. No sign-up needed.");
        return buy(g, i, true);
      }
      await sleep(2000);
    }
  }

  async function approve(g: number, i: number, approveUrl: string) {
    const retry = () => void approve(g, i, approveUrl);
    try {
      const res = await fetch(samePath(approveUrl), { cache: "no-store" });
      if (!res.ok) return fail(g, "Approval", { status: res.status, headers: res.headers, text: "", json: null }, null, retry);
    } catch (e) {
      return fail(g, "Approval", null, e, retry);
    }
    await say(g, "raj", "Approved.");
    return buy(g, i, true);
  }

  async function finish(g: number) {
    const { cents, calls } = spent.current;
    await say(
      g,
      "agent",
      [
        "Here is what I found:",
        "1. Public charging keeps growing faster than the EV fleet. [1][4]",
        "2. Revenue is shifting to fast charging. [3][4]",
        "3. The Nordics have the most spare grid capacity. [2]",
        "",
        `Total spent: $${(cents / 100).toFixed(2)} across ${calls} paid call${calls === 1 ? "" : "s"}.`,
        `Paid sources used: ${seen.current.paths.size}, one of them on the publisher's own site.`,
        `Balance left: ${seen.current.balance || "see the wallet"}.`,
        "One wallet, one sign-up, one Stripe invoice.",
        ...(cents >= 160 ? ["Spending alert: you have used over 80% of today's $2.00 cap."] : []),
      ].join("\n"),
      {
        actions: [
          { label: "See the wallet and Stripe invoice", href: "/dashboard" },
          { label: "Start over with a new wallet", secondary: true, run: reset },
        ],
      },
    );
  }

  function reset() {
    gen.current += 1;
    localStorage.removeItem(TOKEN_KEY);
    tokenRef.current = null;
    spent.current = { cents: 0, calls: 0 };
    seen.current = { paths: new Set(), balance: "" };
    clicked.current.clear();
    setMsgs([INTRO]);
    setInput(QUESTION);
    setStarted(false);
    startedRef.current = false;
  }

  const startedRef = useRef(false); // state alone would let a double submit through before re-render
  function send(e: FormEvent) {
    e.preventDefault();
    const q = input.trim();
    if (!q || startedRef.current) return;
    startedRef.current = true;
    // Every demo run starts with no wallet, so the 402 and Checkout always show.
    localStorage.removeItem(TOKEN_KEY);
    tokenRef.current = null;
    setStarted(true);
    setInput("");
    const g = gen.current;
    void say(g, "raj", q).then(() => buy(g, 0));
  }

  const [dev, setDev] = useState(false);
  const [nudge, setNudge] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const openConnector = () => dialog.current?.showModal();
  const balance = [...msgs].reverse().map((m) => (m.who === "detail" ? /balance (\$[\d.]+)/.exec(m.text)?.[1] : undefined)).find(Boolean);
  const last = msgs[msgs.length - 1];
  const busy = started && !last?.actions && last?.who !== "error";
  let src = "";
  let cardNo = 0;

  return (
    <div className={s.page}>
      <nav className={s.top} aria-label="Main">
        <Link className={s.brand} href="/">Toll</Link>
        <span style={{ display: "flex", gap: 16, alignItems: "center" }}>
          {balance && <span className={s.pill} aria-label="Wallet balance">Wallet {balance}</span>}
          <button type="button" className="link" aria-pressed={dev} onClick={() => setDev((d) => !d)}>{dev ? "Hide developer view" : "Developer view"}</button>
          <button type="button" className="link" onClick={reset}>Start fresh demo</button>
          <Link href="/dashboard">View dashboard</Link>
        </span>
      </nav>

      <p className="notice" role="note">
        Simulated Claude chat: in real use this happens inside your own AI via the Toll connector.{" "}
        <Link href="/#mcp">Add Toll to your AI</Link>
      </p>

      <div className={s.list} role="log" aria-live="polite" aria-label="Conversation">
        {msgs.map((m) => {
          if (m.who === "detail") {
            const get = /^GET (\S+)/.exec(m.text);
            if (get) src = NAMES[get[1]] ?? get[1];
            if (dev)
              return (
                <div key={m.id} className={`${s.msg} ${s.detail}`}>
                  <span className={s.tag}>HTTP</span>
                  <p className={s.text}>{m.text}</p>
                </div>
              );
            const c = chip(m.text, src);
            return c ? (
              <div key={m.id} className={`${s.msg} ${s.chip} ${s[c.kind]}`}>
                <span aria-hidden="true">{c.icon}</span>
                {c.label}
              </div>
            ) : null;
          }
          if (m.who === "card") {
            const lines = m.text.split("\n");
            const publisher = (lines[1] ?? "").replace("Publisher: ", "");
            const n = ++cardNo;
            return (
              <div key={m.id} id={`src-${n}`} className={`${s.msg} ${s.source}`}>
                <div className={s.srcHead}>
                  <span className={s.srcIcon} aria-hidden="true">{publisher[0]}</span>
                  <div>
                    <strong>{lines[0]}</strong>
                    <span>{publisher}</span>
                  </div>
                  <span className={s.cite}>[{n}]</span>
                </div>
                <ul>
                  {lines.slice(2, -1).map((l) => <li key={l}>{l.replace(/^• /, "")}</li>)}
                </ul>
                <p className={s.srcFoot}>{lines[lines.length - 1]}</p>
              </div>
            );
          }
          const pay = m.actions?.find((a) => a.label.startsWith("Add $5"));
          return (
            <div key={m.id} className={`${s.msg} ${s[m.who]}`}>
              {m.who === "agent" && (
                <span className={s.who}>
                  <span className={s.avatar} aria-hidden="true">T</span>Research agent · powered by Toll
                </span>
              )}
              {m.who === "raj" && <span className={s.who}>Raj</span>}
              <p className={s.text}>{m.who === "agent" ? <Rich text={m.text} animate={m.id >= animFrom.current} /> : m.text}</p>
              {pay ? (
                <div className={s.sheet}>
                  <div className={s.sheetTop}><span>Toll wallet top-up</span><strong>$5.00</strong></div>
                  <p>One payment, no account. Your agent then pays sources by itself, up to $2 a day.</p>
                  <button type="button" onClick={() => click(m.id, pay)}>Pay with Stripe</button>
                  <small>Secured by Stripe Checkout</small>
                  <button type="button" className={s.alt} onClick={openConnector}>
                    Or add Toll to Claude, ChatGPT or Cursor so this happens automatically
                  </button>
                </div>
              ) : (
                m.actions && (
                  <div className={s.actions}>
                    {m.actions.map((a) =>
                      a.href ? (
                        <Link key={a.label} className={s.btn} href={a.href}>{a.label}</Link>
                      ) : (
                        <button key={a.label} type="button" className={a.secondary ? s.secondary : undefined} onClick={() => click(m.id, a)}>
                          {a.label}
                        </button>
                      ),
                    )}
                  </div>
                )
              )}
              {m.hint && <p className={s.hint}>{m.hint}</p>}
              {nudge && m.who === "agent" && m.text.startsWith("Wallet funded") && (
                <div className={s.nudge}>
                  <div>
                    <strong>Make it permanent: add Toll to your AI</strong>
                    <span>Next time Claude, ChatGPT or Cursor pays from this wallet by itself.</span>
                  </div>
                  <button type="button" onClick={openConnector}>Add Toll</button>
                  <button type="button" className={s.x} aria-label="Dismiss" onClick={() => setNudge(false)}>×</button>
                </div>
              )}
            </div>
          );
        })}
        {busy && (
          <div className={`${s.msg} ${s.agent}`} aria-label="The agent is working">
            <p className={`${s.text} ${s.typing}`}><i /><i /><i /></p>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <dialog ref={dialog} className={s.dialog} aria-labelledby="connector-h">
        <div className={s.dialogHead}>
          <h2 id="connector-h">Add Toll to your AI</h2>
          <button type="button" className={s.x} aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <AddToAI />
      </dialog>

      <form className={s.composer} onSubmit={send}>
        <input
          aria-label="Ask the research agent"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={started}
          placeholder={!started ? "Ask something" : last?.actions?.some((a) => a.href) ? "Done. Start a fresh demo to run again." : "The agent is working…"}
        />
        <button type="submit" disabled={started || !input.trim()}>Send</button>
      </form>
    </div>
  );
}
