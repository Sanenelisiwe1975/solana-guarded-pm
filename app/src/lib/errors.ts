import { IDL } from "./program";

export type TxErrorKind = "refused" | "rejected" | "failed";

export interface TxError {
  kind: TxErrorKind;
  title: string;
  message: string;
  code?: string;
}

/** Program errors that mean "a guard did its job", with the headline we show for each. */
const GUARD_TITLES: Record<string, string> = {
  BetExceedsShareCap: "Anti-whale cap tripped",
  LateBetTooLarge: "Cool-down guard tripped",
  NotOpen: "Market is paused",
  Closed: "Betting has closed",
  InDisputeWindow: "Dispute window still open",
  NotClosedYet: "Market hasn't closed yet",
  AlreadyClaimed: "Already claimed",
  NothingToClaim: "Nothing to claim",
  Unauthorized: "Not authorized",
};

const ERRORS_BY_NUMBER = new Map<number, { name: string; msg: string }>(IDL.errors.map((e) => [e.code, e]));

function programErrorFromLogs(logs: string[] | undefined) {
  const hex = logs?.join("\n").match(/custom program error: 0x([0-9a-f]+)/i)?.[1];
  if (!hex) return undefined;
  return ERRORS_BY_NUMBER.get(parseInt(hex, 16));
}

/** Turns anything a wallet, web3.js or Anchor can throw into something a person can read. */
export function parseTxError(e: unknown): TxError {
  const err = e as any;
  const text = String(err?.message ?? err ?? "");

  // Anchor already decoded it (simulation failed with a program error)
  let code: string | undefined = err?.error?.errorCode?.code;
  let msg: string | undefined = err?.error?.errorMessage;

  // Raw SendTransactionError: decode the custom error number via the IDL
  if (!code) {
    const fromLogs = programErrorFromLogs(err?.logs ?? err?.transactionLogs);
    if (fromLogs) [code, msg] = [fromLogs.name, fromLogs.msg];
  }

  if (code) {
    return {
      kind: code in GUARD_TITLES ? "refused" : "failed",
      title: GUARD_TITLES[code] ?? "Transaction failed",
      message: msg ?? code,
      code,
    };
  }

  if (err?.name === "WalletSignTransactionError" || /reject|denied|cancel/i.test(text))
    return { kind: "rejected", title: "Cancelled", message: "You declined the request in your wallet." };

  if (/no record of a prior credit|insufficient (funds|lamports)/i.test(text))
    return { kind: "failed", title: "Not enough SOL", message: "This wallet needs more devnet SOL for the bet plus fees." };

  if (/429|too many requests/i.test(text))
    return { kind: "failed", title: "RPC rate limited", message: "The public devnet RPC is busy. Try again in a moment." };

  if (/blockhash not found|block height exceeded|expired/i.test(text))
    return { kind: "failed", title: "Transaction expired", message: "It wasn't confirmed in time. Try again." };

  return { kind: "failed", title: "Transaction failed", message: text || "Unknown error" };
}
