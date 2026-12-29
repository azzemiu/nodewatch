import { Button } from '@/components/ui/button';

interface ShowMoreProps {
  /** What the next page contains, such as "members". */
  what: string;
  onClick: () => void;
  isLoading: boolean;
  /** Text for users. What was loaded before stays. */
  problem?: string | undefined;
}

/** The end of a list that has more entries. A button, so that nothing loads by accident. */
export function ShowMore({ what, onClick, isLoading, problem }: ShowMoreProps) {
  return (
    <div className="flex flex-col items-center gap-2 border-t px-4 py-3">
      {problem !== undefined && (
        <p role="alert" className="type-small text-center text-destructive">
          {problem}
        </p>
      )}
      <Button
        variant="outline"
        size="sm"
        className="pointer-coarse:h-11"
        isLoading={isLoading}
        onClick={onClick}
      >
        {problem === undefined ? `Show more ${what}` : 'Try again'}
      </Button>
    </div>
  );
}
