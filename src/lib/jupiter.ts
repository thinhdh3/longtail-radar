import { withTtlCache } from "./cache";
import type { JupiterQuoteSummary } from "./types";

const JUPITER_BASE_URL = "https://api.jup.ag";

// Solana Mainnet USDC Mint (6 decimals)
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SOL_MINT = "So11111111111111111111111111111111111111112";

function getJupiterHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/json",
  };
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

export interface JupiterStockToken {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  usdPrice?: number;
  liquidity?: number;
  mcap?: number;
}

export async function getTokenizedStockMints(): Promise<JupiterStockToken[]> {
  return withTtlCache("jup:tokens:stocks", 120_000, async () => {
    const url = `${JUPITER_BASE_URL}/tokens/v2/tag?query=stocks`;
    const res = await fetch(url, { headers: getJupiterHeaders() });
    if (!res.ok) {
      throw new Error(`Jupiter Tokens API HTTP ${res.status}`);
    }
    const data = (await res.json()) as JupiterStockToken[];
    return Array.isArray(data) ? data : [];
  });
}

interface RawJupiterQuote {
  outAmount: string;
  priceImpactPct: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

export async function getSwapQuote(
  outputMint: string,
  usdcAmount: number,
  slippageBps = 50
): Promise<JupiterQuoteSummary> {
  const atomicAmount = Math.max(1, Math.round(usdcAmount * 1_000_000));
  const cacheKey = `jup:quote:${outputMint}:${atomicAmount}:${slippageBps}`;

  return withTtlCache(cacheKey, 12_000, async () => {
    const params = new URLSearchParams({
      inputMint: USDC_MINT,
      outputMint,
      amount: String(atomicAmount),
      slippageBps: String(slippageBps),
      restrictIntermediateTokens: "true",
      instructionVersion: "V2",
    });

    const url = `${JUPITER_BASE_URL}/swap/v1/quote?${params.toString()}`;
    const res = await fetch(url, { headers: getJupiterHeaders() });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Jupiter Quote HTTP ${res.status}: ${text.slice(0, 160)}`);
    }

    const raw = (await res.json()) as RawJupiterQuote;
    const routeLabels = Array.from(
      new Set(
        (raw.routePlan ?? [])
          .map((step) => step.swapInfo?.label)
          .filter((label): label is string => Boolean(label))
      )
    );

    return {
      usdcAmount,
      outAmountRaw: raw.outAmount,
      priceImpactPct: Number(raw.priceImpactPct || 0) * 100,
      routeLabels,
      rawQuote: raw,
    };
  });
}

export async function getSlippageComparison(outputMint: string): Promise<{
  small: JupiterQuoteSummary;
  medium: JupiterQuoteSummary;
  isSlippageTrap: boolean;
}> {
  const [small, medium] = await Promise.all([
    getSwapQuote(outputMint, 100),
    getSwapQuote(outputMint, 2500),
  ]);

  return {
    small,
    medium,
    isSlippageTrap: medium.priceImpactPct >= 2.0,
  };
}

export async function buildSwapTransaction(
  quoteResponse: unknown,
  userPublicKey: string
): Promise<{ swapTransaction: string }> {
  const res = await fetch(`${JUPITER_BASE_URL}/swap/v1/swap`, {
    method: "POST",
    headers: {
      ...getJupiterHeaders(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      quoteResponse,
      userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Jupiter Swap HTTP ${res.status}: ${text.slice(0, 160)}`);
  }

  return res.json() as Promise<{ swapTransaction: string }>;
}
