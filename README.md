# MemberHub

MemberHub is an administrator-only membership management system built with React, Express, and MongoDB. It supports protected member records, renewal tracking, certificate PDFs, secure document uploads, and filtered reports.

## Features

- Admin sign-in with bcrypt password hashing and expiring JWT sessions.
- Protected dashboard with live MongoDB counts, membership-type distribution, monthly growth, and expiring memberships.
- Member create, view, update, delete, search, filters, and pagination.
- Membership renewals for 2, 4, 6, or 12 calendar months, with a recorded history for each successful renewal.
- PDF membership certificates linked to real member records.
- Admin-only document and profile-image uploads, downloads, and deletion.
- Welcome, renewal, expiry-reminder, and certificate emails when SMTP is configured.
- Filtered membership reports and CSV downloads.
- Responsive admin pages for dashboard, members, renewals, certificates, documents, reports, profile, and settings.
- Editable administrator profile and password, plus persistent organization and email-notification preferences.

## Technology

- Frontend: React, Vite, React Router, Axios, Lucide React, CSS.
- Backend: Node.js, Express, Mongoose, JWT, bcryptjs, Multer, PDFKit, Nodemailer.
- Database: local MongoDB.

## Project layout

```text
MemberHub/
  backend/
    config/          MongoDB connection
    controllers/     API request handlers
    middleware/      JWT authorization and upload validation
    models/          Mongoose schemas
    routes/          Express API routes
    uploads/         Generated certificates and member files (ignored by Git)
    utils/           Email and membership status helpers
    server.js
    .env.example
  frontend/
    src/
      api/           Axios client and authentication token handling
      auth/          Session context and hooks
      components/    Protected routes and admin layout
      pages/         Login and admin workspace pages
```

## Requirements

- Node.js 20 or newer.
- MongoDB installed and running locally.

## Setup on Windows PowerShell

Open three PowerShell terminals from the project root.

### 1. Configure the backend

```powershell
Set-Location .\backend
Copy-Item .env.example .env
notepad .env
npm install
```

Set values in `backend\.env`:

| Variable | Purpose |
| --- | --- |
| `PORT` | Express port, typically `5000`. |
| `NODE_ENV` | Set to `production` for production deployment; development permits HTTP localhost origins. |
| `FRONTEND_ORIGINS` | Comma-separated exact frontend origins, required for browser access in production (for example `https://members.example.com`). |
| `MONGO_URI` | MongoDB connection string. The example file uses the isolated local `memberhub_test` database; configure another database only when intended. |
| `JWT_SECRET` | Private signing key with at least 32 UTF-8 bytes. Generate and keep it private. |
| `ADMIN_REGISTRATION_KEY` | Private key required only when creating the initial admin account. |
| `EMAIL_HOST` | SMTP server hostname. |
| `EMAIL_PORT` | SMTP port, commonly `587` for STARTTLS or `465` for implicit TLS. |
| `EMAIL_SECURE` | Set to `true` for implicit TLS; otherwise use `false`. |
| `EMAIL_USER` | SMTP username. |
| `EMAIL_PASS` | SMTP password or provider app password. |
| `EMAIL_FROM` | Optional sender address; defaults to `EMAIL_USER`. |
| `ORGANIZATION_NAME` | Name printed on generated certificates; defaults to `MemberHub`. |

Use your mail provider's SMTP settings. Email is optional: without valid SMTP configuration, member creation and renewals still succeed and the API reports that email is not configured or could not be delivered. Never put these values in frontend files or commit `backend\.env`.

### 2. Start MongoDB

Start the MongoDB Windows service from Services, or use the method appropriate for your MongoDB installation. The example URI targets `127.0.0.1:27017/memberhub_test` to keep setup isolated from any existing `memberhub` database.

### 3. Start the backend

```powershell
Set-Location .\backend
npm run dev
```

The backend connects to MongoDB before listening. The health endpoint is `http://localhost:5000/`.

### 4. Create an administrator

Start the frontend and open `http://localhost:5173/register`. Enter the administrator details and the `ADMIN_REGISTRATION_KEY` from `backend\.env`. The key is submitted only to the backend registration endpoint; it is never bundled into frontend code or logged. The backend rejects missing or invalid keys and duplicate email addresses.

Alternatively, send `POST http://localhost:5000/api/auth/register` with JSON:

```json
{
  "name": "Administrator Name",
  "email": "admin@example.com",
  "password": "choose-a-private-password",
  "registrationKey": "the-value-from-backend-.env"
}
```

The registration key is accepted only by the backend registration endpoint; it is not included in the frontend.

### 5. Start the frontend

The frontend API base URL defaults to `http://localhost:5000/api`. To override it, create `frontend\.env.local` with a `VITE_API_URL` value pointing to your backend API. This value is a public API URL, not a place for secrets; local `.env` files are ignored by Git.

```powershell
Set-Location .\frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`) and sign in with the administrator account.

## API overview

All endpoints below, except the health check and authentication registration/login, require `Authorization: Bearer <JWT>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/` | API health check. |
| `POST` | `/api/auth/register` | Register the first admin using the registration key. |
| `POST` | `/api/auth/login` | Sign in and receive a JWT. |
| `GET` | `/api/auth/me` | Get the authenticated admin profile. |
| `PUT` | `/api/auth/me` | Update the admin name and/or email. |
| `PATCH` | `/api/auth/me/password` | Change the admin password after verifying the current password. |
| `GET` | `/api/dashboard/stats` | Live dashboard counts and chart data. |
| `POST` | `/api/members` | Create a member. |
| `GET` | `/api/members` | Search/filter/paginate members. Supports `search`, `status`, `membershipType`, `page`, and `limit`. |
| `GET` | `/api/members/:id` | Get a member. |
| `PUT` | `/api/members/:id` | Update a member. |
| `DELETE` | `/api/members/:id` | Delete a member. |
| `GET` | `/api/renewals` | List upcoming (`status=upcoming`), expired, or all active/expired memberships. |
| `POST` | `/api/renewals/:memberId/renew` | Renew for 2, 4, 6, or 12 calendar months (12 by default). Optional `membershipType` and `durationMonths` fields may be supplied. |
| `GET` | `/api/renewals/:memberId/history` | Get renewal history. |
| `POST` | `/api/renewals/:memberId/reminder` | Manually send an expiry reminder within the 30-day window; repeat reminders for the same expiry date are blocked. |
| `POST` | `/api/certificates/members/:memberId` | Generate a certificate PDF and save metadata. |
| `GET` | `/api/certificates/members/:memberId` | List a member's certificates. |
| `POST` | `/api/certificates/:certificateId/regenerate` | Regenerate an existing certificate. |
| `GET` | `/api/certificates/:certificateId/download` | Download a generated PDF. |
| `GET` | `/api/documents/members/:memberId` | List a member's documents. |
| `POST` | `/api/documents/members/:memberId` | Upload one `file` using multipart form data and a `category` of `document` or `profile-image`. |
| `GET` | `/api/documents/:documentId/download` | Download a member document. |
| `DELETE` | `/api/documents/:documentId` | Delete a document and its stored file. |
| `GET` | `/api/reports` | Filter reports by `startDate`, `endDate`, `status`, and `membershipType`. |
| `GET` | `/api/reports/export.csv` | Download CSV for the same report filters. |
| `GET` | `/api/settings` | Read workspace preferences and non-sensitive email-configuration status. |
| `PUT` | `/api/settings` | Update organization name and/or email notification preferences. |

Uploads accept matching JPG, JPEG, PNG, WEBP, PDF, DOC, or DOCX extensions and MIME types, up to 10 MB per file. Upload metadata is stored in MongoDB; files are stored under `backend\uploads`.

Every successful renewal operation creates a corresponding `membershiprenewals` history record containing its actual previous and new expiry dates, selected term, member, and administrator. Existing historical renewals are not inferred or recreated from current member expiry dates.

## Project documentation

- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — request, authentication, and endpoint reference.
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — MongoDB collections and relationships.
- [TESTING_REPORT.md](./TESTING_REPORT.md) — verification performed and remaining manual checks.

## Validation and tests

From the project root:

```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
$sourceFiles = Get-ChildItem .\backend -Recurse -Filter *.js | Where-Object { $_.FullName -notmatch '\\node_modules\\' }
foreach ($file in $sourceFiles) { node --check $file.FullName }
```

Backend API checks can be run with Postman using the endpoint table above. The existing member CRUD endpoints and the renewal, report, certificate, upload, and settings endpoints are protected by admin authentication. For upload checks, try a valid image, a mismatched/unsupported file, a file larger than 10 MB, and a request without a token.

## Automated backend tests

The backend integration suite uses an isolated MongoDB database only:

```text
mongodb://127.0.0.1:27017/memberhub_test
```

The suite is guarded against running unless the active database name is exactly `memberhub_test`. It does not read or connect to `memberhub`, clear collections, drop the database, or reset any existing records. Tests create unique records in `memberhub_test`, track those IDs, and remove only those records and generated files after the run.

From the project root:

```powershell
npm --prefix backend test
```

Requirements:

- MongoDB must be running locally.
- Node.js 20 or newer.
- The test suite includes real HTTP, JWT, Mongoose, renewal, certificate, upload, download, CSV, and dashboard checks.
- SMTP is intentionally not used by the suite. Email delivery is disabled with test environment variables.

The suite should be run before normal application startup or while the normal backend is stopped, so both processes are not listening on port `5000`.

## Backend security configuration

- In development, CORS permits HTTP origins on `localhost`, `127.0.0.1`, and `[::1]`; additional exact origins may be listed in `FRONTEND_ORIGINS`.
- In production, set `NODE_ENV=production` and configure `FRONTEND_ORIGINS` as a comma-separated list of exact frontend origins. Startup rejects missing/placeholder JWT secrets and missing/invalid origin configuration.
- Login, admin registration, profile updates, and password changes have per-process rate limits. Multi-instance deployments should configure a shared rate-limit store and correctly define trusted proxy hops before exposing the API behind a proxy.
- Upload checks enforce extension, declared MIME type, file signature, and a 10 MiB size cap. Uploaded files receive random server-side names.
- Helmet sets standard HTTP security headers. Authentication requires signed HS256 tokens with a valid expiration; password hashes are excluded from API user objects.

Run `npm audit` in both package directories to inspect all dependency findings, including development tooling. Production-only reports can be checked with `npm audit --omit=dev`.

## Future enhancements

- Scheduled, opt-in expiry reminders.
- Fine-grained admin roles if additional staff accounts are introduced.
- Automated database backups and audit-log retention policies.
