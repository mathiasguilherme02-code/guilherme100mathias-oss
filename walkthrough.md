# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Exposed Service Account Key | `server.ts`, `restore_deleted_data.ts` | 48, 5 | A Firebase service account private key was hardcoded in source files as a fallback. | High | Needs Follow-Up | Removed the hardcoded credential from both files; credentials now load only from `serviceAccountKey.json` or server environment variables (`FIREBASE_SERVICE_ACCOUNT`), falling back safely to local storage when unconfigured. **Follow-up**: Revoke and rotate the previously exposed Firebase service account key in Firebase Console and store the new JSON in Secrets. |
| Hardcoded Admin Defaults & Token Storage | `server.ts`, `.env.example`, `src/App.tsx` | 191, 7, 732 | Default admin password and bearer token literals were present in `.env.example` and `server.ts`, the bearer check also accepted the password directly, and the browser stored `adminToken` in `localStorage`. | High | Fixed | Cleared default literals in `.env.example`, switched `ADMIN_TOKEN` to an environment variable with a random in-memory fallback, added constant-time comparison and a one-time first-run password setup (`scrypt` salted hash) when `ADMIN_PASSWORD` is unset, and moved tokens strictly to React memory. |
| Missing Authorization on Client & Chat Routes | `server.ts`, `src/App.tsx` | 1354, 1948 | `GET /api/clients/:id`, fallback `PUT /api/clients/:id`, and all `/api/chat/:clientId*` routes did not verify the caller, and chat trusted client-supplied `sender`/`reader` roles. | High | Fixed | Added signed HMAC client session tokens (`clientToken`) issued on login/registration, enforced admin-or-owning-client access checks across all client and chat endpoints, and enforced `sender`/`reader` roles on the server. |
| Client Self-Approval Bypass | `server.ts` | 1434, 1581 | Public registration (`POST /api/clients`) and client updates (`PUT /api/clients/:id`) allowed submitted loan records to carry `status: "aprovado"` or paid flags. | Medium | Fixed | Sanitized public registration submissions to `status: "pendente"` and blocked non-admin updates from promoting pending loans to approved or marking unpaid installments as paid. |
| Unscoped Settings & Real-Time Event Broadcasts | `server.ts` | 602, 1030 | `GET /api/settings` returned webhook URLs, tokens, and internal notification configurations publicly, and `/api/events` broadcast new client PII to all connected listeners. | High | Fixed | Restricted unauthenticated `GET /api/settings` calls to public simulation/holiday parameters and introduced `/api/sse-ticket` so sensitive real-time events only go to authenticated admin or owning client streams. |
| Unvalidated Outbound Webhook Requests | `server.ts` | 388, 2502 | Configured webhook URLs only checked for an `http://` or `https://` prefix, permitting requests to localhost, metadata endpoints, or private internal IPs. | Medium | Fixed | Added `validateExternalWebhookUrl` (checking URL format, disallowing credentials, blocking loopback/link-local/private IP ranges, resolving DNS before connecting, and disabling redirects) in both `PUT /api/settings` and `sendNotificationViaWebhook`. |
| Unsanitized HTML Report & Unsafe File Links | `server.ts`, `src/App.tsx` | 2250, 765 | Backup HTML reports interpolated raw client fields into HTML markup, `handleViewFile` called `window.open` without validating URL protocols, and several dialogs used native `confirm()`. | Medium | Fixed | Added `escapeHtml` across all dynamic fields in `generateHtmlReport`, restricted `handleViewFile` to safe `http:`, `https:`, `blob:`, or safe `data:` MIME types opened via `<a rel="noopener noreferrer">`, and replaced native `confirm()` prompts with `setConfirmModal`. |
| Framework Security Patch | `package.json` | 40 | The project pinned `vite` to `^6.2.0`, missing upstream path-restriction patches in `6.4.4+`. | Low | Fixed | Upgraded `vite` to `^6.4.6` via `install_applet_package`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Environment Variables | `server.ts`, `.env.example` | Private credentials and signing secrets are read only from `process.env` or gitignored server config files and never exposed to client bundles. |
| Admin Authentication | `server.ts`, `src/App.tsx` | Passwords are verified on the server using constant-time comparison or salted `scrypt` hashes, with session tokens kept in React memory. |
| Account & Chat Access Control | `server.ts` | Every client and chat endpoint verifies either a valid admin bearer token or a signed `clientToken` matching the requested client ID and CPF. |
| Outbound Network Requests | `server.ts` | Webhook URLs are validated at configuration time and before dispatch to block private, loopback, and cloud metadata destinations. |
| Input & Output Handling | `server.ts`, `src/App.tsx` | Exported HTML reports escape all dynamic text, attachment links enforce safe protocols, and client-side simulation/loan mutations cannot self-approve loans. |

---

## PoC Verification

### 1. Unauthenticated Access to Client Records, Chats, and Full Admin Settings

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In & Ownership Checks |
| Impact | High |
| Affected File | `server.ts:1030`, `server.ts:1354`, `server.ts:1948` |
| Test Scenario | Direct HTTP requests without an `Authorization` header to `GET /api/clients/test-id-1`, `PUT /api/clients/test-id-1`, `GET /api/chat/test-id-1`, `POST /api/chat/test-id-1` (with `{"sender": "admin"}`), `GET /api/sse-ticket`, and `GET /api/settings`, plus cross-client access using a different client's `clientToken`. |

#### How It Was Fixed
Signed HMAC client session tokens are issued upon login/registration, every single-client and chat endpoint requires either a valid admin bearer token or an owning client token, public `GET /api/settings` returns only simulation/holiday fields, and `/api/events` uses role-scoped tickets.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/clients/test-id-1` enters `server.ts:1354` | Handler enters authorization check |
| 2 | `isAdminRequest(req)` and `isAuthorizedClientRequest(req, id)` both return falsy at `server.ts:1360-1364` | Request rejected with **HTTP 403 (`Acesso negado`)** |
| 3 | Client token for `poc-client-1` attempts `GET /api/clients/other-client-id` | `expectedClientId !== session.clientId` at `server.ts:328` returns `null` -> **HTTP 403** |
| 4 | Unauthenticated `GET /api/settings` enters `server.ts:1030` | `pickPublicSettings(data)` at `server.ts:1035` strips `autoScheduleConfig`, `webhookUrl`, `webhookToken`, and `pushConfig` |

#### Conclusion
**Fix Verified** - Unauthenticated callers and mismatched client sessions are blocked at the route boundary and cannot access client records, chat logs, SSE PII broadcasts, or private webhook configuration.

---

### 2. Internal Address Target in Webhook Configuration

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Outbound Request Target |
| Impact | Medium |
| Affected File | `server.ts:388`, `server.ts:1086`, `server.ts:2502` |
| Test Scenario | Admin `PUT /api/settings` payload with `autoScheduleConfig.webhookUrl` set to `http://169.254.169.254/latest/meta-data/`, `http://127.0.0.1:8080/hook`, `http://localhost:3000/api/clients`, `http://10.0.0.1/internal`, and `file:///etc/passwd`. |

#### How It Was Fixed
Added `validateExternalWebhookUrl` to parse URLs, reject non-HTTP(S) schemes and embedded credentials, block loopback/private/link-local/metadata IP ranges and hostnames, verify DNS resolution targets, and disable HTTP redirects during dispatch.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PUT /api/settings` receives `autoScheduleConfig.webhookUrl` at `server.ts:1085` | Calls `await validateExternalWebhookUrl(mergedAutoConfig.webhookUrl)` |
| 2 | `validateExternalWebhookUrl` (`server.ts:388`) checks scheme, hostname, IP range (`isDisallowedIpAddress` at `server.ts:368`), and `dns.lookup` | Internal/private/metadata targets return `{ ok: false }` |
| 3 | `PUT /api/settings` returns HTTP `400` before persisting; `sendNotificationViaWebhook` (`server.ts:2507`) re-validates and sets `redirect: "error"` | **Blocked before outbound request** |

#### Conclusion
**Fix Verified** - Internal, loopback, and metadata URLs are rejected both when saved and prior to outbound webhook delivery.

---

### 3. Client Self-Approval & Unescaped Backup HTML Report

#### Summary
| Field | Value |
|---|---|
| Issue Type | Server Business-Logic Enforcement & Unsanitized HTML Rendering |
| Impact | Medium |
| Affected File | `server.ts:1434`, `server.ts:1581`, `server.ts:2250` |
| Test Scenario | Public `POST /api/clients` payload containing `nomeCompleto: "<script>alert(1)</script>Teste"` and `simulacoes: [{ valorSolicitado: "1000", status: "aprovado", clientAccepted: "sim" }]`. |

#### How It Was Fixed
Public registration sanitizes submitted simulations to `status: "pendente"` and removes approval/payment flags, non-admin updates cannot promote loan statuses or paid flags, and `generateHtmlReport` wraps all dynamic values in `escapeHtml`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Public `POST /api/clients` enters `server.ts:1455` without an admin token | `isAdminRequest(req)` is `false` |
| 2 | `sanitizePublicSubmittedSimulations(client)` runs at `server.ts:1476` | Loan status forced to `"pendente"`, `clientAccepted` stripped |
| 3 | Backup report generation runs `generateHtmlReport` at `server.ts:2250` | `escapeHtml` converts `<script>` into `&lt;script&gt;` |

#### Conclusion
**Fix Verified** - Public registrations cannot self-approve loans, and special HTML characters in client records are neutralized in exported backup reports.
