import { cn } from "../../lib/utils";

/** Marks a tool that belongs to the paid Pro tier. */
export function ProBadge({ className }: { className?: string }) {
  return (
    <span
      data-testid="pro-badge"
      className={cn(
        "inline-flex shrink-0 items-center rounded bg-amber-500/15 px-1 py-px text-[9px] font-semibold uppercase leading-none tracking-wide text-amber-700 dark:text-amber-400",
        className,
      )}
    >
      Pro
    </span>
  );
}
