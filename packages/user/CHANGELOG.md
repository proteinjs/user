# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [1.29.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.28.3...@proteinjs/user@1.29.0) (2026-12-29)


### Features

* after Create account, the log-in page shows Confirm your email with the address the link went to ([cc2f97c](https://github.com/proteinjs/user/commit/cc2f97c39c7398e42893ac893390fbfe1fc2a173))





## [1.28.3](https://github.com/proteinjs/user/compare/@proteinjs/user@1.28.2...@proteinjs/user@1.28.3) (2026-12-29)


### Performance Improvements

* **user:** the session table declares an index on the session id ([0b9ff09](https://github.com/proteinjs/user/commit/0b9ff09c8cbb68b5daf624e63a9ec45664620cdb))





## [1.28.2](https://github.com/proteinjs/user/compare/@proteinjs/user@1.28.1...@proteinjs/user@1.28.2) (2026-12-26)

**Note:** Version bump only for package @proteinjs/user





## [1.28.1](https://github.com/proteinjs/user/compare/@proteinjs/user@1.28.0...@proteinjs/user@1.28.1) (2026-12-26)

**Note:** Version bump only for package @proteinjs/user





# [1.28.0](https://github.com/proteinjs/user/compare/@proteinjs/user@1.27.0...@proteinjs/user@1.28.0) (2026-12-20)


### Bug Fixes

* **confirm-email:** the confirm route keeps a mailed link for the one log-in that follows, and the page keeps nothing in the browser ([f87a96c](https://github.com/proteinjs/user/commit/f87a96c8d027b71fd6538f0901f3f981e3e20f08))
* **sign-in:** a page offers a passkey only where a ceremony could start in its window, and the note of a way that cannot be used closes at a press anywhere ([6c73b9b](https://github.com/proteinjs/user/commit/6c73b9b3748c4bb8f18198ae5234f12e6e82bb2a))
* **sign-in:** a return that took too long lands on the page it began on, with one plain line ([5d7a26e](https://github.com/proteinjs/user/commit/5d7a26e36ab949122eb5811f38ec72a2ebd608b2))
* **user-server:** a sign-up's email must be an email address, and the sign-in pages' facts are written as values ([f465a30](https://github.com/proteinjs/user/commit/f465a302916806429444747aa573d3efe7e218bd))
* **user-server:** Microsoft's rule on a proven email is three things, and a library that cannot load is raised ([6d647a0](https://github.com/proteinjs/user/commit/6d647a0271472980c8e4e5644ef6ee947c17da70))
* **user-ui:** the waiting screen leaves once its session has ended somewhere else ([235557c](https://github.com/proteinjs/user/commit/235557c373811cde1ba7c28c358abb3534b5e301))
* **user:** a GET at the sign-out path is refused with 405 and ends nothing ([9d373d5](https://github.com/proteinjs/user/commit/9d373d518e75d6f5301f5681e85d29c7d5806c96))
* **user:** a passkey act answers without waiting for its mail; a session holds one open step per act ([0db1b35](https://github.com/proteinjs/user/commit/0db1b35f33bdab15fd3b6f5a6ebc77d88bf113d0))
* **user:** a reset's confirmation is refused before its step is written; one owner of who may reset whose passkeys ([828979a](https://github.com/proteinjs/user/commit/828979ab22f15cf0de7a45ab5c536d5cf27460e9))
* **user:** a scoped table's accessible scopes are for reading ([92daf88](https://github.com/proteinjs/user/commit/92daf88f653fdf6d21aac01174581ad1999316b4))
* **user:** an administrative account's address is an admin's to change; round 1's residuals closed ([679b58b](https://github.com/proteinjs/user/commit/679b58b4287e78fdbb83444622f74555e37ee278))
* **user:** one owner of the guard on an administrative account's identity; the catalog's third mark; the policy's one list ([b950f98](https://github.com/proteinjs/user/commit/b950f985c65e453ee352eac47c74cc96a5bb8911))
* **user:** the user table has no generic write door on either api; the session's edges honored; the mailed tokens tightened ([53c9c1e](https://github.com/proteinjs/user/commit/53c9c1eeba4c07a3a4eb07473238696bc508f48d))


### Features

* **server:** a deletion takes one confirmation, and the list says which proofs an account may give ([1c605c8](https://github.com/proteinjs/user/commit/1c605c82d1d71403c93d5aca992e2fe933ce1400))
* **sign-in:** the server keeps where a sign-in returns to for an account that waits, and answers it once with the confirmation ([3dd887e](https://github.com/proteinjs/user/commit/3dd887eaf5a39044546648d30db5182eb9cd2698))
* **user-server, user-ui:** Apple is a company a person can sign in with, and a product may name the size of a company's mark ([27d554f](https://github.com/proteinjs/user/commit/27d554f3ee9b849cf919c94d726c857c296a85c7))
* **user-server:** a log-in by a passkey alone, with nothing typed, where a product turns passkeys on for every account ([58fe637](https://github.com/proteinjs/user/commit/58fe637d1f8d4c6813a4c077b8e85e8848a3b298))
* **user-server:** a person signs in with a company: the start, the callback and the finish ([876376a](https://github.com/proteinjs/user/commit/876376aec53678d4610041f899156a42f86087c0))
* **user-server:** a product says which companies a person can sign in with, and the page is told their keys ([e88ed55](https://github.com/proteinjs/user/commit/e88ed5594413f8d714336243233147902985107e))
* **user-server:** a sign-up without an invite asks an email and a password, and a signed-in request makes nothing ([698728e](https://github.com/proteinjs/user/commit/698728e7331b0fe914c5d4fee0f3751431b3da9b))
* **user-server:** a try at signing in with a company is a row of the challenge table ([a8e80f3](https://github.com/proteinjs/user/commit/a8e80f378dfc31035c1a9cc14290020b4616695d))
* **user-server:** an account is told by mail when a log-in joins a sign-in at a company to it ([bf60370](https://github.com/proteinjs/user/commit/bf603707c77fe37c4a17f43395eddad7e14c354e))
* **user-server:** an account that must use a passkey logs in with it alone ([8ddc47d](https://github.com/proteinjs/user/commit/8ddc47d489968d6493682fe4eb0a663786b6bef0))
* **user-server:** an account that need not use a passkey confirms an add or a removal with a passkey or its password ([735ef3b](https://github.com/proteinjs/user/commit/735ef3bc4210aa5d821ee40b3b3f7480412ac93f))
* **user-server:** the email confirmation is asked of an account as it is made, and of no account made before ([230de26](https://github.com/proteinjs/user/commit/230de264e56b9aeea509474890dfc71cb3c0d608))
* **user-server:** the endings of a sign-in with a company by name, and the joining rules ([4c120fe](https://github.com/proteinjs/user/commit/4c120fe8b7eebeefae0cda9f80bf7ff70c582da5))
* **user-server:** the passkey list says whether a page may ask for a passkey right after a log-in ([933c46f](https://github.com/proteinjs/user/commit/933c46f808a2c1b722a484cc65274d3f3a281b51))
* **user-server:** what a company's answer proved is kept for one log-in, as a row of the challenge table ([11e7b0c](https://github.com/proteinjs/user/commit/11e7b0c90a644e5b29b5e58b88ca0556dc4b4cd7))
* **user-server:** what a session that waits for its email confirmation can still reach of its own account ([b9b3d73](https://github.com/proteinjs/user/commit/b9b3d7387ac559a13ee6bd98df84d081b4ed0243))
* **user-server:** where the confirmation is asked, the link confirms only in its account's own session ([4c33807](https://github.com/proteinjs/user/commit/4c33807aeb222ad0f49ee305b43518835b34681a))
* **user, user-server, user-ui:** a sign-in with a company confirms the deletion of an account, and the company is told ([e3b5189](https://github.com/proteinjs/user/commit/e3b51898e76e73ff0147f919f2ca457f7ad2d274))
* **user, user-server:** a sheet of the device's own signs a person in with a company ([0d5b088](https://github.com/proteinjs/user/commit/0d5b088ff2e9230ad35e2c392cb74bd1ad56d246))
* **user, user-server:** a sign-in with a company makes an account ([3d69e46](https://github.com/proteinjs/user/commit/3d69e46a7dff2b818b4a9809af45d48536590d69))
* **user, user-server:** a sign-in with a company returns to the product's own app ([4e67dbd](https://github.com/proteinjs/user/commit/4e67dbd4c852d65d140151d799b482d12ae681ff))
* **user, user-server:** a signed-in person whose account holds no password asks for the mail that sets one ([f593182](https://github.com/proteinjs/user/commit/f593182c2e4fdb4cc68b199d228cf6db3f70d4b1))
* **user, user-server:** an account may hold no password ([5dd7788](https://github.com/proteinjs/user/commit/5dd7788287c2bdb30a2021f4a06ee3f3e5dc62ec))
* **user, user-server:** an account that holds no password confirms its acts with a company it is tied to ([e31569f](https://github.com/proteinjs/user/commit/e31569f8834d30ce5a5f8df480bb1964eea4370d))
* **user, user-server:** an admin's act that takes a confirmation away leaves the account not asked to confirm ([cd72031](https://github.com/proteinjs/user/commit/cd720311168f9739924aadb1b60d509f62554858))
* **user:** a machine credential's mint writes its audit row, in one transaction with the credential ([8a4a588](https://github.com/proteinjs/user/commit/8a4a588782ac30379701ea9cc77540b7fb97fc07))
* **user:** a page can ask whether this device itself can make a passkey ([9d31f9c](https://github.com/proteinjs/user/commit/9d31f9c1475b47d815c07ddaab732a3c25267268))
* **user:** a person's own passkeys, and an admin's reset of another person's ([d63a406](https://github.com/proteinjs/user/commit/d63a40640e13c2c7b1c7a83cf71831e0e282205f))
* **user:** a step that adds a passkey keeps what the device answered ([fa12f66](https://github.com/proteinjs/user/commit/fa12f66ec17c666a76e13377bb795cfebde297dc))
* **user:** a table that ties a sign-in at a company to one account ([0096f87](https://github.com/proteinjs/user/commit/0096f877fd15d58586b99ffa5eb016d16ecd4e2f))
* **user:** adding a passkey opens to every account where a product turns passkeys on, and the list says what a page may offer ([f38fafc](https://github.com/proteinjs/user/commit/f38fafc54baa1ea96be51aac5048ff85a9b60915))
* **user:** an address a company does not prove still makes an account, which waits for its confirmation ([2ffa682](https://github.com/proteinjs/user/commit/2ffa68298d8baec1ede00a73a0dde6a8278f9dc6))
* **user:** every page says at load whether sign-up is open ([4faa1ce](https://github.com/proteinjs/user/commit/4faa1ce0c16532f7014481f841e3926e5cbf4b80))
* **user:** one home for the name of the header of a log-in made where its page showed what was kept for it ([70b8bb0](https://github.com/proteinjs/user/commit/70b8bb037b98816b52e6e0732da775b4cc57003e))
* **user:** PasskeyCeremonies answers at once whether a passkey can start here, with the product's word ([cd3d9c3](https://github.com/proteinjs/user/commit/cd3d9c38d21233df5c89f0d212275598bf1a4ec5))
* **user:** the admin's count answers whether the account must use a passkey and whether the caller may reset it ([260ff3a](https://github.com/proteinjs/user/commit/260ff3a32bd71e71aa6ebe8511726903e44a334e))
* **user:** the indexes the passkey step reads by; the catalog's administrative mark pinned at its owner ([25bc18b](https://github.com/proteinjs/user/commit/25bc18ba562ab35007e4b979243f0a7383f45e54))
* **user:** the login page runs the passkey step, and the client carries it ([66f79ec](https://github.com/proteinjs/user/commit/66f79ec2c2984c63e6a9de2fdc6902e78ce7c595))
* **user:** the passkey and sign-in challenge tables, with no door on either api ([ddcc353](https://github.com/proteinjs/user/commit/ddcc353660b13a93e2b4c62fed248d48970a25b7))
* **user:** the rule that keeps a return address on this site has one home, read by a page and by the server ([34d3c37](https://github.com/proteinjs/user/commit/34d3c378c9d0dcbbf6d79c184ef28b38ff5b5d36))
* **user:** the sign-in pages' fact says where passkeys are on for every account ([125d907](https://github.com/proteinjs/user/commit/125d907bdafa11c4c01ab63c8a7f0e37c6bf02ef))
* **user:** the WebAuthn libraries a passkey second factor is built on ([94a6d16](https://github.com/proteinjs/user/commit/94a6d16024be0e4da8be8fdec54b7f822f90bf44))
* **user:** the words of the device's own unlock have one home ([05d10ec](https://github.com/proteinjs/user/commit/05d10ec279a32fae1e537eb48671e681aebd0cba))
* **user:** what begins an add of a passkey is declared once, beside the service's declaration ([772c24c](https://github.com/proteinjs/user/commit/772c24ccafd19c88e979341b41444b399e37118c))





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
