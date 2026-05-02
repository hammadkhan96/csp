# Idenfo Customer Success Portal

## Project Overview

The Customer Success Portal is a React + Express application for customer-facing support operations. Customers can create accounts, verify email, submit and track support requests, and collaborate with the Idenfo team. The backend stores operational data in SQLite, creates Jira tickets for requests, and sends authentication emails through Microsoft Graph / Microsoft 365.

This repository is prepared for self-hosted deployment on your own server and for future two-way Jira webhook integration.

## Tech Stack

- Frontend: React, TypeScript, Vite, Tailwind, Radix UI
- Backend: Node.js 22, Express
- Database: SQLite
- Email: Microsoft Graph API with application credentials
- Ticketing: Jira Cloud REST API
- Containerization: Docker

## Features

- Local account signup, login, email verification, forgot password, and password reset
- Verification and reset emails sent through Microsoft Graph as `Idenfo Success Hub <support@idenfo.com>`
- Customer request submission and tracking
- Jira issue creation, issue lookup, retry, attachments, and comments
- SQLite-backed persistence for auth, requests, sessions, and token flows
- Jira webhook endpoint ready for secure inbound webhook processing

## Environment Variables

### Frontend `.env`

```env
VITE_API_BASE_URL=http://localhost:5050/api
# Optional if you prefer Vite proxying /api locally
# VITE_DEV_API_PROXY_TARGET=http://localhost:5050
VITE_ENABLE_AI_VALIDATION=false
```

### Server `server/.env`

```env
PORT=5050
NODE_ENV=production

FRONTEND_ORIGIN=http://localhost:8080
FRONTEND_PUBLIC_URL=http://localhost:8080
EMAIL_PUBLIC_BASE_URL=https://your-public-domain.example

SQLITE_PATH=./server/data.sqlite

JIRA_BASE_URL=https://idenfo.atlassian.net
JIRA_EMAIL=<jira-user-email>
JIRA_API_TOKEN=<jira-api-token>
JIRA_PROJECT_KEY=ICAO
JIRA_WEBHOOK_SECRET=<random-secret>
JIRA_ISSUE_TYPE_DEFAULT=Task
JIRA_ISSUE_TYPE_BUG=Bug
JIRA_ISSUE_TYPE_SUPPORT=Task
JIRA_ISSUE_TYPE_FEATURE=Story
JIRA_ISSUE_TYPE_OTHER=Task
JIRA_CLIENT_NAME_FIELD_ID=
JIRA_SUBMITTED_BY_FIELD_ID=
JIRA_SUBMITTER_EMAIL_FIELD_ID=
JIRA_PORTAL_SOURCE_FIELD_ID=

MICROSOFT_FROM_EMAIL=support@idenfo.com
MICROSOFT_TENANT_ID=<azure-tenant-id>
MICROSOFT_CLIENT_ID=<azure-client-id>
MICROSOFT_CLIENT_SECRET=<azure-client-secret>

MIGRATION_TOKEN=<optional-one-time-admin-token>
```

### Variable Notes

- `SQLITE_PATH`: path to the SQLite database file. In production, point this to a persistent volume path.
- `FRONTEND_PUBLIC_URL`: public URL used for auth links inside emails.
- `EMAIL_PUBLIC_BASE_URL`: optional public HTTPS base URL used for email-served assets like the white logo route.
- `JIRA_WEBHOOK_SECRET`: shared secret for `POST /webhooks/jira`.
- `MICROSOFT_*`: required for auth email delivery.

## Local Development

1. Install frontend dependencies:

```sh
npm install
```

2. Install backend dependencies:

```sh
cd server
npm install
```

3. Configure `.env` and `server/.env`.

4. Start the backend:

```sh
cd server
npm run dev
```

5. Start the frontend:

```sh
npm run dev
```

6. Open:

- Frontend: `http://localhost:8080`
- Backend health: `http://localhost:5050/healthz`
- API health: `http://localhost:5050/api/healthz`

## Run Instructions

### Frontend

```sh
npm run dev
```

### Backend

```sh
cd server
npm run dev
```

### Combined local workflow

```sh
npm run dev:all
```

## Production Build

Build the frontend:

```sh
npm run build
```

Start the production backend:

```sh
cd server
npm start
```

In production, the Express server serves the built frontend from `dist/` when present.

## Docker

### Build

```sh
docker build -t idenfo-customer-success-portal .
```

### Run

```sh
docker run -d ^
  --name idenfo-customer-success-portal ^
  -p 5050:5050 ^
  -v customer-portal-data:/data ^
  --env-file server/.env ^
  idenfo-customer-success-portal
```

### Container Notes

- The image uses Node.js 22 because the backend relies on `node:sqlite`.
- Default container database path is `/data/customer-portal.sqlite`.
- Mount `/data` to persist SQLite data across restarts.
- The container serves both the API and built frontend from the same process on port `5050`.

## SQLite Deployment Notes

- SQLite is the active runtime database for this project.
- The database file path is controlled by `SQLITE_PATH`.
- The backend creates the parent directory for `SQLITE_PATH` automatically.
- The backend enables WAL mode for SQLite.
- Persist the database file on disk or on a mounted Docker volume.
- If you deploy multiple app instances, SQLite should live on a shared block device only if your environment supports it safely. The default expectation is a single app instance with local persistent storage.

## Jira Integration

The backend creates and enriches Jira issues using the Jira REST API.

Required Jira variables:

- `JIRA_BASE_URL`
- `JIRA_EMAIL`
- `JIRA_API_TOKEN`
- `JIRA_PROJECT_KEY`

Optional Jira field mappings:

- `JIRA_ISSUE_TYPE_DEFAULT`
- `JIRA_ISSUE_TYPE_BUG`
- `JIRA_ISSUE_TYPE_SUPPORT`
- `JIRA_ISSUE_TYPE_FEATURE`
- `JIRA_ISSUE_TYPE_OTHER`
- `JIRA_CLIENT_NAME_FIELD_ID`
- `JIRA_SUBMITTED_BY_FIELD_ID`
- `JIRA_SUBMITTER_EMAIL_FIELD_ID`
- `JIRA_PORTAL_SOURCE_FIELD_ID`

Jira capabilities already present:

- create issue
- add comment
- upload attachment
- fetch issue status/comments
- retry issue creation for portal requests

## Webhook Support

The repository is already prepared for future two-way Jira communication.

Existing webhook endpoint:

- `POST /webhooks/jira`

Current behavior:

- validates `x-webhook-secret` against `JIRA_WEBHOOK_SECRET`
- logs webhook event, issue key, and issue status
- returns `200` when accepted

Future webhook rollout notes:

- configure Jira to call your public HTTPS `/webhooks/jira` endpoint
- set `JIRA_WEBHOOK_SECRET` in Jira and the server
- extend the handler to map Jira updates back into portal request state and comments
- keep webhook traffic behind HTTPS and a reverse proxy

## Auth Email Notes

- Auth emails are sent through Microsoft Graph using client credentials.
- Sender identity is `Idenfo Success Hub <support@idenfo.com>`.
- Verify email and reset password flows are backend-generated and SQLite-backed.
- The white Idenfo logo is served from `/email-assets/id-white.png` and the mail template prefers `EMAIL_PUBLIC_BASE_URL` when a public HTTPS base URL is configured.

External email delivery prerequisites:

- Microsoft Graph `Mail.Send` application permission with admin consent
- `support@idenfo.com` mailbox available in the tenant
- SPF configured for the sending domain
- DKIM enabled
- DMARC configured

## Deployment Notes

- Use Node.js 22 or the provided Docker image.
- Provide a public HTTPS reverse proxy in front of the app.
- Set `FRONTEND_PUBLIC_URL` to the public portal URL.
- Set `EMAIL_PUBLIC_BASE_URL` to the same public HTTPS origin if you want email-served assets to load via URL.
- Persist `SQLITE_PATH` on durable storage.
- Keep `server/.env` out of source control.
- If you expose webhook and auth email asset routes publicly, terminate TLS at the proxy and forward requests to port `5050`.
- If Microsoft 365 still shows the sender as `Support`, update the mailbox display name in Exchange as well as the app config.

## One-Time Legacy Migration

There is still a one-time migration utility for importing older request data from Supabase into SQLite:

- `npm --prefix server run migrate:requests`
- `POST /api/admin/migrate-requests`

This is not part of the active runtime architecture and is only needed if you are importing legacy data.
