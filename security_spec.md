# OTen Firestore Security Rules Specification

## 1. Data Invariants
1. **Identity & PII Isolation**: `/users/{uid}` contains PII (`email`, `name`) and entitlement state (`role`, `plan`, `game_studio_unlocked`). Only the owning verified user (`request.auth.uid == uid`) or a verified admin (`isAdmin()`) may read `/users/{uid}`. Blanket signed-in reads/listings are forbidden.
2. **Privilege Escalation Guard**: Standard users creating `/users/{uid}` must set `role == 'user'`, `plan == 'free'`, and `game_studio_unlocked == false`, and cannot mutate `role`, `plan`, `game_studio_unlocked`, `uid`, or `createdAt` on update. Only `isAdmin()` may modify entitlements or `/admins/{uid}`.
3. **Master Gate & Ownership Binding**: Subcollections under `/users/{uid}/conversations`, `/users/{uid}/conversations/{convId}/messages`, `/users/{uid}/games`, and `/users/{uid}/settings` verify parent document existence (`exists(...)`), verified email (`email_verified == true`), and strict `ownerId == request.auth.uid` equality.
4. **Immutable Audit & Temporal Integrity**: `createdAt`, `uid`, `ownerId`, and `userId` are immutable once created and validated against `request.time`.
5. **Terminal State Locking**: `/upgrade_requests/{requestId}` can only be created by the verified owner with `status == 'pending'` and `adminNote == ''`. Once resolved (`approved` or `rejected`), non-admin writes are completely blocked.
6. **Path & Size Hardening**: Every document ID parameter matches `^[a-zA-Z0-9_-]+$` (`<= 128` chars) and every string field enforces explicit min/max bounds matching `firebase-blueprint.json`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Promote Role on Create**: `{ uid: "u1", role: "admin", plan: "free", game_studio_unlocked: false, ... }` by non-admin -> DENIED.
2. **Self-Grant Pro Plan on Create**: `{ uid: "u1", role: "user", plan: "pro", game_studio_unlocked: false, ... }` by non-admin -> DENIED.
3. **Self-Unlock Game Studio on Update**: Updating `{ game_studio_unlocked: true }` on `/users/u1` by owner `u1` -> DENIED.
4. **Ghost / Shadow Field Injection**: Creating `/users/u1` with `{ ...validFields, isSuperUser: true }` -> DENIED (`hasOnly` check).
5. **Unverified Email Spoof**: User with `token.email == "popstare22@gmail.com"` and `email_verified == false` attempting admin write -> DENIED.
6. **Cross-User PII Read**: Signed-in user `u2` calling `get` or `list` on `/users/u1` -> DENIED.
7. **Unbounded List Scraping**: Signed-in user `u2` calling `list` on `/upgrade_requests` without `where("userId", "==", "u2")` -> DENIED.
8. **Invalid Document ID Poisoning**: Creating `/users/u1/games/` with a 200-char or special-char ID -> DENIED (`isValidId`).
9. **Spoofed Client Timestamp**: Creating a conversation with `createdAt` backdated to 2020 instead of `request.time` -> DENIED.
10. **Self-Approve Upgrade Request**: Non-admin user updating `/upgrade_requests/r1` with `{ status: "approved" }` -> DENIED.
11. **Mutate Terminal Upgrade Request**: User updating `/upgrade_requests/r1` after status became `"rejected"` -> DENIED.
12. **Orphaned Message Write**: Creating a message under `/users/u1/conversations/missingConv/messages/m1` when parent conversation does not exist -> DENIED.
