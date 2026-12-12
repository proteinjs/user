# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [1.27.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.26.0...@proteinjs/user@1.27.0) (2026-12-12)


### Bug Fixes

* **user:** an access invite's table declares who mints, who reads and who writes ([543bdd0](https://github.com/proteinjs/user/commit/543bdd05149778a23ac3851b1575017ff4e313e5))


### Features

* **user:** a scoped row's scope column says whose row it is ([94132be](https://github.com/proteinjs/user/commit/94132bed54390d589d85f1e8c889b35d414ee1cc))
* **user:** a shared record moves to a source its mover may write ([aad8b1f](https://github.com/proteinjs/user/commit/aad8b1fcda78b45eb5bd440ffa7614a9b2e10f2e))





# [1.26.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.25.2...@proteinjs/user@1.26.0) (2026-12-03)


### Features

* **user:** a shared table can choose that a row attached to a scope is deleted with write access ([de3b8b6](https://github.com/proteinjs/user/commit/de3b8b6d4f0769a2ec116b25cc1501314a0c2fc6))





## [1.25.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.25.1...@proteinjs/user@1.25.2) (2026-11-25)

**Note:** Version bump only for package @proteinjs/user





## [1.25.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.25.0...@proteinjs/user@1.25.1) (2026-10-29)


### Bug Fixes

* **server:** the machine-account suite speaks db 1.59's authorship precedence — a declared column written at runtime (the roles, by hand; the Roles service refuses machine targets) makes the row the product's: kept exactly as it is on every boot after, never brought back, never a failed boot, re-adopted when the declaration comes to equal it; the rename re-adoption keeps its drift on the runtime-owned credential alone (a kept row edited on a declared column is the product's, and the renamed declaration a divergence that loads nothing); the MachineAccount and UserTable contracts say the same (declared fields brought to the declaration while the row is as the sync left it, never reverted); the avatar suite reads db-file 1.11's driver contract — the bytes of a deleted file are the not-found FileStorageError, never an empty string; the branch manifest ([aa7c8f6](https://github.com/proteinjs/user/commit/aa7c8f6e5513f2bacde5e7911f69ebe8d968b10e))





# [1.25.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.24.0...@proteinjs/user@1.25.0) (2026-10-29)


### Features

* **server:** email verification after sign-up — a plain sign-up's account works at once and its welcome mail carries the link that confirms the address: the emailVerificationToken pair on the user row (the digest and a week's expiry, hidden like the reset pair), minted on the no-invite road only and handed to the config as SignupConfirmationEmailContext.verifyEmailLink (@proteinjs/email-server's widened contract; an invited account carries none); GET /user/verify-email?token= answers { state: confirmed | expired | invalid } as JSON for the app's verify page (uiRoutes.account.verifyEmail), spending the link once in one conditional update and naming no address; SignupService.resendEmailVerification for the signed-in account — a fresh pair, the earlier link dead, one mail; { sent: false } when verified, inside the five-minute gap, or when the mail fails (the token withdrawn then); the reset and verification tokens' shared mechanism as one MailedToken owner (PasswordResetToken's surface unchanged); red-first suite with three bites; the branch manifest ([20bc4a5](https://github.com/proteinjs/user/commit/20bc4a5bc9eff0ba214b483d76f7421011904cb4))





# [1.24.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.23.2...@proteinjs/user@1.24.0) (2026-10-16)


### Bug Fixes

* **server:** floor @proteinjs/db at ^1.55.0 (the row reader that seats by column name alone) and the Spanner driver at ^1.35.4 ([17daed9](https://github.com/proteinjs/user/commit/17daed9325d0638652be54e5ea3a48e65002d1f3))


### Features

* **server:** retire the legacy user.roles cells once role_list carries the roles; the comments replaced by the test that proves what the ORM reads ([13c6742](https://github.com/proteinjs/user/commit/13c674245caaec2e74e286090858c5e6a366d22b))





## [1.23.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.23.1...@proteinjs/user@1.23.2) (2026-10-15)

**Note:** Version bump only for package @proteinjs/user





## [1.23.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.23.0...@proteinjs/user@1.23.1) (2026-10-03)


### Performance Improvements

* **user:** the shared-record insert guard proves a caller's grant once per scope per transaction ([6cc7079](https://github.com/proteinjs/user/commit/6cc7079c835370de6d404a0a8ac7ec1223127573))





# [1.23.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.22.0...@proteinjs/user@1.23.0) (2026-10-02)


### Features

* **user:** store who conferred a grant — the invite's minter and the grant's granter ([669a5b8](https://github.com/proteinjs/user/commit/669a5b8b7a2bf951f633f68348c3900e0ab0737b))





# [1.22.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.21.0...@proteinjs/user@1.22.0) (2026-09-30)


### Features

* **user:** a grant-scoped operation with no principal refuses by name — NoPrincipalError carries the table, the operation and the first frame outside the libraries ([52ffcdf](https://github.com/proteinjs/user/commit/52ffcdfee975b09ef28ec8f2c55841b1e8099013))





# [1.21.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.20.2...@proteinjs/user@1.21.0) (2026-09-25)


### Features

* **user:** the role and status audit trails are durable — no caller deletes a role_grant_event or user_status_event row, break-glass included ([a48e3e1](https://github.com/proteinjs/user/commit/a48e3e14174a294cbed28b72829eb32185f31864))





## [1.20.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.20.1...@proteinjs/user@1.20.2) (2026-09-24)


### Bug Fixes

* **user:** a declared machine account never takes over a person's row — the declaration is refused, and signup refuses a declared address ([4cdaed2](https://github.com/proteinjs/user/commit/4cdaed2b77bec3746e60b291322a81e84f6b2b62))





## [1.20.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.20.0...@proteinjs/user@1.20.1) (2026-09-20)

**Note:** Version bump only for package @proteinjs/user





# [1.20.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.19.2...@proteinjs/user@1.20.0) (2026-09-17)


### Features

* **invites:** a re-send door on SignupService — the standing token retired, a fresh one minted on the same row and emailed again; a Resend act on the invite record form ([b3b54e3](https://github.com/proteinjs/user/commit/b3b54e3f8728d856e8632d7a8e2688b549cb82d9))





## [1.19.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.19.1...@proteinjs/user@1.19.2) (2026-09-13)


### Bug Fixes

* **user:** the invite table declares its create act as a list action — 'users' holders reach the Send invite form from the record table again (Table.ui.recordTable.actions: kind create, door users, label 'Send invite'); the insert doors stay closed, invites are minted by SignupService only ([5480404](https://github.com/proteinjs/user/commit/54804041f4889bd38371f37430c3ad2499f15b04))





## [1.19.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.19.0...@proteinjs/user@1.19.1) (2026-09-12)

**Note:** Version bump only for package @proteinjs/user





# [1.19.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.18.0...@proteinjs/user@1.19.0) (2026-09-12)


### Features

* **presence:** last active = HUMAN INPUT — the page reports a person's pointer/key/touch/wheel through the new UserPresenceService, the ONE door onto user_activity; the per-request session build no longer stamps ([3dc355f](https://github.com/proteinjs/user/commit/3dc355fad62f2a964ebc1361c881f3c76490b55b))





# [1.18.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.17.1...@proteinjs/user@1.18.0) (2026-09-03)


### Features

* **user, user-server:** UpdateUserInfo.clearAvatar(userId?) — a user manager removes another person's avatar (users checked in-body, the target's file deleted as system); UpdateUserInfo.refresh() re-reads the caller's row into the session cache; Roles refuses self-targeted grants and revokes before any audit row (plans/ACCOUNT_SURFACE.md AS-7, rev 2 items 9 and 11) ([1d881ed](https://github.com/proteinjs/user/commit/1d881ed3d6f7334df55dc464d6d091d91867cc9e))





## [1.17.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.17.0...@proteinjs/user@1.17.1) (2026-09-02)


### Bug Fixes

* floor @proteinjs/db at ^1.43.0 (user/server/ui) — the R5 db mint is where soft-removal re-adoption ships; the publish run's red MachineAccounts renamed-email leg was CI resolving the lock's 1.41.0 (in-range for the ^1.41.0 floor), whose loader has no declared-id re-claim — the natural-key read misses the soft-removed row under its old email and bare-INSERTs the declared id into the kept row's PK (deterministic version skew, not an emulator race; the pool-pressure warnings were noise). Pristine CI-replica install at 1.41.0 reproduces the collision byte-for-byte; the bumped floors re-resolve 1.43.0 over the same untouched locks (CI's install + lock-commit step land the pins) and go green: server 25/25 suites 134/134, user 10/10 47/47, ui 10/10 50/50. Aligns with the published db family (db-ui 1.16.2 / db-file 1.7.12 / db-driver-spanner 1.29.0 / db-driver-knex 1.13.3 all floor db ^1.43.0) ([4a08c6f](https://github.com/proteinjs/user/commit/4a08c6f5dab926adf26b41fc7030f637974da746))





# [1.17.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.16.0...@proteinjs/user@1.17.0) (2026-09-02)


### Features

* explicit machine column on the user table (founder ruling 2026-09-02) — one owner for 'is this a machine' ([8a09b6e](https://github.com/proteinjs/user/commit/8a09b6ec618646ad96b466385a6f56dd19c04a88))





# [1.16.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.15.0...@proteinjs/user@1.16.0) (2026-09-01)


### Features

* admin row scans declare what a human reads; user.status retires the legacy null ([d748b71](https://github.com/proteinjs/user/commit/d748b714d21ccccb68626fea3895c1112595bd0c))





# [1.15.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.14.0...@proteinjs/user@1.15.0) (2026-08-31)


### Features

* shared-scope encryption key owners — the encryption-sharing MVP (TRUST_AND_COMPLIANCE §4/§4.4): SharedRecord rows key by the SCOPE-ROOT OWNER, and a share grant extends decrypt + blind-index search to the recipient ([6f5d0db](https://github.com/proteinjs/user/commit/6f5d0dbd1e56d2b0bf0236b138af50164b244b3c))





# [1.14.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.13.0...@proteinjs/user@1.14.0) (2026-08-31)


### Features

* last activity = HUMAN PRESENCE, with one owner — the user_activity stamp (founder finding 2026-08-31: a user's routine runs read as their activity on the admin usage surface; 'last activity' must mean a person was HERE, and machinery acting on their behalf must be structurally unable to move it). New scoped table user_activity (one row per user, scope-unique index user_activity_scope_unique; reads ride the 'users' people-management door, writes are system-only so record surfaces cannot fabricate presence; no retain policy — presence purges with the account) + UserActivityStamp in user-server, invoked from userCache.create: the once-per-session-cookie-request session-cache build IS the interactive-transport seam, so background/seeded contexts (runInUserScope seeds session data directly and never passes through) can never stamp, categorically — no per-feature carve-outs. Machine accounts (isLoadedFromSource, e.g. the error bridge's per-poll login) are refused by the stamp even though their requests ride real sessions. Write behavior mirrors DbSessionStore.touch: throttled per user (5 min), fail-open (the promise never rejects; a request never waits on its own stamp), first-stamp races resolved by the unique index. Consumed by thought-server's usage report (lastActiveDay cutover rides that landing). Bite checks ran: the userCache call removed reddens the human-stamp outcome test; the machine refusal dropped reddens the machine test — both restored green. New suite UserActivityStamp.integration.test.ts (5): stamp lands through the real seam, one-row-per-user advance, machine refusal, throttle, missing-account guest no-op. Estate green on a dedicated emulator: user 45, user-server 122 (117 pre-existing + 5 new), auth 20, ui 50. ([bc39960](https://github.com/proteinjs/user/commit/bc39960204df9ae535a3c44646a16da05e622247))





# [1.13.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.12.1...@proteinjs/user@1.13.0) (2026-08-29)


### Bug Fixes

* AccessGrant well-formedness invariant — refuse a grant with no principal or resource id; session-less scope roots mint no grant ([a330784](https://github.com/proteinjs/user/commit/a330784543c3bfa989e86de15f50807260a3e42a))
* avatar photo fidelity — the server pipeline owns the one resize (founder fuzzy-avatar defect) ([27fb3b7](https://github.com/proteinjs/user/commit/27fb3b77361b1c4e3a0e9f1e2286c1ea9284069f))
* MachineAccounts harness meets db >=1.34.4 — getMachineAccounts maps the new {source, loader} declaration pairs; the test seeds namedObjectCache beside objectCache (objectsWithNames reads only the former — user's next CI red without this); the removal case models IN-PACKAGE removal (a surviving sibling declaration) per the ownership law boot([]) now deliberately protects. HONEST RESIDUE: the re-declare-after-removal leg still reds (sync INSERTs the existing machine-test-ops row instead of adopting — the new sync's adopt query vs the deactivated row's stamps; a user+db semantics call for the mint owners, exact repro in this suite) — 10/11 green, was 1/11 at origin/main against db 1.34.4 ([80f49e6](https://github.com/proteinjs/user/commit/80f49e664e7cbc83e19d092e69d42d7933652efe))


### Features

* admin-grant-only roles — a catalog declaration ('adminGrantOnly') the Roles service enforces at grant time: such a role can be granted only by a caller holding 'admin'; the ordinary 'roles' grant is refused, fail-closed, before any write or audit row. Revoke stays open to 'roles' holders (the break-glass de-escalation precedent). Motivated by the consumer compliance data-access grant: a user-admin must not be able to hand out access to encrypted-content decryption. ([5244bac](https://github.com/proteinjs/user/commit/5244bacb08dfc86a07ecc871927daf1efa80c9dc))





## [1.12.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.12.0...@proteinjs/user@1.12.1) (2026-08-29)


### Bug Fixes

* AccessGrant.principal names its reference table 'user', not the class name — UserTable.name is the class's static JS name ('UserTable'), which deserialize stamped onto every read-back principal, so principal.get() threw (Unable to find table: UserTable) and the admin grant table could never render principals as linked names. Stored cells are bare ids — verified against the live emulator (the raw principal cell is exactly the user id; nothing 'UserTable'-shaped in the row) — so the fix is declaration-only: zero data touched, zero DDL (same STRING(36) column). Tests: user-server emulator suite (stored-bare-id premise, read-back principal resolves the user record, admin/owner insert-gate id-equality pin) + user-ui admin grant-table linked-name rendering bound over the real declaration (the adminInvitedByRendering pattern). Red-before-green: the resolution and rendering legs fail at the pre-fix declaration ('UserTable' stamped on the reference; link at ?table=UserTable). ([037f3ef](https://github.com/proteinjs/user/commit/037f3efd316b56d557c044639f7cd8e044e7d313))





# [1.12.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.11.0...@proteinjs/user@1.12.0) (2026-08-29)


### Features

* invitedBy is a real user reference on the user and invite tables — retyped IN PLACE via ReferenceColumn width adoption (db 1.37.0's maxLength option at the column's original 255 width; a reference stores the same id bytes, so deployed rows read back unchanged and the schema sync sees zero DDL — verified against the emulator in @proteinjs/db-driver-spanner's ReferenceColumnAdoptWidth suite). Writers stamp references: sendInvite mints Reference(user, inviter id), createUser carries the invite's reference onto the new account (devLogin's null unchanged); the purge contract holds — a purged inviter leaves the reference dangling, which IS the pseudonymization. Admin payoff: the generic Users/Invites record tables render the inviter as their linked NAME via db-ui's ReferenceCellValue — bound over the real table declarations by the new user-ui suite. Floors: @proteinjs/db ^1.37.0 (user), @proteinjs/db-ui ^1.13.0 (ui); user-ui's jest config adopts the estate singleton pin user-server carries (CI-inert) ([1c5f32a](https://github.com/proteinjs/user/commit/1c5f32a2603f27c41e39e4cfc07f1c3ff17af827))





# [1.11.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.10.3...@proteinjs/user@1.11.0) (2026-08-28)


### Features

* hide password-reset token columns from the generic record UI — auth-internal state (server write paths only) has no business on the admin user table or form; ui.hidden at the schema like password ([4e61728](https://github.com/proteinjs/user/commit/4e6172866cf291b8e476001cf2c39f933a72b4fb))





## [1.10.3](https://github.com/proteinjs/user/compare/@proteinjs/user@1.10.2...@proteinjs/user@1.10.3) (2026-08-26)


### Bug Fixes

* MachineAccounts harness meets db >=1.34.4 — getMachineAccounts maps the new {source, loader} declaration pairs; the test seeds namedObjectCache beside objectCache (objectsWithNames reads only the former — user's next CI red without this); the removal case models IN-PACKAGE removal (a surviving sibling declaration) per the ownership law boot([]) now deliberately protects. HONEST RESIDUE: the re-declare-after-removal leg still reds (sync INSERTs the existing machine-test-ops row instead of adopting — the new sync's adopt query vs the deactivated row's stamps; a user+db semantics call for the mint owners, exact repro in this suite) — 10/11 green, was 1/11 at origin/main against db 1.34.4 ([895f5fe](https://github.com/proteinjs/user/commit/895f5fedf47064299f184e7a2a14068bd7acbdd0))





## [1.10.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.10.1...@proteinjs/user@1.10.2) (2026-08-26)


### Bug Fixes

* avatar photo fidelity — the server pipeline owns the one resize (founder fuzzy-avatar defect) ([629f411](https://github.com/proteinjs/user/commit/629f411ac614bfe0a1e5c326a647a6de9f212500))





## [1.10.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.10.0...@proteinjs/user@1.10.1) (2026-08-23)


### Bug Fixes

* adapt row-injection/zero-row guards to main's skipAccessGrantsEnabled() accessor ([0b5dc21](https://github.com/proteinjs/user/commit/0b5dc213d2de07cafdbb60f6fbd651de0b00cd58))
* browser root creation — pure permissionSource default, owner grant minted server-side post-insert ([a6bd1b8](https://github.com/proteinjs/user/commit/a6bd1b86823244009d4cba0a103d04ed80f27bb7))
* close SharedRecord/AccessGrant capability holes — escalation, row injection, silent refusal ([8343f17](https://github.com/proteinjs/user/commit/8343f17376cfd4063e6f10a2550ccdc5cc2f0eb1))
* close the AccessGrant DELETE door in the owner ceiling ([801009a](https://github.com/proteinjs/user/commit/801009a7c86a6ef1ae7157e19b697fdcb6b0e41f))
* invite links are durable multi-use capabilities — idempotent accept reconciles the grant up to the invite's level; minting requires admin on the resource ([4abb4cc](https://github.com/proteinjs/user/commit/4abb4cc9adacdaa91a499b3ad7134491948b038a))
* owner ceiling on AccessGrant/AccessInvite inserts — only an owner confers owner ([da90956](https://github.com/proteinjs/user/commit/da90956a9cff73a2838bd85c3302bb4416179bbd))





# [1.10.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.9.0...@proteinjs/user@1.10.0) (2026-08-19)


### Bug Fixes

* anchor skip-access-grants state on globalThis (duplicate-module-instance class) ([5faa559](https://github.com/proteinjs/user/commit/5faa5592fbafb27a2193d78f892113ab5aa8940c))


### Features

* auto-login after signup — the signup request now establishes the session ([c505e67](https://github.com/proteinjs/user/commit/c505e6742f9022b6eca23a42c2599e76009f299a))





# [1.9.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.8.0...@proteinjs/user@1.9.0) (2026-08-19)


### Features

* account deletion — deactivation + manifest, cancel-by-login, purge-retention seam, deletion emails ([6a309c3](https://github.com/proteinjs/user/commit/6a309c32211ad66453cdf3f1b5f558f69ddb883d))
* machine accounts as source records — user-table sync wiring, MachineAccount base, deactivation watcher, credential minting ([93deaa4](https://github.com/proteinjs/user/commit/93deaa44715e484fe98162718048913f5226196a))
* password hashing upgraded to argon2id with transparent per-login migration ([a137d6c](https://github.com/proteinjs/user/commit/a137d6c98f5cf750003046a4e0692c766c53f611))
* user account standing — status/deletion columns, deactivation auth gate, admin SetUserStatus service ([ca4d6f2](https://github.com/proteinjs/user/commit/ca4d6f284b1edcce8717f330988215c4507eb768))





# [1.8.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.7.2...@proteinjs/user@1.8.0) (2026-08-14)


### Features

* createScopedIndex passes unique through ([bf0a738](https://github.com/proteinjs/user/commit/bf0a7387540d797ea9ea789acaf921e9af832f6a))
* user avatars — photo/emoji schema, avatar mutations with session-cache refresh, shared /avatar route ([6af0bc5](https://github.com/proteinjs/user/commit/6af0bc5b34cf42fc3cc47706fc200fd8fdaa8d8d))





## [1.7.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.7.1...@proteinjs/user@1.7.2) (2026-08-14)

**Note:** Version bump only for package @proteinjs/user





## [1.5.11](https://github.com/proteinjs/user/compare/@proteinjs/user@1.5.10...@proteinjs/user@1.5.11) (2026-07-21)

**Note:** Version bump only for package @proteinjs/user





## [1.5.10](https://github.com/proteinjs/user/compare/@proteinjs/user@1.5.9...@proteinjs/user@1.5.10) (2026-07-21)


### Bug Fixes

* scoped queries/writes with no user in context fail loudly at the seam ([f1a00ca](https://github.com/proteinjs/user/commit/f1a00cab599a2b212391edd4d47ba274af453188))





## [1.5.5](https://github.com/proteinjs/user/compare/@proteinjs/user@1.5.4...@proteinjs/user@1.5.5) (2026-04-10)

**Note:** Version bump only for package @proteinjs/user





## [1.5.3](https://github.com/proteinjs/user/compare/@proteinjs/user@1.5.2...@proteinjs/user@1.5.3) (2026-04-08)


### Bug Fixes

* add --passWithNoTests to jest test script ([0f6ae5c](https://github.com/proteinjs/user/commit/0f6ae5c667c9932037448ea4bb6fc4f43c59190d))





# [1.5.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.4.0...@proteinjs/user@1.5.0) (2026-02-17)


### Features

* Added utility `createScopedIndex`. ([ed02520](https://github.com/proteinjs/user/commit/ed0252072786bb3f0d9cd7f158ee15958a443d05))





# [1.4.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.15...@proteinjs/user@1.4.0) (2026-01-04)


### Features

* Added `SharedRecordOptions` to enable the consuming table to specify a `permissionSourceTableName` and a `permissionSourceDefaultValue`. ([d627182](https://github.com/proteinjs/user/commit/d6271822ba1c73a7628eee342bfaaa42231d01e0))





## [1.3.12](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.11...@proteinjs/user@1.3.12) (2025-11-13)

**Note:** Version bump only for package @proteinjs/user





## [1.3.10](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.9...@proteinjs/user@1.3.10) (2025-10-09)


### Bug Fixes

* **shared-record:** use owner as default accessLevel when creating a record ([#12](https://github.com/proteinjs/user/issues/12)) ([95c8f22](https://github.com/proteinjs/user/commit/95c8f2266137a3bb17bacbf1590b1da33f0152ce))





## [1.3.9](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.8...@proteinjs/user@1.3.9) (2025-09-28)


### Bug Fixes

* restrict AccessGrant access to principals and resource admins ([#11](https://github.com/proteinjs/user/issues/11)) ([a311388](https://github.com/proteinjs/user/commit/a311388db1f03612e57ba1d85d0b3d70d9524736))





## [1.3.7](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.6...@proteinjs/user@1.3.7) (2025-09-27)


### Bug Fixes

* remove circular cascade delete ([#10](https://github.com/proteinjs/user/issues/10)) ([0622ac3](https://github.com/proteinjs/user/commit/0622ac307b1641cab8e87d390446f172de6a3eed))
* remove index on AccessGrants ([d3e4576](https://github.com/proteinjs/user/commit/d3e4576b33cde0c321099b7eaadd58dc42974663))





## [1.3.6](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.5...@proteinjs/user@1.3.6) (2025-09-25)


### Bug Fixes

* export AccessGrant ([3d6038d](https://github.com/proteinjs/user/commit/3d6038d2ca1b06ca09a9dab9bd2b5250f136ce8e))





## [1.3.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.3.0...@proteinjs/user@1.3.1) (2025-08-27)


### Bug Fixes

* add auth prop to Access tables ([#7](https://github.com/proteinjs/user/issues/7)) ([a93ba88](https://github.com/proteinjs/user/commit/a93ba8834c69ea78ce4e6512df401a197a16915b))





# [1.3.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.2.17...@proteinjs/user@1.3.0) (2025-08-26)


### Features

* SharedRecord column type ([#5](https://github.com/proteinjs/user/issues/5)) [skip ci] ([d320303](https://github.com/proteinjs/user/commit/d320303db6a209bd11f08845edff61b136d09859))
* **user:** invites that create access grants when accepted ([#6](https://github.com/proteinjs/user/issues/6)) ([5ee1965](https://github.com/proteinjs/user/commit/5ee196519ebd08ca215aad75257af3b1fc60f778))





## [1.2.9](https://github.com/proteinjs/user/compare/@proteinjs/user@1.2.6...@proteinjs/user@1.2.9) (2025-02-07)


### Bug Fixes

* add table param to defaultValue, update params for db changes ([#3](https://github.com/proteinjs/user/issues/3)) ([c98e5dc](https://github.com/proteinjs/user/commit/c98e5dcc4a09bf27bfd2cdd877eb0a15b952c56a))





# [1.2.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.1.11...@proteinjs/user@1.2.0) (2024-10-21)


### Features

* added ability to specify globally-accessible scopes for the `scope` column ([b5de6c5](https://github.com/proteinjs/user/commit/b5de6c58f9c4d3dbb0288132699aeaf164b2bf05))





## [1.1.4](https://github.com/proteinjs/user/compare/@proteinjs/user@1.1.3...@proteinjs/user@1.1.4) (2024-08-16)

**Note:** Version bump only for package @proteinjs/user





# [1.1.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.39...@proteinjs/user@1.1.0) (2024-08-06)


### Features

* add invite feature and SignupService ([50545d3](https://github.com/proteinjs/user/commit/50545d39c19238e9e1b3ec67c789c3c161860dc8))





## [1.0.36](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.35...@proteinjs/user@1.0.36) (2024-07-20)

**Note:** Version bump only for package @proteinjs/user





## [1.0.34](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.33...@proteinjs/user@1.0.34) (2024-07-12)

**Note:** Version bump only for package @proteinjs/user





## [1.0.27](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.26...@proteinjs/user@1.0.27) (2024-06-27)


### Bug Fixes

* update test to include get table ([3c6d8f1](https://github.com/proteinjs/user/commit/3c6d8f15c183ccf7171cfcb1975e7cef0a2ee7c0))





## [1.0.14](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.13...@proteinjs/user@1.0.14) (2024-05-10)


### Bug Fixes

* add .md file type to lint ignore files ([372c51f](https://github.com/proteinjs/user/commit/372c51fdc0a48c8559321862e3b7cebe05e4955d))





## [1.0.13](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.12...@proteinjs/user@1.0.13) (2024-05-10)

### Bug Fixes

- add linting and lint all files ([71defcd](https://github.com/proteinjs/user/commit/71defcd78dc479d2eef1f624c746c879f4e31daa))

## [1.0.11](https://github.com/proteinjs/user/compare/@proteinjs/user@1.0.10...@proteinjs/user@1.0.11) (2024-05-09)

### Bug Fixes

- do not name a column the same name as a table ([1442a9f](https://github.com/proteinjs/user/commit/1442a9f665f88feafa8ccb83631ef2fb7d741f20))

## 1.0.1 (2024-04-19)

**Note:** Version bump only for package @proteinjs/user
