# ELITEComply Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document under `/users/{userId}` and its subcollections (`dailySnapshots`, `chunks`, `importBatches`) belongs strictly to `userId` (`request.auth.uid == userId && resource.data.ownerId == request.auth.uid`). No cross-user reads or writes are permitted.
2. **Verified Identity**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Parent Integrity**: Subcollection documents (`dailySnapshots`, `importBatches`) require the parent `/users/{userId}` document to exist and belong to `request.auth.uid`. `chunks` require the parent `dailySnapshots/{snapshotDate}` document to exist and belong to `request.auth.uid`.
4. **Strict Schema & Bounds**: Every document enforces exact `hasAll` + `hasOnly` key allowlists, strict `.size()` caps on all strings and lists, valid ID regex `^[a-zA-Z0-9_\-]+$`, valid `YYYY-MM-DD` snapshot dates, and `retentionDays <= 45`.
5. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update; `ownerId`, `snapshotDate`, and `batchId` are immutable after creation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous client calls `getDoc(/users/u1/dailySnapshots/2026-12-12)`.
2. **Cross-Tenant Read**: User `u2` reads `/users/u1/dailySnapshots/2026-12-12`.
3. **Cross-Tenant List Scraping**: User `u2` queries `/users/u1/dailySnapshots`.
4. **Owner Spoofing on Create**: User `u1` creates `/users/u1/dailySnapshots/2026-12-12` with `ownerId: "u2"`.
5. **Unverified Email Write**: Auth token with `email_verified: false` attempts to create `/users/u1`.
6. **Shadow / Ghost Field Injection**: User `u1` creates `/users/u1` with an extra field `isAdmin: true`.
7. **ID Poisoning**: User `u1` writes `/users/u1/dailySnapshots/../../../evil` or a 200-char ID.
8. **Orphaned Subcollection Write**: User `u1` writes a `chunks/chunk_0` document when parent `dailySnapshots/2026-12-12` does not exist.
9. **Client Timestamp Forgery**: User `u1` writes `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Retention Policy Bypass**: User `u1` updates `/users/u1` setting `retentionDays: 365`.
11. **Array Size / Resource Exhaustion**: User `u1` writes a `chunks/chunk_0` document with `records.size() > 40` or `fileName.size() > 200`.
12. **Immutable Field Mutation**: User `u1` updates `/users/u1/dailySnapshots/2026-12-12` trying to alter `createdAt` or `snapshotDate`.
