type Env = Record<string, string | undefined>;

export const ENV_FILE: URL;

/** Resolves the connection string from shell variables and the values of an env file. */
export function resolveDatabaseUrl(shell: Env, file?: Env): string;

/** Returns the connection string for the current shell and packages/db/.env. */
export function loadDatabaseUrl(): string;
