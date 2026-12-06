## Understanding Better Auth session management, 6 December 2026

### Prompt

While implementing Better Auth in the Stock Watch application, Jyotiraditya wanted to understand how session-based authentication works across React, Express, Prisma and PostgreSQL. He used AI to understand the purpose of the `Session`, `Account` and `Verification` tables, how session cookies allow the backend to identify signed-in users across requests, and how the frontend checks and maintains the current session.

### AI Response

AI explained how Better Auth manages registration, sign-in and session creation. It described how Prisma persists authentication records in PostgreSQL, how the browser sends a session cookie with subsequent requests, and how the backend validates the session to identify the associated user. It also explained how the React authentication client checks the session and handles sign-in and sign-out.

### What Your Team Did With It

- Used the explanation to understand the relationship between session cookies, backend session validation and the authentication records stored in PostgreSQL.
- Evaluated the explanation against the actual Better Auth configuration, Prisma schema and existing application structure. I used it to understand the concepts, not as a ready-made implementation to copy.
- Based on that understanding, decided to integrate Better Auth using the Prisma adapter, resolve authenticated users from backend sessions, protect API routes with session-based middleware, and use the React client for registration, sign-in and session-aware page protection.
- Verified the implementation through backend type-checking and tests, including an integration test that registers a user, obtains a session cookie and accesses an authenticated watch endpoint.