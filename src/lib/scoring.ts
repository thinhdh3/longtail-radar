import type { RadarSignal } from "./types";

export function computeSpreadPct(
  onchainPriceUsd: number,
  referencePriceUsd: number | null
): number | null {
  if (!referencePriceUsd || referencePriceUsd <= 0 || onchainPriceUsd <= 0) {
    return null;
  }
  return ((onchainPriceUsd - referencePriceUsd) / referencePriceUsd) * 100;
}

export function computeLiquidityScore(params: {
  reserveUsd: number;
  volume24hUsd: number;
  buys24h: number;
  sells24h: number;
}): number {
  const { reserveUsd, volume24hUsd, buys24h, sells24h } = params;

  // 1. Reserve depth score (0-55 pts)
  let depthScore = 0;
  if (reserveUsd >= 1_000_000) depthScore = 55;
  else if (reserveUsd >= 250_000) depthScore = 44;
  else if (reserveUsd >= 100_000) depthScore = 34;
  else if (reserveUsd >= 35_000) depthScore = 22;
  else if (reserveUsd >= 10_000) depthScore = 10;

  // 2. Volume-to-Reserve turnover health (0-25 pts)
  const turnover = reserveUsd > 0 ? volume24hUsd / reserveUsd : 0;
  let activityScore = 0;
  if (turnover >= 0.25 && turnover <= 6) activityScore = 25;
  else if (turnover > 6) activityScore = 16; // High churn / volatile
  else if (turnover >= 0.05) activityScore = 14;
  else if (volume24hUsd > 5_000) activityScore = 8;

  // 3. Order flow balance (0-20 pts)
  const totalTx = buys24h + sells24h;
  let balanceScore = 10;
  if (totalTx >= 20) {
    const buyRatio = buys24h / totalTx;
    const distanceFromEven = Math.abs(buyRatio - 0.5);
    balanceScore = Math.max(4, Math.round(20 * (1 - distanceFromEven * 1.4)));
  } else if (totalTx === 0) {
    balanceScore = 4;
  }

  return Math.max(0, Math.min(100, depthScore + activityScore + balanceScore));
}

export function classifySignal(params: {
  liquidityScore: number;
  spreadPct: number | null;
  reserveUsd: number;
  slippage2500Pct?: number | null;
}): { signal: RadarSignal; reason: string } {
  const { liquidityScore, spreadPct, reserveUsd, slippage2500Pct } = params;

  if (reserveUsd < 20_000 || (slippage2500Pct != null && slippage2500Pct >= 2.0)) {
    return {
      signal: "SLIPPAGE_TRAP",
      reason:
        slippage2500Pct != null && slippage2500Pct >= 2.0
          ? `$2,500 order triggers ${slippage2500Pct.toFixed(2)}% price impact`
          : `Thin pool liquidity ($${Math.round(reserveUsd).toLocaleString("en-US")})`,
    };
  }

  if (spreadPct !== null && Math.abs(spreadPct) >= 0.6 && liquidityScore >= 55) {
    const direction = spreadPct < 0 ? "below" : "above";
    return {
      signal: "SPREAD_OPPORTUNITY",
      reason: `On-chain price trading ${Math.abs(spreadPct).toFixed(2)}% ${direction} spot reference with ${liquidityScore}/100 liquidity score`,
    };
  }

  if (liquidityScore >= 70) {
    return {
      signal: "SAFE_LIQUIDITY",
      reason: `Deep pool liquidity ($${Math.round(reserveUsd).toLocaleString("en-US")}) with balanced buy/sell order flow`,
    };
  }

  return {
    signal: "WATCH",
    reason: "Moderate liquidity — run a Jupiter slippage simulation before sizing in",
  };
}
