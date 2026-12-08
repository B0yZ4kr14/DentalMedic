# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

This changelog begins with the localization + infrastructure roadmap. Changes
before it are not itemized here; see the git history and the
[implementation plan](https://github.com/B0yZ4kr14/DentalMedic).

## [Unreleased]

## [3.7.14] - 2026-12-08

The icon was installed and nobody could see it.

### Fixed

- **The favicon reaches the browser without a session.** The proxy redirected
  the icon request to the sign-in page, so the first thing anyone saw — the
  sign-in page, and the patient portal — showed no icon at all. The icon route
  is now excluded from the matcher, next to the probes that were already
  excluded for the same kind of reason: it is a static file of the
  installation, and the browser asks for it before it has a session.

## [3.7.13] - 2026-12-08

The icon was flat. Now it has a light source.

### Changed

- **The icon is a blue tooth with volume.** The old one was a white shape on a
  flat cyan tile — a silhouette with no light in it. The new one is a molar seen
  from the front, wide crown and two roots, filled with a gradient that runs
  from a lit upper left to a deep lower right, with a specular sheen on the
  crown, a rim light down the right edge, occlusion where the roots meet, and a
  soft contact shadow on the tile. It is drawn once, as vector, and rasterised
  from that single source, so the browser icon and the desktop launcher show
  the same drawing.

## [3.7.12] - 2026-12-07

The sweep came back with a real finding: a setting the installation could
change that nothing was reading.

### Fixed

- **`MAX_FILE_SIZE` is now a real ceiling.** It was documented in both
  example files and read by nobody, while seven endpoints each carried their
  own hardcoded limit — so an operator who set it changed nothing, and the
  value in the example (10 MB) silently disagreed with the limit on a data
  import (20 MB). It is now a global ceiling over the uploads: it can only
  lower a limit, never raise one, and unset every endpoint keeps exactly the
  limit it had. The error states the limit that was applied, so the number the
  person is given is the number that was enforced.
- **The variables the code reads and no file documented are documented**:
  the Google Calendar and Outlook Calendar OAuth credentials, and the app URL
  fallback.

### Removed

- **Two exports nobody calls are out**: `childLogger` in `lib/logger.ts` and
  `formatDateTime` in `lib/treatment-utils.ts` — confirmed dead by the
  compiler and by a search of the whole repository.

### Changed

- **The git history was rewritten**, so that the old brand appears in no
  commit, file, commit message or tag message. The content of this release
  did not change — the tree of `HEAD` is byte for byte identical — but every
  commit has a new SHA, so the branches and the tags were pushed with
  `--force`. The map of the old and the new SHAs is published in the
  operations documentation, so the evidence of the earlier deployments stays
  traceable. The backup of the previous history was written before the
  rewrite and verified.
- **The size messages became one message with the limit in it**, so that the
  limit that is enforced is the limit that is stated.
- **The tax backfill script has an entry point** (`npm run tax:backfill`),
  like the other maintenance scripts.

## [3.7.11] - 2026-12-07

The snapshot said what the lost records were; it now says how to put them
back.

### Added

- **`db-inventory.py` takes `--missing-from`**, the inventory of the live
  database. The records the snapshot holds and the live one does not are
  then given, each with the **complete statement that inserts it** — the raw
  text of the tuple, exactly as `mysqldump` wrote it, so the record goes back
  byte for byte. A table whose live inventory has no identifiers is not
  compared: it cannot say what is missing, and guessing would restore records
  that are there.
- **`db-restore.py` puts the records back.** It writes the statements to a
  file of SQL, and with `--apply` it writes to the database: it asks the
  installation for a snapshot first, it is idempotent — a record that is
  already there is reported and the run goes on — it says what happened to
  each record and exits 1 if one failed, and it orders the tables so the
  parents come before the children.

### Verified

- The round trip was made on the host: a holiday was deleted (8 → 7, 1818 →
  1817 records), the inventory of the snapshot was built against the live
  one and the record was named with its statement, `db-restore.py --apply`
  put it back, and the row came back **byte for byte identical** — same id,
  same name, same date, same timestamp. The counts closed at 8 and 1818.
- Running the restore a second time says "already there" and exits 0.

## [3.7.10] - 2026-12-07

The label of a chart entry was the notation of the tooth and not the tooth
itself.

### Fixed

- **The label of a chart entry is now the tooth and the condition** — "16 ·
  CARIES" — instead of the notation system, which was "FDI" whatever the
  tooth was. A label that is wrong is worse than a label that is thin: the
  operator restoring a lost chart entry was told the notation and not the
  tooth. Found by exercising the feature on the real identifiers of the host,
  not by reading the code.

## [3.7.9] - 2026-12-07

The identifier said which record was lost; the snapshot now says what it was.

### Changed

- **`db-inventory.py` takes `--snapshot`**, and reads the `database.sql` of a
  snapshot instead of the live database. The inventory of the snapshot has the
  same shape as the live one — the count of every table and the identifier of
  every record — and, on top of that, a **label** a person can recognise: the
  number of the invoice, the name of the patient, the code of the article.
  Reading the dump touches nothing and is faster than counting the live
  database, because there is no query per table.
- **`db-inventory-compare.py` takes `--snapshot-inventory`**, and then a lost
  record is named in full: `cmxbv1xuq000001o3e6u33276 · PAT202600001 ·
Mariana · Exemplo` — instead of a bare identifier.
- **The labels come from a curated list** of the columns that carry the
  business key of each table. The tables that have no natural name are left
  with the identifier alone, rather than with a column picked at random.
- **A column that smells of a secret is never a label**, whatever the list
  says — `password`, `token`, `secret`, `hash`, `otp` and the like. Checked
  against the dump of the host: 178 sensitive values in the dump, **zero** in
  the inventory, and the table whose only key is a token does not appear.

## [3.7.8] - 2026-12-07

The inventory knew how many records a table had lost, but not which ones. Now
it does.

### Changed

- **`db-inventory.py` takes `--ids`**, and records the primary key of every
  row of every table that has one. It is what turns "a table lost three
  records" into "these three records are gone". The identifiers are read with
  `JSON_ARRAYAGG`, so a value carrying a quote or a newline comes out
  properly escaped, and the count comes from the same query — the inventory
  with identifiers and the plain one agree on every table.
- **A table without a primary key is not dumped.** Its count is taken and its
  name is written under `tables_without_primary_key`, because the only key
  such a table has is a token (`VerificationToken`), and a token does not
  belong in a file that travels. In this schema every primary key is the
  `cuid()` of the record; the token of a payment link is a separate column
  and never enters the inventory.
- **`db-inventory-compare.py` names the records.** When both inventories carry
  identifiers, the comparison says which records are gone and which appeared,
  instead of only how many. `--max-ids` caps how many identifiers are printed
  per table (20 by default) and the rest are counted. Without the identifiers
  the comparison still reports the count and says where they come from.

## [3.7.7] - 2026-12-07

The scripts that prove a deployment did not touch the data were ad hoc, in
`/tmp`, and are now versioned and part of the runbook.

### Added

- **`db-inventory.py`** counts the rows of every table of the host's database,
  exactly — `COUNT(*)` per table, not the approximation of the engine, because
  an approximation cannot prove that a record was not lost. The credentials
  come from the configuration of the installation and are never printed: the
  password travels in the environment of the container, not on a command line
  that `ps` would show.
- **`db-inventory-compare.py`** compares two inventories and exits 1 if any
  table lost records, so a deployment that drops data can stop a pipeline. A
  table that grows is reported but does not fail the comparison: the
  application may legitimately write during the deployment.

### Changed

- **The runbook now says how to prove the data did not change.** Before and
  after a deployment, the inventory of the database is counted and the two
  moments are compared. The promise that the registration data and the
  fictitious examples of the demonstration clinic stay as they were stops
  being an assumption and becomes a measurement.

## [3.7.6] - 2026-12-07

The release of the sanitisation that was deployed carried three quotations of
the word it had removed. They were inside the evidence file that describes
the sweep — the file that says what was replaced, quoting the old wording to
explain it. The application itself was free of the old brand everywhere it
matters: the SEO keyword, the schema, the four catalogues. The residue was
documentation, and documentation travels inside the image.

### Changed

- **The evidence file of the sanitisation no longer quotes the word it
  removed.** It now describes the change — the words that named the category
  of the old system were replaced by "your previous system", and the same in
  Brazilian Portuguese with "o seu sistema anterior" — without repeating the
  old wording. Nothing else in the repository carried the brand; this was the
  last of it.

### Notes

- The version moved to 3.7.6 because the tree on the host runs the tag, not
  the branch: the deployed tree of 3.7.5 had the three quotations in it, and
  only a new release could take them out of the installation.

## [3.7.5] - 2026-12-07

The repository was walked end to end for three things: settings that were cut
short, code that nothing uses, and every mention of the previous brand. The
sanitisation happened in the working tree — the git history was not rewritten,
and no historical record was deleted.

### Changed

- **Every mention of the previous brand is gone from what is versioned.** The
  56 occurrences of the old brand — in its hyphenated, capitalised,
  underscored and spaced forms, and of the bare category word — are now zero.
  The SEO keyword of `app/layout.tsx`, the comment in
  `lib/i18n/config.ts` and the banner of the import section in
  `prisma/schema.prisma` were rewritten; the four catalogues now speak of the
  clinic's **previous system**, whoever wrote it, without moving, adding or
  removing a single key; the operations README and changelog say "the previous
  brand" and "the previous installation".
- **The three evidence files of December 5th were redacted, not deleted.** They
  carried the literal names — the containers, the image tags, the paths on the
  disk, the old database name and the old repository URL. Those became a
  marker, and each file now states that the redaction happened, why, and where
  the literal values still are: in the git history, in the commits before this
  revision.

### Removed

- **Dead code, confirmed by two independent methods before anything was
  deleted.** Counting words across the files says a symbol used inside its own
  file is dead, and says a re-export of a live symbol is dead — both are false.
  The list went from 5812 candidates to 86 with the TypeScript compiler, and
  from 86 to 14 with a second, independent pass. Gone: `AppSession` and
  `getCurrentUser` (`lib/auth.ts`), `paymentMethodIcons`
  (`lib/billing-utils.ts`), `CHART_SEMANTIC` (`lib/chart-theme.ts`),
  `PERMANENT_TOOTH_NUMBERS` (`lib/dental/dmft.ts`), `resetStorage`
  (`lib/storage/index.ts`), `closeQueue` (`lib/queue/index.ts`),
  `closeRedisConnection` (`lib/queue/connection.ts`), `toothSurfaceLabels`
  (`lib/treatment-utils.ts`), and the `DashboardSkeleton`, `DetailPageSkeleton`
  and `FormPageSkeleton` components of `components/ui/page-skeleton.tsx`.
- **Two orphan files** that nothing imported: `components/ui/form-field.tsx`
  and `lib/toast-utils.ts`. The application raises its toasts through `sonner`
  directly; that file described a helper for a hook that no longer exists.

### Notes

- **No configuration was truncated.** Every JSON file parses, no object repeats
  a key, no ICU placeholder is unbalanced, no value carries a replacement
  character, no value is empty, and the four locales carry exactly the same
  keys. The one suspect, `devices.payloadExample`, is not cut short: the page
  completes the sentence with the element that follows it, and the result
  reads "Payload example for /api/devices/data:".
- The client generated by Prisma under `lib/generated/` still holds a copy of
  the schema; it is build output, ignored by git, and is rewritten on every
  build.

## [3.6.4] - 2026-12-06

The sign-up quota of 3.6.3 was tight enough to block the installation's own
routine.

### Fixed

- **The public sign-up now allows thirty registrations an hour** per client
  address, instead of ten. Ten was close enough to the installation's own
  smoke test that a routine check could be refused; thirty still stops a
  flood (thirty clinics an hour, each with an administrator and a hashed
  password) without getting in the way. The counter lives in the app
  process, so it starts fresh on every restart.

### Changed

- The installation's smoke test now says what is wrong when the sign-up
  answers 429, instead of failing every step that follows with a confusing
  "unauthorized".

## [3.6.3] - 2026-12-06

Every API route audited for authentication and tenant isolation. Two holes
closed. **No schema change and no data migration.**

### Security

- **Device readings could be posted by anyone, for any device.**
  `POST /api/devices/data` had no authentication at all — its comment claimed
  a device API key that has never existed in the schema — and it looked the
  device up by id alone. Any stranger could write sensor readings to another
  clinic's equipment and flip its status. The endpoint now needs the session
  of a member of staff of the clinic that owns the device, and the device is
  looked up within that clinic. A per-device API key is the right shape for a
  real device fleet posting on its own; until the `Device` model carries one,
  the endpoint is staff-only, like the read beside it.
- **The public sign-up was not throttled.** Creating a clinic is public, and
  every call writes a hospital, a user, a staff member and a credential, and
  hashes a password — a script could fill the database and burn CPU. It now
  allows ten sign-ups per hour per client address, with the same limiter the
  other public routes already use.

### Changed

- The devices page says that those endpoints need the session of a member of
  staff of the clinic that owns the device.

### Audited, unchanged

- All 327 route handlers and the 723 Prisma calls behind them were checked
  for a session, a clinic filter, and a tenant id that comes from the
  request. The remaining handlers without a session are the intended public
  ones: the sign-in and the mobile token, the patient portal's OTP, the
  public booking and payment links, the OAuth callbacks (signed `state`),
  the cron routes (they walk every clinic on purpose), the health probes,
  the e-mail tracking pixel and the payment webhook (signature verified).
- Everything else was already scoped: the clinic filter is in the `where`,
  or the record is read and its clinic checked in code before it is touched.

## [3.6.2] - 2026-12-06

Three security holes closed, two tenants stopped from seeing each other's
data, and the installation with e-mail switched off now says so where it
matters. **No schema change and no data migration.**

### Security

- **Survey responses were readable without signing in.** The endpoint that
  returns the answers patients gave — with their IP address and user agent —
  had its session check commented out and no clinic filter at all: anyone
  could read any clinic's answers by guessing a survey id. It now requires a
  session and only answers a survey of the signed-in clinic. A patient named
  in a submitted answer has to belong to that survey's clinic too, so one
  clinic can't file its answers against another clinic's patient.
- **The calendar `state` could be forged.** Both OAuth flows (Google and
  Outlook) handed the provider a `state` that was only base64-encoded JSON:
  anyone could write one naming another user, run their own authorisation,
  and land the callback with their own tokens stored against that user's
  calendar integration — the victim's appointments would then sync into the
  attacker's account. The state is now signed with the server secret
  (`lib/oauth-state.ts`), carries an expiry, and the callback checks the
  signature in constant time before it uses anything it carries.
- **The e-mail signature crossed clinics.** `generateEmailHTML` read the
  clinic's signature from the settings table without a `hospitalId`, so the
  reminder a clinic sent could carry another clinic's signature in the
  footer. It is now read for the clinic that sends the message.

### Fixed

- **A patient of one clinic could be named in another clinic's e-mail.** The
  patient id in a send comes from the caller, and it was used as-is: the log
  row ended up pointing across the tenant line. The patient is now looked up
  within the clinic that sends.
- **An installation with e-mail switched off still stored SMTP settings.**
  The sending endpoints answered 400 ("e-mail is disabled"), but the settings
  endpoint happily saved a host, a user and a password that no message would
  ever use. It now refuses, the settings page says that e-mail is switched
  off on this installation and disables the save and test buttons, and the
  GET tells the page whether the installation sends e-mail at all.
- The proxy no longer lists `/verify-email` and `/invite/accept` as public
  routes: both pages were removed in 3.6.0.

## [3.6.1] - 2026-12-06

The setup guide stops sending people to a page that is no longer there.

### Fixed

- **The clinic's setup guide still taught "Invite Staff via Email"**, a page
  that release 3.6.0 removed, and the German catalogue had never translated
  that guide at all. It now explains how an administrator sets a new password
  for someone who has forgotten theirs, in all four languages.
- The e-mail section of the same guide now says what e-mail is for —
  notifications only — and that a clinic can run with `EMAIL_ENABLED=false`.
- The breadcrumb no longer calls the access-help and reset pages "Forgot
  Password" and "Reset Password", and no longer names the removed
  verification page.

## [3.6.0] - 2026-12-06

Authentication becomes entirely local. **No e-mail is needed to run the app**:
no SMTP server, no domain, no transactional provider.

### Removed

- **Password reset by e-mail.** Better Auth is no longer given a
  `sendResetPassword` function, so `/request-password-reset` answers **400
  `RESET_PASSWORD_DISABLED`** and no reset link can be sent even by accident.
  The `/forgot-password` and `/reset-password` pages now say who sets a
  password — the clinic administrator, from Settings → Staff — and the login
  link reads "Access help" instead of "Forgot password?".
- **The e-mail verification of the clinic signup.** The new administrator is
  signed in by the page that creates the clinic and lands on the dashboard;
  no token is written and no e-mail is sent.
- **The invitations.** The Staff → Invites page, the invitation routes and the
  acceptance page are gone. A member of the clinic is created in **Staff →
  New** with a temporary password, and chooses their own the first time they
  sign in — the same way an administrator has always been able to reset it.
  The `StaffInvite` table is left in the database, unused, like the other
  vestigial tables.
- `lib/email-helpers.ts` (invitation, verification and reset e-mails) and the
  reset-token handling in `lib/auth-passwords.ts`.

### Added

- **`EMAIL_ENABLED`.** Set it to `false` and the installation sends no e-mail
  at all: reminders are skipped, scheduled messages are closed with the
  reason, and a manual send says so instead of failing halfway. The
  operations that would have triggered an e-mail — booking an appointment,
  for instance — keep working. On by default, so an installation with SMTP
  and no opinion keeps sending.

### Tests

- `tests/unit/local-only-auth.test.ts` pins the three things that make the
  authentication local: Better Auth has no reset function, the e-mail
  authentication flows are gone from the code, and the e-mail switch refuses
  to queue anything when it is off.
- The tests that covered the removed flows were rewritten or removed.

## [3.5.2] - 2026-12-06

Removes the last English strings that survived the Brazilian Portuguese
translation.

### Fixed

- **The breadcrumb was in English.** It named every module in the app from a
  table baked into the component, so a clinic running in Portuguese still read
  "Patients > Details" at the top of every page. The 73 route labels now come
  from the catalogue, along with the "Details" label for a record and the
  accessible name of the trail.
- **Every route has a label.** Nineteen routes — `/bills`, `/records`,
  `/reset-password`, `/audit-log`, `/setup-guide` and the rest — had no
  entry at all and fell back to the English slug. A test now fails if a page
  is added without one.
- **The dialog close button** announced "Close" to screen readers in every
  language. It is the one deliberate deviation from the upstream shadcn
  primitive, and it is documented in the file.
- **The export menu** (button, menu entries and the four toast messages),
  **the patient portal navigation** (nine labels), the **date placeholders**
  ("From Date", "To Date"), the **tab and image alt labels** and the **patient
  portal tab title** are now translated too.
- **The billing dashboard decided whether to show the "you need another role"
  hint by looking for the English word "permission" in the error message.**
  The API answers in the reader's language, so in Portuguese the hint never
  appeared. It now keys off the HTTP status.

### Tests

- `tests/unit/i18n-hardcoded-literals.test.ts` pins the new strings to the
  catalogues, checks that every route has a label, and fails if the English
  literals come back to the components.
- `tests/components/breadcrumb-i18n.test.tsx` renders the breadcrumb against
  the Portuguese catalogue, so a missing key shows up as English wording
  instead of passing silently.

### Known gaps

- `components/imaging/dental-3d-viewer.tsx` is still in English. No page
  mounts it — only a test imports it — so it was left alone rather than
  adding a hundred and thirty catalogue strings for an unreachable screen.

## [3.5.1] - 2026-12-06

Shows the findings recorded on deciduous teeth instead of computing them and
leaving them out of sight.

### Fixed

- The chart counted the findings on primary teeth (`primaryTeeth`) but never
  displayed them, so a finding recorded on a deciduous tooth looked like it
  had gone missing. The count now appears under the summary, in the language
  of the clinic.

## [3.5.0] - 2026-12-06

Adds Brazilian Portuguese as a first-class locale and closes two gaps in the
odontogram.

### Added

- **Portuguese (Brazil) throughout the app.** `pt-BR` joins `en-IN`, `en-US`
  and `de-DE`: a complete UI catalogue (5948 strings) and a complete set of
  API error messages (599), with regional defaults of BRL, BR and
  America/Sao_Paulo. The language switcher names it through
  `Intl.DisplayNames`, so there is no table to keep in sync.
- The chart now accepts the twenty **primary (deciduous) teeth**
  (`51-55, 61-65, 71-75, 81-85`), which the numbering module already handled.
  Findings on them are reported separately in the summary: the WHO DMFT index
  covers the permanent dentition only, so a deciduous tooth must not distort
  it, but it must not vanish from the record either.

### Fixed

- **The legend had two colours missing.** `ABSCESS` and `PERIODONTAL` were
  offered as conditions but had no swatch and no fill, so the legend showed
  them without a square and a tooth charted with them came out green, like a
  healthy one. Both now have a colour of their own.

### Tests

- `tests/unit/i18n-pt-br.test.ts` fails if the Portuguese catalogue drifts
  from the English one — a missing key, a changed `{placeholder}`, an
  untranslated message the API sends, or a stale entry nobody sends any more.
- `tests/unit/dental-chart-conditions.test.ts` fails if a condition is ever
  offered without a colour.

## [3.4.1] - 2026-12-06

Lets a self-hosted installation point the AI at any OpenAI-compatible gateway
— OmniRoute over the tailnet, a corporate proxy — without touching the code.

### Added

- `OPENROUTER_BASE_URL`: the gateway's base URL. Unset, the app talks to
  OpenRouter as before.
- `AI_MODEL` and `AI_MODEL_<TIER>`: the model id per tier (`fast`, `chat`,
  `default`, `reports`, `query`, `scheduling`, `billing`, `insights`,
  `clinical`, `command`). Unset, each tier keeps its OpenRouter id; the
  tier's token budget and temperature are untouched by the override.

## [3.4.0] - 2026-12-06

Makes the odontogram the app's single dental chart and validates it against the
upstream project it was adapted from.

### Changed

- **One odontogram.** The treatment editor used a second, older chart: a plain
  grid of buttons that read a data shape the dental-chart API never returned
  (a comma-joined `surfaces` string instead of the five surface columns) and
  offered a condition the database does not have (`EXTRACTION_NEEDED`). It
  never showed the recorded findings. It is replaced by a picker built on the
  standard odontogram — same anatomy, same data source, same condition
  colours — so the teeth look the same wherever they appear.
- A failed AI request now answers with a status that says what happened
  instead of a generic server error: 503 when the AI provider has no
  credentials (the AI layer is optional in a self-hosted install), 502 when
  the provider itself fails. The provider's raw message, which named the
  environment variable to set, is no longer sent to the browser.

### Added

- The AI provider's configuration state is read from one place
  (`isAIConfigured()`), shared by the AI routes and the settings page.

### Validated

- The upstream project (React Advanced Odontogram v2.9.0) was installed
  unmodified and its own suite was run: **2414 tests passed, 2 skipped, no
  failures**.
- The ported tooth numbering was compared against the upstream implementation
  over the whole FDI space, the three notation systems and a set of malformed
  inputs: **439 cases, zero divergences**.

## [3.3.1] - 2026-12-06

Fixes the redirect loop that kept a brand-new clinic out of the system.

### Fixed

- A clinic created from the sign-up page could not open any page. The wizard
  that asks for the clinic details lived inside the group whose layout sends
  unfinished clinics to that wizard, so the page redirected to itself and the
  browser gave up with "too many redirects". The user stayed signed in, but
  the system was unreachable. The wizard now lives in its own group; the
  address does not change.

## [3.3.0] - 2026-12-06

Reworks the dental chart into a real odontogram: every tooth is drawn with
its anatomy, findings are charted on the surface they affect, the notation
can be switched and the chart reports the WHO DMFT caries index. No database
migration: the chart keeps using the data it already had.

### Added

- The dental chart draws every tooth with its anatomy (incisor, canine,
  premolar and molar, upper and lower), with the affected surfaces
  highlighted.
- Findings are charted per surface (mesial, distal, occlusal, buccal and
  lingual) on the chewing surface of the tooth, with the clinical name of
  each surface: an upper incisor is charted as _incisal / facial / palatal_,
  a molar as _occlusal / buccal / palatal_.
- The chart switches between the FDI, Universal (ADA) and Palmer notations.
  The chart keeps storing FDI numbers; only the label under each tooth
  changes.
- A DMFT panel reports the WHO caries index (decayed, missing and filled
  teeth) with the breakdown per quadrant. Third molars are excluded from the
  index, as WHO recommends.
- The conditions _abscess_ and _periodontal_ can be recorded, which the data
  model already allowed.
- A German translation of the dental chart, which was only available in
  English.

### Fixed

- The summary counted findings instead of teeth, so a tooth with two findings
  was counted twice. It now counts distinct teeth, and the number of present
  teeth is right when a tooth carries more than one entry.

## [3.2.0] - 2026-11-18

Adds a full audit trail: every change to clinic records and every sign-in is
logged, with who made it and what changed. Also fixes the dashboard's pending
count, and runs the end-to-end tests on every pull request. One database
migration; read "Upgrading" below before you upgrade.

### Added

- The audit log (Reports → Audit Log) records every change to clinic records:
  who made it and when, from where (the web app, the mobile app or the patient
  portal), which record, and each changed field's old and new value. Until now
  it held only AI actions, data imports and automations. Changes undone by a
  failed save aren't logged. Passwords, keys and tokens show only that they
  changed, and Aadhaar, PAN and bank account numbers only their last four
  digits.
- Sign-ins are logged too: staff on the web and in the mobile app, and patients
  in the portal.
- The Audit Log page lists each entry's changes (old → new) and the record's
  name, searches them, filters by more kinds of record, and is translated into
  German.

### Changed

- The end-to-end test suite runs on every pull request, not only nightly.

### Fixed

- The dashboard's "Today's appointments" card counted every booking from
  tomorrow on as pending. It now counts today's appointments not yet seen.

### Upgrading

- One migration, `20261118120000_audit_log_record_changes`. It adds two columns
  and an index to the audit log table, and takes moments.
- The audit log now grows by one row per change, about 1 KB with its indexes.
  A clinic making 300 changes a day adds about 120 MB a year. Nothing prunes
  it.

## [3.1.0] - 2026-11-17

Closes the gaps left after 3.0.0: every dead button now leads somewhere,
scheduled messages are sent, staff can reset and change their passwords, and
errors from the server come in the user's language. Also two security fixes.
One database migration; read "Upgrading" below before you upgrade.

### Added

- An inventory item page (stock levels and status, prices, supplier, recent
  stock transactions and batches) and item editing. The inventory list's
  "View details" and "Edit" used to open a missing page.
- A lab order page (details, status history and documents) with a control to
  change the order's status, and lab order editing.
- Refunds from the Payments page, in a dialog.
- Viewing and editing suppliers, including their status, in the supplier
  dialog.
- Editing draft invoices (items, discount, payment terms, notes), saving them
  as drafts or finalizing them.
- Editing treatments (clinical notes, teeth, cost, follow-up) and treatment
  plans (details and procedures; procedures already started stay in the
  plan with their progress).
- Insurance claim pages: create a claim from a patient's invoices and
  insurance policy, view it, edit it while it's a draft, and move it through
  submission, review, the insurer's decision and settlement. "New Claim",
  and a claim's "View Details" and "Edit", used to open missing pages.
- "Send later" on the Communications page: the SMS and email forms take an
  optional date and time.
- `GET /api/cron/outbox` sends scheduled messages that are due, for running
  that from an external scheduler (see `OUTBOX_INTERVAL_SECONDS` below).
- Forgot password: "Forgot password?" on the sign-in page emails a link to
  choose a new password. It works once and expires in an hour, and resetting
  signs the account out everywhere.
- Changing your password, in Settings → Profile. It signs you out on your
  other devices.
- Choosing your own password when someone else set it. Staff created by an
  admin, staff whose password an admin sets on the Staff page, and staff
  brought in by a data import must choose their own password at their next
  sign-in. Until they do, the app shows only that page, the API answers 403
  (`PASSWORD_CHANGE_REQUIRED`), and the mobile app can't sign them in.

### Changed

- The README is rewritten, with screenshots, a feature overview and an FAQ. The
  developer setup moved to `docs/DEVELOPMENT.md`; `SELF_HOSTING.md` now also
  covers health checks and running the image without Compose.
- New passwords follow the clinic's password rules from Settings → Security
  (length, upper and lower case, numbers, symbols). This applies when changing
  or resetting a password, when an admin sets one, and when accepting an
  invitation, and the rules are ticked off as you type. The rules were saved
  before but never applied. Clinic signup still needs 8 characters. Password
  expiry and the page's other settings (session timeout, login attempts,
  two-factor, IP lists) aren't applied yet.
- Email uses the server's `SMTP_*` settings for any clinic that hasn't set up
  its own in Settings → Communications, with the clinic's name as the sender.
  The sender address can be set with `SMTP_FROM`.
- Error messages from the server are in the user's language, like the rest of
  the app: the staff member's or patient's own setting, else their clinic's.
  They were always English, so a German-speaking clinic saw English errors
  under German screens. All of them are translated into German. Messages from
  the mobile app's requests follow the staff member's language too.

### Security

- Staff invitation and signup verification emails were stored in the email
  log with their links, and any signed-in staff member can read that log.
  Someone could open a pending invitation meant for a colleague (for example a
  new admin) and create that account with their own password. Emails are now
  logged with the token removed, and a migration removes the tokens already
  logged.
- Invitation and email-verification tokens were generated with
  `Math.random()`, which is predictable. They now come from the system's
  cryptographic random number generator.
- `POST /api/communications/triggers` accepted a built-in default secret when
  `CRON_SECRET` was unset. It now refuses every request until `CRON_SECRET` is
  set. (The Docker Compose setup has always required it.)

### Fixed

- Invoices showed no date: the invoice list, the invoice page ("Created on -")
  and the billing report's outstanding invoices read a field invoices don't
  have. They now show the date the invoice was created.
- The dashboard's upcoming appointments all showed 05:30 am (midnight UTC)
  instead of their booked time, listed same-day appointments in no particular
  order, and named the doctor without "Dr." as the rest of the app does.
- The demo data's doctor was named "Dr. Priya", which showed as "Dr. Dr.
  Priya Kumar". New installs seed "Priya Kumar".
- The `SMTP_*` settings in `.env` were documented (password resets "silently
  do nothing" without them) but nothing read them. They're now the email
  fallback described above. The `SMS_API_KEY` and `SMS_SENDER_ID` variables,
  also never read, are gone from the examples: SMS gateways are set per clinic.
- Scheduled emails and SMS were never sent, unless a Redis queue and its
  worker were running. The app now sends them itself within a minute of their
  time. A scheduled SMS still only goes out between 9 AM and 9 PM IST, and a
  message is cancelled instead if the patient has turned that channel off in
  the meantime.
- With more than one clinic, email and SMS could go out through another
  clinic's SMTP server or SMS gateway. Each clinic now sends with its own
  settings, and changes to them apply from the next message instead of after
  a restart.
- An SMS could not be scheduled at night even for the next day: the 9 AM–9 PM
  rule was checked against the time of scheduling. It's now checked against the
  time the SMS will go out.
- Every email or SMS sent for a particular patient failed with "Patient has
  disabled email/SMS communication". This covered the automated appointment
  reminders, birthday wishes, payment reminders, lab-ready notices and review
  requests, and bulk SMS to patients. A patient without saved communication
  preferences, which is every patient since nothing saves them, counted as
  having turned both off. Such patients now get the defaults: email and SMS on.

- Creating a lab order always failed: the form sent work types the database
  rejects.
- Searching lab orders, lab vendors, inventory items, medications and
  prescriptions failed with an error.
- The lab orders list ignored its vendor, work type and priority filters. The
  priority filter no longer offers "Rush", which no order can have.
- The supplier and new stock transaction dialogs had an opaque black backdrop
  (since 3.0.0).
- "Medical history" in the patients list opened a missing page; it now opens
  the patient's medical history.
- Changing an insurance claim's status (submitting, approving, rejecting or
  settling it) always failed with an error.
- Filtering insurance claims by date failed with an error, and the claims
  list's "Submitted" column was always empty.

### Upgrading

- New passwords must meet the rules on Settings → Security. A clinic that has
  never saved them gets the defaults shown there: at least 8 characters, with
  upper and lower case, a number and a symbol. Existing passwords keep
  working.
- Imported staff who never changed their temporary password are asked to
  choose their own at their next sign-in, and can't use the mobile app until
  they have.
- For "Forgot password?" to work, give each clinic email settings or set
  `SMTP_*` in `.env`. Without email, an admin can still set a temporary
  password on the Staff page.
- One migration, `20261113120000_redact_tokens_in_email_log`. It only rewrites
  logged email bodies, replacing invitation and verification tokens with
  `[removed]`. The emails already sent still work. Take a backup first as
  usual.
- Scheduled messages start sending after the upgrade. Any that are already
  more than 24 hours overdue are cancelled rather than sent late, with a note
  saying why; ones less than 24 hours overdue are sent.
- `OUTBOX_INTERVAL_SECONDS` (default 60) sets how often the app checks for due
  messages; `0` turns that off, for when `/api/cron/outbox` is called from
  your own scheduler instead. Running both is safe: no message is sent twice.
- A scheduled email can no longer carry attachments (they were never stored,
  so they couldn't be sent later).
- Automated patient messages (appointment reminders, birthday wishes, payment
  reminders, lab-ready notices, review requests) can now reach patients
  whenever `POST /api/communications/triggers` runs. If you call it from a
  scheduler, check your templates and trigger settings first. There is no
  screen yet to record a patient who asks not to be contacted.
- Leave `REDIS_URL` unset in the Docker Compose setup: the queue's worker isn't
  in the image, so with Redis set, email and SMS wait in the queue unsent.

## [3.0.0] - 2026-11-11

A major version because of the browser requirements below. Docker Compose
installs upgrade as usual: no database migrations and no configuration
changes.

### Changed

- **Browser support: Safari 16.4+, Chrome and Edge 111+, Firefox 128+.** The
  app's styles move to Tailwind CSS 4 (from 3.4), which relies on CSS features
  (cascade layers, `@property`, `color-mix()`) that older browsers lack; in
  them the app renders unstyled or broken. The look is unchanged in supported
  browsers.
- Tailwind CSS 4: the configuration moves from `tailwind.config.js` into
  `app/globals.css` (`@theme`), PostCSS uses `@tailwindcss/postcss` instead of
  `tailwindcss` + `autoprefixer`, and `tailwindcss-animate` is replaced by
  `tw-animate-css`.
- Prisma 7 (from 5.22). The app reaches MySQL through Prisma's MariaDB driver
  adapter (`@prisma/adapter-mariadb`) instead of Prisma's native query engine.
  The generated client lives in `lib/generated/prisma` (created by
  `npm install`; import from `@/lib/generated/prisma/client`, or `.../enums`
  for enums), and the CLI's settings are in `prisma.config.ts`.
- `npm run db:migrate` and `npm run db:push` regenerate the client themselves
  (Prisma 7's commands no longer do), and `npm run db:seed` runs
  `prisma db seed`.
- The Docker image is about 85 MB larger (664 MB). It still carries the Prisma
  CLI for `migrate deploy`, and Prisma 7's CLI loads more packages, although
  the app no longer needs Prisma's query engine.

### Added

- Visual snapshot tests for checking UI-wide changes against the UI as it
  was (`npm run visual:baseline` / `npm run visual:compare`, see
  TEST_PLAN.md): every page, plus menus, dialogs, toasts and focus states,
  on desktop, phone and in dark mode. Not run in CI.

### Fixed

- Each app instance could open up to three connection pools of
  `connection_limit` connections (one per server bundle). It now opens one,
  and opens its connections at start-up, so each instance holds exactly
  `DB_CONNECTION_LIMIT`.
- The AI suggestions' count of unconfirmed appointments for tomorrow always
  came out as zero.
- The demo users created by `npm run db:seed` couldn't sign in.
- SELF_HOSTING.md showed image versions with a leading `v` (`v1.0.0`), a tag
  that doesn't exist; the images are tagged `3.0.0`, `3.0`, `3` and `latest`.

### Upgrading

- Before upgrading, check that the browsers your clinic uses are supported
  (see above). On iPhones and iPads, Safari updates with the system, so they
  need iOS/iPadOS 16.4 or later.
- No database migrations. `DATABASE_URL` keeps its format and its
  `connection_limit`, `pool_timeout`, `connect_timeout` and `socket`
  parameters; other Prisma-specific parameters are ignored.
- The connection to MySQL is encrypted only when `DATABASE_URL` has
  `sslaccept=strict` (verify the server certificate), `sslaccept=accept_invalid_certs`
  or `sslcert=<CA file>`. If your database requires TLS, add one of them. The
  bundled Docker Compose setup doesn't need it.
- Prisma no longer reads `.env` itself. The npm scripts load it; when running
  a script directly, use `npx tsx --env-file-if-exists=.env <script>`.

## [2.1.2] - 2026-11-10

### Security

- Dependency overrides for the two open advisories: exceljs's uuid is raised
  to 11.1.1 (exceljs's latest release still pins uuid 8; the affected v3/v5/v6
  functions were never called), and the ESLint tooling's minimatch to 11
  (development only).

### Fixed

- Automated and system messages were never sent: appointment reminders,
  birthday wishes, payment reminders, lab-ready notifications, review
  requests, clinic-signup verification emails, staff invitations (and
  resends), and the settings "send test message" button. Each failed before
  sending because its log row was written without a clinic, which the
  database rejected. They now record the clinic. Messages sent by hand from
  the Communications page were not affected.
- Template emails only use templates that belong to the sender's clinic.
- Removing a device on the Devices page did nothing: the page waited for a
  confirmation dialog that it never displayed.
- The AI settings page shows whether the AI provider's credentials are
  configured, instead of always saying "Check .env".
- The AI analytics endpoints (patient segments, no-show risk, inventory and
  cash-flow forecasts) answer a signed-in user without the right role with
  403 instead of 401.

### Changed

- Removed about 200 unused imports, variables, functions and validation
  schemas flagged by code scanning. No behaviour change. `DAILY_DOMAIN` is
  dropped from the docs: the app never read it (Daily.co room URLs come from
  its API).

### Upgrading

- No migrations or configuration changes. Automated reminders, signup
  verification emails and staff invitations start sending once SMTP/SMS is
  configured; check your templates and trigger settings before upgrading if
  you don't want them to start.

## [2.1.1] - 2026-11-10

### Security

- SMS and email history (`GET /api/communications/sms` and `/email`) returned
  every clinic's messages, not just the caller's: any signed-in staff member
  could read other clinics' patient phone numbers, email addresses and message
  text. Both are now scoped to the caller's clinic. Present since the first
  release.
- The SMS log no longer stores patient-portal login codes: the code is masked
  in the log, while the patient still receives it.
- Message history filters are validated: `limit` is capped at 1000 and invalid
  dates are rejected.

### Upgrading

- No migrations or configuration changes. Upgrade promptly: every earlier
  release exposes other clinics' message history to signed-in staff.

## [2.1.0] - 2026-11-10

### Fixed

- Staff created by a data import can now sign in. Each was given a random
  temporary password that was never shown to anyone; the import result now
  lists them once, with a copy button, for the admin to hand out.
- Staff import maps role names like "Lab Tech" or "accountant" onto the
  app's roles. Unknown roles (e.g. "Nurse", which used to fail the row) import
  as receptionists.

### Security

- Rate limits on the mobile token, patient OTP, public booking and public
  payment endpoints no longer trust the client-supplied first
  `X-Forwarded-For` entry, which let a client pick a fresh rate-limit key per
  request behind a proxy that appends to that header. They now use the same
  rules as the sign-in limiter, and IPv6 clients are limited per /64.
- Patient portal OTPs are stored as an HMAC keyed with `NEXTAUTH_SECRET`
  instead of the code itself, compared in constant time, and generated from a
  cryptographic source instead of `Math.random()`. Codes requested before the
  upgrade (valid for 5 minutes) stop working; patients request a new one.
- The patient portal no longer falls back to a built-in signing secret when
  `NEXTAUTH_SECRET` is unset in production; it refuses to sign instead.

### Added

- `TRUSTED_PROXIES` (optional): the addresses or CIDR ranges of your reverse
  proxies, for setups where the proxy appends to `X-Forwarded-For` or there is
  more than one hop. Not needed behind the bundled Caddy config. See
  SELF_HOSTING.md.

### Changed

- Dependency updates: Next.js 16.4.5, Better Auth 1.7.18, @hookform/resolvers
  7, nodemailer 10.3.1, lucide-react 1.70, the AWS and Anthropic SDKs, and
  (development) jsdom 31, @testing-library/jest-dom 7, Vite 8.3.6, Vitest 5.1
  and @types/node 26. GitHub Actions moved to setup-node 7, upload-artifact 7,
  docker/metadata-action 6 and docker/login-action 4.

### Upgrading

- No database migrations and no required configuration changes. Set
  `TRUSTED_PROXIES` only if your reverse proxy appends to `X-Forwarded-For`
  (see SELF_HOSTING.md).

## [2.0.1] - 2026-11-08

### Fixed

- Clinics are no longer capped at 3 staff, 100 patients and 500 MB of
  storage. Clinic signup put every clinic on the hosted edition's FREE plan,
  whose caps a self-hosted install had no way to raise. New clinics are
  unlimited, and a migration lifts the caps on existing ones.

### Removed

- The public `/pricing` page, which listed hosted-edition plans that cannot be
  bought for a self-hosted install.

### Upgrading

- Apply the database migration `20261108120000_self_hosted_unlimited`
  (`npx prisma migrate deploy`; with Docker Compose, the `migrate` service runs
  it).

## [2.0.0] - 2026-11-08

### Added

- Internationalization across the client UI with `next-intl` and clinic-aware
  formatters; `en-IN`, `en-US`, and a full `de-DE` locale (German on core
  flows, English fallback elsewhere).
- Pluggable tax providers (`lib/tax`): India GST (CGST/SGST/IGST), EU VAT, and
  US sales tax, selected by country.
- Per-country seed data and geography (`prisma/seed-data/{IN,US,DE}`, region
  lists for address fields) and clinic-timezone-aware calendar sync.
- Staff Documents tab (uploads via the storage driver), an Add-Supplier form,
  billing-report Excel export, and an AI API-key status check.
- Outlook Calendar integration (Microsoft Graph), alongside Google Calendar.
- Background job queue (BullMQ) for email/SMS dispatch and communication
  triggers, with a zero-config inline fallback when `REDIS_URL` is unset.
- Single sign-on via OIDC, enabled by configuration (`OIDC_ISSUER`); no change
  to the credentials login when unset.
- Choice of AI provider via `AI_PROVIDER`: OpenRouter (default), Anthropic, or
  Amazon Bedrock.
- Structured JSON logging (pino) to stdout, replacing ad-hoc `console.*` in
  server code.
- Dependabot (npm + GitHub Actions) and a CodeQL analysis workflow.
- Community health files: Code of Conduct, this changelog, and `CODEOWNERS`.

### Changed

- **Node.js 24 LTS is now required to run the app** (the Docker image is built
  on `node:24-alpine`). Node 22.22.2+ still works for development.
- Authentication migrated from next-auth to Better Auth. Existing passwords are
  preserved (bcrypt); the mobile Bearer-token and patient-OTP paths are
  unchanged. Better Auth's own sign-up endpoints are disabled: accounts are
  only created by clinic signup, invitations, staff management and import.
- Dependency majors: date-fns 4, lucide-react 1, @hookform/resolvers 6, and
  (development) ESLint 10, TypeScript 7, Vite 8, Vitest 5, jsdom 30.

### Removed

- The subscription page. The self-hosted edition has no paid plans.

### Security

- Brute-force throttling on staff login and the mobile-token endpoint.
- Rate limiting on patient OTP send/verify, AI chat, public booking and the
  public payment endpoints; shared across instances via Redis when
  `REDIS_URL` is set.
- Payment gateway webhooks only settle successful payments; signed failure
  events (for example Razorpay `payment.failed`) are acknowledged and ignored.
- A gateway order can only settle the invoice it was created for, Razorpay
  payments must be captured or authorized, and gateway signatures are compared
  in constant time.
- Analytics report export (HTML) escapes all request and database text, and
  fetches its data in-process instead of from a host taken from the request.
- The video-room API only acts on the caller's own hospital's consultations.
- Staff Aadhaar/PAN numbers, salary, bank details, date of birth and home
  address are only returned to admins and to the staff member themselves.
- Deactivating a staff member, or resetting their password, ends their web
  sessions; mobile tokens stop working as soon as the user or their clinic is
  deactivated.
- Email address validation no longer backtracks quadratically on long input.
- nodemailer 10.1.4 (address-parser fixes).

### Upgrading

- Run on Node.js 24.
- Apply database migrations (`npx prisma migrate deploy`; with Docker Compose,
  the one-shot `migrate` service runs it): `20261027120000_add_invoice_tax_components`,
  `20261029120000_add_staff_document`, `20261029130000_add_better_auth` and
  `20261105120000_sync_credential_accounts`, in that order.
- No environment variable changes are required: Better Auth reuses
  `NEXTAUTH_SECRET` and `NEXTAUTH_URL`.
- Web users are signed out once by the auth migration and sign in again with
  their existing password. Mobile app sessions are unaffected.

## [1.0.0]

- Initial feature-complete release: patient management, appointments, billing
  and GST invoicing, treatments, inventory, lab, CRM, communications, the
  patient portal, tele-dentistry, AI features, self-hosting (Docker, storage
  drivers, backups), and health/readiness probes.
