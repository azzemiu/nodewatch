import { Component, createRef, type ReactNode } from 'react';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const ID = 'concept-flip';

interface FlipProps {
  /** A change of this value moves the elements to their new places. */
  watch: string;
  /** In a list, an entry that goes further than this appears there and crosses no others. */
  reach?: number;
  className?: string;
  children: ReactNode;
}
type Places = Map<string, DOMRect>;

/**
 * Moves elements with `data-flip` from where they are seen to where they belong. A class,
 * because only `getSnapshotBeforeUpdate` can measure in the middle of a running movement, which
 * lets a second change continue from there and not from the start.
 */
export class Flip extends Component<FlipProps> {
  private readonly box = createRef<HTMLDivElement>();

  private elements(): HTMLElement[] {
    return [...(this.box.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])];
  }
  override getSnapshotBeforeUpdate(previous: FlipProps): Places | null {
    if (previous.watch === this.props.watch) return null;
    return new Map(
      this.elements().map((element) => [element.dataset['flip']!, element.getBoundingClientRect()]),
    );
  }
  override componentDidUpdate(_props: FlipProps, _state: unknown, before: Places | null) {
    if (!before) return;
    const elements = this.elements();
    for (const element of elements) {
      // Where a drag has left it.
      element.style.translate = '';
    }
    if (!elements[0]?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const element of elements) {
      for (const animation of element.getAnimations()) if (animation.id === ID) animation.cancel();
    }
    const after = elements.map((element) => element.getBoundingClientRect());
    elements.forEach((element, index) => {
      const to = after[index]!;
      const from = before.get(element.dataset['flip']!);
      const isFar =
        from !== undefined &&
        Math.hypot(from.left - to.left, from.top - to.top) > (this.props.reach ?? Infinity);
      if (!from || isFar) {
        element.animate(
          [
            { opacity: 0, scale: 0.96 },
            { opacity: 1, scale: 1 },
          ],
          {
            duration: 220,
            easing: EASE_OUT,
            id: ID,
          },
        );
        return;
      }
      const [x, y] = [from.left - to.left, from.top - to.top];
      if (Math.abs(x) < 1 && Math.abs(y) < 1) return;
      // Longer ways take a little longer, so that all of them seem to have the same speed.
      const duration = Math.min(260 + Math.hypot(x, y) * 0.18, 420);
      element.animate([{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], {
        duration,
        easing: EASE_OUT,
        id: ID,
      });
    });
  }
  override render() {
    return (
      <div ref={this.box} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
