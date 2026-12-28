import Info from "./Info";

/**
 * One number with its label. The value is the main thing; `sub` is secondary; `source` (where the number comes from,
 * term range, sample size) opens from the dotted underline: the line under the value, or the value itself when there
 * is no plain line to underline.
 */
export default function Stat({
  label,
  value,
  sub,
  source,
  size = "lg",
  className = "",
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  source?: React.ReactNode;
  size?: "lg" | "md";
  className?: string;
}) {
  const name = `Source for ${typeof label === "string" ? label.toLowerCase() : "this number"}`;
  const underSub = typeof sub === "string";
  // the button's name starts with the text it shows, so it isn't lost to a screen reader
  const info = (text: React.ReactNode) => (
    <Info label={typeof text === "string" ? `${text}. ${name}` : name} trigger={text}>
      {source}
    </Info>
  );
  const number = <span className={`tnum font-semibold text-heading ${size === "lg" ? "font-display text-xl" : "text-lg"}`}>{value}</span>;
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5">
        <span className="block">{source && !underSub ? info(number) : number}</span>
        {sub && <span className="block text-sm text-muted">{source && underSub ? info(sub) : sub}</span>}
      </dd>
    </div>
  );
}
