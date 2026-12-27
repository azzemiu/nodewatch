import '@/features/landing/landing.css';
import { TeamBoard } from '@/features/landing/board/team-board';
import { Closing } from '@/features/landing/closing';
import { Detection } from '@/features/landing/detection/detection';
import { Hero } from '@/features/landing/hero';
import { Inventory } from '@/features/landing/inventory/inventory';
import { Overview } from '@/features/landing/overview/overview';
import { Questions } from '@/features/landing/questions';
import { usePageTitle } from '@/lib/use-page-title';

/** The public start page. docs/landing-page.md describes it. */
export function LandingPage() {
  usePageTitle();
  return (
    <>
      <Hero />
      <Detection />
      <Inventory />
      <TeamBoard />
      <Overview />
      <Questions />
      <Closing />
    </>
  );
}
