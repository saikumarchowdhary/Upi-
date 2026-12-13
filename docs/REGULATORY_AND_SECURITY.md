# Security & Regulatory Compliance Checklist

## Implemented Application Safeguards
- **No UPI PIN Handling**: The application never prompts for, transmits, logs, or stores UPI PINs, MPINs, or bank passwords.
- **Integer Paise Arithmetic**: All client and Firestore monetary values are stored in integer paise (`100 paise = ₹1.00`) to avoid floating-point rounding drift; the PostgreSQL reference DDL uses `NUMERIC(14,2)`.
- **Idempotency Keys**: `POST /api/payments/create` deduplicates repeated requests per user + `idempotencyKey`.
- **HMAC-SHA256 Webhook Verification**: `POST /api/payments/webhooks/provider` validates signatures with `crypto.timingSafeEqual` before altering payment status or wallet balances.
- **Password Hashing & Token Security**: `scrypt` with per-user 16-byte random salts, sliding-window rate limiting, and in-memory bearer tokens.
- **Firestore Zero-Trust Rules**: Path ownership checks (`request.auth.uid == userId`), verified-email enforcement, strict field allowlists, and immutable terminal states.

## Pre-Production Regulatory Requirements (Before Any Real-Money Deployment)
Before integrating real UPI or bank transfers in India, the operator must independently obtain and verify compliance with:
1. **NPCI & Sponsor Bank Integration**: Integrate only through an NPCI-certified Payment Service Provider (PSP) bank or RBI-licensed Payment Aggregator (PA) SDK/API—never handle raw NPCI switching or UPI PIN capture outside NPCI Common Library (CL).
2. **RBI Payment Aggregator / PPI Guidelines**: Verify applicable RBI Master Directions on Payment Aggregators, KYC/AML checks, escrow account rules, and two-factor authentication.
3. **Data Localization & DPDP Act**: Store all Indian payment system data locally in India in compliance with RBI data localization mandates and the Digital Personal Data Protection (DPDP) Act.
4. **Independent Security Audits**: Complete CERT-In empaneled VAPT and PCI-DSS / ISO 27001 assessments prior to production launch.
