import { NextResponse } from "next/server";
import fallbackSnapshot from "@/data/fallback-snapshot.json";
import {
  getCoinGeckoConfig,
  getMacroPrices,
  getSolanaTokenTopPools,
  getSolanaTrendingPools,
  getTokenizedStocksMarkets,
  searchSolanaPools,
  type OnchainPoolsPayload,
} from "@/lib/coingecko";
import { getTokenizedStockMints } from "@/lib/jupiter";
import {
  classifySignal,
  computeLiquidityScore,
  computeSpreadPct,
} from "@/lib/scoring";
import type { AssetCategory, RadarAsset, RadarResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

// Verified Solana xStocks SPL mints (NVIDIA, Tesla, Apple)
const FEATURED_SOLANA_STOCK_MINTS = [
  {
    symbol: "NVDAx",
    name: "NVIDIA xStock",
    mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
  },
  {
    symbol: "TSLAx",
    name: "Tesla xStock",
    mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB",
  },
  {
    symbol: "AAPLx",
    name: "Apple xStock",
    mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
  },
];

const STOCK_SYMBOL_PATTERN =
  /^(NVDAx|TSLAx|AAPLx|SPYx|QQQx|AMZNx|GOOGLx|METAx|MSFTx|COINx|MSTRx|CRCLx|BRK\.Bx|MCDx|HOODx|PLTRx|NFLXx|INTCx|ORCLx|JPMx|GLDx|SLVx)$/i;

function isTokenizedStockMeta(symbol: string, name: string): boolean {
  if (STOCK_SYMBOL_PATTERN.test(symbol.trim())) return true;
  if (/xstock|tokenized stock|tokenized etf|bstocks|ondo/i.test(name)) {
    return true;
  }
  return false;
}

function mapOnchainPayloadToAssets(
  payload: OnchainPoolsPayload,
  defaultCategory: AssetCategory,
  referenceBySymbol: Map<string, number>,
  limit: number,
  requireStockMatch = false
): RadarAsset[] {
  const includedMap = new Map<
    string,
    { address?: string; symbol?: string; name?: string }
  >();
  for (const item of payload.included ?? []) {
    includedMap.set(item.id, item.attributes ?? {});
  }

  const results: RadarAsset[] = [];

  for (const pool of payload.data) {
    if (results.length >= limit) break;

    const attrs = pool.attributes;
    const baseId = pool.relationships?.base_token?.data?.id ?? "";
    const dexId = pool.relationships?.dex?.data?.id ?? "";
    const baseMeta = includedMap.get(baseId);
    const dexMeta = includedMap.get(dexId);

    const symbol =
      baseMeta?.symbol || attrs.name.split("/")[0]?.trim() || "TOKEN";
    const fullName = baseMeta?.name || attrs.name;

    if (requireStockMatch && !isTokenizedStockMeta(symbol, fullName)) {
      continue;
    }

    const onchainPriceUsd = Number(attrs.base_token_price_usd ?? 0);
    const reserveUsd = Number(attrs.reserve_in_usd ?? 0);
    if (onchainPriceUsd <= 0) continue;

    const volume24hUsd = Number(attrs.volume_usd?.h24 ?? 0);
    const buys24h = attrs.transactions?.h24?.buys ?? 0;
    const sells24h = attrs.transactions?.h24?.sells ?? 0;
    const change1hPct = attrs.price_change_percentage?.h1
      ? Number(attrs.price_change_percentage.h1)
      : null;
    const change24hPct = attrs.price_change_percentage?.h24
      ? Number(attrs.price_change_percentage.h24)
      : null;

    const category: AssetCategory =
      defaultCategory === "tokenized_stock" ||
      isTokenizedStockMeta(symbol, fullName)
        ? "tokenized_stock"
        : "longtail_pool";

    const cleanSym = symbol.toLowerCase();
    const refPrice =
      category === "tokenized_stock"
        ? (referenceBySymbol.get(cleanSym) ??
          referenceBySymbol.get(cleanSym.replace(/x$/, "")) ??
          null)
        : null;

    const spreadPct = computeSpreadPct(onchainPriceUsd, refPrice);
    const liquidityScore = computeLiquidityScore({
      reserveUsd,
      volume24hUsd,
      buys24h,
      sells24h,
    });
    const { signal, reason } = classifySignal({
      liquidityScore,
      spreadPct,
      reserveUsd,
    });

    results.push({
      id: `${category === "tokenized_stock" ? "stock-pool" : "pool"}-${attrs.address}`,
      symbol,
      name: attrs.name,
      category,
      mintAddress: baseMeta?.address ?? null,
      poolAddress: attrs.address,
      dexName: dexMeta?.name ?? dexId ?? "Solana DEX",
      onchainPriceUsd,
      referencePriceUsd: refPrice,
      spreadPct,
      change1hPct,
      change24hPct,
      volume24hUsd,
      reserveUsd,
      buys24h,
      sells24h,
      liquidityScore,
      signal,
      signalReason: reason,
    });
  }

  return results;
}

export async function GET() {
  const { tier } = getCoinGeckoConfig();

  try {
    const [
      macroRes,
      stocksMarketRes,
      trendingPoolsRes,
      jupStocksRes,
      searchXStockRes,
      ...featuredStockPoolsRes
    ] = await Promise.allSettled([
      getMacroPrices(),
      getTokenizedStocksMarkets(),
      getSolanaTrendingPools(),
      getTokenizedStockMints(),
      searchSolanaPools("xStock"),
      ...FEATURED_SOLANA_STOCK_MINTS.map((s) => getSolanaTokenTopPools(s.mint)),
    ]);

    const macro =
      macroRes.status === "fulfilled"
        ? macroRes.value
        : (fallbackSnapshot.macro as RadarResponse["macro"]);

    const referenceBySymbol = new Map<string, number>();
    if (stocksMarketRes.status === "fulfilled") {
      for (const coin of stocksMarketRes.value) {
        referenceBySymbol.set(coin.symbol.toLowerCase(), coin.current_price);
      }
    }

    const seenKeys = new Set<string>();
    const assets: RadarAsset[] = [];

    const pushUnique = (item: RadarAsset) => {
      const key =
        item.poolAddress?.toLowerCase() ||
        `${item.category}:${item.symbol.toLowerCase()}:${item.mintAddress || ""}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      assets.push(item);
    };

    // 1. Featured Solana Tokenized Stocks (NVDAx, TSLAx, AAPLx) via CoinGecko Onchain Token Pools
    featuredStockPoolsRes.forEach((res, idx) => {
      if (res.status !== "fulfilled") return;
      const featured = FEATURED_SOLANA_STOCK_MINTS[idx];
      const mapped = mapOnchainPayloadToAssets(
        res.value,
        "tokenized_stock",
        referenceBySymbol,
        1
      );
      for (const item of mapped) {
        pushUnique({
          ...item,
          symbol: item.symbol || featured.symbol,
          mintAddress: item.mintAddress || featured.mint,
        });
      }
    });

    // 2. Live Solana Tokenized Stock Pools via CoinGecko Onchain Search ("xStock")
    if (searchXStockRes.status === "fulfilled") {
      const mapped = mapOnchainPayloadToAssets(
        searchXStockRes.value,
        "tokenized_stock",
        referenceBySymbol,
        10,
        true
      );
      for (const item of mapped) {
        pushUnique(item);
      }
    }

    // 3. Optional Jupiter Tokens V2 ("stocks" tag) when JUPITER_API_KEY is available
    if (jupStocksRes.status === "fulfilled") {
      for (const stock of jupStocksRes.value.slice(0, 10)) {
        const onchainPrice = Number(stock.usdPrice ?? 0);
        const reserveUsd = Number(stock.liquidity ?? 0);
        if (onchainPrice <= 0) continue;

        // Skip if we already have a richer CoinGecko pool entry for this symbol
        if (
          assets.some(
            (a) =>
              a.category === "tokenized_stock" &&
              a.symbol.toLowerCase() === stock.symbol.toLowerCase()
          )
        ) {
          continue;
        }

        const cleanSym = stock.symbol.toLowerCase().replace(/x$/, "");
        const refPrice =
          referenceBySymbol.get(stock.symbol.toLowerCase()) ??
          referenceBySymbol.get(cleanSym) ??
          null;

        const spreadPct = computeSpreadPct(onchainPrice, refPrice);
        const liquidityScore = computeLiquidityScore({
          reserveUsd,
          volume24hUsd: reserveUsd * 0.4,
          buys24h: 100,
          sells24h: 100,
        });
        const { signal, reason } = classifySignal({
          liquidityScore,
          spreadPct,
          reserveUsd,
        });

        pushUnique({
          id: `stock-${stock.id}`,
          symbol: stock.symbol,
          name: stock.name,
          category: "tokenized_stock",
          mintAddress: stock.id,
          poolAddress: null,
          dexName: "Solana / Jupiter",
          onchainPriceUsd: onchainPrice,
          referencePriceUsd: refPrice,
          spreadPct,
          change1hPct: null,
          change24hPct: null,
          volume24hUsd: 0,
          reserveUsd,
          buys24h: 0,
          sells24h: 0,
          liquidityScore,
          signal,
          signalReason: reason,
        });
      }
    }

    // 4. Trending Long-Tail Pools on Solana from CoinGecko Onchain API
    if (trendingPoolsRes.status === "fulfilled") {
      const mapped = mapOnchainPayloadToAssets(
        trendingPoolsRes.value,
        "longtail_pool",
        referenceBySymbol,
        15
      );
      for (const item of mapped) {
        pushUnique(item);
      }
    }

    if (assets.length === 0) {
      return NextResponse.json(fallbackSnapshot as RadarResponse);
    }

    const payload: RadarResponse = {
      source: "live",
      tier,
      macro,
      assets,
      updatedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json({
      ...(fallbackSnapshot as RadarResponse),
      warning:
        error instanceof Error
          ? `Fallback mode: ${error.message}`
          : "Fallback mode active",
    });
  }
}
