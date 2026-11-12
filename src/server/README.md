# FITLife – Backend (API Application)

Setup and conventions for the Node.js/Express API in `src/server`. The database lives in `src/database`; see [its README](../database/README.md) to create and seed it.

Node.js (**20 or later**) + Express 5, layered as in the Software Architecture Document: **Router → Controller → Service → Repository**. Controllers never run SQL; repositories never contain business rules.

## 1. Run locally

Prerequisite: `FITLifeDB` is created and seeded (`src/database/run-all.ps1`, see [src/database/README.md](../database/README.md)).

```bash
cd src/server
npm install
cp .env.example .env      # Windows cmd: copy .env.example .env
# edit .env: DB_SERVER, DB_INSTANCE / DB_PORT, DB_USER, DB_PASSWORD
npm run dev               # auto-restart on change; use `npm start` for a plain run
```

Check it works: <http://localhost:3000/health> (public, outside `/api/v1`, used by Render) should return `{"status":"ok", ... "database":{"status":"up","name":"FITLifeDB"}}`. If the database is unreachable the endpoint returns HTTP 503 and the server refuses to start.

## 2. Environment variables (`.env`, never committed)

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | API port |
| `CORS_ORIGINS` | empty | Comma-separated browser origins allowed to call the API (e.g. the frontend dev server) |
| `LOG_LEVEL` | `info` | `debug` for more detail |
| `DB_SERVER` | required | `localhost` or the machine name |
| `DB_INSTANCE` | empty | Named instance, e.g. `MSSQL2025` (needs the SQL Browser service). When set, `DB_PORT` is ignored |
| `DB_PORT` | `1433` | Default instance |
| `DB_NAME` | `FITLifeDB` | |
| `DB_USER` / `DB_PASSWORD` | required | SQL login (database README, section 3) |
| `DB_ENCRYPT` / `DB_TRUST_SERVER_CERT` | `true` / `true` | Keep `true` for local SQL Server; Azure SQL needs `DB_ENCRYPT=true` |
| `DB_POOL_MAX` / `DB_POOL_MIN` | `10` / `0` | Connection pool size |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | empty / `1h` | Used by the authentication task |

The server validates these at startup and prints which variable is wrong.

## 3. Folder structure

```
src/server/
├── package.json
├── .env.example
├── tests/                   unit and API tests per module (empty for now)
└── src/
    ├── server.js            Starts the pool and HTTP server, graceful shutdown (Scheduler later)
    ├── app.js               Express app: middleware order, /health, /api/v1, error handlers
    ├── routes.js            Registers each feature module's router under /api/v1
    ├── config/              env.js (validated settings)
    ├── db/                  pool.js (mssql pool), unitOfWork.js (withTransaction, query)
    ├── middleware/          requestId, language, security (CORS, Helmet, rate limit), validate, errorHandler
    ├── shared/              errors, dbErrors, response, pagination, logger
    ├── modules/             one folder per feature module (identity, membership, booking, sales, staff,
    │   │                    branch, reporting, assistant); health/ is the working example
    │   └── health/          health.routes.js / .controller.js / .service.js / .repository.js
    └── jobs/                Scheduler jobs
```

The folder layout follows Figure 28 of the Software Architecture Document. The database scripts are not here: they are the separate `src/database/` folder, next to `src/client/` and `src/server/`.

New feature = new folder in `modules/` with the same four files (`<name>.routes.js`, `.controller.js`, `.service.js`, `.repository.js`), then one line in `routes.js`.

## 4. Conventions (shared by all modules)

- **Base URL:** `/api/v1`. The contract is the *FITLife API Contract Specification* in `docs/analysis and design/`; these helpers implement its conventions.
- **Success:** `{ "data": ..., "meta": ... }` (`shared/response.js`).
- **Error:** `{ "error": { "code", "message", "details"?, "requestId" } }`. Throw the helpers from `shared/errors.js` (`notFound()`, `forbidden()`, `conflict(code, msg)`, ...). `message` is `{ vi, en }` and the handler picks the language from `Accept-Language` (Vietnamese default). Codes are the ones in the contract (`VALIDATION_ERROR`, `DUPLICATE_VALUE`, `PT_SLOT_TAKEN`, ...). Anything unexpected becomes `INTERNAL_ERROR` (500); stack traces and SQL text are only logged, never sent.
- **Status codes:** 400, 401, 403, 404, 409 (business rule / state), 422 (validation), 429, 500, 503, as in the contract.
- **Lists:** `pageQuery` (page, pageSize ≤ 100), `offsetOf`, `buildMeta` in `shared/pagination.js`; `created(res, data, location)` sets the `Location` header.
- **Validation:** `validate({ params, query, body })` with zod schemas (`middleware/validate.js`, errors become `details: [{ field, code, message }]`). Read parsed query values from `req.validatedQuery`.

  ```js
  router.post('/', validate({ body: z.object({ name: z.string().min(1) }) }), controller.create);
  ```
- **SQL:** always parameterised through `query(executor, text, params)` in `db/unitOfWork.js`; never concatenate strings.
- **Transactions:** a service that changes several tables wraps the work in `withTransaction(async (tx) => { ... })` (it may run twice after a deadlock, so no outside side effects inside), passing `tx` to each repository call. Everything commits or rolls back together. Use `{ isolation: 'SERIALIZABLE' }` for booking-style checks.
- **Database errors:** unique violations become `409 DUPLICATE_VALUE`, trigger/FK/CHECK violations `409 BUSINESS_RULE_VIOLATION`, deadlocks are retried once then `503 SERVICE_UNAVAILABLE` (`shared/dbErrors.js`). These are a safety net: services should check the rule first and return the specific contract code (e.g. `PT_SLOT_TAKEN`).
- **Business rules the database cannot enforce** (see the end of `src/database/triggers/03-integrity-triggers.sql`) belong in the **service** layer, for example "no two time slots with the same start and end time".
- The driver is configured with `enableArithAbort: true`, required by the indexed views.

## 5. Security & logging

- `helmet` security headers, CORS limited to `CORS_ORIGINS`, JSON body limit 1 MB, a general rate limit of 300 requests/minute per IP, and `X-Powered-By` disabled.
- Structured logs with `pino` (pretty in development, JSON in production). Every request gets an `X-Request-Id`, which is also returned in error bodies. The `Authorization` header and password fields are redacted.
- Authentication (JWT), RBAC and branch scope are added in the identity module task.
