# MemberHub Testing Report

## Automated checks

The following checks passed after the current implementation changes:

| Check | Result |
| --- | --- |
| `npm --prefix frontend run lint` | Passed. |
| `npm --prefix frontend run build` | Passed; Vite produced the production bundle. |
| `node --check` for backend JavaScript source files | Passed. |

## Admin registration page

| Check | Result |
| --- | --- |
| `/register` route and registration fields | Rendered in the browser. |
| Login-page “Create Admin Account” link | Navigated to `/register`. |
| Password visibility toggle | Changed the password field from masked to visible. |
| Password mismatch validation | Displayed an error before sending a request. |
| Missing registration key validation | Displayed an error before sending a request. |
| Backend request with missing registration key | Rejected with HTTP 403. |
| Backend request with an invalid registration key | Rejected with HTTP 403. |
| Backend short-password validation | Rejected with HTTP 400. |

Valid-key account creation, duplicate-email behavior, and subsequent login were not exercised: those tests require a real registration key and would create or interact with administrator accounts in the configured database. Existing admin records were left unchanged.

## Local service smoke checks

| Check | Result |
| --- | --- |
| Frontend at `http://127.0.0.1:5173/` | HTTP 200. |
| Backend health endpoint `GET /` | HTTP 200. |
| Unauthenticated `GET /api/settings` | HTTP 401, confirming route protection. |
| Unauthenticated browser navigation to `/dashboard` and `/members/add` | Both redirected to `/login`, confirming the protected route aliases. |
| Backend MongoDB startup | Startup log confirmed a successful connection. |
| Database name from the configured backend URI | `memberhub` (URI credentials were not displayed). |

## Not verified in this run

Admin login and authenticated member/renewal workflows were not executed: after sign-in confirmation, the connected browser still displayed `/login`. No password was guessed or exposed. Consequently, this run does not claim that member creation, a 12-month renewal, persistence of new records, or Renewals-page rendering has been verified end to end.

No member or renewal test data was created, and no cleanup, deletion, reset, merge, or restore was performed during this verification. Historical renewal records have not been fabricated.

The dashboard, renewal-candidate, and report handlers synchronize expired-member statuses as part of normal requests. Those authenticated data endpoints were not called during the unauthenticated smoke test.

## Manual end-to-end checks still required

After an administrator signs in through the local UI:

1. Create a clearly labeled temporary test member using the member form.
2. Renew that member for 12 months using the normal Renewals workflow.
3. Confirm the member's new expiry and matching renewal-history event in MongoDB.
4. Confirm the same renewal appears in the Renewals page.
5. Do not remove test records unless their exact IDs are identified and removal is explicitly approved.

