# End-to-End Project Audit

**Project:** School Management Dashboard  
**Audit date:** 2026-12-12  
**Scope:** Frontend, App Router pages, server actions, API routes, authentication, authorization, Prisma/MongoDB data model, uploads, testing, build, dependencies, and deployment readiness

## 1. Executive Summary

The project is a full-stack Next.js school management dashboard for admins, teachers, students, and parents. It includes authentication, role-based dashboards, CRUD pages, attendance, calendar/schedule management, results, approvals, announcements, private messaging, uploads, and reporting.

The application is functional and a production build currently completes successfully. However, it is not yet audit-ready for a sensitive school environment.

### Main conclusions

- **High-priority security:** Several list pages overwrite role-scoped Prisma filters with user-supplied query parameters.
- **High-priority operations:** Dependency audit reports 21 production vulnerabilities, including 2 critical.
- **Moderate documentation risk:** README instructions still describe Next.js 14, while the project now uses Next.js 15.5.29.
- **Moderate testing risk:** Automated test coverage is minimal and no browser/E2E test suite is configured.
- **Moderate configuration risk:** MongoDB/Prisma setup documentation uses migration commands that are not appropriate for Prisma with MongoDB.
- **Medium reliability risk:** Several server components use direct session checks without a consistent authorization helper, and some API handlers expose internal error details.

## 2. Technology and Architecture

| Area | Implementation |
|---|---|
| Framework | Next.js App Router, Next 15.5.29 |
| Language | TypeScript, React 18 |
| Styling | Tailwind CSS |
| UI | Radix/Shadcn-style components |
| Authentication | NextAuth credentials provider with JWT sessions |
| Data | Prisma 6.19.3 client with MongoDB |
| Password hashing | Argon2/bcrypt support through project utilities |
| Forms | React Hook Form and Zod |
| Charts | Recharts |
| Calendar | React Big Calendar and React Calendar |
| State/UI support | Redux Toolkit, Sonner, Next Themes |

### Main application areas

- Role dashboards: admin, teacher, student, and parent
- Users: admins, teachers, students, and parents
- Academic: subjects, classes, lessons, exams, assignments, attendance, and results
- Planning: events, announcements, and calendars
- Communication: private messages
- Account management: approvals and profile settings
- Analytics: attendance and result/performance components

## 3. Verification Status

The following checks were performed during the audit:

| Check | Result |
|---|---|
| Production build | Passed |
| Prisma client generation | Passed |
| Static route generation | Passed: 26 pages |
| Security review | Completed |
| Code-review follow-up | Completed |
| Automated test suite | Not configured beyond Node test cases |
| Production dependency audit | 21 findings: 9 moderate, 10 high, 2 critical |
| CI/CD workflows | None found |
| Docker configuration | None found |

The production build emits Tailwind CSS lint warnings but does not fail.

## 4. Security Findings

| # | Severity | Area | Evidence | Risk | Remediation |
|---|---|---|---|---|---|
| 1 | High | Cross-role filtering | Student/parent authorization is set, then query parameters replace Prisma fields in list pages | An authenticated student or parent may retrieve records outside their class scope | Intersect authorization constraints with filters using Prisma `AND`; never overwrite role scope |
| 2 | High | Dependency vulnerabilities | `npm audit --omit=dev` | Supply-chain and runtime exposure | Upgrade affected direct/transitive dependencies and re-run audit |
| 3 | Medium | Result authorization | [result detail page](src/app/(dashboard)/list/results/[id]/page.tsx) | Prevents unauthorized teacher result access | Teacher check compares the result lesson teacher with the current session; keep an explicit no-session rejection |
| 4 | Medium | API error disclosure | [approval route](src/app/api/auth/approval/route.ts), [logout route](src/app/api/auth/logout/route.ts) | Internal database or verification errors may be sent to clients | Return generic errors and log details only on the server |
| 5 | Medium | CORS policy | [cors utility](src/lib/cors.ts) | Wildcard origins permit cross-origin browser requests where deployed | Restrict allowed origins and avoid permissive wildcard configuration |
| 6 | Medium | Legacy logout/auth implementation | [logout route](src/app/api/auth/logout/route.ts) | Uses standalone JWT/cookies separate from NextAuth | Consolidate logout and sessions under the active NextAuth/JWT strategy |
| 7 | Low | Upload trust boundary | [server actions](src/app/actions/actions.ts) | Filename sanitization and image type checks are incomplete defenses | Re-encode/validate content, limit dimensions, preserve allowlisted formats, and preferably use object storage |
| 8 | Low | Session fallback | [access control utility](src/lib/access-control.ts), [session utility](src/lib/session-utils.ts) | Some helpers default to a role or null rather than deny by default | Centralize unauthenticated checks and require explicit authorization |

### 4.1 Cross-role filter overwrite

The security review identified filter replacement in these areas:

- [lessons page](src/app/(dashboard)/list/lessons/page.tsx): role scope is assigned to `query.classId`, then `classId` query parameters replace it.
- [assignments page](src/app/(dashboard)/list/assignments/page.tsx): role scope is assigned to `query.lesson`, then teacher/class/search parameters replace it.
- [events page](src/app/(dashboard)/list/events/page.tsx): role scope can be replaced by event filters.
- [announcements page](src/app/(dashboard)/list/announcements/page.tsx): role scope can be replaced by class filters.
- [teachers page](src/app/(dashboard)/list/teachers/page.tsx): teacher/subject/class filters can bypass intended parent or student scope.

The pattern is the same: authorization scope should be combined with filters rather than mutated by the filtering UI.

### 4.2 Authentication and sessions

The credentials provider:

- Loads all matching candidates when no user type is supplied.
- Requires exactly one password match.
- Requires an approved `ACCEPTED` status.
- Uses JWT session strategy.
- Supports a demo login that is disabled unless `NEXT_PUBLIC_ENABLE_DEMO_LOGIN="true"`.

Demo accounts are defined in [auth options](src/app/api/auth/[...nextauth]/option.ts). Their passwords should never be enabled in production.

### 4.3 Middleware

[middleware](src/middleware.ts) performs route-level role checks:

- `/admin/*`: admin
- `/student/*`: student
- `/teacher/*`: teacher
- `/parent/*`: parent
- `/list/*`: route-specific role allowlists

Middleware is useful UX enforcement, but server actions and data queries also need independent authorization. Middleware protects paths, not every database operation.

### 4.4 API routes

The API surface is small:

- [NextAuth handler](src/app/api/auth/[...nextauth]/route.ts)
- [approval API](src/app/api/auth/approval/route.ts)
- [legacy logout API](src/app/api/auth/logout/route.ts)
- [session API](src/app/api/session/route.ts)
- [health API](src/app/api/health/route.ts)

The approval API correctly rejects unauthenticated users and non-admin users. It should replace dynamic Prisma model access with an explicit role-to-model switch and validate role/action enums more strictly.

The health endpoint deliberately returns database connectivity details. It is suitable for infrastructure monitoring, but should not expose deployment-level details publicly.

### 4.5 Upload security

Profile upload logic in [server actions](src/app/actions/actions.ts):

- Requires admin role.
- Checks `image/*` MIME type.
- Limits the file to 5 MB.
- Sanitizes the filename.
- Writes into `public/uploads`.

Recommended improvements:

- Validate actual file signatures.
- Normalize or re-encode images.
- Prevent SVG and executable polyglot uploads.
- Generate opaque server filenames.
- Move uploads out of the application filesystem for scaling.
- Use object storage and signed URLs for production.

## 5. Data Model Audit

The Prisma schema uses MongoDB with Prisma. Model coverage includes users, classes, subjects, lessons, exams, assignments, results, attendance, events, announcements, messages, and calendar locking.

### Data integrity observations

| Area | Observation | Risk |
|---|---|---|
| Result records | `examId`, `assignmentId`, and `studentId` are optional | A result can be detached from required entities |
| Result uniqueness | No compound unique constraint | Duplicate result records may be created |
| Score limits | No database constraints on `score` and `maxScore` | Invalid or division-by-zero values may enter |
| Lesson references | Some optional subject references | Scheduling/reporting records may be incomplete |
| Password fields | Password hashes are stored directly in role models | Requires proper hashing and rotation controls |
| Refresh tokens | Several models include refresh-token fields | Verify whether inactive legacy auth is still using them |
| Approval enum | Approval status is represented as an enum | Ensure all account types consistently enforce `ACCEPTED` |
| Calendar locking | `CalendarWriteLock` exists | Verify transaction-level behavior under concurrent writes |

Review [Prisma schema](prisma/schema.prisma) before adding constraints, because MongoDB and schema migration behavior differ from relational providers.

## 6. Authorization Model

The authorization model is role-based:

- Admin: broad CRUD and approval access
- Teacher: lesson, class, exam, assignment, attendance, and result operations
- Student: own result, class, attendance, and dashboard access
- Parent: own children's records and related class information

Server actions in [actions.ts](src/app/actions/actions.ts) are a strong point: many mutations now call `requireServerRole` and enforce teacher ownership for lessons and related entities.

Remaining gaps are mainly list-page filter composition and legacy pages outside the main active routes.

## 7. Data Access and Server Actions

### Strengths

- Server actions use centralized role checks.
- Calendar validation is separated into [calendar-validation.ts](src/lib/calendar-validation.ts).
- Access-control helpers exist for reuse.
- Many Prisma queries use role-derived filters.
- Result and teacher detail pages no longer default unauthenticated users to admin behavior.

### Weaknesses

- Duplicate session utilities and role checks increase maintenance risk.
- Some functions silently return empty arrays or unauthorized responses rather than consistently returning typed errors.
- `getCurrentRole` is deprecated and can default to admin; it should be removed once no longer used.
- Dynamic filters are constructed from raw route parameters in several pages.
- Write operations that rely only on UI state may drift from database authorization.
- Pagination and sorting are implemented inconsistently across list pages.

## 8. Frontend and UX

The application provides:

- Responsive dashboard layouts
- Tables and filters
- Pagination
- Role-specific navigation
- Charts and analytics
- Calendar views
- Form modals
- Dark-mode support
- Sonner toast feedback

### UX observations

- Authentication and approval flows provide useful feedback, but some errors are generic.
- Loading, empty, and error states are inconsistent across pages.
- Several backup pages remain in source and may confuse maintenance and automated analysis.
- Tailwind lint warnings remain after a successful build.
- Some components contain duplicated data-fetching and role-filter logic.
- Accessibility should be reviewed for dialogs, table navigation, image alt text, keyboard behavior, and form labels.

## 9. Testing and Quality

### Existing testing

One Node test file exists:

- [calendar-validation.test.ts](src/lib/calendar-validation.test.ts)

It covers calendar day/time parsing, lesson duration, and recurring event overlap behavior.

### Missing test coverage

- Authentication success/failure and approval enforcement
- JWT/session role tampering
- Middleware route authorization
- Server action authorization
- Cross-role filter bypasses
- CRUD validation
- Teacher ownership
- Parent/student result isolation
- Upload content and size enforcement
- Messaging recipient authorization
- Pagination and sorting
- API route status codes and CORS
- Browser/E2E workflows
- Database seed/reset behavior
- Concurrent calendar writes

No test script is configured in [package.json](package.json).

## 10. Dependency Audit

`npm audit --omit=dev` reports:

- 9 moderate vulnerabilities
- 10 high vulnerabilities
- 2 critical vulnerabilities
- 21 total

Reported packages include `@hono/node-server`, `@prisma/config`, `@shadcn/ui`, `@ts-morph/common`, `body-parser`, `cross-spawn`, `deepmerge-ts`, `effect`, `fast-uri`, `follow-redirects`, `hono`, `minimatch`, `mongodb`, `next`, `postcss`, `prisma`, `qs`, `shadcn`, `ts-morph`, `zod`, and related transitive packages.

The direct Next.js upgrade to 15.5.29 was an improvement, but dependency cleanup remains incomplete.

## 11. Build and Deployment

### Build status

The production build succeeds with Next.js 15.5.29 and Prisma 6.19.3.

Known build notes:

- Next.js detected an outer workspace lockfile and warns that tracing root selection may be incorrect.
- The build emits Tailwind CSS lint warnings.
- The Next app is fully dynamic for most dashboard routes.
- 26 static/dynamic pages generate successfully.

### Deployment gaps

- No CI workflow
- No Docker configuration
- No deployment manifests
- No backup and restore procedure
- No database migration strategy
- No secrets-management documentation
- No observability or application telemetry
- No Sentry/error reporting configuration
- No rate limiting for credential login
- No security headers configuration
- No CSP configuration outside Next Image SVG policy
- No explicit production cache policy review

## 12. Documentation and Repository Health

Documentation issues identified:

- [README](README.md) says Next.js 14, while dependencies use Next.js 15.
- README documents `npx prisma migrate dev`, which is not the normal schema workflow for MongoDB.
- README documents scripts that are missing from [package.json](package.json):
  - `format`
  - `prisma:generate`
  - `prisma:migrate`
- No LICENSE file is present despite a README license section.
- Placeholder GitHub clone URL remains.
- Husky is mentioned but no Husky configuration was found.
- `node init` runs as part of development/build scripts and must be understood and reviewed for deterministic setup behavior.

## 13. Remediation Plan

### Immediate

1. Fix every role-scoped list filter so authorization cannot be overwritten.
2. Upgrade or replace dependencies with audit findings.
3. Remove demo credentials and secrets from production.
4. Rotate any secrets that may have existed in `.env`, `.env.local`, logs, or source history.
5. Replace generic API error responses with server-only logging.
6. Validate and constrain upload content.
7. Restrict CORS origins.
8. Consolidate NextAuth and legacy JWT/logout flows.

### Short term

1. Add authorization tests for every role and resource.
2. Add server action tests.
3. Add NextAuth and middleware tests.
4. Add an E2E suite for login, dashboard, CRUD, approval, messaging, and uploads.
5. Add database constraint tests for results and attendance.
6. Update README and setup scripts.
7. Add CI for install, test, lint, build, audit, and Prisma generation.
8. Document backup, restore, and incident procedures.

### Medium term

1. Move uploads to object storage.
2. Add structured logging and telemetry.
3. Add security headers and CSP.
4. Add rate limiting and login abuse monitoring.
5. Add database indexes and query performance monitoring.
6. Remove obsolete backup pages and duplicate session utilities.
7. Add accessibility and browser automation checks.
8. Establish release and database change processes.

## 14. Final Recommendation

The project should be considered **not production-ready for a real school deployment** until the high-priority authorization filter and dependency findings are resolved.

After those fixes, it can move toward production with staged remediation:

1. Security fixes and dependency upgrades
2. Test and CI coverage
3. Deployment hardening
4. Operational monitoring and backup/recovery

The current codebase is suitable for continued development and can support a staged production launch once role isolation and dependency risk are verified.
