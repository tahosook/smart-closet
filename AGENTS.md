# AGENTS.md — Smart Closet AI Pair Programming Guidelines

This file serves as the operational contract for AI agents (Antigravity, Codex, etc.) working on this repository.

## 1. Project Overview & Target Persona
- **Goal:** Provide a 40s male professional (hybrid office worker + remote) a private, zero-stress PWA mobile web app that completely eliminates wife fashion disapproval ("ダメ出し") and makes morning wardrobe decisions in 1 second.
- **Key Hardware Target:** Google Pixel 9a (mobile one-handed thumb interaction) & Mac mini (wide desktop screen with 2-pane layout and full compatibility matrix).
- **Core Technology Stack:** React 19 + TypeScript + Vite, Tailwind CSS, `lucide-react`, `vite-plugin-pwa`, Open-Meteo API (Abiko, Chiba: `35.8644, 139.9708`).

## 2. Architecture & Knowledge Map

### Layer Responsibilities
- `src/components/`: Pure presentation & UI panels (`TodayView` + `TodayPantsPanel`/`OutfitDetailModal`/`OuterwearPickerModal`, `AiSyncView` + `PhotoDraftSection`/`PromptGenerationSection`/`JsonApplySection`/`GarmentDraftEditor`/`BatchGarmentConfirmationPanel`/`ShoppingConsultationSection`, `MatrixView`, `ManageView` + `ClosetGallerySection`/`TravelPlannerView`/`WardrobeRebuildModal` + `RebuildDuplicateStep`/`RebuildPromptInputStep`/`RebuildDiffStep`, shared components `FilterPillBar`/`FullscreenPhotoViewer`/`GarmentActionButtons`/`GarmentSelectCard`/`FailedDriveUploadBanner`/`ItemImage`, and modals `HistoryModal`/`GasSyncModal`).
- `src/hooks/`: React state orchestration (`useClosetStore.tsx` context & cooling, `closetStoreHelpers.ts`, `useCopyFeedback.ts`).
- `src/utils/`: Pure domain logic & storage engines (`garmentColors.ts`, `closetValidation.ts`, `garmentRegistration.ts`, `recommendations.ts`, `wardrobeStats.ts`, `duplicateMerge.ts`, `wardrobeRebuild.ts`, `driveRetry.ts`, `clipboard.ts`, `fileReader.ts`, `prompts.ts`, `imageStore.ts`, `imageProcessor.ts`, `imageSyncService.ts`, `syncReconcile.ts`).
- `src/types/`: Pure TypeScript domain interfaces (`closet.ts`, zero runtime exports or `src/utils/*` dependencies).
- `src/data/`: Master database (`closet.json`).
- `gas/`: Google Apps Script backend (`Code.gs` Single Source of Truth).
- `functions/`: Cloudflare Pages Functions (`api/bootstrap-config.ts` runtime secret distribution; planned `/api/gemini` proxy per [docs/GEMINI_API_DESIGN.md](docs/GEMINI_API_DESIGN.md)).
- `scripts/`: Verification & test suite (`validate-closet.mjs`, `validate-site.mjs`, `ts-loader-register.mjs`, `ts-loader.mjs`, `tests/` split test suites + `helpers/`, `sync-images.sh`).
- `e2e/`: Playwright real-build preview screenshot evidence (`evidence.spec.ts`) and core-flow browser integration tests (`core-flows.spec.ts`).

### Task-Specific Knowledge Routers (Single Sources of Truth)
- **Feature Map & Rebuild Rules:** Consult [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md) for feature inventory, homes, rebuild tiers, and unified vocabulary. **Before planning any feature addition, UI change, or restructuring (especially in /plan mode with Neon or other models), agents MUST FIRST READ [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md) to inspect existing homes, vocabulary, and shared components.** Completed phase records in `docs/FEATURE_MAP.md` (§5–§6) are frozen historical records; active specifications belong in §1–§4 and `docs/SPECIFICATION.md`, while future backlogs or deferred items belong in GitHub Issues/PRs rather than being mixed into specification docs.
- **UI & Logic Specs:** Consult [docs/SPECIFICATION.md](docs/SPECIFICATION.md) for view behaviors and scoring algorithms. **Section-Selective Reading Rule:** Headings in `docs/SPECIFICATION.md` map to main views/modals and their extracted children (`TodayView.tsx` + `TodayPantsPanel.tsx`/`OutfitDetailModal.tsx`/`OuterwearPickerModal.tsx`/`GarmentSelectCard.tsx`, `WeatherWidget.tsx`, `AiSyncView.tsx` + Step/editor sections + `src/utils/prompts.ts`, `MatrixView.tsx`, `ManageView.tsx` + `ClosetGallerySection.tsx`/`TravelPlannerView.tsx`, `HistoryModal.tsx`, `GasSyncModal.tsx` + `src/utils/imageSyncService.ts`, `WardrobeRebuildModal.tsx` + 3 step components) and domain layers (data models, `src/utils/recommendations.ts`, `gas/Code.gs`), so read **only the chapters relevant to your task** rather than reading the entire file end-to-end. For the PR #51–#52 outerwear UX design decision archive, see [docs/OUTERWEAR_UX_DESIGN.md](docs/OUTERWEAR_UX_DESIGN.md).
- **Wardrobe & Styling Rules:** Consult [docs/STYLING_RULES.md](docs/STYLING_RULES.md) for 40s male color/pattern criteria and bias analysis.
- **Wardrobe Addition Skill:** Follow [.agents/skills/manage-wardrobe/SKILL.md](.agents/skills/manage-wardrobe/SKILL.md) when adding/editing clothes.
- **Infrastructure & Operations:** Consult [docs/OPERATIONS.md](docs/OPERATIONS.md) for Cloudflare Access, OAuth, secret rotation, GAS redeployment, and verification layers / device check criteria (§5).
- **Gemini API Free-Tier Adoption Design:** Consult [docs/GEMINI_API_DESIGN.md](docs/GEMINI_API_DESIGN.md) for the approved phased plan (PR 1–4), Pages Functions proxy (`/api/gemini`), free-tier data handling disclosures, and copy-workflow fallbacks.
- **PR Review Arenas:** Repository PR reviews are conducted in the ChatGPT project `smart-closet` and the Grok project `smart-closet`.

## 3. Architecture Invariants & Absolute Constraints
1. **Frontend API-Keyless, Optional Free-Tier Gemini Proxy & Human-in-the-Loop AI:**
   - **Never call external LLM APIs directly from the browser client or store LLM API keys in browser storage (`localStorage`, `IndexedDB`), sync payloads, backups, or Git.**
   - **Allowed Optional Integration (per [docs/GEMINI_API_DESIGN.md](docs/GEMINI_API_DESIGN.md)):** Only for **shopping consultation** (text-only) and **single garment registration** (required 1 JPEG photo), optional Gemini API calls are permitted strictly when **all** of the following conditions hold:
     1. Routed through the authenticated Cloudflare Pages Functions proxy (`/api/gemini`, Production Secret `GEMINI_API_KEY` only; Preview returns Fail-Closed `404`).
     2. Uses a **Google AI Studio Free Tier project with no Cloud Billing attached** (hard zero-billing guarantee; search grounding disabled on the server).
     3. Explicit user opt-in action only (never automatic/background), with free-tier data-usage disclosure visible in the UI.
     4. **Copy-workflow fallback** remains permanently available alongside the API action, reusing `src/utils/prompts.ts` as the single source of truth and passing registration JSON through existing Step 3 validation gates.
     5. **Zero interference with Morning Mode (`0ms` local decision invariant).**
   - **Copy Workflow Retained:** Batch registration (up to 3 garments) and Wardrobe Rebuild (quick & full) continue to use the Human-in-the-loop copy workflow (`prompt generation -> user submits to Gemini -> imported JSON committed/merged`).
2. **Local-First & Optional GAS Cloud Synchronization:**
   - **0-Second Decision Rule:** Morning decisions, wear recording, and recommendations operate locally via `localStorage` and memory with **0ms latency**. UI is never blocked by network calls.
   - **Cloud Sync (Auto & Manual):** Multi-device synchronization with Google Apps Script (`gas/Code.gs`) Web App has auto-sync (`gasConfig.autoSync`) enabled by default. When enabled, local modifications trigger non-blocking background pushes, and automatic synchronization runs on app launch, reconnect (online), and tab visibility return (pushes uncommitted changes if dirty, otherwise pulls). Manual sync ("今すぐ同期") coexists alongside auto-sync, and auto-sync can be toggled off in cloud settings.
   - **GAS Deployment Constraint:** Changes to `gas/Code.gs` do not take effect in production until redeployed to the existing Web App deployment (keeping the deployment URL unchanged; see [docs/OPERATIONS.md](docs/OPERATIONS.md)). Any PR modifying `gas/Code.gs` must explicitly note this redeployment requirement in the PR description.
3. **Single Source of Truth & LocalStorage Integration:**
   - Master data is `src/data/closet.json` in Git. User runtime state (`wearHistory`, emergency `wifeNgPairs`, custom imported data) is saved in browser `localStorage`.
   - Backup JSON (`ClosetBackupData`) exported from the Manage tab keeps `items` unmerged (preserving original rule-based compatibility so runtime wife NG removals remain reversible) and stores `wearHistory` and `wifeNgPairs` as separate top-level keys, while also supporting backward-compatible import of legacy `items`-only backups. Never commit personal `wearHistory` or `wifeNgPairs` from backup JSON into Git `src/data/closet.json`.
4. **Asset Rules (Private Google Drive Hosting & IndexedDB Persistence):**
   - **No Wardrobe Photos in Repository:** Private photos must never be committed to Git or hosted in `public/images/`.
   - **Private Drive Storage & IndexedDB:** Garment photos are uploaded to private Google Drive folder as `{ID}.jpg` (while Drive overwrite/delete handlers trash all existing case-insensitive `.jpg/.jpeg/.png/.webp` variants matching `scanImageFolder`), permanently cached in browser `IndexedDB` via GAS `getImageSyncPlan` & `fetchImages`, and staged per item under `PENDING_RETRY_<ID>` in `smart_closet_draft_db` if permanent local save fails. Display is served from local Blobs with SVG silhouette fallback.

## 4. Essential Commands
- `npm run dev`: Launch local development server
- `npm run check`: **Standard verification command** (`validate-data` + `test-sync` + `build`). Passing with **exit code 0 is mandatory** for all changes.
- `npm run test-sync`: Run GAS backend, sync logic, and domain unit tests (single suite: `node --import ./scripts/ts-loader-register.mjs --test scripts/tests/<file>.test.mjs`)
- `npm run validate-data`: Run integrity validator, privacy guard, and broken path check
- `npm run build`: Type-check (`tsc -b`) and build for production (`vite build`)
- `npm run test:ui`: Run Playwright preview screenshot evidence and core-flow browser integration tests (against `vite preview` of `dist/`)
- `npm run capture:evidence`: Run Playwright preview screenshot evidence capture and layout guard only

## 5. Wardrobe Domain Invariants
1. **Categories & Sequential IDs:** Shirts (`S1, S2...`), Pants (`P1, P2...`).
2. **Office Dress Code Invariant:** For office mode (`scene === 'office'`), pants with `dressScore < 3.0` (sweatpants/joggers) must be excluded from office candidates.
3. **Cooling Period Invariant:** Pants worn yesterday (`wearHistory`) are demoted to the bottom with a `⚠️ 昨日着用（冷却中）` badge.
4. **Wife NG Invariant:** Runtime flags (`smart_closet_wife_ng`) immediately exclude pairs from recommendation and take precedence.
5. **Styling Criteria Authority:** All color/pattern/tonal pairing rules and bias insights belong strictly to [docs/STYLING_RULES.md](docs/STYLING_RULES.md). Do not duplicate or invent ad-hoc fashion rules in code or constitution.
6. **UI Consolidation Principles:**
   - **Single Home:** Every feature, setting, and state mutation has exactly one official home. Shortcuts in other views are allowed only when contextually essential and must share identical appearance, labels, and shared components (`FilterPillBar`, `FullscreenPhotoViewer`, `GarmentActionButtons`, `GarmentSelectCard`, `FailedDriveUploadBanner`).
   - **Unified Vocabulary:** Use standard terms from [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md) (`👔 1枚もの`, `🧥 羽織り`, `片付ける / 出す`, `全体見直し（クイック見直し／フル見直し）`, `13色パレット`, etc.) across all views, modals, and prompts without inventing ad-hoc terms.
   - **Progressive Disclosure:** Keep morning 1-second decision actions on the top level; place low-frequency operations (rebuilds, backups, settings, troubleshooting) inside accordions or dedicated modals.
   - **Zero Cognitive Load:** Complex mechanisms (bidirectional links, push/pull ordering, protection locks for sanctuary data, rebuild tier routing) are handled by the system.
7. **Map & Vocabulary First Rule:**
   - When adding or modifying entry points, views, modals, or terminology, agents MUST FIRST update [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md) and [docs/SPECIFICATION.md](docs/SPECIFICATION.md). Always reuse existing shared components (`FilterPillBar.tsx`, `FullscreenPhotoViewer.tsx`, `GarmentActionButtons.tsx`, `GarmentSelectCard.tsx`, `FailedDriveUploadBanner.tsx`) and shared helpers (`useCopyFeedback.ts`, `fileReader.ts`) rather than creating ad-hoc UI duplicates.

## 6. Definition of Done (DoD) & Guardrails
1. **No-Actionable Finding, Stop:** If research shows no problem or speculative changes are unwarranted, do not manufacture unnecessary code changes. Complete the task with an investigation report.
2. **No Escape Hatches:** Never suppress type errors or linter warnings with `@ts-ignore`, `@ts-nocheck`, or `eslint-disable`.
3. **Maintain Documentation Integrity:** When adding/renaming files or commands, keep doc paths in sync.
4. **Run Full Verification:** Always run `npm run check` and ensure exit code 0.
5. **Mobile Usability:** Keep mobile layout clean with tap targets at least 44x44px.
6. **Testing Policy:** Logic verification uses Node tests (`npm run test-sync` for data validation, domain functions, and GAS handlers). Because the Node test harness can only verify UI behavior via source-string matching, do not add new UI source-string tests. If an existing UI string assertion breaks due to a harmless change, delete the assertion rather than contorting code or tests to make it pass. Routine UI verification uses `npm run test:ui` (real-build preview screenshot evidence + core-flow browser integration tests in `e2e/`), while manual device checks are governed by [docs/OPERATIONS.md](docs/OPERATIONS.md) §5 and reserved for Tier 2 exception triggers, Tier 3 release/periodic checks, and subjective UX evaluation.
7. **PR Etiquette:** Include the checklist from [.github/pull_request_template.md](.github/pull_request_template.md) in every PR description (specifically checking: 1. Feature Map & Glossary updated first if adding entry points/terms; 2. SPECIFICATION.md kept in sync; 3. Existing shared components reused; 4. Explicit GAS redeployment note whenever `gas/Code.gs` is modified; 5. `npm run check` passes with exit code 0; 6. UI evidence and exception-only device check status recorded per [docs/OPERATIONS.md](docs/OPERATIONS.md) §5). The implementer must never merge their own PR. Automated Dependabot PRs are exempt from filling out the PR template checklist, but must still pass CI and be manually reviewed and merged (no auto-merge).
