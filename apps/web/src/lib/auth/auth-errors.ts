/** The user is not signed in, or stopped being signed in while a request was running. */
export class SessionEndedError extends Error {
  override readonly name = 'SessionEndedError';

  constructor() {
    super('Your session has ended. Sign in again.');
  }
}
