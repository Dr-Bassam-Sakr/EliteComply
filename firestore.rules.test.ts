/**
 * ELITEComply Firestore Security Rules Verification Specification
 * Covers all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md.
 * Run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) when validating locally.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  actorUid: string | null;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_CASES: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on dailySnapshots',
    actorUid: null,
    emailVerified: false,
    operation: 'get',
    path: '/users/user_a/dailySnapshots/2026-12-12',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-tenant get by another signed-in user',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'get',
    path: '/users/user_a/dailySnapshots/2026-12-12',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant list scraping on dailySnapshots',
    actorUid: 'user_b',
    emailVerified: true,
    operation: 'list',
    path: '/users/user_a/dailySnapshots',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Owner ID spoofing during dailySnapshot create',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a/dailySnapshots/2026-12-12',
    payload: { ownerId: 'user_b', snapshotDate: '2026-12-12' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified email token attempting workspace write',
    actorUid: 'user_a',
    emailVerified: false,
    operation: 'create',
    path: '/users/user_a',
    payload: { ownerId: 'user_a', displayName: 'Spoofed Auditor' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow / ghost privilege field injection (isAdmin)',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a',
    payload: { ownerId: 'user_a', isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Invalid snapshotDate path variable injection',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a/dailySnapshots/not-a-valid-date-id-999999',
    payload: { ownerId: 'user_a', snapshotDate: 'not-a-valid-date-id-999999' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned chunk write without existing parent snapshot',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a/dailySnapshots/2026-11-01/chunks/chunk_0',
    payload: { ownerId: 'user_a', snapshotDate: '2026-11-01', chunkIndex: 0, records: [] },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-forged createdAt timestamp instead of request.time',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a',
    payload: { ownerId: 'user_a', createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Retention policy bypass (> 45 days)',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'update',
    path: '/users/user_a',
    payload: { retentionDays: 365 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized chunk records array (> 40 records)',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user_a/dailySnapshots/2026-12-12/chunks/chunk_0',
    payload: { ownerId: 'user_a', snapshotDate: '2026-12-12', chunkIndex: 0, records: new Array(45).fill({}) },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable createdAt / snapshotDate mutation on update',
    actorUid: 'user_a',
    emailVerified: true,
    operation: 'update',
    path: '/users/user_a/dailySnapshots/2026-12-12',
    payload: { snapshotDate: '2026-12-13' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
