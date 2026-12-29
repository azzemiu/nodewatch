import {
  Activity,
  Bell,
  Boxes,
  Inbox,
  type LucideIcon,
  Settings,
  SquareCheckBig,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { membersPath, settingsPath, workspacePath } from '@/lib/workspaces/describe-workspace';

export interface Destination {
  label: string;
  Icon: LucideIcon;
  /** Without one, the page does not exist yet, and the entry only says so. */
  path?: (workspaceId: string) => string;
  /** The entry also belongs to the pages below its own. */
  hasSubpages?: boolean;
}

/** The order of the finished application. Give an entry its path together with its page. */
export const GROUPS: { label: string; items: Destination[] }[] = [
  {
    label: 'Personal',
    items: [
      { label: 'For you', Icon: Inbox },
      { label: 'Notifications', Icon: Bell },
    ],
  },
  {
    label: 'Monitoring',
    items: [
      { label: 'Overview', Icon: Activity, path: workspacePath },
      { label: 'Incidents', Icon: TriangleAlert },
      { label: 'Assets', Icon: Boxes },
    ],
  },
  {
    label: 'Management',
    items: [
      { label: 'Tasks', Icon: SquareCheckBig },
      { label: 'Members', Icon: Users, path: membersPath },
    ],
  },
];

export const SETTINGS: Destination = {
  label: 'Settings',
  Icon: Settings,
  path: settingsPath,
  hasSubpages: true,
};
