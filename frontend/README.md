# MemberHub frontend

The MemberHub frontend is a React administrator console for managing memberships, renewals, certificates, documents, reports, and workspace settings. It uses Vite for local development and production builds.

## Requirements

- Node.js 20 or newer.
- The MemberHub backend running locally, with MongoDB available.

## Local setup

From the project root, run:

```powershell
Set-Location .\frontend
npm ci
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). Sign in with an administrator account registered through the backend.

The API base URL defaults to `http://localhost:5000/api`. To override it, create `frontend\.env.local`:

```text
VITE_API_URL=http://localhost:5000/api
```

`VITE_API_URL` is a public endpoint, not a secret. Do not put credentials, JWT secrets, or other private values in frontend environment variables. Local `.env` files are ignored by Git.

## Quality checks

```powershell
npm run lint
npm run build
```
