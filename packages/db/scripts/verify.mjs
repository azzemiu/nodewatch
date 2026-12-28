import pg from 'pg';
import {
  EXPECTED_CHECKS,
  EXPECTED_PARTIAL_INDEXES,
  EXPECTED_TRIGGERS,
  findBehaviorProblems,
  findDefinitionProblems,
} from './constraints.mjs';
import { loadDatabaseUrl } from './env.mjs';

const client = new pg.Client({ connectionString: loadDatabaseUrl() });
await client.connect();
try {
  const definitions = await findDefinitionProblems(client);
  // Probes need the rules in place, so report catalog differences on their own first.
  const problems = definitions.length > 0 ? definitions : await findBehaviorProblems(client);
  if (problems.length > 0) {
    console.error(`Database integrity check failed:\n- ${problems.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    const names = Object.keys({
      ...EXPECTED_CHECKS,
      ...EXPECTED_PARTIAL_INDEXES,
      ...EXPECTED_TRIGGERS,
    });
    console.log(`Definition and behavior verified: ${names.join(', ')}.`);
  }
} finally {
  await client.end();
}
