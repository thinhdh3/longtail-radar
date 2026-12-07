# LongTail Radar

**Real-time Solana Tokenized Stocks & Long-Tail DEX Liquidity Copilot** — built for the **Solana Long Tail Hackathon (Superteam & CoinGecko API)**.

- **Live Demo:** https://longtail-radar.vercel.app
- **Target Tracks:** AI Agents / Trading Tools & Analytics

## Problem
Tokenized equities (xStocks such as `NVDAx`, `TSLAx`, `AAPLx`) and long-tail SPL tokens trade **24/7 on Solana DEXs**, even when traditional equity markets are closed. Fragmented on-chain liquidity creates unnoticed **on-chain vs. spot spreads** and **hidden slippage traps** where a `$2,500` order suffers `>= 2%` price impact.

## Key Features
- **Live Tokenized Stocks & Long-Tail Pool Radar (`/api/radar`):** Tracks flagship Solana tokenized stocks (`NVDAx`, `TSLAx`, `AAPLx`, plus live `xStock` pool discovery) and trending Solana long-tail pools with real-time spreads, a **0–100 Liquidity Safety Score**, and automated signals (`Spread Opportunity`, `Safe Liquidity`, `Slippage Trap`, `Watch`).
- **Interactive 5m OHLCV Candlestick Charts (`PoolChartModal`):** Live 5-minute candles, volume bars, and 24h buy/sell pressure directly from CoinGecko Onchain API.
- **Live Tool-Calling AI Copilot (`/api/agent/analyze`):** Gemini function-calling across 3 live tools (`get_macro_context`, `get_jupiter_slippage`, `get_pool_metrics`) with transparent **Live Tool Traces**.
- **Dual-Size Slippage Simulator & 1-Click Swap (`/api/quote`, `/api/swap`):** Compares `$100` vs. `$2,500 USDC` price impact via Jupiter Swap V1 and connects directly to **Phantom** or **Solflare** for `VersionedTransaction` signing.

## CoinGecko & Jupiter API Endpoints
- **CoinGecko API v3:** `/simple/price`, `/coins/markets?category=tokenized-stock`, `/onchain/networks/solana/tokens/{mint}/pools`, `/onchain/search/pools`, `/onchain/networks/solana/trending_pools`, `/onchain/networks/solana/pools/{address}`, `/ohlcv/minute?aggregate=5`.
- **Jupiter API:** `/tokens/v2/tag?query=stocks`, `/swap/v1/quote`, `POST /swap/v1/swap`.
