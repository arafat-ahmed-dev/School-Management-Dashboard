# Financial Module Master Audit

**Project:** School Management Dashboard  
**Audit date:** 2026-12-12  
**Scope:** Proposed financial management module and existing implementation only  
**Status:** AUDIT AND DOCUMENTATION ONLY — no financial module, Prisma migration, or application implementation was created

---

## 1. Executive Summary

The repository is a Next.js App Router school management application using TypeScript, Prisma, and MongoDB. It includes role dashboards, approved user management, classes, subjects, lessons, exams, assignments, results, attendance, events, announcements, private messages, and profile settings.

### VERIFIED CURRENT STATE

- The application has admin, teacher, student, and parent roles.
- Authentication uses NextAuth credentials and JWT sessions.
- Server-side authorization exists in middleware, a shared server role helper, and many server actions.
- Students are linked to an optional parent and optional class.
- Parents are linked to one or more students.
- Classes are linked to grades, supervisors, subjects, and lessons.
- Messages and announcements can support basic in-app notifications.
- Profile image uploads exist and now re-encode JPEG, PNG, and WebP files with Sharp.
- The project has server transactions for some result and calendar operations.
- The existing test infrastructure is limited to a Node test file for calendar validation.
- The project has CSV export and browser print support in schedule UI.

### NOT IMPLEMENTED

No verified implementation was found for:

- Fee categories or fee structures
- Academic-year billing
- Student fees or invoices
- Invoice items or invoice snapshots
- Payments or payment allocations
- Cash, bKash, Nagad, or bank transaction management
- Payment receipts or PDF receipt generation
- Expense categories or expenses
- Discounts, waivers, fines, or refunds
- Financial reports or financial exports
- Financial notifications
- Finance staff role or finance permissions
- Financial audit logs
- A school settings model
- An academic-year or section model

Repository-wide searches found no fee, invoice, payment, expense, receipt, financial, or accounting models or feature entry points.

### IDENTIFIED HIGH-RISK ARCHITECTURE GAPS

- Financial operations would need a precision-safe money representation.
- MongoDB/Prisma requires explicit application-level duplicate and concurrency controls.
- The existing role system has no authorized finance-staff role.
- Student and parent financial isolation must be enforced by server queries, not navigation visibility.
- The existing notification mechanism uses local browser state for announcement read status.
- Existing settings preferences are UI state and are not evidenced as persisted server settings.
- No PDF or Excel export package is currently verified.

---

## 2. Audit Scope and Methodology

The audit inspected actual repository files, source searches, and package/configuration evidence.

### Method

1. Inspected the complete Prisma schema and data relationships.
2. Inspected authentication, middleware, role helpers, and server actions.
3. Inspected dashboard layout, sidebar, tables, forms, dialogs, filters, and notifications.
4. Inspected upload and export implementations.
5. Searched the repository for financial models and behavior.
6. Inspected existing transaction patterns and duplicate-submission protections.
7. Inspected testing and CI configuration.

### Classification

- `VERIFIED`: Supported by inspected source.
- `NOT IMPLEMENTED`: No repository implementation found.
- `PARTIALLY IMPLEMENTED`: Some reusable behavior exists but it is incomplete for financial use.
- `NOT VERIFIED`: Evidence is insufficient.
- `DECISION REQUIRED`: The project does not establish a policy.
- `PROPOSED — NOT IMPLEMENTED`: Future design only.

### Inspection Limit

Directly inspected 34 existing source/configuration files, plus targeted repository searches. Runtime database contents and deployed environment secrets were not inspected.

---

## 3. Existing Project Architecture

### 3.1 Framework and Runtime

**VERIFIED**

- Next.js 15.5.29 App Router
- React 18
- TypeScript
- Tailwind CSS
- Prisma 6.19.3
- MongoDB
- Node engine declared as 24.x
- NextAuth credentials authentication
- Zod validation
- React Hook Form
- Recharts
- React Big Calendar
- Sharp image processing

Evidence:

- [package.json](../../package.json)
- [next.config.mjs](../../next.config.mjs)
- [prisma/schema.prisma](../../prisma/schema.prisma)

### 3.2 Frontend Architecture

**VERIFIED**

The application uses App Router server components and client components:

- Dashboard layout owns the fixed sidebar, navbar, and content area.
- Role dashboards are server-rendered by `/admin`, `/teacher`, `/student`, and `/parent`.
- Data tables are reusable components.
- Forms are dynamically loaded into modal dialogs.
- Filter popovers update URL search parameters.
- Pagination updates URL page parameters.
- Loading states use Suspense and skeleton components.
- Reusable UI primitives exist under `src/components/ui`.

Evidence:

- [dashboard layout](../../src/app/(dashboard)/layout.tsx)
- [Menu](../../src/components/Menu.tsx)
- [Table](../../src/components/Table.tsx)
- [FilterPopover](../../src/components/filter.tsx)
- [Pagination](../../src/components/Pagination.tsx)
- [FormModal](../../src/components/FormModal.tsx)

### 3.3 Backend Architecture

**VERIFIED**

The main mutation pattern is a large server-action module:

- `src/app/actions/actions.ts`
- `src/app/actions/calendar-actions.ts`

API routes are used for:

- NextAuth
- Session retrieval
- Approval operations
- Health checks

There is no repository/service abstraction specific to financial data.

Evidence:

- [server actions](../../src/app/actions/actions.ts)
- [calendar server actions](../../src/app/actions/calendar-actions.ts)
- [NextAuth route](../../src/app/api/auth/[...nextauth]/route.ts)

### 3.4 Typical Request Flow

**VERIFIED**

1. A browser requests an App Router route.
2. Middleware obtains a NextAuth JWT and checks route role allowlists.
3. Server components or server actions obtain the session independently.
4. Shared role helpers authorize the operation.
5. Prisma queries or transactions read/write MongoDB.
6. The UI revalidates or refreshes the route.

This means middleware does not by itself provide financial security. Every financial server action and route must verify:

- Authentication
- Financial role
- Student/parent ownership
- Resource ownership or scope
- Idempotency
- Input validity

---

## 4. Existing Financial Functionality Audit

| Financial Capability | State | Evidence |
|---|---|---|
| Fee categories | NOT IMPLEMENTED | No Prisma model or route/action found |
| Fee structures | NOT IMPLEMENTED | No Prisma model or route/action found |
| Academic-year billing | NOT IMPLEMENTED | No academic-year model found |
| Student invoices | NOT IMPLEMENTED | No invoice model or UI |
| Invoice items | NOT IMPLEMENTED | No invoice-item model or UI |
| Discounts/waivers | NOT IMPLEMENTED | No model or action found |
| Late fees | NOT IMPLEMENTED | No model or calculation found |
| Payment collection | NOT IMPLEMENTED | No payment model or action found |
| Cash/bkash/Nagad/bank | NOT IMPLEMENTED | No enum or payment-method model found |
| Payment receipts | NOT IMPLEMENTED | No receipt model or PDF utility found |
| Payment reversal | NOT IMPLEMENTED | No reversal model or action found |
| Expenses | NOT IMPLEMENTED | No expense model or UI |
| Financial reports | NOT IMPLEMENTED | Existing charts are academic/attendance focused |
| CSV/PDF/Excel exports | PARTIALLY IMPLEMENTED | Browser CSV and print exist; PDF/Excel libraries absent |
| Financial notifications | NOT IMPLEMENTED | Existing notification system is announcements/messages only |
| Financial permissions | NOT IMPLEMENTED | No finance role or finance permission model |
| Financial audit logs | NOT IMPLEMENTED | No audit-log model or general audit subsystem found |

### Existing Reusable Behavior

- Class and parent/student ownership relationships can help scope financial records.
- Server transactions provide a precedent for atomic operations.
- Duplicate checks and idempotency submission patterns exist in result and message actions.
- The table/filter/pagination/modal patterns can be reused for financial pages.
- The notification component can be reused as UI infrastructure, but the read-state model is not suitable as a financial event ledger.
- CSV export and print behavior can be reused or replaced for future reports and receipts.

---

## 5. Existing Database Structure

### 5.1 User and Ownership Models

**VERIFIED**

| Model | Important Fields | Relationships |
|---|---|---|
| `Admin` | ID, name, username, password, email, phone, approval, createdAt | Standalone |
| `Teacher` | ID, identity, subjects, lessons, classes, approval | Teaches lessons and supervises classes |
| `Student` | ID, identity, parentId, gradeId, classId, approval | Belongs to optional parent and optional class |
| `Parent` | ID, identity, students, approval | Owns linked student records |

Evidence: [Prisma schema lines 9-75](../../prisma/schema.prisma)

Important concern:

- `Student.classId` is optional.
- `Student.parentId` is optional.
- There is no enrollment model to preserve historical class and academic-year placement.
- Financial invoices should not depend only on current `Student.classId`, because class changes will affect historical fees.

### 5.2 Academic Models

**VERIFIED**

| Model | Purpose |
|---|---|
| `Grade` | Grade level shared by students and classes |
| `Class` | Named class, grade, capacity, supervisor, subjects, students |
| `Subject` | Subject data and teacher/class relationships |
| `Lesson` | Subject/class/teacher schedule |
| `Exam` | Exam schedule and lesson relationship |
| `Assignment` | Assignment schedule and lesson relationship |
| `Result` | Student exam/assignment score |
| `Attendance` | Student lesson attendance |

Evidence: [Prisma schema lines 88-198](../../prisma/schema.prisma)

Missing:

- `AcademicYear`
- Section model
- Class enrollment/section enrollment
- Billing period model
- Effective date ranges

### 5.3 Administrative Models

**VERIFIED**

| Model | Purpose |
|---|---|
| `Event` | Optional class event or all-class event |
| `Announcement` | Optional class announcement or all-class announcement |
| `Message` | Private role-addressed message |
| `CalendarWriteLock` | MongoDB lock-document precedent |

Evidence: [Prisma schema lines 204-230](../../prisma/schema.prisma)

No existing financial audit, invoice, expense, or notification record model exists.

### 5.4 Existing Enums

**VERIFIED**

- `BloodType`
- `Day`
- `UserSex`
- `ParentType`
- `Approve`
- `StudentStream`
- `ExamType`
- `MessageRole`

No finance-specific enum is present.

### 5.5 Constraints and Indexes

**VERIFIED**

Existing notable constraints:

- Many username, email, subject code, class name, and grade level fields are unique.
- The message model has sender and recipient indexes.
- The schema has no payment, invoice, expense, audit, or receipt indexes.
- The MongoDB schema does not define an academic-year or financial uniqueness strategy.

MongoDB-specific concern:

- MongoDB does not provide relational foreign-key enforcement.
- Prisma relations and application validation must protect referential integrity.
- Unique and compound uniqueness require explicit application and database-level consideration.
- MongoDB transactions require a replica set or compatible Atlas topology.
- Concurrent updates should use transactions, lock records, conditional updates, or idempotency keys.

---

## 6. Existing Backend and API Patterns

### 6.1 Shared Authorization

**VERIFIED**

`requireServerRole(allowedRoles)`:

- Gets the NextAuth server session.
- Rejects unauthenticated users.
- Rejects unallowed roles.
- Returns authenticated user ID and role.

Evidence: [access-control.ts](../../src/lib/access-control.ts)

For financial implementation:

- Add or use a finance permission helper.
- Do not rely on UI role checks.
- Check ownership for every invoice, payment, expense, and report.
- Separate `admin`, `finance`, `teacher`, `student`, and `parent` permissions after a policy decision.

### 6.2 Server-Action Data Helpers

**VERIFIED**

The server action module contains reusable access helpers:

- `getAccessibleClassIds`
- `getAccessibleStudentIds`
- `getAccessibleLessonIds`
- `isLessonOwner`

Evidence: [actions.ts](../../src/app/actions/actions.ts)

These patterns should be generalized for financial scopes. The existing finance implementation must not use only `getAccessibleStudentIds` without financial-state validation.

### 6.3 Transaction Patterns

**VERIFIED**

Existing result creation:

- Runs Prisma transaction.
- Validates student and exam.
- Checks teacher ownership.
- Checks class match.
- Prevents duplicate result.
- Updates exam version.
- Creates result.

Evidence: [createResult](../../src/app/actions/actions.ts)

The calendar module also:

- Uses a lock document.
- Runs a MongoDB transaction.
- Retries write conflicts.
- Validates schedule conflicts.

Evidence: [calendar-validation.ts](../../src/lib/calendar-validation.ts)

This is a suitable pattern precedent, but financial lock granularity must be more specific than the global calendar lock.

### 6.4 API Route Pattern

**VERIFIED**

API routes use NextRequest/NextResponse or Web Response. Approval routes check NextAuth session and role. CORS is centralized in `src/lib/cors.ts`.

Financial APIs or server actions should prefer:

- Zod input validation
- `requireServerRole`
- Resource ownership checks
- Prisma transactions
- Generic client errors
- Server-only logging
- Idempotency keys
- Audit log writes in the same transaction where possible

### 6.5 Validation

**VERIFIED**

Zod is used in server actions and forms. Existing examples validate:

- IDs
- Message recipients
- Password length
- Scores and maximum scores
- Calendar times

Financial validation should include:

- Positive amounts
- Precision-safe parsing
- Maximum amount policy
- Approved currency
- Valid method
- Valid invoice and allocation state
- Valid correction reason
- Valid date range

### 6.6 Pagination and Filtering

**VERIFIED**

- Tables use URL search parameters.
- Most list pages calculate `ITEM_PER_PAGE`.
- Message pagination uses cursor records.
- Filter UI updates URL parameters.

Financial pages should preserve filters in the URL and use server-side pagination and access scopes.

---

## 7. Existing Frontend and UI Patterns

### 7.1 Navigation

**VERIFIED**

The dashboard sidebar is in [Menu.tsx](../../src/components/Menu.tsx). It already groups role-visible links.

Recommended financial navigation:

- Add a `Financial Management` group for admin/authorized finance staff.
- Add a parent/student financial entry when enabled.
- Add no finance links for teachers by default.

Navigation visibility is not authorization.

### 7.2 Dashboard Layout

**VERIFIED**

The admin dashboard reuses:

- User cards
- Count chart
- Attendance chart
- Calendar
- Announcements

Evidence: [admin page](../../src/app/(dashboard)/admin/page.tsx)

Financial cards should initially use server data and existing card/chart styles rather than a new dashboard framework.

### 7.3 Tables

**VERIFIED**

The table component accepts:

- Columns
- Row renderer
- Data
- Role/action visibility

It is suitable for invoices, payments, expenses, and reports.

### 7.4 Forms and Modals

**VERIFIED**

[FormModal.tsx](../../src/components/FormModal.tsx) dynamically loads create/update/delete forms and wraps Radix dialogs.

It is suitable for future financial forms only if:

- Delete behavior is prohibited for completed financial records
- Corrections use adjustment/reversal flows
- Sensitive forms include reason fields

### 7.5 Filters and Search

**VERIFIED**

[filter.tsx](../../src/components/filter.tsx) and [TableSearch](../../src/components/TableSearch.tsx) provide reusable list controls.

Financial filters should include:

- Academic year
- Class
- Student
- Month/date range
- Invoice status
- Payment method
- Expense category
- Amount range only if required

### 7.6 Existing Export

**VERIFIED**

[ClassSchedule.tsx](../../src/components/ClassSchedule.tsx) supports CSV export and print.

No verified PDF or Excel library was found.

**NOT IMPLEMENTED**

- PDF receipt library
- PDF report generator
- Excel library
- Shared export service

---

## 8. Existing Authentication and Authorization

### 8.1 Authentication

**VERIFIED**

- Credentials provider queries role models.
- Password verification uses bcrypt with optional hash secret.
- Account approval is required.
- Session strategy is JWT.
- JWT callbacks set ID and role.

Evidence:

- [auth options](../../src/app/api/auth/[...nextauth]/option.ts)
- [password utility](../../src/lib/hash.ts)

### 8.2 Middleware

**VERIFIED**

Middleware:

- Protects root/dashboard/list paths.
- Allows role-specific route prefixes.
- Redirects unauthorized roles.
- Checks NextAuth JWT.

It does not prevent direct server-action manipulation.

### 8.3 Existing Roles

| Role | Existing Capabilities |
|---|---|
| Admin | Broad CRUD and approval access |
| Teacher | Academic and limited result/attendance access |
| Student | Own student dashboard and linked data |
| Parent | Linked children's data |

### 8.4 Missing Finance Staff

**NOT IMPLEMENTED**

The Prisma and auth role types contain no authorized finance staff role.

DECISION REQUIRED:

- Add `FINANCE`/`ACCOUNTANT` to role types and middleware.
- Keep finance staff separate from admin.
- Define finance staff permissions.
- Or introduce permission records for selected admins.

### 8.5 Financial Authorization Requirements

Future implementation must enforce:

- Admin/full finance access
- Finance staff permission-based access
- No teacher financial access by default
- Student own-record access
- Parent only linked-child access
- Server-side checks on every invoice/payment/expense/report

---

## 9. Financial Module Functional Requirements

All entries in this section are proposed requirements, not existing behavior.

### 9.1 Fee Category Management

**PROPOSED — NOT IMPLEMENTED**

- Create, edit, activate, and deactivate fee categories.
- Categories include tuition, admission, examination, registration, annual, and miscellaneous.
- Sensitive category changes require audit history.

### 9.2 Fee Structure Management

**PROPOSED — NOT IMPLEMENTED**

- Academic-year-specific structures
- Applicable class/group relationships
- Monthly, quarterly, annual, or one-time periods
- Due dates and late-fee policies
- Discounts and waivers
- Effective dates and activation state
- Historical snapshot preservation

### 9.3 Student Fee Management

**PROPOSED — NOT IMPLEMENTED**

- Generate invoices for students.
- Track total, paid, and outstanding amounts.
- Track overdue amounts.
- Show class, period, due date, status, and adjustment history.
- Apply individual charge, discount, or waiver with reasons.
- Prevent duplicate invoice generation.
- Preserve history when class or fee structure changes.

### 9.4 Payment Collection

**PROPOSED — NOT IMPLEMENTED**

- Full or partial payment.
- Cash, bKash, Nagad, bank transfer, and other methods.
- Transaction/reference number.
- Allocation to one or multiple invoices.
- Automatic balance updates.
- Unique receipt numbers.
- Print/PDF receipts.
- Duplicate submission prevention.
- Correction, reversal, or refund records instead of deletion.

### 9.5 Expense Management

**PROPOSED — NOT IMPLEMENTED**

- Expense categories.
- Staff salary, utilities, maintenance, stationery, rent, and miscellaneous expenses.
- Amount, date, category, description, method, attachment, and creator.
- Edit/cancel only by authorized users.
- Cancellation and modification history.

### 9.6 Reports

**PROPOSED — NOT IMPLEMENTED**

- Collection, outstanding, overdue, expense, net cash flow.
- Daily, monthly, and yearly summaries.
- Class/student breakdown.
- Expense category breakdown.
- Date, academic year, class, and payment-method filters.
- PDF and Excel exports.
- Reversals excluded from successful collection totals.

### 9.7 Notifications

**PROPOSED — NOT IMPLEMENTED**

- Due reminders
- Overdue alerts
- Payment confirmations
- Student/parent fee summaries
- In-app delivery initially
- SMS, WhatsApp, or email future integrations

---

## 10. Proposed Database Architecture

**PROPOSED — NOT IMPLEMENTED**

Actual Prisma schema and migrations must not be created during implementation until the decisions in Section 21 are approved.

### 10.1 Candidate Entities

| Entity | Purpose |
|---|---|
| `AcademicYear` | Defines the billing year, start, end, and active state |
| `FeeCategory` | Classifies fee lines |
| `FeeStructure` | Configures a fee assignment for a class/group/period |
| `FeeStructureItem` | Individual fee line and amount |
| `StudentFeeEnrollment` | Assigns a fee structure to a student snapshot or billing period |
| `StudentFeeAdjustment` | Individual discount, waiver, charge, or reason |
| `Invoice` | Student billing document and aggregate status |
| `InvoiceItem` | Immutable snapshot of the generated fee line |
| `Payment` | Successful or reversed financial transaction |
| `PaymentAllocation` | Amount applied from a payment to an invoice |
| `PaymentReversal` | Immutable correction/refund record |
| `ExpenseCategory` | Expense classification |
| `Expense` | Financial outflow record |
| `ExpenseAttachment` | Bill/document reference |
| `FinancialAuditLog` | Actor, action, record, before/after data, reason, timestamp |
| `FinancialNotification` | Domain event and delivery/read state |

### 10.2 Representative Pseudocode

```text
AcademicYear
  id
  name
  startDate
  endDate
  isActive
  timestamps

FeeCategory
  id
  code unique
  name
  active

FeeStructure
  id
  academicYearId
  name
  billingFrequency
  dueRule
  active
  effectiveFrom
  effectiveTo
  timestamps

FeeStructureItem
  id
  feeStructureId
  feeCategoryId
  amountMinor / Decimal
  optional class/grade/group scope
  timestamps

StudentFeeAdjustment
  id
  studentId
  invoiceId? / feeEnrollmentId?
  adjustmentType
  amountMinor / Decimal
  reason
  approvedById
  timestamps

Invoice
  id
  invoiceNumber unique
  studentId
  academicYearId
  classId snapshot
  periodStart?
  periodEnd?
  dueDate
  subtotalMinor
  discountMinor
  lateFeeMinor
  totalMinor
  paidMinor
  outstandingMinor
  status
  issueIdempotencyKey unique
  timestamps

InvoiceItem
  id
  invoiceId
  feeCategoryId snapshot
  nameSnapshot
  amountMinor snapshot
  quantity?
  timestamps

Payment
  id
  receiptNumber unique
  studentId
  amountMinor
  paymentMethod
  referenceNumber
  paidAt
  status
  idempotencyKey unique
  createdById
  timestamps

PaymentAllocation
  id
  paymentId
  invoiceId
  allocatedAmountMinor
  timestamps

PaymentReversal
  id
  paymentId
  reversedAmountMinor
  reason
  reversedById
  reversedAt

ExpenseCategory
  id
  code unique
  name
  active

Expense
  id
  categoryId
  academicYearId?
  amountMinor
  expenseDate
  paymentMethod
  description
  status
  createdById
  timestamps

FinancialAuditLog
  id
  actorId
  actorRole
  action
  entityType
  entityId
  beforeJson
  afterJson
  reason?
  createdAt
```

### 10.3 Money Representation

**DECISION REQUIRED**

Never store money in JavaScript `Number` or MongoDB floating-point fields.

Candidate approaches:

1. Prisma `Decimal` mapped to MongoDB Decimal128.
2. Integer minor units (`paisa`, cents) stored as `Long`.
3. Decimal string plus strict application parsing.

Recommended initial policy:

- Use a positive integer minor-unit field for all calculations.
- Store currency code separately.
- Validate and normalize input at the server action boundary.
- Reject values containing ambiguous precision.
- Use a central money utility for addition, subtraction, allocation, and formatting.

The final storage type should be decided by database-driver compatibility and implementation testing.

### 10.4 Required Relationships

- Fee structures reference academic years.
- Fee structure items may apply to one or more classes or student groups.
- Invoices reference students and immutable class/grade snapshots.
- Invoice items snapshot fee category names and amounts.
- Payments reference the creating actor and student.
- Allocations reference exact payments and invoices.
- Expenses reference categories and actors.
- Audit logs reference acted-on entities.

Do not reuse `Student.result` or `Attendance` as financial records.

### 10.5 Required Indexes and Unique Protections

At minimum, future models will need:

- Academic year active/date indexes
- Fee structure academic year/status/effective date indexes
- Invoice student/academic year/status/due date indexes
- Unique invoice number
- Unique issue idempotency key
- Unique payment receipt number
- Unique payment idempotency key
- Allocation payment/invoice indexes
- Expense date/category/status indexes
- Audit entity/action/createdAt indexes
- Notification recipient/type/status indexes

MongoDB unique constraints do not replace server authorization or transaction logic.

### 10.6 MongoDB Integrity Concerns

- Prisma relation integrity is application-dependent.
- MongoDB may allow orphaned relation IDs if application validation is bypassed.
- Unique indexes and idempotency keys are required.
- Financial writes must use transactions with a replica-set-compatible deployment.
- Multi-document updates must verify the affected record version or status.
- Payment balance updates must lock or serialize invoice/payment writes.
- A global lock is not enough for unrelated payments.

---

## 11. Financial Business Rules

The following are future requirements.

1. An invoice must preserve the amount and fee details existing when generated.
2. Updating a fee structure must not modify existing invoice items.
3. A student may have multiple invoices.
4. An invoice may receive multiple partial payments.
5. Outstanding amount must equal total minus successful allocations minus reversals, according to the selected accounting policy.
6. Payments must not exceed permitted invoice balance unless a separately approved overpayment policy exists.
7. Duplicate payment submissions must be prevented by idempotency key and server checks.
8. Reversed payments must not count as successful collections.
9. Corrections must produce traceable adjustments or reversals.
10. Discounts and waivers require authorized actor and reason.
11. Parents may only view linked children's financial records.
12. Students may only view their own financial records.
13. Reports must use consistent collection and reversal rules.
14. Completed invoices and payments must not be silently deleted.
15. Financial calculations must use precision-safe values.
16. Dates and due periods must use a documented timezone and academic-year policy.
17. Repeated invoice generation must not create duplicates.
18. A student leaving or changing class must not rewrite historical invoices.
19. Invoice cancellation must be separate from deletion and require authorization/reason.
20. Expense cancellation must be separate from deletion and preserve history.

### Decisions Required

- Whether overpayments are allowed.
- Whether one payment may allocate to multiple invoices.
- Whether one invoice may be paid by multiple methods.
- Whether currency is single- or multi-currency.
- Which timezone is used for due dates and reports.
- Whether academic year rolls over automatically.
- Whether sections/student groups are required in phase 1.
- Whether reversals are immediately ledger-correcting or require approval.
- Whether discounts are pre-invoice or post-invoice adjustments.

---

## 12. Proposed API Blueprint

All routes/actions in this section are `PROPOSED — NOT IMPLEMENTED`.

Server actions are preferred where they fit existing conventions. API routes may be used for receipts or exports.

### Fee Categories

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Create fee category | Admin/finance | Unique code, name, active state | Server role |
| Update fee category | Admin/finance | Valid ID, immutable code policy, reason | Server role and audit |
| Deactivate fee category | Admin/finance | No silent deletion | Server role and audit |

### Fee Structures

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Create structure | Admin/finance | Academic year, effective dates, items | Server role |
| Add/update items | Admin/finance | Precision-safe amount, category | Server role |
| Activate/deactivate | Admin/finance | Dependency and reason | Server role and audit |
| Preview student assignment | Admin/finance | Scope and academic year | Server role |

### Student Invoices

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Generate invoice | Admin/finance | Student, academic year, period, idempotency | Ownership and scope |
| List invoices | Admin/finance/student/parent | Filters and pagination | Role-owned result set |
| Get invoice | Admin/finance/student/parent | Valid ID | Student/parent relationship check |
| Adjust invoice | Admin/finance | Amount, reason, approval | Sensitive role and audit |
| Cancel invoice | Admin/finance | State, reason, no allocations | Sensitive role and audit |

### Payment Collection

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Create payment | Admin/finance | Amount, student, invoice allocation, method, reference, idempotency | Server role |
| List payment history | Admin/finance/student/parent | Filters/pagination | Owned result set |
| Get receipt | Admin/finance/student/parent | Valid receipt ID | Student/parent relationship check |
| Reverse payment | Admin/finance | Reason, amount, state | Sensitive role and audit |

### Expenses

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Create expense | Admin/finance | Amount, date, category, method | Server role |
| Update expense | Admin/finance | Reason, valid state | Server role and audit |
| Cancel expense | Admin/finance | Reason | Server role and audit |
| List/filter expenses | Admin/finance | Date/category/pagination | Server role |

### Reports

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Dashboard summary | Admin/finance | Date/academic year | Server role |
| Collection report | Admin/finance | Reversal-aware totals | Server role |
| Outstanding report | Admin/finance | Invoice status | Server role |
| Student report | Admin/finance/student/parent | Student relationship | Role-owned result set |
| Export PDF/Excel | Admin/finance | Filters and report type | Server role and audit |

### Notifications and Audit

| Operation | Allowed Roles | Validation | Authorization |
|---|---|---|---|
| Generate due/overdue events | System/admin/finance | Academic year/due date | Server-only scheduling |
| Mark notification read | Student/parent/admin/finance | Owned notification ID | Ownership |
| List financial audit log | Admin/finance | Filters/pagination | Admin/approved finance permission |

---

## 13. Proposed Frontend Blueprint

### 13.1 Navigation

Add under an admin/finance-only navigation group:

- Overview
- Fee Structures
- Student Fees
- Invoices
- Payments
- Expenses
- Reports
- Settings

Add role-specific pages:

- Student: My Fees
- Parent: Children Fees

Teachers remain excluded.

### 13.2 Overview

Purpose:

- Total collected
- Outstanding
- Overdue
- Recorded expenses
- Net recorded cash flow
- Recent payments
- Recent overdue invoices

Reuse:

- Existing dashboard card styles
- Recharts containers
- Existing loading skeletons
- Existing empty states

### 13.3 Fee Structures

Reuse:

- List page
- TableSearch
- FilterPopover
- Pagination
- FormModal
- Radix dialog
- Zod form schema

Actions:

- Create
- Edit
- Activate
- Deactivate
- Preview assignments

Destructive edits must use effective-date or audit history rather than rewriting generated data.

### 13.4 Student Fees and Invoices

Main components:

- Student search
- Academic year/class filters
- Invoice status badges
- Student balance summary
- Invoice item list
- Adjustment/waiver form
- Cancel/reversal confirmation

Student and parent views must hide unauthorized students.

### 13.5 Payments

Main components:

- Payment form
- Invoice allocation selector
- Partial payment calculator
- Method and reference fields
- Receipt preview
- Payment history table
- Reversal dialog with reason

Include:

- Double-submit prevention UI
- Pending submission state
- Server-generated receipt number
- Server-confirmed allocation result

### 13.6 Expenses

Reuse the CRUD table pattern and add:

- Category filter
- Date range
- Payment method
- Attachment list
- Cancel/adjust reason

### 13.7 Reports

Reuse:

- Recharts
- Filter UI
- Table
- Pagination
- Existing CSV/print utilities

Add:

- PDF export
- Excel export
- Reversal-aware totals

### 13.8 Loading, Empty, and Error States

Every page requires:

- Suspense/loading skeleton
- Empty data state
- Unauthorized state
- Server error state
- Disabled submit state
- Confirmation before sensitive action

---

## 14. Financial Security Requirements

### Existing Controls

- NextAuth credential authentication
- JWT session role and ID
- Middleware route role allowlists
- Shared server role helper
- Parent/student relationship helpers
- Approved-account checks
- Zod validation
- Server-side transactions
- Message and result duplicate-submission protection

### Required Controls

1. Add finance staff role or permission model.
2. Protect every financial mutation and read with server authorization.
3. Verify student belongs to the requesting parent.
4. Verify student is the requesting student.
5. Verify finance staff scope if permissions are scoped.
6. Validate all money values server-side.
7. Use idempotency keys for invoice generation and payments.
8. Use transactions for invoice, payment, allocation, and reversal writes.
9. Add conditional status checks to prevent double allocation.
10. Never expose financial data in static files or public URLs.
11. Protect receipt and export URLs from ID manipulation.
12. Require reason and actor for reversals, cancellations, and adjustments.
13. Add append-only audit records.
14. Prevent permanent deletion of completed records.
15. Restrict exports to authorized roles and audit export actions.
16. Restrict attachments to private storage.
17. Add login and financial mutation rate limits.
18. Log server-side failures without returning sensitive error details.

### File Upload Requirements

Existing profile uploads:

- Require admin role.
- Limit to 5 MB.
- Check MIME type.
- Re-encode with Sharp.

Financial attachments require additional controls:

- Server-side role authorization.
- Private storage rather than `public/uploads`.
- Virus/malware scanning where supported.
- Allowlisted file types.
- Size limits.
- Server-generated names.
- Signed, short-lived access URLs.
- Audit of upload, view, and delete actions.

---

## 15. Data Integrity and Transaction Safety

### Required Atomic Operations

1. Invoice generation
   - Validate fee structure and student.
   - Snapshot class and fee items.
   - Generate invoice number.
   - Create invoice/items.
   - Create audit log.
   - Reject repeated idempotency key.

2. Payment collection
   - Validate student and allocations.
   - Lock or conditionally update invoices.
   - Create payment.
   - Create allocations.
   - Update invoice paid/outstanding status.
   - Generate receipt.
   - Create audit log.

3. Payment reversal
   - Verify payment state.
   - Create reversal.
   - Release or reverse allocations.
   - Update invoice balances.
   - Create audit log.

4. Expense correction
   - Never silently overwrite completed history.
   - Create adjustment/cancellation record.
   - Preserve original record.

### Concurrency Controls

MongoDB replica-set transactions should be used for multi-document operations.

Future implementation should also use:

- Idempotency keys
- Unique receipt and invoice numbers
- Conditional updates
- Record version fields
- Retryable write conflict handling
- Serialized update of payment balance

### Existing Transaction Precedent

[actions.ts](../../src/app/actions/actions.ts) contains interactive Prisma transactions and duplicate-result prevention.

[calendar-validation.ts](../../src/lib/calendar-validation.ts) contains lock-document and write-conflict retry behavior.

These patterns are useful examples but must not become a bypassable global lock for unrelated financial operations.

---

## 16. Reporting and Calculation Rules

### Accounting Rule

Define one accounting policy before implementation:

- Collected: successful, non-reversed payments
- Reversed: excluded from collected total
- Outstanding: invoice total minus successful allocations
- Overdue: outstanding > zero and due date passed
- Net recorded cash flow: collected minus recorded expense outflows

DECISION REQUIRED:

- Whether reversals reduce net cash flow only if reversed after settlement.
- Whether invoice adjustments affect outstanding immediately.
- Whether late fees are included in invoice totals.
- Whether outstanding waivers count as paid or adjusted.

### Reporting Avoids Double Counting

- Report allocations, not multiple invoice and payment sums.
- Use one canonical payment status.
- Exclude reversed allocations.
- Store report period timestamps in UTC or a documented school timezone.
- Apply academic-year filters consistently.

### Existing Reuse

Recharts and dashboard chart containers can render financial totals.

Server queries must be moved to dedicated financial analytics functions before UI implementation.

---

## 17. Notification Architecture

### Existing Infrastructure

**VERIFIED**

- `Announcement` model
- `Message` model
- `getNotificationCounts` server action
- `NotificationComponent`
- `NotificationReader`
- Browser `localStorage` read state for announcements
- Database unread state for messages

Evidence:

- [schema](../../prisma/schema.prisma)
- [NotificationComponent](../../src/components/NotificationComponent.tsx)
- [NotificationReader](../../src/components/NotificationReader.tsx)
- [actions notification count](../../src/app/actions/actions.ts)

### Reuse Decision

For initial release:

- Store financial notifications as dedicated records or domain events.
- Reuse the navbar badge component.
- Reuse the role-owned server access pattern.
- Do not store financial read state only in localStorage.

For future SMS/WhatsApp/email:

- Introduce a notification outbox.
- Add delivery status and retry fields.
- Keep templates and preferences server-controlled.

---

## 18. Testing Strategy

### Existing Testing Tools

**VERIFIED**

- Node test runner
- `tsx`
- Calendar validation test
- GitHub Actions CI

Evidence:

- [package.json](../../package.json)
- [calendar validation test](../../src/lib/calendar-validation.test.ts)
- [CI workflow](../../.github/workflows/ci.yml)

No verified Vitest, Jest, Playwright, Cypress, or database integration test setup was found.

### Unit Tests

- Fee calculation
- Currency minor-unit conversion
- Discounts
- Waivers
- Late fees
- Partial allocations
- Outstanding balance
- Reversal balance
- Report totals
- Due/overdue classification
- Idempotency matching

### Integration Tests

- Invoice creation
- Repeated invoice generation
- Payment recording
- Partial allocation
- Multiple-invoice allocation
- Duplicate payment prevention
- Reversal
- Expense creation/cancellation
- Receipt generation
- Role authorization
- Parent-child isolation
- Student isolation

### End-to-End Tests

- Admin creates fee structure
- Admin generates invoice
- Finance staff records payment
- Receipt appears
- Student sees own fee
- Parent sees linked child's fee
- Unauthorized user cannot access another student
- Admin sees collection/expense reports

### Data Integrity Tests

- Concurrent payment submissions
- Concurrent allocation to the same invoice
- Repeated invoice generation
- Reversed payment totals
- Invoice cancellation
- Historical fee structure update
- Invalid and oversized amounts
- Duplicate receipt numbers
- MongoDB write conflict retry

### Suggested Test Approach

- Extend Node test runner for pure calculation utilities.
- Add server/database integration tests with a disposable MongoDB instance.
- Add Playwright or an equivalent browser runner as a separate future dependency.
- Use CI secrets or test environment variables without real financial data.

---

## 19. Implementation Roadmap

### PHASE 0 — Architecture and decisions

**Features**

- Approve finance staff model/permissions.
- Decide currency and precision storage.
- Decide academic-year, timezone, and section scope.
- Define invoice, payment, and reversal policies.

**Dependencies**

- Product/business policy approval

**Likely changes**

- `src/lib/financial/*`
- Documentation only until decisions are approved

**Acceptance**

- All DECISION REQUIRED items resolved
- Money and timezone policies documented

**Risks**

- Reworking schema after implementation

### PHASE 1 — Database foundation and permissions

**Features**

- Academic year
- Fee category
- Finance staff permission
- Financial audit log

**Database changes**

- Add proposed models, enums, indexes, and unique identifiers

**API changes**

- Finance role/permission helper
- Category CRUD server actions

**Frontend changes**

- Settings/navigation entries
- Finance category page

**Acceptance**

- Unauthorized roles denied
- Audit log records mutations
- Category unique constraints tested

### PHASE 2 — Fee structure management

**Features**

- Fee structures
- Fee structure items
- Class/application scope
- Effective dates
- Preview

**Dependencies**

- Academic year
- Finance permission

**Acceptance**

- Fee changes do not alter existing invoices
- Duplicate structures can be identified
- Activation/deactivation is audited

### PHASE 3 — Student invoices and fee tracking

**Features**

- Invoice generation
- Invoice items
- Adjustments/waivers
- Invoice status
- Student/parent views

**Dependencies**

- Fee structures
- Student/class relationships

**Acceptance**

- Repeated generation is idempotent
- Historical class and fee values remain stable
- Parent/student isolation passes tests

### PHASE 4 — Payment collection and receipts

**Features**

- Payment create/list/detail
- Allocations
- Partial payments
- Receipt numbers
- PDF/print receipts
- Reversal

**Dependencies**

- Invoice foundation
- MongoDB transaction support
- PDF utility decision

**Acceptance**

- Concurrent submissions do not duplicate payment
- Allocation totals are accurate
- Reversal updates balances
- Receipt access is isolated

### PHASE 5 — Expense management

**Features**

- Expense categories
- Expense records
- Attachments
- Expense adjustment/cancellation

**Dependencies**

- Private storage
- Finance permission

**Acceptance**

- Completed expenses are not silently deleted
- Attachments are access-controlled
- Expense totals reconcile

### PHASE 6 — Dashboard and reports

**Features**

- Collection/outstanding/overdue totals
- Expense and net flow
- Filters
- CSV/PDF/Excel export

**Dependencies**

- Stable payment and expense ledgers

**Acceptance**

- Reversal-aware totals
- Class/student/report filters
- Exported totals match on-screen totals

### PHASE 7 — Notifications

**Features**

- Due reminders
- Overdue alerts
- Payment confirmations
- Student/parent dashboard data

**Dependencies**

- Notification records
- Stable invoice and payment states

**Acceptance**

- Notifications are role-owned
- Read state persists
- Duplicate notification generation is prevented

### PHASE 8 — Security hardening and production testing

**Features**

- E2E authorization tests
- Concurrency tests
- Audit log review
- Rate limits
- Backup/recovery verification

**Acceptance**

- External security review
- Database restore test
- Production secrets managed
- Acceptance criteria from previous phases pass

---

## 20. File-Level Implementation Reference

| Area | Existing File | Current Responsibility | Reuse/Modify/Create |
|---|---|---|---|
| Prisma schema | `prisma/schema.prisma` | Users, classes, academic entities, results, messages | Modify |
| Prisma singleton | `prisma/index.tsx` | Singleton Prisma client | Reuse |
| Database seed | `prisma/seed.ts` | Development data | Modify for optional test financial data |
| Authentication | `src/app/api/auth/[...nextauth]/option.ts` | Credentials login, JWT/session callbacks | Modify for finance role if approved |
| Middleware | `src/middleware.ts` | Route role allowlists | Modify for financial routes |
| Role authorization | `src/lib/access-control.ts` | Server role helper and UI data helpers | Reuse/modify |
| Session utility | `src/lib/session-utils.ts` | Session lookup | Reuse or consolidate |
| Server actions | `src/app/actions/actions.ts` | CRUD, transactions, access helpers | Modify |
| Calendar transaction pattern | `src/lib/calendar-validation.ts` | Lock/retry pattern | Reuse pattern, not global lock |
| Student model | `prisma/schema.prisma` | Student parent/class/approval fields | Reuse |
| Parent model | `prisma/schema.prisma` | Parent/student relationship | Reuse |
| Class model | `prisma/schema.prisma` | Class enrollment/supervisor | Reuse |
| Dashboard layout | `src/app/(dashboard)/layout.tsx` | Sidebar, navbar, content | Reuse |
| Sidebar/navigation | `src/components/Menu.tsx` | Role-visible navigation | Modify |
| Admin dashboard | `src/app/(dashboard)/admin/page.tsx` | Dashboard composition | Modify/add financial cards |
| User cards | `src/components/UserCardsContainer.tsx` | User counts | Reuse patterns |
| Chart container | `src/components/AttendanceChartContainer.tsx` | Server chart data | Reuse pattern |
| Chart container | `src/components/CountChartContainer.tsx` | Server chart data | Reuse pattern |
| Table | `src/components/Table.tsx` | Data table rendering | Reuse |
| Table search | `src/components/TableSearch.tsx` | Search UI | Reuse |
| Filters | `src/components/filter.tsx` | URL filter UI | Reuse/extend |
| Pagination | `src/components/Pagination.tsx` | Page navigation | Reuse |
| Form modal | `src/components/FormModal.tsx` | Dynamic create/update/delete forms | Modify for financial actions |
| Radix dialog | `src/components/ui/dialog.tsx` | Dialog UI | Reuse |
| Form fields | `src/components/InputField.tsx` | Form input UI | Reuse |
| Validation | Zod in `src/app/actions/actions.ts` | Server/form validation | Reuse/extend |
| Upload utility | `src/app/actions/actions.ts` | Image upload and Sharp processing | Modify/create private attachment utility |
| Public upload directory | `public/uploads/` | Public profile uploads | Do not use for financial attachments |
| Notification component | `src/components/NotificationComponent.tsx` | In-app badges | Reuse UI |
| Notification reader | `src/components/NotificationReader.tsx` | Browser read marker | Replace or extend with persisted financial read state |
| Notification action | `src/app/actions/actions.ts` | Announcement/message counts | Modify/add financial events |
| Message model | `prisma/schema.prisma` | Private role-addressed message | Reuse pattern, not financial ledger |
| Message UI | `src/components/MessagesClient.tsx` | Inbox/sent UI | Reuse UI only if suitable |
| CSV export | `src/components/ClassSchedule.tsx` | Print/CSV schedule export | Reuse utility pattern |
| PDF utility | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Excel utility | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Financial dashboard | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Fee actions | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Payment actions | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Expense actions | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Financial report service | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Finance permission helper | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Financial audit log model | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| Financial test suite | NOT FOUND — CREATE DURING IMPLEMENTATION | Only calendar test exists | Create |
| Database integration tests | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |
| E2E tests | NOT FOUND — CREATE DURING IMPLEMENTATION | Not present | Create |

---

## 21. Risks and Technical Decisions

| Risk/Decision | State | Required Decision |
|---|---|---|
| Money representation | DECISION REQUIRED | Decimal128 versus integer minor units |
| Currency | DECISION REQUIRED | Single currency or multi-currency |
| Academic year | DECISION REQUIRED | Model and rollover behavior |
| Sections/groups | DECISION REQUIRED | Phase 1 scope |
| Finance staff role | DECISION REQUIRED | Role or granular permission model |
| Overpayments | DECISION REQUIRED | Permit or reject |
| Multi-invoice payment | DECISION REQUIRED | Permitted allocation policy |
| Reversal policy | DECISION REQUIRED | Immediate or approval-based |
| Timezone | DECISION REQUIRED | School timezone and UTC storage |
| Invoice cancellation | DECISION REQUIRED | Cancellation and audit semantics |
| Waiver approval | DECISION REQUIRED | Approval chain |
| Late fees | DECISION REQUIRED | Calculation frequency and round policy |
| Receipt format | DECISION REQUIRED | Printable/PDF format |
| Attachment storage | DECISION REQUIRED | Private object storage provider |
| Audit retention | DECISION REQUIRED | Legal/operational retention period |
| Reporting ledger | DECISION REQUIRED | Payments versus allocations as accounting source |

### Critical Risks

- Silent fee structure updates changing existing invoices
- Floating-point financial calculations
- Duplicate payment submissions
- Parent or student ID manipulation
- Concurrent invoice balance updates
- Permanent deletion of payments or invoices
- Public receipt or attachment access
- Missing academic-year or class snapshot in invoices
- Ambiguous refund/reversal reporting

---

## 22. Future Enhancements

These are outside the initial launch scope:

- Payroll accounting
- Full general ledger
- Chart of accounts
- Balance sheets
- Tax accounting
- Online payment gateways
- bKash/Nagad payment verification APIs
- Bank reconciliation
- SMS gateway
- WhatsApp API
- Email automation
- Recurring invoice scheduler
- Scholarship approval workflow
- Multi-campus or multi-school support
- Multi-currency support
- Accounting exports

---

## 23. Final Production Readiness Checklist

### Architecture

- [ ] Finance role/permission model approved
- [ ] Academic year and billing period model approved
- [ ] Money and currency policy approved
- [ ] Invoice and payment state machines documented
- [ ] MongoDB transaction topology verified

### Security

- [ ] All financial routes server-authorized
- [ ] Parent-child isolation tested
- [ ] Student self-access tested
- [ ] Finance staff scope tested
- [ ] Teacher denied financial access
- [ ] Receipt and export access protected
- [ ] Attachments stored privately
- [ ] Login and mutation rate limits added

### Data Integrity

- [ ] Invoice uniqueness enforced
- [ ] Payment uniqueness enforced
- [ ] Receipt uniqueness enforced
- [ ] Partial allocation tested
- [ ] Reversal tested
- [ ] Concurrent payment tested
- [ ] Invoice cancellation tested
- [ ] Completed records cannot be silently deleted
- [ ] Audit logs preserve before/after state and reason

### Reports

- [ ] Reversal-aware collection
- [ ] Expense and net-flow rules
- [ ] Timezone policy
- [ ] Academic year filter
- [ ] Class/student filter
- [ ] Payment-method filter
- [ ] PDF/Excel exports verified

### Operations

- [ ] Database backup and restore tested
- [ ] Secrets documented and rotated
- [ ] Monitoring and alerts enabled
- [ ] Audit log retention defined
- [ ] Incident response process documented
- [ ] CI includes database-backed tests
- [ ] Browser authorization tests pass

---

## 24. Glossary

| Term | Meaning |
|---|---|
| Allocation | Portion of a payment applied to an invoice |
| Audit log | Append-only record of a sensitive financial action |
| Fee category | Classification of a fee line |
| Fee structure | Academic-year/configuration template for charging fees |
| Invoice | Student billing document |
| Invoice item | Snapshot of an individual fee line |
| Minor unit | Smallest currency unit, such as paisa or cent |
| Outstanding | Invoice total minus successful allocations |
| Overdue | Outstanding invoice past its due date |
| Partial payment | Payment less than the outstanding invoice balance |
| Reversal | Traceable cancellation of all or part of a payment |
| Waiver | Approved reduction or removal of an obligation |
| Adjustment | Authorized manual modification with reason |
| Idempotency key | Submission ID that prevents duplicate processing |
