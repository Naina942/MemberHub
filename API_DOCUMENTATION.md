# MemberHub API Documentation

Base URL for local development: `http://localhost:5000`.

All routes except `GET /`, `POST /api/auth/register`, and `POST /api/auth/login` require an admin JWT:

```http
Authorization: Bearer <token>
Content-Type: application/json
```

Login tokens expire after one hour. Never put registration keys, passwords, JWT secrets, or SMTP credentials in frontend code or share them in reports.

## Health

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Confirms that the API process is responding. |

## Authentication and profile

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Register an administrator using `name`, `email`, `password`, and the backend-only `registrationKey`. |
| POST | `/api/auth/login` | Authenticate with `email` and `password`; returns a JWT and safe user profile. |
| GET | `/api/auth/me` | Return the authenticated administrator profile. |
| PUT | `/api/auth/me` | Update one or both of `name` and `email`. |
| PATCH | `/api/auth/me/password` | Change password using `currentPassword` and `newPassword`. |

Passwords must be at least 8 characters and at most 72 UTF-8 bytes. Registration is intended for initial administrator setup; it does not return the password.

## Dashboard and members

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/dashboard/stats` | Live member counts, 12-month growth, membership-type distribution, latest members, and upcoming expiries. |
| GET | `/api/members` | Search and paginate members. Query parameters: `search`, `status`, `membershipType`, `page`, `limit`. |
| POST | `/api/members` | Create a member. Required fields: `fullName`, `email`, `phoneNumber`, `membershipId`, `membershipType`, `joinDate`, `expiryDate`, and `address`. |
| GET | `/api/members/:id` | Read one member and related details. |
| PUT | `/api/members/:id` | Update member fields. |
| DELETE | `/api/members/:id` | Delete a member through the admin interface/API. Use with care. |

Membership types are `Basic`, `Silver`, `Gold`, and `Premium`; member status values are `active`, `expired`, and `pending`. Email and membership ID must be unique.

## Renewals

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/renewals` | Paginate renewal candidates. Query parameters: `status=upcoming|expired|all`, `page`, `limit`. |
| GET | `/api/renewals/:memberId/history` | Read up to 100 actual renewal-history records for a member. |
| POST | `/api/renewals/:memberId/renew` | Perform a renewal and persist both the member's new expiry and a history record. |
| POST | `/api/renewals/:memberId/reminder` | Send a single expiry reminder for an eligible member when email is configured and enabled. |

Renewal request body:

```json
{
  "durationMonths": 12,
  "membershipType": "Basic"
}
```

`durationMonths` is optional and defaults to `12`; accepted values are `2`, `4`, `6`, and `12`. The new term begins at the existing expiry when it is still current, or at the current UTC day if it has expired. On success, the API records the actual previous expiry, new expiry, term, member, and renewing administrator. It does not reconstruct missing history or make up earlier renewal dates.

## Certificates and documents

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/certificates/members/:memberId` | List a member's certificates. |
| POST | `/api/certificates/members/:memberId` | Generate a certificate PDF for a member. |
| POST | `/api/certificates/:certificateId/regenerate` | Regenerate an existing certificate. |
| GET | `/api/certificates/:certificateId/download` | Download the certificate PDF. |
| GET | `/api/documents/members/:memberId` | List uploaded member documents. |
| POST | `/api/documents/members/:memberId` | Upload one multipart `file` with `category=document` or `category=profile-image`. |
| GET | `/api/documents/:documentId/download` | Download an uploaded file. |
| DELETE | `/api/documents/:documentId` | Delete a document and its stored file. |

Allowed uploads are JPG, JPEG, PNG, WEBP, PDF, DOC, and DOCX. File extension and MIME type must match; maximum size is 10 MiB.

## Reports and settings

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/reports` | Return filtered member, expiry, growth, membership-type, and renewal reports. |
| GET | `/api/reports/export.csv` | Stream matching member data as CSV. |
| GET | `/api/settings` | Read organization preferences and non-sensitive email status. |
| PUT | `/api/settings` | Update `organizationName`, `emailNotificationsEnabled`, and/or `expiryRemindersEnabled`. |

Report filters: `startDate`, `endDate` (`YYYY-MM-DD`), `status`, `membershipType`, `page`, and `limit`. Settings updates require at least one valid field; organization name is limited to 120 characters and notification options must be booleans. SMTP credentials are never returned by the settings endpoint.

