import { Component, createRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { EASE_OUT, GHOST } from './motion';
import { isMotionReduced } from './use-reduced-motion';

interface SwapProps {
  /** A new value replaces the content. With the same value, it only updates. */
  id: string | number;
  /** Where new content comes from, in pixels. */
  from?: readonly [x: number, y: number];
  /**
   * For large content with a background. The new one lies under the old one, which is wiped away
   * from the side of `from`. Two texts are never legible at the same place.
   */
  isSolid?: boolean;
  /** Milliseconds until the change can be seen. */
  delay?: number;
  /** The same for the old content, if it should leave earlier. */
  exitDelay?: number;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

/** Milliseconds. As long as the line above the tabs needs to its new place. */
const WIPE = 380;

interface Leaving {
  ghost: HTMLElement;
  /** Its place on the screen. */
  x: number;
  y: number;
}

const at = (x: number, y: number) => ({ transform: `translate(${x}px, ${y}px)` });

/**
 * Lets old and new content overlap, so that no change passes through an empty place. The new
 * content is there at once. Only a copy of the old one stays for a moment, and a further change
 * replaces it, so fast changes cannot pile up. It is a class because hooks cannot read the page
 * before a change.
 */
export class Swap extends Component<SwapProps> {
  private readonly host = createRef<HTMLSpanElement>();

  private get content() {
    return this.host.current?.querySelector<HTMLElement>(`:scope > :not(.${GHOST})`);
  }

  override getSnapshotBeforeUpdate(previous: SwapProps): Leaving | null {
    const old = this.content;
    const host = this.host.current;
    if (previous.id === this.props.id || !host || !old || isMotionReduced()) return null;
    const ghost = old.cloneNode(true) as HTMLElement;
    ghost.classList.add(GHOST);
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    // It may still be appearing itself. The size has fractions, without which texts would wrap.
    const { width, height, opacity } = getComputedStyle(old);
    Object.assign(ghost.style, { width, height, opacity });
    const { left, top } = host.getBoundingClientRect();
    return { ghost, x: left + old.offsetLeft, y: top + old.offsetTop };
  }

  override componentDidUpdate(_props: SwapProps, _state: unknown, leaving: Leaving | null) {
    const host = this.host.current;
    const next = this.content;
    // Without the animation, nothing would remove the copy.
    if (!leaving || !host || !next?.animate) return;
    const { ghost } = leaving;
    const { from: [x, y] = [0, 0], isSolid = false, delay = 0, exitDelay = delay } = this.props;
    for (const older of host.querySelectorAll(`:scope > .${GHOST}`)) older.remove();
    // The host may have another size now, but the old content stays where it was.
    const { left, top } = host.getBoundingClientRect();
    ghost.style.left = `${leaving.x - left}px`;
    ghost.style.top = `${leaving.y - top}px`;
    host.append(ghost);

    const isWiped = isSolid && x !== 0;
    const gone = x > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
    const leave = ghost.animate(
      isWiped
        ? [{ clipPath: 'inset(0)' }, { clipPath: gone }]
        : [at(0, 0), { ...at(0, -y / 2), opacity: 0 }],
      {
        // The exit is shorter, so that both can hardly be read at the same time.
        duration: isWiped ? WIPE : isSolid ? 200 : 90,
        delay: exitDelay,
        easing: isWiped ? EASE_OUT : 'ease-out',
        fill: 'both',
      },
    );
    leave.onfinish = () => ghost.remove();
    next.animate([{ ...at(x, y), ...(!isSolid && { opacity: 0 }) }, at(0, 0)], {
      duration: isSolid ? WIPE : 280,
      delay: isSolid ? delay : delay + 50,
      easing: EASE_OUT,
      fill: 'backwards',
    });
  }

  override render() {
    const { id, className, contentClassName, children } = this.props;
    return (
      <span ref={this.host} className={cn('relative block', className)}>
        <span key={id} className={cn('block', contentClassName)}>
          {children}
        </span>
      </span>
    );
  }
}
