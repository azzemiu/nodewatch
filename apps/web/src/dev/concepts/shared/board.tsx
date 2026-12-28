import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Flip } from './flip';

interface BoardProps<Item extends { id: string }> {
  columns: { id: string; header: ReactNode; label: string; items: Item[]; className?: string }[];
  canDrag: (item: Item) => boolean;
  onMove: (item: Item, columnId: string) => void;
  renderItem: (item: Item) => ReactNode;
  empty?: ReactNode;
  className?: string;
  columnClassName?: string;
  /** For columns that scroll and would cut off an entry that is dragged out of them. */
  isFloating?: boolean;
}

/**
 * Columns whose entries can be dragged with a mouse. On touch screens dragging would fight with
 * scrolling, and with a keyboard it is not possible, so every entry also needs a menu that moves
 * it.
 */
export function Board<Item extends { id: string }>({
  columns,
  canDrag,
  onMove,
  renderItem,
  empty,
  className,
  columnClassName,
  isFloating = false,
}: BoardProps<Item>) {
  const [target, setTarget] = useState<string>();
  // Counts drops, because an entry that was dropped in its own column has to glide back too.
  const [drops, setDrops] = useState(0);
  const drag = useRef<{
    /** The pressed entry. A fast mouse is above another one when it moves first. */
    item: Item;
    element: HTMLElement;
    x: number;
    y: number;
    hasMoved: boolean;
    /** The picture that follows the pointer above everything else. */
    ghost?: HTMLElement;
    column?: string | undefined;
  }>(undefined);
  const wasDragged = useRef(false);

  const latest = useRef(onMove);
  useLayoutEffect(() => {
    latest.current = onMove;
  });
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  const end = (isDropped: boolean) => {
    const state = drag.current;
    drag.current = undefined;
    stop.current?.();
    if (!state?.hasMoved) return;
    wasDragged.current = true;
    setTimeout(() => (wasDragged.current = false));
    delete state.element.dataset['dragged'];
    state.element.style.visibility = '';
    setTarget(undefined);
    setDrops((count) => count + 1);
    if (isDropped && state.column) latest.current(state.item, state.column);
  };

  const move = (event: PointerEvent) => {
    const state = drag.current;
    if (!state) return;
    const { element } = state;
    const [x, y] = [event.clientX - state.x, event.clientY - state.y];
    if (!state.hasMoved) {
      if (Math.hypot(x, y) < 5) return;
      state.hasMoved = true;
      element.dataset['dragged'] = '';
      if (isFloating) {
        const { left, top, width, height } = element.getBoundingClientRect();
        const ghost = element.cloneNode(true) as HTMLElement;
        delete ghost.dataset['flip'];
        ghost.inert = true;
        ghost.setAttribute('aria-hidden', 'true');
        Object.assign(ghost.style, {
          position: 'fixed',
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          height: `${height}px`,
          listStyle: 'none',
        });
        document.body.append(ghost);
        state.ghost = ghost;
        element.style.visibility = 'hidden';
      }
    }
    // The entry moves too, because it glides from there to its new place.
    for (const part of [element, state.ghost]) if (part) part.style.translate = `${x}px ${y}px`;
    // The dragged entry itself ignores the pointer.
    const over = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((entry) => entry.closest<HTMLElement>('[data-column]'))
      .find((entry) => entry !== null);
    state.column = over?.dataset['column'];
    setTarget(state.column);
  };

  /** The window hears everything, also when the pointer leaves the entry or its column. */
  const start = (state: NonNullable<typeof drag.current>) => {
    stop.current?.();
    drag.current = state;
    const drop = () => end(true);
    const cancel = () => end(false);
    addEventListener('pointermove', move);
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', cancel);
    stop.current = () => {
      stop.current = undefined;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', drop);
      removeEventListener('pointercancel', cancel);
      state.ghost?.remove();
    };
  };

  return (
    <Flip
      watch={`${drops} ${columns.map(({ items }) => items.map(({ id }) => id).join()).join('|')}`}
      className={cn('contents', className)}
    >
      {columns.map((column) => (
        <section
          key={column.id}
          data-column={column.id}
          aria-label={column.label}
          data-target={target === column.id || undefined}
          className={cn(columnClassName, column.className)}
        >
          {column.header}
          <ul className="flex flex-1 flex-col gap-(--board-gap,0px)">
            {column.items.map((item) => (
              <li
                key={item.id}
                data-flip={item.id}
                className={cn('board-item', canDrag(item) && 'board-draggable')}
                onPointerDown={(event) => {
                  if (event.pointerType !== 'mouse' || event.button !== 0 || !canDrag(item)) return;
                  start({
                    item,
                    element: event.currentTarget,
                    x: event.clientX,
                    y: event.clientY,
                    hasMoved: false,
                  });
                }}
                onClickCapture={(event) => {
                  if (!wasDragged.current) return;
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                {renderItem(item)}
              </li>
            ))}
            {column.items.length === 0 && empty && (
              <li className="type-small text-muted-foreground">{empty}</li>
            )}
          </ul>
        </section>
      ))}
    </Flip>
  );
}
