import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { label } from "./shared";

export function FieldSelect({
  title,
  value,
  options,
  onChange,
  disabled = false,
  compact = false,
}: {
  title: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="grid gap-1">
      <span className={compact ? "sr-only" : label}>{title}</span>
      <Select
        value={value || "__empty__"}
        onValueChange={(v) => onChange(v === "__empty__" ? "" : v)}
        disabled={disabled}
      >
        <SelectTrigger aria-label={title} className={compact ? "!h-8 min-w-24 max-w-32 px-2 text-xs" : undefined}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, text]) => (
            <SelectItem key={v || "__empty__"} value={v || "__empty__"}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
