# Landing page

This is the design specification of the public landing page at `/`. **It is implemented completely** (Phases 07.3.3 and 07.6), and replaces the page of the Phases 07.2 to 07.3.2.

The page follows the [design system](design-system.md) and the [branding guide](branding.md). [Design references](design-references.md) lists what influenced it.

## What the product is

The page may only promise what the repository documents. Three groups matter.

| State                              | Content                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Works today                        | System status page, themes, accounts with email verification and password recovery                                                                      |
| Designed, with a database schema   | Workspaces, three roles, assets, HTTP monitors, check results, incidents, tasks                                                                         |
| Planned, without a schema or later | Invitations, notifications, incident timeline, comments, live updates. Host agents after the MVP. AI features only if real incident records show a need |

Rules from [architecture](architecture.md), [workspaces](workspaces.md) and the Prisma schema that the demonstrations must follow:

- Only **services** are checked, over HTTP. Defaults: every 60 seconds, 5 second timeout, status 200 expected.
- **Three failures in a row** open an incident. The incident, its primary task and the notification are created together.
- A service has **at most one unresolved incident**. Further failures stay on it.
- The task goes to the owner of the asset. Without an available owner it is **Unassigned**.
- **Acknowledging** the incident moves the task to In progress, and starting the task acknowledges the incident.
- **Two successes in a row** confirm recovery. The incident stays open until an engineer writes down the outcome and selects **Resolve**.
- Two intervals without a result make a service **Unknown**. An asset without a monitor is **Not monitored**.
- Only Admins and Members can be assigned work. Viewers can read.

The product has no severity, no priority, no incident numbers, no dependencies between assets, no CPU or memory metrics, and no asset kind for databases. The page must not show any of them. The database has criticality, relationships and more types since Phase 10.2, but nobody can use them before the pages exist.

## Creative direction

### Idea: the line

**An outage is drawn as a line, as on the map of a railway.** The service is a thick line. When it goes down, the line becomes hollow. At the third failed check, the incident and its task branch off. They run beside the service together with the person who works on them, and return only when somebody resolves the incident.

The drawing therefore shows what most monitoring pages leave out: the recovery and the resolution are two different places. Every other section continues the line. It breaks in the detection section, connects assets with owners in the inventory, and becomes the slider of the overview.

| Drawing                       | Meaning                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| Full line                     | The service works, or somebody works on the incident                |
| Hollow line                   | The service is down, or the incident is open and nobody has started |
| Mark on the line              | A successful check. Its length is the response time                 |
| White or red square with an X | A failed check                                                      |
| Dotted line                   | What can still happen                                               |

### Look

- **Blue opens and closes the page.** `bg-field` with `text-field-foreground` and `text-field-muted` covers the hero and the closing section. In between, the page is white or near-black. Red is never placed directly on blue, only on a white square or a badge.
- **Headlines use Funnel Display**, whose cut ends resemble the lines. Only the authentication pages use it too, and it is loaded with these pages. All other text uses Geist.
- No gradients, glows, glass, photographs, background patterns, small labels above headings or rows of equal cards.
- Both themes have the same composition. The page forces neither.

## Honesty rules

- The introduction says that Nodewatch is **in development** and that the outage runs on sample data.
- Every demonstration with people or assets says **sample data**. The dashboard is called a design of the planned dashboard.
- Things beyond the MVP carry a **Planned** badge where they appear.
- All sample addresses use `example.com`. People and assets are invented.
- No customer numbers, reviews, logos, uptime, performance or security claims, and no prices.
- Demonstrations send no requests and store nothing. The landing page must not call `useAuth`, because the first use starts a session request.
- When a feature ships, change its wording in the same change.

## Structure

| Section   | Anchor       | Question it answers              | What the visitor does                                       |
| --------- | ------------ | -------------------------------- | ----------------------------------------------------------- |
| Hero      | `#outage`    | What does Nodewatch do?          | Acknowledges and resolves an outage as Sam                  |
| Detection | `#detection` | When is a service down?          | Lets checks fail, one by one or with three examples         |
| Inventory | `#inventory` | What is checked, and who owns it | Selects an asset and sees its route                         |
| Board     | `#board`     | How does the team work on it?    | Takes, starts and finishes tasks as Admin, Member or Viewer |
| Overview  | `#overview`  | What does the product look like? | Moves the dashboard through the outage                      |
| Questions | `#questions` | What else should I know?         | Opens answers                                               |
| Closing   |              | What can I do now?               | Creates an account or runs the outage again                 |
| Footer    |              |                                  |                                                             |

The header links to five sections and the system status, and marks the section that is read. On phones, the links and the theme switch are in the menu. **Run the outage** leads to the hero and starts the outage from the beginning, also when the visitor is already there. It passes `RUN_OUTAGE` as the state of the link. It is the first link of the menu and the second action at the end of the page. The header leaves it to the hero, whose own button is always near.

**Get started** leads to `/register` and is the main action of the header, the menu and the closing section, which also says that only the account exists so far. **Sign in** leads to `/login`. On phones it is in the menu, and below 352 px **Get started** is only there too. Both become **Open app** if this tab already knows the user, and never send a request. Between 1024 and 1280 px, the header leaves out the system status, which is in the footer. Add a link only together with its target, in `layouts/start-links.ts`.

## Demo scenario

All sections share one scenario from one file. Nothing is random, so tests and screenshots are repeatable.

**Workspace:** Example workspace.

| Asset              | Kind           | Address or name      | Owner      | Normal state                       |
| ------------------ | -------------- | -------------------- | ---------- | ---------------------------------- |
| Customer portal    | Service        | `portal.example.com` | Sam Okafor | Healthy, about 140 ms              |
| Help desk          | Service        | `help.example.com`   | Mira Novak | Healthy, about 90 ms               |
| Staff wiki         | Service        | `wiki.example.com`   | Mira Novak | Unknown. Just added, no result yet |
| File server        | Server         | `files-01`           | Sam Okafor | Not monitored                      |
| Office switch      | Network device | `switch-01`          | No owner   | Not monitored                      |
| Reception computer | Computer       | `desk-04`            | Mira Novak | Not monitored                      |

**People:** Mira Novak (Admin), Sam Okafor (Member), Lena Fischer (Viewer). They have initials and no photographs.

**Tasks besides the incident:** "Replace the office switch" (To do, Unassigned), "Renew help desk certificate" (In progress, Mira Novak), "Label meeting room equipment" (Done, Sam Okafor).

**The outage:**

| Clock          | Event                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------- |
| 10:40          | Check succeeds, 200 after 142 ms                                                                    |
| 10:41          | First failure, status 503                                                                           |
| 10:42          | Second failure                                                                                      |
| 10:43          | Third failure. Incident "Customer portal is down", its task and the notification to Sam are created |
| 10:45          | Sam acknowledges. The task moves to In progress                                                     |
| 10:44 to 10:51 | Checks keep failing. No second incident                                                             |
| 10:52          | First success                                                                                       |
| 10:53          | Second success. Recovery confirmed                                                                  |
| 10:56          | Sam resolves. Outcome: "Restarted the web service after a failed update." The task moves to Done    |

The status between the first and third failure is not defined in the architecture. The demos keep "Healthy" and show "1 of 3 checks failed" next to it. That resolving also completes the task follows from [database design](database.md#data-integrity). Correct both here if the domain rules decide otherwise.

## Sections

### Hero

- `simulation.ts` contains the state machine, `use-simulation.ts` its one timer. The outage starts by itself 2.6 seconds after it became visible, once. It stops at **Acknowledge** and **Resolve** until the visitor decides. Reset ends it, and it does not start by itself again.
- **A decision is offered only after its reason is visible.** `task` and `recovered` first keep the phase before, until the line, the badge and the text have arrived. Then the phase changes and the button with it. `demo/pace.ts` contains the times, so that the drawing and the texts cannot drift apart.
- The console always says whom the visitor plays. "Your turn, Sam" was not clear without that.
- The text next to the health explains each status that does not follow from the last check, such as "1 of 2 checks passed" (`progressOf`). The overview uses the same function.
- One button leads through all steps and keeps its place and the focus. Double clicks and held keys do not confirm the next step.
- `outage/geometry.ts` calculates the drawing in pixels from its width. From 1024 px on, time runs from left to right, and the console lies below the healthy part of the line. Below, time runs from top to bottom. The console is beside the drawing from 640 px on, and at the lower edge of the screen on phones.

### Detection

`detection/rules.ts` applies the rules to twelve checks. It is a pure function for the demonstration only. Rules for the product belong in `packages/domain`.

### Inventory

Only services have a line to **HTTP checks**. The unassigned asset has a dotted line. The order of the assets is chosen so that no lines cross. Below 1024 px, the list shows the owner in each row and the text below explains the selection.

### Board

`board/board-state.ts` decides who can do what, as in [workspaces](workspaces.md). A Viewer sees no buttons. Starting the task of the incident acknowledges the incident. It cannot be finished on the board, because it is done when the incident is resolved. After an action, the focus moves with the card.

### Overview

`DashboardPreview` shows any stage of the scenario. It is a picture: hidden from screen readers and `inert`, with a description beside it. The slider is a native range input and reads out the time and the event. Its own handle is invisible, and `landing-handle` follows it, so that it glides. Four buttons lead to the important moments. After the recovery, the incident stays visible with the time when the service recovered, because both are true.

## Motion

| Need                                | Solution                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Lines that are drawn                | SVG with `pathLength="1"` and a transition of `stroke-dashoffset`                                                          |
| Clock and stations at their heads   | A transition of `translate` with the same time and curve as the line. The clock reads its place, so it passes every minute |
| Checks                              | They appear when the line passes them, with `--delay`                                                                      |
| Closing drawing                     | `clip-path` uncovers the finished drawing once                                                                             |
| Content that replaces other content | `Swap`                                                                                                                     |
| Tasks that change the column        | `useMoves`                                                                                                                 |
| Charts of the dashboard             | `useShift`                                                                                                                 |
| Start when visible                  | `useIsVisible`. The outage pauses out of sight                                                                             |

There is no animation library, because the page needs no gestures or springs.

- **The state changes at once, and only its picture waits.** Texts, tests, screen readers and reduced motion always see the final state.
- **A cause comes before its effect.** The line reaches a check before its cross appears, and the branch grows before its station.
- **Transitions instead of keyframes**, so every step can be interrupted and continues from where it is.
- **Nothing is empty in between.** `Swap` keeps one copy of the old content until it has left, with the class `landing-ghost`.
- **What travels starts softly and arrives slowly** (`--ease-travel`, 640 to 1300 ms by distance). What appears or answers a press uses `--ease-out`.
- **A new size is not a movement.** While the window changes its size, `data-resizing` switches the transitions off.
- Sections do not fade in while scrolling. The logo and its dot are never animated. Nothing repeats endlessly or takes over the scrolling.
- An element with `clip-path` is not visible for an `IntersectionObserver`. Observe its parent.

`demo/motion.ts` and `demo/pace.ts` repeat the curves of the style sheets for scripts, and tests compare them.

### Reduced motion

The global rule in `index.css` shortens durations. **Delays** are not shortened, so set them only inside `@media (prefers-reduced-motion: no-preference)` or after asking `isMotionReduced`. **Timers** do not know the setting. The outage then does not start by itself, and each button leads directly to the next decision.

## Responsive behavior

Checked at 320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440 and 1920 px, on phones in landscape, and at 200% and 400% zoom. With a font size of 200% in the settings of the browser, a phone is narrower than 18rem. The labels of the outage are below the drawing then, the console no longer stays at the edge, and rows become columns. Use `max-[18rem]:` for this, or `@max-[15rem]:` inside of the dashboard.

- **Phones** have their own drawing, a list instead of the map, one column for the board and two rows of six checks. Everything that can be touched is at least 44 px high.
- **Below 1024 px**, the links of the header are in the menu.
- On low screens, the console shows shorter texts, so that the drawing stays visible.

## Accessibility

The target is WCAG 2.2 AA.

- One `h1`, and sections named by their `h2`. Anchors have `tabIndex={-1}` and receive the focus.
- Everything works with the keyboard, with native buttons, radio buttons and a range input.
- Drawings are hidden from screen readers. Service, incident and task are text at any time. A live region reports each phase of the outage, not each stage, because these follow too closely.
- Every state has a text or a shape besides its color. The field colors are part of `tokens.test.ts`.
- Inactive actions use `aria-disabled`, so they stay reachable and keep the focus.

## Performance

| Value                                                               | Target             | Measured in Phase 07.6 |
| ------------------------------------------------------------------- | ------------------ | ---------------------- |
| Largest Contentful Paint on a throttled phone                       | 2.5 s or less      | 2.2 s, 1.7 s again     |
| Cumulative Layout Shift                                             | 0.05 or less       | 0.001 or less          |
| JavaScript of the landing route                                     | 35 kB gzip or less | 28 kB                  |
| Growth of the first file, which was 153 kB before the first section | 3 kB gzip or less  | 1 kB                   |

The first value is from a new browser process, the second from another visit in the same one, both with four times slower JavaScript, 150 ms delay and 1.6 Mbit/s. Before Phase 07.6 they were 2.23 and 1.79 s. The rest of the time is the application itself, mostly React, the router and Zod. All sections are in one file, because the complete page is smaller than the budget. The font adds 17 kB. There are no images, videos or canvas.

The browser builds the page, so the first display waits for the application. Rendering `/` at build time is a possible later step. Search engines and link previews see only the title and description in `index.html`.

## Tests

| Subject        | File                                                                               |
| -------------- | ---------------------------------------------------------------------------------- |
| Complete page  | `landing.test.tsx`. Every test fails if the page sends a request                   |
| Scenario       | `demo/scenario.test.ts`, the rules, times and states of the story                  |
| State machine  | `demo/simulation.test.ts`, each event in each phase, and enough time for each step |
| Pace           | `demo/pace.test.ts`, the curve and the order of the checks                         |
| Drawing        | `outage/geometry.test.ts`, everything inside, branches grow and return             |
| Detection      | `detection/rules.test.ts`                                                          |
| Roles          | `board/board-state.test.ts`                                                        |
| Content change | `demo/swap.test.tsx`                                                               |

jsdom has no `IntersectionObserver` and no `matchMedia`. The test setup has small replacements, with `setInSight` for the scroll position. Check changes also by eye, at all widths, in both themes and with reduced motion.

## Excluded or postponed

**Excluded:** world map, photographs, prices, reviews, customer logos, live counters, code samples, workflow builder, chat or AI features, newsletter, cookies and tracking.

**Postponed:** Host agent details until agents are developed, dependencies between assets until the data model has them, live status in the footer (it would send a request on every visit), rendering at build time, preview image for links, translations.
