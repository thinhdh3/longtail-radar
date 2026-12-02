import { NextRequest, NextResponse } from "next/server";
import { getSlippageComparison } from "@/lib/jupiter";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const outputMint = req.nextUrl.searchParams.get("outputMint")?.trim();
  if (!outputMint) {
    return NextResponse.json(
      { error: "Missing required query param: outputMint" },
      { status: 400 }
    );
  }

  try {
    const result = await getSlippageComparison(outputMint);
    return NextResponse.json({
      outputMint,
      smallOrderUsd: 100,
      smallImpactPct: result.small.priceImpactPct,
      mediumOrderUsd: 2500,
      mediumImpactPct: result.medium.priceImpactPct,
      routeLabels: result.medium.routeLabels,
      isSlippageTrap: result.isSlippageTrap,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch Jupiter quote",
      },
      { status: 502 }
    );
  }
}
