import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { onlyInPrototype } from './menus';
import { roleLabel } from './model';
import { useApp } from './use-app';

function Row({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-3 border-b py-6 last:border-b-0 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <div>
        <h2 className="type-h4">{title}</h2>
        <p className="type-small mt-1 text-pretty text-muted-foreground">{text}</p>
      </div>
      <div className="flex flex-col items-start gap-3">{children}</div>
    </section>
  );
}

/** The same content in all concepts, because settings are a form everywhere. */
export function SettingsContent() {
  const { workspace, role, canManage, change, me } = useApp();
  const [name, setName] = useState(workspace.name);
  const trimmed = name.trim();
  const isValid = trimmed.length > 0 && trimmed.length <= 60;
  return (
    <div>
      <Row
        title="Workspace name"
        text={
          canManage ? 'Everybody in the workspace sees it.' : 'Owners and admins can change it.'
        }
      >
        <form
          className="flex w-full max-w-md items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (isValid && trimmed !== workspace.name) {
              change({ type: 'rename', name: trimmed }, 'Workspace renamed');
            }
          }}
        >
          <div className="flex-1">
            <Label htmlFor="workspace-name" className="sr-only">
              Name
            </Label>
            <Input
              id="workspace-name"
              value={name}
              readOnly={!canManage}
              aria-invalid={!isValid}
              onChange={({ target }) => setName(target.value)}
            />
          </div>
          {canManage && (
            <Button
              type="submit"
              variant="secondary"
              disabled={!isValid || trimmed === workspace.name}
            >
              Rename
            </Button>
          )}
        </form>
      </Row>
      <Row title="Appearance" text="Applies to this browser, in all workspaces.">
        <ThemeSwitch />
      </Row>
      <Row title="Your account" text="The same in all workspaces.">
        <p className="type-small">
          {me.name}
          <span className="block text-muted-foreground">{me.email}</span>
        </p>
        <Button variant="outline" size="sm" onClick={() => onlyInPrototype('Changing the account')}>
          Edit account
        </Button>
      </Row>
      <Row
        title={role === 'OWNER' ? 'Transfer or delete' : 'Leave'}
        text={
          role === 'OWNER'
            ? 'The owner can hand over the workspace, or delete it and restore it for 30 days.'
            : `You are ${roleLabel(role)} here. Leaving gives your tasks and assets back to the team.`
        }
      >
        {role === 'OWNER' ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onlyInPrototype('Transferring the workspace')}
            >
              Transfer ownership
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => onlyInPrototype('Deleting the workspace')}
            >
              Delete workspace
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => onlyInPrototype('Leaving the workspace')}
          >
            Leave workspace
          </Button>
        )}
      </Row>
    </div>
  );
}
