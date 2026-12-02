"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bot,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import CopilotDrawer from "@/components/CopilotDrawer";
import PoolChartModal from "@/components/PoolChartModal";
import SwapButton from "@/components/SwapButton";
import type { RadarAsset, RadarResponse, RadarSignal } from "@/lib/types";

interface QuoteResult {
  outputMint: string;
  smallOrderUsd: number;
  smallImpactPct: number;
  mediumOrderUsd: number;
  mediumImpactPct: number;
  routeLabels: string[];
  isSlippageTrap: boolean;
}

const SIGNAL_STYLES: Record<
  RadarSignal,
  { label: string; className: string }
> = {
  SPREAD_OPPORTUNITY: {
    label: "Spread Opportunity",
    className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  SAFE_LIQUIDITY: {
    label: "Safe Liquidity",
    className: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  SLIPPAGE_TRAP: {
    label: "Slippage Trap",
    className: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  WATCH: {
    label: "Watch",
    className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
};

function formatUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  if (val >= 1) return `$${val.toFixed(2)}`;
  return `$${val.toFixed(5)}`;
}

export default function HomePage() {
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<
    "all" | "tokenized_stock" | "longtail_pool" | "alerts"
  >("all");
  const [selected, setSelected] = useState<RadarAsset | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotAsset, setCopilotAsset] = useState<RadarAsset | null>(null);
  const [chartAsset, setChartAsset] = useState<RadarAsset | null>(null);

  function openCopilot(asset: RadarAsset | null) {
    setCopilotAsset(asset);
    setCopilotOpen(true);
  }

  const loadRadar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/radar");
      const json = (await res.json()) as RadarResponse;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRadar();
  }, [loadRadar]);

  async function runSlippageCheck(asset: RadarAsset) {
    setSelected(asset);
    setQuote(null);
    setQuoteError(null);
    if (!asset.mintAddress) {
      setQuoteError(
        "No Solana mint address available to run a Jupiter quote simulation."
      );
      return;
    }
    setQuoteLoading(true);
    try {
      const res = await fetch(
        `/api/quote?outputMint=${encodeURIComponent(asset.mintAddress)}`
      );
      const json = await res.json();
      if (!res.ok) {
        setQuoteError(json.error || "Failed to fetch live quote from Jupiter.");
      } else {
        setQuote(json as QuoteResult);
      }
    } catch {
      setQuoteError("Network error calling /api/quote.");
    } finally {
      setQuoteLoading(false);
    }
  }

  const filteredAssets = (data?.assets ?? []).filter((item) => {
    if (filter === "tokenized_stock") return item.category === "tokenized_stock";
    if (filter === "longtail_pool") return item.category === "longtail_pool";
    if (filter === "alerts") {
      return (
        item.signal === "SPREAD_OPPORTUNITY" || item.signal === "SLIPPAGE_TRAP"
      );
    }
    return true;
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header + Macro Bar */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-surface-700 pb-6">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
            <Activity className="w-4 h-4" />
            Solana Long Tail Hackathon • CoinGecko + Jupiter
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold mt-1">
            LongTail Radar
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Detect 24/7 Tokenized Stock spreads and thin-liquidity slippage traps
            across Solana DEX pools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {data?.macro && (
            <div className="flex items-center gap-4 bg-surface-900 border border-surface-700 rounded-xl px-4 py-2.5 text-sm">
              <div>
                <span className="text-slate-400 mr-1.5">BTC</span>
                <span className="font-semibold">
                  ${data.macro.btcUsd.toLocaleString("en-US")}
                </span>
                <span
                  className={`ml-1.5 text-xs ${
                    data.macro.btcChange24h >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {data.macro.btcChange24h >= 0 ? "+" : ""}
                  {data.macro.btcChange24h.toFixed(2)}%
                </span>
              </div>
              <div className="h-4 w-px bg-surface-700" />
              <div>
                <span className="text-slate-400 mr-1.5">SOL</span>
                <span className="font-semibold">
                  ${data.macro.solUsd.toFixed(2)}
                </span>
                <span
                  className={`ml-1.5 text-xs ${
                    data.macro.solChange24h >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {data.macro.solChange24h >= 0 ? "+" : ""}
                  {data.macro.solChange24h.toFixed(2)}%
                </span>
              </div>
            </div>
          )}

          <button
            onClick={() => openCopilot(selected)}
            className="inline-flex items-center gap-2 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap"
          >
            <Bot className="w-4 h-4" />
            AI Copilot
          </button>

          <button
            onClick={() => void loadRadar()}
            disabled={loading}
            className="inline-flex items-center gap-2 bg-surface-800 hover:bg-surface-700 border border-surface-700 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </header>

      {data?.warning && (
        <div className="flex items-center gap-2.5 bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{data.warning}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", "All Assets"],
              ["tokenized_stock", "Tokenized Stocks"],
              ["longtail_pool", "Solana Long-Tail Pools"],
              ["alerts", "Alerts & Opportunities"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium border transition ${
                filter === key
                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                  : "bg-surface-900 border-surface-700 text-slate-300 hover:bg-surface-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {data && (
          <div className="text-xs text-slate-400">
            Feed: <strong className="text-slate-200">{data.source}</strong> (
            {data.tier}) • {filteredAssets.length} assets
          </div>
        )}
      </div>

      {/* Main Grid: Radar Table + Slippage/Copilot Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-surface-900 border border-surface-700 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-800/80 text-slate-400 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Asset / Pool</th>
                  <th className="px-4 py-3 whitespace-nowrap">On-chain Price</th>
                  <th className="px-4 py-3">Liquidity</th>
                  <th className="px-4 py-3 whitespace-nowrap">Safety Score</th>
                  <th className="px-4 py-3">Signal</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-800">
                {loading && !data ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-slate-400"
                    >
                      Scanning CoinGecko & Jupiter live feeds...
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map((asset) => {
                    const badge = SIGNAL_STYLES[asset.signal];
                    return (
                      <tr
                        key={asset.id}
                        className="hover:bg-surface-800/40 transition"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-100">
                            {asset.symbol}
                          </div>
                          <div className="text-xs text-slate-400 truncate max-w-[190px]">
                            {asset.name} • {asset.dexName}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono whitespace-nowrap">
                          <div>{formatUsd(asset.onchainPriceUsd)}</div>
                          {asset.spreadPct !== null && (
                            <div
                              className={`text-xs ${
                                asset.spreadPct < 0
                                  ? "text-emerald-400"
                                  : "text-amber-400"
                              }`}
                            >
                              Spread: {asset.spreadPct > 0 ? "+" : ""}
                              {asset.spreadPct.toFixed(2)}%
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono whitespace-nowrap">
                          {formatUsd(asset.reserveUsd)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-semibold">
                            {asset.liquidityScore}
                          </span>
                          <span className="text-slate-500">/100</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => setChartAsset(asset)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-200 hover:text-white bg-surface-800 hover:bg-surface-700 border border-surface-700 rounded-lg px-2.5 py-1.5 transition whitespace-nowrap"
                              title="View 5m OHLCV candlestick chart"
                            >
                              <BarChart3 className="w-3.5 h-3.5" />
                              Chart
                            </button>
                            <button
                              onClick={() => void runSlippageCheck(asset)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg px-2.5 py-1.5 transition whitespace-nowrap"
                            >
                              Simulate
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openCopilot(asset)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg px-2.5 py-1.5 transition whitespace-nowrap"
                              title="Analyze with AI Copilot"
                            >
                              <Bot className="w-3.5 h-3.5" />
                              AI
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Side Panel: Dry-Run Slippage & Swap Execution */}
        <aside className="bg-surface-900 border border-surface-700 rounded-2xl p-5 flex flex-col gap-4 h-fit">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
            <Sparkles className="w-4 h-4" />
            Jupiter Slippage & Risk Inspector
          </div>

          {!selected ? (
            <p className="text-sm text-slate-400 leading-relaxed">
              Click <strong>Simulate</strong> on any row to compare live price
              impact between a <strong>$100 USDC</strong> and{" "}
              <strong>$2,500 USDC</strong> order via Jupiter Swap V1, or click{" "}
              <strong>AI</strong> to launch the live tool-calling Copilot.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-surface-800 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-lg font-bold">{selected.symbol}</div>
                    <div className="text-xs text-slate-400">
                      {selected.name}
                    </div>
                  </div>
                  <button
                    onClick={() => openCopilot(selected)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 rounded-lg px-2.5 py-1.5 transition whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    Ask AI
                  </button>
                </div>
                <p className="text-xs text-slate-300 mt-2 bg-surface-800/70 rounded-lg p-2.5">
                  {selected.signalReason}
                </p>
              </div>

              {quoteLoading && (
                <div className="text-sm text-slate-400">
                  Fetching live execution quotes from Jupiter Swap V1...
                </div>
              )}

              {quoteError && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg p-3">
                  {quoteError}
                </div>
              )}

              {quote && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-surface-800 rounded-xl p-3">
                      <div className="text-xs text-slate-400">$100 Order</div>
                      <div className="text-lg font-mono font-semibold mt-0.5">
                        {quote.smallImpactPct.toFixed(2)}%
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Price impact
                      </div>
                    </div>
                    <div className="bg-surface-800 rounded-xl p-3">
                      <div className="text-xs text-slate-400">$2,500 Order</div>
                      <div
                        className={`text-lg font-mono font-semibold mt-0.5 ${
                          quote.isSlippageTrap
                            ? "text-rose-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {quote.mediumImpactPct.toFixed(2)}%
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Price impact
                      </div>
                    </div>
                  </div>

                  <div
                    className={`flex items-start gap-2 rounded-xl p-3 text-xs border ${
                      quote.isSlippageTrap
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                        : "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                    }`}
                  >
                    {quote.isSlippageTrap ? (
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      {quote.isSlippageTrap
                        ? "Slippage trap warning: a $2,500 order causes >= 2% price impact. Consider splitting into smaller DCA clips."
                        : "Execution depth looks healthy for a $2,500 order via Jupiter routing."}
                    </div>
                  </div>

                  {quote.routeLabels.length > 0 && (
                    <div className="text-xs text-slate-400">
                      DEX Route:{" "}
                      <span className="text-slate-200">
                        {quote.routeLabels.join(" → ")}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <SwapButton
                outputMint={selected.mintAddress}
                symbol={selected.symbol}
              />
            </div>
          )}
        </aside>
      </div>

      <CopilotDrawer
        open={copilotOpen}
        asset={copilotAsset}
        onClose={() => setCopilotOpen(false)}
      />

      <PoolChartModal
        open={Boolean(chartAsset)}
        asset={chartAsset}
        onClose={() => setChartAsset(null)}
        onAskAi={(asset) => openCopilot(asset)}
      />
    </main>
  );
}
