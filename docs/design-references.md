# Design references

This document records the approved design direction for future pages. Of the pages below, the landing page, the pages for signing in and registering, and the frame of the application exist. The [roadmap](roadmap.md) shows what is implemented.

The references show a direction, not a source. Build original pages with the [design system](design-system.md) and the [logo](branding.md). Do not install complete templates, and do not assume access to the source code of paid ones. The descriptions here apply if a reference changes or disappears.

| Page              | Reference                                                                    | State                 |
| ----------------- | ---------------------------------------------------------------------------- | --------------------- |
| Landing page      | Own direction, see below                                                     | Exists                |
| Authentication    | [21st.dev, sign-in-3](https://dev.21st.dev/@diarmuradi/components/sign-in-3) | Sign-in, registration |
| Application frame | Watchroom, the fourth [prototype](design-system.md#application-concepts)     | Exists                |
| Dashboard         | [shadcn/ui blocks](https://ui.shadcn.com/blocks), `dashboard-01`             | Planned               |

## General direction

Linear, Vercel and Better Stack are further references for clarity, density and restraint.

All pages use Geist Sans and Geist Mono, with Funnel Display for the headlines of the landing page and the authentication pages only, Lucide icons, shadcn/ui, the existing design tokens and the Signal logo.

## Landing page

The page has its own direction, "the line", described in its [specification](landing-page.md#creative-direction). It replaced the dark page with a centered headline above a dashboard that followed the [Aceternity UI template](https://ui.aceternity.com/pages/inference-landing-page).

Design descriptions from the `awesome-design-md` collection influenced principles, not appearance. The collection stays outside this repository.

| Studied     | Principle that was used                                            |
| ----------- | ------------------------------------------------------------------ |
| Linear      | The product is the protagonist, and there is only one accent color |
| Palantir    | Large statements and a quiet frame                                 |
| Sentry      | A committed colored area with light panels on it                   |
| PlanetScale | Each color has one task                                            |
| Oura        | One expressive moment, followed by calm sections                   |
| Apple       | Reading sizes for secondary text, 44 px targets                    |
| Intercom    | Very small text only for metadata                                  |
| IBM         | Plain labels without decoration, generous targets                  |
| Airbnb      | The main action stays at the thumb on phones                       |

## Authentication

All pages around an account share `AuthLayout`: one column of 384 px in the middle of an open page, without a card. The sign-in page at `/login` is the first of them. Registration, email verification and password recovery follow it. See all of them with all states at `http://localhost:5173/dev/auth` during development.

From the reference come the centered column, the symbol above the heading, and the order and proportions of the form. Its picture, testimonial, social buttons and "Keep me logged in" were not used. A split screen with an illustration was tried and rejected, because it took much space and said little.

- **Nothing moves.** Every message has its place before it appears. The place above the button has two lines, because the errors of the whole form are the longest. Tests in a browser must show the heading, the fields and the button at the same position in all states.
- **Blue means Nodewatch or go.** Only the symbol, the main action and the focus are blue. Links have the color of the text.
- **One quiet light.** The light theme gets darker towards the edges, and in the dark theme the place of the form gets lighter. There is no other decoration.
- **The name is in the heading.** The symbol above it has no name of its own and does not move.
- **Registration is the same page with more fields.** First and last name share a row where there is space. Everything else keeps its size, so long pages scroll.
- **One rule, fifteen ticks.** The password needs 15 characters and nothing else, so there is one line with one tick for each, like the checks on the start page. No strength score, because the API has none.
- **The result is honest.** It is a list of what can happen now, and it does not celebrate, because nobody knows yet whether there is a new account.
- **One symbol for links.** Pages about a link from an email show a letter. It gets a green check or a gray mark when the answer is known, and the heading says the same in words. There is no other celebration.
- **A lock for the new password.** It gets the same check as the letter.
- **Waiting is visible.** A button that has to wait stays in place and says when it works again.
- **Short motion.** A page arrives in three beats. After that, only what the user changes moves, and the spinner while the server checks.
- **Frame.** The way back, the theme and the system status are small, at the edges of the page.

Show only what the API supports. It has no social login and no choice of how long a session lasts, so there are no controls for them. If other ways to sign in are added, they belong between the main action and the link to create an account.

## Application frame

Watchroom replaced the earlier reference, the block `sidebar-07` of shadcn/ui. The [application guide](application.md) describes what exists.

- **The page is a sheet on a quiet frame.** The sidebar has no border. The page lies on it with rounded corners, and only the page scrolls.
- **One mark for the place.** The active entry has a background and a blue icon. With icons only, a blue line stands beside it.
- **The role is visible** below the name of the workspace, because it differs between workspaces.
- **Planned pages are named and say so.** They cannot be pressed.

These parts differ from the prototype on purpose:

- Phones have one bar with a menu. The bar with tabs needs several pages that exist.
- Ctrl+B changes the sidebar. The prototype used a single character, which disturbs speech input. There is no command palette yet, because there is little to find.
- Creating a workspace is a page with an address, and not a dialog.
- The overview shows facts about the workspace, and no measurements.

## Dashboard

- Placed in the application frame
- Summary cards and interactive charts
- Data tables for infrastructure
- Overview of incidents, health of services and recent activity
- Responsive layout

Show measured data only. Without data, show an empty state and never invented numbers.
