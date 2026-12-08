import type { ReactNode } from "react";
import { cn } from "./cn";

export type Tone = "neutral" | "yes" | "no" | "warn" | "accent";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-3 text-muted",
  yes: "bg-yes/12 text-yes",
  no: "bg-no/12 text-no",
  warn: "bg-warn/12 text-warn",
  accent: "bg-accent/15 text-accent-strong",
};

export function Badge({ tone = "neutral", dot, pulse, children, className }: { tone?: Tone; dot?: boolean; pulse?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone], className)}>
      {dot && (
        <span className="relative flex size-1.5">
          {pulse && <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />}
          <span className="relative inline-flex size-1.5 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}
