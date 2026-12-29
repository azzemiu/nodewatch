# Browser tests

`tests/browser` contains end-to-end tests. They use the production build of the web application in real browsers, together with the real API, PostgreSQL and a mail server. They cover the journeys of a user. Details, errors and rare cases belong to the faster tests of the [web application](frontend.md#tests) and the [API](backend.md).

## Running them

Docker must be running. Install the browser once, and again after an update of Playwright:

```sh
npm run test:web:e2e:setup
npm run test:web:e2e
```

| Command                          | Purpose                                               |
| -------------------------------- | ----------------------------------------------------- |
| `npm run test:web:e2e:setup`     | Install Chromium for the tests                        |
| `npm run test:web:e2e:setup:all` | Install Chromium, Firefox and WebKit                  |
| `npm run test:web:e2e`           | Run all tests in Chromium                             |
| `npm run test:web:e2e:all`       | Run all tests in the three browsers                   |
| `npm run test:web:e2e:headed`    | Run them one after the other in visible windows       |
| `npm run test:web:e2e:ui`        | Open the interface of Playwright to run and step them |
| `npm run test:web:prototype`     | Test the [prototypes](#prototypes)                    |

Add a part of a file name to run less, for example `npm run test:web:e2e -- recovery`. On Linux, browsers need system libraries, which `npx playwright install --with-deps` installs.

The commands build the API into `apps/api/dist` first. The development servers can stay open.

## Prototypes

The [application concepts](design-system.md#application-concepts) are not in the production build, so their tests are in `prototype` and have their own configuration. `npm run test:web:prototype` starts a development server for the run and needs neither Docker nor the API. It uses all three browsers. Add `-- --project=chromium` for one. The tests press the navigation of Watchroom with the mouse and the keyboard, with both widths of the sidebar, in both themes and densities, and at several window sizes. They are not part of continuous integration. The navigation of the application has its own tests in `tests/navigation.test.ts`, which are.

## Environment

`environment/setup.ts` starts everything for one run and removes it afterwards, also when something fails:

| Part            | How it is separate from development                                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL      | A container `nodewatch-test-…` with a random password and its data in memory, from [`TestServer`](database-operations.md)                                        |
| Mail            | A Mailpit container `nodewatch-test-mail-…`. It relays nothing, and rejects every address outside of `example.test`, so that tests can see a failure             |
| API             | A process on a free port. It gets every variable of `apps/api/.env.example`, so nothing in `apps/api/.env` is used. The signing secret is random                 |
| Web application | A build in the temporary directory of the system, with the address of this API. The server sends the [security policy](frontend.md#hosting) that hosting can use |

- The API starts only with a database whose name `TestServer` has created. Any other connection string stops the run.
- Limits for each network address are higher, because all tests share one. Limits for each account are the real ones.
- The pause between two emails is one second in the API. The page still waits a minute, and tests move its clock.

If a run is killed, containers can remain. `docker ps --filter name=nodewatch-test-` lists them. Make sure that no other run needs them before you stop them.

`TEST_DATABASE_URL` selects an existing PostgreSQL server instead of a container, as in the other integration tests. The tests create a database there and remove only this one.

## Writing tests

- Put a journey into `tests/`. Import `test` and `expect` from `support/test.ts`, not from Playwright.
- Create people with `createAccount` or `inventPerson`. Addresses are unique, so tests do not depend on each other and run at the same time.
- Create people with a verified address and their workspaces with `support/api.ts`. It also does what others do while a test looks at the page, such as changing a role. Everybody has a session of their own there.
- Move times that are stored, such as the end of an invitation, with `support/database.ts`. It works only in the database of the run. Never change anything there that a user could do.
- Take links from emails with `receiveLink`, which also checks where they lead.
- Use `openBrowser` for somebody at another computer, and `context.newPage()` for another tab.
- Find elements by role and label. After a click that opens a page, wait for its title before using it, because the previous page stays until the next one is ready.
- Firefox reaches this computer also when it is offline. Let the requests fail with `context.route` as well.
- Never wait for a fixed time. Wait for a condition, or move the clock of the page with `page.clock`.
- Tests are never repeated after a failure. Find the cause.
- Add helpers for new areas to `support/`, and one file for each area to `tests/`.

Every test also fails after an uncaught error, a violation of the security policy, or a password or token in the console.

## Secrets

Traces, videos and screenshots are off, because they can contain passwords and links from emails. Failure messages and the files in `test-results`, which Git ignores, contain `<hidden>` instead. Create passwords with `inventPassword` and pass other secrets to `keepSecret`, so that this works. All of them exist only in the database of the run.

For more details, use `npm run test:web:e2e:ui`. It records traces on your computer. Do not share or upload them.

## Continuous integration

The workflow **Browser tests** runs on Linux. Pull requests use Chromium, and the main branch and manual runs use all three browsers. It uploads no files. The runners for Windows cannot start Linux containers, so run the tests there on your own computer.
