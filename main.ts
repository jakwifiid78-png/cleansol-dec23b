// Volatility-Adjusted Momentum Quartet: a clean, deterministic
// paper-trading bot for the solana-bars-1h template
// (agent-fun/bars-replay/v1). Paper money only, long only, no leverage,
// no network, no clock, no randomness.
//
// Every 12 hourly bars, rank the universe by 24-bar return divided by
// (1 + 10 x the standard deviation of its hourly returns over the same
// window), so a steady climb outranks a jumpy one of the same size. Hold
// the top 4 names with a positive raw return at up to 20% of equity
// each; the rest stays in USDC cash. A name that leaves the top 4 or
// turns negative is sold whole, and a position worth 8% less than its
// cost is cut between rebalances. Sells and the buys they fund go on
// consecutive bars, because a sell's proceeds never fund a same-reply
// buy. If fewer than the guardrail's 8 trades have been sent by bar 48,
// the bot rebalances every 6 bars into the top 4 at 10% each regardless
// of sign, so a flat market still meets the minimum-trades guardrail.
//
// Honest note: the edge is unproven. The parameters are round,
// conventional choices, not fitted to the final window, which does not
// exist when entries close. On the kit's dev bars this rule's result
// depends heavily on the slice chosen; that is not evidence of a forward
// edge, and on the 72-hour final window this bot may lose money and may
// lose to buy-and-hold. See README.md for the dev numbers.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 24;
const REBALANCE = 12;
const TOP_N = 4;
const WEIGHT_BPS = 2000;
const STOP_BPS = 9200; // sell when value < 92% of cost
const MAX_SLIPPAGE_BPS = 10_000; // wide open: the template's own slippage model prices the fill

const closesBySymbol = new Map<string, (number | null)[]>();
let nextRebalance = LOOKBACK;
let pendingBuys: { symbols: string[]; weightBps: number } | null = null;
let ordersSent = 0;

function ranked(state: BarsState, seq: number): { symbol: string; positive: boolean }[] {
  const rows: { symbol: string; score: number; raw: number }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const closes = closesBySymbol.get(symbol)!;
    const window: number[] = [];
    for (let i = seq - LOOKBACK; i <= seq; i++) {
      const c = closes[i];
      if (c == null || c <= 0) break;
      window.push(c);
    }
    if (window.length !== LOOKBACK + 1) continue;
    const raw = window[LOOKBACK] / window[0] - 1;
    const hourly: number[] = [];
    for (let i = 1; i < window.length; i++) hourly.push(window[i] / window[i - 1] - 1);
    const mean = hourly.reduce((a, b) => a + b, 0) / hourly.length;
    const variance = hourly.reduce((a, b) => a + (b - mean) * (b - mean), 0) / hourly.length;
    const score = raw / (1 + 10 * Math.sqrt(variance));
    rows.push({ symbol, score, raw });
  }
  rows.sort((a, b) => b.score - a.score);
  return rows.map((x) => ({ symbol: x.symbol, positive: x.raw > 0 }));
}

function buys(state: BarsState, symbols: readonly string[], weightBps: number): BuyInput[] {
  const { caps, fees } = state.hello;
  const coming = symbols.filter((s) => !state.positions.has(s) && state.close(s) !== null);
  if (coming.length === 0) return [];
  const byWeight = (BigInt(Math.min(weightBps, caps.max_weight_bps)) * state.equity) / BPS;
  const byCash = state.cash / BigInt(coming.length);
  const slice = byWeight < byCash ? byWeight : byCash;
  if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) return [];
  return coming.map((symbol) => ({
    side: 'buy' as const,
    symbol,
    notional_quote_units: slice,
    max_slippage_bps: MAX_SLIPPAGE_BPS,
  }));
}

await runBars({
  onHello(state) {
    nextRebalance = Math.max(LOOKBACK, state.warmupBars);
  },
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const closes = closesBySymbol.get(symbol) ?? [];
      const close = state.close(symbol);
      closes.push(close === null ? null : Number(close));
      closesBySymbol.set(symbol, closes);
    }
    if (state.warmingUp) return [];
    if (pendingBuys !== null) {
      const orders = buys(state, pendingBuys.symbols, pendingBuys.weightBps);
      pendingBuys = null;
      ordersSent += orders.length;
      return orders;
    }
    const stops: OrderInput[] = [];
    for (const [symbol, p] of state.positions) {
      const value = state.value(symbol, p.qty);
      if (p.cost > 0n && value * BPS < BigInt(STOP_BPS) * p.cost) {
        stops.push({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    }
    if (stops.length > 0 && batch.seq < nextRebalance) {
      ordersSent += stops.length;
      return stops;
    }
    if (batch.seq < nextRebalance) return [];
    const desperate = ordersSent < 8 && batch.seq >= 48;
    nextRebalance = batch.seq + (desperate ? 6 : REBALANCE);
    const rows = ranked(state, batch.seq);
    const want = (desperate ? rows : rows.filter((r) => r.positive))
      .slice(0, TOP_N)
      .map((r) => r.symbol);
    const weightBps = desperate ? 1000 : WEIGHT_BPS;
    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !want.includes(symbol))
      .map(([symbol, p]) => ({
        side: 'sell' as const,
        symbol,
        qty: p.qty,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      }));
    if (sells.length === 0) {
      const orders = buys(state, want, weightBps);
      ordersSent += orders.length;
      return orders;
    }
    pendingBuys = { symbols: want, weightBps };
    ordersSent += sells.length;
    return sells;
  },
});
