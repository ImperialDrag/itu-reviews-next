# System Design

Diagrams are written in Mermaid and render automatically on GitHub.

## 1. Architecture

```mermaid
flowchart LR
    U[User's browser<br/>HTML, CSS, JavaScript] -- "JSON requests (/api/...)" --> B[Next.js route handlers on Vercel<br/>auth, rules, validation]
    B -- "parameterised SQL (pg)" --> D[(PostgreSQL)]
    B -- "SMTP (optional)" --> E[Email provider]
    B -- "JSON responses" --> U
```

- The frontend is a single-page app in `public/`: one HTML page, with JavaScript drawing each view and calling the API.
- The backend is TypeScript in `src/app/api/**/route.ts` (one file per endpoint), with shared rules in `src/lib/`. It holds all business rules, so the frontend cannot bypass them.
- On Vercel each request runs as a short-lived serverless function, so anything that must persist (data, rate-limit counters) lives in PostgreSQL, not in memory or local files.
- Login uses a signed (HS256 JWT), HTTP-only session cookie. Students (`sid`) and admins (`aid`) have separate login endpoints and cookies.

## 2. Database (ER diagram)

```mermaid
erDiagram
    USER ||--o{ REVIEW : writes
    USER ||--o{ REPORT : files
    COURSE ||--o{ REVIEW : "is reviewed in"
    PROFESSOR ||--o{ REVIEW : "is reviewed in"
    COURSE ||--o{ TEACHING : has
    PROFESSOR ||--o{ TEACHING : has
    REVIEW ||--o{ REPORT : "is flagged by"

    USER { int id PK
           string email UK
           string password_hash
           string role "student or admin"
           bool is_verified
           bool is_suspended
           string verify_token }
    PROFESSOR { int id PK
                string name
                string department }
    COURSE { int id PK
             string code UK
             string title
             string department }
    TEACHING { int course_id PK
               int professor_id PK }
    REVIEW { int id PK
             int user_id FK
             int course_id FK
             int professor_id FK
             string semester
             int workload
             int grading
             int clarity
             int lab_support
             text comment
             string status "pending, visible, rejected, hidden, removed"
             text moderator_note }
    REPORT { int id PK
             int review_id FK
             int reporter_id FK
             string reason
             string status "open or resolved"
             string decision "dismiss, hide, remove" }
```

Constraints: one review per user, course, professor and semester; one report per user per review; a review's professor must be listed in `TEACHING` for that course. Deleting a course or professor cascades to its reviews and reports (`ON DELETE CASCADE`). Two housekeeping tables are not shown: `rate_hits` (rate-limit counters) and `meta` (remembers that the placeholder data was loaded once).

## 3. Roles and use cases

```mermaid
flowchart TB
    V((Visitor)) --> UC2[UC2 Search and read reviews]
    V --> UC1[UC1 Register and verify email]
    S((Verified student)) --> UC2
    S --> UC3[UC3 Write, edit, delete a review (waits for approval)]
    S --> UC4[UC4 Report a review]
    A((Admin)) --> UC2
    A --> UC5[UC5 Approve reviews, moderate reports, suspend accounts]
```

## 4. Review lifecycle (admin approval)

```mermaid
stateDiagram-v2
    [*] --> pending: student submits
    pending --> visible: admin approves
    pending --> rejected: admin rejects (with note)
    rejected --> pending: student edits and resubmits
    visible --> pending: student edits
    visible --> hidden: admin hides after a report
    visible --> removed: admin removes after a report
    hidden --> visible: admin restores
    removed --> visible: admin restores
    visible --> [*]: student deletes
```

Only reviews in the `visible` state appear on course pages, in averages, in trends and in the totals. The author always sees their own review and its status in **My reviews**, and sees the moderator's note if it was rejected.

## 5. Registration and verification

```mermaid
sequenceDiagram
    participant U as Browser
    participant B as Backend
    participant D as Database
    participant M as Email
    U->>B: POST /api/register (email, password)
    B->>B: check ITU domain, password length, rate limit
    B->>D: save user (hashed password, verify token)
    B->>M: send verification link
    B-->>U: 201 account created
    U->>B: GET /api/verify?token=...
    B->>D: mark user verified
    B-->>U: redirect to login
    U->>B: POST /api/login
    B-->>U: session cookie
```

## 6. API reference

Access: **P** public, **S** verified student (student session), **A** admin (separate admin session from `/api/admin/login`; students cannot obtain it and admins cannot use the student login).

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/api/config` | P | Semesters, allowed email domain, report reasons |
| GET | `/api/me` | P | Current user, or null |
| POST | `/api/register` | P | Create account (ITU email only), send verification |
| GET | `/api/verify?token=` | P | Confirm email |
| POST | `/api/login` | P | Start session |
| POST | `/api/logout` | P | End session |
| GET | `/api/summary` | P | Totals of courses, professors and reviews for the main menu |
| GET | `/api/courses?q=` | P | List and search courses with average ratings, year level and type |
| GET | `/api/courses/<id>` | P | Course, professors, averages, semester trend, reviews |
| GET | `/api/professors?q=` | P | List and search professors |
| GET | `/api/professors/<id>` | P | Professor, courses, averages, reviews |
| GET | `/api/my-reviews` | S | The user's own reviews |
| POST | `/api/reviews` | S | Create a review (rate limited) |
| PUT | `/api/reviews/<id>` | S | Edit own review |
| DELETE | `/api/reviews/<id>` | S | Delete own review |
| POST | `/api/reviews/<id>/report` | S | Report a review |
| GET | `/api/admin/pending` | A | Reviews waiting for approval, oldest first (includes author, admin only) |
| GET | `/api/admin/reports?status=` | A | List open or resolved reports (includes author, admin only) |
| POST | `/api/admin/reports/<id>/resolve` | A | Dismiss, hide or remove |
| POST | `/api/admin/users/<id>/suspend` | A | Suspend or unsuspend a student |
| POST | `/api/admin/login` | P | Admin sign in (separate session cookie key) |
| POST | `/api/admin/logout` | P | End admin session |
| GET | `/api/admin/me` | P | Current admin, or null |
| POST | `/api/admin/password` | A | Change admin password |
| GET | `/api/admin/catalog` | A | All courses and professors with teaching links and review counts |
| POST / PUT / DELETE | `/api/admin/courses[/<id>]` | A | Add, edit, delete a course (professor assignment included) |
| POST | `/api/admin/courses/bulk` | A | Add several courses from pasted lines |
| POST / PUT / DELETE | `/api/admin/professors[/<id>]` | A | Add, rename, delete a professor |
| POST | `/api/admin/professors/bulk` | A | Add several professors from pasted names |
| GET | `/api/admin/users` | A | Student accounts with review counts |
| POST | `/api/admin/reviews/<id>/status` | A | Approve (`visible`), `rejected` (with optional note), `hidden` or `removed` |
| POST | `/api/admin/clear-sample` | A | Delete all placeholder data |

Errors are JSON: `{"error": "message"}` with a suitable status code (400 invalid input, 401 not logged in, 403 not allowed, 404 not found, 409 duplicate, 429 too many requests).

## 7. Security measures

| Requirement | How it is met |
|---|---|
| Passwords hashed | `bcryptjs` (cost 10) |
| Only ITU emails | Domain check on registration plus email verification link |
| Sessions | Signed JWT (`jose`) in an HTTP-only, SameSite=Lax cookie, Secure on Vercel; the user is re-loaded from the database on every request, so suspensions take effect immediately |
| Roles enforced | `requireUser` and `requireAdmin` in `src/lib/auth.ts`; admins use a separate login and cookie from students |
| Rate limiting | Counters stored in PostgreSQL (`rate_hits`), per IP on register and login, per user on reviews. They work across serverless instances. |
| Input validation | Ratings 1 to 5, comment 10 to 1500 characters, valid semester, professor must teach the course; database `CHECK` constraints as a second layer |
| SQL injection | Every query uses parameters (`$1`, `$2`), never string-built SQL |
| XSS | All user text is HTML-escaped before display |
| Anonymity | Public responses never include user id or email; only admin endpoints (approvals and reports) do |
| Pre-moderation | New and edited reviews are stored as `pending` and filtered out of every public query; the moderator's note is returned to the review's author only |
| Secrets | `SESSION_SECRET`, `ADMIN_PASSWORD` and `DATABASE_URL` come from environment variables; the app refuses to start in production without them |
