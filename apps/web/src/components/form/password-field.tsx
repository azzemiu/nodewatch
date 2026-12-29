import { type KeyboardEvent as ReactKeyboardEvent, useState } from 'react';
import { FormField, type FormFieldProps } from '@/components/form/form-field';

type PasswordFieldProps = Omit<FormFieldProps, 'type' | 'control'> & {
  autoComplete: 'current-password' | 'new-password';
  /** What the button shows and hides. Needed when a form has two of these fields. */
  toggles?: string;
  isVisible: boolean;
  onVisibleChange: (isVisible: boolean) => void;
};

/** The form decides about the visibility, because it hides the password before sending it. */
export function PasswordField({
  toggles = 'password',
  isVisible,
  onVisibleChange,
  hint,
  ...props
}: PasswordFieldProps) {
  const [hasCapsLock, setHasCapsLock] = useState(false);
  const readCapsLock = ({ nativeEvent }: ReactKeyboardEvent) => {
    // Browsers send events without keys when they fill in a password.
    if (nativeEvent instanceof KeyboardEvent) {
      setHasCapsLock(nativeEvent.getModifierState('CapsLock'));
    }
  };
  return (
    <FormField
      {...props}
      type={isVisible ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      onKeyDown={readCapsLock}
      onKeyUp={readCapsLock}
      onBlur={() => setHasCapsLock(false)}
      className="pr-13"
      control={
        <button
          type="button"
          aria-controls={props.name}
          aria-label={`${isVisible ? 'Hide' : 'Show'} ${toggles}`}
          title={`${isVisible ? 'Hide' : 'Show'} ${toggles}`}
          // The field keeps the focus, so the keyboard of a phone stays open.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onVisibleChange(!isVisible)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground transition-[color,scale] ease-out hover:text-foreground focus-visible:-outline-offset-4 active:scale-90"
        >
          <Eye isCrossed={isVisible} />
        </button>
      }
      hint={hasCapsLock ? 'Caps Lock is on.' : hint}
    />
  );
}

/** The two icons of Lucide have different shapes. Here the line crosses the same eye. */
function Eye({ isCrossed }: { isCrossed: boolean }) {
  const offset = { strokeDashoffset: isCrossed ? 0 : 1 };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5 stroke-current"
    >
      <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
      <circle cx="12" cy="12" r="3" />
      <path
        d="M4 4 20 20"
        pathLength={1}
        strokeWidth={6}
        className="form-draw stroke-card"
        style={offset}
      />
      <path d="M4 4 20 20" pathLength={1} className="form-draw" style={offset} />
    </svg>
  );
}
