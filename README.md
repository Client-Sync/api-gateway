# ClientSync API

The backend for [ClientSync](https://github.com/Client-Sync/web): projects, time tracking and invoicing for agencies and their clients. A multi-tenant REST and realtime API on Express 5, TypeScript, TypeORM and PostgreSQL.

## Status

In development, with two gaps worth knowing about before you rely on it:

- There are no automated tests yet.
- No migration files are committed. In development the schema is built from the entities on every boot; see [Database](#database).

## What it covers

- **Accounts and access.** JWT access and refresh tokens, organizations as tenants, roles built from `resource:action` permissions, teams, invitations (including bulk and link-based), guest members, API keys per organization and SCIM 2.0 user provisioning.
- **Work.** Projects and project templates. Tasks with subtasks, several assignees, labels, checklists, comments, dependencies, recurring schedules and custom fields. Sprints, milestones, Gantt scheduling, cycle-time analytics, saved views, time entries with an active timer and automations.
- **Clients.** A public portal addressed by organization slug, where a client can list a project's tasks and invoices and pay an invoice through Stripe without an account.
- **Billing.** Stripe subscriptions, monthly or yearly, on Free, Starter, Pro and Enterprise plans. Each plan sets included seats, projects and storage, an overage policy and feature flags. Usage is aggregated in the background and trials expire on a schedule.
- **Realtime and messaging.** Socket.IO for live updates, in-app notifications, web push, email (SMTP and Handlebars templates) and LiveKit-backed meetings with live participants.
- **Operations.** A tamper-evident audit log, webhooks, support tickets, organization data export and an administration area for super admins.

## Endpoints

Everything sits under `/api/v1` except health, the API docs and SCIM.

| Path                                  | What lives there                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `/api/v1/auth`                        | Authentication                                                                                           |
| `/api/v1/users`                       | Users                                                                                                    |
| `/api/v1/organizations/{orgId}/...`   | Everything scoped to an organization: members, teams, projects, billing, analytics, audit logs, webhooks |
| `/api/v1/organizations/public/{slug}` | The public client portal                                                                                 |
| `/api/v1/organizations/webhook`       | Stripe webhook (raw body)                                                                                |
| `/api/v1/admin`                       | Platform administration, super admins only                                                               |
| `/api/v1/support`                     | Support tickets                                                                                          |
| `/scim/v2`                            | SCIM 2.0 provisioning, authenticated with a SCIM token                                                   |
| `/health`                             | Checks the database and Redis: 200 when both are up, 503 otherwise                                       |
| `/api-docs`                           | Swagger UI, only when `NODE_ENV` is `development`                                                        |

Every response uses one envelope:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "...",
  "data": {},
  "meta": { "timestamp": "...", "path": "..." }
}
```

## How it is put together

### Two processes

`src/server.ts` is the API: HTTP, Socket.IO and the in-process schedulers (due dates, recurring tasks, trial expiry, usage billing, maintenance, reports and stale-meeting cleanup). `src/worker.ts` runs the BullMQ workers for the `email`, `notification`, `usage-aggregation` and `automation` queues. Only the worker processes those queues, so run both. They share the same PostgreSQL and Redis.

The API retries its database connection with backoff at start-up and shuts down gracefully on `SIGINT` and `SIGTERM`.

### Tenancy

The organization is the tenant. The auth middleware reads the organization from the `:orgId` path parameter or the `x-organization-id` header, checks that the caller is a member (the result is cached in Redis), rejects suspended members and loads the role's permissions. Project routes also check that the project belongs to the organization and apply project-level permission overrides.

### Permissions

Permissions are `resource:action` strings such as `projects:read` or `invoices:manage`, with wildcards (`projects:*`, `*:*`). `manage` covers create, read and update, but not delete. The resources are users, organizations, members, projects, tasks, files, billing, meetings and invoices. Owner, Admin, Member and Viewer are seeded as system roles.

### Audit log

Activity is recorded in a hash chain per organization. Each entry stores an HMAC-SHA256 over its own fields (action, resource, actor, IP address, user agent and metadata) and the hash of the entry before it. Entries are written in a transaction under a per-organization PostgreSQL advisory lock, so two writers cannot extend the chain from the same entry, and sensitive keys such as passwords, tokens, secrets and card data are masked before hashing.

`POST /api/v1/organizations/{orgId}/audit-logs/verify` walks the chain again and returns the ids of any entry that no longer matches. The audit log is gated by the organization's plan and by the `organizations:manage` permission.

### Encryption at rest

Task descriptions and comments are encrypted with AES-256-GCM before they are stored. The key is derived from `ENCRYPTION_SECRET`, so changing that value on a database that already holds data leaves the existing text undecryptable and makes existing audit entries fail verification.

### Realtime

Socket.IO authenticates the handshake with the access token and rate-limits connections per IP. Clients join `user:{id}`, `org:{id}` and `project:{id}` rooms, and joining an organization room requires membership. Events are shared across instances through the Redis adapter, with an in-memory fallback.

### Limits

- A per-IP rate limit on every route: 100 requests per 15 minutes by default, 10,000 in development.
- A per-organization limit of 300 requests per minute, counted for requests that send an `x-organization-id` header and reported in `X-RateLimit-Org-*` response headers.
- JSON and form bodies are capped at 10 kb. Project import accepts up to 5 MB.
- In production the process refuses to start if `CORS_ORIGIN` is `*`.

## Getting started

You need Node.js 22, [pnpm](https://pnpm.io), PostgreSQL, Redis and a Supabase project (its storage holds uploaded files). The database connection always uses SSL, so a local PostgreSQL has to have SSL enabled; hosted databases such as Supabase already do.

```bash
cp .env.example .env
pnpm install
pnpm start:dev
```

Fill in the required values in `.env` first (see [Configuration](#configuration)). The API listens on `http://localhost:5000`. Run the queue workers in a second terminal:

```bash
pnpm worker:dev
```

On every start the server creates the system roles, the plans and the super admin account if any of them is missing, so set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first start. In development the Swagger UI is at `http://localhost:5000/api-docs`.

## Configuration

Settings are read from the environment and validated with zod in `src/config/env.ts`. If something required is missing or malformed the process prints the problems and exits. [`.env.example`](.env.example) lists everything; these are the ones to look at first.

| Variable                                                                                                                                         | Purpose                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`                                                                                                   | PostgreSQL connection. Required. `DB_PORT` defaults to 5432.                                                                                         |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                                                                                                        | Token signing keys, at least 32 characters each. Required.                                                                                           |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_ENDPOINT`, `SUPABASE_STORAGE_ACCESS_KEY_ID`, `SUPABASE_STORAGE_SECRET_ACCESS_KEY` | The Supabase project and its S3-compatible storage. Required.                                                                                        |
| `ENCRYPTION_SECRET`                                                                                                                              | At least 32 characters. Encrypts task descriptions and comments and keys the audit-log hash chain, so do not change it once the database holds data. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                                                                                                  | The super admin account created on the first start. Not listed in `.env.example`; set both yourself.                                                 |
| `NODE_ENV`                                                                                                                                       | Defaults to `development`, which also turns on schema synchronization and the Swagger UI.                                                            |
| `PORT`, `FRONTEND_URL`, `CORS_ORIGIN`                                                                                                            | Port (default 5000), the web app's URL and the allowed origin. Production refuses `*`.                                                               |
| `REDIS_URL`                                                                                                                                      | Defaults to `redis://localhost:6379`. Redis Sentinel is supported through its own variables and takes precedence when set.                           |
| `STRIPE_*`                                                                                                                                       | Stripe keys and price ids. Point the Stripe webhook at `POST /api/v1/organizations/webhook`.                                                         |
| `SMTP_*`, `VAPID_*`                                                                                                                              | Email and web push. Optional.                                                                                                                        |
| `LIVEKIT_*`                                                                                                                                      | Meetings. The defaults point at a LiveKit server on `localhost:7880`.                                                                                |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`                                                                                                         | The per-IP rate limit.                                                                                                                               |

`node setup_stripe.js` creates the Stripe products and prices and writes the price ids into `.env`. It needs `STRIPE_SECRET_KEY`.

## Scripts

| Script                                                          | What it does                                                            |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm start:dev`, `pnpm worker:dev`                             | Run the API or the workers with file watching                           |
| `pnpm build`                                                    | Compile to `dist/`                                                      |
| `pnpm start`, `pnpm worker:start`                               | Run the compiled API or workers                                         |
| `pnpm db:status`                                                | Row counts for every table                                              |
| `pnpm db:sync`                                                  | Synchronize the schema with the entities                                |
| `pnpm db:seed`                                                  | Create the system roles, plans and super admin                          |
| `pnpm db:reset`                                                 | Destructive. Asks what to wipe, from work data only to the whole schema |
| `pnpm migration:generate`, `create`, `run`, `revert`, `show`    | TypeORM migrations                                                      |
| `pnpm lint`, `lint:fix`, `lint:check`, `format`, `format:check` | ESLint and Prettier                                                     |

## Database

PostgreSQL through TypeORM. The connection always uses SSL: certificates are verified in production and not verified otherwise, and queries time out after 30 seconds.

In development TypeORM synchronizes the schema from the entities on every boot. In any other environment it does not, and it looks for migrations in `dist/migrations/`. No migration files are committed yet, so the first one has to be generated from the entities:

```bash
pnpm migration:generate src/migrations/Init
```

## Docker

The Dockerfile builds in two stages and runs the compiled API as a non-root user on port 5000. Its health check calls `/health` on `$PORT`.

```bash
docker build -t clientsync-api .
docker run --env-file .env -p 5000:5000 clientsync-api
```

The worker runs from the same image. It serves no HTTP, so turn the health check off for that container:

```bash
docker run --env-file .env --no-healthcheck clientsync-api node dist/worker.js
```

## Project layout

```
src/
  app.ts          Express app: middleware, route mounting, error handling
  server.ts       API process: HTTP, Socket.IO, schedulers
  worker.ts       Queue worker process
  config/         Environment schema, data source, Redis, queues, Socket.IO,
                  storage, permissions and billing plans
  common/         Base classes, middleware, logger, response envelope,
                  email templates and shared utilities
  modules/        auth, user, organization, project, activity, admin,
                  support and scim; each keeps its own routes, controllers,
                  services and entities
  scripts/        The database manager behind the db:* scripts
setup_stripe.js   Creates the Stripe products and prices
```

## Contributing

Commits follow [Conventional Commits](https://www.conventionalcommits.org) and must be signed off (`git commit -s`). Husky runs lint-staged (ESLint and Prettier) before each commit and commitlint on the message.
