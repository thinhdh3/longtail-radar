"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Loader2,
  Send,
  Sparkles,
  Wrench,
  X,
  AlertCircle,
} from "lucide-react";
import type { RadarAsset } from "@/lib/types";

interface ToolTraceItem {
  tool: string;
  status: "ok" | "skipped" | "error";
  summary: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  mode?: string;
  toolCalls?: ToolTraceItem[];
  note?: string;
}

interface CopilotDrawerProps {
  open: boolean;
  asset: RadarAsset | null;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  "Phân tích cơ hội lệch giá và rủi ro thanh khoản của kèo này",
  "Kiểm tra xem lệnh $2,500 có bị bẫy trượt giá trên Jupiter không?",
  "Đề xuất cách chia lệnh DCA an toàn trong bối cảnh BTC/SOL hiện tại",
];

export default function CopilotDrawer({
  open,
  asset,
  onClose,
}: CopilotDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Reset conversation when switching to a different asset
  useEffect(() => {
    setMessages([]);
    setInput("");
  }, [asset?.id]);

  if (!open) return null;

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          asset,
        }),
      });
      const json = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: json.answer || json.error || "Không nhận được phản hồi.",
          mode: json.mode,
          toolCalls: json.toolCalls ?? [],
          note: json.note,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Lỗi kết nối tới /api/agent/analyze. Hãy kiểm tra lại server.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-surface-900 border-l border-surface-700 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-700">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                LongTail AI Copilot
              </h2>
              <p className="text-xs text-slate-400">
                {asset
                  ? `Đang phân tích: ${asset.symbol} (${asset.dexName || "Solana"})`
                  : "Chế độ hỏi đáp tổng quan thị trường Solana"}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-surface-800 transition"
            aria-label="Đóng Copilot"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Asset Summary Banner */}
        {asset && (
          <div className="px-5 py-3 bg-surface-950/70 border-b border-surface-800 flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-400">Giá: </span>
              <span className="font-mono text-slate-100">
                ${asset.onchainPriceUsd.toFixed(asset.onchainPriceUsd >= 1 ? 2 : 5)}
              </span>
              <span className="mx-2 text-surface-700">|</span>
              <span className="text-slate-400">Liquidity: </span>
              <span className="font-mono text-slate-100">
                ${Math.round(asset.reserveUsd).toLocaleString("en-US")}
              </span>
            </div>
            <span className="text-emerald-300 font-medium">
              Score {asset.liquidityScore}/100
            </span>
          </div>
        )}

        {/* Chat History */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4">
              <div className="bg-surface-800/60 border border-surface-700 rounded-xl p-4 text-sm text-slate-300 leading-relaxed">
                <div className="flex items-center gap-1.5 text-emerald-400 font-medium mb-1.5">
                  <Sparkles className="w-4 h-4" />
                  Live Tool-Calling Agent
                </div>
                Copilot sẽ tự gọi trực tiếp <strong>CoinGecko API</strong> (BTC/SOL + Pool OHLCV) và{" "}
                <strong>Jupiter Swap V1</strong> (mô phỏng trượt giá $100 vs $2,500) trước khi đưa ra khuyến nghị.
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Câu hỏi gợi ý nhanh
                </div>
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => void sendQuestion(prompt)}
                    className="w-full text-left text-xs text-slate-200 bg-surface-800 hover:bg-surface-700 border border-surface-700 rounded-xl px-3.5 py-2.5 transition"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col gap-2 ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="w-full space-y-1">
                    {msg.toolCalls.map((t, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 text-[11px] bg-surface-950 border border-surface-800 rounded-lg px-2.5 py-1.5 text-slate-300"
                      >
                        {t.status === "ok" ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : t.status === "error" ? (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        ) : (
                          <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="font-medium text-slate-200">
                          {t.tool}:
                        </span>
                        <span className="truncate text-slate-400">
                          {t.summary}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                    msg.role === "user"
                      ? "bg-emerald-600/25 border border-emerald-500/40 text-emerald-100"
                      : "bg-surface-800 border border-surface-700 text-slate-100"
                  }`}
                >
                  {msg.content}
                </div>

                {msg.note && (
                  <div className="text-[11px] text-amber-300/80 px-1">
                    {msg.note}
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-emerald-300 bg-surface-800/70 border border-surface-700 rounded-xl px-3.5 py-2.5 w-fit">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Agent đang gọi CoinGecko & Jupiter API...
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion(input);
          }}
          className="p-4 border-t border-surface-700 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Hỏi AI về spread, thanh khoản hoặc kích thước lệnh..."
            className="flex-1 bg-surface-950 border border-surface-700 focus:border-emerald-500/60 focus:outline-none rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold rounded-xl px-3.5 py-2.5 transition"
            aria-label="Gửi câu hỏi"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
