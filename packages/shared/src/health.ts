/** Response of `GET /health`. */
export interface HealthResponse {
  status: 'ok';
  service: 'nodewatch-api';
  /** ISO 8601. */
  timestamp: string;
}

/**
 * Response of `GET /health/ready`. Without a database, the API answers 503 with the error
 * code `DATABASE_UNAVAILABLE` instead.
 */
export interface ReadinessResponse {
  status: 'ready';
  database: 'connected';
  /** ISO 8601. */
  timestamp: string;
}
