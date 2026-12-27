# Branding

The product is called **Nodewatch**, written as one word with a capital N. Its logo is called **Signal**. The logo is approved. Do not redraw, extend or replace it.

To see all variants, run `npm run dev:web` and open `http://localhost:5173/dev/ui#branding`.

## Meaning

- The W is an activity signal.
- The detached dot is a monitored node.
- Together they stand for connected infrastructure, visibility and continuous monitoring.

The dot is a permanent part of the logo. **Never use it to show the status of a service**: do not recolor, animate, hide or count with it. Use `StatusIndicator` or `StatusBadge` next to the logo instead.

## Variants

| Variant      | Use                                                 | Smallest width |
| ------------ | --------------------------------------------------- | -------------- |
| `horizontal` | The primary logo, for headers and most other places | 120 px         |
| `mark`       | Places with less space, such as a collapsed sidebar | 16 px          |
| `stacked`    | Square places with much space, such as a title page | 120 px         |

The usual width is 152 px in headers and 32 px for the mark. Below 40 px, the mark has a simpler shape with a clear gap under the dot. It is the shape of the browser icon.

Keep a clear space around the logo that is at least as wide as the dot. This is 4.3% of the width of the horizontal logo, or 7 px at 152 px, and 16% of the width of the mark.

## Colors

| Part     | On light  | On dark   |
| -------- | --------- | --------- |
| Signal   | `#2563EB` | `#3B82F6` |
| Wordmark | `#09090B` | `#FAFAFA` |

Where only one color is possible, the whole logo is black `#000000`, white `#FFFFFF`, or the color of the text around it.

## In the web application

`NodewatchLogo` in `components/shared` is the only implementation. It draws the original shapes, and the letters are outlines that need no font.

```tsx
<NodewatchLogo width={152} />
<NodewatchLogo variant="mark" width={32} />
<NodewatchLogo tone="mono" className="text-muted-foreground" />
```

| Property     | Meaning                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `variant`    | `horizontal` is the default                                                                                       |
| `width`      | Pixels. The height follows from it. The default is 160, and 32 for the mark                                       |
| `tone`       | `auto` follows the theme. `on-light` and `on-dark` are for surfaces that never change. `mono` uses the text color |
| `decorative` | Hides the logo from screen readers                                                                                |
| `className`  | Position and margins. Do not set the size here                                                                    |

`auto` needs no JavaScript. The signal uses the token `--logo-signal`, and the wordmark uses the color of the text, so both change together with the theme. Place this tone only where the text has the color `foreground`.

### Placement

- Headers: `horizontal`, at the top left, linked to the start page.
- Pages around an account: `mark` with 60 px, centered above a heading that contains the name. It is `decorative` and no link, because the frame has a link to the start page.
- Collapsed sidebar: `mark`.
- Errors that replace the whole page: `horizontal`. Pages within a layout already have it in the header.
- Show the logo once per view, and do not write "Nodewatch" next to it.

## Accessibility

- The logo is an image with the name "Nodewatch", which also names a link around it.
- Set `decorative` if a text next to it or the label of the link already says the name.
- Contrast is at least 3:1 on all surfaces of both themes. The tests check this.

## Browser icons

| File in `apps/web/public` | Use                                                                          |
| ------------------------- | ---------------------------------------------------------------------------- |
| `favicon.svg`             | Browser tab. Follows the theme of the system, not the one of the application |
| `favicon.ico`             | Browsers without support for SVG icons. Contains 16 to 64 px                 |
| `apple-touch-icon.png`    | Home screen of Apple devices                                                 |

`index.html` refers to them. There is no web manifest and no service worker, so the larger icons from the brand archive are not part of the repository.

## Emails

`renderEmail` puts the horizontal logo above every message. The [email guide](email.md#logo) describes how it is attached.

The file `apps/api/src/modules/mail/assets/nodewatch-logo.png` was made from the supplied `nodewatch-horizontal-on-light.png`. It has a quarter of the size, 560 × 92 pixels, and a white background instead of a transparent one. Some email clients turn white areas dark on their own, and the black letters would disappear there.

## Incorrect use

- Stretching the logo, or setting width and height separately
- Typing the name in a font instead of using the wordmark
- Changing the distance between signal, dot and wordmark, or leaving out the dot
- Gradients, shadows, glow or outlines
- Other colors, for example red during an outage
- Animating the dot or the signal
- A box or circle behind the logo to make it stand out
- The light version on a dark surface, or the other way round
- A second logo, or a variant for a single feature
