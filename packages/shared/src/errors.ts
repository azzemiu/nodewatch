/** Problems with one field of a request. */
export interface FieldError {
  field: string;
  messages: string[];
}

/** The body of every error response of the API. */
export interface ErrorResponse {
  statusCode: number;
  /** Stable, for client logic. Messages can change. */
  code: string;
  message: string;
  /** Request path without the query. */
  path: string;
  /** ISO 8601. */
  timestamp: string;
  /** Also sent in the X-Request-Id header. */
  requestId: string;
  /** Present for validation errors. */
  errors?: FieldError[];
}
