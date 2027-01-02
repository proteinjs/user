# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.30.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.30.0...@proteinjs/user-server@1.30.1) (2027-01-02)

**Note:** Version bump only for package @proteinjs/user-server





# [1.30.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.29.3...@proteinjs/user-server@1.30.0) (2026-12-29)


### Features

* after Create account, the log-in page shows Confirm your email with the address the link went to ([cc2f97c](https://github.com/proteinjs/user/commit/cc2f97c39c7398e42893ac893390fbfe1fc2a173))
* **server:** a sign-up answers first and mails after, and hashes the typed password once on every road ([65a587e](https://github.com/proteinjs/user/commit/65a587ede98399603633f8781504f7e0b2b5cd90))





## [1.29.3](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.29.2...@proteinjs/user-server@1.29.3) (2026-12-29)

**Note:** Version bump only for package @proteinjs/user-server





## [1.29.2](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.29.1...@proteinjs/user-server@1.29.2) (2026-12-26)

**Note:** Version bump only for package @proteinjs/user-server





## [1.29.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.29.0...@proteinjs/user-server@1.29.1) (2026-12-26)

**Note:** Version bump only for package @proteinjs/user-server





# [1.29.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.28.4...@proteinjs/user-server@1.29.0) (2026-12-20)


### Bug Fixes

* **confirm-email:** the confirm route keeps a mailed link for the one log-in that follows, and the page keeps nothing in the browser ([f87a96c](https://github.com/proteinjs/user/commit/f87a96c8d027b71fd6538f0901f3f981e3e20f08))
* **sign-in:** a reset that was not confirmed is answered in the words the other acts use ([7678447](https://github.com/proteinjs/user/commit/7678447267d13a3a19e56401fd97cf7526cd5fb7))
* **sign-in:** a return that took too long lands on the page it began on, with one plain line ([5d7a26e](https://github.com/proteinjs/user/commit/5d7a26e36ab949122eb5811f38ec72a2ebd608b2))
* **user-server:** a session is saved by the log-in that makes it or not at all ([bbd60ae](https://github.com/proteinjs/user/commit/bbd60ae6fb5ba9d0f1454237647b7122cbaf595e))
* **user-server:** a session that is ended stays ended ([9157c47](https://github.com/proteinjs/user/commit/9157c47c781ea17a0c657a33276f328e426a3549))
* **user-server:** a session that is ended stays ended, and a session made on a password stands only while the account holds it ([55b3b51](https://github.com/proteinjs/user/commit/55b3b5181b36cc0c118bd2f81ec4bf850582ce4c))
* **user-server:** a sign-up that starts an account over ends its sessions through the one class ([ee108dc](https://github.com/proteinjs/user/commit/ee108dc73c1057a1aeeb50d485610841938b359e))
* **user-server:** a sign-up's email must be an email address, and the sign-in pages' facts are written as values ([f465a30](https://github.com/proteinjs/user/commit/f465a302916806429444747aa573d3efe7e218bd))
* **user-server:** a welcome mail that cannot be sent no longer fails the sign-up ([1d16f86](https://github.com/proteinjs/user/commit/1d16f86913eeef5caf8940562acd62a19325624c))
* **user-server:** Microsoft's rule on a proven email is three things, and a library that cannot load is raised ([6d647a0](https://github.com/proteinjs/user/commit/6d647a0271472980c8e4e5644ef6ee947c17da70))
* **user-server:** the log-in and sign-up routes read a JSON body and no other ([7767de5](https://github.com/proteinjs/user/commit/7767de5929b50f4a588adb35aeaade0d1cb6f37f))
* **user-server:** two sign-ups for one address at the same moment end as two in a row ([f788901](https://github.com/proteinjs/user/commit/f788901411e0cc85961635a805b6fff77f397dda))
* **user-ui:** the waiting screen leaves once its session has ended somewhere else ([235557c](https://github.com/proteinjs/user/commit/235557c373811cde1ba7c28c358abb3534b5e301))
* **user:** a GET at the sign-out path is refused with 405 and ends nothing ([9d373d5](https://github.com/proteinjs/user/commit/9d373d518e75d6f5301f5681e85d29c7d5806c96))
* **user:** a passkey act answers without waiting for its mail; a session holds one open step per act ([0db1b35](https://github.com/proteinjs/user/commit/0db1b35f33bdab15fd3b6f5a6ebc77d88bf113d0))
* **user:** a passkey step that cannot open its session answers restart; the built-in default admin is refused where passkeys are required ([322a5dc](https://github.com/proteinjs/user/commit/322a5dc7fc22a1655c7e59cf6b31e56299902b87))
* **user:** a reset's confirmation is refused before its step is written; one owner of who may reset whose passkeys ([828979a](https://github.com/proteinjs/user/commit/828979ab22f15cf0de7a45ab5c536d5cf27460e9))
* **user:** a session's sockets are closed only once the session is truly gone ([8c2493a](https://github.com/proteinjs/user/commit/8c2493a16ea3f1ed68ba7ed82e770fb577000d6c))
* **user:** an administrative account's address is an admin's to change; round 1's residuals closed ([679b58b](https://github.com/proteinjs/user/commit/679b58b4287e78fdbb83444622f74555e37ee278))
* **user:** one owner of "is this the default admin", with one case rule ([2d32121](https://github.com/proteinjs/user/commit/2d32121ac0f34aa755292558f965d542dd5d5550))
* **user:** one owner of the guard on an administrative account's identity; the catalog's third mark; the policy's one list ([b950f98](https://github.com/proteinjs/user/commit/b950f985c65e453ee352eac47c74cc96a5bb8911))
* **user:** the built-in default admin's address is an address in use; no account comes to hold it ([ba1ff0d](https://github.com/proteinjs/user/commit/ba1ff0d3baa4134dcd829618a1bf932b52c36b7b))
* **user:** the built-in default admin's address opens on the declared credentials alone, and no invite is mailed to it ([95f3b31](https://github.com/proteinjs/user/commit/95f3b314f384da146776e14b6fdf120ec5a8a1fb))
* **user:** the reset doors answer the 429 words; a new password that is no text is refused at the rules on every road ([3a29880](https://github.com/proteinjs/user/commit/3a298802c44a7452f5f9cba6bd2370ef9c136dcf))
* **user:** the user table has no generic write door on either api; the session's edges honored; the mailed tokens tightened ([53c9c1e](https://github.com/proteinjs/user/commit/53c9c1eeba4c07a3a4eb07473238696bc508f48d))


### Features

* **server:** a deletion takes one confirmation, and the list says which proofs an account may give ([1c605c8](https://github.com/proteinjs/user/commit/1c605c82d1d71403c93d5aca992e2fe933ce1400))
* **server:** the checks before an account is made stand in one class, and a guard is told how the sign-up arrived ([805cf1b](https://github.com/proteinjs/user/commit/805cf1ba66007dc924b46f5b5b516f95e75df4bc))
* **sign-in:** the server keeps where a sign-in returns to for an account that waits, and answers it once with the confirmation ([3dd887e](https://github.com/proteinjs/user/commit/3dd887eaf5a39044546648d30db5182eb9cd2698))
* **user-server, user-ui:** Apple is a company a person can sign in with, and a product may name the size of a company's mark ([27d554f](https://github.com/proteinjs/user/commit/27d554f3ee9b849cf919c94d726c857c296a85c7))
* **user-server:** a change of password, a reset of it and an admin's change of the address remove the account's ties to a sign-in at a company ([bd3e911](https://github.com/proteinjs/user/commit/bd3e911c119542fe68208c7142f1c32f687b9de1))
* **user-server:** a company a person can sign in with, described, and the one check of its signed answer ([35236bc](https://github.com/proteinjs/user/commit/35236bce88c4091413dfa05c74b133a77a240d07))
* **user-server:** a company is asked for its account chooser at every try ([c74627d](https://github.com/proteinjs/user/commit/c74627d21f84984e15a8aa0a701dca966164acd5))
* **user-server:** a legacy password row converted in place is read ([68c52c1](https://github.com/proteinjs/user/commit/68c52c103b7d177684b85069ea6aea6c1c422453))
* **user-server:** a log-in by a passkey alone, with nothing typed, where a product turns passkeys on for every account ([58fe637](https://github.com/proteinjs/user/commit/58fe637d1f8d4c6813a4c077b8e85e8848a3b298))
* **user-server:** a log-in joins what a sign-in at a company kept for it to the account it opens ([03056c0](https://github.com/proteinjs/user/commit/03056c0e5c076208a6f0fc2523c545fa31382d01))
* **user-server:** a name a company sends beside its answer names the account its sign-in makes ([619b539](https://github.com/proteinjs/user/commit/619b5394fe8c9d34302ecb4103419d2e723ae017))
* **user-server:** a new passkey is asked for as one the device lists by itself ([9b46724](https://github.com/proteinjs/user/commit/9b467247565078e7969209f49b4d89dd9011190f))
* **user-server:** a passkey made inside the product's own app is accepted at the place declared for that app ([aadd565](https://github.com/proteinjs/user/commit/aadd565a35abdd2dfa994ac4ccb5c12056d7ff0a))
* **user-server:** a password reset by the mailed link also removes the passkeys of an account that need not use one ([1149eaf](https://github.com/proteinjs/user/commit/1149eafc89f6043b9506db16086fa63f8d67dc26))
* **user-server:** a person signs in with a company: the start, the callback and the finish ([876376a](https://github.com/proteinjs/user/commit/876376aec53678d4610041f899156a42f86087c0))
* **user-server:** a product can ask that an account's email be confirmed before its session answers ([f837e84](https://github.com/proteinjs/user/commit/f837e84e521f2489f9bf5361c5cb31493e2ef22b))
* **user-server:** a product says which companies a person can sign in with, and the page is told their keys ([e88ed55](https://github.com/proteinjs/user/commit/e88ed5594413f8d714336243233147902985107e))
* **user-server:** a sign-in that came to its account by a making reads its tie once more ([d872b29](https://github.com/proteinjs/user/commit/d872b29e07d9d5cec50514c38a69572d0425ede7))
* **user-server:** a sign-up without an invite asks an email and a password, and a signed-in request makes nothing ([698728e](https://github.com/proteinjs/user/commit/698728e7331b0fe914c5d4fee0f3751431b3da9b))
* **user-server:** a sign-up without an invite asks the invite rule about its address first ([1e4ba8e](https://github.com/proteinjs/user/commit/1e4ba8ea328188c29dc342b4cfdc6cf498440ed3))
* **user-server:** a try at signing in with a company is a row of the challenge table ([a8e80f3](https://github.com/proteinjs/user/commit/a8e80f378dfc31035c1a9cc14290020b4616695d))
* **user-server:** an account is told by mail when a log-in joins a sign-in at a company to it ([bf60370](https://github.com/proteinjs/user/commit/bf603707c77fe37c4a17f43395eddad7e14c354e))
* **user-server:** an account that must use a passkey logs in with it alone ([8ddc47d](https://github.com/proteinjs/user/commit/8ddc47d489968d6493682fe4eb0a663786b6bef0))
* **user-server:** an account that need not use a passkey confirms an add or a removal with a passkey or its password ([735ef3b](https://github.com/proteinjs/user/commit/735ef3bc4210aa5d821ee40b3b3f7480412ac93f))
* **user-server:** an add begun for the prompt after a log-in asks this device itself to make the passkey ([8278b17](https://github.com/proteinjs/user/commit/8278b17b792b6a370408fbb00fe7eed69bf2373a))
* **user-server:** AuthChallenges mints and claims a challenge that names no account ([73f1d5a](https://github.com/proteinjs/user/commit/73f1d5a1b088142718a527b991f48e8b5bb8426c))
* **user-server:** every legacy password row of a person is converted in place ([786c889](https://github.com/proteinjs/user/commit/786c889953f0d7e46391e98da997386c5810e06c))
* **user-server:** every session carries its address in lower case, and the dev log-in's account is confirmed ([219bbf0](https://github.com/proteinjs/user/commit/219bbf0a90d26cce85628326ced961d3d13c2fc9))
* **user-server:** every way in names how its session is made ([1358776](https://github.com/proteinjs/user/commit/1358776987a2e4e4367e770250fa468a69be33cf))
* **user-server:** one home for the name and the paths of the cookie of what is kept for one log-in ([5860495](https://github.com/proteinjs/user/commit/586049517ed158072a91bec7a36605c5feb8772b))
* **user-server:** the email confirmation is asked of an account as it is made, and of no account made before ([230de26](https://github.com/proteinjs/user/commit/230de264e56b9aeea509474890dfc71cb3c0d608))
* **user-server:** the endings of a sign-in with a company by name, and the joining rules ([4c120fe](https://github.com/proteinjs/user/commit/4c120fe8b7eebeefae0cda9f80bf7ff70c582da5))
* **user-server:** the one owner of the rows that tie a sign-in at a company to an account ([aa56bf4](https://github.com/proteinjs/user/commit/aa56bf4015ed3a050a436a6ca47e085f86f41427))
* **user-server:** the passkey list says whether a page may ask for a passkey right after a log-in ([933c46f](https://github.com/proteinjs/user/commit/933c46f808a2c1b722a484cc65274d3f3a281b51))
* **user-server:** the passkey log-in's address reads its body as JSON and as nothing else ([36b4b85](https://github.com/proteinjs/user/commit/36b4b85cbe55c9ec5ee57d2f65ee32d16eb10838))
* **user-server:** the passkey service's answers and its mails say how a person logs in ([09351b6](https://github.com/proteinjs/user/commit/09351b6a153ac20502a0a4832fe0f80b374a76a2))
* **user-server:** WebAuthnVerifier reads the account id a device's answer carries ([6e13110](https://github.com/proteinjs/user/commit/6e131108e3779f825838361ae5d6da032eb1c4ef))
* **user-server:** what a company's answer proved is kept for one log-in, as a row of the challenge table ([11e7b0c](https://github.com/proteinjs/user/commit/11e7b0c90a644e5b29b5e58b88ca0556dc4b4cd7))
* **user-server:** what a session that waits for its email confirmation can still reach of its own account ([b9b3d73](https://github.com/proteinjs/user/commit/b9b3d7387ac559a13ee6bd98df84d081b4ed0243))
* **user-server:** where the confirmation is asked, a sign-up's one mail is the confirmation mail, and a waiting account's address can sign up again ([e067416](https://github.com/proteinjs/user/commit/e067416663bb229ea2561d3404bf4414ee5a5919))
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
* **user:** a method that takes a typed password keeps its arguments out of the log ([05cedc0](https://github.com/proteinjs/user/commit/05cedc0aa2027feff763a42fc2898ef568b92cd9))
* **user:** a person's own passkeys, and an admin's reset of another person's ([d63a406](https://github.com/proteinjs/user/commit/d63a40640e13c2c7b1c7a83cf71831e0e282205f))
* **user:** adding a passkey opens to every account where a product turns passkeys on, and the list says what a page may offer ([f38fafc](https://github.com/proteinjs/user/commit/f38fafc54baa1ea96be51aac5048ff85a9b60915))
* **user:** an account holding an administrative role signs in with a passkey, checked on every request ([eeee882](https://github.com/proteinjs/user/commit/eeee8825776ab976a972b606bc8470b14bf67b51))
* **user:** an account is mailed when a passkey is added, removed or reset ([69227a6](https://github.com/proteinjs/user/commit/69227a6e1798aa9267c766d4326fb83f766b577c))
* **user:** an address a company does not prove still makes an account, which waits for its confirmation ([2ffa682](https://github.com/proteinjs/user/commit/2ffa68298d8baec1ede00a73a0dde6a8278f9dc6))
* **user:** every page says at load whether sign-up is open ([4faa1ce](https://github.com/proteinjs/user/commit/4faa1ce0c16532f7014481f841e3926e5cbf4b80))
* **user:** the admin's count answers whether the account must use a passkey and whether the caller may reset it ([260ff3a](https://github.com/proteinjs/user/commit/260ff3a32bd71e71aa6ebe8511726903e44a334e))
* **user:** the login page runs the passkey step, and the client carries it ([66f79ec](https://github.com/proteinjs/user/commit/66f79ec2c2984c63e6a9de2fdc6902e78ce7c595))
* **user:** the sign-in pages' fact says where passkeys are on for every account ([125d907](https://github.com/proteinjs/user/commit/125d907bdafa11c4c01ab63c8a7f0e37c6bf02ef))
* **user:** the WebAuthn libraries a passkey second factor is built on ([94a6d16](https://github.com/proteinjs/user/commit/94a6d16024be0e4da8be8fdec54b7f822f90bf44))
* **user:** what begins an add of a passkey is declared once, beside the service's declaration ([772c24c](https://github.com/proteinjs/user/commit/772c24ccafd19c88e979341b41444b399e37118c))





## [1.28.4](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.28.3...@proteinjs/user-server@1.28.4) (2026-12-12)

**Note:** Version bump only for package @proteinjs/user-server





## [1.28.3](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.28.2...@proteinjs/user-server@1.28.3) (2026-12-03)

**Note:** Version bump only for package @proteinjs/user-server





## [1.28.2](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.28.1...@proteinjs/user-server@1.28.2) (2026-11-25)

**Note:** Version bump only for package @proteinjs/user-server





## [1.28.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.28.0...@proteinjs/user-server@1.28.1) (2026-10-29)


### Bug Fixes

* **server:** the machine-account suite speaks db 1.59's authorship precedence — a declared column written at runtime (the roles, by hand; the Roles service refuses machine targets) makes the row the product's: kept exactly as it is on every boot after, never brought back, never a failed boot, re-adopted when the declaration comes to equal it; the rename re-adoption keeps its drift on the runtime-owned credential alone (a kept row edited on a declared column is the product's, and the renamed declaration a divergence that loads nothing); the MachineAccount and UserTable contracts say the same (declared fields brought to the declaration while the row is as the sync left it, never reverted); the avatar suite reads db-file 1.11's driver contract — the bytes of a deleted file are the not-found FileStorageError, never an empty string; the branch manifest ([aa7c8f6](https://github.com/proteinjs/user/commit/aa7c8f6e5513f2bacde5e7911f69ebe8d968b10e))
* **server:** the two source-record integration tests import the sync runner from @proteinjs/db/source — the server-only subpath the db exposes it on since 1.59; the main index carries the sync interface alone ([a915636](https://github.com/proteinjs/user/commit/a9156360f4d8f616d3fc3d96ba50b9921f4855ea))





# [1.28.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.27.0...@proteinjs/user-server@1.28.0) (2026-10-29)


### Features

* **server:** email verification after sign-up — a plain sign-up's account works at once and its welcome mail carries the link that confirms the address: the emailVerificationToken pair on the user row (the digest and a week's expiry, hidden like the reset pair), minted on the no-invite road only and handed to the config as SignupConfirmationEmailContext.verifyEmailLink (@proteinjs/email-server's widened contract; an invited account carries none); GET /user/verify-email?token= answers { state: confirmed | expired | invalid } as JSON for the app's verify page (uiRoutes.account.verifyEmail), spending the link once in one conditional update and naming no address; SignupService.resendEmailVerification for the signed-in account — a fresh pair, the earlier link dead, one mail; { sent: false } when verified, inside the five-minute gap, or when the mail fails (the token withdrawn then); the reset and verification tokens' shared mechanism as one MailedToken owner (PasswordResetToken's surface unchanged); red-first suite with three bites; the branch manifest ([20bc4a5](https://github.com/proteinjs/user/commit/20bc4a5bc9eff0ba214b483d76f7421011904cb4))





# [1.27.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.26.1...@proteinjs/user-server@1.27.0) (2026-10-28)


### Features

* **server:** the sign-up guard seam — a DefaultSignupGuard Loadable the consumer registers (allow · refuse(sentence) · drop), consulted by the signup route on the no-invite road only with the submission's facts (the lowercased address, the form's honeypot and render token as sent, the coarse client-address hash, the user agent's presence); refuse answers { error: sentence }, drop answers exactly as success, neither writes an account or mints a session; the invite road unchanged (an invited address was chosen by an admin); the throwaway-mail domain list (DisposableEmailDomains, a subdomain refused with its domain) applied before the guard with one sentence; the facts and verdict types exported so a registration compiles against them; the test harness seeds the seam's no-registration default beside the throttle store's; the branch manifest ([6fe9202](https://github.com/proteinjs/user/commit/6fe92022272936877526d0ed1e3c546eaf795b39))





## [1.26.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.26.0...@proteinjs/user-server@1.26.1) (2026-10-19)


### Bug Fixes

* **server:** a held role string is always revocable — Roles.changeRole checks the catalog for a GRANT only; a revoke takes any string the record holds (a role a consumer retired stays removable through the audited path, never only by a raw UPDATE), the audit row written as today; a revoke of an unheld unknown string stays the no-change no-op; the grant of an unknown role still refuses (pinned); the branch manifest ([6e5dba4](https://github.com/proteinjs/user/commit/6e5dba422d2efeb27c7173461caf9c42d1a3b1f9))





# [1.26.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.25.0...@proteinjs/user-server@1.26.0) (2026-10-16)


### Bug Fixes

* **server:** floor @proteinjs/db at ^1.55.0 (the row reader that seats by column name alone) and the Spanner driver at ^1.35.4 ([17daed9](https://github.com/proteinjs/user/commit/17daed9325d0638652be54e5ea3a48e65002d1f3))


### Features

* **server:** retire the legacy user.roles cells once role_list carries the roles; the comments replaced by the test that proves what the ORM reads ([13c6742](https://github.com/proteinjs/user/commit/13c674245caaec2e74e286090858c5e6a366d22b))





# [1.25.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.24.5...@proteinjs/user-server@1.25.0) (2026-10-16)


### Features

* **server:** the dev-loop doors open under their own switch, DEV_LOOP_DOORS, beside DEVELOPMENT ([b005e0b](https://github.com/proteinjs/user/commit/b005e0bf5b6822178c5571deaeced2ea9c507dbb))





## [1.24.5](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.24.4...@proteinjs/user-server@1.24.5) (2026-10-15)

**Note:** Version bump only for package @proteinjs/user-server





## [1.24.4](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.24.3...@proteinjs/user-server@1.24.4) (2026-10-09)


### Bug Fixes

* **dev-login:** an existing account signs in as it stands; the door creates only a missing one ([fbdd545](https://github.com/proteinjs/user/commit/fbdd545aaddc89d23aaf2a31cdcc3a916b6a3d74))





## [1.24.3](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.24.2...@proteinjs/user-server@1.24.3) (2026-10-03)


### Bug Fixes

* **user-server:** the public declarations resolve their types from the declared dependencies ([e42e2c7](https://github.com/proteinjs/user/commit/e42e2c7db7c8e09b6992490f0ed54bae30560156))





## [1.24.2](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.24.1...@proteinjs/user-server@1.24.2) (2026-10-03)


### Bug Fixes

* **user-server:** the public declarations lean on no devDependency's types ([7326f0f](https://github.com/proteinjs/user/commit/7326f0f560e6962c4aad3e092d02d473c30393de))





## [1.24.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.24.0...@proteinjs/user-server@1.24.1) (2026-10-03)


### Performance Improvements

* **user:** the shared-record insert guard proves a caller's grant once per scope per transaction ([6cc7079](https://github.com/proteinjs/user/commit/6cc7079c835370de6d404a0a8ac7ec1223127573))





# [1.24.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.23.1...@proteinjs/user-server@1.24.0) (2026-10-02)


### Features

* **user:** store who conferred a grant — the invite's minter and the grant's granter ([669a5b8](https://github.com/proteinjs/user/commit/669a5b8b7a2bf951f633f68348c3900e0ab0737b))





## [1.23.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.23.0...@proteinjs/user-server@1.23.1) (2026-09-30)

**Note:** Version bump only for package @proteinjs/user-server





# [1.23.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.22.4...@proteinjs/user-server@1.23.0) (2026-09-25)


### Bug Fixes

* **user-server:** the memory window continues from this process's own count across an outage ([68addc6](https://github.com/proteinjs/user/commit/68addc68c47ad6a0598340e4b7fc4bebb6025afe))
* **user-ui:** a 429 on the sign-in, sign-up and reset doors reads as the throttle's answer ([b5fb788](https://github.com/proteinjs/user/commit/b5fb7882440ab4047b2964df091517e0c1573216))


### Features

* **user-server:** a counted window whose shared store cannot answer counts in the process's memory until it does — the named fallback, never a lock-out ([6feb210](https://github.com/proteinjs/user/commit/6feb2102b4b48835d6f7ed185d48889db3091582))
* **user-server:** the account and reset-address windows count in a registered window store ([e81ee5f](https://github.com/proteinjs/user/commit/e81ee5f55cb37ffc869b680188b80a188ad65ca2))





## [1.22.4](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.22.3...@proteinjs/user-server@1.22.4) (2026-09-24)


### Bug Fixes

* **user-server:** a create that loses the race for an address answers 'exists' — the same response, no session, the owner's mail, no address in the log ([82260d2](https://github.com/proteinjs/user/commit/82260d23534a5131ad8fb438b825af24b22d5d26))





## [1.22.3](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.22.2...@proteinjs/user-server@1.22.3) (2026-09-24)


### Bug Fixes

* **user-server:** a session deletion before the socket server exists closes nothing instead of throwing ([c0909d1](https://github.com/proteinjs/user/commit/c0909d1f25c13b9c422d9fef5a3f09d54dcdd2d8))
* **user-server:** no address in a log line — the account digest for an account, the address digest for an invitee ([57ae9b7](https://github.com/proteinjs/user/commit/57ae9b7a94b89c9b1fc31fcdc50a5e01c9b4eda5))
* **user-server:** the dev-login door answers a refused address in words (400) instead of an unhandled throw ([1bcd2b3](https://github.com/proteinjs/user/commit/1bcd2b3b237e0c6058436bbb1cd2822801f3ab6d))
* **user-server:** the signup and invite doors log a caught error through RequestDigests.redactError ([cab7ed7](https://github.com/proteinjs/user/commit/cab7ed720c20395e2b88fd8ec4f1cb4de6a5b674))
* **user:** a declared machine account never takes over a person's row — the declaration is refused, and signup refuses a declared address ([4cdaed2](https://github.com/proteinjs/user/commit/4cdaed2b77bec3746e60b291322a81e84f6b2b62))





## [1.22.2](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.22.1...@proteinjs/user-server@1.22.2) (2026-09-24)


### Bug Fixes

* sign-in and reset throttles ([8fb6cdb](https://github.com/proteinjs/user/commit/8fb6cdbe97048e3f509fbb6ffbc481b075d5f75b))
* the account window counts a try as it arrives; a redeemed reset link opens it; legacy rows and missing keys ([2dff3f5](https://github.com/proteinjs/user/commit/2dff3f52774f7af4bd579fd61c31d4e22a80b1a6))
* the per-device sign-in window counts only tries that are not successes, fifty in ten minutes ([74d0e64](https://github.com/proteinjs/user/commit/74d0e6492e752417442ec7014eefc666d32350bb))





## [1.22.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.22.0...@proteinjs/user-server@1.22.1) (2026-09-20)


### Bug Fixes

* **server:** store the password-reset token as a SHA-256 digest; refuse a reset request that carries no body ([6ecd93e](https://github.com/proteinjs/user/commit/6ecd93e2cdca23376364836e26e706fe7bf00016))





# [1.22.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.21.1...@proteinjs/user-server@1.22.0) (2026-09-19)


### Features

* **user-server:** GET /dev/mail — the dev-only door onto the mail sink ([b6e7767](https://github.com/proteinjs/user/commit/b6e7767249729441cec7f8298cda270d00defbe0))





## [1.21.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.21.0...@proteinjs/user-server@1.21.1) (2026-09-19)


### Bug Fixes

* **server:** refuse a malformed password-reset token before any lookup; redeem a token once ([e3f6266](https://github.com/proteinjs/user/commit/e3f6266fed8d0c61b09941abfd6b36e85bc94dfa))





# [1.21.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.20.2...@proteinjs/user-server@1.21.0) (2026-09-17)


### Features

* **invites:** a re-send door on SignupService — the standing token retired, a fresh one minted on the same row and emailed again; a Resend act on the invite record form ([b3b54e3](https://github.com/proteinjs/user/commit/b3b54e3f8728d856e8632d7a8e2688b549cb82d9))





## [1.20.2](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.20.1...@proteinjs/user-server@1.20.2) (2026-09-13)

**Note:** Version bump only for package @proteinjs/user-server





## [1.20.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.20.0...@proteinjs/user-server@1.20.1) (2026-09-12)

**Note:** Version bump only for package @proteinjs/user-server





# [1.20.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.19.0...@proteinjs/user-server@1.20.0) (2026-09-12)


### Features

* **user-server:** dev role-bootstrap door — DEV_BOOTSTRAP_ROLES honored inside GET /dev/login behind its two gates ([fca5acd](https://github.com/proteinjs/user/commit/fca5acd6f24180f6d59a831cc905f8db023177dc))





# [1.19.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.18.0...@proteinjs/user-server@1.19.0) (2026-09-12)


### Features

* **presence:** last active = HUMAN INPUT — the page reports a person's pointer/key/touch/wheel through the new UserPresenceService, the ONE door onto user_activity; the per-request session build no longer stamps ([3dc355f](https://github.com/proteinjs/user/commit/3dc355fad62f2a964ebc1361c881f3c76490b55b))





# [1.18.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.17.0...@proteinjs/user-server@1.18.0) (2026-09-04)


### Features

* **user-server:** the dev first-admin door — DEV_BOOTSTRAP_ADMIN_EMAIL honored inside /dev/login behind its two gates ([5773c7c](https://github.com/proteinjs/user/commit/5773c7c1d5a7b01bfa83e4907734bf0bf4b555a8))





# [1.17.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.16.1...@proteinjs/user-server@1.17.0) (2026-09-03)


### Features

* **user, user-server:** UpdateUserInfo.clearAvatar(userId?) — a user manager removes another person's avatar (users checked in-body, the target's file deleted as system); UpdateUserInfo.refresh() re-reads the caller's row into the session cache; Roles refuses self-targeted grants and revokes before any audit row (plans/ACCOUNT_SURFACE.md AS-7, rev 2 items 9 and 11) ([1d881ed](https://github.com/proteinjs/user/commit/1d881ed3d6f7334df55dc464d6d091d91867cc9e))





## [1.16.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.16.0...@proteinjs/user-server@1.16.1) (2026-09-02)


### Bug Fixes

* floor @proteinjs/db at ^1.43.0 (user/server/ui) — the R5 db mint is where soft-removal re-adoption ships; the publish run's red MachineAccounts renamed-email leg was CI resolving the lock's 1.41.0 (in-range for the ^1.41.0 floor), whose loader has no declared-id re-claim — the natural-key read misses the soft-removed row under its old email and bare-INSERTs the declared id into the kept row's PK (deterministic version skew, not an emulator race; the pool-pressure warnings were noise). Pristine CI-replica install at 1.41.0 reproduces the collision byte-for-byte; the bumped floors re-resolve 1.43.0 over the same untouched locks (CI's install + lock-commit step land the pins) and go green: server 25/25 suites 134/134, user 10/10 47/47, ui 10/10 50/50. Aligns with the published db family (db-ui 1.16.2 / db-file 1.7.12 / db-driver-spanner 1.29.0 / db-driver-knex 1.13.3 all floor db ^1.43.0) ([4a08c6f](https://github.com/proteinjs/user/commit/4a08c6f5dab926adf26b41fc7030f637974da746))





# [1.16.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.15.0...@proteinjs/user-server@1.16.0) (2026-09-02)


### Features

* explicit machine column on the user table (founder ruling 2026-09-02) — one owner for 'is this a machine' ([8a09b6e](https://github.com/proteinjs/user/commit/8a09b6ec618646ad96b466385a6f56dd19c04a88))





# [1.15.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.14.0...@proteinjs/user-server@1.15.0) (2026-09-01)


### Features

* admin row scans declare what a human reads; user.status retires the legacy null ([d748b71](https://github.com/proteinjs/user/commit/d748b714d21ccccb68626fea3895c1112595bd0c))





# [1.14.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.13.0...@proteinjs/user-server@1.14.0) (2026-08-31)


### Features

* shared-scope encryption key owners — the encryption-sharing MVP (TRUST_AND_COMPLIANCE §4/§4.4): SharedRecord rows key by the SCOPE-ROOT OWNER, and a share grant extends decrypt + blind-index search to the recipient ([6f5d0db](https://github.com/proteinjs/user/commit/6f5d0dbd1e56d2b0bf0236b138af50164b244b3c))





# [1.13.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.12.0...@proteinjs/user-server@1.13.0) (2026-08-31)


### Features

* last activity = HUMAN PRESENCE, with one owner — the user_activity stamp (founder finding 2026-08-31: a user's routine runs read as their activity on the admin usage surface; 'last activity' must mean a person was HERE, and machinery acting on their behalf must be structurally unable to move it). New scoped table user_activity (one row per user, scope-unique index user_activity_scope_unique; reads ride the 'users' people-management door, writes are system-only so record surfaces cannot fabricate presence; no retain policy — presence purges with the account) + UserActivityStamp in user-server, invoked from userCache.create: the once-per-session-cookie-request session-cache build IS the interactive-transport seam, so background/seeded contexts (runInUserScope seeds session data directly and never passes through) can never stamp, categorically — no per-feature carve-outs. Machine accounts (isLoadedFromSource, e.g. the error bridge's per-poll login) are refused by the stamp even though their requests ride real sessions. Write behavior mirrors DbSessionStore.touch: throttled per user (5 min), fail-open (the promise never rejects; a request never waits on its own stamp), first-stamp races resolved by the unique index. Consumed by thought-server's usage report (lastActiveDay cutover rides that landing). Bite checks ran: the userCache call removed reddens the human-stamp outcome test; the machine refusal dropped reddens the machine test — both restored green. New suite UserActivityStamp.integration.test.ts (5): stamp lands through the real seam, one-row-per-user advance, machine refusal, throttle, missing-account guest no-op. Estate green on a dedicated emulator: user 45, user-server 122 (117 pre-existing + 5 new), auth 20, ui 50. ([bc39960](https://github.com/proteinjs/user/commit/bc39960204df9ae535a3c44646a16da05e622247))





# [1.12.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.11.1...@proteinjs/user-server@1.12.0) (2026-08-29)


### Bug Fixes

* /dev/login rejects a malformed ?email with 400 — an unencoded `+` decoded to a space and minted a stray account ([bdcb724](https://github.com/proteinjs/user/commit/bdcb7244123410f992744c27811761e7d875961f))
* avatar photo fidelity — the server pipeline owns the one resize (founder fuzzy-avatar defect) ([27fb3b7](https://github.com/proteinjs/user/commit/27fb3b77361b1c4e3a0e9f1e2286c1ea9284069f))
* MachineAccounts harness meets db >=1.34.4 — getMachineAccounts maps the new {source, loader} declaration pairs; the test seeds namedObjectCache beside objectCache (objectsWithNames reads only the former — user's next CI red without this); the removal case models IN-PACKAGE removal (a surviving sibling declaration) per the ownership law boot([]) now deliberately protects. HONEST RESIDUE: the re-declare-after-removal leg still reds (sync INSERTs the existing machine-test-ops row instead of adopting — the new sync's adopt query vs the deactivated row's stamps; a user+db semantics call for the mint owners, exact repro in this suite) — 10/11 green, was 1/11 at origin/main against db 1.34.4 ([80f49e6](https://github.com/proteinjs/user/commit/80f49e664e7cbc83e19d092e69d42d7933652efe))
* Roles service refuses to grant break-glass roles — the only path to admin is a manual UPDATE in Spanner Studio ([0c61a40](https://github.com/proteinjs/user/commit/0c61a4041dd0fff6c94715427ad698673026827e))


### Features

* admin-grant-only roles — a catalog declaration ('adminGrantOnly') the Roles service enforces at grant time: such a role can be granted only by a caller holding 'admin'; the ordinary 'roles' grant is refused, fail-closed, before any write or audit row. Revoke stays open to 'roles' holders (the break-glass de-escalation precedent). Motivated by the consumer compliance data-access grant: a user-admin must not be able to hand out access to encrypted-content decryption. ([5244bac](https://github.com/proteinjs/user/commit/5244bacb08dfc86a07ecc871927daf1efa80c9dc))
* export the Signup class from user-server ([37afc7b](https://github.com/proteinjs/user/commit/37afc7be250f0a632c0f1341007d8d2f5c1e5330))
* SweepMalformedAccessGrants — one-shot deploy-gated sweep of access_grant rows with a NULL principal or resource; dangling references reported, never deleted ([59ded5f](https://github.com/proteinjs/user/commit/59ded5f735886cb2800f6402780cd2a7f2b57e08))





## [1.11.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.11.0...@proteinjs/user-server@1.11.1) (2026-08-29)


### Bug Fixes

* AccessGrant.principal names its reference table 'user', not the class name — UserTable.name is the class's static JS name ('UserTable'), which deserialize stamped onto every read-back principal, so principal.get() threw (Unable to find table: UserTable) and the admin grant table could never render principals as linked names. Stored cells are bare ids — verified against the live emulator (the raw principal cell is exactly the user id; nothing 'UserTable'-shaped in the row) — so the fix is declaration-only: zero data touched, zero DDL (same STRING(36) column). Tests: user-server emulator suite (stored-bare-id premise, read-back principal resolves the user record, admin/owner insert-gate id-equality pin) + user-ui admin grant-table linked-name rendering bound over the real declaration (the adminInvitedByRendering pattern). Red-before-green: the resolution and rendering legs fail at the pre-fix declaration ('UserTable' stamped on the reference; link at ?table=UserTable). ([037f3ef](https://github.com/proteinjs/user/commit/037f3efd316b56d557c044639f7cd8e044e7d313))





# [1.11.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.10.4...@proteinjs/user-server@1.11.0) (2026-08-29)


### Features

* invitedBy is a real user reference on the user and invite tables — retyped IN PLACE via ReferenceColumn width adoption (db 1.37.0's maxLength option at the column's original 255 width; a reference stores the same id bytes, so deployed rows read back unchanged and the schema sync sees zero DDL — verified against the emulator in @proteinjs/db-driver-spanner's ReferenceColumnAdoptWidth suite). Writers stamp references: sendInvite mints Reference(user, inviter id), createUser carries the invite's reference onto the new account (devLogin's null unchanged); the purge contract holds — a purged inviter leaves the reference dangling, which IS the pseudonymization. Admin payoff: the generic Users/Invites record tables render the inviter as their linked NAME via db-ui's ReferenceCellValue — bound over the real table declarations by the new user-ui suite. Floors: @proteinjs/db ^1.37.0 (user), @proteinjs/db-ui ^1.13.0 (ui); user-ui's jest config adopts the estate singleton pin user-server carries (CI-inert) ([1c5f32a](https://github.com/proteinjs/user/commit/1c5f32a2603f27c41e39e4cfc07f1c3ff17af827))





## [1.10.4](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.10.3...@proteinjs/user-server@1.10.4) (2026-08-28)

**Note:** Version bump only for package @proteinjs/user-server





## [1.10.3](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.10.2...@proteinjs/user-server@1.10.3) (2026-08-28)


### Bug Fixes

* avatar route reads bytes through the driver door — its own access decision, not the gated service read ([0fbf954](https://github.com/proteinjs/user/commit/0fbf95439b11bb4c67ad6109eb7d519d0c8788e1))





## [1.10.2](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.10.1...@proteinjs/user-server@1.10.2) (2026-08-27)


### Bug Fixes

* /dev/login first-hit lands on the login form — diagnosed to runtime passport skew; establishSession now refuses a non-regenerating login instead of silently racing ([a34a85e](https://github.com/proteinjs/user/commit/a34a85e088dcf212d4bb1e79c162b716e8d6a444))





## [1.10.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.10.0...@proteinjs/user-server@1.10.1) (2026-08-26)


### Bug Fixes

* MachineAccounts harness meets db >=1.34.4 — getMachineAccounts maps the new {source, loader} declaration pairs; the test seeds namedObjectCache beside objectCache (objectsWithNames reads only the former — user's next CI red without this); the removal case models IN-PACKAGE removal (a surviving sibling declaration) per the ownership law boot([]) now deliberately protects. HONEST RESIDUE: the re-declare-after-removal leg still reds (sync INSERTs the existing machine-test-ops row instead of adopting — the new sync's adopt query vs the deactivated row's stamps; a user+db semantics call for the mint owners, exact repro in this suite) — 10/11 green, was 1/11 at origin/main against db 1.34.4 ([895f5fe](https://github.com/proteinjs/user/commit/895f5fedf47064299f184e7a2a14068bd7acbdd0))





# [1.10.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.9.1...@proteinjs/user-server@1.10.0) (2026-08-26)


### Bug Fixes

* avatar photo fidelity — the server pipeline owns the one resize (founder fuzzy-avatar defect) ([629f411](https://github.com/proteinjs/user/commit/629f411ac614bfe0a1e5c326a647a6de9f212500))


### Features

* export the Signup class from user-server ([117651a](https://github.com/proteinjs/user/commit/117651a920b1d3489bc867e47d010ed5f24e972c))





## [1.9.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.9.0...@proteinjs/user-server@1.9.1) (2026-08-23)


### Bug Fixes

* invite links are durable multi-use capabilities — idempotent accept reconciles the grant up to the invite's level; minting requires admin on the resource ([4abb4cc](https://github.com/proteinjs/user/commit/4abb4cc9adacdaa91a499b3ad7134491948b038a))





# [1.9.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.8.0...@proteinjs/user-server@1.9.0) (2026-08-19)


### Bug Fixes

* one owner of session regeneration - passport 0.6's login ([4710711](https://github.com/proteinjs/user/commit/47107112e5903ec52e5a04cb77ba1a4827092c5b))
* regenerate the session id on privilege change (session fixation) ([87c35d9](https://github.com/proteinjs/user/commit/87c35d925f0362ee950f07945df3e4821f8d4ee6))
* the password-reset form renders the account email — password managers had no identifier to update the credential by ([456176a](https://github.com/proteinjs/user/commit/456176accf2960461e1f554e7a20e62ee2d0f08f))


### Features

* auto-login after signup — the signup request now establishes the session ([c505e67](https://github.com/proteinjs/user/commit/c505e6742f9022b6eca23a42c2599e76009f299a))





# [1.8.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.7.0...@proteinjs/user-server@1.8.0) (2026-08-19)


### Bug Fixes

* login response never carries internal error detail — cancel-restore failures answer a generic message and log loudly (no account-state oracle at the login boundary) ([8a60d5f](https://github.com/proteinjs/user/commit/8a60d5f003104821acd5d04c1be0ee003552281a))


### Features

* account deletion — deactivation + manifest, cancel-by-login, purge-retention seam, deletion emails ([6a309c3](https://github.com/proteinjs/user/commit/6a309c32211ad66453cdf3f1b5f558f69ddb883d))
* machine accounts as source records — user-table sync wiring, MachineAccount base, deactivation watcher, credential minting ([93deaa4](https://github.com/proteinjs/user/commit/93deaa44715e484fe98162718048913f5226196a))
* password hashing upgraded to argon2id with transparent per-login migration ([a137d6c](https://github.com/proteinjs/user/commit/a137d6c98f5cf750003046a4e0692c766c53f611))
* user account standing — status/deletion columns, deactivation auth gate, admin SetUserStatus service ([ca4d6f2](https://github.com/proteinjs/user/commit/ca4d6f284b1edcce8717f330988215c4507eb768))





# [1.7.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.6.0...@proteinjs/user-server@1.7.0) (2026-08-15)


### Bug Fixes

* missing-account session resolves to guest instead of downing the process ([711d591](https://github.com/proteinjs/user/commit/711d5917eb4ef034f6fbac24c4b00f6bc9c20d5e))


### Features

* /dev/login?email= — multi-user dev sessions with domain rail and auto-create ([a9b1f73](https://github.com/proteinjs/user/commit/a9b1f733635ab9c7482ee66f05c3ac8f2ac75148))





# [1.6.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.5.4...@proteinjs/user-server@1.6.0) (2026-08-14)


### Bug Fixes

* await session save in devLogin before redirecting ([c7476c8](https://github.com/proteinjs/user/commit/c7476c83a0ad760a9caf55e8d06e2edef9e0f1ac))
* dedupe setupFiles in user-server jest config — merge artifact, both keys named the same setup module ([085a041](https://github.com/proteinjs/user/commit/085a0415397e93354a9aef2d00f24eacf2c13733))


### Features

* user avatars — photo/emoji schema, avatar mutations with session-cache refresh, shared /avatar route ([6af0bc5](https://github.com/proteinjs/user/commit/6af0bc5b34cf42fc3cc47706fc200fd8fdaa8d8d))





## [1.5.4](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.5.3...@proteinjs/user-server@1.5.4) (2026-08-14)

**Note:** Version bump only for package @proteinjs/user-server





## [1.4.5](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.4.3...@proteinjs/user-server@1.4.5) (2026-08-02)


### Bug Fixes

* enforce admin check on sendInvite/revokeInvite (was computed and discarded — both were publicly callable) ([478bde1](https://github.com/proteinjs/user/commit/478bde16edb22646fc24f52896f7e0534ba7e74e))





# [1.4.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.28...@proteinjs/user-server@1.4.0) (2026-07-21)


### Features

* **dev:** GET /dev/login — dev-only session bootstrap for agent-driven testing ([75aa262](https://github.com/proteinjs/user/commit/75aa262a71f639d9c77887e77e1fcabf45ee7120))





## [1.3.28](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.27...@proteinjs/user-server@1.3.28) (2026-07-21)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.23](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.22...@proteinjs/user-server@1.3.23) (2026-04-10)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.21](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.20...@proteinjs/user-server@1.3.21) (2026-04-08)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.18](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.17...@proteinjs/user-server@1.3.18) (2026-02-17)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.17](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.16...@proteinjs/user-server@1.3.17) (2026-01-04)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.12](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.11...@proteinjs/user-server@1.3.12) (2025-11-13)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.10](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.9...@proteinjs/user-server@1.3.10) (2025-10-11)


### Bug Fixes

* use access level from invitation ([#13](https://github.com/proteinjs/user/issues/13)) ([bb3daa3](https://github.com/proteinjs/user/commit/bb3daa32930c1f1191741f49fe904f26e869730a))





## [1.3.9](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.8...@proteinjs/user-server@1.3.9) (2025-10-09)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.8](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.7...@proteinjs/user-server@1.3.8) (2025-09-28)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.6](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.5...@proteinjs/user-server@1.3.6) (2025-09-27)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.5](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.4...@proteinjs/user-server@1.3.5) (2025-09-25)

**Note:** Version bump only for package @proteinjs/user-server





## [1.3.1](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.3.0...@proteinjs/user-server@1.3.1) (2025-08-27)

**Note:** Version bump only for package @proteinjs/user-server





# [1.3.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.39...@proteinjs/user-server@1.3.0) (2025-08-26)


### Features

* SharedRecord column type ([#5](https://github.com/proteinjs/user/issues/5)) [skip ci] ([d320303](https://github.com/proteinjs/user/commit/d320303db6a209bd11f08845edff61b136d09859))
* **user:** invites that create access grants when accepted ([#6](https://github.com/proteinjs/user/issues/6)) ([5ee1965](https://github.com/proteinjs/user/commit/5ee196519ebd08ca215aad75257af3b1fc60f778))





## [1.2.34](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.33...@proteinjs/user-server@1.2.34) (2025-05-08)


### Bug Fixes

* Email should be case insensitive when managing invites and auth ([9a4179b](https://github.com/proteinjs/user/commit/9a4179b6739dbec144444f5a07beac299df1a1be))





## [1.2.28](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.25...@proteinjs/user-server@1.2.28) (2025-02-07)


### Bug Fixes

* add table param to defaultValue, update params for db changes ([#3](https://github.com/proteinjs/user/issues/3)) ([c98e5dc](https://github.com/proteinjs/user/commit/c98e5dcc4a09bf27bfd2cdd877eb0a15b952c56a))





## [1.2.19](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.18...@proteinjs/user-server@1.2.19) (2024-10-21)

**Note:** Version bump only for package @proteinjs/user-server





## [1.2.8](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.7...@proteinjs/user-server@1.2.8) (2024-08-16)


### Bug Fixes

* `DbSessionStore` needs to bind the sweep method to have access to instance state (like the logger) ([96057f6](https://github.com/proteinjs/user/commit/96057f620f10f0ed9c8de3e6e8202c1e4044eefe))





## [1.2.7](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.6...@proteinjs/user-server@1.2.7) (2024-08-16)


### Bug Fixes

* adjust clarity of checking existing pw reset token ([0e7f750](https://github.com/proteinjs/user/commit/0e7f750a2d94fedf051040c7072101f5b97b470b))





## [1.2.6](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.5...@proteinjs/user-server@1.2.6) (2024-08-16)


### Bug Fixes

* password reset logic ([a02cab4](https://github.com/proteinjs/user/commit/a02cab41355f0f4484b3351509ec8a113a775317))





## [1.2.4](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.2.3...@proteinjs/user-server@1.2.4) (2024-08-16)


### Bug Fixes

* refactored to implement new @proteinjs/logger/Logger api ([339adf6](https://github.com/proteinjs/user/commit/339adf671db190e157fcaadfb69ac3ba518a2bf1))





# [1.2.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.1.4...@proteinjs/user-server@1.2.0) (2024-08-06)


### Features

* add invite feature and SignupService ([50545d3](https://github.com/proteinjs/user/commit/50545d39c19238e9e1b3ec67c789c3c161860dc8))





# [1.1.0](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.35...@proteinjs/user-server@1.1.0) (2024-07-20)


### Features

* added `SocketIOSessionWatcher` to clean up Socket.IO sockets when sessions are destroyed ([37cf6ed](https://github.com/proteinjs/user/commit/37cf6ed3d8d8af20492d4a6ce4d5aa756cf2ab71))





## [1.0.34](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.33...@proteinjs/user-server@1.0.34) (2024-07-12)

**Note:** Version bump only for package @proteinjs/user-server





## [1.0.27](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.26...@proteinjs/user-server@1.0.27) (2024-06-27)

**Note:** Version bump only for package @proteinjs/user-server





## [1.0.14](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.13...@proteinjs/user-server@1.0.14) (2024-05-10)


### Bug Fixes

* add .md file type to lint ignore files ([372c51f](https://github.com/proteinjs/user/commit/372c51fdc0a48c8559321862e3b7cebe05e4955d))





## [1.0.13](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.12...@proteinjs/user-server@1.0.13) (2024-05-10)


### Bug Fixes

* `userCache` should not contain the password hash ([90abf84](https://github.com/proteinjs/user/commit/90abf84e75e0ef1cd9bb07a789a65ef43a527e24))





## [1.0.12](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.11...@proteinjs/user-server@1.0.12) (2024-05-10)

### Bug Fixes

- add linting and lint all files ([71defcd](https://github.com/proteinjs/user/commit/71defcd78dc479d2eef1f624c746c879f4e31daa))

## [1.0.10](https://github.com/proteinjs/user/compare/@proteinjs/user-server@1.0.9...@proteinjs/user-server@1.0.10) (2024-05-09)

### Bug Fixes

- do not name a column the same name as a table ([1442a9f](https://github.com/proteinjs/user/commit/1442a9f665f88feafa8ccb83631ef2fb7d741f20))

## 1.0.1 (2024-04-19)

**Note:** Version bump only for package @proteinjs/user-server
