import type { RouteObject } from 'react-router';
import { GuestOnly, RequireSession } from '@/features/auth/guards';
import { SessionCheck } from '@/features/auth/session-check';
import { PublicLayout } from '@/layouts/public-layout';
import { NotFoundPage } from '@/pages/not-found-page';
import { RouteError } from './route-error';

/** Builds replace the condition with `false`, which removes the pages and their code. */
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: 'dev/ui',
        lazy: async () => ({ Component: (await import('@/dev/ui-showcase')).UiShowcase }),
      },
      {
        path: 'dev/concepts',
        lazy: async () => ({
          Component: (await import('@/dev/concepts/concepts-page')).ConceptsPage,
        }),
      },
      {
        path: 'dev/concepts/:concept/:screen?',
        lazy: async () => ({
          Component: (await import('@/dev/concepts/concept-page')).ConceptPage,
        }),
      },
      {
        // Without the guard of the real page, because it never asks for a session.
        lazy: async () => ({ Component: (await import('@/layouts/auth-layout')).AuthLayout }),
        children: [
          {
            path: 'dev/auth',
            lazy: async () => ({ Component: (await import('@/dev/auth-preview')).AuthPreview }),
          },
        ],
      },
    ]
  : [];

/**
 * Each area of the application is a layout route with its pages as children. Guards are inside
 * the layouts, so the frame is visible while the session is being checked.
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
      {
        lazy: async () => ({ Component: (await import('@/layouts/auth-layout')).AuthLayout }),
        children: [
          {
            errorElement: <RouteError />,
            // As high as the form, so that the symbol does not move when it appears.
            element: <GuestOnly homePath="/app" pending={<SessionCheck className="h-96" />} />,
            children: [
              {
                path: 'login',
                lazy: async () => ({ Component: (await import('@/pages/login-page')).LoginPage }),
              },
              {
                path: 'register',
                lazy: async () => ({
                  Component: (await import('@/pages/register-page')).RegisterPage,
                }),
              },
            ],
          },
          {
            // Emails link to these pages. They work for everybody, signed in or not.
            errorElement: <RouteError />,
            children: [
              {
                path: 'forgot-password',
                lazy: async () => ({
                  Component: (await import('@/pages/forgot-password-page')).ForgotPasswordPage,
                }),
              },
              {
                path: 'reset-password',
                lazy: async () => ({
                  Component: (await import('@/pages/reset-password-page')).ResetPasswordPage,
                }),
              },
              {
                path: 'verify-email',
                lazy: async () => ({
                  Component: (await import('@/pages/verify-email-page')).VerifyEmailPage,
                }),
              },
              {
                path: 'invite',
                lazy: async () => ({ Component: (await import('@/pages/invite-page')).InvitePage }),
              },
            ],
          },
        ],
      },
      {
        lazy: async () => ({ Component: (await import('@/layouts/app/app-layout')).AppLayout }),
        children: [
          {
            errorElement: <RouteError />,
            element: <RequireSession signInPath="/login" pending={<SessionCheck />} />,
            children: [
              {
                path: 'app',
                lazy: async () => ({
                  Component: (await import('@/pages/app-entry-page')).AppEntryPage,
                }),
              },
              {
                path: 'app/start',
                lazy: async () => ({ Component: (await import('@/pages/start-page')).StartPage }),
              },
              {
                path: 'app/workspaces',
                lazy: async () => ({
                  Component: (await import('@/pages/workspaces-page')).WorkspacesPage,
                }),
              },
              {
                path: 'app/workspaces/new',
                lazy: async () => ({
                  Component: (await import('@/pages/new-workspace-page')).NewWorkspacePage,
                }),
              },
              {
                path: 'app/account',
                lazy: async () => ({
                  Component: (await import('@/layouts/account-layout')).AccountLayout,
                }),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import('@/pages/account/profile-page')).ProfilePage,
                    }),
                  },
                  {
                    path: 'security',
                    lazy: async () => ({
                      Component: (await import('@/pages/account/security-page')).SecurityPage,
                    }),
                  },
                  {
                    path: 'appearance',
                    lazy: async () => ({
                      Component: (await import('@/pages/account/appearance-page')).AppearancePage,
                    }),
                  },
                  {
                    path: 'invitations',
                    lazy: async () => ({
                      Component: (await import('@/pages/account/invitations-page')).InvitationsPage,
                    }),
                  },
                  {
                    path: 'deleted-workspaces',
                    lazy: async () => ({
                      Component: (await import('@/pages/account/deleted-workspaces-page'))
                        .DeletedWorkspacesPage,
                    }),
                  },
                ],
              },
              {
                path: 'w/:workspaceId',
                lazy: async () => ({
                  Component: (await import('@/layouts/workspace-layout')).WorkspaceLayout,
                }),
                children: [
                  {
                    // For errors in a page. Its workspace stays open.
                    errorElement: <RouteError />,
                    children: [
                      {
                        index: true,
                        lazy: async () => ({
                          Component: (await import('@/pages/overview-page')).OverviewPage,
                        }),
                      },
                      {
                        path: 'members',
                        lazy: async () => ({
                          Component: (await import('@/pages/members-page')).MembersPage,
                        }),
                      },
                      {
                        path: 'settings',
                        lazy: async () => ({
                          Component: (await import('@/layouts/workspace-settings-layout'))
                            .WorkspaceSettingsLayout,
                        }),
                        children: [
                          {
                            index: true,
                            lazy: async () => ({
                              Component: (await import('@/pages/workspace-settings/general-page'))
                                .GeneralSettingsPage,
                            }),
                          },
                          {
                            path: 'roles',
                            lazy: async () => ({
                              Component: (await import('@/pages/workspace-settings/roles-page'))
                                .RolesPage,
                            }),
                          },
                          {
                            path: 'danger-zone',
                            lazy: async () => ({
                              Component: (
                                await import('@/pages/workspace-settings/danger-zone-page')
                              ).DangerZonePage,
                            }),
                          },
                        ],
                      },
                      { path: '*', element: <NotFoundPage /> },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      ...developmentRoutes,
    ],
  },
];
