import { ChevronDown } from 'lucide-react';
import {
  createContext,
  type FormEvent,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useApp } from './app';
import {
  type Asset,
  type AssetKind,
  canManageRole,
  dueText,
  duration,
  type Importance,
  IMPORTANCES,
  type Incident,
  invitationStatus,
  KINDS,
  longDate,
  type Member,
  outageOf,
  plural,
  PRIORITIES,
  PRIORITY,
  type Priority,
  type Role,
  roleLabel,
  ROLES,
  SEVERITY,
  type Task,
  TASK_STATES,
  type TaskState,
  type Workspace,
} from './model';
import { Chooser, Kbd, PersonChooser, Planned, Who } from './parts';
import { useReturnFocus } from './use-return-focus';

export type Dialogue =
  | { type: 'task'; task?: Task; assetId?: string; state?: TaskState; incidentId?: string }
  | { type: 'asset'; asset?: Asset }
  | { type: 'invite' }
  | { type: 'resolve'; incident: Incident }
  | { type: 'role'; member: Member; role: Role }
  | { type: 'remove'; member: Member }
  | { type: 'transfer'; member?: Member }
  | { type: 'create-workspace' }
  | { type: 'delete-workspace' }
  | { type: 'restore'; workspace: Workspace }
  | { type: 'leave' }
  | { type: 'shortcuts' }
  | { type: 'unavailable'; what: string };

const DialogContext = createContext<(dialogue: Dialogue) => void>(() => undefined);
export const useDialog = () => use(DialogContext);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Dialogue>();
  // Stays while the dialog leaves.
  const [last, setLast] = useState<Dialogue>();
  const { remember, restore } = useReturnFocus();
  const show = useCallback(
    (dialogue: Dialogue) => {
      if (dialogue.type === 'unavailable') {
        toast(`${dialogue.what} is not part of this prototype`, {
          description: 'The control shows where it will be.',
        });
        return;
      }
      remember();
      setLast(dialogue);
      setOpen(dialogue);
    },
    [remember],
  );
  const close = useCallback(() => setOpen(undefined), []);
  return (
    <DialogContext value={show}>
      {children}
      <Dialog open={open !== undefined} onOpenChange={(isOpen) => !isOpen && close()}>
        <DialogContent
          onCloseAutoFocus={restore}
          className={cn('gap-5', last?.type === 'asset' && 'sm:max-w-xl')}
        >
          {last && <Body dialogue={last} close={close} />}
        </DialogContent>
      </Dialog>
    </DialogContext>
  );
}
function Body({ dialogue, close }: { dialogue: Dialogue; close: () => void }) {
  switch (dialogue.type) {
    case 'task':
      return <TaskForm {...dialogue} close={close} />;
    case 'asset':
      return <AssetForm asset={dialogue.asset} close={close} />;
    case 'invite':
      return <InviteForm close={close} />;
    case 'resolve':
      return <ResolveForm incident={dialogue.incident} close={close} />;
    case 'role':
      return <RoleForm {...dialogue} close={close} />;
    case 'remove':
      return <RemoveForm member={dialogue.member} close={close} />;
    case 'transfer':
      return <TransferForm member={dialogue.member} close={close} />;
    case 'create-workspace':
      return <CreateWorkspaceForm close={close} />;
    case 'delete-workspace':
      return <DeleteForm close={close} />;
    case 'restore':
      return <RestoreForm workspace={dialogue.workspace} close={close} />;
    case 'leave':
      return <LeaveForm close={close} />;
    case 'shortcuts':
      return <Shortcuts />;
    case 'unavailable':
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Parts of forms

type Errors = Record<string, string | undefined>;

/** Checks when somebody submits, moves the focus to the first error, and waits like a request. */
export function useForm(check: (data: FormData) => Errors, submit: () => void) {
  const [errors, setErrors] = useState<Errors>({});
  const [isBusy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy) return;
    const form = event.currentTarget;
    const found = check(new FormData(form));
    setErrors(found);
    const first = Object.keys(found).find((name) => found[name]);
    if (first) {
      form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    timer.current = setTimeout(submit, 350);
  };
  const clear = (name: string) => {
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
  };
  return { errors, isBusy, onSubmit, clear };
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  children: (props: {
    id: string;
    'aria-describedby': string | undefined;
    'aria-invalid': boolean | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const text = error ?? hint;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label id={`${id}-label`} htmlFor={id}>
        {label}
      </Label>
      {children({
        id,
        'aria-describedby': text ? `${id}-text` : undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {text && (
        <p
          id={`${id}-text`}
          role={error ? 'alert' : undefined}
          className={cn('type-caption', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {text}
        </p>
      )}
    </div>
  );
}

const SELECT =
  'type-small flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left data-[state=open]:border-ring pointer-coarse:h-11';

/** For a button that opens a list: its name is the label and the chosen value. */
const pick = (props: {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': boolean | undefined;
}) => ({
  id: props.id,
  'aria-labelledby': `${props.id}-label ${props.id}`,
  'aria-describedby': props['aria-describedby'],
  className: cn(SELECT, props['aria-invalid'] && 'border-destructive'),
});

/** The control of the platform, which is the best one on phones. */
function Choice<Id extends string>({
  options,
  value,
  onChange,
  ...props
}: {
  id: string;
  options: readonly { id: Id; label: string }[];
  value: Id;
  onChange: (id: Id) => void;
}) {
  return (
    <span className="relative">
      <select
        {...props}
        value={value}
        onChange={({ target }) => onChange(target.value as Id)}
        className={cn(SELECT, 'appearance-none pr-8')}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id} className="bg-popover">
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}

function Title({ children, text }: { children: ReactNode; text?: ReactNode }) {
  return (
    <DialogHeader>
      <DialogTitle>{children}</DialogTitle>
      <DialogDescription className={cn(!text && 'sr-only')}>{text ?? 'Form'}</DialogDescription>
    </DialogHeader>
  );
}
function Buttons({
  close,
  submit,
  isBusy,
  isDestructive = false,
}: {
  close: () => void;
  submit: string;
  isBusy: boolean;
  isDestructive?: boolean;
}) {
  return (
    <DialogFooter>
      <Button variant="outline" onClick={close}>
        Cancel
      </Button>
      <Button type="submit" isLoading={isBusy} variant={isDestructive ? 'destructive' : 'default'}>
        {submit}
      </Button>
    </DialogFooter>
  );
}

/** Like the API: the name of the workspace and the password for changes that are hard to undo. */
function useConfirmation(name: string) {
  const [typed, setTyped] = useState('');
  return {
    // The password stays out of the state.
    check: (data: FormData): Errors => ({
      name: typed.trim() === name ? undefined : `Type “${name}” exactly`,
      password: data.get('password') ? undefined : 'Enter your password',
    }),
    typed,
    setTyped,
  };
}
function Confirmation({
  name,
  state,
  errors,
  clear,
}: {
  name?: string;
  state: ReturnType<typeof useConfirmation>;
  errors: Errors;
  clear: (name: string) => void;
}) {
  return (
    <>
      {name !== undefined && (
        <Field
          label={
            <span>
              Type <strong>{name}</strong> to confirm
            </span>
          }
          error={errors['name']}
        >
          {(props) => (
            <Input
              {...props}
              name="name"
              autoComplete="off"
              value={state.typed}
              onChange={({ target }) => {
                state.setTyped(target.value);
                clear('name');
              }}
            />
          )}
        </Field>
      )}
      <Field
        label="Your password"
        hint="Prototype: type anything except a real password. Nothing is checked or kept."
        error={errors['password']}
      >
        {(props) => (
          <Input
            {...props}
            name="password"
            type="password"
            autoComplete="off"
            onChange={() => clear('password')}
          />
        )}
      </Field>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Forms

const DATES = [undefined, 0, 1, 2, 3, 7, 14, 30];

function TaskForm({
  task,
  assetId,
  state = 'TODO',
  close,
}: {
  task?: Task;
  assetId?: string;
  state?: TaskState;
  close: () => void;
}) {
  const { change, workspace, personOf, assetOf, go } = useApp();
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [asset, setAsset] = useState(task?.assetId ?? assetId);
  const [person, setPerson] = useState(task?.assigneeId);
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'NORMAL');
  const [column, setColumn] = useState<TaskState>(task?.state ?? state);
  const [due, setDue] = useState(task?.dueIn);
  const dates = DATES.includes(due) ? DATES : [...DATES, due];
  const form = useForm(
    () => ({ title: title.trim() ? undefined : 'Say what has to be done' }),
    () => {
      const next = {
        title: title.trim(),
        description: description.trim() || undefined,
        assetId: asset,
        priority,
        dueIn: due,
      };
      if (task) {
        change({ type: 'edit-task', id: task.id, next, what: 'details' }, 'Task saved');
      } else {
        const id = `T-${workspace.tasks.length + 1}`;
        change({ type: 'add-task', task: { ...next, assigneeId: person, state: column } });
        toast('Task created', {
          action: { label: 'Open', onClick: () => go({ screen: 'tasks', item: id }) },
        });
      }
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title>{task ? 'Edit task' : 'Create task'}</Title>
      <div className="flex flex-col gap-4">
        <Field label="Title" error={form.errors['title']}>
          {(props) => (
            <Input
              {...props}
              name="title"
              autoFocus
              value={title}
              onChange={({ target }) => {
                setTitle(target.value);
                form.clear('title');
              }}
            />
          )}
        </Field>
        <Field label="Description">
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              value={description}
              onChange={({ target }) => setDescription(target.value)}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {!task && (
            <Field label="Assignee">
              {(props) => (
                <PersonChooser label="Assignee" value={person} onSelect={setPerson}>
                  <button type="button" {...pick(props)}>
                    <Who person={personOf(person)} />
                    <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
                  </button>
                </PersonChooser>
              )}
            </Field>
          )}
          <Field label="Asset">
            {(props) => (
              <Chooser
                label="Asset"
                value={asset ?? ''}
                options={[
                  { id: '', label: 'None' },
                  ...workspace.assets.map(({ id, name, address }) => ({
                    id,
                    label: name,
                    hint: address,
                  })),
                ]}
                onSelect={(id) => setAsset(id || undefined)}
              >
                <button type="button" {...pick(props)}>
                  <span className={cn('truncate', !asset && 'text-muted-foreground')}>
                    {assetOf(asset)?.name ?? 'None'}
                  </span>
                  <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
                </button>
              </Chooser>
            )}
          </Field>
          <Field label="Priority">
            {({ id }) => (
              <Choice
                id={id}
                value={priority}
                onChange={setPriority}
                options={PRIORITIES.map((entry) => ({ id: entry, label: PRIORITY[entry] }))}
              />
            )}
          </Field>
          <Field label="Due">
            {({ id }) => (
              <Choice
                id={id}
                value={String(due)}
                onChange={(value) => setDue(value === 'undefined' ? undefined : Number(value))}
                options={dates.map((date) => ({ id: String(date), label: dueText(date) }))}
              />
            )}
          </Field>
          {!task && (
            <Field label="Status">
              {({ id }) => (
                <Choice id={id} value={column} onChange={setColumn} options={TASK_STATES} />
              )}
            </Field>
          )}
        </div>
      </div>
      <Buttons close={close} submit={task ? 'Save changes' : 'Create task'} isBusy={form.isBusy} />
    </form>
  );
}

const INTERVALS = [1, 5, 15].map((minutes) => ({
  id: String(minutes),
  label: `Every ${minutes === 1 ? 'minute' : `${minutes} minutes`}`,
}));
const TIMEOUTS = [2, 5, 10, 30].map((seconds) => ({
  id: String(seconds),
  label: `${seconds} seconds`,
}));

function AssetForm({ asset, close }: { asset: Asset | undefined; close: () => void }) {
  const { change, personOf } = useApp();
  const [name, setName] = useState(asset?.name ?? '');
  const [kind, setKind] = useState<AssetKind>(asset?.kind ?? 'SERVICE');
  const [address, setAddress] = useState(asset?.address ?? '');
  const [importance, setImportance] = useState<Importance>(asset?.importance ?? 'NORMAL');
  const [owner, setOwner] = useState(asset?.ownerId);
  const [isMonitored, setMonitored] = useState(asset ? asset.monitor !== undefined : true);
  const [url, setUrl] = useState(asset?.monitor?.url ?? '');
  const [interval, setInterval] = useState(String(asset?.monitor?.interval ?? 1));
  const [timeout, setTimeout] = useState(String(asset?.monitor?.timeout ?? 5));
  const [expected, setExpected] = useState(String(asset?.monitor?.expected ?? 200));
  const form = useForm(
    () => ({
      assetName: name.trim() ? undefined : 'Give it a name',
      url:
        !isMonitored || /^https?:\/\/[^\s/]+/.test(url.trim())
          ? undefined
          : 'Enter an address that starts with https:// or http://',
      expected:
        !isMonitored || /^[1-5]\d\d$/.test(expected) ? undefined : 'Enter a status from 100 to 599',
    }),
    () => {
      const next = {
        name: name.trim(),
        kind,
        address: address.trim() || url.replace(/^https?:\/\//, '').split('/')[0]!,
        importance,
        site: asset?.site ?? 'Hamburg',
        ownerId: owner,
        monitor: isMonitored
          ? {
              url: url.trim(),
              interval: Number(interval),
              timeout: Number(timeout),
              expected: Number(expected),
            }
          : undefined,
      };
      if (asset) change({ type: 'edit-asset', id: asset.id, asset: next }, `${next.name} saved`);
      else change({ type: 'add-asset', asset: next }, `${next.name} added`);
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title>{asset ? `Edit ${asset.name}` : 'Add asset'}</Title>
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" error={form.errors['assetName']}>
            {(props) => (
              <Input
                {...props}
                name="assetName"
                autoFocus
                value={name}
                onChange={({ target }) => {
                  setName(target.value);
                  form.clear('assetName');
                }}
              />
            )}
          </Field>
          <Field label="Type">
            {({ id }) => (
              <Choice
                id={id}
                value={kind}
                onChange={setKind}
                options={(Object.keys(KINDS) as AssetKind[]).map((entry) => ({
                  id: entry,
                  label: KINDS[entry].one,
                }))}
              />
            )}
          </Field>
          <Field label="Owner" hint="Receives the task when it goes down">
            {(props) => (
              <PersonChooser label="Owner" value={owner} onSelect={setOwner}>
                <button type="button" {...pick(props)}>
                  <Who person={personOf(owner)} />
                  <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
                </button>
              </PersonChooser>
            )}
          </Field>
          <Field
            label={
              <>
                Importance <Planned />
              </>
            }
            hint="Becomes the severity of its incidents"
          >
            {({ id }) => (
              <Choice
                id={id}
                value={importance}
                onChange={setImportance}
                options={IMPORTANCES.map((entry) => ({ id: entry, label: SEVERITY[entry] }))}
              />
            )}
          </Field>
          <Field label="Address" hint="Host name or IP address, for the inventory">
            {(props) => (
              <Input
                {...props}
                value={address}
                onChange={({ target }) => setAddress(target.value)}
              />
            )}
          </Field>
        </div>
        <fieldset className="flex flex-col gap-4 border-t pt-4">
          <Label className="flex items-center justify-between gap-4">
            <span>
              Monitor it
              <span className="type-caption block font-normal text-muted-foreground">
                Three failed checks in a row open an incident
              </span>
            </span>
            <Switch checked={isMonitored} onCheckedChange={setMonitored} />
          </Label>
          {isMonitored && (
            <>
              <Field label="Address to check" error={form.errors['url']}>
                {(props) => (
                  <Input
                    {...props}
                    name="url"
                    type="url"
                    placeholder="https://portal.example.com/health"
                    value={url}
                    onChange={({ target }) => {
                      setUrl(target.value);
                      form.clear('url');
                    }}
                  />
                )}
              </Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Interval">
                  {({ id }) => (
                    <Choice id={id} value={interval} onChange={setInterval} options={INTERVALS} />
                  )}
                </Field>
                <Field label="Timeout">
                  {({ id }) => (
                    <Choice id={id} value={timeout} onChange={setTimeout} options={TIMEOUTS} />
                  )}
                </Field>
                <Field label="Expected status" error={form.errors['expected']}>
                  {(props) => (
                    <Input
                      {...props}
                      name="expected"
                      inputMode="numeric"
                      value={expected}
                      onChange={({ target }) => {
                        setExpected(target.value);
                        form.clear('expected');
                      }}
                    />
                  )}
                </Field>
              </div>
            </>
          )}
        </fieldset>
      </div>
      <Buttons close={close} submit={asset ? 'Save changes' : 'Add asset'} isBusy={form.isBusy} />
    </form>
  );
}

/** Roles as a list with their meaning, because the names alone do not explain it. */
function RoleChoice({
  value,
  onChange,
  roles,
}: {
  value: Role;
  onChange: (role: Role) => void;
  roles: Role[];
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="type-label mb-1.5">Role</legend>
      <div className="divide-y rounded-md border border-input">
        {ROLES.filter(({ id }) => roles.includes(id)).map(({ id, label, text }) => (
          <label
            key={id}
            className="type-small flex cursor-pointer items-start gap-3 px-3 py-2.5 has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name={name}
              checked={value === id}
              onChange={() => onChange(id)}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <span className="block font-medium">{label}</span>
              <span className="text-muted-foreground">{text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function InviteForm({ close }: { close: () => void }) {
  const { change, workspace, role, now, go } = useApp();
  const [email, setEmail] = useState('');
  const [offered, setOffered] = useState<Role>('MEMBER');
  const address = email.trim().toLowerCase();
  const roles = ROLES.map(({ id }) => id).filter((id) => canManageRole(role, id));
  const form = useForm(
    () => ({
      email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
        ? 'Enter an address such as name@example.com'
        : workspace.members.some((member) => member.email === address)
          ? 'This person is already a member'
          : workspace.invitations.some(
                (entry) => entry.email === address && invitationStatus(entry, now) === 'PENDING',
              )
            ? 'There is an open invitation. You can send it again from the list'
            : undefined,
    }),
    () => {
      change({ type: 'invite', email: address, role: offered as 'MEMBER' });
      // The API does not know yet whether the email will be sent.
      toast('Invitation created', {
        description: 'The list shows whether the email could be sent.',
        action: {
          label: 'Show',
          onClick: () => go({ screen: 'members', view: 'invitations' }),
        },
      });
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title text="Only an account with this address can accept, within 7 days.">
        Invite to {workspace.name}
      </Title>
      <Field label="Email address" error={form.errors['email']}>
        {(props) => (
          <Input
            {...props}
            name="email"
            type="email"
            autoFocus
            autoComplete="off"
            value={email}
            onChange={({ target }) => {
              setEmail(target.value);
              form.clear('email');
            }}
          />
        )}
      </Field>
      <RoleChoice value={offered} onChange={setOffered} roles={roles} />
      <Buttons close={close} submit="Invite" isBusy={form.isBusy} />
    </form>
  );
}

function ResolveForm({ incident, close }: { incident: Incident; close: () => void }) {
  const { change, assetOf, now } = useApp();
  const [outcome, setOutcome] = useState('');
  const [hasFollowUp, setFollowUp] = useState(false);
  const [followUp, setFollowUpText] = useState('');
  const name = assetOf(incident.assetId)?.name;
  const form = useForm(
    () => ({
      outcome: outcome.trim() ? undefined : 'Write down what happened. It helps next time',
      followUp: !hasFollowUp || followUp.trim() ? undefined : 'Say what should be done',
    }),
    () => {
      change(
        {
          type: 'resolve',
          id: incident.id,
          outcome: outcome.trim(),
          followUp: hasFollowUp ? followUp.trim() : undefined,
        },
        `${name} resolved`,
      );
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title
        text={`It was down for ${duration(outageOf(incident, now))} and answers again. Resolving also finishes its task.`}
      >
        Resolve {name}
      </Title>
      <Field label="What was the cause, and what fixed it?" error={form.errors['outcome']}>
        {(props) => (
          <Textarea
            {...props}
            name="outcome"
            autoFocus
            rows={4}
            value={outcome}
            onChange={({ target }) => {
              setOutcome(target.value);
              form.clear('outcome');
            }}
          />
        )}
      </Field>
      <div className="flex flex-col gap-3">
        <Label className="flex items-center justify-between gap-4">
          Add a follow-up task
          <Switch checked={hasFollowUp} onCheckedChange={setFollowUp} />
        </Label>
        {hasFollowUp && (
          <Field label="Task" hint="For you, due in a week" error={form.errors['followUp']}>
            {(props) => (
              <Input
                {...props}
                name="followUp"
                value={followUp}
                onChange={({ target }) => {
                  setFollowUpText(target.value);
                  form.clear('followUp');
                }}
              />
            )}
          </Field>
        )}
      </div>
      <Buttons close={close} submit="Resolve incident" isBusy={form.isBusy} />
    </form>
  );
}

function useWork(member: Member) {
  const { load } = useApp();
  const work = load.get(member.id);
  const tasks = work?.tasks.length ?? 0;
  const assets = work?.assets.length ?? 0;
  return tasks + assets === 0
    ? 'They have no open work.'
    : `${plural(tasks, 'open task')} and ${plural(assets, 'asset')} will have nobody.`;
}

function RoleForm({ member, role, close }: { member: Member; role: Role; close: () => void }) {
  const { change } = useApp();
  const work = useWork(member);
  const form = useForm(
    () => ({}),
    () => {
      change(
        { type: 'set-role', memberId: member.id, role },
        `${member.name} is ${roleLabel(role)} now`,
      );
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} className="contents">
      <Title text={`Viewers see everything and cannot receive work. ${work}`}>
        Make {member.name} a viewer?
      </Title>
      <Buttons close={close} submit="Make viewer" isBusy={form.isBusy} />
    </form>
  );
}

function RemoveForm({ member, close }: { member: Member; close: () => void }) {
  const { change, workspace, go } = useApp();
  const work = useWork(member);
  const form = useForm(
    () => ({}),
    () => {
      go({ item: undefined, replace: true });
      change({ type: 'remove-member', memberId: member.id }, `${member.name} removed`);
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} className="contents">
      <Title
        text={`They lose access to ${workspace.name} at once. ${work} Their account and other workspaces stay as they are.`}
      >
        Remove {member.name}?
      </Title>
      <Buttons close={close} submit="Remove member" isBusy={form.isBusy} isDestructive />
    </form>
  );
}

function TransferForm({ member, close }: { member: Member | undefined; close: () => void }) {
  const { change, workspace, me, personOf } = useApp();
  const [to, setTo] = useState(member?.id);
  const confirmation = useConfirmation(workspace.name);
  const form = useForm(
    (data) => ({ to: to ? undefined : 'Choose the new owner', ...confirmation.check(data) }),
    () => {
      change({ type: 'transfer', memberId: to! });
      toast.success(`${personOf(to)?.name} is the owner now`, { description: 'You are an admin.' });
      close();
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title text="The new owner can do everything, including deleting the workspace. You become an admin, and only they can give it back.">
        Transfer the ownership
      </Title>
      <Field label="New owner" error={form.errors['to']}>
        {(props) => (
          <Chooser
            label="New owner"
            value={to}
            options={workspace.members
              .filter(({ id }) => id !== me)
              .map((entry) => ({
                id: entry.id,
                label: entry.name,
                node: <Who person={entry} />,
              }))}
            onSelect={(id) => {
              setTo(id);
              form.clear('to');
            }}
          >
            <button type="button" name="to" {...pick(props)}>
              {to ? <Who person={personOf(to)} /> : 'Choose a member'}
              <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
            </button>
          </Chooser>
        )}
      </Field>
      <Confirmation
        name={workspace.name}
        state={confirmation}
        errors={form.errors}
        clear={form.clear}
      />
      <Buttons close={close} submit="Transfer ownership" isBusy={form.isBusy} isDestructive />
    </form>
  );
}

function CreateWorkspaceForm({ close }: { close: () => void }) {
  const { dispatch, go, world } = useApp();
  const [name, setName] = useState('');
  const form = useForm(
    () => ({
      workspaceName: !name.trim()
        ? 'Give the workspace a name'
        : name.trim().length > 100
          ? 'Use at most 100 characters'
          : undefined,
    }),
    () => {
      const id = `created-${world.workspaces.length}`;
      dispatch({ type: 'create', id, name: name.trim() });
      close();
      go({ ws: id, screen: 'overview' });
      toast.success(`${name.trim()} is ready`, { description: 'You are the owner.' });
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title text="A workspace holds the services, people and work of one team. You will be its owner.">
        Create workspace
      </Title>
      <Field
        label="Name"
        hint="You can change it later. Other workspaces may have the same name."
        error={form.errors['workspaceName']}
      >
        {(props) => (
          <Input
            {...props}
            name="workspaceName"
            autoFocus
            autoComplete="organization"
            placeholder="Harbor Logistics"
            value={name}
            onChange={({ target }) => {
              setName(target.value);
              form.clear('workspaceName');
            }}
          />
        )}
      </Field>
      <Buttons close={close} submit="Create workspace" isBusy={form.isBusy} />
    </form>
  );
}

function DeleteForm({ close }: { close: () => void }) {
  const { change, workspace, go } = useApp();
  const confirmation = useConfirmation(workspace.name);
  const form = useForm(confirmation.check, () => {
    change({ type: 'delete' });
    close();
    go({ screen: 'workspaces' });
    toast(`${workspace.name} deleted`, { description: 'You can restore it for 30 days.' });
  });
  const others = workspace.members.length - 1;
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title
        text={`${others > 0 ? `${plural(others, 'other person', 'other people')} and you` : 'You'} lose access at once, and open invitations end. You can restore it for 30 days.`}
      >
        Delete {workspace.name}?
      </Title>
      <Confirmation
        name={workspace.name}
        state={confirmation}
        errors={form.errors}
        clear={form.clear}
      />
      <Buttons close={close} submit="Delete workspace" isBusy={form.isBusy} isDestructive />
    </form>
  );
}

function RestoreForm({ workspace, close }: { workspace: Workspace; close: () => void }) {
  const { dispatch, go } = useApp();
  const confirmation = useConfirmation(workspace.name);
  const form = useForm(
    (data) => ({ password: confirmation.check(data)['password'] }),
    () => {
      dispatch({ type: 'change', workspaceId: workspace.id, change: { type: 'restore' } });
      close();
      go({ ws: workspace.id, screen: 'overview' });
      toast.success(`${workspace.name} is back`);
    },
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="contents">
      <Title
        text={`Its members, roles and content return. Invitations do not. This is possible until ${longDate(workspace.deletedAt! + 30 * 1440)}.`}
      >
        Restore {workspace.name}
      </Title>
      <Confirmation state={confirmation} errors={form.errors} clear={form.clear} />
      <Buttons close={close} submit="Restore workspace" isBusy={form.isBusy} />
    </form>
  );
}

function LeaveForm({ close }: { close: () => void }) {
  const { change, workspace, workspaces, go, load, me } = useApp();
  const work = load.get(me);
  const form = useForm(
    () => ({}),
    () => {
      const { name, id } = workspace;
      const next = workspaces.find((entry) => entry.id !== id);
      close();
      if (next) go({ ws: next.id, screen: 'overview' });
      change({ type: 'leave' });
      toast(`You left ${name}`);
    },
  );
  return (
    <form onSubmit={form.onSubmit} className="contents">
      <Title
        text={`You lose access at once. Your ${plural(work?.tasks.length ?? 0, 'open task')} and ${plural(work?.assets.length ?? 0, 'asset')} will have nobody. Only a new invitation brings you back.`}
      >
        Leave {workspace.name}?
      </Title>
      <Buttons close={close} submit="Leave workspace" isBusy={form.isBusy} isDestructive />
    </form>
  );
}

const SHORTCUTS: [string, [string[], string][]][] = [
  [
    'Anywhere',
    [
      [['Ctrl', 'K'], 'Search and commands'],
      [['C'], 'Create task'],
      [['W'], 'Switch workspace'],
      [['['], 'Collapse the sidebar'],
      [['?'], 'This list'],
    ],
  ],
  [
    'Go to',
    [
      [['G', 'Y'], 'For you'],
      [['G', 'O'], 'Overview'],
      [['G', 'I'], 'Incidents'],
      [['G', 'A'], 'Assets'],
      [['G', 'T'], 'Tasks'],
      [['G', 'M'], 'Members'],
    ],
  ],
  [
    'In lists',
    [
      [['J'], 'Next'],
      [['K'], 'Previous'],
      [['E'], 'Do the next step'],
      [['A'], 'Assign to me'],
      [['Esc'], 'Close details'],
    ],
  ],
];
function Shortcuts() {
  return (
    <>
      <Title>Keyboard shortcuts</Title>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {SHORTCUTS.map(([group, items]) => (
          <section key={group}>
            <h3 className="type-caption mb-1 text-muted-foreground">{group}</h3>
            <dl>
              {items.map(([keys, text]) => (
                <div key={text} className="type-small flex h-8 items-center justify-between">
                  <dt>{text}</dt>
                  <dd className="flex gap-1">
                    {keys.map((key) => (
                      <Kbd key={key} className="pointer-coarse:inline-flex">
                        {key}
                      </Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}
