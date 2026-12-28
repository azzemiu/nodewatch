import { createContext, type FormEvent, type ReactNode, use, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  type AssetKind,
  canManageRole,
  canWork,
  dayOf,
  KINDS,
  plural,
  type Role,
  ROLES,
} from './model';
import { workOf } from './menus';
import { Key } from './parts';
import { useApp } from './use-app';

type Open =
  | { type: 'invite' }
  | { type: 'task'; assigneeId?: string; dueIn?: number }
  | { type: 'asset' }
  | { type: 'resolve'; incidentId: string }
  | { type: 'remove'; personId: string }
  | { type: 'shortcuts' };

const DialogContext = createContext<(dialog: Open) => void>(() => undefined);
export const useDialog = () => use(DialogContext);

/** The dialogs that all concepts share. Each concept gives them its own shape through tokens. */
export function DialogProvider({ children }: { children: ReactNode }) {
  // The last dialog stays while it closes.
  const [dialog, setDialog] = useState<Open>({ type: 'shortcuts' });
  const [isOpen, setOpen] = useState(false);
  const show = useMemo(
    () => (next: Open) => {
      setDialog(next);
      setOpen(true);
    },
    [],
  );
  const close = () => setOpen(false);
  return (
    <DialogContext value={show}>
      {children}
      {dialog.type === 'remove' ? (
        <AlertDialog open={isOpen} onOpenChange={setOpen}>
          <AlertDialogContent>
            <RemoveMember personId={dialog.personId} />
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <Dialog open={isOpen} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-md">
            {dialog.type === 'invite' && <Invite onDone={close} />}
            {dialog.type === 'task' && <NewTask {...dialog} onDone={close} />}
            {dialog.type === 'asset' && <NewAsset onDone={close} />}
            {dialog.type === 'resolve' && <Resolve incidentId={dialog.incidentId} onDone={close} />}
            {dialog.type === 'shortcuts' && <Shortcuts />}
          </DialogContent>
        </Dialog>
      )}
    </DialogContext>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="type-small text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
const invalid = (id: string, error: string | undefined) =>
  error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
const textOf = (event: FormEvent<HTMLFormElement>, name: string) => {
  const value = new FormData(event.currentTarget).get(name);
  return typeof value === 'string' ? value.trim() : '';
};

function Invite({ onDone }: { onDone: () => void }) {
  const { workspace, role, change } = useApp();
  const [error, setError] = useState<string>();
  const [chosen, setChosen] = useState<Role>('MEMBER');
  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const email = textOf(event, 'email').toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email)) {
          setError('Enter an address such as sam@example.com');
        } else if (workspace.members.some((member) => member.email === email)) {
          setError('This person is already a member');
        } else if (workspace.invitations.some((invitation) => invitation.email === email)) {
          setError('This address already has a pending invitation');
        } else {
          change({ type: 'invite', email, role: chosen }, `Invitation for ${email} created`);
          onDone();
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Invite to {workspace.name}</DialogTitle>
        <DialogDescription>
          They join after they accept with this address. The invitation ends after 7 days.
        </DialogDescription>
      </DialogHeader>
      <Field id="invite-email" label="Email address" error={error}>
        <Input
          id="invite-email"
          name="email"
          type="email"
          autoComplete="off"
          placeholder="sam@example.com"
          onChange={() => setError(undefined)}
          {...invalid('invite-email', error)}
        />
      </Field>
      <fieldset>
        <legend className="type-label mb-2">Role</legend>
        <RadioGroup value={chosen} onValueChange={(value) => setChosen(value as Role)}>
          {ROLES.filter(({ id }) => canManageRole(role, id)).map(({ id, label, can }) => (
            <Label key={id} className="items-start gap-3 rounded-md py-1 font-normal">
              <RadioGroupItem value={id} className="mt-0.5" />
              <span>
                <span className="font-medium">{label}</span>
                <span className="block text-muted-foreground">{can}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      <DialogFooter>
        <Button type="submit">Send invitation</Button>
      </DialogFooter>
    </form>
  );
}

function PersonSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { workspace } = useApp();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Nobody yet</SelectItem>
        {workspace.members
          .filter(({ role }) => canWork(role))
          .map((member) => (
            <SelectItem key={member.id} value={member.id}>
              {member.name}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}

function NewTask({
  assigneeId = 'none',
  dueIn,
  onDone,
}: {
  assigneeId?: string;
  dueIn?: number;
  onDone: () => void;
}) {
  const { change } = useApp();
  const [error, setError] = useState<string>();
  const [person, setPerson] = useState(assigneeId);
  const [due, setDue] = useState(dueIn === undefined ? 'none' : String(dueIn));
  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const title = textOf(event, 'title');
        if (!title) {
          setError('Write what has to be done');
          return;
        }
        change(
          {
            type: 'add-task',
            title,
            assigneeId: person === 'none' ? undefined : person,
            dueIn: due === 'none' ? undefined : Number(due),
          },
          'Task added',
        );
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>New task</DialogTitle>
        <DialogDescription>
          Planned work. Tasks for outages are created automatically.
        </DialogDescription>
      </DialogHeader>
      <Field id="task-title" label="What has to be done?" error={error}>
        <Input
          id="task-title"
          name="title"
          autoComplete="off"
          onChange={() => setError(undefined)}
          {...invalid('task-title', error)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="task-person" label="Assignee">
          <PersonSelect id="task-person" value={person} onChange={setPerson} />
        </Field>
        <Field id="task-due" label="Due">
          <Select value={due} onValueChange={setDue}>
            <SelectTrigger id="task-due" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No date</SelectItem>
              {[0, 1, 2, 3, 4, 7].map((days) => (
                <SelectItem key={days} value={String(days)}>
                  {days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dayOf(days).weekday},{' '}
                  {dayOf(days).date}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <DialogFooter>
        <Button type="submit">Add task</Button>
      </DialogFooter>
    </form>
  );
}

function NewAsset({ onDone }: { onDone: () => void }) {
  const { change, me } = useApp();
  const [errors, setErrors] = useState<{ name?: string; address?: string }>({});
  const [kind, setKind] = useState<AssetKind>('SERVICE');
  const [person, setPerson] = useState(me.id);
  const [hasMonitor, setHasMonitor] = useState(true);
  const isService = kind === 'SERVICE';
  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const name = textOf(event, 'name');
        const address = textOf(event, 'address').replace(/^https?:\/\//, '');
        const found = {
          ...(!name && { name: 'Enter a name' }),
          ...(!address && { address: 'Enter an address' }),
        };
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        change(
          {
            type: 'add-asset',
            name,
            kind,
            address,
            ownerId: person === 'none' ? undefined : person,
            hasMonitor: isService && hasMonitor,
          },
          `${name} added`,
        );
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Add an asset</DialogTitle>
        <DialogDescription>
          Services can be checked every minute. Other assets are listed with their owner.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="asset-name" label="Name" error={errors.name}>
          <Input
            id="asset-name"
            name="name"
            autoComplete="off"
            {...invalid('asset-name', errors.name)}
          />
        </Field>
        <Field id="asset-kind" label="Kind">
          <Select value={kind} onValueChange={(value) => setKind(value as AssetKind)}>
            <SelectTrigger id="asset-kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(KINDS).map(([id, { one }]) => (
                <SelectItem key={id} value={id}>
                  {one}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field
        id="asset-address"
        label={isService ? 'Address to check' : 'Address'}
        error={errors.address}
      >
        <Input
          id="asset-address"
          name="address"
          autoComplete="off"
          placeholder={isService ? 'status.example.com/health' : '10.20.1.30'}
          {...invalid('asset-address', errors.address)}
        />
      </Field>
      <Field id="asset-owner" label="Owner">
        <PersonSelect id="asset-owner" value={person} onChange={setPerson} />
      </Field>
      {isService && (
        <Label className="justify-between font-normal">
          <span>
            <span className="font-medium">Check every minute</span>
            <span className="block text-muted-foreground">Three failures open an incident</span>
          </span>
          <Switch checked={hasMonitor} onCheckedChange={setHasMonitor} />
        </Label>
      )}
      <DialogFooter>
        <Button type="submit">Add asset</Button>
      </DialogFooter>
    </form>
  );
}

function Resolve({ incidentId, onDone }: { incidentId: string; onDone: () => void }) {
  const { workspace, change } = useApp();
  const [error, setError] = useState<string>();
  const incident = workspace.incidents.find(({ id }) => id === incidentId);
  const name = workspace.assets.find(({ id }) => id === incident?.assetId)?.name;
  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const outcome = textOf(event, 'outcome');
        if (!outcome) {
          setError('Write down the outcome. It helps with the next outage');
          return;
        }
        change({ type: 'resolve', incidentId, outcome }, `${name} resolved`);
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Resolve {name}</DialogTitle>
        <DialogDescription>
          The service answers again. Resolving closes the incident and finishes its task.
        </DialogDescription>
      </DialogHeader>
      <Field id="outcome" label="What was the cause, and what fixed it?" error={error}>
        <Textarea
          id="outcome"
          name="outcome"
          rows={4}
          onChange={() => setError(undefined)}
          {...invalid('outcome', error)}
        />
      </Field>
      <DialogFooter>
        <Button type="submit">Resolve incident</Button>
      </DialogFooter>
    </form>
  );
}

function RemoveMember({ personId }: { personId: string }) {
  const { workspace, change, go } = useApp();
  const member = workspace.members.find(({ id }) => id === personId);
  const tasks = workOf(workspace.tasks, personId).length;
  const assets = workspace.assets.filter(({ ownerId }) => ownerId === personId).length;
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Remove {member?.name}?</AlertDialogTitle>
        <AlertDialogDescription>
          They lose access to {workspace.name} at once. {plural(tasks, 'open task')} and{' '}
          {plural(assets, 'asset')} will have nobody.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          onClick={() => {
            change({ type: 'remove-member', personId }, `${member?.name} removed`);
            go({ screen: 'members' });
          }}
        >
          Remove member
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

const SHORTCUTS: [string[], string][] = [
  [['Ctrl', 'K'], 'Search and commands'],
  [['G', 'O'], 'Overview'],
  [['G', 'A'], 'Assets'],
  [['G', 'I'], 'Incidents'],
  [['G', 'T'], 'Tasks'],
  [['G', 'M'], 'Members'],
  [['W'], 'Switch workspace'],
  [['C'], 'New task'],
  [['?'], 'This list'],
];
const OWN_SHORTCUTS: Record<string, [string[], string][]> = {
  '1': [
    [['←', '→'], 'Move the time line by a minute, with Shift by ten'],
    [['N'], 'Back to now'],
  ],
  '2': [
    [['J', 'K'], 'Next and previous entry'],
    [['E'], 'Take the suggested step'],
  ],
  '3': [[['1', 'to', '4'], 'Choose a lens']],
};
function Shortcuts() {
  const { concept } = useApp();
  return (
    <>
      <DialogHeader>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>They work while no field has the focus.</DialogDescription>
      </DialogHeader>
      <dl className="grid gap-2">
        {[...(OWN_SHORTCUTS[concept] ?? []), ...SHORTCUTS].map(([keys, label]) => (
          <div key={label} className="type-small flex items-center justify-between gap-4">
            <dt>{label}</dt>
            <dd className="flex gap-1">
              {keys.map((key) => (
                <Key key={key}>{key}</Key>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** The rules for names of workspaces, as in the API. */
export function useWorkspaceForm(onCreated?: (id: string) => void) {
  const { dispatch, go, world } = useApp();
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [isPending, setPending] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isPending) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name');
      return;
    }
    if (trimmed.length > 60) {
      setError(`Use 60 characters at most. These are ${trimmed.length}`);
      return;
    }
    setPending(true);
    // As long as the real request may take.
    setTimeout(() => {
      const id = `own-${world.workspaces.length + 1}`;
      dispatch({ type: 'create', id, name: trimmed });
      setPending(false);
      if (onCreated) onCreated(id);
      else go({ screen: 'overview', ws: id });
      toast.success(`${trimmed} created`, { description: 'You are the owner.' });
    }, 600);
  };
  return {
    name,
    error,
    isPending,
    submit,
    setName: (value: string) => {
      setName(value);
      setError(undefined);
    },
  };
}
