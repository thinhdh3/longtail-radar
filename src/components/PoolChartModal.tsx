"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Bot,
  Loader2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import type { OhlcvCandle, RadarAsset } from "@/lib/types";

interface PoolChartModalProps {
  open: boolean;
  asset: RadarAsset | null;
  onClose: () => void;
  onAskAi: (asset: RadarAsset) => void;
}

function formatPrice(val: number): string {
  if (val >= 1000) return `$${val.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(3)}`;
  if (val >= 0.01) return `$${val.toFixed(5)}`;
  return `$${val.toFixed(7)}`;
}

function formatTime(tsSeconds: number): string {
  const date = new Date(tsSeconds * 1000);
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PoolChartModal({
  open,
  asset,
  onClose,
  onAskAi,
}: PoolChartModalProps) {
  const [candles, setCandles] = useState<OhlcvCandle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !asset) return;
    setCandles([]);
    setError(null);
    setHoveredIdx(null);

    if (!asset.poolAddress) {
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch(`/api/pool/${encodeURIComponent(asset.poolAddress)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Không thể tải dữ liệu nến OHLCV.");
        }
        return json as { candles?: OhlcvCandle[] };
      })
      .then((json) => {
        if (!cancelled) {
          setCandles(json.candles ?? []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Lỗi tải biểu đồ OHLCV."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, asset]);

  const chartStats = useMemo(() => {
    if (candles.length === 0) return null;
    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVol = 0;

    for (const c of candles) {
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
    }

    const priceRange = maxPrice - minPrice || maxPrice * 0.01 || 1;
    const first = candles[0];
    const last = candles[candles.length - 1];
    const periodChangePct =
      first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0;

    return {
      minPrice,
      maxPrice,
      priceRange,
      maxVol: maxVol || 1,
      periodChangePct,
      last,
    };
  }, [candles]);

  if (!open || !asset) return null;

  const totalTx = asset.buys24h + asset.sells24h;
  const buyPct = totalTx > 0 ? Math.round((asset.buys24h / totalTx) * 100) : 50;
  const sellPct = 100 - buyPct;

  const activeCandle =
    hoveredIdx !== null && candles[hoveredIdx]
      ? candles[hoveredIdx]
      : chartStats?.last ?? null;

  const svgWidth = 760;
  const svgHeight = 300;
  const padLeft = 14;
  const padRight = 82;
  const padTop = 16;
  const priceHeight = 205;
  const volTop = 232;
  const volHeight = 52;
  const plotWidth = svgWidth - padLeft - padRight;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl bg-surface-900 border border-surface-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-surface-700">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-100">
                {asset.symbol}
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-md bg-surface-800 border border-surface-700 text-slate-300">
                {asset.dexName || "Solana DEX"}
              </span>
              {chartStats && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    chartStats.periodChangePct >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {chartStats.periodChangePct >= 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  {chartStats.periodChangePct >= 0 ? "+" : ""}
                  {chartStats.periodChangePct.toFixed(2)}% (5m window)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{asset.name}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onClose();
                onAskAi(asset);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 rounded-lg px-3 py-1.5 transition"
            >
              <Bot className="w-3.5 h-3.5" />
              Phân tích bằng AI
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-surface-800 transition"
              aria-label="Đóng biểu đồ"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Quick Stats + Buy/Sell Pressure */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-surface-950 border border-surface-800 rounded-xl p-3">
              <div className="text-xs text-slate-400">Giá On-chain</div>
              <div className="text-base font-mono font-semibold mt-0.5">
                {formatPrice(asset.onchainPriceUsd)}
              </div>
            </div>
            <div className="bg-surface-950 border border-surface-800 rounded-xl p-3">
              <div className="text-xs text-slate-400">Thanh khoản Pool</div>
              <div className="text-base font-mono font-semibold mt-0.5">
                ${Math.round(asset.reserveUsd).toLocaleString("en-US")}
              </div>
            </div>
            <div className="bg-surface-950 border border-surface-800 rounded-xl p-3">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                <span>Áp lực Mua / Bán 24h</span>
                <span className="font-mono text-slate-200">
                  {totalTx > 0 ? `${buyPct}% / ${sellPct}%` : "N/A"}
                </span>
              </div>
              <div className="h-2 rounded-full bg-rose-500/40 overflow-hidden flex">
                <div
                  className="bg-emerald-400 h-full transition-all"
                  style={{ width: `${buyPct}%` }}
                />
              </div>
              {totalTx > 0 && (
                <div className="flex justify-between text-[11px] text-slate-400 mt-1 font-mono">
                  <span>{asset.buys24h} buys</span>
                  <span>{asset.sells24h} sells</span>
                </div>
              )}
            </div>
          </div>

          {/* Chart Canvas */}
          <div className="bg-surface-950 border border-surface-800 rounded-2xl p-4">
            {!asset.poolAddress ? (
              <div className="py-12 text-center space-y-2">
                <Activity className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-sm text-slate-300">
                  Tài sản này được định tuyến tổng hợp qua nhiều pool trên
                  Jupiter nên chưa gắn 1 địa chỉ pool cố định để vẽ nến OHLCV.
                </p>
                <p className="text-xs text-slate-400">
                  Hãy bấm <strong>Phân tích bằng AI</strong> hoặc{" "}
                  <strong>Mô phỏng</strong> để kiểm tra trượt giá thực tế.
                </p>
              </div>
            ) : loading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                Đang tải nến 5 phút từ CoinGecko Onchain API...
              </div>
            ) : error ? (
              <div className="py-12 flex flex-col items-center gap-2 text-rose-300 text-sm">
                <AlertCircle className="w-5 h-5" />
                <span>{error}</span>
              </div>
            ) : candles.length === 0 || !chartStats ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Pool này chưa có đủ dữ liệu giao dịch 5 phút gần đây.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Active Candle OHLCV Readout */}
                {activeCandle && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-300 pb-1 border-b border-surface-800">
                    <span className="text-slate-400">
                      5m • {formatTime(activeCandle.timestamp)}
                    </span>
                    <span>O: {formatPrice(activeCandle.open)}</span>
                    <span>H: {formatPrice(activeCandle.high)}</span>
                    <span>L: {formatPrice(activeCandle.low)}</span>
                    <span
                      className={
                        activeCandle.close >= activeCandle.open
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }
                    >
                      C: {formatPrice(activeCandle.close)}
                    </span>
                    <span className="text-slate-400">
                      Vol: ${Math.round(activeCandle.volume).toLocaleString("en-US")}
                    </span>
                  </div>
                )}

                {/* Responsive SVG Candlestick + Volume Chart */}
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="w-full h-auto select-none"
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {/* Horizontal Grid Lines + Price Axis */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = padTop + ratio * priceHeight;
                    const priceVal =
                      chartStats.maxPrice - ratio * chartStats.priceRange;
                    return (
                      <g key={ratio}>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={svgWidth - padRight}
                          y2={y}
                          stroke="#1e293b"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                        <text
                          x={svgWidth - padRight + 6}
                          y={y + 4}
                          fill="#94a3b8"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {formatPrice(priceVal)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Candles & Volume Bars */}
                  {candles.map((c, idx) => {
                    const step = plotWidth / Math.max(candles.length, 1);
                    const centerX = padLeft + idx * step + step / 2;
                    const bodyWidth = Math.max(3, Math.min(10, step * 0.65));

                    const yHigh =
                      padTop +
                      ((chartStats.maxPrice - c.high) / chartStats.priceRange) *
                        priceHeight;
                    const yLow =
                      padTop +
                      ((chartStats.maxPrice - c.low) / chartStats.priceRange) *
                        priceHeight;
                    const yOpen =
                      padTop +
                      ((chartStats.maxPrice - c.open) / chartStats.priceRange) *
                        priceHeight;
                    const yClose =
                      padTop +
                      ((chartStats.maxPrice - c.close) /
                        chartStats.priceRange) *
                        priceHeight;

                    const isBull = c.close >= c.open;
                    const color = isBull ? "#10b981" : "#f43f5e";
                    const bodyTop = Math.min(yOpen, yClose);
                    const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));

                    const barH = Math.max(
                      2,
                      (c.volume / chartStats.maxVol) * volHeight
                    );
                    const isHovered = hoveredIdx === idx;

                    return (
                      <g
                        key={c.timestamp}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        className="cursor-crosshair"
                      >
                        {/* Invisible hover column */}
                        <rect
                          x={padLeft + idx * step}
                          y={padTop}
                          width={step}
                          height={svgHeight - padTop}
                          fill={isHovered ? "rgba(148,163,184,0.08)" : "transparent"}
                        />
                        {/* Wick */}
                        <line
                          x1={centerX}
                          y1={yHigh}
                          x2={centerX}
                          y2={yLow}
                          stroke={color}
                          strokeWidth="1.2"
                        />
                        {/* Candle Body */}
                        <rect
                          x={centerX - bodyWidth / 2}
                          y={bodyTop}
                          width={bodyWidth}
                          height={bodyH}
                          fill={color}
                          rx="1"
                        />
                        {/* Volume Bar */}
                        <rect
                          x={centerX - bodyWidth / 2}
                          y={volTop + (volHeight - barH)}
                          width={bodyWidth}
                          height={barH}
                          fill={isBull ? "rgba(16,185,129,0.35)" : "rgba(244,63,94,0.35)"}
                          rx="1"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
