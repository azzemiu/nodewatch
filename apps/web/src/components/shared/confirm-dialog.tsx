import type { ReactNode } from 'react';
import { FormMessage } from '@/components/form/form-message';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useReturnFocus } from '@/lib/use-return-focus';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** What happens, and what does not. */
  children: ReactNode;
  /** Names the action, such as "Remove member". Without it, the dialog only explains. */
  action?: string;
  pendingAction?: string;
  cancel?: string;
  onConfirm?: () => void;
  isPending?: boolean;
  isBlocked?: boolean;
  /** Text for users. The dialog stays open, so that they can try again. */
  problem?: string | undefined;
}

/** For actions that cannot be undone. It stays open until the result is known. */
export function ConfirmDialog({
  isOpen,
  onClose,
  title,
  children,
  action,
  pendingAction = action,
  cancel = 'Cancel',
  onConfirm,
  isPending = false,
  isBlocked = false,
  problem,
}: ConfirmDialogProps) {
  const focus = useReturnFocus();
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
    >
      <AlertDialogContent {...focus} aria-busy={isPending}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2 wrap-anywhere">{children}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {action && (
          <div className="-my-2 grid">
            <FormMessage role="alert" isError text={isPending ? undefined : problem} />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="pointer-coarse:h-11" aria-disabled={isPending}>
            {cancel}
          </AlertDialogCancel>
          {action && (
            <Button
              variant="destructive"
              className="h-auto min-h-9 whitespace-normal pointer-coarse:min-h-11"
              isLoading={isPending}
              aria-disabled={isBlocked || undefined}
              onClick={() => {
                // It can still be pressed while it closes, for example with a key that is held.
                if (isOpen && !isBlocked) onConfirm?.();
              }}
            >
              {isPending ? pendingAction : action}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
