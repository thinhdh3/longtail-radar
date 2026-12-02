import { NextRequest, NextResponse } from "next/server";
import { getSolanaPoolDetail, getSolanaPoolOhlcv } from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  const { address } = await context.params;
  if (!address) {
    return NextResponse.json(
      { error: "Missing pool address" },
      { status: 400 }
    );
  }

  try {
    const [detail, candles] = await Promise.all([
      getSolanaPoolDetail(address),
      getSolanaPoolOhlcv(address),
    ]);
    return NextResponse.json({ address, detail, candles });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load pool detail",
      },
      { status: 502 }
    );
  }
}
