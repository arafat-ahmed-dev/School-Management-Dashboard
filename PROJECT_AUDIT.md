# End-to-End Project Audit

**Project:** School Management Dashboard  
**Audit date:** 2026-12-12  
**Scope:** Frontend, App Router, server actions, API routes, authentication, authorization, Prisma/MongoDB, uploads, testing, dependencies, CI, build, and deployment readiness

## Executive Summary

The project is a full-stack Next.js school management dashboard supporting admins, teachers, students, and parents. It includes role dashboards, users, subjects, classes, lessons, exams, assignments, attendance, results, events, announcements, messages, approvals, profile settings, and analytics.

The implementation is substantially hardened since the initial audit. Role-scoped list queries, demo authentication, upload handling, API error responses, CORS, health exposure, Zod compatibility, lint configuration, and CI setup were addressed.

The application is functional and passes build, lint, and focused tests. It is still not ready for an unrestricted public school deployment until external object storage, broader authorization/E2E tests, database constraints, rate limiting, secrets rotation, monitoring, backup procedures, and the remaining Prisma advisory are resolved.

## Remediation Status

| Area | Initial Status | Current Status |
|---|---|---|
| List-page role filtering | Broken by query parameter overwrite | Fixed with immutable `AND` authorization/filter constraints |
| Student and parent lists | Teachers could receive broad scope | Fixed with teacher-access constraints |
| Empty class/subject scopes | Could become unscoped | Fixed with deny-all constraints |
| Result detail/list access | Teacher access gaps | Fixed with server role checks and teacher lesson scope |
| Demo credentials | Embedded credentials and quick login | Removed from authentication UI and provider |
| Seed credentials | Known or random undisclosed passwords | Requires `SEED_PASSWORD`; production seeding disabled |
| Profile uploads | MIME-only checks and original filenames | Sharp re-encoding, allowlisted formats, resizing, generated filenames |
| API error disclosure | Internal errors exposed in response bodies | Removed |
| Legacy logout | Separate JWT/logout implementation | Route removed; UI uses NextAuth `signOut` |
| CORS | Wildcard origin policy | Same-origin or explicit `ALLOWED_ORIGINS` |
| Health endpoint | Public database details | Details removed; optional bearer-token protection |
| Security headers | No explicit application headers | Added baseline headers |
| Zod schemas | Zod 3 options incompatible with Zod 4 | Updated |
| ESLint | Missing `standard` config dependency | Removed incompatible extension |
| Test script | No package test script | Added |
| CI | No workflow | GitHub Actions workflow added |
| Dependency audit | 21 findings including 2 critical | 4 high Prisma CLI findings remain |

## Technology Stack

| Area | Implementation |
|---|---|
| Framework | Next.js 15.5.29 App Router |
| Language | TypeScript |
| UI | React 18, Tailwind CSS, Radix/Shadcn-style components |
| Authentication | NextAuth credentials provider, JWT sessions |
| Database | MongoDB through Prisma 6.19.3 |
| Passwords | Argon2/bcrypt-compatible project utilities |
| Forms | React Hook Form, Zod |
| Charts | Recharts |
| Calendar | React Big Calendar, React Calendar |
| Upload processing | Sharp |
| State/UI | Redux Toolkit, Sonner, Next Themes |

## Verification Results

| Check | Result |
|---|---|
| Production build | Passed |
| Prisma client generation | Passed |
| Static/dynamic page generation | Passed |
| `npm run lint` | Passed |
| `npm test` | 3 tests passed |
| Production dependency audit | 4 high findings remain |
| CI workflow | Present at `.github/workflows/ci.yml` |
| Docker configuration | Not present |

## Architecture

### Application Areas

- Role dashboards: admin, teacher, student, and parent
- Account models: admin, teacher, student, and parent
- Academic models: subject, class, grade, lesson, exam, assignment, result, and attendance
- Communication: private messages
- Planning: events and announcements
- Operations: approvals and profile settings
- Reporting: attendance, result, and performance analytics

### Authentication Flow

- Credentials are verified by the NextAuth Credentials provider.
- Passwords are verified by the project hash utility.
- Sessions use JWT strategy.
- Approved accounts must have `approved === "ACCEPTED"`.
- Session role and user ID are available to server components and server actions.
- The middleware applies route-level role allowlists.
- Server actions apply independent role and resource ownership checks.

## Authorization Audit

### Resolved

Authorization scopes now remain separate from user-supplied filters in:

- Lessons
- Assignments
- Events
- Announcements
- Teachers
- Students
- Parents
- Classes
- Subjects
- Results

Student and parent routes deny access when no class or child scope is available instead of returning all records.

Teacher list scope is limited to supervised or taught classes. Parent list scope is limited to parents of students in teacher-accessible classes.

### Remaining Review

The following areas need integration tests rather than source-only review:

- JWT role changes after account approval or reassignment
- Teacher reassignment ownership
- Parent-child relationship changes
- Middleware and server-action consistency
- Direct API and server-action requests
- Cross-role filter combinations
- Backward-compatible backup pages

## Security Findings

### Resolved Findings

| Finding | Resolution |
|---|---|
| Query filters could overwrite role scope | Replaced mutations with immutable `AND` filter arrays |
| Missing teacher/student/parent scopes | Added explicit role checks and deny-all fallbacks |
| Demo credential bypass | Removed demo provider logic and demo UI |
| Hard-coded seed credentials | Replaced with required `SEED_PASSWORD` |
| Direct upload of original image bytes | Sharp re-encoding and opaque filenames |
| Wildcard CORS | Same-origin or configured origin allowlist |
| Internal API errors | Generic client responses |
| Legacy JWT logout route | Removed unused route |
| Public health database details | Removed details and added optional bearer authentication |
| Zod 3 API incompatibility | Updated enum schemas for Zod 4 |
| ESLint config failure | Removed missing `standard` extension |
| Missing CI and test scripts | Added scripts and workflow |

### Residual Security Risks

| Severity | Area | Risk | Required Action |
|---|---|---|---|
| High | Dependency advisories | 4 Prisma CLI transitive high findings | Upgrade only when Prisma MongoDB support can safely be used, or formally risk-accept |
| High | Public uploads | Files remain under `public/uploads` and are not externally isolated | Use object storage and signed URLs |
| Medium | Credential abuse | No application-level login rate limiting | Add rate limiting and abuse monitoring |
| Medium | Test coverage | No auth, server-action, or browser authorization tests | Add integration and E2E tests |
| Medium | Secrets | `.env*` files may exist locally or in deployment history | Rotate secrets and verify repository history |
| Medium | Security headers | Baseline headers exist but CSP needs a complete policy | Add strict CSP and verify third-party scripts |
| Medium | API model access | Approval API uses dynamic Prisma model lookup | Replace with explicit role switches and narrow selects |
| Medium | Health exposure | Optional protection depends on deployment setting | Require `HEALTH_CHECK_TOKEN` in production |
| Low | Session utilities | Multiple session helpers use different defaults | Consolidate around `requireServerRole` |
| Low | Legacy backup pages | Backup pages and route variants remain in source | Remove obsolete code once behavior is verified |

## Upload Security

Profile upload handling currently:

- Requires an admin session.
- Checks for a 5 MB maximum.
- Validates the decoded Sharp image format.
- Allows JPEG, PNG, and WebP input.
- Rotates and resizes images.
- Re-encodes output as WebP.
- Generates a server-side UUID filename.
- Writes to `public/uploads`.

Recommended production changes:

- Store files in object storage.
- Enforce MIME and image-signature validation at the storage boundary.
- Generate signed URLs or CDN URLs.
- Add upload quotas and malware scanning.
- Remove unreferenced files through lifecycle policies.

## API and CORS

The approval API rejects unauthenticated users and non-admin users. It now validates action and role enums and avoids returning database error details.

CORS behavior allows same-origin requests or origins configured in `ALLOWED_ORIGINS`.

For production:

- Set `ALLOWED_ORIGINS` explicitly.
- Reject unknown origins.
- Add CSRF protection appropriate to credential-bearing mutations.
- Replace dynamic Prisma model indexing with explicit model switches.
- Return only public account fields or success identifiers.

## Data Model Audit

[Prisma schema](prisma/schema.prisma) uses MongoDB and includes users, classes, subjects, lessons, exams, assignments, results, attendance, events, announcements, messages, and calendar locking.

### Integrity Risks

| Area | Risk | Recommendation |
|---|---|---|
| Result entities | Exam, assignment, and student references are optional | Require exactly one assessment and a student |
| Result uniqueness | No compound uniqueness | Add application-level duplicate prevention and schema validation |
| Scores | No database constraint for score range | Validate at every mutation and audit existing data |
| Password fields | Passwords are role-model fields | Keep hashes only and rotate demo/sample credentials |
| Refresh tokens | Legacy fields remain | Remove fields or migration paths once legacy auth is confirmed unused |
| Calendar lock | Concurrent lock behavior requires validation | Add concurrency tests |
| Data migrations | MongoDB and Prisma workflow differs from relational databases | Document `db push`/seed/backup procedures |

## Testing and Quality

### Existing

- [calendar-validation.test.ts](src/lib/calendar-validation.test.ts)
- Package `test` script
- GitHub Actions workflow

The existing tests cover strict day/time parsing, lesson duration, and half-open recurring event overlap.

### Required Coverage

- Authentication success and failure
- Account approval enforcement
- Session role tampering
- Middleware route roles
- Server-action role checks
- Cross-role list filter combinations
- Student, parent, teacher, and admin data isolation
- Upload MIME/signature and size enforcement
- Private messaging recipients
- CRUD validation
- Pagination and sorting
- CORS and API status codes
- Database seed/reset behavior
- Concurrent calendar writes
- Browser login/dashboard/CRUD workflows

## Dependency Audit

`npm audit --omit=dev` reports 4 high findings:

- `@prisma/config`
- `deepmerge-ts`
- `effect`
- `prisma`

All 4 are in the Prisma 6 CLI dependency chain. Prisma 7 provides a fix path but Prisma 7 currently does not provide supported MongoDB integration for this project. Do not upgrade until MongoDB support is verified in the target release.

Before upgrading:

1. Back up the database.
2. Test Prisma generation.
3. Test every MongoDB CRUD surface.
4. Test seed behavior.
5. Verify production connection configuration.
6. Re-run build, tests, lint, and audit.

## Build and CI

### Build

- `npm run build`: passed
- `npm run lint`: passed
- `npm test`: passed
- Prisma generation: passed

The build may warn about multiple workspace lockfiles and tracing root selection.

### CI

The workflow runs:

- Dependency installation
- Tests
- Lint
- Production build

CI should later add dependency audit and a database-backed integration stage.

## Deployment Readiness

### Before Public Deployment

1. Rotate `DATABASE_URL`, `NEXTAUTH_SECRET`, and all external credentials.
2. Set explicit `ALLOWED_ORIGINS`.
3. Set `HEALTH_CHECK_TOKEN` and use the health route only through infrastructure.
4. Remove or prevent demo records and set a strong `SEED_PASSWORD`.
5. Back up and restore MongoDB regularly.
6. Enable structured logging and monitoring.
7. Add login rate limiting and alerting.
8. Add a strict CSP.
9. Move uploads to object storage.
10. Complete authorization and E2E test coverage.

### Operational Requirements

- Database backup and restore drill
- Incident and secret rotation process
- Dependency update and audit cadence
- Application and database monitoring
- Error-reporting and log retention policy
- Release rollback procedure
- Environment variable inventory
- Access and retention policy for school records

## Documentation and Repository Health

The README should be kept synchronized with:

- Next.js 15
- Node 24 requirements
- MongoDB/Prisma setup
- `SEED_PASSWORD`
- `HEALTH_CHECK_TOKEN`
- `ALLOWED_ORIGINS`
- `npm test`
- `npm run lint`
- `npm run build`

Obsolete backup pages and legacy logout code should be removed once behavior is confirmed. Documentation and package scripts should remain source-controlled.

## Remediation Plan

### Immediate

1. Resolve or risk-accept the Prisma advisory chain.
2. Complete authorization E2E tests.
3. Add login rate limiting.
4. Rotate deployed secrets.
5. Restrict health and monitoring access.

### Short Term

1. Move uploads to object storage.
2. Add database constraint tests.
3. Replace dynamic approval model access.
4. Add server-action integration tests.
5. Add API and CORS tests.
6. Add browser workflows.
7. Remove obsolete backup pages.
8. Add audit results to CI.

### Medium Term

1. Add structured monitoring and alerting.
2. Add CSP and security header tests.
3. Add database backup automation.
4. Add cache and performance monitoring.
5. Add accessibility automation.
6. Add dependency update automation.
7. Document incident response and record retention.

## Final Recommendation

The remediated codebase is suitable for continued development and controlled staging. It is not yet approved for unrestricted production use by a real school.

Production approval should require:

1. A resolved or formally accepted dependency risk.
2. Passing authorization, upload, API, and browser tests.
3. Protected secrets and monitoring.
4. Backup and restore validation.
5. Object storage for uploads.
6. Production environment hardening and reviewed CSP.
