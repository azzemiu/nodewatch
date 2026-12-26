# @nodewatch/domain

**Planned.** This package has no source code yet.

It will contain business rules used by both the API and the worker, such as confirming an outage after three failures, confirming recovery after two successes, and deciding whether an incident can be resolved.

- Do not depend on NestJS, React or Prisma. Accept plain data and return decisions.
- Cover every rule with unit tests.
- Extend `@nodewatch/config/tsconfig/base.json`.
