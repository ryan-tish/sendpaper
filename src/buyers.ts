import { senderKey, type SenderAddress } from "./orders.ts";

// Unique buyers on the admin home page (Ryan, 2026-12-20: "a key stat"), counted over the same paid orders and the same
// windows as revenue. One buyer = one person, matched by email OR return address: an order with both links them, so
// someone who paid once with an email and once without (same address) is still one buyer. A checkout is one payment
// (a group to many people shares batch_id), so "repeat" means paid on two or more separate checkouts.
export type BuyerRow = { paid_at: Date; email: string | null; from_address: SenderAddress; checkout: string };

export type BuyerStats = {
  mtd: number; ytd: number; last30: number; prev30: number; allTime: number; repeat: number; newLast30: number;
  months: Map<string, { buyers: number; newBuyers: number }>;
};

const TZ = "America/New_York";
const monthFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
// "2026-12" in Eastern time, the same months the revenue SQL uses.
export const etMonth = (d: Date) => monthFmt.format(d).slice(0, 7);

export function buyerStats(rows: BuyerRow[], now = new Date()): BuyerStats {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const add = (x: string) => { if (!parent.has(x)) parent.set(x, x); return x; };
  const addrKeys = rows.map((r) => {
    const a = add(`a:${senderKey(r.from_address)}`);
    const email = r.email?.trim().toLowerCase();
    if (email) parent.set(find(add(`e:${email}`)), find(a));
    return a;
  });
  const who = addrKeys.map(find);

  const day = 86_400_000;
  const t = now.getTime();
  const thisMonth = etMonth(now);
  const thisYear = thisMonth.slice(0, 4);
  const first = new Map<string, number>();
  const checkouts = new Map<string, Set<string>>();
  const sets = { mtd: new Set<string>(), ytd: new Set<string>(), last30: new Set<string>(), prev30: new Set<string>() };
  const byMonth = new Map<string, Set<string>>();
  rows.forEach((r, i) => {
    const b = who[i];
    const at = r.paid_at.getTime();
    const m = etMonth(r.paid_at);
    first.set(b, Math.min(first.get(b) ?? Infinity, at));
    (checkouts.get(b) ?? checkouts.set(b, new Set()).get(b)!).add(r.checkout);
    (byMonth.get(m) ?? byMonth.set(m, new Set()).get(m)!).add(b);
    if (m === thisMonth) sets.mtd.add(b);
    if (m.slice(0, 4) === thisYear) sets.ytd.add(b);
    if (at >= t - 30 * day) sets.last30.add(b);
    else if (at >= t - 60 * day) sets.prev30.add(b);
  });
  const months = new Map<string, { buyers: number; newBuyers: number }>();
  const firstMonth = new Map([...first].map(([b, at]) => [b, etMonth(new Date(at))]));
  for (const [m, s] of byMonth) months.set(m, { buyers: s.size, newBuyers: [...s].filter((b) => firstMonth.get(b) === m).length });
  return {
    mtd: sets.mtd.size, ytd: sets.ytd.size, last30: sets.last30.size, prev30: sets.prev30.size,
    allTime: first.size,
    repeat: [...checkouts.values()].filter((s) => s.size > 1).length,
    newLast30: [...first.values()].filter((at) => at >= t - 30 * day).length,
    months,
  };
}
