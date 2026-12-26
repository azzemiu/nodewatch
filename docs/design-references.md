# Design references

This document records the approved design direction for future pages. **None of the pages below exist yet.** The [roadmap](roadmap.md) shows what is implemented.

The references show a direction, not a source. Build original pages with the [design system](design-system.md) and the [logo](branding.md). Do not install complete templates, and do not assume access to the source code of paid ones. The descriptions here apply if a reference changes or disappears.

| Page              | Reference                                                                                       | State   |
| ----------------- | ----------------------------------------------------------------------------------------------- | ------- |
| Landing page      | [Aceternity UI, inference landing page](https://ui.aceternity.com/pages/inference-landing-page) | Planned |
| Authentication    | [21st.dev, sign-in-3](https://dev.21st.dev/@diarmuradi/components/sign-in-3)                    | Planned |
| Application frame | [shadcn/ui blocks](https://ui.shadcn.com/blocks), `sidebar-07`                                  | Planned |
| Dashboard         | [shadcn/ui blocks](https://ui.shadcn.com/blocks), `dashboard-01`                                | Planned |

## General direction

Linear, Vercel and Better Stack are further references for clarity, density and restraint.

All pages use Geist Sans and Geist Mono, Lucide icons, shadcn/ui, the existing design tokens and the Signal logo.

## Landing page

- Premium, dark SaaS landing page with strong typography and a consistent visual hierarchy
- Animated presentation of the product dashboard
- Technical illustrations of infrastructure, and a visualization of a network
- Interactive section that explains the workflow, and interactive demonstrations of features
- Smooth transitions while scrolling
- Restrained blue accents

The content is about infrastructure monitoring, incidents and task management. The workflow is:

Infrastructure → Monitoring → Incident detection → Task creation → Engineer assignment → Resolution

Animations must respect reduced motion. Illustrations of the product must be recognizable as examples.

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
