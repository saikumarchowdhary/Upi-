# Architecture & Data Flow

## 1. System Communication
1. **Client SPA (`src/`)**: Renders the responsive FinTech interface (5-destination mobile bottom bar & desktop sidebar).
2. **Authentication Layer**:
   - **Google Sign-In**: Uses Firebase Auth (`signInWithPopup`), fetching short-lived ID tokens via `user.getIdToken()` and sending `Authorization: Bearer <token>` to backend `/api/*` endpoints.
   - **Demo & Email/Password Accounts**: Authenticated via `POST /api/auth/login` or `POST /api/auth/register` (using `scrypt` salted password hashing and development mock OTP verification). Short-lived access tokens are held strictly in JavaScript memory (`src/lib/apiClient.ts`)—never in `localStorage`.
3. **Persistence Layer**:
   - Firebase-authenticated users read/write directly to Cloud Firestore under `/users/{uid}/...` governed by `firestore.rules` and `firebase-blueprint.json`.
   - Demo/Email accounts persist across the session in the structured server store (`server/demoStore.ts`), while `database/schema.sql` provides the complete 17-table PostgreSQL DDL with `NUMERIC(14,2)` monetary columns.
4. **Simulated Payment Flow**:
   - Frontend submits payment intent with a client-generated `idempotencyKey` to `POST /api/payments/create`.
   - Backend validates inputs (rejecting any `upiPin` / `pin` fields), checks idempotency, records a `Pending` transaction, and generates a server-signed webhook event (`X-SmartPay-Signature`).
   - `POST /api/payments/webhooks/provider` verifies the HMAC-SHA256 signature before transitioning the transaction to `Successful`, `Failed`, `Pending`, or `Reversed` and updating the demo wallet balance.
5. **AI Money Assistant**:
   - Frontend posts sanitized financial summaries (zero PII, passwords, OTPs, or PINs) to `POST /api/ai/chat` or `POST /api/ai/insights`.
   - `server/gemini.ts` invokes `@google/genai` (`gemini-4-hydrogen`) on the server and returns informational insights.
