export type AssetCategory = "tokenized_stock" | "longtail_pool";

export type RadarSignal =
  | "SPREAD_OPPORTUNITY"
  | "SAFE_LIQUIDITY"
  | "SLIPPAGE_TRAP"
  | "WATCH";

export interface MacroSnapshot {
  btcUsd: number;
  btcChange24h: number;
  solUsd: number;
  solChange24h: number;
  updatedAt: string;
}

export interface JupiterQuoteSummary {
  usdcAmount: number;
  outAmountRaw: string;
  priceImpactPct: number;
  routeLabels: string[];
  rawQuote?: unknown;
}

export interface RadarAsset {
  id: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  mintAddress: string | null;
  poolAddress: string | null;
  dexName: string | null;
  onchainPriceUsd: number;
  referencePriceUsd: number | null;
  spreadPct: number | null;
  change1hPct: number | null;
  change24hPct: number | null;
  volume24hUsd: number;
  reserveUsd: number;
  buys24h: number;
  sells24h: number;
  liquidityScore: number;
  signal: RadarSignal;
  signalReason: string;
  slippage100Pct?: number | null;
  slippage2500Pct?: number | null;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface RadarResponse {
  source: "live" | "fallback";
  tier: "demo" | "pro" | "keyless";
  macro: MacroSnapshot;
  assets: RadarAsset[];
  updatedAt: string;
  warning?: string;
}
