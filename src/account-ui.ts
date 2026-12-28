// The frame every signed-in account page shares: company name, balance, the tab row and one set of styles.
// Tabs render their own content and hand it to accountShell(). Styles use the site's variables (layout.ts), so dark
// mode works without extra rules.
import { BRAND } from "./config.ts";
import { page } from "./layout.ts";
import { esc } from "./render.ts";
import { lettersFor, usd, type Account } from "./accounts.ts";

export const ACCOUNT_TABS = [
  { key: "overview", label: "Overview", href: "/account" },
  { key: "mail", label: "Mail", href: "/account/mail" },
  { key: "history", label: "History", href: "/account/history" },
  { key: "billing", label: "Billing", href: "/account/billing" },
  { key: "settings", label: "Settings", href: "/account/settings" },
] as const;
export type AccountTab = (typeof ACCOUNT_TABS)[number]["key"];

export const ACCOUNT_CSS = `
.ac { padding-block: 28px 0; display: grid; gap: 22px; }
.ac-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; }
.ac-top h1 { font-size: clamp(1.5rem, 3vw, 1.9rem); letter-spacing: -0.025em; margin: 0; }
.ac-top .who { display: grid; gap: 2px; }
.ac-top .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.ac-bal { display: inline-flex; align-items: baseline; gap: 8px; padding: 8px 14px; border: 1px solid var(--rule); border-radius: 999px; background: var(--card); color: var(--ink); text-decoration: none; font-size: .9rem; }
.ac-bal b { font-variant-numeric: tabular-nums; } .ac-bal small { color: var(--soft); }
.ac-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--rule); overflow-x: auto; }
.ac-tabs a { padding: 10px 14px; color: var(--soft); text-decoration: none; font-weight: 500; font-size: .95rem; border-bottom: 2px solid transparent; margin-bottom: -1px; white-space: nowrap; }
.ac-tabs a:hover { color: var(--ink); } .ac-tabs a.on { color: var(--ink); border-bottom-color: var(--green); }
.ac-body { display: grid; gap: 24px; min-width: 0; }
.ac-body h2 { font-size: 1.15rem; letter-spacing: -0.01em; margin: 0; }
.ac-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.ac-stat { border: 1px solid var(--rule); border-radius: 12px; background: var(--card); padding: 16px 18px; display: grid; gap: 4px; }
.ac-stat .k { font: 500 .74rem var(--f-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--soft); }
.ac-stat .v { font-size: 1.6rem; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; line-height: 1.2; }
.ac-stat .s { font-size: .85rem; color: var(--soft); }
.ac-table-wrap { overflow-x: auto; border: 1px solid var(--rule); border-radius: 12px; background: var(--card); }
.ac-table { width: 100%; border-collapse: collapse; font-size: .92rem; }
.ac-table th { text-align: left; font: 500 .74rem var(--f-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--soft); padding: 12px 14px; border-bottom: 1px solid var(--rule); white-space: nowrap; }
.ac-table td { padding: 12px 14px; border-bottom: 1px solid var(--rule); vertical-align: top; }
.ac-table tr:last-child td { border-bottom: 0; }
.ac-table td.num, .ac-table th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ac-table a { color: var(--ink); font-weight: 600; text-decoration: none; } .ac-table a:hover { color: var(--green); }
.ac-pill { display: inline-block; font: 500 .74rem var(--f-mono); padding: 3px 9px; border-radius: 999px; background: var(--grey); color: var(--soft); white-space: nowrap; }
.ac-pill.review { background: var(--warn-bg); color: var(--warn); } .ac-pill.printing { background: var(--green-soft); color: var(--green); }
.ac-pill.mailed, .ac-pill.delivered { background: var(--ok-bg); color: var(--ok); } .ac-pill.bad { color: var(--bad); }
.ac-empty { border: 1px dashed var(--rule); border-radius: 12px; padding: 28px 20px; text-align: center; color: var(--soft); display: grid; gap: 10px; justify-items: center; }
.ac-form { display: grid; gap: 14px; max-width: 460px; }
.ac-form label { display: grid; gap: 6px; font-weight: 600; font-size: .92rem; }
.ac-form input, .ac-form select { font: inherit; font-size: 16px; padding: 11px 13px; border: 1px solid var(--rule); border-radius: 10px; background: var(--card); color: var(--ink); width: 100%; }
.ac-form .hint { font-weight: 400; color: var(--soft); font-size: .85rem; }
.ac-form .row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ac-msg { border: 1px solid var(--green-line); background: var(--green-soft); border-radius: 10px; padding: 12px 14px; font-size: .93rem; }
.ac-msg.err { border-color: var(--bad); background: none; color: var(--bad); }
.ac-auth { max-width: 460px; margin-inline: auto; padding-block: 56px 0; display: grid; gap: 22px; }
.ac-auth h1 { font-size: clamp(1.7rem, 3.4vw, 2.1rem); letter-spacing: -0.025em; }
.ac-linkbtn { font: inherit; color: var(--soft); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
@media (max-width: 560px) { .ac-form .row { grid-template-columns: 1fr; } }`;

// `flash` is a one-line confirmation or error shown above the tab's content (already plain text; it is escaped here).
export function accountShell(a: Account, tab: AccountTab, body: string, opts: { title?: string; flash?: string; error?: string } = {}) {
  const label = ACCOUNT_TABS.find((t) => t.key === tab)!.label;
  return page(
    `${opts.title ?? label} · ${a.company} — ${BRAND}`,
    `<style>${ACCOUNT_CSS}</style>
    <div class="ac">
      <div class="ac-top">
        <div class="who"><span class="eyebrow">${esc(BRAND)} ${esc(a.plan_status === "active" ? "Business" : "account")}</span><h1>${esc(a.company)}</h1></div>
        <div class="acts">
          <a class="ac-bal" href="/account/billing" title="Your prepaid balance"><small>Balance</small><b>${usd(a.balance_cents)}</b><small>${lettersFor(a.balance_cents)} ${lettersFor(a.balance_cents) === 1 ? "letter" : "letters"}</small></a>
          <a class="btn green" href="/account/send">Send mail</a>
        </div>
      </div>
      <nav class="ac-tabs" aria-label="Account">${ACCOUNT_TABS.map((t) => `<a href="${t.href}"${t.key === tab ? ' class="on" aria-current="page"' : ""}>${t.label}</a>`).join("")}</nav>
      ${opts.flash ? `<div class="ac-msg" role="status">${esc(opts.flash)}</div>` : ""}${opts.error ? `<div class="ac-msg err" role="alert">${esc(opts.error)}</div>` : ""}
      <div class="ac-body">${body}</div>
    </div>`,
    { noindex: true },
  );
}

// Signed-out pages (sign in, create account, reset password): one narrow column.
export function authPage(title: string, body: string) {
  return page(`${title} — ${BRAND}`, `<style>${ACCOUNT_CSS}</style><div class="ac-auth">${body}</div>`, { noindex: true });
}
