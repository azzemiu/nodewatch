import {
  BOARD_ID,
  DETECTION_ID,
  INVENTORY_ID,
  OUTAGE_ID,
  OVERVIEW_ID,
  QUESTIONS_ID,
  RUN_OUTAGE,
} from '@/features/landing/sections';

interface StartLink {
  to: string;
  label: string;
  /** The ID of the section, if it leads to one. */
  section?: string;
}

const toSection = (section: string, label: string): StartLink => ({
  to: `/#${section}`,
  label,
  section,
});

/** Add a link together with the section or page that it leads to, never before. */
export const START_LINKS: readonly StartLink[] = [
  toSection(DETECTION_ID, 'Detection'),
  toSection(INVENTORY_ID, 'Inventory'),
  toSection(BOARD_ID, 'Board'),
  toSection(OVERVIEW_ID, 'Overview'),
  toSection(QUESTIONS_ID, 'Questions'),
  { to: '/status', label: 'System status' },
];

/*
 * The pages check the session. If this tab does not know yet that the user is signed in, they
 * lead on to the application.
 */
export const SIGN_IN = { to: '/login', label: 'Sign in' };
export const GET_STARTED = { to: '/register', label: 'Get started' };
/** In place of both, for users who are signed in. */
export const OPEN_APP = { to: '/app', label: 'Open app' };

/** Leads to the outage and starts it. */
export const START_ACTION = {
  to: `/#${OUTAGE_ID}`,
  label: 'Run the outage',
  state: RUN_OUTAGE,
};
