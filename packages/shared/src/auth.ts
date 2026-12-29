/**
 * Contracts of the endpoints below `/auth`. Dates are ISO 8601 text in responses. The API
 * uses `Date` objects until it writes the response, which is why those types are generic.
 */

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  /** Used exactly as entered. */
  password: string;
}

export interface LoginRequest {
  email: string;
  /** Used exactly as entered. */
  password: string;
}

export interface EmailRequest {
  email: string;
}

export interface VerifyEmailRequest {
  /** From the link in the email. */
  token: string;
}

export interface ResetPasswordRequest {
  /** From the link in the email. */
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** The parts of the own profile that a user can change. The address is not one of them. */
export type UpdateProfileRequest = Pick<RegisterRequest, 'firstName' | 'lastName'>;

/** Text for people. Do not use it for decisions. */
export interface MessageResponse {
  message: string;
}

export interface UserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface UserProfile<Timestamp = string> extends UserSummary {
  /** Null until the address is verified. */
  emailVerifiedAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AccessTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  /** Lifetime in seconds. */
  expiresIn: number;
}

export interface LoginResponse extends AccessTokenResponse {
  user: UserSummary;
}

export interface LogoutOthersResponse {
  /** How many sessions this request ended. Zero if there was no other one. */
  revokedSessions: number;
}

export interface SessionResponse<Timestamp = string> {
  id: string;
  isCurrent: boolean;
  /** Reported by the browser at sign-in and not verified. */
  userAgent: string | null;
  createdAt: Timestamp;
  lastActivityAt: Timestamp;
  expiresAt: Timestamp;
}
