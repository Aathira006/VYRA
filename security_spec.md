# VYRA AI Studio — Security Spec & Data Invariants

## Data Invariants
1. **Default Deny**: All unrecognized Firestore paths deny reads and writes.
2. **Owner-Only PII Isolation**: `/users/{userId}/private/{docId}` (containing `email` and `displayName`) can only be read, created, or updated by `request.auth.uid == userId` with verified email.
3. **Private Multi-User Projects**: `/projects/{projectId}`, `/characters/{characterId}`, and `/generatedVideos/{videoId}` are strictly readable, listable, writable, and deletable only when `resource.data.ownerId == request.auth.uid` (and `request.resource.data.ownerId == request.auth.uid` on writes).
4. **Master Gate for Subcollections**: `/projects/{projectId}/scenes/{sceneId}` verifies the parent project document exists and belongs to `request.auth.uid` via `get(...)` for single-document operations and `ownerId` + parent check on creates/updates/deletes.
5. **Immutable Identity & Timestamps**: `ownerId`, `projectId`, and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
6. **Strict Schema & Bounds**: Every string field enforces `.size()` limits matching `firebase-blueprint.json`, every doc ID matches `^[a-zA-Z0-9_\-]+$`, and `hasOnly` prevents shadow fields on create and update.

## Dirty Dozen Payloads (Must All Be Denied)
1. Unauthenticated read of `/projects/proj_1`
2. User B reading User A's `/users/userA/private/profile`
3. User B listing `/projects` without `where('ownerId', '==', userB)`
4. Creating a project with spoofed `ownerId: "userA"` as `userB`
5. Creating a project with extra ghost field `isVerified: true`
6. Creating a project with an oversized 2000-character ID
7. Creating a project with client-forged `createdAt` timestamp not equal to `request.time`
8. Updating a project to change `ownerId`
9. Creating a scene under User A's project as User B
10. Updating a scene with an invalid `status: "hacked"` enum value
11. Updating a character with a 50KB `appearance` string
12. Deleting another user's `/generatedVideos/vid_1`
