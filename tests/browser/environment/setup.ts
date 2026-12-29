import { TestServer } from '@nodewatch/db/testing';
import { publishAddresses } from './addresses.js';
import { startApi } from './api.js';
import { startMail } from './mail.js';
import { findFreePort } from './processes.js';
import { startWeb } from './web.js';

/**
 * Starts a database, a mail server, the API and the production build of the web application for
 * one run. Nothing here is shared with the development environment, and everything ends after
 * the tests or when something fails.
 */
export default async function setup(): Promise<() => Promise<void>> {
  const cleanUps: (() => Promise<void>)[] = [];
  const onCleanUp = (cleanUp: () => Promise<void>) => void cleanUps.push(cleanUp);
  const cleanUp = async () => {
    const problems: unknown[] = [];
    // In reverse, because the API uses the database.
    for (const each of cleanUps.splice(0).reverse()) {
      await each().catch((problem: unknown) => problems.push(problem));
    }
    if (problems.length > 0) throw new AggregateError(problems, 'Cleaning up failed');
  };

  try {
    const database = await TestServer.start();
    onCleanUp(() => database.stop());
    const databaseUrl = await database.createDatabase();
    const mail = await startMail(onCleanUp);
    const webPort = await findFreePort();
    const webUrl = `http://localhost:${webPort}`;
    const apiUrl = await startApi({
      port: await findFreePort(),
      webUrl,
      databaseUrl,
      mailPort: mail.smtpPort,
      onCleanUp,
    });
    await startWeb({ port: webPort, apiUrl, onCleanUp });
    publishAddresses({ web: webUrl, api: apiUrl, mail: mail.url, database: databaseUrl });
    return cleanUp;
  } catch (error) {
    await cleanUp();
    throw error;
  }
}
