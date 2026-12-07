# Stock Watch

ECE1724 Web Development, Fall 2026, Team 11 final report.

Stock Watch is a web app for people who buy a stock with an exit plan in mind. A user saves what they paid and the gain and loss percentages they want to act on. The server watches the price and tells them, by live alert and by email, when a target is crossed. The final sell decision stays with the user.

## Team Information

| Name | Student number | Email | GitHub |
|---|---|---|---|
| Jake Shi | 1007861431 | jake.shi@mail.utoronto.ca | `ShiJake` |
| Ray Dai | 1006473086 | ray.dai@mail.utoronto.ca | `rdai324` |
| Nathan Le | 1012843764 | natedw.le@mail.utoronto.ca | `NathanLe056` |
| Jyotiraditya Kale | 1013397370 | jyotiraditya.kale@mail.utoronto.ca | `Jyotiraditya7` |

## Motivation

Many retail investors buy a stock with an exit plan: sell once it is up 10%, or cut the loss if it falls 5%. Following that plan is harder than making it. Prices move all day while most of these investors are at work or in class, so they either check a brokerage app over and over or miss the moment.

Existing tools only partly help. Brokerage price alerts are tied to one account and usually fire at a fixed price or a daily percentage change, not relative to what the investor paid, so targets have to be recalculated for every holding and reset whenever the plan changes. Stop-loss orders remove the need to watch, but they sell automatically: a brief dip can trigger a sale the investor would not have made. Spreadsheets can record the plan but cannot watch the market.

Our users are self-directed investors holding a handful of stocks for days to months, such as students and working professionals who want to keep the final sell decision without watching prices all day. A platform that remembers each purchase price and threshold, watches the market for them, and notifies them only when a threshold is crossed lets them commit to an exit plan while calm and act on it when it matters.

## Objectives

- Let a user register, sign in, and keep a private list of **watches**. A watch is one stock the user holds: its ticker, purchase price, gain threshold (for example +10%) and loss threshold (for example -5%).
- Poll live prices on the server, keep the price history, and show it on a chart with the user's targets drawn on it.
- Notify the user once when a threshold is crossed, live in the browser and by email, and let them re-arm the alert by editing the watch.
- Let users download their watches as a portfolio file and upload one to copy a set of watches, with the file kept in cloud storage.
- Meet the course's core requirements with a separate React frontend and Express REST API (Option B), with documented and tested endpoints.

## Technical Stack and Architecture

### Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Recharts, React Router |
| Backend | Node.js, Express 5, TypeScript, Zod 4 for request validation |
| Database | PostgreSQL 17 with Prisma 7 (schema, migrations and client) |
| Authentication | Better Auth (email and password, session-based authentication with sessions persisted in PostgreSQL) |
| Cloud storage | DigitalOcean Spaces through the S3 API (`@aws-sdk/client-s3`) |
| External services | Finnhub stock quote API, email notifications through Nodemailer (SMTP and Ethereal) |
| Real-time | Server-sent events (SSE) |
| API docs | OpenAPI 3 generated from the Zod schemas, served with Swagger UI at `/api/docs` |
| Testing and CI | Vitest and Supertest against a real PostgreSQL database; GitHub Actions on every pull request |

### Architecture

The frontend and backend are separate apps. In development the Vite server forwards `/api` to Express, so the browser sees one origin and sends the session cookie on its own. The price poller and the SSE stream run inside the Express process.

```mermaid
flowchart LR
  subgraph Browser
    UI["React app<br/>Login, Dashboard, Watch Details"]
  end
  subgraph Server["Express server (one Node process)"]
    API["REST API<br/>/api/watches, /api/auth"]
    Poller["Price poller<br/>every 60 s"]
    SSE["Alert stream<br/>/api/alerts/stream"]
  end
  DB[("PostgreSQL")]
  Spaces[("DigitalOcean Spaces")]
  Finnhub["Finnhub API"]
  SMTP["SMTP server"]

  UI -- "REST + session cookie" --> API
  UI -- "EventSource" --> SSE
  API -- Prisma --> DB
  API -- "portfolio files, logos" --> Spaces
  Poller -- "quote per stock" --> Finnhub
  Poller -- "price + snapshot" --> DB
  Poller -- "alert" --> SSE
  Poller -- "alert email" --> SMTP
```

The backend is organised by feature (`express/src/watches`, `notifications`, `storage`). `createApp()` builds the Express app and takes the function that finds the signed-in user as a parameter. The real server passes the Better Auth session lookup, and the tests pass one that reads a test header, so most tests don't need to sign in. Request bodies and ids are checked with Zod schemas, and the same schemas generate the OpenAPI document, so the documented request shapes match the validation. Errors always come back as JSON (`{ "error": "..." }`, plus per-field `details` for 400s).

### Data model

```mermaid
erDiagram
  User ||--o{ Watch : owns
  Stock ||--o{ Watch : "is watched by"
  Stock ||--o{ PriceSnapshot : has
  User {
    string id
    string name
    string email
  }
  Stock {
    int id
    string ticker
    float currentPrice
    datetime priceUpdatedAt
  }
  Watch {
    int id
    float purchasePrice
    float gainPct
    float lossPct
    boolean gainNotified
    boolean lossNotified
    string logoUrl
  }
  PriceSnapshot {
    int id
    float price
    datetime timestamp
  }
```

- **Stock** has one row per ticker, shared by all users, so each stock is fetched from Finnhub once per poll no matter how many people watch it.
- **Watch** holds one user's plan for one stock. `gainNotified` and `lossNotified` record that an alert was sent, so it isn't repeated every poll. Editing a watch clears both.
- **PriceSnapshot** is the price history. It lives in PostgreSQL with an index on `(stockId, timestamp)`, so each poll is one insert and a chart is one indexed query.
- Better Auth adds its own `Session`, `Account` (hashed password) and `Verification` tables. Deleting a user deletes their watches. A stock can't be deleted while a watch uses it.

### Prices, alerts, and live updates

Every 60 seconds the poller asks Finnhub for the price of each stock that has at least one watch, updates `Stock.currentPrice`, and adds a `PriceSnapshot`. It then checks each watch on that stock. When the change from the purchase price reaches the gain threshold or falls to the loss threshold, it marks that side as notified and sends the alert once as an `alert` event on the user's SSE stream. It also attempts to email the account's address, using SMTP for actual delivery or Ethereal for a test preview when `USE_ETHEREAL=true`.

Only the server calls Finnhub, which keeps the free-tier rate limit under control no matter how many browsers are open. SSE fits this one-way flow better than WebSockets: the browser only listens, `EventSource` reconnects by itself, and the stream goes through the same cookie authentication as the rest of the API. The stream only sends each user their own alerts.

The frontend subscribes to the SSE stream using a custom `useSSE` hook. When the backend sends an `alert` event, the hook parses the event and adds it to the alert state, which is displayed by the `AlertPopups` component on both the Dashboard and Watch Details pages. The existing 10-second polling remains in place to refresh watch data and prices; SSE supplements polling by delivering alerts without waiting for the next refresh. The browser automatically reconnects if the SSE connection is interrupted.

### Changes since the proposal

- **Price history moved from Spaces to PostgreSQL.** The proposal stored each watch's history as a CSV file in Spaces. Following the TA's feedback, prices are rows in PostgreSQL, and the CSV download is built from the database on request. Spaces now holds each user's portfolio file and the watch logos.
- **Watch logos** were added: a user can upload an image for each watch, stored in Spaces.
- **Responsibilities shifted.** Ray built the React frontend, which the proposal gave to Nathan. Nathan built the price poller and notifications (planned for Ray) and the Spaces storage and portfolio files (planned for Jyotiraditya). Jyotiraditya focused on authentication. See [Individual Contributions](#individual-contributions).
- **Naming.** The proposal used "ticket" in places. The app consistently says **watch** for a user's tracked stock and **ticker** for the stock symbol.

### How the course requirements are met

| Requirement | Where |
|---|---|
| TypeScript frontend, React, Tailwind CSS | `react` |
| Component library | shadcn/ui components in `react/src/components/ui` (button, button group, card, chart, separator, switch) |
| Responsive design | Tailwind breakpoints; see the phone-width screenshot in the [User Guide](#user-guide) |
| TypeScript backend, Express REST API | `express/src` |
| PostgreSQL | Prisma schema and migrations in `express/prisma` |
| Cloud storage | DigitalOcean Spaces: portfolio file per user, logo per watch (`express/src/storage`) |
| API documentation | Swagger UI at `/api/docs`, spec at `/api/openapi.json`, endpoint table in [`express/README.md`](express/README.md#api) |
| Advanced: authentication and authorization | Better Auth sign-up and sign-in; every watch route requires a session and only touches the caller's own watches |
| Advanced: real-time | SSE alert stream pushed by the price poller |
| Advanced: file handling | Portfolio JSON import with validation of every watch and a single transaction; CSV generated from the price history; logo upload with type and size checks |
| Advanced: external APIs | Finnhub for prices and ticker checks; SMTP for alert emails |

## Features

- **Accounts.** Sign up with a name, email and password, sign in and out. A signed-in user who opens the login page goes straight to their dashboard. Passwords are hashed by Better Auth, and sessions are stored server-side.
- **Private watches.** Each user only sees and changes their own watches. Someone else's watch id gets the same "not found" answer as a missing one, so ids don't leak.
- **Create, edit, delete.** New watches are checked: the ticker must exist on Finnhub, the purchase price must be positive, the gain threshold above 0 and the loss threshold 0 or below.
- **Live prices and change.** The dashboard shows each watch's change from the purchase price, colour coded up or down. The backend polls Finnhub every minute for live price updates, and the frontend polls the backend's GET /api/watches endpoint to update the frontend displays to match.
- **Price chart.** Watch Details charts the stock's stored price history, including prices recorded before the watch was created, with the gain and loss targets drawn as lines.
- **Alerts.** One alert per side when a threshold is crossed, sent to the live stream and processed for email notification. Emails are delivered through SMTP when configured; otherwise, Ethereal can generate test previews. The Watch Details page shows each side as *Live* or *Triggered*, and the user can reset them.
- **Price history download** as a CSV file.
- **Portfolio download and upload.** Download all watches as a JSON file, or upload one to add its watches. A file with any invalid watch is rejected as a whole. The user's current portfolio is also saved to Spaces after every change.
- **Watch logos.** Upload a PNG, JPEG, WebP or SVG (up to 2 MB) per watch. It is stored in Spaces and deleted with the watch.

## User Guide

The screenshots use the demo account and made-up prices from the seed script (see [Development Guide](#development-guide)).

### Sign in or create an account

Open the app at `http://localhost:5173`. Sign in with your email and password, or choose **Create a New Account** and enter a username, email and password twice.

| Sign in | Create an account |
|---|---|
| ![Login page](docs/screenshots/login.png) | ![Create account form](docs/screenshots/sign-up.png) |

### Dashboard

After signing in you land on your dashboard. Each card shows a watch's ticker, its logo and its change since you bought. Click **View Details** to open a watch, or the red **X** to delete it.

To add a watch, fill in **Create New Stock Watch**: the ticker (for example `AAPL`), the price you paid, and the percentages you want to be alerted at. Enter the loss percentage as a positive number; `5` means alert at a 5% drop.

**Download Portfolio** saves your watches as `portfolio.json`. **Upload Portfolio** adds the watches from such a file, for example one a friend shared. **Logout** signs you out.

![Dashboard with three watches](docs/screenshots/dashboard.png)

### Watch Details

The summary table shows the purchase price, current price, change, when the price was last updated, and whether each alert is *Live* (waiting) or *Triggered* (already sent). The **Reset Alerts** switch re-arms both alerts. **Upload Logo** sets the watch's image.

The chart plots the stock's price history with your gain target (green) and loss target (red). **Download Price History** saves it as a CSV file. Use **Update Stock Watch** to change the purchase price or thresholds; saving also re-arms the alerts. **Back** returns to the dashboard.

![Watch Details with the price chart](docs/screenshots/watch-details.png)

### Alerts

When a threshold is crossed, the server pushes a live alert to open Dashboard and Watch Details pages as a pop-up, and attempts to send an email to the account's address. With SMTP credentials configured, the email is delivered through the configured mail provider. Otherwise, when `USE_ETHEREAL=true`, a test email is generated and its preview URL is logged by the backend. Ethereal previews are for testing and are not delivered to the user's inbox.

The pop-up on the front end displays the stock ticker, alert type (gain or loss), percentage change from the purchase price, and current price. Users can dismiss alerts using the X button.

<img src="docs/screenshots/watch-details-alert.png" alt="Live Alerts appear on the Watch Details page as a popup">
<img src="docs/screenshots/dashboard-alert.png" alt="Live Alerts also appear on the dashboard as a popup">

### Phones

The app adapts to narrow screens.

| Narrow Dashboard | Narrow Watch Details |
|---|---|
| ![Narrow Dashboard](docs/screenshots/dashboard-phone.png) | ![Narrow Watch Details](docs/screenshots/watch-details-phone.png) |

### API documentation

The backend's interactive API docs are at `http://localhost:3000/api/docs`.

![Swagger UI API docs](docs/screenshots/api-docs.png)

## Development Guide

The detailed backend reference (endpoints, authentication, poller, scripts and project layout) is in the [Express README](express/README.md), and frontend setup and implementation details are in the [React README](react/README.md). This section provides the short path to running everything locally.

### Prerequisites

- Node.js 22 or newer (CI uses Node 24)
- Docker Desktop, for the local PostgreSQL. Without Docker, use `npx prisma dev` instead; see [Database without Docker](#database-without-docker).
- Optional: a free [Finnhub](https://finnhub.io) API key, a DigitalOcean Spaces bucket and an SMTP account. The app runs without them, with the limits listed under [Environment](#environment).

### Environment

```bash
cd express
cp .env.example .env
```

Then edit `express/.env`. Every setting is explained in [`express/.env.example`](express/.env.example):

| Setting | Needed for | How to set it |
|---|---|---|
| `DATABASE_URL`, `TEST_DATABASE_URL` | Everything | The defaults in [`.env.example`](express/.env.example) match `docker-compose.yml` and are sufficient |
| `BETTER_AUTH_SECRET` | Sign-in | Generate one with `openssl rand -base64 32` and paste it into your .env |
| `DEMO_USER_EMAIL`, `DEMO_USER_PASSWORD` | `npm run db:seed` (Seed fails without a password) | The defaults in [`.env.example`](express/.env.example) are sufficient |
| `FINNHUB_API_KEY` | Live prices, alerts, ticker check | Register for Finnhub [`here`](https://finnhub.io/register) and generate a free API key on your [`Finnhub Dashboard`](https://finnhub.io/dashboard) |
| `DO_SPACES_*` | Logo upload and download for frontend-access, as well as Portfolio backups on Cloud Storage (Portfolio download/upload still function) | See emailed zip file for values |
| `SMTP_*`, `ALERT_EMAIL_FROM` | Actual email delivery. Without SMTP credentials, emails use Ethereal previews if `USE_ETHEREAL=true` | See emailed zip file for values |
| `USE_ETHEREAL` | Generates a test email preview URL in backend's console log instead of delivering an email if SMTP is not configured | The default value (true) in [`.env.example`](express/.env.example) is sufficient | 

**Credentials sent to TA.** The emailed zip has the `DO_SPACES_*` and `SMTP_*` values for `express/.env`.

The frontend needs no settings.

### Database initialization

```bash
cd express
npm install            # also generates the Prisma client
docker compose up -d   # PostgreSQL 17 on localhost:5433, plus a stockwatch_test database
npm run db:migrate     # apply the migrations in prisma/migrations
npm run db:seed        # demo account, 3 watches and 3 days of made-up prices
```

The seed is safe to re-run; it replaces the demo account's watches. Sign in on the frontend with `DEMO_USER_EMAIL` and `DEMO_USER_PASSWORD`.

#### Database without Docker

`npx prisma dev` starts a local PostgreSQL and prints its URL. Put that URL in `DATABASE_URL` (and in `TEST_DATABASE_URL` with `schema=test`), and set `DATABASE_POOL_MAX=1`, because that database drops overlapping connections.

### Cloud storage configuration

1. In DigitalOcean, create a Spaces bucket (for example in the `tor1` region) and a Spaces access key.
2. Set `DO_SPACES_ENDPOINT` (for example `https://tor1.digitaloceanspaces.com`), `DO_SPACES_REGION`, `DO_SPACES_BUCKET`, `DO_SPACES_ACCESS_KEY` and `DO_SPACES_SECRET_KEY` in `express/.env`.
3. Restart the API.

Objects are private and only reached through the API, which checks the session first:

- `users/<userId>/portfolio.json`: the user's portfolio, rewritten after every change and on download.
- `logos/<userId>/watch-<watchId>-<time>.<ext>`: watch logos, served by `GET /api/watches/:id/logo`.

### Email configuration

For actual email delivery, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and optionally `ALERT_EMAIL_FROM`. Port 465 uses TLS from the start, and other ports use STARTTLS. For Gmail, use `smtp.gmail.com`, port 465, and an [app password](https://support.google.com/accounts/answer/185833) rather than the account password.

For testing without SMTP credentials, set `USE_ETHEREAL=true`. The backend creates an Ethereal test account and logs a preview URL for each generated email. Open that URL to inspect the message; it is not delivered to the recipient's inbox. SMTP delivery takes priority when valid SMTP credentials and a recipient address are available.

### Running locally

Run the API and the frontend in two terminals:

```bash
# Terminal 1: API on http://localhost:3000 (docs at /api/docs)
cd express
npm run dev
```

```bash
# Terminal 2: frontend on http://localhost:5173
cd react
npm install
npm run dev
```

The Vite dev server forwards `/api` to port 3000, so open `http://localhost:5173`.

### Testing

```bash
cd express
npm test               # API tests against TEST_DATABASE_URL, wiped between tests
npm run typecheck

cd ../react
npm run lint
npm run build          # type-checks and builds the frontend
```

The backend tests cover the watch routes and validation, ownership checks, price history and CSV, portfolio import and export, the Spaces storage helpers, the poller's threshold logic, the alert stream and emails, sign-up with a real session cookie, trusted-origin checks, and the API docs. Tests never call Finnhub, Spaces or a mail server, even if `.env` has real keys; they use stubs instead.

Every pull request into `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml): the backend typecheck and tests against a fresh PostgreSQL 17, and the frontend lint and build.

## Deployment Information

The app is not deployed; it runs locally as described above. The simplest deployment would serve the built frontend and the API from one origin, as the Vite proxy does locally, so the session cookie keeps working without CORS settings. The notes for that are in [`express/README.md`](express/README.md#auth).

## AI Assistance and Verification Summary

AI was primarily used to explore and provide a better understanding of new technologies along with how they integrate with the app’s existing architecture, in order to guide architectural design decisions, highlight potential difficulties & drawbacks, and streamline integration plans for new additions to the application. Our team focused on using AI to better understand high-level concepts and use-cases, rather than to generate and blindly copy code. 

To evaluate AI output for correctness, our team employed a combination of interrogating the AI extensively for contradictory outputs, along with rigorous testing, both manually by going through user flows with console logging, and automatically via unit tests with the assistance of Vitest. 

One representative mistake: when the Watch Details table overflowed on phone screens, AI suggested wrapping it in a scrolling container (`overflow-x-auto`). Testing showed the page still scrolled sideways, with the table's left edge cut off. Measuring the layout in the browser showed that the parent's `justify-items-center` let the container grow to the table's full width. Splitting the table and adding `max-w-full` fixed it, confirmed at 390, 360 and 320 px wide (see Lessons Learned). Representative AI interactions are in [`ai-session.md`](ai-session.md).

## Individual Contributions

Commit authors map to people as follows: `Jake Shi` and `ShiJake` are Jake, `Ray` and `rdai324` are Ray, `Nathan Le` is NathanLe056, and `Jyotiraditya` and `Jyotiraditya7` are Jyotiraditya. Merge commits titled "from ShiJake/..." name the repository owner's account, not who wrote or merged the work.

### Jake Shi: backend API and database

- Prisma schema and migrations for users, stocks, watches and price history, and the seed script with a demo account and made-up price history.
- The Express app structure: error handling, Zod validation, and the injectable user lookup that lets tests skip sign-in.
- The watch REST endpoints: create, list, view, edit and delete, with ownership checks, plus price history as JSON and as a CSV download.
- OpenAPI documentation generated from the Zod schemas, served with Swagger UI.
- The GitHub Actions CI, and test isolation so tests never call Finnhub or Spaces; tests for the Finnhub ticker check and a 502 when Finnhub is down.
- Fixes: watch editing, zero thresholds and the 0% label, greeting by name, connection pooling for the local database, trusted origins for deployment, price history from before a watch was created, and skipping the login page when already signed in.
- The backend README and `.env.example`, and the presentation slides and backend Q&A.

### Ray Dai: frontend

- The initial project scaffold for both apps.
- The React frontend: Login, Dashboard and Watch Details pages with routing; creating, editing and deleting watches; resetting alerts; polling back end for price updates every 10 seconds.
- TailwindCSS and shadcn/ui styling with reusable components ([`watch card`](react/src/components/WatchCard.tsx), [`watch form`](react/src/components/WatchForm.tsx), [`login form`](react/src/components/LoginForm.tsx), [`percent change label`](react/src/components/ChangePctLabel.tsx), [`alert label`](react/src/components/AlertLabel.tsx), [`banner`](react/src/components/Banner.tsx)) and ([`CSS strings`](react/src/lib/ui.ts)).
- The price history chart with threshold lines and the CSV download button; success and error messages; protection against overlapping form submissions.
- Connecting the frontend to the SSE alert stream (with support from Jake)
- [`Video Demo`](https://drive.google.com/file/d/1nYKDUUErbAIjn7i6g5H3VueyhGPpnl40/view?usp=drive_link)

### Nathan Le: prices, notifications and cloud storage

- The Finnhub price poller, the SSE alert stream and alert emails (with Ethereal preview support when SMTP is unconfigured), with edge-case tests; per-user stream isolation and alerts to the watch owner's email.
- DigitalOcean Spaces storage helpers, the portfolio download and upload routes, non-fatal Spaces error handling and test cleanup, and saving the portfolio to Spaces after every change (plus exports).
- Switching watches, portfolio state, price history, and the CSV download to read only from PostgreSQL, removing the price history copy in Spaces.
- Front end [`logo`](react/src/components/Logo.tsx) component (with ticker fallback badges) with per-watch logo upload and authenticated streaming (API and frontend, with upload validation), and removing logos from Spaces when a watch is deleted.
- The dashboard's portfolio download and upload buttons (with live refresh, concurrency locking, and error banners), cleanup of leftover root `react/` package files, and a fix for a Better Auth login session race.

### Jyotiraditya Kale: authentication and session management

- Database integration: Prisma schema and PostgreSQL migration for Better Auth's session, account and verification tables.
- Backend authentication: Configured email/password authentication, mounted authentication endpoints in Express, and implemented session-based user identification and middleware to protect API routes.
- Updated the seed script to create a demo account and added an integration test for registration, session cookies and authenticated watch access.
- Implemented sign-in, account registration, form validation, error handling and redirects using the React client.
- Protected Dashboard and Watch Details, added session-aware data loading and implemented logout.
- Removed the temporary `DEV_USER_ID` fallback so API authentication relies entirely on user sessions.

## Lessons Learned

- **Agree on interfaces early, then work in parallel.** Writing the database schema and API contract first let the frontend be built against seeded data before authentication and the poller existed. Passing the user lookup into `createApp()` let backend tests run without signing in.
- **Keep tests away from outside services.** A real Finnhub key in a local `.env` once made the tests call Finnhub. Tests now ignore those keys and stub `fetch`, and CI runs without any secrets, which keeps results the same everywhere.
- **Choose storage by how the data is used.** As the proposal planned, an early version also appended every price to a CSV file in cloud storage. Reading history only from PostgreSQL removed that second copy: each poll is one insert, each chart one query, and the CSV is built on request.
- **The browser's copy of the session can lag behind the server.** Right after signing in or out, the session cached in the browser may not be updated yet. After sign-in, the dashboard could see an empty cached session and send users back to the login page. PR #17 addressed this by confirming the session with the server before redirecting.
- **Don't accept "flaky" without evidence.** Login failures on the local database were first put down to flakiness. When they came back, the logs showed that this database drops overlapping connections, and capping the pool at one connection (`DATABASE_POOL_MAX=1`) fixed them.
- **Read the protocol details.** The server sends named SSE events (`alert`), which `EventSource.onmessage` never receives; the frontend has to listen for the event by name.
- **Have a fallback for local tooling.** Docker would not start on one machine, so we documented `prisma dev` as a second way to run PostgreSQL.
- **HTTP requests are stateless, but sessions provide continuity.** Working with Better Auth helped understand how session cookies allow a server to recognize users across otherwise independent HTTP requests, without requiring credentials to be sent with every request.
- **Enforce max-size constraints on front end components, even if it looks 'ok'** The table on the WatchDetails page used to overflow slightly out of the parent div when the screen was shrunken. This was initially ignored, because the overflow amount was seen as negligible and all relevant details were still visible. However, further investigation with even smaller screens (ex. mobile devices) showed that an entire column of the table could get obscured. The solution was two-fold: 1. split the table into more manageable pieces, and 2. enforce a max width on the table using the css "max-w-full" string, allowing the "overflow-x-auto" string to properly add scrolling for when the component does overflow on very small screens.
- **Keep external storage side effects non-fatal and isolated in tests.** Syncing `portfolio.json` or logos to DigitalOcean Spaces can fail or finish out of order, so keeping Spaces errors non-fatal protects core routes, and cleaning up Spaces objects after database resets prevents stale files from colliding with reused IDs.
- **Provide credential-free test modes for local and grading runs.** Supporting Ethereal preview links when SMTP variables are unset lets developers and graders verify alert emails without real inbox credentials or external mail servers.
- **Guard concurrent UI actions and reset file inputs after selection.** Locking portfolio export/import actions against background polling and clearing the hidden file input value prevents overlapping requests and lets users re-upload the same `.json` file back-to-back.

## Video Demo

Video URL [`here`](https://drive.google.com/file/d/1nYKDUUErbAIjn7i6g5H3VueyhGPpnl40/view?usp=drive_link)
