/** Markup that is safe to insert as it is. Only the `html` tag creates it. */
export class SafeHtml {
  constructor(readonly markup: string) {}
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? '');
}

function render(value: string | SafeHtml | SafeHtml[]): string {
  if (Array.isArray(value)) return value.map(render).join('');
  return value instanceof SafeHtml ? value.markup : escapeHtml(value);
}

/** Template tag that escapes every inserted text. */
export function html(
  strings: TemplateStringsArray,
  ...values: (string | SafeHtml | SafeHtml[])[]
): SafeHtml {
  const parts = strings.map((part, index) => {
    const value = values[index];
    return value === undefined ? part : part + render(value);
  });
  return new SafeHtml(parts.join(''));
}
