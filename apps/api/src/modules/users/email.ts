/**
 * The form in which addresses are stored and compared. The database enforces the same rule
 * with the constraint user_email_normalized.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
