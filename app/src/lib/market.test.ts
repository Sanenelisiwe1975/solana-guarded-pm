import { describe, expect, it } from "vitest";
import { parseSol, formatSol, formatDuration } from "./format";
import {
  checkBet,
  claimableAmount,
  getPhase,
  guardStatuses,
  payout,
  projectedPayout,
  shareCap,
  type MarketView,
} from "./market";

const SOL = 1_000_000_000n;

const market = (over: Partial<MarketView> = {}): MarketView => ({
  address: "m",
  creator: "c",
  resolver: "r",
  guardian: "g",
  marketId: "1",
  question: "q",
  closeTs: 1_000,
  cooldownSecs: 100,
  disputeSecs: 50,
  feeBps: 100,
  maxBetShareBps: 5_000,
  minPoolForShareCap: SOL / 10n,
  cooldownMaxBet: SOL / 100n,
  pool: [0n, 0n],
  state: "open",
  outcome: null,
  resolvedTs: 0,
  ...over,
});

describe("payout", () => {
  it("matches the on-chain unit test", () => {
    expect(payout(30n, 30n, 100n, 100)).toBe(99n);
    expect(payout(10n, 30n, 100n, 100) + payout(20n, 30n, 100n, 100)).toBeLessThanOrEqual(100n);
    expect(payout(0n, 30n, 100n, 100)).toBe(0n);
  });
  it("matches the devnet end-to-end result: 0.05/0.05 pool, YES wins, 1% fee", () => {
    expect(payout(SOL / 20n, SOL / 20n, SOL / 10n, 100)).toBe(99_000_000n);
  });
  it("projects a new bet including itself in the pool", () => {
    const m = market({ pool: [SOL, SOL] });
    // 1 SOL more on YES: YES pool 2, total 3 → 1/2 × 3 × 0.99
    expect(projectedPayout(m, 0, SOL)).toBe(1_485_000_000n);
  });
});

describe("phase", () => {
  const m = market();
  it("walks the betting lifecycle", () => {
    expect(getPhase(m, 0)).toBe("open");
    expect(getPhase(m, 900)).toBe("cooldown");
    expect(getPhase(m, 1_000)).toBe("awaiting");
  });
  it("handles resolution and the dispute window", () => {
    const r = market({ state: "resolved", outcome: 0, resolvedTs: 1_010 });
    expect(getPhase(r, 1_059)).toBe("dispute");
    expect(getPhase(r, 1_060)).toBe("claimable");
  });
});

describe("guards", () => {
  it("arms the share cap only once the pool is big enough", () => {
    expect(shareCap(market({ pool: [SOL / 40n, SOL / 40n] }))).toBeNull();
    expect(shareCap(market({ pool: [SOL / 20n, SOL / 20n] }))).toBe(SOL / 20n);
  });
  it("predicts the same refusals the program makes, in the same order", () => {
    const m = market({ pool: [SOL / 20n, SOL / 20n] });
    expect(checkBet(m, SOL / 20n, 0)).toEqual({ ok: true });
    expect(checkBet(m, SOL / 5n, 0)).toMatchObject({ ok: false, guard: "shareCap" });
    expect(checkBet(m, (SOL * 3n) / 100n, 950)).toMatchObject({ ok: false, guard: "cooldown" });
    expect(checkBet(m, SOL / 200n, 950)).toEqual({ ok: true });
    expect(checkBet(m, 1n, 1_000)).toMatchObject({ guard: "closed" });
    expect(checkBet(market({ state: "paused" }), 1n, 0)).toMatchObject({ guard: "paused" });
  });
  it("reports guard status per phase", () => {
    const s = guardStatuses(market(), 950);
    expect(s.find((g) => g.id === "cooldown")?.status).toBe("active");
    expect(s.find((g) => g.id === "cooldown")?.progress).toBeCloseTo(0.5);
  });
});

describe("claims", () => {
  it("refunds everything on void and nothing to losers", () => {
    const pos = { stake: [3n, 4n] as [bigint, bigint], claimed: false };
    expect(claimableAmount(market({ state: "voided" }), pos)).toBe(7n);
    const lost = { stake: [0n, 5n] as [bigint, bigint], claimed: false };
    expect(claimableAmount(market({ state: "resolved", outcome: 0, pool: [5n, 5n] }), lost)).toBe(0n);
  });
});

describe("format", () => {
  it("parses SOL exactly without float error", () => {
    expect(parseSol("0.1")).toBe(100_000_000n);
    expect(parseSol("1.000000001")).toBe(1_000_000_001n);
    expect(parseSol("0.0000000001")).toBeNull();
    expect(parseSol("abc")).toBeNull();
    expect(parseSol("")).toBeNull();
  });
  it("formats and truncates", () => {
    expect(formatSol(99_000_000n)).toBe("0.099 SOL");
    expect(formatSol(123_456_789n, 4)).toBe("0.1234 SOL");
    expect(formatDuration(3_725)).toBe("1:02:05");
  });
});
