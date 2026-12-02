import { NextResponse } from "next/server";
import fallbackSnapshot from "@/data/fallback-snapshot.json";
import {
  getCoinGeckoConfig,
  getMacroPrices,
  getSolanaTrendingPools,
  getTokenizedStocksMarkets,
} from "@/lib/coingecko";
import { getTokenizedStockMints } from "@/lib/jupiter";
import {
  classifySignal,
  computeLiquidityScore,
  computeSpreadPct,
} from "@/lib/scoring";
import type { RadarAsset, RadarResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const { tier } = getCoinGeckoConfig();

  try {
    const [macroRes, stocksMarketRes, trendingPoolsRes, jupStocksRes] =
      await Promise.allSettled([
        getMacroPrices(),
        getTokenizedStocksMarkets(),
        getSolanaTrendingPools(),
        getTokenizedStockMints(),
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

    const assets: RadarAsset[] = [];

    // 1. Tokenized Stocks on Solana from Jupiter Tokens V2 + CoinGecko Reference Price
    if (jupStocksRes.status === "fulfilled") {
      for (const stock of jupStocksRes.value.slice(0, 12)) {
        const onchainPrice = Number(stock.usdPrice ?? 0);
        const reserveUsd = Number(stock.liquidity ?? 0);
        if (onchainPrice <= 0) continue;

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

        assets.push({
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

    // 2. Trending Long-Tail Pools on Solana from CoinGecko Onchain API
    if (trendingPoolsRes.status === "fulfilled") {
      const includedMap = new Map<
        string,
        { address?: string; symbol?: string; name?: string }
      >();
      for (const item of trendingPoolsRes.value.included ?? []) {
        includedMap.set(item.id, item.attributes ?? {});
      }

      for (const pool of trendingPoolsRes.value.data.slice(0, 15)) {
        const attrs = pool.attributes;
        const baseId = pool.relationships?.base_token?.data?.id ?? "";
        const dexId = pool.relationships?.dex?.data?.id ?? "";
        const baseMeta = includedMap.get(baseId);
        const dexMeta = includedMap.get(dexId);

        const onchainPriceUsd = Number(attrs.base_token_price_usd ?? 0);
        const reserveUsd = Number(attrs.reserve_in_usd ?? 0);
        const volume24hUsd = Number(attrs.volume_usd?.h24 ?? 0);
        const buys24h = attrs.transactions?.h24?.buys ?? 0;
        const sells24h = attrs.transactions?.h24?.sells ?? 0;
        const change1hPct = attrs.price_change_percentage?.h1
          ? Number(attrs.price_change_percentage.h1)
          : null;
        const change24hPct = attrs.price_change_percentage?.h24
          ? Number(attrs.price_change_percentage.h24)
          : null;

        const liquidityScore = computeLiquidityScore({
          reserveUsd,
          volume24hUsd,
          buys24h,
          sells24h,
        });
        const { signal, reason } = classifySignal({
          liquidityScore,
          spreadPct: null,
          reserveUsd,
        });

        assets.push({
          id: `pool-${attrs.address}`,
          symbol: baseMeta?.symbol || attrs.name.split("/")[0]?.trim() || "TOKEN",
          name: attrs.name,
          category: "longtail_pool",
          mintAddress: baseMeta?.address ?? null,
          poolAddress: attrs.address,
          dexName: dexMeta?.name ?? dexId ?? "Solana DEX",
          onchainPriceUsd,
          referencePriceUsd: null,
          spreadPct: null,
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
