# UPI SmartPay – AI Money Manager

A full-stack FinTech money manager built for Indian payment workflows, combining simulated UPI payments, QR code scanning/generation, expense tracking, monthly category budgets, smart bill splitting, savings goals, and Gemini AI financial insights.

## Demo Account
- **Email**: `demo@upismartpay.com`
- **Password**: `Demo@12345`
- **Quick Sign-In**: Click **Try Demo Account** on the sign-in screen, or sign in with Google to persist data in Cloud Firestore.
- **Note**: Demo wallets use synthetic INR balances and simulated payment sandboxes. Never enter real bank credentials or UPI PINs.

## Tech Stack & Architecture
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons, QRCode (`qrcode.react`)
- **Backend**: Node.js, Express (`server.ts`, `server/app.ts`), HMAC-SHA256 JWT + Firebase Admin token verification, HMAC-signed payment webhooks, rate limiting
- **Database**: Firebase Firestore (with hardened `firestore.rules` + `firebase-blueprint.json`) & reference 17-table PostgreSQL DDL (`database/schema.sql`, `database/seed.sql`) using integer paise / `NUMERIC(14,2)` precision
- **AI**: `@google/genai` (`gemini-4-hydrogen`) accessed strictly through server-side `/api/ai/chat` and `/api/ai/insights` endpoints

## Project Structure
- `server.ts` — Express server mounting REST APIs and Vite middleware on port 3000
- `server/app.ts` — All REST API routes + OpenAPI spec (`/api/docs/openapi.json`)
- `server/paymentProvider.ts` — Simulated UPI payment provider abstraction, idempotency cache, and webhook verifier
- `server/gemini.ts` — Server-side Gemini AI client and sanitized financial context builder
- `server/security.ts` — `scrypt` password hashing, HMAC tokens, Firebase ID token verification, and rate limiting
- `src/lib/firebase.ts` & `src/lib/firestoreRepo.ts` — Client Firebase Auth & Firestore data layer
- `src/components/` — `AuthScreen`, `HomeDashboard`, `PaymentsView`, `AnalyticsView`, `AiAssistantView`, `ProfileView`, `ErrorBoundary`
- `database/` — `schema.sql` & `seed.sql` (17-table PostgreSQL DDL reference)
- `docs/` — Architecture, security, and regulatory notes
- `tests/smartpay.test.ts` — Automated API, auth, payment idempotency, webhook, and helper tests

## Commands
```bash
# Install dependencies
npm install

# Run full-stack development server (port 3000)
npm run dev

# Type-check codebase
npm run lint

# Run automated test suite
npm test

# Lint Firestore security rules
npx eslint firestore.rules

# Production build & start
npm run build
npm start
```

## Known Limitations & Sandbox Boundaries
- Simulated UPI transactions are executed against an in-app sandbox provider (`simulated_sandbox`), not live NPCI/bank rails.
- OTP verification in custom email registration/reset uses a clearly labelled development mock OTP generator.
- AI insights require `GEMINI_API_KEY` configured in environment secrets.
