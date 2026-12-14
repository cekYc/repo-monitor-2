import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function Figures({
  items,
}: {
  items: ReadonlyArray<readonly [LucideIcon, string, ReactNode, string]>;
}) {
  return (
    <dl className="figures readouts">
      {items.map(([Icon, label, value, color]) => (
        <div key={label}>
          <dt>
            <Icon size={16} color={color} />
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Bar({
  value,
  max = 100,
  color = "var(--line)",
}: {
  value: number;
  max?: number;
  color?: string;
}) {
  return (
    <span className="meter" aria-hidden>
      <i
        style={{
          width: Math.min(100, max > 0 ? Math.max(0, (value / max) * 100) : 0) + "%",
          background: color,
        }}
      />
    </span>
  );
}

export function Switch<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="view-choice" role="group" aria-label={label}>
      {options.map(([id, title]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {title}
        </button>
      ))}
    </div>
  );
}
