import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

export interface ChoiceOption<Id extends string> {
  id: Id;
  label: string;
  /** What choosing it means, in one sentence. */
  text: string;
}

interface ChoiceProps<Id extends string> {
  label: string;
  options: readonly ChoiceOption<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  isReadOnly?: boolean;
}

/** One of a few options that need an explanation. The whole row can be pressed. */
export function Choice<Id extends string>({
  label,
  options,
  value,
  onChange,
  isReadOnly = false,
}: ChoiceProps<Id>) {
  const id = useId();
  return (
    <div>
      <p id={id} className="type-small mb-2 font-medium">
        {label}
      </p>
      <RadioGroup
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => {
          const chosen = options.find((option) => option.id === next);
          if (chosen && !isReadOnly) onChange(chosen.id);
        }}
        className="grid-cols-[minmax(0,1fr)] gap-0 divide-y overflow-hidden rounded-lg border bg-card"
      >
        {options.map((option) => (
          <label
            key={option.id}
            htmlFor={`${id}-${option.id}`}
            className="flex cursor-pointer gap-3 px-3.5 py-3 transition-colors hover:bg-accent has-data-[state=checked]:bg-accent"
          >
            <RadioGroupItem
              id={`${id}-${option.id}`}
              value={option.id}
              aria-labelledby={`${id}-${option.id}-label`}
              aria-describedby={`${id}-${option.id}-text`}
              className="mt-0.5"
            />
            <span className="type-small min-w-0 wrap-anywhere">
              <span id={`${id}-${option.id}-label`} className="block font-medium">
                {option.label}
              </span>
              <span id={`${id}-${option.id}-text`} className="block text-muted-foreground">
                {option.text}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
