# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.13.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.13.1...@proteinjs/user-ui@1.13.2) (2026-12-12)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.13.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.13.0...@proteinjs/user-ui@1.13.1) (2026-12-03)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.13.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.8...@proteinjs/user-ui@1.13.0) (2026-11-25)


### Features

* **user-ui:** the log-in page shows a product's own line under Forgot password ([4f345d6](https://github.com/proteinjs/user/commit/4f345d62cb7090f7085cb30a79258493a5514639))





## [1.12.8](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.7...@proteinjs/user-ui@1.12.8) (2026-10-29)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.12.7](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.6...@proteinjs/user-ui@1.12.7) (2026-10-29)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.12.6](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.5...@proteinjs/user-ui@1.12.6) (2026-10-16)


### Bug Fixes

* **server:** floor @proteinjs/db at ^1.55.0 (the row reader that seats by column name alone) and the Spanner driver at ^1.35.4 ([17daed9](https://github.com/proteinjs/user/commit/17daed9325d0638652be54e5ea3a48e65002d1f3))





## [1.12.5](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.4...@proteinjs/user-ui@1.12.5) (2026-10-15)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.12.4](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.3...@proteinjs/user-ui@1.12.4) (2026-10-03)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.12.3](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.2...@proteinjs/user-ui@1.12.3) (2026-10-02)


### Bug Fixes

* **user-ui:** annotate the two form customizations' table fields so the declaration emit is portable ([900b033](https://github.com/proteinjs/user/commit/900b0335b92c92fd39924ceff5c23ec1647e8c3c))





## [1.12.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.1...@proteinjs/user-ui@1.12.2) (2026-09-30)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.12.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.12.0...@proteinjs/user-ui@1.12.1) (2026-09-28)


### Bug Fixes

* **ui:** sign-in and sign-up enter the app by replacing the auth page in history ([2982b7e](https://github.com/proteinjs/user/commit/2982b7e75674f747f331401105eba7d0032a76ee))





# [1.12.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.11.4...@proteinjs/user-ui@1.12.0) (2026-09-25)


### Bug Fixes

* **user-ui:** a 429 on the sign-in, sign-up and reset doors reads as the throttle's answer ([b5fb788](https://github.com/proteinjs/user/commit/b5fb7882440ab4047b2964df091517e0c1573216))


### Features

* the login page gains a message seat read from the arrival's location state ([fbe6c76](https://github.com/proteinjs/user/commit/fbe6c761dbd4eeb718d8c2899498c69c56212bdf))





## [1.11.4](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.11.3...@proteinjs/user-ui@1.11.4) (2026-09-24)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.11.3](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.11.2...@proteinjs/user-ui@1.11.3) (2026-09-24)


### Bug Fixes

* sign-in and reset throttles ([8fb6cdb](https://github.com/proteinjs/user/commit/8fb6cdbe97048e3f509fbb6ffbc481b075d5f75b))





## [1.11.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.11.1...@proteinjs/user-ui@1.11.2) (2026-09-24)


### Bug Fixes

* **ui:** the sign-in form reads its fields at submit ([b0eda61](https://github.com/proteinjs/user/commit/b0eda61cf9f6a990179f83a8fd4edb045af22c57))





## [1.11.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.11.0...@proteinjs/user-ui@1.11.1) (2026-09-20)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.11.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.10.2...@proteinjs/user-ui@1.11.0) (2026-09-17)


### Bug Fixes

* **invites:** the invite record form drops the generic Save — the table's db doors close generic writes, so it could only ever fail; the row's acts are Resend and Revoke ([2eca245](https://github.com/proteinjs/user/commit/2eca2451d63b764d558bc42214166ab18b27e304))


### Features

* **invites:** a re-send door on SignupService — the standing token retired, a fresh one minted on the same row and emailed again; a Resend act on the invite record form ([b3b54e3](https://github.com/proteinjs/user/commit/b3b54e3f8728d856e8632d7a8e2688b549cb82d9))





## [1.10.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.10.1...@proteinjs/user-ui@1.10.2) (2026-09-13)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.10.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.10.0...@proteinjs/user-ui@1.10.1) (2026-09-12)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.10.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.6...@proteinjs/user-ui@1.10.0) (2026-09-12)


### Features

* **presence:** last active = HUMAN INPUT — the page reports a person's pointer/key/touch/wheel through the new UserPresenceService, the ONE door onto user_activity; the per-request session build no longer stamps ([3dc355f](https://github.com/proteinjs/user/commit/3dc355fad62f2a964ebc1361c881f3c76490b55b))





## [1.9.6](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.5...@proteinjs/user-ui@1.9.6) (2026-09-03)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.9.5](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.4...@proteinjs/user-ui@1.9.5) (2026-09-02)


### Bug Fixes

* floor @proteinjs/db at ^1.43.0 (user/server/ui) — the R5 db mint is where soft-removal re-adoption ships; the publish run's red MachineAccounts renamed-email leg was CI resolving the lock's 1.41.0 (in-range for the ^1.41.0 floor), whose loader has no declared-id re-claim — the natural-key read misses the soft-removed row under its old email and bare-INSERTs the declared id into the kept row's PK (deterministic version skew, not an emulator race; the pool-pressure warnings were noise). Pristine CI-replica install at 1.41.0 reproduces the collision byte-for-byte; the bumped floors re-resolve 1.43.0 over the same untouched locks (CI's install + lock-commit step land the pins) and go green: server 25/25 suites 134/134, user 10/10 47/47, ui 10/10 50/50. Aligns with the published db family (db-ui 1.16.2 / db-file 1.7.12 / db-driver-spanner 1.29.0 / db-driver-knex 1.13.3 all floor db ^1.43.0) ([4a08c6f](https://github.com/proteinjs/user/commit/4a08c6f5dab926adf26b41fc7030f637974da746))





## [1.9.4](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.3...@proteinjs/user-ui@1.9.4) (2026-09-02)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.9.3](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.2...@proteinjs/user-ui@1.9.3) (2026-09-01)


### Bug Fixes

* user-ui rides the same db family — floors db ^1.41.0 / db-ui ^1.16.0 / ui ^4.14.0 ([fda38a6](https://github.com/proteinjs/user/commit/fda38a67071833afa1a4a5ef81128d4b68d5afc2))





## [1.9.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.1...@proteinjs/user-ui@1.9.2) (2026-08-31)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.9.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.9.0...@proteinjs/user-ui@1.9.1) (2026-08-31)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.9.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.8.1...@proteinjs/user-ui@1.9.0) (2026-08-29)


### Features

* export the auth-surface building blocks from user-ui + multiline/helper support on AuthTextField ([657c016](https://github.com/proteinjs/user/commit/657c01682f73418b21959809a8d53b966c35f140))
* user record form shows roles (grant/revoke through the Roles service) and read-only status ([89c25f5](https://github.com/proteinjs/user/commit/89c25f56eba793a5b2976d1bfa5ebee7d321a8cb))





## [1.8.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.8.0...@proteinjs/user-ui@1.8.1) (2026-08-29)


### Bug Fixes

* AccessGrant.principal names its reference table 'user', not the class name — UserTable.name is the class's static JS name ('UserTable'), which deserialize stamped onto every read-back principal, so principal.get() threw (Unable to find table: UserTable) and the admin grant table could never render principals as linked names. Stored cells are bare ids — verified against the live emulator (the raw principal cell is exactly the user id; nothing 'UserTable'-shaped in the row) — so the fix is declaration-only: zero data touched, zero DDL (same STRING(36) column). Tests: user-server emulator suite (stored-bare-id premise, read-back principal resolves the user record, admin/owner insert-gate id-equality pin) + user-ui admin grant-table linked-name rendering bound over the real declaration (the adminInvitedByRendering pattern). Red-before-green: the resolution and rendering legs fail at the pre-fix declaration ('UserTable' stamped on the reference; link at ?table=UserTable). ([037f3ef](https://github.com/proteinjs/user/commit/037f3efd316b56d557c044639f7cd8e044e7d313))





# [1.8.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.7.3...@proteinjs/user-ui@1.8.0) (2026-08-29)


### Features

* invitedBy is a real user reference on the user and invite tables — retyped IN PLACE via ReferenceColumn width adoption (db 1.37.0's maxLength option at the column's original 255 width; a reference stores the same id bytes, so deployed rows read back unchanged and the schema sync sees zero DDL — verified against the emulator in @proteinjs/db-driver-spanner's ReferenceColumnAdoptWidth suite). Writers stamp references: sendInvite mints Reference(user, inviter id), createUser carries the invite's reference onto the new account (devLogin's null unchanged); the purge contract holds — a purged inviter leaves the reference dangling, which IS the pseudonymization. Admin payoff: the generic Users/Invites record tables render the inviter as their linked NAME via db-ui's ReferenceCellValue — bound over the real table declarations by the new user-ui suite. Floors: @proteinjs/db ^1.37.0 (user), @proteinjs/db-ui ^1.13.0 (ui); user-ui's jest config adopts the estate singleton pin user-server carries (CI-inert) ([1c5f32a](https://github.com/proteinjs/user/commit/1c5f32a2603f27c41e39e4cfc07f1c3ff17af827))





## [1.7.3](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.7.2...@proteinjs/user-ui@1.7.3) (2026-08-28)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.7.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.7.1...@proteinjs/user-ui@1.7.2) (2026-08-27)


### Bug Fixes

* AuthMessagePanel keeps the login form's column — an optional read-only field carries the fixed value the status is about (e.g. the waitlist confirmation's email), so status pages render title, field, action instead of floating two text lines over a lone button ([d156bee](https://github.com/proteinjs/user/commit/d156bee5e4178ea7394c3df4aed62444dbde2ff6))





## [1.7.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.7.0...@proteinjs/user-ui@1.7.1) (2026-08-26)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.7.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.6.1...@proteinjs/user-ui@1.7.0) (2026-08-26)


### Features

* export the auth-surface building blocks from user-ui + multiline/helper support on AuthTextField ([aa053bf](https://github.com/proteinjs/user/commit/aa053bf897531e39f4cc97c020a50fce70a6fc74))





## [1.6.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.6.0...@proteinjs/user-ui@1.6.1) (2026-08-23)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.6.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.5.1...@proteinjs/user-ui@1.6.0) (2026-08-19)


### Bug Fixes

* invite signup renders the invite email — password managers were saving the name as the username ([918dd98](https://github.com/proteinjs/user/commit/918dd9845627d18349b2d3debff79d3064ecf05a))
* the password-reset form renders the account email — password managers had no identifier to update the credential by ([456176a](https://github.com/proteinjs/user/commit/456176accf2960461e1f554e7a20e62ee2d0f08f))


### Features

* auto-login after signup — the signup request now establishes the session ([c505e67](https://github.com/proteinjs/user/commit/c505e6742f9022b6eca23a42c2599e76009f299a))





## [1.5.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.5.0...@proteinjs/user-ui@1.5.1) (2026-08-19)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.5.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.4.2...@proteinjs/user-ui@1.5.0) (2026-08-14)


### Features

* modernize the logged-out auth surfaces (login, signup, forgot/reset password) ([215002e](https://github.com/proteinjs/user/commit/215002eb59cc71061bd07accd8750d801d51c4f4))





## [1.4.2](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.4.1...@proteinjs/user-ui@1.4.2) (2026-08-14)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.29](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.28...@proteinjs/user-ui@1.2.29) (2026-07-21)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.28](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.27...@proteinjs/user-ui@1.2.28) (2026-07-21)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.22](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.21...@proteinjs/user-ui@1.2.22) (2026-04-10)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.20](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.19...@proteinjs/user-ui@1.2.20) (2026-04-08)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.17](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.16...@proteinjs/user-ui@1.2.17) (2026-02-17)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.16](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.15...@proteinjs/user-ui@1.2.16) (2026-01-04)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.12](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.11...@proteinjs/user-ui@1.2.12) (2025-11-13)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.10](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.9...@proteinjs/user-ui@1.2.10) (2025-10-09)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.9](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.8...@proteinjs/user-ui@1.2.9) (2025-09-28)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.7](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.6...@proteinjs/user-ui@1.2.7) (2025-09-27)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.6](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.5...@proteinjs/user-ui@1.2.6) (2025-09-25)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.2.1](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.2.0...@proteinjs/user-ui@1.2.1) (2025-08-27)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.2.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.1.32...@proteinjs/user-ui@1.2.0) (2025-08-26)


### Features

* SharedRecord column type ([#5](https://github.com/proteinjs/user/issues/5)) [skip ci] ([d320303](https://github.com/proteinjs/user/commit/d320303db6a209bd11f08845edff61b136d09859))





## [1.1.29](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.1.28...@proteinjs/user-ui@1.1.29) (2025-05-08)


### Bug Fixes

* Redirect successful signup to login page ([ccc8222](https://github.com/proteinjs/user/commit/ccc8222a2f6e4f1b017d9313ae12a03238e296ba))





## [1.1.23](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.1.20...@proteinjs/user-ui@1.1.23) (2025-02-07)


### Bug Fixes

* add table param to defaultValue, update params for db changes ([#3](https://github.com/proteinjs/user/issues/3)) ([c98e5dc](https://github.com/proteinjs/user/commit/c98e5dcc4a09bf27bfd2cdd877eb0a15b952c56a))





## [1.1.14](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.1.13...@proteinjs/user-ui@1.1.14) (2024-10-21)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.1.4](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.1.3...@proteinjs/user-ui@1.1.4) (2024-08-16)

**Note:** Version bump only for package @proteinjs/user-ui





# [1.1.0](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.41...@proteinjs/user-ui@1.1.0) (2024-08-06)


### Features

* add invite feature and SignupService ([50545d3](https://github.com/proteinjs/user/commit/50545d39c19238e9e1b3ec67c789c3c161860dc8))





## [1.0.38](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.37...@proteinjs/user-ui@1.0.38) (2024-07-20)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.0.36](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.35...@proteinjs/user-ui@1.0.36) (2024-07-12)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.0.27](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.26...@proteinjs/user-ui@1.0.27) (2024-06-27)

**Note:** Version bump only for package @proteinjs/user-ui





## [1.0.14](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.13...@proteinjs/user-ui@1.0.14) (2024-05-10)


### Bug Fixes

* add .md file type to lint ignore files ([372c51f](https://github.com/proteinjs/user/commit/372c51fdc0a48c8559321862e3b7cebe05e4955d))





## [1.0.13](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.12...@proteinjs/user-ui@1.0.13) (2024-05-10)

### Bug Fixes

- add linting and lint all files ([71defcd](https://github.com/proteinjs/user/commit/71defcd78dc479d2eef1f624c746c879f4e31daa))

## [1.0.11](https://github.com/proteinjs/user/compare/@proteinjs/user-ui@1.0.10...@proteinjs/user-ui@1.0.11) (2024-05-09)

**Note:** Version bump only for package @proteinjs/user-ui

## 1.0.1 (2024-04-19)

**Note:** Version bump only for package @proteinjs/user-ui
