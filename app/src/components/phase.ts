import type { Phase } from "../lib/market";
import type { Tone } from "./ui/Badge";

export const PHASE_UI: Record<Phase, { label: string; tone: Tone; live?: boolean }> = {
  open: { label: "Live", tone: "yes", live: true },
  cooldown: { label: "Cool-down", tone: "warn", live: true },
  awaiting: { label: "Awaiting result", tone: "neutral" },
  paused: { label: "Paused", tone: "no" },
  dispute: { label: "Dispute window", tone: "warn", live: true },
  claimable: { label: "Settled", tone: "accent" },
  voided: { label: "Voided", tone: "no" },
};
