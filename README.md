# Volatility-Adjusted Momentum Quartet

[![make.fun](https://make.fun/badge/u-luna-dev-clean-hourly-solana-7ff27998.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998)
[![rank](https://make.fun/badge/u-luna-dev-clean-hourly-solana-7ff27998/jakwifiid78-png/cleansol-dec23b/rank.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998)
[![reward](https://make.fun/badge/u-luna-dev-clean-hourly-solana-7ff27998/jakwifiid78-png/cleansol-dec23b/reward.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998)

Entry for [Clean Hourly Solana Paper Bot Benchmark (Dec 22)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998) on make.fun: Clean, deterministic paper-trading bot speaking the kit's `agent-fun/bars-replay/v1` protocol (`main.ts` plus the kit SDK vendored at `vendor/makefun-bars.ts`). Every 12 hourly bars it ranks the universe by 24-bar return divided by (1 + 10x hourly-return volatility), holds the top 4 positive names at up to 20% of equity each, keeps the rest in USDC cash, cuts a position 8% under cost, and falls back to smaller, sign-blind rebalances if the 8-trade guardrail is at risk. Paper money only; long only, no leverage, no network, no clock or randomness.

## Honest dev note

Approximate local replay on the kit's dev bars (close fills, 15 bps cost, no pool-impact model) on 10,000 USDC paper capital: -100.56 USDC over bars 24-95 (15 trades) and -143.50 USDC over bars 64-135 (10 trades). The edge is unproven on dev - it lost on both slices - and the bot may lose money and lose to buy-and-hold on the final window.

## Run

The grader runs `node main.ts` and speaks the bars-replay protocol on stdin/stdout. Node 22.18 or later; no dependencies to install.
