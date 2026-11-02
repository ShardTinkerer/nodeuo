# NodeUO 1.1.0 release audit

Date: 2026-11-01. Prepared locally on `develop`; merging, tagging and publishing
are separate release operations. Application packages use **1.1.0**; the
independent NodeUO JSON schema package remains **2.1.0**.

This audit covers the server, browser client, classic protocol package,
TCP/WebSocket bridge, gameplay shutdown command, server administration suite,
desktop launcher, dependency tree, production build and repository hygiene.
Generated graphics and their regeneration jobs are outside the audit scope.

## Corrections

| Area | Finding and resulting behavior |
| --- | --- |
| Classic login | TCP relay used the WebSocket port, and the seed packet's client version was discarded. Relay keys now carry the wire version to the game connection and target the TCP listener. Seeds resembling opcodes remain intact. |
| Classic packet formats | Feature flags, start locations, world items, container packets and equipment now use version-appropriate layouts. Conversion happens before individual/batched transport writes, with a shared weak cache for broadcast packets. |
| Character lifecycle | Accounts retain independent characters in stable, sparse slots. The configurable creation limit is 1–7 (default 5); existing higher slots remain usable after lowering it. Legacy bindings migrate and invalid bindings are quarantined without deleting characters. Creating and deleting a character updates the roster and complete inventory tree transactionally; active activities and unresolved assets prevent deletion. The browser waits for authoritative roster responses and exact negotiated limits. |
| Browser transport | Receive-buffer compaction could overwrite packet views before dispatch. Huffman state was discarded at each bridge frame. Dispatch now preserves bytes and compression spans arbitrary stream fragments. |
| Server isolation | WebSocket payloads are capped at 512 KiB; JSON handler exceptions are contained; a closed connection cannot dispatch later packets from the same read. |
| Accounts | Production no longer implicitly promotes an existing account named `admin`. Password verification rejects malformed/expensive hashes, and account bans are checked again during relay login. |
| Durable state | Broken JSON/gzip saves now reach valid backups, including `.gz.bak`. House loading validates complete snapshots and chooses the latest primary when compression settings change. |
| Shutdown | `[shutdown 0` works immediately through the runtime shutdown coordinator. Abort and script unload clear every countdown timer, including warning broadcasts. |
| Admin authority | Source changes, code activation and sensitive account operations require administrator authority and recent authentication. Automatic source validation checks syntax without importing the draft into the shard. Non-empty accounts cannot be deleted and failed registry writes roll back. |
| Admin filesystem/HTTP | Editor paths are confined through symlinks/junctions; origin checks include the scheme; TLS deployments can issue Secure cookies; range requests, interrupted streams and concurrent idempotency keys are handled explicitly. |
| Admin UI | Menu icons are consistent. Assets Workbench ignores stale category/search responses instead of selecting an ID from the previous category. Virtual lists clamp scroll after filtering and release listeners and records when destroyed. |
| Launcher | Service starts are serialized and Stop All waits for pending starts. POSIX shutdown addresses process groups. Privileged-window navigation is blocked, IPv6 probes work, and log storage/DOM remain bounded. |
| Client menus | Correct submenu positions, hue colors, disabled options, standard arrow responses, scrolling and dismissal. Deferred listeners are released. Toolbar icons and wrapping support narrow viewports. |
| UI diagnostics | Layout checks use local coordinates; large scene helpers were extracted while preserving the architecture ceilings. |
| Build | Unchanged Brotli/gzip output is reused, oversized binary data is skipped before reading, and new compression work uses four bounded workers. Asset synchronization checks both cached and destination metadata. Obsolete hashed bundles and their sidecars are pruned from production output. The dist smoke check validates manifests, rejects stale bundles and compares decompressed sidecar bytes. |

## Interoperability boundary

| Connection | Verified boundary |
| --- | --- |
| NodeUO browser → NodeUO server | Classic binary gameplay plus independently negotiated private JSON features. Existing negotiation tests remain part of the release checks. |
| Classic client → NodeUO TCP | Plaintext TCP with versioned login and gameplay packets. Tests exercise legacy, 6.0.14.2 and 7.0.99.0 wire sessions, including relay reconnect and Huffman output. |
| NodeUO browser → external emulator | Bridge preserves seeds and standard binary messages. Client tests cover fragmented Huffman and both equipment layouts; private JSON remains gated by negotiation. |

These checks do **not** certify every historical UO executable or emulator.
Real-client interoperability needs a matrix of the actual executable versions,
emulator revisions and encryption settings used for deployment.

**Encrypted classic sessions are intentionally unsupported.** The existing experimental
Blowfish/Twofish sources are not a verified implementation of the UO cipher
streams. They must not be connected to production transports. Use a client and
emulator configured for plaintext UO transport. This is an explicit product
boundary, not unfinished release work; the security of a web/reverse-proxy
connection is a separate TLS concern.
`selectGameCrypt` requires an explicit `none` profile and rejects every other
profile with `ERR_UO_GAME_CRYPT_UNSUPPORTED`.

The account character lifecycle and migration rules are documented in
[character accounts](character-accounts.md). Stock UO character-list flags
represent 1/5/6/7 slots; limits of 2–4 are enforced by the server while the
NodeUO client receives the exact limit through its separate selection handshake.

## Verification

Checks run with Node **24.18.0** and pnpm **9.12.0** on Windows. Detailed logs and
machine-readable audit reports are retained locally in ignored `artifacts/`.
Verification includes the final code review and independent transport repros.

- Dependency audit: **0 vulnerabilities**, down from 27 findings (8 high,
  15 moderate, 4 low). Frozen-lockfile installation succeeds.
- Runtime startup: 392 gameplay modules loaded, zero failed scripts, duplicate
  registrations or catalogue warnings; authenticated shutdown writes the final
  SQLite world save.
- Reference differential: 71 ServUO registrations compared, with 74 local
  handlers inspected.
- CreateWorld catalogue: 107,951 decorations, 834 signs, 1,374 teleporters,
  6,788 spawners and 889 vendors checked.
- Asset integrity: 803 monsters, 514 items and 5,482 gumps checked.
- Map integrity: all six facets, 25,180 samples and 317,238 static blocks checked.
- Full network fragmentation replay: 100,000 packets across 15,298 chunks.
- Admin browser E2E: 15 sections including Studio, Assets, data tree and ISO;
  no JavaScript, console or HTTP 5xx errors.
- Electron smoke: launcher renders under Electron **43.8.1**. Log stress covers
  9,000 chunks and verifies the 4,000-entry memory/DOM cap.
- Real Pixi menu render: Chromium at 1280 and 640 pixels, with assertions for
  toolbar wrapping, submenu geometry, classic choices, hues and scrolling.
- Full client smoke: **56 checks passed**, including real menu and character
  roster renders at desktop and narrow viewport sizes. Both render checks are
  included in the main smoke chain and in CI.
- Browser-to-server E2E: character creation, authoritative movement and streamed
  map data passed against the final production client build.
- Multi restart E2E: house and boat state survived a SQLite save/reload and
  restored sessions.
- Character lifecycle process E2E: six real shard starts and three forced
  crashes with periodic saves disabled; limits 1/3/7, sparse slots, preserved
  access after lowering limits, transactional avatar/inventory deletion and
  monotonic serials after deleting the last character all passed.
- Performance checks passed: the full server probe used 2,000 mobiles,
  20,000 items and 20,000 ticks, recording 674,516 simulated moves/s and 17.6 MiB
  retained heap; 50,000 accepted game-system actions,
  172,583 actions/s across 100 systems, 256 instances and 512 players. These are
  local synthetic measurements, not production capacity guarantees.
- Final incremental production build: **6.62 seconds**, 36,104 public files
  reused, 16,502 compressed files reused and 119 files newly compressed.
  The preceding cleanup removed 442 obsolete generated bundle files and
  sidecars without changing source graphics or regeneration output.
- Architecture ceilings and `git diff --check` passed.

- Complete workspace tests: **1,845 passed**, including **1,596 server tests**,
  117 protocol tests, 79 browser-client tests, 9 bridge tests, 14 NodeUO schema
  tests, 14 extractor tests and 16 launcher tests. All 264 server test files pass.
  Workspace packages now run sequentially so independent child-process/socket
  fixtures do not compete with multiple cold test pools on a busy host.
- Complete repository lint: **passed without warnings or errors**. Generated
  screenshot/Vite caches are excluded from lint alongside other build output.

The final unit-test log is `artifacts/release-multichar-tests-final.log`; the final
lint log is `artifacts/release-multichar-lint-final.log`. The build, dist validation,
browser gameplay and character crash/restart checks have corresponding
`release-multichar-*-verified.log` and `release-characters-e2e-verified.log` files.
Extended overnight soak and live
external-emulator/client matrices were not run in this local audit.

The screenshots are local review artifacts:
`apps/client/.screenshots/menus/menu-1280.png`,
`apps/client/.screenshots/menus/menu-640.png`,
`apps/client/.screenshots/menus/character-roster/roster-1280.png`,
`apps/client/.screenshots/menus/character-roster/roster-640.png` and
`artifacts/release-launcher.png`.

## Running-animation follow-up — 2026-11-02

A sustained run could become a sliding Stand pose after a private position
update. The JSON path stored the protocol run bit in `Mobile.direction`, so
the next input compared facing `2` with byte `130` and predicted a turn rather
than a tile step. Position updates now keep facing and run state separate;
remote JSON steps interpolate and duplicate classic/JSON updates preserve the
same interpolation in either arrival order.

Ready equipment layers now continue animating while another layer's atlas
page is pending. Real movement also releases a fixed server pose, while the
explicit death-animation priority stays protected.

The isolated browser regression uses the actual movement sender, JSON handler,
Mobile model, animation controller and Pixi renderer with controlled textures.
It reproduces the original 1-step/49-turn failure with the previous module,
then verifies 50 consecutive predicted steps, changing body/equipment textures
throughout a ten-second run, all eight facings, delayed equipment, static-pose
recovery and return to Idle. It is included in the client smoke chain and CI.

The follow-up client suite passes **94 tests**, including 15 position-update
regressions. All **57 client smoke checks**, repository lint, production build,
dist integrity and production browser-to-server gameplay checks also pass.
Logs use the local `artifacts/running-animation-*` prefix; the
browser report is `apps/client/.screenshots/movement-animation/report.json`.

## Vendor-window follow-up — 2026-11-02

Buy and sell windows now use the native parchment's list/footer boundaries.
The stock viewport and its shorter 127px scrollbar track have separate heights;
the basket stops before the authored totals. Filtering and quantity controls
sit above the artwork. Transparent Accept/Clear hotspots activate the existing
seals and captions, with bounded totals and separate available gold values.
Icons fit inside their rows and long names use measured single-line ellipsis.

Scrolling invalidates cached pointer hits, resizing clamps the scroll offset,
and hidden pooled rows do not inflate the content height. Right-click actions,
Shift quantities and full 65,535-item stacks work in the shop. Submission holds
a snapshot of the basket and blocks duplicate requests or pending edits;
out-of-stock refusals release the controls for a retry.

The new `smoke:shop` check renders real local buy/sell graphics at 1280 and 640
pixels, exercises pointer/wheel interactions and validates the standard buy/sell
packets. It is included in the full client smoke chain. CI also exercises the
asset-independent scroll and gump-layout checks. Review images and reports live
under the ignored `apps/client/.screenshots/shop/`; logs use
`artifacts/shop-*`. Source graphics and regeneration output remain untouched.
Verification passed: 94 client tests, all 58 client smoke stages, repository
lint and the production build. The final shop render, scroll/gump-layout and
dist checks also pass after the last spacing and pointer-cache corrections.
The menu-render fixture now uses an in-memory production bundle to avoid
intermittent development-optimizer startup hangs; its assertions are unchanged.

## Shared-button follow-up — 2026-11-02

The shared Button control no longer stretches tiny native checkmarks, party
icons or page arrows behind local action captions. Explicitly sized text
actions use scalable client chrome, readable captions and clear hover, pressed,
selected and disabled states. Unlabelled server-layout buttons retain their
native art, dimensions, response IDs and page behavior; `artMode: 'native'`
explicitly preserves art for local controls. Explicit icon bounds contain the
texture proportionally rather than distorting it. An AST review found no local
captioned buttons omitted by the explicit-size policy among 175 constructors.

Native button dimensions are available immediately from atlas metadata.
Delayed texture loads cannot overwrite a newer state, and pooled sprite texture
ownership remains balanced through swaps, face changes and disposal. Disabled
actions cannot dispatch overridden callbacks through mouse, keyboard or gamepad.

Corrected seven local Cancel graphics pairs that used an aquarium as their
pressed state, availability flags, guild-tab selection, marker colour swatches,
Info Bar constructor calls and overlapping quest/trade/crafting controls. The
chat-name picker opens correctly, editable profiles have a single full-height
editor, and quest-list completion and subscription cleanup work as documented.

Twelve new unit tests exercise button state races, sizing and texture ownership.
The `smoke:buttons` browser check covers real bank, resurrection, chat and profile
windows, caption widths and native art, mouse states, unavailable actions and
deferred server-art loading at 1280 and 640 pixels. Review artifacts live under
`apps/client/.screenshots/buttons/` and logs under `artifacts/buttons-*`.
Final checks pass: **106 client tests**, all **59 client smoke stages**,
repository lint, production build, dist integrity and architecture ceilings.

## Repository hygiene and release operations

- Removed 29 stale log and abandoned temporary files. `.tmp/` and new menu
  screenshots are ignored. Working graphics, game assets, saves, references and
  graphics-generation evidence were preserved.
- Automatic command review rejected deletion of eight old browser-test profile
  directories with `blocked by policy`. They remain under ignored `.tmp/` and
  `tmp/`; they are excluded from the release diff.
- CI now also runs UI parity, real Chromium menu and character-roster rendering,
  gump layout, drag/drop, clean server startup and character crash/restart E2E.
- Before deploying, back up the SQLite database and auxiliary shard saves,
  preserve external assets, and verify the chosen clients against the transport
  settings above. A local linked GFX v2 build is machine-specific; a portable
  asset deployment uses the existing `GFXV2_DIST_COPY=1` mode.
- Back up before migrating account rosters. The SQLite table schema remains
  compatible, with additive roster-version and serial high-water metadata.
  Rolling back to code without multi-character support requires restoring the
  pre-release save backup together with the previous application and lockfile.

Security update evidence includes the upstream
[Electron advisory](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9),
[Vitest advisory](https://github.com/vitest-dev/vitest/security/advisories/GHSA-qxg6-89mg-rqv8),
[Happy DOM advisory](https://github.com/capricorn86/happy-dom/security/advisories/GHSA-834v-8h66-3h79),
[Undici advisory](https://github.com/nodejs/undici/security/advisories/GHSA-2m5v-pch6-74hx)
and [Minimatch advisory](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249).
The final dependency result comes from the complete local `pnpm audit` report.
