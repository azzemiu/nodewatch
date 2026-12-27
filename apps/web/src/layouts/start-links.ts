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
/** Leads to the outage and starts it. */
export const START_ACTION = {
  to: `/#${OUTAGE_ID}`,
  label: 'Run the outage',
  state: RUN_OUTAGE,
};
