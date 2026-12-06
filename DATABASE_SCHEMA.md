# MemberHub Database Schema

MemberHub uses MongoDB through Mongoose. The configured local application database is `memberhub`; the connection URI is read from `backend/.env` and must not be copied into documentation or logs.

Mongoose creates collection names from model names (lowercase pluralized names). ObjectId references below are logical references; MongoDB does not enforce foreign keys.

## Collections

### `members`

Model: `Member`

| Field | Type | Constraints / purpose |
| --- | --- | --- |
| `_id` | ObjectId | MongoDB document ID. |
| `fullName` | String | Required, max 100 characters. |
| `email` | String | Required, unique, lowercase, max 254 characters. |
| `phoneNumber` | String | Required, max 30 characters. |
| `membershipId` | String | Required, unique, max 80 characters. |
| `membershipType` | String | Required; `Basic`, `Silver`, `Gold`, or `Premium`. |
| `joinDate`, `expiryDate` | Date | Required membership dates. |
| `status` | String | Required; `active`, `expired`, or `pending`; defaults to `pending`. |
| `address` | String | Required, max 500 characters. |
| `profileImage` | String or null | Optional stored-file reference. |
| `lastExpiryReminderFor`, `lastExpiryReminderAt` | Date or null | Reminder de-duplication and send time. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps. |

### `membershiprenewals`

Model: `MembershipRenewal`

| Field | Type | Constraints / purpose |
| --- | --- | --- |
| `_id` | ObjectId | Renewal event ID. |
| `member` | ObjectId -> `members._id` | Required and indexed. |
| `previousExpiryDate`, `newExpiryDate` | Date | Actual dates before and after the renewal operation. |
| `membershipType` | String | Membership type recorded for the renewal. |
| `durationMonths` | Number | `2`, `4`, `6`, or `12`; defaults to `12`. |
| `renewedBy` | ObjectId -> `users._id` | Required administrator reference. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps; `createdAt` is the recorded renewal time. |

Each successful renewal operation creates its own record. A member's current expiry date is not sufficient evidence to infer prior renewal dates. Missing history must not be fabricated.

### `users`

Model: `User`

| Field | Type | Constraints / purpose |
| --- | --- | --- |
| `_id` | ObjectId | Administrator ID. |
| `name` | String | Required, max 100 characters. |
| `email` | String | Required, unique, lowercase, max 254 characters. |
| `password` | String | Required bcrypt hash; excluded from normal queries. |
| `role` | String | `admin` only. |
| `createdAt` | Date | Creation time. |

### `certificates`

Model: `Certificate`

Stores a required member reference, unique `certificateNumber`, organization and membership details copied at issue time, issue/expiry dates, generated PDF filename, administrator reference, `generatedAt`, and Mongoose timestamps.

### `memberdocuments`

Model: `MemberDocument`

Stores a member reference, category (`profile-image` or `document`), original filename, unique internal storage filename, MIME type, file size, uploading administrator reference, and Mongoose timestamps. File contents are held under `backend/uploads`, not in MongoDB.

### `workspacesettings`

Model: `WorkspaceSettings`

Uses the singleton string `_id` value `workspace`. Stores organization name and the `emailNotificationsEnabled` and `expiryRemindersEnabled` booleans, with Mongoose timestamps.

## Persistence and recovery notes

- Renewals are historical event records, not values generated from current member state.
- The application creates renewal history only when an administrator performs a real renewal operation.
- No migration or endpoint should invent past renewal events or previous expiry dates.
- Back up the database before any restoration or bulk change. Restore a backup to a separate staging database first, compare records, and obtain explicit approval before applying any recovery to `memberhub`.
- Do not clear collections to prepare tests. Use isolated test data and remove only specifically approved test records.

