"use client";
// "Add Toll to your AI": setup steps per client, shared by the chat and the wallet dashboard.
import { useState } from "react";
import s from "./connector.module.css";

const cursorLink = (mcp: string) =>
  `cursor://anysphere.cursor-deeplink/mcp/install?name=toll&config=${encodeURIComponent(btoa(JSON.stringify({ url: mcp })))}`;

export function AddToAI({ compact = false }: { compact?: boolean }) {
  const mcp = `${typeof window === "undefined" ? "https://toll-eosin.vercel.app" : window.location.origin}/mcp`;
  const clients = [
    {
      name: "Claude",
      steps: ["Open Settings, then Connectors.", "Choose Add custom connector.", "Paste the connector URL and save."],
      copy: mcp,
      link: { href: "https://claude.ai/settings/connectors", label: "Open Claude connectors" },
    },
    {
      name: "ChatGPT",
      steps: ["Open Settings, then Connectors.", "Choose Create (developer mode may need to be on).", "Paste the connector URL and save."],
      copy: mcp,
      link: { href: "https://chatgpt.com/#settings/Connectors", label: "Open ChatGPT connectors" },
    },
    {
      name: "Cursor",
      steps: ["Click Add to Cursor, or paste the config below into .cursor/mcp.json."],
      copy: `{ "mcpServers": { "toll": { "url": "${mcp}" } } }`,
      link: { href: cursorLink(mcp), label: "Add to Cursor" },
    },
    {
      name: "Claude Code",
      steps: ["Run this command in your terminal."],
      copy: `claude mcp add --transport http toll ${mcp}`,
    },
  ];
  const [tab, setTab] = useState(0);
  const [copied, setCopied] = useState(false);
  const c = clients[tab];

  return (
    <div className={s.box}>
      {!compact && <p className={s.lead}>Add the Toll connector once. Your AI then finds paid sources, pays per request and stays inside your daily cap, without leaving the chat.</p>}
      <div className={s.tabs} role="tablist" aria-label="AI client">
        {clients.map((x, i) => (
          <button key={x.name} type="button" role="tab" aria-selected={tab === i} className={tab === i ? s.tabOn : s.tab} onClick={() => { setTab(i); setCopied(false); }}>
            {x.name}
          </button>
        ))}
      </div>
      <ol className={s.steps}>
        {c.steps.map((st) => <li key={st}>{st}</li>)}
      </ol>
      <div className={s.code}>
        <code>{c.copy}</code>
        <button type="button" className={s.copy} onClick={() => navigator.clipboard.writeText(c.copy).then(() => setCopied(true))}>
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      {c.link && <a className={s.open} href={c.link.href} target="_blank" rel="noopener noreferrer">{c.link.label} ↗</a>}
    </div>
  );
}
