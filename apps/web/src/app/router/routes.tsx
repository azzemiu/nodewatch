import type { RouteObject } from 'react-router';
import { PublicLayout } from '@/layouts/public-layout';
import { NotFoundPage } from '@/pages/not-found-page';
import { RouteError } from './route-error';

/** Builds replace the condition with `false`, which removes the page and its code. */
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: 'dev/ui',
        lazy: async () => ({ Component: (await import('@/dev/ui-showcase')).UiShowcase }),
      },
    ]
  : [];

/**
 * Each area of the application is a layout route with its pages as children. Areas for
 * sign-in, workspaces and settings will be added next to the public one.
 */
export const routes: RouteObject[] = [
  {
    // For errors in the layout itself.
    errorElement: <RouteError hasLogo />,
    // Shown while the code of the first page loads.
    hydrateFallbackElement: <></>,
    children: [
      {
        element: <PublicLayout />,
        children: [
          {
            // For errors in a page. The layout stays visible.
            errorElement: <RouteError />,
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/pages/landing-page')).LandingPage,
                }),
              },
              {
                path: 'status',
                lazy: async () => ({ Component: (await import('@/pages/status-page')).StatusPage }),
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
      ...developmentRoutes,
    ],
  },
];
