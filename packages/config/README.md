# @nodewatch/config

Shared development configuration.

- `eslint.js` exports `createConfig`, used by the root `eslint.config.mjs`. It applies type-aware rules to TypeScript files and enforces the [dependency rules](../../docs/architecture.md#dependency-rules). In the web app, it also checks the rules of React Hooks.
- `tsconfig/` contains the `base`, `node`, `nest` and `react` presets. The [development guide](../../docs/development.md#typescript) explains when to use each one.
- `config.test.js` checks that the presets are strict and that import boundaries are enforced.
