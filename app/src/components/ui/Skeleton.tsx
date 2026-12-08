import { cn } from "./cn";
export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn("animate-pulse rounded-lg bg-surface-3", className)} aria-hidden />
);
