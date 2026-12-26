import type { ReactNode } from 'react';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { cn } from '@/lib/utils';
import { Example, Section } from './section';

/** The official values. The design tokens follow the theme, but these examples must not. */
const COLORS = {
  'Signal blue, light': '#2563EB',
  'Signal blue, dark': '#3B82F6',
  'Wordmark, light': '#09090B',
  'Wordmark, dark': '#FAFAFA',
  Black: '#000000',
  White: '#FFFFFF',
};

const MARK_SIZES = [16, 20, 24, 32, 48, 64, 128];
const HORIZONTAL_SIZES = [120, 152, 180, 240];

/** The width of the dot as a part of the width of each variant. */
const DOT = { horizontal: 48 / 1120, mark: 48 / 296 };

function Figure({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="flex max-w-full flex-col items-start gap-2">
      {children}
      <figcaption className="type-caption text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

interface SurfaceProps {
  background: string;
  /** For the monochrome logo, which has the color of the text. */
  color?: string;
  children: ReactNode;
}

function Surface({ background, color, children }: SurfaceProps) {
  return (
    <div className="rounded-lg border p-6" style={{ background, color }}>
      {children}
    </div>
  );
}

function ClearSpace({ variant, width }: { variant: keyof typeof DOT; width: number }) {
  return (
    <div className="border border-dashed border-input" style={{ padding: width * DOT[variant] }}>
      <NodewatchLogo
        variant={variant}
        width={width}
        className="outline outline-dashed outline-border"
      />
    </div>
  );
}

function BrowserIcon({ src, size, className }: { src: string; size: number; className?: string }) {
  return <img src={src} width={size} height={size} alt="" className={cn('shrink-0', className)} />;
}

export function Branding() {
  return (
    <Section
      id="branding"
      title="Branding"
      description="The approved Signal logo. The dot belongs to the logo and never shows a status."
    >
      <Example title="Variants, in the colors of the theme">
        <div className="flex flex-wrap items-end gap-10">
          <Figure caption="Horizontal, the primary logo">
            <NodewatchLogo width={240} />
          </Figure>
          <Figure caption="Mark">
            <NodewatchLogo variant="mark" width={64} />
          </Figure>
          <Figure caption="Stacked">
            <NodewatchLogo variant="stacked" width={160} />
          </Figure>
        </div>
      </Example>
      <Example title="Fixed colors, independent of the theme">
        <Figure caption="On light">
          <Surface background={COLORS.White}>
            <NodewatchLogo tone="on-light" />
          </Surface>
        </Figure>
        <Figure caption="On dark">
          <Surface background={COLORS['Wordmark, light']}>
            <NodewatchLogo tone="on-dark" />
          </Surface>
        </Figure>
        <Figure caption="Black">
          <Surface background={COLORS.White} color={COLORS.Black}>
            <NodewatchLogo tone="mono" />
          </Surface>
        </Figure>
        <Figure caption="White">
          <Surface background={COLORS.Black} color={COLORS.White}>
            <NodewatchLogo tone="mono" />
          </Surface>
        </Figure>
      </Example>
      <Example title="Mark sizes. Below 40 px it has a simpler shape">
        <div className="flex flex-wrap items-end gap-6">
          {MARK_SIZES.map((size) => (
            <Figure key={size} caption={`${size} px`}>
              <NodewatchLogo variant="mark" width={size} />
            </Figure>
          ))}
        </div>
      </Example>
      <Example title="Horizontal sizes. Below 120 px, use the mark">
        <div className="flex flex-wrap items-end gap-8">
          {HORIZONTAL_SIZES.map((size) => (
            <Figure key={size} caption={`${size} px`}>
              <NodewatchLogo width={size} />
            </Figure>
          ))}
        </div>
      </Example>
      <Example title="Clear space, at least the width of the dot">
        <ClearSpace variant="horizontal" width={240} />
        <ClearSpace variant="mark" width={128} />
      </Example>
      <Example title="Browser icons">
        <Figure caption="favicon.svg, follows the system">
          <div className="flex items-end gap-3">
            {[16, 32, 48].map((size) => (
              <BrowserIcon key={size} src="/favicon.svg" size={size} />
            ))}
          </div>
        </Figure>
        <Figure caption="favicon.ico">
          <BrowserIcon src="/favicon.ico" size={32} />
        </Figure>
        <Figure caption="apple-touch-icon.png">
          <BrowserIcon src="/apple-touch-icon.png" size={64} className="rounded-xl" />
        </Figure>
      </Example>
      <Example title="Official colors">
        <ul className="flex flex-wrap gap-3">
          {Object.entries(COLORS).map(([name, value]) => (
            <li key={name} className="w-36">
              <div className="h-12 rounded-md border" style={{ background: value }} />
              <p className="type-caption mt-1">{name}</p>
              <p className="type-caption font-mono text-muted-foreground">{value}</p>
            </li>
          ))}
        </ul>
      </Example>
    </Section>
  );
}
