import { Hint } from "./Hint";
/** Pilihan yang saling eksklusif, dengan status yang dapat dibaca teknologi bantu. */
export function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly {
    value: string;
    label: string;
    disabled?: boolean;
    title?: string;
  }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="df-segmented">
      {options.map((option) => (
        <Hint key={option.value} content={option.title || option.label}><span tabIndex={option.disabled ? 0 : undefined}><button
          type="button"
          aria-pressed={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button></span></Hint>
      ))}
    </div>
  );
}
