import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface PickProps<Id extends string> {
  /** For screen readers. The shown value must explain itself. */
  label: string;
  value: Id;
  options: readonly { id: Id; label: string }[];
  onChange: (id: Id) => void;
}

/** A filter above a list. */
export function Pick<Id extends string>({ label, value, options, onChange }: PickProps<Id>) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const chosen = options.find(({ id }) => id === next);
        if (chosen) onChange(chosen.id);
      }}
    >
      <SelectTrigger aria-label={label} className="bg-card pointer-coarse:h-11!">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(({ id, label }) => (
          <SelectItem key={id} value={id} className="pointer-coarse:min-h-11">
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
