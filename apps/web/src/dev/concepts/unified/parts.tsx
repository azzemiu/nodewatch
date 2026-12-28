import {
  Box,
  Check,
  ChevronDown,
  Circle,
  CircleCheckBig,
  CircleDot,
  CircleMinus,
  CirclePause,
  Laptop,
  ListFilter,
  type LucideIcon,
  Network,
  OctagonAlert,
  Search,
  Server,
  SignalHigh,
  SignalLow,
  SignalMedium,
  UserRoundPlus,
  X,
} from 'lucide-react';
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type Status, StatusIcon } from '@/components/shared/status';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useApp } from './app';
import {
  type AssetKind,
  can,
  type Condition,
  type Health,
  HEALTH,
  type Importance,
  type Person,
  type Priority,
  PRIORITY,
  SEVERITY,
  type Stage,
  stageLabel,
  STAGES,
  type TaskState,
} from './model';

export const KIND_ICON: Record<AssetKind, LucideIcon> = {
  SERVICE: Box,
  SERVER: Server,
  NETWORK_DEVICE: Network,
  COMPUTER: Laptop,
};
const HEALTH_STATUS: Partial<Record<Health, Status>> = {
  HEALTHY: 'operational',
  DEGRADED: 'warning',
  DOWN: 'critical',
  UNKNOWN: 'unknown',
};

/** Technical health always has a shape and a color. `isQuiet` keeps healthy ones gray. */
export function HealthIcon({
  health,
  isQuiet = true,
  className,
}: {
  health: Health;
  isQuiet?: boolean;
  className?: string | undefined;
}) {
  const status = HEALTH_STATUS[health];
  if (status) {
    return (
      <StatusIcon
        status={status}
        className={cn(isQuiet && health === 'HEALTHY' && 'text-muted-foreground', className)}
      />
    );
  }
  const Icon = health === 'PAUSED' ? CirclePause : CircleMinus;
  return (
    <Icon
      aria-hidden="true"
      className={cn('size-4 shrink-0 text-muted-foreground opacity-70', className)}
    />
  );
}

export const HEALTH_TEXT: Record<Health, string> = {
  DOWN: 'text-status-critical-foreground font-medium',
  DEGRADED: 'text-status-warning-foreground font-medium',
  UNKNOWN: 'text-foreground',
  HEALTHY: 'text-muted-foreground',
  PAUSED: 'text-muted-foreground',
  NONE: 'text-muted-foreground',
};
/** What the last check found, such as "HTTP 503". */
export function Finding({
  condition,
  hasIcon = false,
  className,
}: {
  condition: Condition;
  hasIcon?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-1.5 tabular-nums',
        HEALTH_TEXT[condition.health],
        className,
      )}
    >
      {hasIcon && <HealthIcon health={condition.health} />}
      <span className="truncate">
        <span className="sr-only">{HEALTH[condition.health]}, </span>
        {condition.finding}
      </span>
    </span>
  );
}

/**
 * The workflow of an incident is four steps without a color, so that nobody takes it for the
 * health of the service. An acknowledged service can still be down.
 */
export function StageMark({ stage, className }: { stage: Stage; className?: string }) {
  const reached = STAGES.findIndex(({ id }) => id === stage);
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <span aria-hidden="true" className="flex gap-0.5">
        {STAGES.map(({ id }, index) => (
          <span
            key={id}
            className={cn(
              'h-2.5 w-[3px] rounded-full',
              index <= reached ? 'bg-foreground' : 'bg-input/45',
            )}
          />
        ))}
      </span>
      {stageLabel(stage)}
    </span>
  );
}

export function Severity({ level, className }: { level: Importance; className?: string }) {
  return (
    <span
      className={cn(
        'whitespace-nowrap',
        level === 'CRITICAL' ? 'font-medium text-foreground' : 'text-muted-foreground',
        className,
      )}
    >
      <span className="sr-only">Severity </span>
      {SEVERITY[level]}
    </span>
  );
}

const PRIORITY_ICON: Record<Priority, LucideIcon> = {
  URGENT: OctagonAlert,
  HIGH: SignalHigh,
  NORMAL: SignalMedium,
  LOW: SignalLow,
};
export function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  const Icon = PRIORITY_ICON[priority];
  return (
    <span title={`${PRIORITY[priority]} priority`} className="inline-flex shrink-0">
      <Icon
        aria-hidden="true"
        className={cn(
          'size-4',
          priority === 'URGENT' ? 'text-status-critical' : 'text-muted-foreground',
          className,
        )}
      />
      <span className="sr-only">{PRIORITY[priority]} priority</span>
    </span>
  );
}

const TASK_ICON = { TODO: Circle, IN_PROGRESS: CircleDot, DONE: CircleCheckBig };
export function TaskIcon({ state, className }: { state: TaskState; className?: string }) {
  const Icon = TASK_ICON[state];
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        'size-4 shrink-0',
        state === 'IN_PROGRESS' ? 'text-brand' : 'text-muted-foreground',
        className,
      )}
    />
  );
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((word) => word[0])
    .join('')
    .slice(0, 2);

/** Hidden from screen readers. Write the name next to it, or in the label around it. */
export function Face({
  person,
  className,
}: {
  person: Person | undefined;
  className?: string | undefined;
}) {
  return (
    <span
      aria-hidden="true"
      title={person?.name ?? 'Nobody'}
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[0.6875rem] leading-none font-medium select-none',
        person
          ? 'bg-foreground/10 text-foreground'
          : 'border border-dashed border-input text-muted-foreground',
        className,
      )}
    >
      {person ? initials(person.name) : <UserRoundPlus className="size-1/2" />}
    </span>
  );
}
/** A name with its face, or "Nobody". */
export function Who({ person, className }: { person: Person | undefined; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <Face person={person} className="size-6" />
      <span className={cn('truncate', !person && 'text-muted-foreground')}>
        {person?.name ?? 'Nobody'}
      </span>
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-sm border bg-background px-1 font-sans text-xs text-muted-foreground pointer-coarse:hidden',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** Marks what the API cannot do yet. Everything without it follows the current rules. */
export function Planned({ children = 'Planned' }: { children?: ReactNode }) {
  return (
    <span
      title="Not supported by the API yet"
      className="nw-label inline-flex h-5 items-center rounded-sm border border-dashed border-input px-1.5 text-muted-foreground"
    >
      {children}
    </span>
  );
}

export function Empty({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-1 px-4 py-10 sm:px-6', className)}>
      <p className="type-h3">{title}</p>
      {children && (
        <p className="type-small max-w-[52ch] text-pretty text-muted-foreground">{children}</p>
      )}
      {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/** One of a few views or ranges. */
export function Segmented<Id extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: Id;
  options: readonly { id: Id; label: string; Icon?: LucideIcon }[];
  onChange: (id: Id) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex shrink-0 rounded-md bg-muted p-0.5', className)}
    >
      {options.map(({ id, label: text, Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className="type-small inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm pointer-coarse:h-11"
        >
          {Icon && <Icon aria-hidden="true" className="size-4" />}
          {text}
        </button>
      ))}
    </div>
  );
}

const CONTROL =
  'type-small inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border bg-card px-2.5 whitespace-nowrap transition-colors hover:bg-accent data-[state=open]:bg-accent pointer-coarse:h-11';

/** A filter or an order. It shows its value, and stands out when it hides something. */
export function Pick<Id extends string>({
  label,
  value,
  options,
  onChange,
  isFilter = true,
}: {
  label: string;
  value: Id;
  options: readonly { id: Id; label: string }[];
  onChange: (id: Id) => void;
  isFilter?: boolean;
}) {
  const current = options.find(({ id }) => id === value);
  const isSet = isFilter && value !== options[0]?.id;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            CONTROL,
            isSet ? 'border-brand bg-brand/8 font-medium' : 'text-muted-foreground',
          )}
        >
          <span className={cn(isSet && 'sr-only')}>{label}</span>
          {(isSet || !isFilter) && <span className="text-foreground">{current?.label}</span>}
          <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 min-w-44">
        <DropdownMenuRadioGroup value={value} onValueChange={(id) => onChange(id as Id)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface Filter {
  label: string;
  value: string;
  /** The first one hides nothing. */
  options: readonly { id: string; label: string }[];
  onChange: (id: string) => void;
}
/**
 * All filters behind one button. Those that hide something stay visible beside it, where one
 * click removes them, so that nobody wonders where the rest of a list is.
 */
export function Filters({ filters }: { filters: Filter[] }) {
  const set = filters.filter(({ value, options }) => value !== options[0]?.id);
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={cn(CONTROL, 'nw-first text-muted-foreground')}>
            <ListFilter aria-hidden="true" className="size-4" />
            <span className="max-sm:sr-only">Filter</span>
            {set.length > 0 && <span className="sr-only">, {set.length} active</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label="Filters"
          className="flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-4 p-4"
        >
          {filters.map(({ label, value, options, onChange }) => (
            <div key={label} role="group" aria-label={label}>
              <p aria-hidden="true" className="type-label mb-2">
                {label}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {options.map((option, index) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={value === option.id}
                    onClick={() => onChange(option.id)}
                    className="type-small inline-flex h-8 items-center rounded-md border px-2.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-pressed:border-brand aria-pressed:bg-brand/8 aria-pressed:font-medium aria-pressed:text-foreground pointer-coarse:h-11"
                  >
                    {index === 0 ? 'Any' : option.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </PopoverContent>
      </Popover>
      {set.map(({ label, value, options, onChange }) => {
        const text = options.find(({ id }) => id === value)?.label ?? value;
        return (
          <button
            key={label}
            type="button"
            aria-label={`Remove the filter ${label}: ${text}`}
            title="Remove this filter"
            onClick={() => onChange(options[0]!.id)}
            className="type-small inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-brand/10 pr-1.5 pl-2.5 whitespace-nowrap transition-colors hover:bg-brand/16 pointer-coarse:h-11"
          >
            <span className="text-muted-foreground">{label}</span>
            {text}
            <X aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </button>
        );
      })}
      {set.length > 1 && (
        <button
          type="button"
          onClick={() => {
            for (const { options, onChange } of set) onChange(options[0]!.id);
          }}
          className="type-small shrink-0 rounded-md px-2 text-muted-foreground hover:text-foreground pointer-coarse:h-11"
        >
          Clear all
        </button>
      )}
    </>
  );
}

export function SearchField({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (text: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={cn('nw-first relative min-w-44 flex-1 sm:max-w-64', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={({ target }) => onChange(target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          onChange('');
          event.currentTarget.blur();
        }}
        className="h-8 w-full rounded-md border bg-card pr-8 pl-8 text-sm outline-offset-0 placeholder:text-muted-foreground pointer-coarse:h-11 pointer-coarse:text-base [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear the search"
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground pointer-coarse:w-11"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export interface Option {
  id: string;
  label: string;
  /** Also found by the search. */
  hint?: string;
  node?: ReactNode;
}
/** A list to choose from with the keyboard. The search appears when the list is long. */
export function OptionList({
  options,
  value,
  onSelect,
  label,
  searchFrom = 8,
  footer,
}: {
  options: Option[];
  value?: string | undefined;
  onSelect: (id: string) => void;
  label: string;
  searchFrom?: number;
  footer?: ReactNode;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const start = Math.max(
    options.findIndex((option) => option.id === value),
    0,
  );
  const [active, setActive] = useState(start);
  const search = text.trim().toLowerCase();
  const found = options.filter((option) =>
    `${option.label} ${option.hint ?? ''}`.toLowerCase().includes(search),
  );
  // A long list would take time to draw, and nobody reads it to the end.
  const shown = found.slice(0, 60);
  const isLong = options.length >= searchFrom;
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active, search]);
  return (
    <div
      onKeyDown={(event) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (by) {
          event.preventDefault();
          setActive((active + by + shown.length) % Math.max(shown.length, 1));
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          setActive(event.key === 'Home' ? 0 : shown.length - 1);
        } else if (event.key === 'Enter' && !(event.target as HTMLElement).closest('button')) {
          event.preventDefault();
          const option = shown[active];
          if (option) onSelect(option.id);
        }
      }}
    >
      {isLong && (
        <div className="border-b p-1.5">
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={shown[active] && `${id}-${active}`}
            aria-label={label}
            placeholder="Search"
            value={text}
            onChange={({ target }) => {
              setText(target.value);
              setActive(0);
            }}
            className="h-8 w-full bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground pointer-coarse:h-11 pointer-coarse:text-base"
          />
        </div>
      )}
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label={label}
        aria-activedescendant={isLong ? undefined : shown[active] && `${id}-${active}`}
        tabIndex={isLong ? undefined : 0}
        className="max-h-80 scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none"
      >
        {shown.map((option, index) => (
          <div
            key={option.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            onPointerMove={() => setActive(index)}
            onClick={() => onSelect(option.id)}
            className={cn(
              'type-small flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 pointer-coarse:min-h-11',
              index === active && 'bg-accent text-accent-foreground',
            )}
          >
            <span className="min-w-0 flex-1">
              {option.node ?? <span className="block truncate">{option.label}</span>}
            </span>
            {option.id === value && (
              <>
                <Check aria-hidden="true" className="size-4 shrink-0 text-brand" />
                <span className="sr-only">, current</span>
              </>
            )}
          </div>
        ))}
        {shown.length === 0 && (
          <p className="type-small px-2 py-3 text-muted-foreground">Nothing matches “{text}”.</p>
        )}
        {found.length > shown.length && (
          <p className="type-caption px-2 py-2 text-muted-foreground">
            {found.length - shown.length} more. Search to find them.
          </p>
        )}
      </div>
      {footer}
    </div>
  );
}

/** Opens a list of options from any button. */
export function Chooser({
  children,
  onSelect,
  className,
  align = 'start',
  ...list
}: Omit<ComponentProps<typeof OptionList>, 'footer'> & {
  /** The button. */
  children: ReactNode;
  className?: string;
  align?: 'start' | 'end';
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align={align}
        aria-label={list.label}
        className={cn('w-64 max-w-[calc(100vw-1rem)] gap-0 p-0', className)}
      >
        <OptionList
          {...list}
          onSelect={(id) => {
            setOpen(false);
            onSelect(id);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Everybody who may receive work. Viewers may not. */
export function PersonChooser({
  value,
  onSelect,
  children,
  label,
  align,
}: {
  value: string | undefined;
  onSelect: (id: string | undefined) => void;
  children: ReactNode;
  label: string;
  align?: 'start' | 'end';
}) {
  const { workspace, load, me } = useApp();
  const options = useMemo(() => {
    const people = workspace.members
      .filter(({ role }) => can(role, 'work:receive'))
      .sort((a, b) => Number(b.id === me) - Number(a.id === me) || a.name.localeCompare(b.name));
    return [
      { id: '', label: 'Nobody', node: <Who person={undefined} /> },
      ...people.map((person) => {
        const count = load.get(person.id)?.tasks.length ?? 0;
        return {
          id: person.id,
          label: person.name,
          node: (
            <span className="flex items-center gap-2">
              <Face person={person} className="size-5" />
              <span className="min-w-0 flex-1 truncate">
                {person.name}
                {person.id === me && ' (you)'}
              </span>
              <span className="type-caption shrink-0 text-muted-foreground tabular-nums">
                {count === 1 ? '1 task' : `${count} tasks`}
              </span>
            </span>
          ),
        };
      }),
    ];
  }, [workspace.members, load, me]);
  return (
    <Chooser
      label={label}
      options={options}
      value={value ?? ''}
      onSelect={(id) => onSelect(id || undefined)}
      {...(align && { align })}
    >
      {children}
    </Chooser>
  );
}

/** A row of a record: a name on the left and a value or a control on the right. */
export function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="nw-fact flex items-center gap-3">
      <dt className="type-small w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="type-small flex min-w-0 flex-1 items-center">{children}</dd>
    </div>
  );
}
export const VALUE_BUTTON =
  'type-small -mx-2 inline-flex min-h-8 max-w-full items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-accent data-[state=open]:bg-accent pointer-coarse:min-h-11';
export const LINK = 'rounded-sm text-left underline-offset-4 hover:underline pointer-coarse:py-2.5';

export function SectionTitle({
  children,
  count,
  action,
  className,
}: {
  children: ReactNode;
  count?: number;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-h-8 items-center justify-between gap-3', className)}>
      <h2 className="type-h3">
        {children}
        {count !== undefined && (
          <span className="ml-2 font-normal text-muted-foreground tabular-nums">
            {count.toLocaleString('en-GB')}
          </span>
        )}
      </h2>
      {action}
    </div>
  );
}
