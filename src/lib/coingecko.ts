import { withTtlCache } from "./cache";
import type { MacroSnapshot, OhlcvCandle } from "./types";

export type CoinGeckoTier = "pro" | "demo" | "keyless";

export function getCoinGeckoConfig(): {
  tier: CoinGeckoTier;
  baseUrl: string;
  onchainBaseUrl: string;
  headers: Record<string, string>;
} {
  const apiKey = process.env.COINGECKO_API_KEY?.trim() || "";
  const requestedTier = (process.env.COINGECKO_TIER || "demo").toLowerCase();

  if (apiKey && requestedTier === "pro") {
    return {
      tier: "pro",
      baseUrl: "https://pro-api.coingecko.com/api/v3",
      onchainBaseUrl: "https://pro-api.coingecko.com/api/v3/onchain",
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": apiKey,
      },
    };
  }

  if (apiKey) {
    return {
      tier: "demo",
      baseUrl: "https://api.coingecko.com/api/v3",
      onchainBaseUrl: "https://api.coingecko.com/api/v3/onchain",
      headers: {
        accept: "application/json",
        "x-cg-demo-api-key": apiKey,
      },
    };
  }

  // Keyless public fallback (CoinGecko v3 + GeckoTerminal v2)
  return {
    tier: "keyless",
    baseUrl: "https://api.coingecko.com/api/v3",
    onchainBaseUrl: "https://api.geckoterminal.com/api/v2",
    headers: {
      accept: "application/json",
    },
  };
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, {
    headers,
    next: { revalidate: 30 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`CoinGecko HTTP ${res.status}: ${body.slice(0, 180)}`);
  }
  return res.json() as Promise<T>;
}

export async function getMacroPrices(): Promise<MacroSnapshot> {
  const { baseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache("cg:macro", 45_000, async () => {
    const url = `${baseUrl}/simple/price?ids=bitcoin,solana&vs_currencies=usd&include_24hr_change=true`;
    const data = await fetchJson<{
      bitcoin?: { usd?: number; usd_24h_change?: number };
      solana?: { usd?: number; usd_24h_change?: number };
    }>(url, headers);

    return {
      btcUsd: data.bitcoin?.usd ?? 0,
      btcChange24h: data.bitcoin?.usd_24h_change ?? 0,
      solUsd: data.solana?.usd ?? 0,
      solChange24h: data.solana?.usd_24h_change ?? 0,
      updatedAt: new Date().toISOString(),
    };
  });
}

export interface CoinMarketItem {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  market_cap: number;
  total_volume: number;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h?: number | null;
}

export async function getTokenizedStocksMarkets(): Promise<CoinMarketItem[]> {
  const { baseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache("cg:tokenized-stocks", 60_000, async () => {
    const primaryUrl = `${baseUrl}/coins/markets?vs_currency=usd&category=tokenized-stock&order=volume_desc&per_page=30&page=1&price_change_percentage=1h,24h`;
    const primary = await fetchJson<CoinMarketItem[]>(primaryUrl, headers).catch(
      () => []
    );
    if (primary.length > 0) return primary;

    const altUrl = `${baseUrl}/coins/markets?vs_currency=usd&category=xstocks-ecosystem&order=volume_desc&per_page=30&page=1&price_change_percentage=1h,24h`;
    return fetchJson<CoinMarketItem[]>(altUrl, headers).catch(() => []);
  });
}

export interface RawOnchainPool {
  id: string;
  attributes: {
    address: string;
    name: string;
    base_token_price_usd?: string | null;
    quote_token_price_usd?: string | null;
    reserve_in_usd?: string | null;
    volume_usd?: { h24?: string | null; h1?: string | null };
    price_change_percentage?: { h1?: string | null; h24?: string | null };
    transactions?: {
      h24?: { buys?: number; sells?: number };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

export interface OnchainPoolsPayload {
  data: RawOnchainPool[];
  included?: Array<{
    id: string;
    type: string;
    attributes?: {
      address?: string;
      symbol?: string;
      name?: string;
      coingecko_coin_id?: string | null;
    };
  }>;
}

export async function getSolanaTrendingPools(): Promise<OnchainPoolsPayload> {
  const { onchainBaseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache("cg:solana:trending-pools", 45_000, async () => {
    const url = `${onchainBaseUrl}/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=24h`;
    return fetchJson<OnchainPoolsPayload>(url, headers);
  });
}

export async function searchSolanaPools(
  query: string
): Promise<OnchainPoolsPayload> {
  const { onchainBaseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache(`cg:solana:search:${query.toLowerCase()}`, 60_000, async () => {
    const url = `${onchainBaseUrl}/search/pools?query=${encodeURIComponent(query)}&network=solana&include=base_token,quote_token,dex&page=1`;
    return fetchJson<OnchainPoolsPayload>(url, headers);
  });
}

export async function getSolanaTokenTopPools(
  tokenMint: string
): Promise<OnchainPoolsPayload> {
  const { onchainBaseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache(`cg:solana:token-pools:${tokenMint}`, 60_000, async () => {
    const url = `${onchainBaseUrl}/networks/solana/tokens/${encodeURIComponent(tokenMint)}/pools?include=base_token,quote_token,dex&page=1`;
    return fetchJson<OnchainPoolsPayload>(url, headers);
  });
}

export async function getSolanaPoolDetail(poolAddress: string): Promise<unknown> {
  const { onchainBaseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache(`cg:solana:pool:${poolAddress}`, 30_000, async () => {
    const url = `${onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token,dex`;
    return fetchJson(url, headers);
  });
}

export async function getSolanaPoolOhlcv(poolAddress: string): Promise<OhlcvCandle[]> {
  const { onchainBaseUrl, headers } = getCoinGeckoConfig();
  return withTtlCache(`cg:solana:ohlcv:${poolAddress}`, 30_000, async () => {
    const url = `${onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/minute?aggregate=5&limit=60&currency=usd`;
    const payload = await fetchJson<{
      data?: { attributes?: { ohlcv_list?: number[][] } };
    }>(url, headers);

    const rows = payload.data?.attributes?.ohlcv_list ?? [];
    return rows
      .map(([timestamp, open, high, low, close, volume]) => ({
        timestamp,
        open,
        high,
        low,
        close,
        volume,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
  });
}
