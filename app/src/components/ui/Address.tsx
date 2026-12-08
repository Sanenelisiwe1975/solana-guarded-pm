import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { explorerUrl } from "../../config";
import { shortAddress } from "../../lib/format";
import { cn } from "./cn";

/** Shortened address with copy and explorer actions. */
export function Address({ value, label, you, className }: { value: string; label?: string; you?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-xs text-muted", className)}>
      {label && <span className="font-sans text-faint">{label}</span>}
      <span title={value}>{shortAddress(value)}</span>
      {you && <span className="rounded bg-accent/15 px-1 font-sans text-[10px] font-semibold text-accent-strong">YOU</span>}
      <button type="button" onClick={copy} className="rounded p-0.5 hover:text-fg" aria-label={`Copy ${label ?? "address"}`}>
        {copied ? <Check className="size-3 text-yes" /> : <Copy className="size-3" />}
      </button>
      <a href={explorerUrl("address", value)} target="_blank" rel="noopener noreferrer" className="rounded p-0.5 hover:text-fg" aria-label="Open in explorer">
        <ExternalLink className="size-3" />
      </a>
    </span>
  );
}
