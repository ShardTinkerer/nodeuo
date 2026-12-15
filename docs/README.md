# Documentation Index

This directory keeps documentation that is larger than the root quickstart.

## Start Here

| Document | Purpose |
| --- | --- |
| [../README.md](../README.md) | project overview, architecture, public repo rules |
| [../QUICKSTART.md](../QUICKSTART.md) | shortest local setup path |
| [atelier.md](atelier.md) | GM Land studios, client inspector, visual editor, module deployment and rollback |
| [diorama.md](diorama.md) | WebGL 2 first-person exploration, diorama, controls and browser tests |
| [3d-studio.md](3d-studio.md) | previewing models, importing static GLB files, publishing overrides and restoring defaults |
| [Trammel 3D audit](audits/trammel-3d-2026-12-15.md) | terrain, architecture, movement and lighting checks with Classic and Originals |
| [game-systems/frontier.md](game-systems/frontier.md) | caravans, residents, settlements, herds and regattas |
| [game-systems/arcane-stage.md](game-systems/arcane-stage.md) | programmable magic, private galleries, eras, astronomy and theatre |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | contribution rules and review checklist |
| [../LICENSE](../LICENSE) | project license summary and SPDX identifier |
| [../tools/README.md](../tools/README.md) | Windows/Linux launchers, ports, environment variables |
| [reference-sources.md](reference-sources.md) | local ServUO/ClassicUO trees and reproducible parity audits |
| [character-accounts.md](character-accounts.md) | configurable account slots, legacy migration, durable creation and deletion |
| [movement-and-vitals.md](movement-and-vitals.md) | walking, running, weight, stamina, regeneration and staff exemptions |
| [nodeuo-playground.md](nodeuo-playground.md) | hands-on guide to GM Land, engine upgrades, games and creator tools |
| [architecture/world-boot-recovery.md](architecture/world-boot-recovery.md) | start-up checks, recovery and migration |
| [admin/gm-land.md](admin/gm-land.md) | isolated test town, flat meadow, classic TCP access, actors, checkpoints and script copies |
| [admin/green-acres-vault.md](admin/green-acres-vault.md) | generating and completing a six-room physical dungeon in GM Land |
| [game-systems/astral-archive.md](game-systems/astral-archive.md) | player-designed mazes, dreams and guild voyages |
| [game-systems/living-towns.md](game-systems/living-towns.md) | merchant routines, supplies, public works, collective history and festivals |
| [../apps/client/ATMOSPHERE.md](../apps/client/ATMOSPHERE.md) | rendering profiles, music, Silverglass photos and the Folio |
| [architecture/performance-lab.md](architecture/performance-lab.md) | deterministic performance replays and their measurement limits |

## Engine And Scripting

| Document | Purpose |
| --- | --- |
| [server-scripting.md](server-scripting.md) | current server scripting API |
| [scripting/getting-started.md](scripting/getting-started.md) | script quickstart and authoring workflow |
| [scripting/gumps.md](scripting/gumps.md) | server/client gumps, JSON layouts and compatibility |
| [scripting/script-studio.md](scripting/script-studio.md) | advanced script discovery, generation, validation and hot reload |
| [scripting/configuration.md](scripting/configuration.md) | config identity, data taxonomy and publishing |
| [scripting/examples.md](scripting/examples.md) | complete script patterns and checklist |
| [../apps/server/src/content/ARCHITECTURE.md](../apps/server/src/content/ARCHITECTURE.md) | engine vs scripts split |
| [../apps/server/src/systems/README.md](../apps/server/src/systems/README.md) | gameplay systems overview |
| [architecture/performance-slo.md](architecture/performance-slo.md) | live SLO, adaptive budgets and client quality pressure |
| [architecture/nodeuo-extensions.md](architecture/nodeuo-extensions.md) | NodeUO JSON v2, classic UO fallbacks and compatibility matrix |
| [architecture/platform-operations.md](architecture/platform-operations.md) | moderation, approvals, previews, live events and operational safety |
| [architecture/multis-housing-boats.md](architecture/multis-housing-boats.md) | multi representation, housing, custom foundations, boats and classic compatibility |
| [game-systems/overview.md](game-systems/overview.md) | architecture and shipped 100-system catalog |
| [game-systems/authoring-tutorial.md](game-systems/authoring-tutorial.md) | add, edit, validate, publish, and extend an activity |
| [game-systems/compatibility.md](game-systems/compatibility.md) | Classic UO fallback and NodeUO enhanced-view rules |
| [game-systems/runtime-api.md](game-systems/runtime-api.md) | script, event, admin, and persistence contracts |
| [audits/gameplay-systems-audit-2026-09-05.md](audits/gameplay-systems-audit-2026-09-05.md) | death, ghosts, skills, magic, crafting, NPC AI, and merchant audit |
| [../apps/scripts/SCRIPTING.md](../apps/scripts/SCRIPTING.md) | script package notes |
| [../apps/scripts/src/skills/README.md](../apps/scripts/src/skills/README.md) | skill command mapping |
| [../apps/scripts/src/data/README.md](../apps/scripts/src/data/README.md) | data taxonomy and loaders |

## Assets And Client

| Document | Purpose |
| --- | --- |
| [assets-workbench.md](assets-workbench.md) | Admin Assets, decoded resource editing, PNG overrides and safety model |
| [../packages/extractor/ktx2-readme.md](../packages/extractor/ktx2-readme.md) | KTX2/Basis post-processing |

## Maintenance Rules

- Keep root docs focused on onboarding and public project expectations.
- Keep module-specific docs next to the module they describe.
- Update documentation in the same change as public behavior changes.
- Never document a workflow that requires committed proprietary UO assets.
- If a README becomes stale, fix it or link to the canonical current document.
