# Design references

This document records the approved design direction for future pages. Of the pages below, only the landing page exists. The [roadmap](roadmap.md) shows what is implemented.

The references show a direction, not a source. Build original pages with the [design system](design-system.md) and the [logo](branding.md). Do not install complete templates, and do not assume access to the source code of paid ones. The descriptions here apply if a reference changes or disappears.

| Page              | Reference                                                                    | State   |
| ----------------- | ---------------------------------------------------------------------------- | ------- |
| Landing page      | Own direction, see below                                                     | Exists  |
| Authentication    | [21st.dev, sign-in-3](https://dev.21st.dev/@diarmuradi/components/sign-in-3) | Planned |
| Application frame | [shadcn/ui blocks](https://ui.shadcn.com/blocks), `sidebar-07`               | Planned |
| Dashboard         | [shadcn/ui blocks](https://ui.shadcn.com/blocks), `dashboard-01`             | Planned |

## General direction

Linear, Vercel and Better Stack are further references for clarity, density and restraint.

All pages use Geist Sans and Geist Mono, with Funnel Display for the headlines of the landing page only, Lucide icons, shadcn/ui, the existing design tokens and the Signal logo.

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

- Centered, compact form with a minimalist layout and generous whitespace
- Nodewatch logo above the form
- Compact inputs, with a visible button to show the password
- Link for forgotten passwords, and one clear primary action
- Light and dark theme

Show only what the API supports. It has no social login, so there are no buttons for it.

## Application frame

- Sidebar that collapses to icons, with the mark in place of the logo
- Workspace switcher at the top and user profile at the bottom
- Grouped navigation with sections that expand
- Breadcrumb navigation above the page
- Navigation for mobile devices

## Dashboard

- Placed in the application frame
- Summary cards and interactive charts
- Data tables for infrastructure
- Overview of incidents, health of services and recent activity
- Responsive layout

Show measured data only. Without data, show an empty state and never invented numbers.
