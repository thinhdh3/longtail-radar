import { NextRequest, NextResponse } from "next/server";
import { buildSwapTransaction, getSwapQuote } from "@/lib/jupiter";

export const dynamic = "force-dynamic";

interface SwapRequestBody {
  outputMint?: string;
  usdcAmount?: number;
  userPublicKey?: string;
  slippageBps?: number;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as SwapRequestBody;

  const outputMint = body.outputMint?.trim();
  const userPublicKey = body.userPublicKey?.trim();
  const usdcAmount = Number(body.usdcAmount ?? 0);
  const slippageBps = Math.min(500, Math.max(10, Number(body.slippageBps ?? 50)));

  if (!outputMint) {
    return NextResponse.json(
      { error: "Thiếu outputMint của token cần mua." },
      { status: 400 }
    );
  }

  if (!userPublicKey) {
    return NextResponse.json(
      { error: "Vui lòng kết nối ví Phantom hoặc Solflare trước khi swap." },
      { status: 400 }
    );
  }

  if (!Number.isFinite(usdcAmount) || usdcAmount <= 0 || usdcAmount > 50_000) {
    return NextResponse.json(
      { error: "Số tiền USDC không hợp lệ (hỗ trợ từ $1 đến $50,000)." },
      { status: 400 }
    );
  }

  try {
    const quote = await getSwapQuote(outputMint, usdcAmount, slippageBps);
    const swap = await buildSwapTransaction(quote.rawQuote, userPublicKey);

    return NextResponse.json({
      swapTransaction: swap.swapTransaction,
      usdcAmount,
      outAmountRaw: quote.outAmountRaw,
      priceImpactPct: quote.priceImpactPct,
      routeLabels: quote.routeLabels,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể dựng giao dịch Jupiter Swap V1.",
      },
      { status: 502 }
    );
  }
}
