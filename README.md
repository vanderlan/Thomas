# Thomas

*A Node.js (TypeScript) API + Angular 22 application that watches the errors of a portfolio of projects.*

Thomas keeps a **portfolio of projects** and, for each one of them, collects the application errors
reported to **NewRelic**, storing them in an **errors knowledge base** that is kept up to date by a
background job. In the near future that knowledge base will be used to decide whether a **Pull Request**
must be opened on the **GitHub** repository of the project to fix an error.

**Current scope**

+ Projects portfolio API (CRUD): name, description, NewRelic id, GitHub repository, GitHub keys and the priority branch for the PRs;
+ NewRelic integration (NerdGraph / NRQL) that reads the `TransactionError` events of an application;
+ Error log sync job: runs every 5 minutes, stores the errors found, compares them with the ones already known and keeps the knowledge base up to date;
+ Errors knowledge base API: list, filter, inspect (with stack trace) and resolve errors;
+ Web UI (Angular 22, dark mode by default) covering all of the above: sign in, projects portfolio, manual sync, knowledge base browsing and resolution;
+ Users, authentication (JWT + refresh token), health check, API docs and localized messages.

**Not implemented yet (by design)**

+ GitHub integration: the repository and the keys are only stored. The decision of opening a PR and the PR creation itself will be plugged on the `onSynchronized` listener of `ErrorSyncService`.

# **Repository layout**

	api/        -> the Node.js + TypeScript API (Express, MongoDB driver, Vitest)
	frontend/   -> the Angular 22 web application (Dockerfile + nginx config)
	.github/    -> CI/CD workflows
	.env.example, docker-compose.yml

# **How it works**

```
                 every 5 minutes                          NerdGraph (NRQL)
    sync worker     ───►      syncAll()        ───►    syncProject()  ───► NewRelic
        (job)                 (per project)                 │
                                                            ▼
                                              group by fingerprint ──► compare with the
                                              (class + normalized msg)  ErrorLog collection
                                                            │
                                     ┌──────────────────────┴──────────────────────┐
                                     ▼                                             ▼
                           unknown: insert as "New"                 known: occurrences += n, last
                                                                    sample/seen updated, status →
                                                                    "Recurring" (or "Reopened" when
                                                                    it was "Resolved")
```

1. The **sync worker** (`api/src/worker.ts`) runs at a fixed interval (`ERROR_LOG_SYNC_INTERVAL_MINUTES`, 5 by default). The executions never overlap and a failure in one project does not stop the others;
2. For every project, the job collects from NewRelic the errors that happened **since the last synchronization** of that project (`Project.LastErrorSyncAt`). The first execution collects the `ERROR_LOG_SYNC_INITIAL_LOOKBACK_MINUTES` window;
3. Every occurrence receives a **fingerprint** (SHA-512 of the error class + the message without its volatile parts: GUIDs, hexadecimals, numbers, casing and whitespace), so `Order 123 not found` and `Order 456 not found` are the same error;
4. The occurrences are grouped by fingerprint and compared with the **`ErrorLog`** collection of the project:
	+ unknown fingerprint → a new entry with status `New`, the amount of occurrences, first/last seen dates and the most recent sample (message, stack trace, transaction);
	+ known fingerprint → the entry is updated: occurrences are summed, the most recent sample and `LastSeenAt` are replaced and the status becomes `Recurring` (or `Reopened` if it had been `Resolved`);
5. The project `LastErrorSyncAt` is moved to the end of the window and saved;
6. The `onSynchronized` listener of `ErrorSyncService` receives the summary (extension point for the PR decision).

The same synchronization can be triggered on demand with `POST /Projects/{id}/Errors/Sync`.

**Error statuses**

| Status      | Meaning                                                          |
|-------------|------------------------------------------------------------------|
| `New`       | Seen by the job for the first time                               |
| `Recurring` | Seen again after its registration                                |
| `Resolved`  | Marked as resolved through `PATCH /ErrorLogs/{id}/Resolve`       |
| `Reopened`  | Happened again after being resolved                              |

# **API**

All the endpoints require a JWT (`POST /Auth/Login`). The first administrator is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD`; there is no default account. Interactive docs are at `/swagger` and the health check at `/health`.

**Projects** *(admin)*

| Method   | Route                          | Description                                              |
|----------|--------------------------------|----------------------------------------------------------|
| `GET`    | `/Projects?Query=&Page=&Quantity=` | Paginated list (filter by name)                      |
| `GET`    | `/Projects/{id}`               | Project details (the GitHub keys are never returned)     |
| `POST`   | `/Projects`                    | Creates a project                                        |
| `PUT`    | `/Projects/{id}`               | Updates a project (`gitHubKeys` is optional: when omitted the current keys are kept) |
| `DELETE` | `/Projects/{id}`               | Removes the project and its knowledge base               |
| `POST`   | `/Projects/{id}/Errors/Sync`   | Runs the error synchronization of the project right away |

	POST /Projects
	{
	  "name": "Billing API",
	  "description": "Invoices and payments",
	  "newRelicId": "MTIzNDU2fEFQTXxBUFBMSUNBVElPTnw3ODk",   // entity GUID or the numeric APM application id
	  "gitHubRepository": "example-org/billing-api",
	  "gitHubKeys": { "accessToken": "<github-token>", "privateKey": null },
	  "priorityBranch": "main"
	}

**Error logs (knowledge base)** *(admin and operator)*

| Method  | Route                                                       | Description                                        |
|---------|-------------------------------------------------------------|----------------------------------------------------|
| `GET`   | `/ErrorLogs?ProjectId=&Status=&Query=&Page=&Quantity=`      | Paginated list ordered by the most recent occurrence. `Query` searches the class and the message |
| `GET`   | `/ErrorLogs/{id}`                                           | Error details, including the stack trace           |
| `PATCH` | `/ErrorLogs/{id}/Resolve`                                   | Marks the error as resolved *(admin)*              |

# **Configuration**

Everything is configured through environment variables; see `.env.example`. The API refuses to start without
`MONGODB_URI` and a `JWT_SECRET` of at least 64 characters.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `5100` | HTTP port |
| `MONGODB_URI`, `MONGODB_DATABASE` | none | Connection string and database (the database may be part of the URI) |
| `JWT_SECRET` | none | HS512 signing key |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_EXPIRATION_MINUTES` | `Thomas API`, `thomas-web`, `15` | Access token settings |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | none, none, `Admin` | Administrator created when there are no users |
| `NEWRELIC_API_KEY`, `NEWRELIC_ACCOUNT_ID` | none | NewRelic credentials |
| `NEWRELIC_GRAPHQL_ENDPOINT` | US endpoint | Use `https://api.eu.newrelic.com/graphql` for EU accounts |
| `NEWRELIC_TIMEOUT_SECONDS`, `NEWRELIC_MAX_RESULTS`, `NEWRELIC_INCLUDE_EXPECTED_ERRORS` | `30`, `2000`, `false` | Query limits |
| `ERROR_LOG_SYNC_ENABLED`, `ERROR_LOG_SYNC_INTERVAL_MINUTES`, `ERROR_LOG_SYNC_INITIAL_LOOKBACK_MINUTES` | `true`, `5`, `5` | Background job |
| `CORS_ORIGIN` | off | Only needed if a browser calls the API directly, without the `/api` proxy |
| `LOG_LEVEL` | `info` | Log verbosity |

**Error responses**

Validation failures return `{ title, status, errors: { Field: [message] } }`. Business errors return
`{ title, notificationType, errors[] }`: not found → 404, conflict → 409, unauthorized → 401, integration
(NewRelic) → 502, any other → 400. Messages follow `Accept-Language` (`en-US`, `pt-BR`).

**Notes and limitations**

+ The job is meant to run on a single instance of the API. When scaling out, enable it on one instance only;
+ NewRelic ingestion has a small delay; occurrences ingested after the window was collected are not retried;
+ Writes are not transactional: a synchronization that fails midway may be partially saved;
+ The GitHub keys are stored as received. Encrypting them at rest is a pre-requisite of the GitHub integration;
+ Passwords are stored as unsalted SHA-512. Move to a salted, slow hash (scrypt, argon2) before real use;
+ There is no rate limiting on the sign in endpoint.

# **Frontend (Angular 22)**

The `frontend/` folder contains the web UI: a standalone, zoneless, signals based Angular 22 application
(Vitest for unit tests). **Dark mode is the default**; the theme toggle (sidebar / sign in page) persists the
preference and the light theme is applied through the `data-theme` attribute of `<html>`.

**Screens**

| Route                  | Description                                                                                   |
|------------------------|-----------------------------------------------------------------------------------------------|
| `/login`               | Sign in (`POST /Auth/Login`). The session (JWT + refresh token) is kept on `localStorage`    |
| `/projects`            | Portfolio: search, pagination, **Sync errors** (`POST /Projects/{id}/Errors/Sync`), edit, delete |
| `/projects/new`        | Create a project (`POST /Projects`)                                                           |
| `/projects/:id`        | Project details + its knowledge base + manual sync summary                                   |
| `/projects/:id/edit`   | Update a project (`PUT /Projects/{id}`); blank keys keep the current ones                     |
| `/errors`              | Knowledge base (`GET /ErrorLogs`): filter by project, status and text                         |
| `/errors/:id`          | Error details with the stack trace and **Mark as resolved** (`PATCH /ErrorLogs/{id}/Resolve`) |

The actions restricted to administrators on the API (create/edit/delete/sync projects, resolve errors) are only
rendered for users with the `admin` role (read from the JWT claims).

**How it talks to the API**

+ Every request goes to the relative `/api` path (`API_BASE_URL` token), so there is no CORS/host configuration on the app:
	+ `ng serve` proxies `/api/*` to `http://localhost:5100/*` (`frontend/proxy.conf.json`);
	+ in Docker, nginx proxies `/api/*` to the `api` service (`frontend/nginx.conf`).
+ An HTTP interceptor adds the bearer token; on `401` it rotates the refresh token once (`POST /Auth/RefreshToken`)
  and retries the request, otherwise it signs the user out.

**Structure**

	frontend/src/app/
	  core/        -> models, API clients (AuthApi, ProjectsApi, ErrorLogsApi), auth (session, interceptor, guards), theme, toasts
	  shared/      -> pagination, status badge, confirm dialog, toasts, timeAgo pipe
	  features/    -> login, shell (layout), projects (list/form/detail), error-logs (list/detail)

# **API structure**

	api/src/
	  domain/       -> entities, errors, fingerprint
	  application/  -> auth, users, projects, error logs, synchronization
	  infra/        -> MongoDB (repositories, indexes) and NewRelic (NerdGraph client)
	  http/         -> routes, validation, authorization, error handling, OpenAPI
	  i18n/         -> messages (en-US, pt-BR)
	  worker.ts     -> the background job
	api/tests/
	  unit/         -> no external dependencies
	  api/          -> full HTTP tests on a MongoDB container, with a fake NewRelic

MongoDB collections are `User`, `RefreshToken`, `Project` and `ErrorLog`, with PascalCase fields and a string
`_id`. There are no migrations: indexes are ensured on startup.

# **Running**

First: `cp .env.example .env` and fill it in.

**Everything with Docker** *(frontend + API + MongoDB)*

	docker compose up --build

	# UI:  http://localhost:4200
	# API: http://localhost:5010/swagger

**API locally** *(Node.js 24 LTS or newer; MongoDB via `docker compose up mongodb`)*

	cd api
	npm install
	npm run dev                 # http://localhost:5100, reads ../.env
	npm run typecheck
	npm run build && npm start  # production build (reads only the process environment)
	npm run test:ci             # all tests (Docker required)
	npm run test:unit           # unit tests only
	npx vitest run tests/unit/fingerprint.test.ts   # one file
	npx vitest run -t "rotates the refresh token"   # one test by name

**Frontend locally**

	cd frontend
	npm install
	npm start                 # http://localhost:4200, proxying /api to http://localhost:5100
	npm run build
	npm run test:ci
	npm run format
