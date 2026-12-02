"use client";

import { useEffect, useState } from "react";
import { VersionedTransaction } from "@solana/web3.js";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Wallet,
  AlertCircle,
  ArrowRightLeft,
} from "lucide-react";

interface InjectedSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toBase58(): string };
  connect: () => Promise<{ publicKey?: { toBase58(): string } } | void>;
  disconnect?: () => Promise<void>;
  signAndSendTransaction: (
    tx: VersionedTransaction
  ) => Promise<{ signature: string } | string>;
}

declare global {
  interface Window {
    phantom?: { solana?: InjectedSolanaProvider };
    solflare?: InjectedSolanaProvider;
    solana?: InjectedSolanaProvider;
  }
}

interface SwapButtonProps {
  outputMint: string | null;
  symbol: string;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function shortenAddress(addr: string): string {
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

export default function SwapButton({ outputMint, symbol }: SwapButtonProps) {
  const [providerName, setProviderName] = useState<"Phantom" | "Solflare" | null>(
    null
  );
  const [provider, setProvider] = useState<InjectedSolanaProvider | null>(null);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);

  const [usdcAmount, setUsdcAmount] = useState<number>(25);
  const [slippageBps, setSlippageBps] = useState<number>(50);
  const [swapping, setSwapping] = useState(false);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTxSignature(null);
    setError(null);
  }, [outputMint]);

  function getProvider(preferred?: "Phantom" | "Solflare"): {
    name: "Phantom" | "Solflare";
    instance: InjectedSolanaProvider;
  } | null {
    if (typeof window === "undefined") return null;

    const phantom =
      window.phantom?.solana ??
      (window.solana?.isPhantom ? window.solana : undefined);
    const solflare = window.solflare;

    if (preferred === "Phantom" && phantom) {
      return { name: "Phantom", instance: phantom };
    }
    if (preferred === "Solflare" && solflare) {
      return { name: "Solflare", instance: solflare };
    }
    if (phantom) return { name: "Phantom", instance: phantom };
    if (solflare) return { name: "Solflare", instance: solflare };
    return null;
  }

  async function handleConnect(preferred?: "Phantom" | "Solflare") {
    setError(null);
    const found = getProvider(preferred);
    if (!found) {
      setError(
        "Phantom or Solflare browser extension was not detected in this browser."
      );
      return;
    }

    try {
      const resp = await found.instance.connect();
      const pubkey =
        (resp && "publicKey" in resp && resp.publicKey?.toBase58()) ||
        found.instance.publicKey?.toBase58();
      if (!pubkey) {
        throw new Error("Could not retrieve wallet public key after connecting.");
      }
      setProviderName(found.name);
      setProvider(found.instance);
      setWalletAddress(pubkey);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Wallet connection was canceled."
      );
    }
  }

  async function handleDisconnect() {
    try {
      await provider?.disconnect?.();
    } catch {
      // ignore disconnect errors
    }
    setWalletAddress(null);
    setProvider(null);
    setProviderName(null);
    setTxSignature(null);
  }

  async function handleSwap() {
    if (!outputMint || !walletAddress || !provider) return;
    setSwapping(true);
    setError(null);
    setTxSignature(null);

    try {
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          outputMint,
          usdcAmount,
          userPublicKey: walletAddress,
          slippageBps,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to build Jupiter transaction.");
      }

      const txBytes = base64ToUint8Array(json.swapTransaction as string);
      const transaction = VersionedTransaction.deserialize(txBytes);

      const signed = await provider.signAndSendTransaction(transaction);
      const sig = typeof signed === "string" ? signed : signed.signature;
      setTxSignature(sig);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Swap transaction failed."
      );
    } finally {
      setSwapping(false);
    }
  }

  if (!outputMint) {
    return null;
  }

  return (
    <div className="border-t border-surface-800 pt-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
          <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-400" />
          Execute via Jupiter Swap V1
        </span>
        {walletAddress && (
          <button
            onClick={() => void handleDisconnect()}
            className="text-[11px] text-slate-400 hover:text-slate-200 underline"
          >
            {providerName}: {shortenAddress(walletAddress)} (Disconnect)
          </button>
        )}
      </div>

      {/* Amount & Slippage Controls */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Order Size (USDC)
          </label>
          <div className="flex gap-1">
            {[10, 25, 100].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setUsdcAmount(amt)}
                className={`flex-1 py-1 rounded-lg text-xs font-mono border transition ${
                  usdcAmount === amt
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                    : "bg-surface-950 border-surface-700 text-slate-300 hover:bg-surface-800"
                }`}
              >
                ${amt}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Max Slippage
          </label>
          <div className="flex gap-1">
            {[
              [50, "0.5%"],
              [100, "1.0%"],
            ].map(([bps, label]) => (
              <button
                key={bps}
                type="button"
                onClick={() => setSlippageBps(Number(bps))}
                className={`flex-1 py-1 rounded-lg text-xs font-mono border transition ${
                  slippageBps === Number(bps)
                    ? "bg-sky-500/20 border-sky-500/50 text-sky-200"
                    : "bg-surface-950 border-surface-700 text-slate-300 hover:bg-surface-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Connect or Swap Action */}
      {!walletAddress ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleConnect("Phantom")}
            className="inline-flex items-center justify-center gap-1.5 bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 text-xs font-medium rounded-xl py-2.5 transition"
          >
            <Wallet className="w-3.5 h-3.5" />
            Connect Phantom
          </button>
          <button
            type="button"
            onClick={() => void handleConnect("Solflare")}
            className="inline-flex items-center justify-center gap-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-medium rounded-xl py-2.5 transition"
          >
            <Wallet className="w-3.5 h-3.5" />
            Connect Solflare
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleSwap()}
          disabled={swapping}
          className="w-full inline-flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded-xl py-2.5 transition"
        >
          {swapping ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Awaiting signature in {providerName}...
            </>
          ) : (
            <>
              Swap ${usdcAmount} USDC → {symbol}
            </>
          )}
        </button>
      )}

      {error && (
        <div className="flex items-start gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {txSignature && (
        <div className="flex items-center justify-between gap-2 text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-500/30 rounded-xl p-2.5">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            Transaction submitted!
          </span>
          <a
            href={`https://solscan.io/tx/${txSignature}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline font-medium text-emerald-300"
          >
            Solscan
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
}
