import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LongTail Radar — Solana Tokenized Stocks & Liquidity Copilot",
  description:
    "Real-time Solana tokenized stocks & long-tail DEX liquidity radar powered by CoinGecko API and Jupiter Swap V1.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-surface-950 text-slate-100 antialiased min-h-screen">
        {children}
      </body>
    </html>
  );
}
