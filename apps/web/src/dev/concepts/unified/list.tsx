import { ArrowDown, ArrowUp } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useRows } from './density';

interface VirtualListProps<Item> {
  items: Item[];
  keyOf: (item: Item) => string;
  heightOf: (item: Item) => number;
  render: (item: Item, index: number) => ReactNode;
  /** Scrolled into view when it changes. */
  activeKey?: string | undefined;
  label: string;
  role?: 'list' | 'rowgroup';
  className?: string;
  header?: ReactNode;
  footer?: ReactNode;
}

/**
 * Draws only what is visible. Rows have known heights, which is enough for all lists here and
 * saves a dependency. Short lists are drawn completely.
 */
export function VirtualList<Item>({
  items,
  keyOf,
  heightOf,
  render,
  activeKey,
  label,
  role = 'list',
  className,
  header,
  footer,
}: VirtualListProps<Item>) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 1200 });
  // Heights are for text of the usual size and grow with it.
  const [scale, setScale] = useState(1);
  const tops = useMemo(() => {
    const result = [0];
    for (const item of items) result.push(result.at(-1)! + heightOf(item) * scale);
    return result;
  }, [items, heightOf, scale]);
  const total = tops.at(-1)!;

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const update = () => {
      if (element.clientHeight === 0) return;
      const size = parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (size > 0) setScale(size / 16);
      // In steps, so that a small movement draws nothing again.
      const top = Math.floor(element.scrollTop / 200) * 200;
      setView((old) =>
        old.top === top && old.height === element.clientHeight
          ? old
          : { top, height: element.clientHeight },
      );
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, []);

  const activeIndex = useMemo(
    () => (activeKey === undefined ? -1 : items.findIndex((item) => keyOf(item) === activeKey)),
    [activeKey, items, keyOf],
  );
  const wanted = useRef<string>(undefined);
  useEffect(() => {
    const element = box.current;
    // Only when the selection changes. New data must not move the list.
    if (!element || activeIndex < 0 || wanted.current === activeKey) return;
    wanted.current = activeKey;
    const offset = body.current?.offsetTop ?? 0;
    const top = tops[activeIndex]! + offset;
    const bottom = tops[activeIndex + 1]! + offset;
    if (top < element.scrollTop + 40) element.scrollTop = Math.max(0, top - 60);
    else if (bottom > element.scrollTop + element.clientHeight) {
      element.scrollTop = bottom - element.clientHeight + 24;
    }
  }, [activeIndex, activeKey, tops]);

  const margin = 400;
  let first = tops.findIndex((top) => top > view.top - margin) - 1;
  if (first < 0) first = 0;
  let last = tops.findIndex((top) => top > view.top + view.height + 200 + margin);
  if (last < 0) last = items.length;
  return (
    <div ref={box} className={cn('relative min-h-0 flex-1 overflow-y-auto', className)}>
      {header}
      <div
        ref={body}
        role={role}
        aria-label={role === 'list' ? label : undefined}
        style={{ paddingTop: tops[first], paddingBottom: total - tops[last]! }}
      >
        {items.slice(first, last).map((item, index) => (
          <div
            key={keyOf(item)}
            role={role === 'list' ? 'listitem' : 'presentation'}
            aria-setsize={role === 'list' ? items.length : undefined}
            aria-posinset={role === 'list' ? first + index + 1 : undefined}
            style={{ height: heightOf(item) * scale }}
          >
            {render(item, first + index)}
          </div>
        ))}
      </div>
      {footer}
    </div>
  );
}

export interface Column<Row> {
  id: string;
  label: string;
  /** For columns that explain themselves to the eye, such as menus. */
  isLabelHidden?: boolean;
  /** Width, and from which size of the table the column is visible. */
  className: string;
  render: (row: Row) => ReactNode;
  sort?: (a: Row, b: Row) => number;
}
export interface Sorting {
  id: string;
  isDown: boolean;
}
type Line<Row> = { group: string; count: number } | { row: Row };

/** A table with sorting, a selected row and optional groups. The first column opens the row. */
export function DataGrid<Row extends { id: string }>({
  label,
  columns,
  rows,
  groups,
  selected,
  onOpen,
  sorting,
  onSort,
  empty,
}: {
  label: string;
  columns: Column<Row>[];
  rows: Row[];
  /** Replaces `rows`. The rows of each group stay in their order. */
  groups?: { label: string; rows: Row[] }[] | undefined;
  selected?: string | undefined;
  onOpen: (row: Row) => void;
  sorting?: Sorting;
  onSort?: (sorting: Sorting) => void;
  empty: ReactNode;
}) {
  const lines = useMemo((): Line<Row>[] => {
    const column = columns.find(({ id }) => id === sorting?.id);
    const sorted = (list: Row[]) => {
      if (!column?.sort) return list;
      const result = [...list].sort(column.sort);
      return sorting?.isDown ? result.reverse() : result;
    };
    if (!groups) return sorted(rows).map((row) => ({ row }));
    return groups.flatMap((group) => [
      { group: group.label, count: group.rows.length },
      ...sorted(group.rows).map((row) => ({ row })),
    ]);
  }, [columns, groups, rows, sorting]);
  const { table, group } = useRows();
  const heightOf = useMemo(
    () => (line: Line<Row>) => ('row' in line ? table : group),
    [table, group],
  );
  if (lines.length === 0) return empty;
  return (
    <div
      role="table"
      aria-label={label}
      aria-rowcount={lines.length + 1}
      className="@container flex min-h-0 flex-1 flex-col"
    >
      <VirtualList
        label={label}
        role="rowgroup"
        items={lines}
        keyOf={keyOfLine}
        heightOf={heightOf}
        activeKey={selected}
        header={
          <div
            role="row"
            className="sticky top-0 z-10 flex h-10 items-center border-b bg-background px-4 text-muted-foreground sm:px-6"
          >
            {columns.map(({ id, label: text, isLabelHidden, className, sort }) => {
              const isSorted = sorting?.id === id;
              const Icon = sorting?.isDown ? ArrowDown : ArrowUp;
              return (
                <span
                  key={id}
                  role="columnheader"
                  aria-sort={
                    isSorted
                      ? sorting.isDown
                        ? 'descending'
                        : 'ascending'
                      : sort
                        ? 'none'
                        : undefined
                  }
                  className={cn('type-caption flex items-center px-2 first:pl-0', className)}
                >
                  {sort && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort({ id, isDown: isSorted ? !sorting.isDown : false })}
                      className={cn(
                        'relative rounded-sm hover:text-foreground pointer-coarse:min-h-11',
                        isSorted && 'font-medium text-foreground',
                      )}
                    >
                      {text}
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          'absolute top-1/2 -right-4 size-3 -translate-y-1/2',
                          !isSorted && 'opacity-0',
                        )}
                      />
                    </button>
                  ) : isLabelHidden ? (
                    <span className="sr-only">{text}</span>
                  ) : (
                    text
                  )}
                </span>
              );
            })}
          </div>
        }
        render={(line, index) =>
          'row' in line ? (
            <div
              role="row"
              aria-rowindex={index + 2}
              aria-current={line.row.id === selected || undefined}
              onClick={(event) => {
                // Controls inside of the row do their own work.
                if (!(event.target as HTMLElement).closest('button, a, input')) onOpen(line.row);
              }}
              className="type-small flex h-full cursor-pointer items-center border-b px-4 transition-colors hover:bg-accent/50 aria-[current]:bg-brand/8 sm:px-6"
            >
              {columns.map(({ id, className, render }) => (
                <span
                  key={id}
                  role="cell"
                  className={cn('flex min-w-0 items-center px-2 first:pl-0', className)}
                >
                  {render(line.row)}
                </span>
              ))}
            </div>
          ) : (
            <div role="row" className="flex h-full items-end border-b px-4 pb-2 sm:px-6">
              <span role="cell" className="type-small font-semibold">
                {line.group}
                <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">
                  {line.count}
                </span>
              </span>
            </div>
          )
        }
      />
    </div>
  );
}
const keyOfLine = <Row extends { id: string }>(line: Line<Row>) =>
  'row' in line ? line.row.id : `group-${line.group}`;
