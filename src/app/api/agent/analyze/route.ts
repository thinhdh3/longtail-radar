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
          summary: "No Solana mint address available",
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
          summary: "No pool address available",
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
        summary: `${candles.length} x 5m candles${recentMovePct !== null ? ` (${recentMovePct >= 0 ? "+" : ""}${recentMovePct.toFixed(2)}%)` : ""}`,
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
      `1. Macro Context (CoinGecko Live): BTC is trading at $${(macroObj.btcUsd ?? 0).toLocaleString("en-US")} (${(macroObj.btcChange24h ?? 0).toFixed(2)}% / 24h) and SOL at $${(macroObj.solUsd ?? 0).toFixed(2)} (${(macroObj.solChange24h ?? 0).toFixed(2)}% / 24h).`,
      `2. Next Step for "${question}": Select any Tokenized Stock or Solana pool from the Radar table so AI Copilot can run live Jupiter slippage simulations and CoinGecko on-chain liquidity checks.`,
    ].join("\n\n");
  }

  const spreadLine =
    asset.spreadPct !== null
      ? `On-chain price ($${asset.onchainPriceUsd.toFixed(4)}) is trading ${asset.spreadPct > 0 ? "+" : ""}${asset.spreadPct.toFixed(2)}% versus spot reference.`
      : `Current on-chain price is $${asset.onchainPriceUsd.toFixed(5)} on ${asset.dexName || "Solana DEX"}.`;

  const slippageLine =
    jupResult && typeof jupResult.mediumImpactPct === "number"
      ? `Jupiter Swap V1 simulation shows ${(jupResult.smallImpactPct ?? 0).toFixed(2)}% price impact for $100 and ${jupResult.mediumImpactPct.toFixed(2)}% for $2,500${jupResult.routeLabels?.length ? ` routed via ${jupResult.routeLabels.join(" -> ")}` : ""}.`
      : `Pool reserve stands at $${Math.round(asset.reserveUsd).toLocaleString("en-US")} (Liquidity Score: ${asset.liquidityScore}/100).`;

  const sizingAdvice =
    jupResult?.isSlippageTrap || asset.signal === "SLIPPAGE_TRAP"
      ? "High slippage risk: avoid lump-sum entries. Split into smaller $100-$250 clips (DCA) and cap slippage at <= 50 bps."
      : asset.signal === "SPREAD_OPPORTUNITY"
        ? "Actionable spread with healthy liquidity. Verify execution fees and split into 2-3 clips to preserve edge."
        : "Execution depth looks manageable; monitor BTC/SOL momentum and order-flow balance before scaling.";

  return [
    `1. Signal & Market Data (${asset.symbol}): ${spreadLine} ${asset.signalReason}.`,
    `2. Execution & Liquidity Risk: ${slippageLine} Macro backdrop: BTC ${(macroObj.btcChange24h ?? 0) >= 0 ? "+" : ""}${(macroObj.btcChange24h ?? 0).toFixed(2)}%, SOL ${(macroObj.solChange24h ?? 0) >= 0 ? "+" : ""}${(macroObj.solChange24h ?? 0).toFixed(2)}%.`,
    `3. Suggested Position Sizing: ${sizingAdvice}`,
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
    "Analyze the spread opportunity, liquidity risk, and safe order sizing for this asset.";
  const asset = body.asset ?? null;
  const traces: ToolTraceItem[] = [];

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const answer = await buildDeterministicAnalysis(asset, question, traces);
    return NextResponse.json({
      mode: "live-tools-fallback",
      answer,
      toolCalls: traces,
      note: "Add GEMINI_API_KEY to .env.local to enable open-ended LLM tool-calling mode.",
    });
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const systemInstruction = [
      "You are LongTail Radar Copilot, a sharp Solana DeFi & Tokenized Stocks quantitative analyst.",
      "Always call the available live tools (get_macro_context, get_jupiter_slippage when mintAddress exists, get_pool_metrics when poolAddress exists) before giving your final verdict.",
      "Reply concisely in clear English with 3 short numbered sections: (1) Opportunity & Signal, (2) Liquidity & Slippage Risk, (3) Suggested Order Sizing.",
      "Never fabricate numbers; cite only values from the asset context and live tool responses.",
    ].join(" ");

    const userPrompt = asset
      ? `User question: "${question}"\n\nSelected asset context:\n${JSON.stringify(asset, null, 2)}`
      : `User question: "${question}"\n\nNo specific asset selected yet. Call get_macro_context for live BTC/SOL context and give a concise response.`;

    const contents: GeminiContent[] = [
      { role: "user", parts: [{ text: userPrompt }] },
    ];

    let finalText = "";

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
          ? `Switched to direct live-tool analysis due to LLM error: ${error.message}`
          : "Switched to direct live-tool analysis.",
    });
  }
}
