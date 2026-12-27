import { STATUSES } from '@/components/shared/status';
import { Example, Section } from './section';

const COLORS = {
  Surfaces: [
    'background',
    'surface',
    'card',
    'popover',
    'muted',
    'secondary',
    'accent',
    'sidebar',
    'field',
  ],
  'Text and lines': ['foreground', 'muted-foreground', 'border', 'input', 'ring'],
  Brand: ['primary', 'primary-foreground', 'brand', 'destructive', 'destructive-fill'],
  Charts: ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'],
};

function Swatches({ tokens }: { tokens: string[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {tokens.map((token) => (
        <li key={token} className="w-36">
          <div className="h-12 rounded-md border" style={{ background: `var(--${token})` }} />
          <p className="type-caption mt-1 font-mono break-words">{token}</p>
        </li>
      ))}
    </ul>
  );
}

export function Colors() {
  return (
    <Section id="colors" title="Colors" description="The names are the tokens in tokens.css.">
      {Object.entries(COLORS).map(([group, tokens]) => (
        <Example key={group} title={group}>
          <Swatches tokens={tokens} />
        </Example>
      ))}
      {STATUSES.map((status) => (
        <Example key={status} title={`Status: ${status}`}>
          <Swatches
            tokens={['', '-foreground', '-background', '-border'].map(
              (part) => `status-${status}${part}`,
            )}
          />
        </Example>
      ))}
    </Section>
  );
}

const TYPE_SCALE = [
  ['type-display', 'Display'],
  ['type-h1', 'Heading 1, page titles'],
  ['type-h2', 'Heading 2, large sections'],
  ['type-h3', 'Heading 3, sections and cards'],
  ['type-h4', 'Heading 4, entries'],
  ['type-body', 'Body text for explanations'],
  ['type-small', 'Small text for most of the interface'],
  ['type-label', 'Label for fields and statuses'],
  ['type-caption', 'Caption for additional information'],
  ['type-mono', '192.0.2.10 host.example.com 0O 1lI'],
];

export function Typography() {
  return (
    <Section id="typography" title="Typography" description="Geist Sans and Geist Mono.">
      <dl className="flex flex-col gap-4">
        {TYPE_SCALE.map(([className, text]) => (
          <div key={className} className="grid gap-1 md:grid-cols-[8rem_1fr] md:items-baseline">
            <dt className="type-caption font-mono text-muted-foreground">{className}</dt>
            <dd className={className}>{text}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

const BOX = 'type-caption grid size-20 place-items-center border bg-popover';

export function Shapes() {
  return (
    <Section id="shapes" title="Radius and shadow">
      <Example title="Radius">
        <div className={`${BOX} rounded-sm`}>sm</div>
        <div className={`${BOX} rounded-md`}>md</div>
        <div className={`${BOX} rounded-lg`}>lg</div>
        <div className={`${BOX} rounded-xl`}>xl</div>
      </Example>
      <Example title="Shadow">
        <div className={`${BOX} rounded-lg shadow-sm`}>sm</div>
        <div className={`${BOX} rounded-lg shadow-md`}>md</div>
        <div className={`${BOX} rounded-lg shadow-lg`}>lg</div>
      </Example>
    </Section>
  );
}
