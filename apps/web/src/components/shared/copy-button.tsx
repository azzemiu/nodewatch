import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

interface CopyButtonProps {
  value: string;
  /** What it copies, such as "identifier". */
  what: string;
}

/** Browsers can refuse to copy. The value next to it can then be selected by hand. */
export function CopyButton({ value, what }: CopyButtonProps) {
  const [result, setResult] = useState<'copied' | 'refused'>();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 4_000);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult('copied');
    } catch {
      setResult('refused');
    }
  };
  return (
    <span className="flex flex-row-reverse items-center">
      <Button
        variant="outline"
        size="sm"
        aria-label={`Copy the ${what}`}
        className="pointer-coarse:h-11"
        onClick={() => void copy()}
      >
        {result === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        Copy
      </Button>
      <span role="status" className="type-caption mx-2 text-muted-foreground empty:mx-0">
        {result === 'copied' && 'Copied'}
        {result === 'refused' && 'Not copied. Select it instead.'}
      </span>
    </span>
  );
}
