import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { explorerUrl } from "../config";
import { parseTxError } from "../lib/errors";
import { useActivityLog } from "./ActivityLog";
import { invalidateMarket } from "./queries";

export interface TxRequest<T> {
  /** Short verb phrase shown in toasts and the activity feed, e.g. "Bet 0.05 SOL on YES". */
  label: string;
  /** Market the transaction touches; used to refresh its data and log refusals against it. */
  market?: string;
  send: () => Promise<T>;
  /** Pulls the signature out of the result, for the explorer link. */
  signature?: (result: T) => string;
}

/**
 * One place for the wallet → confirm → feedback loop: a pending toast while the wallet and the
 * cluster work, a precise toast for guard refusals, and a refetch of everything the tx touched.
 */
export function useTransaction<T = string>() {
  const qc = useQueryClient();
  const { record } = useActivityLog();

  return useMutation<T, unknown, TxRequest<T>, { toastId: string | number }>({
    onMutate: ({ label }) => ({ toastId: toast.loading(label, { description: "Confirm in your wallet…" }) }),
    mutationFn: ({ send }) => send(),
    onSuccess: (result, req, ctx) => {
      const sig = req.signature ? req.signature(result) : (result as unknown as string);
      toast.success(`${req.label}: confirmed`, {
        id: ctx?.toastId,
        description: "Finalized on devnet.",
        action: { label: "Explorer", onClick: () => window.open(explorerUrl("tx", sig), "_blank", "noopener") },
      });
    },
    onError: (e, req, ctx) => {
      const err = parseTxError(e);
      console.error(req.label, e);
      const opts = { id: ctx?.toastId, description: err.message, action: undefined };
      if (err.kind === "rejected") toast.info(err.title, opts);
      else if (err.kind === "refused") toast.warning(err.title, opts);
      else toast.error(err.title, opts);
      if (req.market && err.kind !== "rejected")
        record({ market: req.market, kind: err.kind, label: req.label, title: err.title, message: err.message });
    },
    onSettled: (_r, _e, req) => invalidateMarket(qc, req.market),
  });
}
