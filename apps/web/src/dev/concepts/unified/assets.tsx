import { Columns2, LayoutGrid, List, Plus } from 'lucide-react';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Flip } from '../shared/flip';
import { useShortcuts } from '../shared/use-app';
import { type AppState, useApp, useMemory } from './app';
import { Strip } from './charts';
import { useRows } from './density';
import { useDialog } from './dialogs';
import { type Column, DataGrid, type Sorting, VirtualList } from './list';
import {
  type Asset,
  type AssetKind,
  availability,
  coverageText,
  DAY,
  HEALTH,
  HEALTH_ORDER,
  KINDS,
  percent,
  slowness,
  uptimeOf,
} from './model';
import {
  Empty,
  Filters,
  Finding,
  HealthIcon,
  KIND_ICON,
  Pick,
  SearchField,
  Segmented,
  Who,
} from './parts';
import { AssetRecord } from './records';
import { PageHeader, Panel, Split, useFirst, useIsSplit } from './shell';

const VIEWS = [
  { id: 'split', label: 'Split', Icon: Columns2 },
  { id: 'list', label: 'List', Icon: List },
  { id: 'groups', label: 'Groups', Icon: LayoutGrid },
] as const;
const HEALTHS = [
  { id: 'all', label: 'Any' },
  { id: 'trouble', label: 'Needs attention' },
  ...HEALTH_ORDER.map((id) => ({ id, label: HEALTH[id] })),
];
const TYPES = [
  { id: 'all', label: 'Type' },
  ...(Object.keys(KINDS) as AssetKind[]).map((id) => ({ id, label: KINDS[id].many })),
];
const OWNERS = [
  { id: 'all', label: 'Owner' },
  { id: 'mine', label: 'Mine' },
  { id: 'nobody', label: 'No owner' },
];
const GROUPS = [
  { id: 'health', label: 'By health' },
  { id: 'owner', label: 'By owner' },
  { id: 'type', label: 'By type' },
  { id: 'site', label: 'By site' },
  { id: 'monitoring', label: 'By monitoring' },
  { id: 'speed', label: 'By response speed' },
] as const;
type GroupBy = (typeof GROUPS)[number]['id'];

/** Broken ones first, and then by name. */
export const byHealth = (conditionOf: AppState['conditionOf']) => (a: Asset, b: Asset) =>
  HEALTH_ORDER.indexOf(conditionOf(a).health) - HEALTH_ORDER.indexOf(conditionOf(b).health) ||
  a.name.localeCompare(b.name);

function groupsOf(assets: Asset[], by: GroupBy, app: AppState) {
  const { conditionOf, personOf, now } = app;
  const name = (asset: Asset): string => {
    const { health, ms } = conditionOf(asset);
    switch (by) {
      case 'health':
        return HEALTH[health];
      case 'owner':
        return personOf(asset.ownerId)?.name ?? 'No owner';
      case 'type':
        return KINDS[asset.kind].many;
      case 'site':
        return asset.site;
      case 'monitoring':
        return health === 'NONE'
          ? 'Not monitored'
          : health === 'PAUSED'
            ? 'Paused'
            : `Checked every ${asset.monitor!.interval === 1 ? 'minute' : `${asset.monitor!.interval} minutes`}`;
      case 'speed':
        if (slowness(asset, now)) return 'Slower than usual';
        if (ms === undefined) return 'No response time';
        return ms < 100 ? 'Under 100 ms' : ms < 300 ? '100 to 300 ms' : 'Over 300 ms';
    }
  };
  const first: string[] = {
    health: HEALTH_ORDER.map((id) => HEALTH[id]),
    owner: ['No owner'],
    type: Object.values(KINDS).map(({ many }) => many),
    site: [],
    monitoring: [
      'Checked every minute',
      'Checked every 5 minutes',
      'Checked every 15 minutes',
      'Paused',
    ],
    speed: ['Slower than usual', 'Under 100 ms', '100 to 300 ms', 'Over 300 ms'],
  }[by];
  const map = new Map<string, Asset[]>();
  for (const asset of assets) {
    const label = name(asset);
    const rows = map.get(label);
    if (rows) rows.push(asset);
    else map.set(label, [asset]);
  }
  const place = (label: string) => {
    const index = first.indexOf(label);
    return index < 0 ? first.length : index;
  };
  return [...map]
    .map(([label, rows]) => ({ label, rows }))
    .sort((a, b) => place(a.label) - place(b.label) || a.label.localeCompare(b.label));
}

const keyOf = ({ id }: Asset) => id;

export function AssetsPage() {
  const app = useApp();
  const {
    workspace,
    view = 'split',
    group,
    go,
    item,
    assetOf,
    conditionOf,
    personOf,
    now,
    me,
    may,
  } = app;
  const show = useDialog();
  const [search, setSearch] = useMemory('assets.search', '');
  const [health, setHealth] = useMemory('assets.health', 'all');
  const [type, setType] = useMemory('assets.type', 'all');
  const [owner, setOwner] = useMemory('assets.owner', 'all');
  const [sorting, setSorting] = useMemory<Sorting>('assets.sorting', {
    id: 'health',
    isDown: false,
  });
  const by = GROUPS.find(({ id }) => id === group)?.id ?? 'health';
  const text = search.trim().toLowerCase();

  const found = useMemo(
    () =>
      workspace.assets
        .filter((asset) => {
          const condition = conditionOf(asset).health;
          if (health === 'trouble' && !['DOWN', 'DEGRADED', 'UNKNOWN'].includes(condition)) {
            return false;
          }
          if (health !== 'all' && health !== 'trouble' && condition !== health) return false;
          if (type !== 'all' && asset.kind !== type) return false;
          if (owner === 'mine' && asset.ownerId !== me) return false;
          if (owner === 'nobody' && asset.ownerId) return false;
          return (
            !text || `${asset.name} ${asset.address} ${asset.site}`.toLowerCase().includes(text)
          );
        })
        .sort(byHealth(conditionOf)),
    // `conditionOf` follows from the assets and the time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspace.assets, now, health, type, owner, text, me],
  );
  const columns = useMemo(
    (): Column<Asset>[] => [
      {
        id: 'name',
        label: 'Name',
        className: 'min-w-0 flex-[2.2]',
        sort: (a, b) => a.name.localeCompare(b.name),
        render: (asset) => {
          const Icon = KIND_ICON[asset.kind];
          return (
            <button
              type="button"
              onClick={() => go({ item: asset.id })}
              className="flex min-w-0 items-center gap-2.5 rounded-sm text-left pointer-coarse:min-h-11"
            >
              <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{asset.name}</span>
                <span className="type-caption block truncate text-muted-foreground @2xl:hidden">
                  {personOf(asset.ownerId)?.name ?? 'No owner'}
                </span>
              </span>
            </button>
          );
        },
      },
      {
        id: 'health',
        label: 'Health',
        className: 'min-w-0 flex-[1.5] max-sm:justify-end',
        sort: byHealth(conditionOf),
        render: (asset) => <Finding condition={conditionOf(asset)} hasIcon />,
      },
      {
        id: 'day',
        label: 'Last 24 hours',
        className: 'hidden w-44 @4xl:flex',
        render: (asset) => <Strip asset={asset} now={now} />,
      },
      {
        id: 'availability',
        label: '30 days',
        className: 'hidden w-30 justify-end text-right tabular-nums @3xl:flex',
        sort: (a, b) => (availability(a, now, 30) ?? 2) - (availability(b, now, 30) ?? 2),
        render: (asset) => (
          <span className={cn(!asset.monitor && 'text-muted-foreground')}>
            {asset.monitor ? percent(availability(asset, now, 30)) : '–'}
            {asset.monitor && coverageText(uptimeOf(asset, now, 30 * DAY)) && (
              <span className="type-caption block text-muted-foreground">
                {coverageText(uptimeOf(asset, now, 30 * DAY))} measured
              </span>
            )}
          </span>
        ),
      },
      {
        id: 'owner',
        label: 'Owner',
        className: 'hidden min-w-0 flex-[1.3] @2xl:flex',
        sort: (a, b) =>
          (personOf(a.ownerId)?.name ?? '').localeCompare(personOf(b.ownerId)?.name ?? ''),
        render: (asset) => <Who person={personOf(asset.ownerId)} />,
      },
      {
        id: 'site',
        label: 'Site',
        className: 'hidden w-28 text-muted-foreground @5xl:flex',
        sort: (a, b) => a.site.localeCompare(b.site),
        render: ({ site }) => site,
      },
      {
        id: 'address',
        label: 'Address',
        className: 'hidden min-w-0 flex-[1.6] text-muted-foreground @6xl:flex',
        sort: (a, b) => a.address.localeCompare(b.address),
        render: ({ address }) => <span className="truncate">{address}</span>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspace, now, go],
  );

  const isSplit = view !== 'list' && view !== 'groups';
  const isWide = useIsSplit();
  const first = useFirst(found);
  const opened = assetOf(item);
  const current = opened ?? (isSplit && isWide ? first : undefined);
  const step = (by_: number) => () => {
    if (!current) return;
    const next = found[found.indexOf(current) + by_];
    if (next) go({ item: next.id, replace: true });
  };
  useShortcuts({ j: step(1), k: step(-1) });
  const hasFilter = Boolean(text) || health !== 'all' || type !== 'all' || owner !== 'all';
  const nothing = (
    <Empty
      title="Nothing matches"
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setSearch('');
            setHealth('all');
            setType('all');
            setOwner('all');
          }}
        >
          Clear the filters
        </Button>
      }
    >
      Another filter may hide what you look for.
    </Empty>
  );
  const total = workspace.assets.length;
  const { asset: height } = useRows();
  const heightOf = useCallback(() => height, [height]);
  return (
    <>
      <PageHeader
        title="Assets"
        text={
          hasFilter
            ? `${found.length.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')}`
            : total.toLocaleString('en-GB')
        }
        views={
          <Segmented
            label="View"
            value={VIEWS.find(({ id }) => id === view)?.id ?? 'split'}
            // Without room for two parts, the split view is a list already.
            options={
              isWide
                ? VIEWS
                : VIEWS.filter(({ id }) => id !== 'split' || view !== 'list')
                    .filter(({ id }) => id !== 'list' || view === 'list')
                    .map((entry) =>
                      entry.id === 'split' ? { ...entry, label: 'List', Icon: List } : entry,
                    )
            }
            onChange={(id) => go({ view: id === 'split' ? undefined : id, item })}
          />
        }
        actions={
          may('assets:manage') && (
            <Button size="sm" onClick={() => show({ type: 'asset' })}>
              <Plus aria-hidden="true" />
              Add asset
            </Button>
          )
        }
      >
        {total > 0 && (
          <>
            <SearchField label="Search assets" value={search} onChange={setSearch} />
            {view === 'groups' && (
              <Pick
                label="Group"
                value={by}
                options={GROUPS}
                onChange={(id) => go({ group: id === 'health' ? undefined : id, replace: true })}
                isFilter={false}
              />
            )}
            <Filters
              filters={[
                { label: 'Health', value: health, options: HEALTHS, onChange: setHealth },
                { label: 'Type', value: type, options: TYPES, onChange: setType },
                { label: 'Owner', value: owner, options: OWNERS, onChange: setOwner },
              ]}
            />
          </>
        )}
      </PageHeader>
      {total === 0 ? (
        <Empty
          title="No assets yet"
          action={
            may('assets:manage') && (
              <Button onClick={() => show({ type: 'asset' })}>Add asset</Button>
            )
          }
        >
          Assets are the services, servers and devices that your team takes care of. Add a service
          with its address, and Nodewatch checks it every minute.
        </Empty>
      ) : isSplit ? (
        <Split
          label="Asset"
          isOpen={item !== undefined}
          onBack={() => go({ item: undefined })}
          backLabel="Assets"
          list={
            found.length === 0 ? (
              nothing
            ) : (
              <VirtualList
                label="Assets"
                items={found}
                keyOf={keyOf}
                heightOf={heightOf}
                activeKey={current?.id}
                className="py-1.5"
                render={(asset) => (
                  <div className="h-full px-2 pb-0.5">
                    <button
                      type="button"
                      aria-current={asset === current ? 'true' : undefined}
                      onClick={() => go({ item: asset.id, replace: item !== undefined })}
                      className="flex h-full w-full items-center gap-3 rounded-md px-2.5 text-left transition-colors hover:bg-accent/60 aria-[current]:bg-accent"
                    >
                      <HealthIcon health={conditionOf(asset).health} />
                      <span className="min-w-0 flex-1">
                        <span className="type-small block truncate font-medium">{asset.name}</span>
                        <span className="type-caption flex text-muted-foreground">
                          <Finding condition={conditionOf(asset)} className="font-normal" />
                        </span>
                      </span>
                      <span className="w-20 shrink-0">
                        <Strip asset={asset} now={now} />
                      </span>
                    </button>
                  </div>
                )}
              />
            )
          }
        >
          {current && found.length > 0 ? (
            <AssetRecord key={current.id} asset={current} />
          ) : (
            <Empty title="Nothing is open">Choose an asset from the list.</Empty>
          )}
        </Split>
      ) : (
        <div className="flex min-h-0 flex-1">
          {view === 'list' ? (
            <DataGrid
              label="Assets"
              columns={columns}
              rows={found}
              selected={opened?.id}
              onOpen={(asset) => go({ item: asset.id, replace: item !== undefined })}
              sorting={sorting}
              onSort={setSorting}
              empty={nothing}
            />
          ) : (
            <Groups assets={found} by={by} empty={nothing} />
          )}
          <Panel title={opened?.name} onClose={() => go({ item: undefined, replace: true })}>
            {opened && <AssetRecord key={opened.id} asset={opened} />}
          </Panel>
        </div>
      )}
    </>
  );
}

const MOST = 24;
/** The same assets in other rooms. Up to 200 of them move there, and more would only flicker. */
function Groups({ assets, by, empty }: { assets: Asset[]; by: GroupBy; empty: ReactNode }) {
  const app = useApp();
  const { conditionOf, go, item, active } = app;
  const [open, setOpen] = useState<string[]>([]);
  if (assets.length === 0) return <div className="min-w-0 flex-1">{empty}</div>;
  const groups = groupsOf(assets, by, app);
  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-4 pt-1 pb-10 sm:px-6">
      <Flip watch={assets.length > 200 ? '' : `${by}${assets.map(({ id }) => id).join()}`}>
        {groups.map(({ label, rows }) => {
          const isLong = open.includes(label);
          const shown = isLong ? rows : rows.slice(0, MOST);
          const broken = rows.filter((asset) => active.has(asset.id)).length;
          return (
            <section key={label} aria-label={label} className="pt-5">
              <h2 className="type-h3 mb-2 flex items-baseline gap-2">
                <span>{label}</span>
                <span className="type-small font-normal text-muted-foreground tabular-nums">
                  {rows.length}
                  {by !== 'health' && broken > 0 && `, ${broken} with an incident`}
                </span>
              </h2>
              <ul className="nw-tiles">
                {shown.map((asset) => {
                  const condition = conditionOf(asset);
                  return (
                    <li key={asset.id} data-flip={asset.id}>
                      <button
                        type="button"
                        aria-pressed={item === asset.id}
                        data-health={condition.health}
                        onClick={() =>
                          go({ item: item === asset.id ? undefined : asset.id, replace: true })
                        }
                        className="nw-tile flex w-full items-center gap-2.5 rounded-lg border text-left"
                      >
                        <HealthIcon health={condition.health} />
                        <span className="min-w-0 flex-1">
                          <span className="type-small block truncate">{asset.name}</span>
                          <span className="type-caption flex">
                            <Finding condition={condition} className="font-normal" />
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {rows.length > MOST && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 -ml-2"
                  onClick={() =>
                    setOpen(isLong ? open.filter((entry) => entry !== label) : [...open, label])
                  }
                >
                  {isLong ? 'Show fewer' : `Show all ${rows.length.toLocaleString('en-GB')}`}
                </Button>
              )}
            </section>
          );
        })}
      </Flip>
    </div>
  );
}
