# @nodewatch/browser-tests

End-to-end tests of Nodewatch in real browsers.

- `environment/` starts the database, the mail server, the API and the web application for one run.
- `support/` contains accounts, emails and steps that tests share.
- `tests/` contains one file for each area.

Run `npm run test:web:e2e` from the repository root. The [guide](../../docs/browser-tests.md) describes the setup and the rules for new tests.
