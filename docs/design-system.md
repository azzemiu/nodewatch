# Design system

The design system of `apps/web` consists of design tokens, basic components from [shadcn/ui](https://ui.shadcn.com) and a few components of Nodewatch. The [frontend guide](frontend.md) describes the application around it, the [branding guide](branding.md) the logo, and the [design references](design-references.md) the direction for future pages.

To see everything in use, run `npm run dev:web` and open `http://localhost:5173/dev/ui`.

## Principles

- **Data first.** Surfaces are white, gray or black. Color marks actions and states, not decoration.
- **Compact and calm.** Use spacing and thin borders to separate things. Shadows are only for layers above the page.
- **One main action.** Each area has at most one primary button.
- **Never color alone.** Every state also has a text and an icon with its own shape.
- **No nested cards.** A card groups one topic. Use headings and lines inside it.

## Files

| Path in `apps/web`       | Content                                                                |
| ------------------------ | ---------------------------------------------------------------------- |
| `src/styles/tokens.css`  | Colors of both themes                                                  |
| `src/styles/index.css`   | Fonts, radii, shadows, layers, durations, typography and global styles |
| `src/styles/app.css`     | Entry point of the application. Leaves out the showcase                |
| `src/components/ui/`     | Basic components, adapted from shadcn/ui                               |
| `src/components/shared/` | Logo, statuses, check strip, page headers and states                   |
| `src/dev/`               | Showcase, for development only                                         |
| `components.json`        | Settings for the shadcn command                                        |

## Colors

Use the names, such as `bg-card` or `text-muted-foreground`, and no color values. Each token has a value for both themes, so components need no `dark:` classes.

| Token                                      | Use                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| `background`, `foreground`                 | Page and main text                                                         |
| `surface`                                  | Areas next to the content, such as the header                              |
| `card`, `popover`                          | Cards, and layers above the page                                           |
| `muted`, `muted-foreground`                | Quiet areas and secondary text                                             |
| `primary`                                  | Fill of the main action. `primary-hover` under the pointer                 |
| `brand`                                    | Blue for text and icons, such as links                                     |
| `field`, `field-foreground`, `field-muted` | Large blue areas of the landing page and the text on them                  |
| `secondary`, `accent`                      | Fill of secondary buttons, and of items under the pointer                  |
| `destructive`                              | Red for text and icons, such as errors in forms                            |
| `destructive-fill`, `destructive-hover`    | Fill of destructive buttons                                                |
| `border`                                   | Lines between areas                                                        |
| `input`                                    | Edges of form controls. Darker than `border`, because they must be visible |
| `ring`                                     | Focus outline                                                              |
| `overlay`                                  | Behind dialogs                                                             |
| `sidebar-*`                                | Reserved for the navigation. Not used yet                                  |
| `chart-1` to `chart-5`                     | Series in charts, in this order. Not for states. Not used yet              |

Tokens with a matching `-foreground` are fills, and that is the color of the text on them.

A few values differ from the original palette, because its contrast was too low: `muted-foreground` is darker in the light theme, and `primary` has the same blue in both themes, because white text is hard to read on the lighter one.

`src/styles/tokens.test.ts` checks all permitted combinations: at least 4.5:1 for text and 3:1 for icons, edges and outlines. Add a line there when a component needs a new combination.

## Statuses

| Status        | Meaning of the look                               |
| ------------- | ------------------------------------------------- |
| `operational` | Works as expected                                 |
| `warning`     | Works, but needs attention                        |
| `critical`    | Does not work                                     |
| `maintenance` | Interrupted on purpose                            |
| `offline`     | Switched off or not connected                     |
| `unknown`     | Not measured, or the result says nothing about it |

Each has four tokens: `status-warning` for icons, and `status-warning-foreground`, `-background` and `-border` for badges.

`StatusIndicator` is for rows and tables, and `StatusBadge` for places where the status should stand out. Both accept a more precise text:

```tsx
<StatusIndicator status="operational">Connected</StatusIndicator>
```

These are looks, not values of the API. Each feature maps its own states to them, as `describe-check.ts` does for the status page. Use `unknown` when nothing was measured, and never guess.

`CheckStrip` shows the history of a monitor with one mark per check. A successful check is a full mark, a failed one a short mark under a cross, and a missing result a small mark. Its description for screen readers contains the totals. All marks have the same share of the width, so a chart above it lines up with the checks.

## Typography

Geist Sans is the font of the interface. Only the headlines of the landing page and the authentication pages use Funnel Display. Geist Mono is for addresses, host names, identifiers, logs, code and measured values. Both are part of the application, so nothing is loaded from other servers.

| Class          | Size                 | Use                                  |
| -------------- | -------------------- | ------------------------------------ |
| `type-display` | 36 to 48 px          | Large titles outside the application |
| `type-h1`      | 24 px                | Page title, one per page             |
| `type-h2`      | 20 px                | Large sections                       |
| `type-h3`      | 16 px                | Sections, cards and dialogs          |
| `type-h4`      | 14 px                | Entries in a list                    |
| `type-body`    | 16 px                | Longer explanations                  |
| `type-small`   | 14 px                | Most text of the interface           |
| `type-label`   | 14 px, medium weight | Fields and statuses                  |
| `type-caption` | 12 px                | Additional information               |
| `type-mono`    | 13 px                | Monospaced text                      |

The class sets the look, and the element sets the meaning. Choose `h2` or `h3` by the structure of the page.

New classes of this kind must not start with `text-`. `cn` would take them for a color and remove the real one.

## Spacing, shape and motion

| Topic    | Convention                                                                                                                                            |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacing  | Tailwind steps of 4 px. 8 px within a group, 12 to 24 px between groups, 32 px or more between sections                                               |
| Radius   | `rounded-sm` 6 px, `rounded-md` 8 px for controls, `rounded-lg` 10 px, `rounded-xl` 12 px for cards                                                   |
| Shadow   | `shadow-md` for menus, `shadow-lg` for dialogs. None for cards                                                                                        |
| Layers   | `z-sticky` for fixed headers, `z-overlay` for menus and dialogs. Toasts are above both                                                                |
| Duration | `duration-fast` 120 ms for hover, the default. `duration-base` 160 ms, `duration-slow` 220 ms for dialogs, `duration-scene` 420 ms for demonstrations |
| Easing   | `ease-out` for what appears, leaves or answers. `ease-in-out` for what moves from one place to another                                                |

Animations show where something comes from or goes to. Components use CSS only. The demos of the landing page also use the Web Animations API, see [landing page](landing-page.md#motion). All of them stop when the system asks for reduced motion.

Buttons shrink to 97% while they are pressed, except links and disabled actions.

On touch screens, controls that are not in a text are at least 44 px high and wide. Use `pointer-coarse:h-11` or `pointer-coarse:size-11`, and keep the size of the icon. The buttons of `ThemeSwitch` and the close button of `Sheet` already do this.

## Themes

Users choose a light, a dark or the system theme. The choice is stored in the browser, applies to all open tabs, and the system theme follows changes at once. If the storage is blocked, the choice lasts until the page is closed.

- `public/theme.js` sets the class `dark` before the first paint, so the page does not flash. It is a separate file and not an inline script, so a strict content security policy can stay in place.
- `ThemeProvider` takes over afterwards. It is the only source for the theme. Read it with `useTheme`, and offer the choice with `ThemeSwitch`. In a menu on phones, use it with `hasLabels`.
- Components need neither. The tokens change with the class, also for toasts and for native controls such as scrollbars.

## Application

Pages behind the sign-in have a calmer look, which comes from the Watchroom prototype. `AppLayout` sets `data-frame="app"` on the root element, and `tokens.css` changes the tokens below it. Components stay the same, and all other pages keep their colors. The tests in `tokens.test.ts` check the contrast of all four combinations.

- `type-page` is the title of a page, and `type-tag` the small text of labels in the navigation.
- **Density.** `data-density` is `comfortable` or `compact`. The `--density-` variables contain what it changes, such as `min-h-(--density-nav)`. Components never ask which density is active. On touch screens, controls keep their 44 px in both.
- `AppPage` gives a page its header, width and distances. `Panel` is a surface for related content. `Notice` is a strip above the page for something that needs attention but does not stop the work.
- `Hint` names a button that shows only an icon. See the [rules](application.md#frame).

## Components

`Button`, `Input`, `Textarea`, `Label`, `Checkbox`, `Switch`, `Select`, `RadioGroup`, `Separator`, `Card`, `Badge`, `Avatar`, `Table`, `Skeleton`, `Progress`, `Tabs`, `DropdownMenu`, `Tooltip`, `Popover`, `Dialog`, `AlertDialog`, `Sheet`, `Breadcrumb`, `Accordion`, `Alert`, `Toaster` and `Spinner` are in `components/ui`. The documentation of shadcn/ui applies, with these differences:

- `Button` does not submit forms unless `type="submit"` is set. With `isLoading` it ignores clicks but keeps the focus. The variant `default` is the primary button.
- `CardTitle` accepts `asChild`, so that a title can be a real heading.
- `Alert` has the variants `success` and `warning`. Set `role="alert"` only when it appears because of something that just happened.
- `Tooltip` needs no provider.
- `Toaster` is in `AppLayout`, once for the application. Public pages have none. See the [rules](application.md#frame).

`components/form` contains `FormField`, `FormMessage` and `SubmitButton`, which reserve the place for messages. `components/shared` contains `AppPage`, `Panel`, `PagePlaceholder`, `Notice`, `Hint`, `NodewatchLogo`, `CheckStrip`, `PageHeader`, `SectionHeader`, `LoadingState`, `EmptyState`, `ErrorState`, the statuses and these parts for lists and dialogs:

- `Face` shows the initials of a person, in any script.
- `Choice` is a list of radio buttons for options that need an explanation, and `Pick` a filter above a list.
- `RowsPlaceholder` stands for rows that load, and `OutdatedList` explains why a list could not be updated.
- `UnsavedChanges` asks before somebody leaves a form with changes. Signing out is never blocked.
- `ShowMore` loads the next page of a list, and explains when that fails.
- `SettingsLayout` puts links beside several pages with one title. `SettingsSection`, `SettingsRow`, `Facts` and `Fact` arrange their content.
- `RoomyButton` wraps its label where a page is narrow or the text is large. `CopyButton` copies a value and reports the result.
- `SeriousDialog` and `SeriousForm` ask for the password before a [serious change](settings.md#serious-changes).
- `ConfirmDialog` asks before something that cannot be undone. It stays open until the result is known, and the safe button has the focus. Without an action it only explains.

A failed request is an `ErrorState` and never an `EmptyState`.

Conventions:

- Components in `ui` know nothing about the product. Those in `shared` contain no requests and no types of the API.
- Join classes with `cn` from `@/lib/utils`. Later classes replace earlier ones, so `className` comes last.
- Use an `AlertDialog` for actions that cannot be undone, and a `Dialog` for everything else.

### Add a component from shadcn/ui

1. Look at it first, from `apps/web`: `npx shadcn@latest add <name> --dry-run`.
2. Run the command without `--dry-run`. Never confirm to overwrite existing files, because they are adapted.
3. Adapt the new file:
   - Remove `"use client"`, `dark:` classes and color values such as `bg-black/50`.
   - Import `cn` from `@/lib/utils` and types with `import type`.
   - Remove `outline-none` and `ring` classes. The global focus outline replaces them.
   - Replace `z-50` with `z-overlay`, and fixed durations with the tokens.
4. Run `npm run format`, and review changes to `package.json`, the lockfile and `index.css`. Pin exact versions.
5. Add the component to the showcase and check it in both themes.

## Accessibility

The target is WCAG 2.2 AA.

- All elements show the same focus outline. Do not remove it.
- Icon buttons need an `aria-label`. A tooltip does not replace it.
- Icons next to a text get `aria-hidden="true"`.
- Every form control has a `Label`. Connect an error with `aria-invalid` and `aria-describedby`.
- Dialogs and sheets need a title and a description. Those that open without a button of their own use `useReturnFocus`.
- If the name of a button needs more than its visible text, let its `aria-label` start with that text.
- Targets are at least 24 by 24 px. Checkboxes and switches have an invisible margin for this.
- Use `aria-disabled` instead of `disabled` when a button would otherwise lose the focus, as `isLoading` does.

## Showcase

`/dev/ui` shows the logo and all tokens and components with their states. It needs no API, no account and sends no requests. Its sample content is in `src/dev/fixtures.ts`.

`/dev/auth` shows the [pages for signing in, registering, verifying an address and recovering a password](design-references.md#authentication) with invented results. It ignores what is entered and sends nothing. `?state=` selects a state, and `?bar=off` hides the selection.

### Application concepts

`/dev/concepts` compares four prototypes for the design of the signed-in application. Watchroom, the fourth, is approved as the foundation. The [application](application.md) follows its design with its own components. None of the prototypes is part of the product.

| Address           | Name       | Organized by |
| ----------------- | ---------- | ------------ |
| `/dev/concepts/1` | Watchline  | Time         |
| `/dev/concepts/2` | Caseload   | Decisions    |
| `/dev/concepts/3` | Groundplan | Place        |
| `/dev/concepts/4` | Watchroom  | All of them  |

The first three share invented data and rules in `src/dev/concepts/shared`. Watchroom unites them and has its own in `src/dev/concepts/unified`, with workspaces from empty to 1,000 assets and all roles. All of it lives in memory only, except the theme, the density and the width of the sidebar. They send no requests, and a reload starts again. The bar above a concept switches the concept on the same screen, changes the sample data and runs the next check. In Watchroom, it also changes the role and shows pages that load, fail or have old data. `?preview=clean` hides it.

Watchroom has a comfortable and a compact density. Sizes are the `--nw-` variables in `unified.css`, and the heights of virtual rows come from `useRows` in `density.tsx`. Components never ask which density is active. The choice is part of the account page and of the button beside the account, is kept in the browser, and `?density=compact` sets it for one visit.

Its sidebar shows only icons in windows below 1280 pixels, or when somebody collapses it. The browser keeps that choice for small and for large windows. In the navigation, a page opens in the view in which it was left.

- `Hint` names a button that shows only its icon. It stands directly around the `<button>`, never around a component that sets its own `onClick`. Radix passes its click handler on as a property, which then replaces the one of the component.
- Menus, panels and hints close without an animation. While they fade, they still take clicks and the Escape key.
- Dialogs without a button of their own use `useReturnFocus`, so that the focus goes back to where it was.

`npm run test:web:prototype` [tests the navigation](browser-tests.md#prototypes) in three browsers.

### Production

The routes exist only when `import.meta.env.DEV` is true. Builds replace the condition with `false`, so neither the pages nor their styles are part of the production files. Do not import from `src/dev` elsewhere.
