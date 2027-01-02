import pg from "pg";
import { env } from "./config.ts";

const local = /localhost|127\.0\.0\.1/.test(env.databaseUrl);
export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: local ? false : { rejectUnauthorized: false },
  max: 5,
});

// Idempotent schema. Add new columns with ADD COLUMN IF NOT EXISTS, never by editing CREATE TABLE.
export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id               text PRIMARY KEY,
      product          text NOT NULL,
      status           text NOT NULL DEFAULT 'awaiting_payment',
      to_address       jsonb NOT NULL,
      from_address     jsonb NOT NULL,
      content          jsonb NOT NULL,
      price_cents      integer NOT NULL,
      customer_email   text,
      source           text NOT NULL,
      client           text,
      idempotency_key  text UNIQUE,
      stripe_session   text,
      stripe_payment   text,
      operator_note    text,
      events           jsonb NOT NULL DEFAULT '[]',
      created_at       timestamptz NOT NULL DEFAULT now(),
      paid_at          timestamptz,
      mailed_at        timestamptz
    );
    CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status, created_at DESC);
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_provider text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_id text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_status text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_error text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS free_offer boolean NOT NULL DEFAULT false;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS analytics_id text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_number text;
    -- Certified letters: when USPS tracking showed delivery, and USPS's own one-line summary (usps.ts).
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_summary text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_tracking jsonb;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS address_override jsonb;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_opened_at timestamptz;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_opens integer NOT NULL DEFAULT 0;
    -- Every failed USPS address check (and checker error), with PostGrid's raw reason: country, region and codes
    -- only, never the street, name or company (2026-12-14).
    CREATE TABLE IF NOT EXISTS address_failures (
      id           bigserial PRIMARY KEY,
      at           timestamptz NOT NULL DEFAULT now(),
      source       text,
      client       text,
      analytics_id text,
      field        text NOT NULL,
      country      text NOT NULL DEFAULT 'US',
      region       text,
      status       text NOT NULL,
      errors       text,
      shown        text,
      sent_anyway  boolean NOT NULL DEFAULT false
    );
    CREATE INDEX IF NOT EXISTS address_failures_at ON address_failures (at);
    CREATE INDEX IF NOT EXISTS address_failures_visitor ON address_failures (analytics_id, at);
    -- First-order discount already taken off price_cents (price_cents is always what we charge).
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_cents integer NOT NULL DEFAULT 0;
    -- Express delivery (USPS Priority Mail through PostGrid mailingClass "express"); price_cents includes it.
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS express boolean NOT NULL DEFAULT false;
    -- One design to many people (2026-10-05): every recipient is its own order; a group shares batch_id and one checkout.
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS batch_id text;
    -- Hash of the create request, so a reused idempotency key only returns the order to the same request (2026-12-25).
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS request_hash text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS utm text;
    CREATE INDEX IF NOT EXISTS orders_batch_id ON orders (batch_id) WHERE batch_id IS NOT NULL;
    -- Business accounts (2026-12-28, accounts.ts): a login, a monthly plan and a prepaid balance with its ledger.
    CREATE TABLE IF NOT EXISTS accounts (
      id                  text PRIMARY KEY,
      email               text NOT NULL,
      company             text NOT NULL,
      password_hash       text NOT NULL,
      balance_cents       integer NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
      from_address        jsonb,
      stripe_customer     text,
      stripe_subscription text,
      plan_status         text NOT NULL DEFAULT 'none',
      plan_renews_at      timestamptz,
      plan_cancels        boolean NOT NULL DEFAULT false,
      api_key_hash        text,
      api_key_hint        text,
      billing_synced_at   timestamptz,
      created_at          timestamptz NOT NULL DEFAULT now(),
      deleted_at          timestamptz
    );
    CREATE UNIQUE INDEX IF NOT EXISTS accounts_email ON accounts (lower(email));
    CREATE UNIQUE INDEX IF NOT EXISTS accounts_api_key ON accounts (api_key_hash) WHERE api_key_hash IS NOT NULL;
    CREATE TABLE IF NOT EXISTS account_sessions (
      token_hash text PRIMARY KEY,
      account_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_tokens (
      token_hash text PRIMARY KEY,
      account_id text NOT NULL,
      kind       text NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE IF NOT EXISTS wallet_entries (
      id         bigserial PRIMARY KEY,
      account_id text NOT NULL,
      at         timestamptz NOT NULL DEFAULT now(),
      cents      integer NOT NULL,
      kind       text NOT NULL,
      ref        text NOT NULL,
      note       text
    );
    CREATE UNIQUE INDEX IF NOT EXISTS wallet_entries_ref ON wallet_entries (account_id, kind, ref);
    CREATE INDEX IF NOT EXISTS wallet_entries_account ON wallet_entries (account_id, at DESC);
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS account_id text;
    CREATE INDEX IF NOT EXISTS orders_account ON orders (account_id, created_at DESC) WHERE account_id IS NOT NULL;
    -- Orders created while building and testing Sendpaper (2026-10-01..04); hidden from /admin lists and stats.
    UPDATE orders SET is_test = true WHERE id IN ('ord_tbzmm78n5x6k2pnn','ord_p880an9yghhqjq60','ord_sg875bgv28ke739q',
      'ord_d7n76m5f8dxvpfte','ord_b6rb3v37d2s2ybab','ord_3revxzgtj5v6pyrx','ord_fvkdkwgt2p2bs84b','ord_7rwe3j586rrdh0ew','ord_freh6ghvnq7d5766','ord_mw48fbd0ffr7rq91','ord_4ssq5x555c66gw38','ord_am89desh4kg8q5pt','ord_5019dx9zk68p8qeg') AND NOT is_test;
    -- The 2026-10-03 agent-payment test postcard: Ryan chose not to mail it (2026-10-04). Cancelled, not refunded.
    UPDATE orders SET status = 'cancelled' WHERE id = 'ord_5019dx9zk68p8qeg' AND status = 'paid';

    -- One random salt per UTC day for the cookieless visitor hash (kept in the DB so deploys don't reset it; old days are deleted).
    CREATE TABLE IF NOT EXISTS stats_salts (day date PRIMARY KEY, salt text NOT NULL);
    CREATE TABLE IF NOT EXISTS page_views (
      id             bigserial PRIMARY KEY,
      at             timestamptz NOT NULL DEFAULT now(),
      path           text NOT NULL,
      referrer_host  text,
      visitor        text NOT NULL
    );
    CREATE INDEX IF NOT EXISTS page_views_at_idx ON page_views (at);
    ALTER TABLE page_views ADD COLUMN IF NOT EXISTS utm_source text;
    ALTER TABLE page_views ADD COLUMN IF NOT EXISTS utm_campaign text;
    -- Short tracked links (/x/<code>), e.g. in X/Twitter replies and bio. No IPs, same visitor hash as page_views.
    CREATE TABLE IF NOT EXISTS link_clicks (
      id bigserial PRIMARY KEY,
      at timestamptz NOT NULL DEFAULT now(),
      code text NOT NULL,
      visitor text,
      referrer_host text
    );
    CREATE INDEX IF NOT EXISTS link_clicks_at_idx ON link_clicks (at);
    CREATE TABLE IF NOT EXISTS mcp_calls (
      id      bigserial PRIMARY KEY,
      at      timestamptz NOT NULL DEFAULT now(),
      tool    text NOT NULL,
      client  text NOT NULL
    );
    CREATE INDEX IF NOT EXISTS mcp_calls_at_idx ON mcp_calls (at);
    -- Every REST API request and agent (MCP) tool call, first-party (2026-10-05): what was called, whether it worked,
    -- how long it took, which app called, and for failures the error type and field paths (never field values or addresses).
    -- Agent tool calls before this table exist only in mcp_calls (tool + client).
    CREATE TABLE IF NOT EXISTS api_calls (
      id        bigserial PRIMARY KEY,
      at        timestamptz NOT NULL DEFAULT now(),
      channel   text NOT NULL,          -- 'api' or 'mcp'
      endpoint  text NOT NULL,          -- 'POST /v1/postcards' or a tool name such as 'create_postcard'
      status    integer NOT NULL,       -- HTTP status; for MCP 200 = ok, 422 = invalid input, 400 = tool error, 500 = server error
      ok        boolean NOT NULL,
      ms        integer NOT NULL,
      client    text NOT NULL,
      error     text,
      order_id  text
    );
    CREATE INDEX IF NOT EXISTS api_calls_at_idx ON api_calls (at);
    -- Calls carrying X-Sendpaper-Owner: <ADMIN_TOKEN> are Ryan's own tests: kept, hidden from stats, not sent to PostHog.
    ALTER TABLE api_calls ADD COLUMN IF NOT EXISTS owner boolean NOT NULL DEFAULT false;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_to_sendpaper boolean NOT NULL DEFAULT false;

    -- The reviews table (on-site reviews, removed 2026-12-20; Trustpilot replaced them) is no longer created or read.

    CREATE TABLE IF NOT EXISTS images (
      id          text PRIMARY KEY,
      mime        text NOT NULL,
      bytes       bytea NOT NULL,
      created_at  timestamptz NOT NULL DEFAULT now()
    );

    -- Status emails to customers (2026-10-31): one row per email, keyed so a webhook retry never sends twice.
    CREATE TABLE IF NOT EXISTS customer_emails (
      key         text PRIMARY KEY,
      order_id    text NOT NULL,
      kind        text NOT NULL,
      to_email    text NOT NULL,
      resend_id   text,
      error       text,
      sent_at     timestamptz NOT NULL DEFAULT now()
    );

    -- Addresses that unsubscribed from campaign emails (2026-12-10, subscribers.ts). Lower-cased; never deleted.
    CREATE TABLE IF NOT EXISTS email_unsubscribes (
      email       text PRIMARY KEY,
      source      text NOT NULL,
      at          timestamptz NOT NULL DEFAULT now()
    );

    -- Enterprise / volume inquiries from /enterprise and POST /v1/enterprise-inquiries (2026-11-08, enterprise.ts).
    CREATE TABLE IF NOT EXISTS inquiries (
      id          text PRIMARY KEY,
      name        text NOT NULL,
      email       text NOT NULL,
      company     text,
      volume      text NOT NULL,
      kinds       text[] NOT NULL DEFAULT '{}',
      channel     text,
      message     text,
      source      text NOT NULL,
      client      text,
      handled_at  timestamptz,
      created_at  timestamptz NOT NULL DEFAULT now()
    );

    -- Cold outreach (2027-01-01, outreach.ts): mailboxes we send from, campaigns (a sequence of steps), the people in
    -- them, every email sent (its id is the token in the open pixel and tracked links) and what came back.
    CREATE TABLE IF NOT EXISTS outreach_mailboxes (
      email         text PRIMARY KEY,
      name          text NOT NULL,
      daily_limit   integer NOT NULL DEFAULT 25,
      active        boolean NOT NULL DEFAULT true,
      next_at       timestamptz,
      last_error    text,
      last_error_at timestamptz,
      checked_at    timestamptz,
      created_at    timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS outreach_campaigns (
      id         text PRIMARY KEY,
      name       text NOT NULL,
      status     text NOT NULL DEFAULT 'draft',
      steps      jsonb NOT NULL DEFAULT '[]',
      settings   jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS outreach_leads (
      id          bigserial PRIMARY KEY,
      campaign_id text NOT NULL,
      email       text NOT NULL,
      first_name  text,
      last_name   text,
      company     text,
      vars        jsonb NOT NULL DEFAULT '{}',
      status      text NOT NULL DEFAULT 'queued',
      step        integer NOT NULL DEFAULT 0,
      mailbox     text,
      next_at     timestamptz,
      thread_id   text,
      message_id  text,
      errors      integer NOT NULL DEFAULT 0,
      note        text,
      replied_at  timestamptz,
      created_at  timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS outreach_leads_email ON outreach_leads (campaign_id, lower(email));
    CREATE INDEX IF NOT EXISTS outreach_leads_due ON outreach_leads (status, next_at);
    CREATE TABLE IF NOT EXISTS outreach_sends (
      id             text PRIMARY KEY,
      lead_id        bigint NOT NULL,
      campaign_id    text NOT NULL,
      step           integer NOT NULL,
      mailbox        text NOT NULL,
      to_email       text NOT NULL,
      subject        text NOT NULL,
      links          jsonb NOT NULL DEFAULT '[]',
      gmail_id       text,
      thread_id      text,
      message_id     text,
      error          text,
      created_at     timestamptz NOT NULL DEFAULT now(),
      sent_at        timestamptz,
      opens          integer NOT NULL DEFAULT 0,
      first_open_at  timestamptz,
      last_open_at   timestamptz,
      clicks         integer NOT NULL DEFAULT 0,
      first_click_at timestamptz
    );
    CREATE UNIQUE INDEX IF NOT EXISTS outreach_sends_step ON outreach_sends (lead_id, step);
    CREATE INDEX IF NOT EXISTS outreach_sends_thread ON outreach_sends (mailbox, thread_id);
    CREATE INDEX IF NOT EXISTS outreach_sends_sent ON outreach_sends (mailbox, sent_at);
    CREATE TABLE IF NOT EXISTS outreach_replies (
      id          text PRIMARY KEY,
      mailbox     text NOT NULL,
      lead_id     bigint NOT NULL,
      campaign_id text NOT NULL,
      step        integer,
      kind        text NOT NULL,
      from_email  text,
      subject     text,
      snippet     text,
      at          timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS outreach_replies_at ON outreach_replies (at DESC);

    -- "Reset stats" on /admin/stats (2026-10-14): the dashboard counts from "since" instead of deleting any rows.
    -- Small server-side settings, e.g. the Google refresh token for /admin/seo (2026-12-15).
    CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
    -- /admin/seo reads OpenSEO snapshots since 2026-12-20; the old Google sign-in token is no longer used.
    DELETE FROM app_settings WHERE key IN ('gsc_refresh_token', 'gsc_account');
    CREATE TABLE IF NOT EXISTS stats_reset (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), since timestamptz NOT NULL);
    -- The /send page creates orders through /v1 with X-Client: web; before 2026-10-14 they were saved as source 'api'.
    UPDATE orders SET source = 'web' WHERE source = 'api' AND client = 'web';
  `);
}
