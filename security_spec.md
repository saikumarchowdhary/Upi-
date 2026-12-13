# UPI SmartPay – Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to `request.auth.uid == userId` with verified email (`request.auth.token.email_verified == true`).
2. Financial amounts (`amountPaise`, `limitPaise`, `targetPaise`, `savedPaise`, `demoWalletBalancePaise`, `monthlyIncomePaise`, `totalPaise`) are strictly non-negative integers (never floats) bounded safely within realistic limits.
3. Terminal transaction statuses (`Successful`, `Failed`, `Reversed`) and verified settlements (`Verified`) are immutable once finalized.
4. `createdAt` and `updatedAt` timestamps must match server `request.time`. `createdAt` and `userId` are immutable after creation.
5. Parent existence is enforced via `exists(/databases/$(database)/documents/users/$(userId))` on subcollection creates, and `goalId` / `groupId` exist checks are enforced on nested subcollections.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`.
2. Authenticated `userB` attempting `get` or `list` on `/users/userA/transactions`.
3. Authenticated `userA` attempting `create` on `/users/userA/transactions/tx1` with `userId: "userB"` (identity spoofing).
4. Authenticated `userA` attempting `create` with unverified email (`email_verified: false`).
5. Authenticated `userA` attempting `create` on `/users/userA/transactions/tx_1` with a 1500-char junk document ID (ID poisoning).
6. Authenticated `userA` attempting `create` on `/users/userA` with a shadow field `isAdmin: true`.
7. Authenticated `userA` attempting `create` on `/users/userA/expenses/exp1` with negative `amountPaise: -500`.
8. Authenticated `userA` attempting `update` on `/users/userA/transactions/tx1` changing `status` after `status == 'Successful'` (terminal state violation).
9. Authenticated `userA` attempting `update` on `/users/userA/expenses/exp1` modifying immutable `createdAt`.
10. Authenticated `userA` attempting `create` on `/users/userA/groups/grp1` with `memberNames` exceeding max array size (`> 20` items) or non-string element.
11. Authenticated `userA` attempting `create` on `/users/userA/transactions/tx1` with client-forged `createdAt` not equal to `request.time`.
12. Authenticated `userA` attempting `update` on `/users/userA/transactions/tx1` modifying `amountPaise` (only `status` and `updatedAt` are mutable from `Pending`).
