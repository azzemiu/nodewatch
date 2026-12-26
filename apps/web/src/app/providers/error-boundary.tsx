import { Component, type ReactNode } from 'react';
import { ErrorScreen } from '@/components/shared/error-screen';

/**
 * The last resort for errors outside the routes, which handle their own. React has no hook
 * for this, so it must be a class. React logs the error.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  override state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  override render() {
    return this.state.hasError ? <ErrorScreen hasLogo /> : this.props.children;
  }
}
