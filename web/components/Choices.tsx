// One-tap answers for the review form (ReviewForm.tsx) and its syllabus step (SyllabusStep.tsx).

export const choice =
  "inline-flex min-h-9 cursor-pointer items-center justify-center rounded border border-line bg-white px-3 text-sm font-semibold text-action has-[:checked]:border-action has-[:checked]:bg-action-tint has-[:checked]:text-heading has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action";

/**
 * A few one-tap answers (radio buttons styled as buttons), in one row. With `onClear` the question is optional: tapping
 * the picked answer again clears it.
 */
export function Choices<T>({
  legend,
  name,
  options,
  value,
  onChange,
  onClear,
  className = "",
  children,
}: {
  legend: React.ReactNode;
  name: string;
  options: readonly (readonly [T, string, string?])[];
  value: T | null;
  onChange: (v: T) => void;
  onClear?: () => void;
  className?: string;
  /** shown at the end of the row, like the final's typed Other (#535) */
  children?: React.ReactNode;
}) {
  return (
    <fieldset className={className}>
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map(([v, label, aria]) => (
          <label key={label} className={choice}>
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === v}
              onChange={() => onChange(v)}
              onClick={() => value === v && onClear?.()}
              aria-label={aria}
            />
            {label}
          </label>
        ))}
        {children}
      </div>
    </fieldset>
  );
}

