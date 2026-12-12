import Icon, { type IconName } from "./Icon";

/**
 * Neutral label chip (gen-ed codes, "Limited data", "Special section", part of term...). Badges never carry
 * colour meaning: seat status has its own component and above/below-average uses <Delta>.
 */
export function Badge({ children, icon, title, className = "" }: { children: React.ReactNode; icon?: IconName; title?: string; className?: string }) {
  return (
    <span
      title={title}
      className={`inline-flex max-w-full items-start gap-1 rounded border border-line bg-white px-1.5 text-sm leading-6 text-ink ${className}`}
    >
      {icon && <Icon name={icon} className="mt-1 text-muted" />}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** Difference from the course average. Green = higher, red = lower: the only place those colours are used. */
export function Delta({ value, className = "" }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined || Number.isNaN(value)) return <span className={`text-muted ${className}`}>–</span>;
  const r = Math.round(value * 100) / 100;
  if (r === 0) return <span className={`tnum text-muted ${className}`}>±0.00</span>;
  return (
    <span className={`tnum font-semibold ${r > 0 ? "text-up" : "text-down"} ${className}`}>
      {r > 0 ? "+" : "−"}
      {Math.abs(r).toFixed(2)}
      <span className="sr-only"> {r > 0 ? "above" : "below"} the course average</span>
    </span>
  );
}
