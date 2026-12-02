import { NextRequest, NextResponse } from "next/server";
import {
  getMacroPrices,
  getSolanaPoolDetail,
  getSolanaPoolOhlcv,
} from "@/lib/coingecko";
import { getSlippageComparison } from "@/lib/jupiter";
import type { RadarAsset } from "@/lib/types";

export const dynamic = "force-dynamic";

interface AnalyzeRequestBody {
  question?: string;
  asset?: RadarAsset | null;
}

interface ToolTraceItem {
  tool: string;
  status: "ok" | "skipped" | "error";
  summary: string;
}

const TOOL_DECLARATIONS = [
  {
    name: "get_macro_context",
    description:
      "Fetch live BTC and SOL USD prices and 24h percentage changes from CoinGecko API to gauge overall market sentiment.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  {
    name: "get_jupiter_slippage",
    description:
      "Simulate live Solana execution quotes via Jupiter Swap V1 for $100 USDC and $2,500 USDC into a target token mint to detect slippage traps and DEX routing.",
    parameters: {
      type: "OBJECT",
      properties: {
        outputMint: {
          type: "STRING",
          description: "Solana SPL token mint address",
        },
      },
      required: ["outputMint"],
    },
  },
  {
    name: "get_pool_metrics",
    description:
      "Fetch live Solana DEX pool details and recent 5-minute OHLCV candles from CoinGecko Onchain API for a specific pool address.",
    parameters: {
      type: "OBJECT",
      properties: {
        poolAddress: {
          type: "STRING",
          description: "Solana DEX pool address",
        },
      },
      required: ["poolAddress"],
    },
  },
];

async function executeLocalTool(
  name: string,
  args: Record<string, unknown>,
  traces: ToolTraceItem[]
): Promise<unknown> {
  try {
    if (name === "get_macro_context") {
      const macro = await getMacroPrices();
      traces.push({
        tool: "CoinGecko Macro",
        status: "ok",
        summary: `BTC $${macro.btcUsd.toLocaleString("en-US")} (${macro.btcChange24h.toFixed(2)}%), SOL $${macro.solUsd.toFixed(2)} (${macro.solChange24h.toFixed(2)}%)`,
      });
      return macro;
    }

    if (name === "get_jupiter_slippage") {
      const outputMint = String(args.outputMint || "").trim();
      if (!outputMint) {
        traces.push({
          tool: "Jupiter Swap V1",
          status: "skipped",
          summary: "Không có Solana mint address",
        });
        return { error: "Missing outputMint" };
      }
      const sim = await getSlippageComparison(outputMint);
      traces.push({
        tool: "Jupiter Swap V1",
        status: "ok",
        summary: `$100 impact ${sim.small.priceImpactPct.toFixed(2)}% | $2,500 impact ${sim.medium.priceImpactPct.toFixed(2)}%`,
      });
      return {
        smallOrderUsd: 100,
        smallImpactPct: Number(sim.small.priceImpactPct.toFixed(4)),
        mediumOrderUsd: 2500,
        mediumImpactPct: Number(sim.medium.priceImpactPct.toFixed(4)),
        isSlippageTrap: sim.isSlippageTrap,
        routeLabels: sim.medium.routeLabels,
      };
    }

    if (name === "get_pool_metrics") {
      const poolAddress = String(args.poolAddress || "").trim();
      if (!poolAddress) {
        traces.push({
          tool: "CoinGecko Onchain Pool",
          status: "skipped",
          summary: "Không có pool address",
        });
        return { error: "Missing poolAddress" };
      }
      const [detail, candles] = await Promise.all([
        getSolanaPoolDetail(poolAddress),
        getSolanaPoolOhlcv(poolAddress),
      ]);
      const latest = candles[candles.length - 1];
      const oldest = candles[0];
      const recentMovePct =
        latest && oldest && oldest.open > 0
          ? ((latest.close - oldest.open) / oldest.open) * 100
          : null;

      traces.push({
        tool: "CoinGecko Onchain Pool",
        status: "ok",
        summary: `${candles.length} nến 5m${recentMovePct !== null ? ` (${recentMovePct >= 0 ? "+" : ""}${recentMovePct.toFixed(2)}%)` : ""}`,
      });
      return {
        poolAddress,
        candleCount: candles.length,
        recentMovePct,
        latestCloseUsd: latest?.close ?? null,
        hasDetail: Boolean(detail),
      };
    }

    return { error: `Unknown tool: ${name}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool call failed";
    traces.push({
      tool: name,
      status: "error",
      summary: message.slice(0, 120),
    });
    return { error: message };
  }
}

async function buildDeterministicAnalysis(
  asset: RadarAsset | null,
  question: string,
  traces: ToolTraceItem[]
): Promise<string> {
  const macro = await executeLocalTool("get_macro_context", {}, traces);
  const macroObj = macro as {
    btcUsd?: number;
    btcChange24h?: number;
    solUsd?: number;
    solChange24h?: number;
  };

  interface JupiterSlippageToolResult {
    smallImpactPct?: number;
    mediumImpactPct?: number;
    isSlippageTrap?: boolean;
    routeLabels?: string[];
  }

  let jupResult: JupiterSlippageToolResult | null = null;

  if (asset?.mintAddress) {
    jupResult = (await executeLocalTool(
      "get_jupiter_slippage",
      { outputMint: asset.mintAddress },
      traces
    )) as JupiterSlippageToolResult;
  }

  if (asset?.poolAddress) {
    await executeLocalTool(
      "get_pool_metrics",
      { poolAddress: asset.poolAddress },
      traces
    );
  }

  if (!asset) {
    return [
      `**Bối cảnh thị trường (CoinGecko Live):** BTC đang ở mức $${(macroObj.btcUsd ?? 0).toLocaleString("en-US")} (${(macroObj.btcChange24h ?? 0).toFixed(2)}% / 24h) và SOL ở mức $${(macroObj.solUsd ?? 0).toFixed(2)} (${(macroObj.solChange24h ?? 0).toFixed(2)}% / 24h).`,
      `**Gợi ý hành động cho câu hỏi "${question}":** Hãy chọn trực tiếp một Tokenized Stock hoặc Solana pool trên bảng Radar để AI Copilot chạy mô phỏng trượt giá Jupiter và kiểm tra độ sâu thanh khoản từng pool.`,
    ].join("\n\n");
  }

  const spreadLine =
    asset.spreadPct !== null
      ? `Giá on-chain ($${asset.onchainPriceUsd.toFixed(4)}) đang lệch ${asset.spreadPct > 0 ? "+" : ""}${asset.spreadPct.toFixed(2)}% so với giá tham chiếu.`
      : `Giá on-chain hiện tại là $${asset.onchainPriceUsd.toFixed(5)} trên ${asset.dexName || "Solana DEX"}.`;

  const slippageLine =
    jupResult && typeof jupResult.mediumImpactPct === "number"
      ? `Mô phỏng Jupiter Swap V1 cho thấy lệnh $100 trượt giá ${(jupResult.smallImpactPct ?? 0).toFixed(2)}% và lệnh $2,500 trượt giá ${jupResult.mediumImpactPct.toFixed(2)}%${jupResult.routeLabels?.length ? ` qua ${jupResult.routeLabels.join(" → ")}` : ""}.`
      : `Thanh khoản pool hiện ở mức $${Math.round(asset.reserveUsd).toLocaleString("en-US")} (điểm an toàn ${asset.liquidityScore}/100).`;

  const sizingAdvice =
    jupResult?.isSlippageTrap || asset.signal === "SLIPPAGE_TRAP"
      ? "Cảnh báo rủi ro cao: không nên vào lệnh lớn một lần; nếu giao dịch, hãy chia nhỏ dưới $100–$250/lệnh và đặt slippage chặt (<= 50 bps)."
      : asset.signal === "SPREAD_OPPORTUNITY"
        ? "Có biên lệch giá đáng chú ý với thanh khoản ổn; có thể kiểm tra phí swap thực tế và chia 2–3 lệnh nhỏ để giữ hiệu quả thực thi."
        : "Thanh khoản ở mức kiểm soát được; phù hợp theo dõi thêm biến động SOL/BTC trước khi vào lệnh.";

  return [
    `**1. Tín hiệu & Dữ liệu (${asset.symbol}):** ${spreadLine} ${asset.signalReason}.`,
    `**2. Kiểm chứng thực thi & Rủi ro:** ${slippageLine} Bối cảnh vĩ mô: BTC ${(macroObj.btcChange24h ?? 0) >= 0 ? "+" : ""}${(macroObj.btcChange24h ?? 0).toFixed(2)}%, SOL ${(macroObj.solChange24h ?? 0) >= 0 ? "+" : ""}${(macroObj.solChange24h ?? 0).toFixed(2)}%.`,
    `**3. Khuyến nghị kích thước lệnh:** ${sizingAdvice}`,
  ].join("\n\n");
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

interface GeminiContent {
  role: "user" | "model" | "function";
  parts: GeminiPart[];
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as AnalyzeRequestBody;
  const question =
    body.question?.trim() ||
    "Phân tích cơ hội, rủi ro thanh khoản và gợi ý kích thước lệnh an toàn cho tài sản này.";
  const asset = body.asset ?? null;
  const traces: ToolTraceItem[] = [];

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const answer = await buildDeterministicAnalysis(asset, question, traces);
    return NextResponse.json({
      mode: "live-tools-fallback",
      answer,
      toolCalls: traces,
      note: "Thêm GEMINI_API_KEY vào .env.local để bật chế độ LLM tool-calling tự do.",
    });
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const systemInstruction = [
      "You are LongTail Radar Copilot, a sharp Solana DeFi & Tokenized Stocks quantitative analyst.",
      "Always call the available live tools (get_macro_context, get_jupiter_slippage when mintAddress exists, get_pool_metrics when poolAddress exists) before giving your final verdict.",
      "Reply concisely in Vietnamese with 3 short sections: (1) Cơ hội / Tín hiệu, (2) Rủi ro thanh khoản & trượt giá, (3) Gợi ý mức lệnh an toàn.",
      "Never fabricate numbers; cite only values from the asset context and tool responses.",
    ].join(" ");

    const userPrompt = asset
      ? `Người dùng hỏi: "${question}"\n\nDữ liệu tài sản đang chọn:\n${JSON.stringify(asset, null, 2)}`
      : `Người dùng hỏi: "${question}"\n\nChưa chọn tài sản cụ thể. Hãy gọi get_macro_context để nắm bối cảnh BTC/SOL hiện tại và trả lời ngắn gọn.`;

    const contents: GeminiContent[] = [
      { role: "user", parts: [{ text: userPrompt }] },
    ];

    let finalText = "";

    // Up to 3 tool-calling turns
    for (let step = 0; step < 3; step++) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 600,
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 160)}`);
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
      };

      const parts = json.candidates?.[0]?.content?.parts ?? [];
      const functionCalls = parts.filter((p) => p.functionCall);

      if (functionCalls.length === 0) {
        finalText = parts
          .map((p) => p.text ?? "")
          .join("\n")
          .trim();
        break;
      }

      contents.push({ role: "model", parts });

      const responseParts: GeminiPart[] = [];
      for (const callPart of functionCalls) {
        const call = callPart.functionCall!;
        const result = await executeLocalTool(
          call.name,
          call.args ?? {},
          traces
        );
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: { result },
          },
        });
      }

      contents.push({ role: "function", parts: responseParts });
    }

    if (!finalText) {
      finalText = await buildDeterministicAnalysis(asset, question, traces);
    }

    return NextResponse.json({
      mode: "llm-tool-calling",
      answer: finalText,
      toolCalls: traces,
    });
  } catch (error) {
    const fallbackAnswer = await buildDeterministicAnalysis(
      asset,
      question,
      traces
    );
    return NextResponse.json({
      mode: "live-tools-fallback",
      answer: fallbackAnswer,
      toolCalls: traces,
      note:
        error instanceof Error
          ? `Chuyển sang phân tích trực tiếp do lỗi LLM: ${error.message}`
          : "Chuyển sang phân tích trực tiếp.",
    });
  }
}
