# ITU Course and Professor Review Platform (Next.js)

Applications of ICT Lab, final project. Students with an ITU email address can review specific courses and professors using structured ratings (workload, grading fairness, clarity, lab support) plus a written comment. Reviews are anonymous to other users; admins moderate from a separate admin console.

Live demo: `<add your Vercel URL here>`

## What the parts are

| Part | What it is | Where it lives |
|---|---|---|
| **Frontend** | What the user sees and clicks. Runs in the browser. | `public/` (HTML, CSS, JavaScript) |
| **Backend** | The server code. Checks logins, applies the rules, reads and writes the database. | `src/app/api/` (Next.js route handlers, TypeScript) and `src/lib/` |
| **Database** | Where everything is stored permanently. | PostgreSQL online. Locally a built-in copy is used automatically. |
| **API** | The web addresses (`/api/...`) the frontend uses to ask the backend for things. | One `route.ts` file per endpoint. Full list in `docs/DESIGN.md` |

The browser never touches the database. It sends a request to the API, the backend checks the user is allowed to do that, and only then reads or writes the database.

## Features

- Register with an ITU email, verify through a link, log in (passwords stored hashed)
- Main menu, plus courses categorised by year and type (Theory, Lab, Project) with filters, sorting and search
- Reviews tied to a course, professor and semester, with four 1 to 5 ratings and a comment; edit or delete your own; drafts saved in the browser
- **Admin approval before publishing:** every new or edited review starts as "awaiting approval" and is invisible to other users until an admin approves it. Rejected reviews carry the admin's note and the student can edit and resubmit
- Course pages with average ratings and a trend chart across semesters
- Report a review; separate **admin login** (`/#/admin-login`, link in the page footer) with a console to approve or reject reviews, moderate reports, add, edit and delete courses and professors (one at a time or in bulk), suspend students, change the admin password and remove placeholder data
- Security: hashed passwords, signed HTTP-only session cookies, email-domain check, database-backed rate limiting, input validation, parameterised SQL, HTML escaping

## Run it on your computer

1. Install **Node.js** (the LTS version) from nodejs.org.
2. Open the project folder in VS Code and open a terminal (**Ctrl + `**).
3. Run:

```
npm install
npm run dev
```

4. Open http://localhost:3000.

You do not need to install a database. Locally the app uses a built-in PostgreSQL that stores its files in a `.data` folder, and loads placeholder data the first time.

- Admin: http://localhost:3000/#/admin-login with `admin@itu.edu.pk` / `ChangeMe123!` (local only; the deployed site requires you to set your own, see below).
- After you register, the page shows a "Verify my email" link (demo mode), so no email setup is needed.
- Run the automated tests: `npm test` (12 tests)
- Start over with fresh data: stop the app, delete the `.data` folder, run `npm run dev` again.

## Use your real data (no code editing)

Sign in at `/#/admin-login`, then:

1. **Settings** tab: click "Remove all sample data" (once). It does not come back after a restart.
2. **Professors** tab: "Add several at once", paste one name per line.
3. **Courses** tab: "Add several at once", one course per line as `CODE | Title | Professor A; Professor B` (professors optional, and must already exist). Use **Edit** to change a title or tick which professors teach it.

## Deploy on Vercel

Vercel runs your code as short-lived serverless functions, so it has no permanent local disk. That is why the deployed site needs a hosted PostgreSQL database. Free-tier limits and menu names change over time, so check the current options on Vercel's pages.

1. **Push the project to GitHub.** Do not upload `node_modules`, `.next` or `.data` (the `.gitignore` already excludes them).
2. **Create a PostgreSQL database.** In your Vercel dashboard, open *Storage* (or the *Marketplace*) and add a Postgres database such as Neon. Any provider that gives you a PostgreSQL connection string works. Keep the database in a region close to your Vercel functions. If the provider offers a pooled connection string, use that one.
3. **Import the repo in Vercel:** *Add New > Project*, choose your GitHub repo. It is detected as a Next.js project automatically.
4. **Add environment variables** (Project > Settings > Environment Variables):

| Name | Value |
|---|---|
| `DATABASE_URL` | the PostgreSQL connection string (added for you if you connected the database through Vercel's Storage tab) |
| `SESSION_SECRET` | a long random string. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ADMIN_EMAIL` | the email you will use for the admin console |
| `ADMIN_PASSWORD` | a strong password of your choice |

5. **Deploy** (or *Redeploy* if you added variables after the first deploy). Open the live URL. The first request creates the tables and loads the placeholder data, so it can take a few seconds.
6. Sign in at `<your-url>/#/admin-login`, then follow "Use your real data" above.

The app refuses to run in production without `DATABASE_URL`, `SESSION_SECRET` and `ADMIN_PASSWORD`, and tells you which one is missing.

**Verification emails.** By default the verification link is shown on screen after registration (`DEMO_MODE`), which is enough for a demo. For real emails, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (any SMTP provider works) and set `DEMO_MODE=0`. See `.env.example` for all options.

## Demo script (about 5 minutes)

1. Main menu: search `circuit`, browse by year and type, open a course (ratings, trend chart).
2. Try registering with a non-ITU email (rejected), then with an ITU email and use the verify link.
3. Log in, write a review, then edit it.
4. Show that the review is "awaiting approval" in My reviews and is not on the public course page yet.
5. Open the footer's Admin link and sign in. In **Approvals**, reject the review with a note, show the student seeing the note, resubmit, then approve it and show it appear on the course page.
6. In a second browser window, register a second student, report the review, and in **Reports** hide it. Then show the Courses tab (add or edit a course).
7. Show the GitHub repository, the tests passing (`npm test`), and `docs/DESIGN.md`.

## Known limits (honest scope)

- Suspending a student does not hide their existing reviews; use Hide or Remove for those.
- Every edit to a review sends it back for approval, even a small typo fix. That keeps approved text from being swapped afterwards.
- Students are not emailed about approval decisions. They see the status in My reviews.
- Sample courses, professors and reviews are placeholders until you replace them from the admin console.
- Rate limiting uses a database table, so each limited request adds one small database write.
