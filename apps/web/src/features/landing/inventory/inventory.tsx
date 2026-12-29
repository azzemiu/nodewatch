import { Globe, Laptop, type LucideIcon, Network, Radar, Server } from 'lucide-react';
import { useState } from 'react';
import { later } from '../demo/motion';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Initials } from '../demo/parts';
import { type Asset, MIRA, SAM, scenarioAt } from '../demo/scenario';
import { HealthIndicator } from '../demo/service-status';
import { Swap } from '../demo/swap';
import { Section } from '../section';
import { INVENTORY_ID } from '../sections';

/** Height of a row and the space below it. The lines end in the middle of the rows. */
const ROW = 72;
const middle = (index: number) => index * ROW + ROW / 2 - 4;
const HEIGHT = 6 * ROW - 8;
const LEFT = 120;
const RIGHT = 150;
const CORNER = 18;
/** Milliseconds that a line needs, as in landing.css, without its soft end. */
const ROUTE = 220;

const ICONS: Record<Asset['kind'], LucideIcon> = {
  Service: Globe,
  Server,
  'Network device': Network,
  Computer: Laptop,
};

const isChecked = ({ kind }: Asset) => kind === 'Service';

// Neighbours have the same owner, so that no lines cross.
const ORDER = [
  'Customer portal',
  'File server',
  'Help desk',
  'Staff wiki',
  'Reception computer',
  'Office switch',
];
const ASSETS = scenarioAt('monitoring').assets.toSorted(
  (a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name),
);

/** The places where the lines begin and end that belong to several assets. */
const HUB = HEIGHT / 2;
const OWNERS = [
  { person: SAM, role: 'Member', y: (middle(0) + middle(1)) / 2 },
  { person: MIRA, role: 'Admin', y: middle(3) },
  { person: undefined, role: '', y: middle(5) },
];

/** A line with round corners that changes its height at `x`. */
function bend(from: number, to: number, x: number, end: number) {
  const height = to - from;
  if (Math.abs(height) < 1) return `M0 ${from}H${end}`;
  const r = Math.min(CORNER, Math.abs(height) / 2) * Math.sign(height);
  const c = Math.abs(r);
  return `M0 ${from}H${x - c}Q${x} ${from} ${x} ${from + r}V${to - r}Q${x} ${to} ${x + c} ${to}H${end}`;
}

function describe(asset: Asset): string {
  const { name, kind, address, owner, health } = asset;
  const checks = !isChecked(asset)
    ? `${name} is registered as a ${kind.toLowerCase()}, without a check of its own.`
    : health === 'unknown'
      ? `${name} was just added, and its first result is missing. So it is unknown, not healthy.`
      : `Nodewatch sends a request to ${address} every minute.`;
  const work = !owner
    ? 'Nobody owns it yet, so work on it starts out unassigned.'
    : isChecked(asset)
      ? `If it goes down, the task goes to ${owner.name}.`
      : `${owner.name} looks after it.`;
  return `${checks} ${work}`;
}

interface LinesProps {
  width: number;
  /** Milliseconds until the selected line begins. */
  delay?: number;
  lines: readonly { name: string; path: string; isDashed?: boolean }[];
  selected: string;
}

/**
 * The selected line lies above the others. It is drawn when it is chosen and drawn back when
 * another one is, so a quick change continues from where the line is.
 */
function Lines({ width, delay = 0, lines, selected }: LinesProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${HEIGHT}`}
      width={width}
      height={HEIGHT}
      className="hidden fill-none lg:block"
      style={later(delay)}
    >
      {lines.map(({ name, path, isDashed }) => (
        <path
          key={name}
          d={path}
          strokeWidth={6}
          className="stroke-border"
          {...(isDashed && { strokeDasharray: '2 10' })}
        />
      ))}
      {lines.map(({ name, path }) => (
        <path
          key={name}
          d={path}
          pathLength={1}
          strokeWidth={6}
          data-active={name === selected}
          className="landing-route stroke-brand"
        />
      ))}
    </svg>
  );
}

/** What is registered, what of it is checked, and who is responsible. */
export function Inventory() {
  const [selected, setSelected] = useState('Customer portal');
  const asset = ASSETS.find(({ name }) => name === selected) ?? ASSETS[0]!;
  // The way leads from the checks over the asset to the owner.
  const reachesAsset = isChecked(asset) ? ROUTE : 0;

  return (
    <Section
      id={INVENTORY_ID}
      className="bg-surface"
      title="See what’s checked, and who owns it."
      text="Register services, servers, computers and network devices in one list. Choose one to see where its results come from and who gets its work."
    >
      <div className="mt-12 lg:mt-16 lg:grid lg:grid-cols-[9.75rem_120px_minmax(0,1fr)_150px_10.5rem] xl:grid-cols-[11rem_120px_minmax(0,1fr)_150px_12rem]">
        <div className="relative hidden lg:block">
          <div
            data-active={isChecked(asset)}
            className="landing-stop absolute inset-x-0 flex -translate-y-1/2 items-center gap-3 rounded-xl border bg-background p-3.5"
            style={{ top: HUB }}
          >
            <Radar aria-hidden="true" className="size-6 shrink-0 text-brand" />
            <span className="leading-5 font-semibold">HTTP checks</span>
          </div>
        </div>
        <Lines
          width={LEFT}
          selected={selected}
          lines={ASSETS.map((item, index) => ({ item, y: middle(index) }))
            .filter(({ item }) => isChecked(item))
            .map(({ item, y }) => ({ name: item.name, path: bend(HUB, y, LEFT / 2, LEFT) }))}
        />
        <ul aria-label="Sample assets" className="flex flex-col gap-2">
          {ASSETS.map((item) => {
            const Icon = ICONS[item.kind];
            const isSelected = item === asset;
            return (
              <li key={item.name} className="min-h-16 lg:h-16">
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelected(item.name)}
                  className="landing-stop flex size-full min-h-16 items-center gap-3 rounded-xl border bg-background px-3.5 text-left max-[18rem]:flex-wrap max-[18rem]:py-3 sm:gap-4 sm:px-4 lg:gap-2.5 lg:px-3 xl:gap-4 xl:px-4"
                  data-active={isSelected}
                >
                  <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  {/* Large text needs the whole width, below the icon and the owner. */}
                  <span className="min-w-0 flex-1 max-[18rem]:order-last max-[18rem]:basis-full">
                    <span className="block leading-5 font-semibold sm:truncate">{item.name}</span>
                    <span className="type-mono block truncate text-muted-foreground max-sm:hidden">
                      {item.address}
                    </span>
                    <span className="mt-0.5 block sm:hidden">
                      <HealthIndicator health={item.health} />
                    </span>
                  </span>
                  <span className="hidden sm:block">
                    <HealthIndicator health={item.health} />
                  </span>
                  <span className="flex shrink-0 max-[18rem]:ml-auto lg:hidden">
                    <Initials person={item.owner} />
                    <span className="sr-only">
                      {item.owner ? `Owner: ${item.owner.name}` : 'No owner'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <Lines
          width={RIGHT}
          delay={reachesAsset}
          selected={selected}
          lines={ASSETS.map((item, index) => ({
            name: item.name,
            path: bend(
              middle(index),
              OWNERS.find(({ person }) => person === item.owner)?.y ?? 0,
              RIGHT / 2,
              RIGHT,
            ),
            isDashed: !item.owner,
          }))}
        />
        <div className="relative hidden lg:block">
          {OWNERS.map(({ person, role, y }) => (
            <div
              key={person?.name ?? 'none'}
              data-active={asset.owner === person}
              className={cn(
                'landing-stop absolute inset-x-0 flex h-16 -translate-y-1/2 items-center gap-3 rounded-xl border bg-background px-3.5',
                !person && 'border-dashed',
              )}
              style={{ top: y, ...later(reachesAsset + ROUTE) }}
            >
              <Initials person={person} />
              <span className="min-w-0">
                <span className="block leading-5 font-semibold">{person?.name ?? 'No owner'}</span>
                {role && <span className="type-small block text-muted-foreground">{role}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-8 lg:mt-12 lg:grid-cols-[1fr_23rem]">
        <p
          role="status"
          className="min-h-[5.25rem] max-w-2xl text-lg leading-7 text-pretty wrap-break-word sm:min-h-14"
        >
          <Swap id={asset.name} from={[0, 6]}>
            {describe(asset)}
          </Swap>
        </p>
        <p className="leading-6 text-pretty text-muted-foreground">
          <Badge variant="outline" className="mr-2 align-[1px] text-sm">
            Planned
          </Badge>
          Host agents that report from inside your own machines. The first version checks from
          outside and needs nothing installed. All assets here are sample data.
        </p>
      </div>
    </Section>
  );
}
