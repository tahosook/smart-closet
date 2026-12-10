# Smart Closet 監査対応 実施計画書（Step 1〜5 設計書）

> [!NOTE]
> **【完了済みアーカイブ】** 本計画書の全 14 本（PR 1-1〜PR 5-4 / PR #59〜#72）はマージ完了し、GAS `@9` 再デプロイも完了済みです。最新の監査結果は [CODEBASE_AUDIT_2026_12_11.md](../CODEBASE_AUDIT_2026_12_11.md) を参照してください。

- **作成日:** 2026-12-10
- **起点コミット:** `main`（`38132c4` / PR #57 マージ時点）
- **根拠ドキュメント:** [docs/CODEBASE_AUDIT_2026_12_10.md](./CODEBASE_AUDIT_2026_12_10.md)
- **参照基準:** [docs/FEATURE_MAP.md](./FEATURE_MAP.md) / [docs/SPECIFICATION.md](./SPECIFICATION.md) / [docs/OPERATIONS.md](./OPERATIONS.md) / [docs/STYLING_RULES.md](./STYLING_RULES.md) / [AGENTS.md](../AGENTS.md)
- **本 PR の位置づけ:** Step 1〜5 を安全に完遂するための実施計画書（docs-only）。**本 PR 時点では一切のコード実装を行わず**、以降の実装 PR は本書のリスク境界・完了条件・不変条件に照合して 1 PR ずつ進める。

---

## 1. 変えてはいけないこと（絶対不変条件 / Invariants）

Step 1〜5 の全 PR を通じて、以下の 5 領域はいかなるリファクタリングでも破壊・緩和してはならない。各 PR のコードレビューおよび DoD 検証で必須チェック項目とする。

### 1.1 同期プロトコル（GAS Web App ＆ Cloudflare Access）
- **0ms ローカルファースト原則:** 朝モードの決定・着用記録・奥様 NG 登録・推薦計算は `localStorage` とメモリ上で 0ms 完結させ、ネットワーク通信で UI をブロックしない。
- **GAS 通信契約の維持:** `doGet` / `doPost`（CORS Simple Request、action 種別：`sync`, `getImageSyncPlan`, `fetchImages`, `uploadImage`, `deleteImages`）のリクエスト／レスポンス形式と、Fail-Closed 認証（`validateToken`）・`LockService` 最大 10 秒排他制御・LWW＋`SyncTombstones`（`deletedWearMap`, `deletedWifeNgMap`, `wearHistoryClearedAt`, `wearHistoryRestoredAt`, `restoredWearMap`, `restoredWifeNgMap`, `customClosetDataClearedAt`）の調停セマンティクスを変えない。
- **正本と URL 不変の維持:** `imageFolderId` はスプレッドシート `meta_config` を唯一の正本とし、クライアントから編集・上書きできない状態を維持する。`gas/Code.gs` を変更する PR（PR 5-4 のみ）のマージ後は「既存デプロイのバージョン更新（URL 不変）」＋本番検証①②（P7）を必須とする。
- **ブートストラップ多層防御の維持:** [functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts) の RS256 JWKS 署名検証・未知 `kid` の TTL レート制限・`iss`/`aud`/`exp`/`nbf`/`email`・`ALLOWED_EMAILS` 照合・Fail-Closed（404/401/403/503）・`no-store` ヘッダーを変更しない（Step 1 では型検査対象への追加のみ）。

### 1.2 データ形式・永続化スキーマ
- **マスターデータとバックアップの後方互換:**
  - [src/data/closet.json](../src/data/closet.json) の `ClosetData` スキーマ（`items: ClosetItem[]`, `updatedAt?`）を変えない。
  - `ClosetBackupData` の出力形式（未マージの `items`＋独立した `wearHistory`＋登録日付き `wifeNgPairs`）および旧形式（`items` のみ）からの復元後方互換を変えない。
- **`localStorage` キーと値構造の不変:** 既存 9 キー（`smart_closet_custom_data`, `smart_closet_wear_history`, `smart_closet_wife_ng`, `smart_closet_gas_config`, `smart_closet_sync_dirty`, `smart_closet_sync_tombstones`, `smart_closet_failed_drive_uploads`, `smart_closet_valid_photo_ids`, `smart_closet_image_sync_folder_id`）のキー名と JSON 構造を変えない（端末の既存データを無移行でそのまま読み続けられること）。
- **`IndexedDB` の物理分離と構造不変:** 本保存 DB（`smart_closet_image_db`：`STORE_IMAGES` / `STORE_META`）と専用下書き DB（`smart_closet_draft_db`：ストア `'draft'` / キー `'CURRENT_DRAFT'`）の物理分離、`pruneImages` の安全弁（`empty_valid_ids`, `rapid_decrease`）を維持する。
- **スプレッドシート構造と後方互換:** 4 シート（`wear_history`, `wife_ng`, `analytics`, `meta_config`）の構成および `wear_history` 10 列化（既存 8 列シート読み取り後方互換）を維持する。

### 1.3 奥様 NG・確定色・確定寸法の保護（聖域不変）
- **聖域 3 データの絶対不変:** `wifeNgPairs`（奥様 NG）・`wearHistory`（着用履歴）・`archived`（片付け状態）は、クイック見直し・フル見直しのどちらでも自動上書き・削除されない。`wifeNgPairs` は推薦判定で最優先除外され、バックアップ JSON エクスポート時は `items[].ngIds` へマージせず分離保持して「復元後に奥様 NG が解除不能になる事故」を防ぎ続ける。
- **確定色・確定寸法の保護ロック:** 人間が確定した `color`（`isColorProtected`）および `measurements`（`isMeasurementsProtected`）は、全体見直しの「初期選択」および「一括選択（安全デフォルト／全項目を選択）」の双方から除外され、ユーザーが差分確認のうえ個別チェックした場合のみ適用可能とする（PR 2-1 で確定色側の欠落を修復し、以降回帰させない）。

### 1.4 写真の非公開原則・セキュリティガード
- **リポジトリ非コミット:** 服の実写真（`.jpg/.jpeg/.png/.webp/.gif`）を Git リポジトリおよび `public/` 配下に一切コミットしない。写真は Google ドライブ非公開フォルダを正本とし、端末 `IndexedDB` キャッシュ＋SVG シルエットフォールバックで表示する。
- **シークレット・エスケープハッチ禁止:** 実 GAS URL・`sc_...` トークン・OAuth シークレットをリポジトリに絶対混入させない。`@ts-ignore` / `@ts-nocheck` / `eslint-disable` を使用しない。外部 LLM API への直接通信コードを書かない（Human-in-the-loop 維持）。

### 1.5 既存 UX・ガバナンス憲法
- **全体見直し 4 原則・統一用語・共通部品:** [FEATURE_MAP.md](./FEATURE_MAP.md) の Single Home・Unified Vocabulary・Progressive Disclosure・Zero Cognitive Load を維持し、Phase 3 共通部品（`FilterPillBar`, `FullscreenPhotoViewer`, `GarmentActionButtons`）を引き続き再利用する。
- **朝モードとモバイル操作性:** 羽織りは自動推薦・相性スコアリングを行わず手動選択（ID 昇順固定）のみとする。タップ領域は最低 44×44px を維持する。
- **凍結記録の非改変:** [FEATURE_MAP.md](./FEATURE_MAP.md) §5–§6（完了済み Phase 0〜5 記録）は凍結保持し書き換えない。

---

## 2. リスク境界による PR 分割方針

監査レポートの Step 1〜5 を、以下の **5 つのリスク境界** に沿って **全 14 本の小さな PR** に分割する。

| リスク境界 | 隔離ルール | 該当 PR |
| :--- | :--- | :--- |
| **境界 A: ドキュメントのみ** | コード・設定・テストに一切触れない。P5/P7 対象外。 | PR 1-1 |
| **境界 B: 静的検査・テスト基盤のみ** | ランタイムコード（`src/`, `gas/`, `functions/`）に触れない。 | PR 1-2, PR 3-1 |
| **境界 C: 純粋ドメインロジック・型整理** | 副作用（`localStorage`, `IndexedDB`, ネットワーク通信）に触れない。 | PR 2-1, PR 4-1, PR 4-2 |
| **境界 D: 同期・保存・データ復元・GAS（単独 PR 必須）** | **同期プロトコル・`localStorage`/`IndexedDB` 保存・バックアップ復元・GAS ドライブ操作に触れる変更は、他変更と混ぜず 1 トピック 1 単独 PR に分離する。** | **PR 2-2, PR 2-3, PR 5-1, PR 5-2, PR 5-4** |
| **境界 E: 純 UI 表示・スタイル・コンポーネント分割** | 同期・保存・データ形式・ドメイン計算に触れず、見た目・構成・アクセシビリティのみ変更する。 | PR 2-4, PR 5-3a, PR 5-3b |

### 依存関係と推奨マージ順

```mermaid
flowchart TD
    S1A["Step 1a: PR 1-1<br/>ドキュメントドリフト解消 (docs-only)"]
    S1B["Step 1b: PR 1-2<br/>validate-closet / tsconfig ガード補完"]

    S2A["Step 2a: PR 2-1<br/>確定色保護ロック修正 (聖域保護)"]
    S2B["Step 2b: PR 2-2 [単独]<br/>単一登録ドライブ失敗リカバリ統一"]
    S2C["Step 2c: PR 2-3 [単独]<br/>バックアップ着用履歴 date 重複排除整合"]
    S2D["Step 2d: PR 2-4<br/>純UIバグ・無効Tailwind・デッドコード一掃"]

    S3["Step 3: PR 3-1<br/>node --test + TSローダー導入＆テスト分割・文字列テスト整理"]

    S4A["Step 4a: PR 4-1<br/>全5プロンプト集約＆純粋関数化"]
    S4B["Step 4b: PR 4-2<br/>closetDomain分割・循環バレル解消・重複削除"]

    S5A["Step 5a: PR 5-1 [単独]<br/>useClosetStore 同期・保存統一＆バグ修正"]
    S5B["Step 5b: PR 5-2 [単独]<br/>GasSyncModal 画像同期サービス抽出"]
    S5C1["Step 5c-1: PR 5-3a<br/>AiSyncView フォーム共通化＆useCopyFeedback"]
    S5C2["Step 5c-2: PR 5-3b<br/>TodayView / WardrobeRebuildModal 分割＆テーマ・a11y"]
    S5D["Step 5d: PR 5-4 [単独・GAS P7]<br/>gas/Code.gs 非.jpg拡張子退避整合"]

    S1A --> S1B
    S1B --> S2A
    S1B --> S2B
    S1B --> S2C
    S1B --> S2D
    S2A --> S3
    S2B --> S3
    S2C --> S3
    S2D --> S3
    S3 --> S4A
    S4A --> S4B
    S4B --> S5A
    S5A --> S5B
    S4B --> S5C1
    S4B --> S5C2
    S3 --> S5D
```

> [!IMPORTANT]
> **Step 3（PR 3-1）が Step 4 以降のゲート:** Step 3 で相対 `import` 可能なテストランナーと分割テスト構成を確立してから Step 4（`closetDomain.ts` 分割・プロンプト集約）および Step 5d（GAS テスト追加）へ進むことで、AI 読み込みコストとコンフリクトを最小化できる。

---

## 3. Step 1〜5 PR 詳細計画（対象指摘 ID・変更範囲・完了条件）

すべての PR で **`npm run check` exit code `0`** および **PR テンプレート（設計条件チェックリスト・P5/P7 記録）記入** を共通必須条件とし、以下には各 PR 固有の完了条件を定義する。

---

### Step 1: ドキュメント同期 ＆ 静的検査ガード補完

#### PR 1-1（Step 1a / 境界 A: docs-only）— ドキュメントドリフト一括解消
- **対象指摘 ID:** `D-1`, `D-2`, `D-3`, `D-4`, `D-6`（ドキュメント側）, `C-4`
- **規模感 / リスク:** S / 極低（コード未変更）
- **対象ファイルと変更内容:**
  1. [AGENTS.md](../AGENTS.md#L40): 「バックアップ JSON は未マージ `items` と独立した `wearHistory`/`wifeNgPairs` を分離出力する（PR #50 仕様）」へ修正。Section-Selective Reading リスト（[L24](../AGENTS.md#L24)）に主要子コンポーネント（`OuterwearPickerModal.tsx` 等）を補記。
  2. [docs/STYLING_RULES.md](./STYLING_RULES.md#L58): 「次回 JSON エクスポート時に `ngIds` へマージ」を「`ClosetBackupData` の独立した `wifeNgPairs` として分離保存」へ修正。
  3. [README.md](../README.md#L47), [L145](../README.md#L145), [L181-L187](../README.md#L181-L187):
     - `L47`: `［JSON保存］` のバックアップ JSON（`wearHistory`/`wifeNgPairs` を含む個人バックアップ）をそのまま `src/data/closet.json` へ上書きコミットしないよう警告し、Git 正本反映時は `items` のみ反映する手順へ改訂。
     - `L145`: ドライブフォルダ ID 設定を「スプレッドシート `meta_config` シートの `imageFolderId`（唯一の正本）へ登録し、アプリ側は表示専用で確認する」手順へ改訂。
     - `L181-L187`: ドキュメント一覧に [docs/OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md)（設計アーカイブ）および監査レポートの位置づけを整理。
  4. [docs/OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md) & [docs/SPECIFICATION.md](./SPECIFICATION.md#L7), [L254](./SPECIFICATION.md#L254):
     - `OUTERWEAR_UX_DESIGN.md` 冒頭に「PR #51–#52 の設計決定アーカイブ（現行仕様の正本は `FEATURE_MAP.md` §2 と `SPECIFICATION.md`）」である旨の注記を追加し、§1 が改訂前の画面構成であることを明示。
     - `SPECIFICATION.md:7` の二重正本表現を解消し、`L254` から撤去済みの「朝モード」フィルター記述を削除。
  5. [docs/OPERATIONS.md](./OPERATIONS.md#L254-L260): §4.5 の `syncTombstones` 手動編集例に PR #50 追加フィールド（`wearHistoryRestoredAt`, `restoredWearMap`, `restoredWifeNgMap`）の扱い（保持／リセット方針）を追記。
- **完了条件（DoD）:**
  - `AGENTS.md` / `STYLING_RULES.md` / `README.md` / `SPECIFICATION.md` / `OPERATIONS.md` のバックアップ・フォルダ ID・正本定義に相互矛盾がないこと。
  - [FEATURE_MAP.md](./FEATURE_MAP.md) §5–§6 が無変更であること。
  - `npm run check` exit code `0`、かつ変更対象全ドキュメントで `validateDocLinksAndPaths` エラー `0` 件。
  - P5（実機確認）対象外、P7（GAS 再デプロイ）不要。

#### PR 1-2（Step 1b / 境界 B: 静的検査・ビルド設定）— `validate-closet.mjs` ＆ `tsconfig.json` ガード穴補完
- **対象指摘 ID:** `R-4`(#4), `D-5`
- **規模感 / リスク:** XS / 低（ランタイムコード未変更）
- **対象ファイルと変更内容:**
  1. [tsconfig.json](../tsconfig.json#L19): `"include": ["src", "functions"]` へ拡張し、`npm run build`（`tsc -b`）で [functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts) を常時 strict 型検査する（既存の `ES2020`, `DOM`, `DOM.Iterable` でエラー 0 件であることを事前確認済）。
  2. [scripts/validate-closet.mjs](../scripts/validate-closet.mjs#L284-L300):
     - Broken Path Guard の `docFilesToVerify` を `docs/*.md` の動的列挙＋ルートドキュメント（`AGENTS.md`, `README.md`, `.agents/skills/manage-wardrobe/SKILL.md`）へ改め、`FEATURE_MAP.md`・`OUTERWEAR_UX_DESIGN.md`・今後追加される `docs/*.md` のリンク切れを自動検知する。
     - Secret Guard（`scanFilesForSecrets`）の対象に `gas/` と `scripts/` を追加し、`.gs` 拡張子も含めて `gas/Code.gs` への実トークン混入（`gas:pull` 事故）を自動検知する（テスト内のダミートークンが誤検知されないようテストフィクスチャ形式を検証）。
  3. [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs): `docs/*.md` 動的検出および `gas/*.gs` Secret Guard の回帰テストを追加。
- **完了条件（DoD）:**
  - `functions/api/bootstrap-config.ts` に意図的な型エラーを入れた場合に `npm run build` が失敗することを手元検証（検証後は戻す）。
  - `gas/Code.gs` に `sc_<32桁hex>` を仮記載した場合に `npm run validate-data` が `[Secret Guard]` で失敗することを手元検証（検証後は戻す）。
  - `npm run check` exit code `0`。P5 対象外、P7 不要。

---

### Step 2: 実害バグ・デッドコード・無効 Tailwind クラス一掃（リスク境界で 4 分割）

#### PR 2-1（Step 2a / 境界 C: 聖域保護ロジック）— フル見直し一括選択の確定色保護ロック修正
- **対象指摘 ID:** `R-4`(#1)
- **規模感 / リスク:** XS / 低
- **対象ファイルと変更内容:**
  1. [src/utils/closetDomain.ts](../src/utils/closetDomain.ts#L3927-L3936): `buildBatchRebuildFieldSelections` の `filterProtected === false` 分岐（`L3929`）を `color: d.changedFields.includes('color') && !d.isColorProtected` に修正し、確定実寸（`L3932`）と同一の保護ロックを確定色にも適用する。
  2. [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs): `buildBatchRebuildFieldSelections(diffs, true, false)` で `isColorProtected: true` の `color` が `false` のまま保護され、未確定色（`isColorProtected: false`）は `true` になり、個別トグルでは上書き可能であることを検証する単体テストを追加。
- **完了条件（DoD）:**
  - 確定色・確定実寸の両方が「初期選択」「安全デフォルト」「全項目を選択」すべてで自動選択されず、個別チェック時のみ適用可能であることが単体テストで証明されること。
  - `npm run check` exit code `0`。P7 不要。

#### PR 2-2（Step 2b / 境界 D: 保存・ドライブ送信リカバリ — **単独 PR**）— 単一服登録の Google ドライブ送信失敗リカバリ統一
- **対象指摘 ID:** `R-2`（単一登録ドライブ失敗リカバリ部分）
- **規模感 / リスク:** S / 中（保存・ドライブ送信フローに触れるため単独 PR 隔離）
- **対象ファイルと変更内容:**
  1. [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L891-L930): 単一登録の `handleApplyJson` で `uploadImageToGas` を `await` ＋ `try/catch` 化し、通信失敗または `uploadRes.ok === false` の場合にまとめ撮り（[L1044-L1076](../src/components/AiSyncView.tsx#L1044-L1076)）と同じく `failedDriveUploads`（`smart_closet_failed_drive_uploads`）へ永続化して Step 1 / Step 3 の再試行バナーから「服を二重登録せず画像のみ再送信」できるように統一する。
  2. `clearDraftImage()` の呼び出し順序・IndexedDB 本保存済み画像からの再試行整合（`processDriveRetryUploads` が `STORE_IMAGES` から読む設計）を検証する。
- **完了条件（DoD）:**
  - 単一登録で `uploadImageToGas` が `ok: false` またはネットワーク例外を返した際、未処理 Promise Rejection が発生せず、`failedDriveUploads` に該当アイテムが記録されて再試行バナーが出現すること。
  - 再試行成功後に `failedDriveUploads` から除去され、アイテムが二重登録されないこと。
  - `localStorage` キー名（`smart_closet_failed_drive_uploads`）および IndexedDB 下書き分離ルールが不変であること。
  - `npm run check` exit code `0` ＋ Pixel 9a / Mac mini 実機確認（P5）。P7 不要。

#### PR 2-3（Step 2c / 境界 D: バックアップ復元・データ整合 — **単独 PR**）— バックアップ復元時の着用履歴 `date` 単位重複排除整合
- **対象指摘 ID:** `R-5`（バックアップ `validateBackupWearHistory` 重複排除整合）
- **規模感 / リスク:** XS / 中（データ復元ロジックに触れるため単独 PR 隔離）
- **対象ファイルと変更内容:**
  1. [src/utils/closetDomain.ts](../src/utils/closetDomain.ts#L619-L676): `validateBackupWearHistory` の重複排除キーを `sanitized.id`（[L671](../src/utils/closetDomain.ts#L671)）から `sanitized.date`（同一日付は `timestamp` が新しい方を採用、同値時は後勝ち）へ統一し、[gas/Code.gs](../gas/Code.gs#L429) および [syncReconcile.ts](../src/utils/syncReconcile.ts#L221) の 1 日 1 件不変条件と完全に揃える。
  2. [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs): 同一 `date`・異なる `id` を含むバックアップ JSON 復元時に最新 `timestamp` の 1 件へ収束する単体テストを追加。
- **完了条件（DoD）:**
  - `ClosetBackupData` のスキーマおよび旧形式（`items` のみ）後方互換が 100% 維持されること。
  - 正常バックアップ（日付一意）の復元結果が一切変わらないこと。
  - 同一日付・異 ID 混在バックアップで、ローカル復元直後から GAS 同期後と同じ最新 1 件状態になることが単体テストで証明されること。
  - `npm run check` exit code `0`。P7 不要。

#### PR 2-4（Step 2d / 境界 E: 純 UI 表示・スタイル・デッドコード）— UI バグ・無効 Tailwind 26 箇所・デッドコード一掃
- **対象指摘 ID:** `R-4`(#2, #3), `R-5`（無効 Tailwind 26 箇所・誤字・軽微 UI 整合）, `R-2`（手動固定袖丈プリセット・奥様 NG 件数バナー・単一スライダー 44px）, `D-6`（UI 側）, `C-5`（デッドコード部分）
- **規模感 / リスク:** S / 低（同期・保存・データ形式に一切触れない）
- **対象ファイルと変更内容:**
  1. [src/components/TodayView.tsx](../src/components/TodayView.tsx#L1190-L1353): `zoomItemPair` モーダル内で `isNgPair(shirt.id, pants.id)`（＋出社時 `pants.dressScore < 3.0`）を評価し、NG ペア時は `🚨 奥様NG` または `× 絶対NG` バッジと NG 理由を表示（[SPECIFICATION.md](./SPECIFICATION.md#L75) 復旧）。
  2. [src/components/ItemImage.tsx](../src/components/ItemImage.tsx#L61-L88): `item.id` 変更時の `useEffect` で `setFallbackError(false)` もリセットし、`blobUrl` の失効 URL 残存を防ぐ。
  3. [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx):
     - 手動固定の袖丈プリセット（[L1513-L1516](../src/components/AiSyncView.tsx#L1513-L1516)）が `manualCategory === 'auto'` のときにパンツ固定にならないようシャツ・パンツ双方またはカテゴリ連動で自然に表示。
     - 奥様 NG 件数バナー（[L1545](../src/components/AiSyncView.tsx#L1545), [L2624](../src/components/AiSyncView.tsx#L2624)）を現役同士の件数（`activeWifeNgPairs.length`）へ統一（PR #55 との整合）。
     - 単一確認パネルのドレス度・快適度スライダー（[L1938-L1968](../src/components/AiSyncView.tsx#L1938-L1968)）へ `min-h-[44px]` を付与。
     - 見出し（[L1159](../src/components/AiSyncView.tsx#L1159)）を統一用語 `追加・相談` へ揃える。
  4. [src/components/MatrixView.tsx](../src/components/MatrixView.tsx): 第 2 層相手カード（[L417-L433](../src/components/MatrixView.tsx#L417-L433)）にシャツ羽織り時の `🧥 羽織り` バッジ追加（[SPECIFICATION.md](./SPECIFICATION.md#L152) 復旧）、[L397](../src/components/MatrixView.tsx#L397) の `シャツ` 表記を `1枚もの` / `羽織り` へ統一、[L43-L51](../src/components/MatrixView.tsx#L43-L51) の `setState` 内 `setTimeout` 副作用をイベントハンドラ直下へ移動。
  5. [src/components/WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L407): 誤字 `適応に失敗` → `適用に失敗`。
  6. **無効 Tailwind CSS v3 クラス 26 箇所（10 ファイル）の修正:**
     - `h-18` → `h-[72px]`、`h-13` → `h-[52px]`、`h-22` → `h-[88px]`（3:4 サムネイル高さ復旧）
     - `py-0.2` → `py-0.5`、`bg-slate-850` / `hover:bg-slate-850` / `hover:bg-slate-750` → 有効な `slate-800/90` 等へ置換
     - `animate-fade-in` は [tailwind.config.js](../tailwind.config.js) に軽量 keyframes を定義するか不要クラスを削除（9 箇所の一貫性確保）
  7. **デッドコード除去（`C-5`）:** 未使用の `TodayTopCategoryFilter` / `TODAY_TOP_CATEGORY_FILTER_OPTIONS` を [closetDomain.ts](../src/utils/closetDomain.ts#L4110-L4115)・[types/closet.ts](../src/types/closet.ts#L479), [L490](../src/types/closet.ts#L490)・[test-gas-sync.mjs](../scripts/test-gas-sync.mjs#L75), [L5998](../scripts/test-gas-sync.mjs#L5998) から削除。
- **完了条件（DoD）:**
  - `grep` で無効 Tailwind クラス（`h-18`, `h-13`, `h-22`, `py-0.2`, `slate-850`, `slate-750`）および `TODAY_TOP_CATEGORY_FILTER_OPTIONS` が 0 件であること。
  - `npm run check` exit code `0` ＋ Pixel 9a / Mac mini 実機確認（P5：朝モード NG ペア詳細表示・全画面スワイプ・3:4 サムネイル崩れなし・44px タップ領域確認）。P7 不要。

---

### Step 3: テストランナー刷新 ＆ 静的ソース文字列テスト整理（Step 4 の前提基盤）

#### PR 3-1（Step 3 / 境界 B: テスト基盤単独 PR）— `node --test` ＋ TS 相対 import ローダー導入・テスト分割・文字列テスト 96 箇所整理
- **対象指摘 ID:** `R-1`（テストランナー制約解消・テスト分割部分）, `C-1`（テストファイル部分）, `C-2`, `D-6`（テスト内「12色」旧表記修正）
- **規模感 / リスク:** M / 低（`src/`・`gas/`・`functions/` のランタイムコードは一切未変更）
- **技術設計（新規依存ゼロ・Node 20 CI 互換）:**
  - Node 20.6+ 標準の `node:module` `register()` を使った約 40 行の軽量 ESM TS ローダー（既存 `devDependencies` の `typescript` による `ts.transpileModule`＋相対 `.ts` 拡張子解決）を `scripts/` 配下に配置し、`npm run test-sync` を `node --import <loader> --test <test-dir>/*.test.mjs` へ切り替える（`esbuild` のような推移依存に頼らず、新規パッケージ追加もゼロ）。
  - [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs)（7,668 行）を以下の責務別テストファイル群（各 400〜1,200 行程度）へ分割し、単一ファイル実行も可能にする：
    - 共通 GAS VM / フィクスチャヘルパー（`closet.json` 10 回重複読み込みの解消）
    - GAS 同期・LWW・Tombstone テスト
    - GAS Google ドライブ画像同期・アップロード・削除テスト
    - Cloudflare Pages Functions `bootstrap-config.ts` JWT 検証テスト
    - ドメイン検証・バックアップ復元テスト
    - ドメイン推薦・朝モード・羽織り UX テスト
    - ドメイン単一/まとめ撮り登録・重複統合・全体見直しテスト
    - プロンプト生成・クリップボード・`validate-closet.mjs` テスト
  - [AGENTS.md](../AGENTS.md#L72)（§6.6）に従い、`.tsx` / `.md` を `fs.readFileSync` で照合する **96 箇所の静的ソース文字列テスト** を棚卸しし、純粋な UI/JSX 文字列照合および循環再エクスポート固定アサーション（[L3428](../scripts/test-gas-sync.mjs#L3428)）を削除する（ロジック挙動テストは 1 件も落とさず全移行）。
  - 旧表記「12色パレット」（[L3161](../scripts/test-gas-sync.mjs#L3161), [L3375](../scripts/test-gas-sync.mjs#L3375), [L3388](../scripts/test-gas-sync.mjs#L3388)）および重複番号 `Test Case 20` を解消。
- **完了条件（DoD）:**
  - `src/`・`gas/`・`functions/` の差分が **0 行** であること。
  - すべてのロジック系テスト（GAS 同期・Tombstone・JWT 検証・ドメイン計算・バックアップ・全体見直し・プロンプト）が新ランナー上で 100% 移行・パスすること。
  - 相対 `import` を含む `.ts` モジュールがテストから直接 import・実行できることを検証するスモークテストが通ること。
  - `npm run check` exit code `0`（実行時間が現行と同等〜数秒以内を維持）。P5 対象外、P7 不要。

---

### Step 4: `closetDomain.ts` 責務分割 ＋ プロンプト集約 ＋ 循環バレル解消（2 PR 分割）

#### PR 4-1（Step 4a / 境界 C: 純粋プロンプト集約）— 全 5 プロンプトの専用モジュール集約・共通原則ブロック化
- **対象指摘 ID:** `R-2`（プロンプト抽出・5 箇所重複解消部分）, `C-3`
- **規模感 / リスク:** S〜M / 低
- **対象ファイルと変更内容:**
  1. 新規純粋モジュール（`prompts.ts`）を作成し、以下の 5 プロンプト生成関数を集約する：
     - `buildSingleRegistrationPrompt`（[AiSyncView.tsx](../src/components/AiSyncView.tsx#L692-L815) から抽出）
     - `buildBatchRegistrationPrompt`（[AiSyncView.tsx](../src/components/AiSyncView.tsx#L583-L686) から抽出）
     - `buildShoppingConsultationPrompt`（[closetDomain.ts](../src/utils/closetDomain.ts#L2618-L2800) から移動）
     - `buildQuickRebuildPrompt`（[closetDomain.ts](../src/utils/closetDomain.ts#L3271-L3347) から移動）
     - `buildWardrobeRebuildPrompt`（[closetDomain.ts](../src/utils/closetDomain.ts#L3358-L3474) から移動）
  2. スタイリング絶対原則・A4 実寸定義・羽織り分類基準を共通定数ブロック化し、5 箇所間の表現ドリフト（単一登録プロンプトの初期 24 着固定 ID `S1/P1/...` 残存、淡色膨張ルールからの `ベージュ`/`白` 欠落、ペルソナ呼称の揺れ）を [docs/STYLING_RULES.md](./STYLING_RULES.md) に準拠して統一する。
  3. 単一登録・まとめ撮りプロンプトの純粋関数単体テストを新設する（これまでコンポーネント直書きでテスト不能だった領域をロジックテスト化）。
- **完了条件（DoD）:**
  - [AiSyncView.tsx](../src/components/AiSyncView.tsx) からインラインプロンプト文字列（約 205 行）が完全除去されること。
  - 5 プロンプトすべてが単一の共通スタイリング原則ブロックを参照し、初期 24 着固定 ID のハードコードが消えていること。
  - 既存の `buildShoppingConsultationPrompt` / `buildQuickRebuildPrompt` / `buildWardrobeRebuildPrompt` の全テストがパスし、単一／まとめ撮りプロンプトの単体テストが新規パスすること。
  - `npm run check` exit code `0`。P5（プロンプトコピー動作確認）、P7 不要。

#### PR 4-2（Step 4b / 境界 C: 純粋ドメイン分割・循環バレル解消）— `closetDomain.ts` 責務分割・`types/closet.ts` 純化・重複ヘルパー統合
- **対象指摘 ID:** `R-1`（`closetDomain.ts` 分割・`imageProcessor.ts` 重複削除・`types/closet.ts` 循環バレル解消・13 色パレット正本化）, `C-1`（`closetDomain.ts` 部分）, `C-5`（循環再エクスポート解消部分）, `D-6`（`SPECIFICATION.md:234` 整合・`closetDomain.ts:3061` JSDoc 修正）
- **規模感 / リスク:** M〜L / 低〜中（純粋関数の再配置のみ）
- **分割設計（各モジュール 200〜700 行を目安）:**
  - `garmentColors.ts`: 13 色パレット（唯一のランタイム正本）・境界アンカー・色推定・寸法検証/フォーマット・`normalizeCropBox`
  - `closetValidation.ts`: `validateClosetDataSchema`・バックアップ生成/検証（`buildClosetBackupData`, `validateClosetBackupData`）・`parseSyncInputJson`・`validateSingleClosetItem`・`validateAndMergeBatchGarments` 等
  - `recommendations.ts`: 奥様 NG マージ・NG 判定・パンツ推薦・朝モードトップス選定・羽織り UX 補助（`getAffinityReason` のハードコード ID 依存も一般化）
  - `wardrobeStats.ts`: `analyzeWardrobeStats`・`computeWearCountMap`・ギャラリー絞り込み/ソート・共通フィルター定数（`*_FILTER_OPTIONS`）
  - `duplicateMerge.ts`: `computeHammingDistance`・重複検出・プレビュー・統合実行（`L3061` の実在しない `deletedGarmentIds` JSDoc 修正）
  - `wardrobeRebuild.ts`: 全体見直し JSON パース・差分算出・一括選択・差分適用
  - `driveRetry.ts` / `clipboard.ts`: 失敗ドライブ送信の保存/再試行ヘルパー・クリップボードコピー
  - [src/utils/closetDomain.ts](../src/utils/closetDomain.ts) は既存インポート互換のための薄いファサードにするか、呼び出し元を直接インポートへ整理したうえで役割を明確化する（[AGENTS.md](../AGENTS.md) §2 のディレクトリ説明も同時同期）。
  - [src/types/closet.ts](../src/types/closet.ts#L390-L500): ランタイム関数・定数の逆流再エクスポートを完全撤去し、純粋な型定義正本（[SPECIFICATION.md](./SPECIFICATION.md#L234) の記載どおり）へ戻す。
  - [src/utils/imageProcessor.ts](../src/utils/imageProcessor.ts#L10-L46): コピー実装 `normalizeCropBoxInternal` を削除し共通 `normalizeCropBox` を import。
  - 内部重複解消: `buildShoppingConsultationPrompt` 内の着用回数集計を `computeWearCountMap` へ、寸法フォーマットを `formatGarmentMeasurements` へ統一。
- **完了条件（DoD）:**
  - `src/types/closet.ts` → `src/utils/*` へのランタイム依存が 0 件（循環依存ゼロ）であること。
  - 分割後の各ドメインモジュールが概ね 800 行以下に収まること。
  - `normalizeCropBoxInternal` 重複・`wearCountMap` 重複・未使用エクスポート（`ClosetBackupValidationResult` 等）が解消されていること。
  - `npm run check` exit code `0`。P7 不要。

---

### Step 5: Store 同期リファクタリング ＋ 大規模 UI 分割 ＋ GAS 単独修正

#### PR 5-1（Step 5a / 境界 D: 同期・保存コア — **単独 PR**）— `useClosetStore.tsx` コミット／同期ヘルパー統一・Tombstone 解除漏れ修正・Effect 安定化
- **対象指摘 ID:** `R-3`
- **規模感 / リスク:** M / 中〜高（全画面＆2 端末 LWW 同期の心臓部。他変更と一切混ぜない）
- **対象ファイルと変更内容:**
  1. [src/hooks/useClosetStore.tsx](../src/hooks/useClosetStore.tsx):
     - **`commitCustomClosetData(nextData, extraTombstoneUpdates?)` ヘルパー抽出:** `archiveItem`・`unarchiveItem`・`toggleShirtOuterwear`・`importCustomData`・`importBatchGarments`・`mergeDuplicateGarments`・`applyWardrobeRebuild` の 7 経路を統一し、すべてのカスタム服変更で (1) 単調増加 `updatedAt` 算出、(2) `clearCustomClosetData = false` / `customClosetDataClearedAt = undefined` の墓標解除、(3) `stateRef` / `localStorage` / React State 更新、(4) `triggerBackgroundPush()` を漏れなく実行する（`toggleShirtOuterwear` / `mergeDuplicateGarments` / `applyWardrobeRebuild` の 3 経路バグ解消）。
     - **`applyReconcileResult(reconcileResult, responseData)` ヘルパー抽出:** `pushToGas`（[L463-L507](../src/hooks/useClosetStore.tsx#L463-L507)）と `pullFromGas`（[L592-L636](../src/hooks/useClosetStore.tsx#L592-L636)）の 45 行完全重複を 1 関数へ統合。
     - **`pushToGas` の `[itemNamesMap]` 依存除去:** `itemNamesMap` を `pushToGas` 実行時に `stateRef.current.closetData.items` から構築し、`pushToGas` / `pullFromGas` / `triggerBackgroundPush` の参照を安定化（`closetData` 更新ごとの自動同期 `useEffect` リスナー再登録・再発火を根絶）。
     - **`localStorage` 永続化の二重書き込み・自己打ち消し整理:** [L268-L270](../src/hooks/useClosetStore.tsx#L268-L270) の `tombstones` 永続化 `useEffect` が空墓標時は `removeItem` するよう整合させ、[L485](../src/hooks/useClosetStore.tsx#L485) / [L614](../src/hooks/useClosetStore.tsx#L614) との矛盾を解消。
     - `mergeDuplicateGarments`（[L1323-L1328](../src/hooks/useClosetStore.tsx#L1323-L1328)）が `stateRef.current.gasConfig` を読むよう他ハンドラと統一。
  2. 同期テストに `toggleShirtOuterwear` / `applyWardrobeRebuild` / `mergeDuplicateGarments` 後の `customClosetDataClearedAt` 解除と単調増加タイムスタンプ検証を追加。
- **完了条件（DoD）:**
  - `localStorage` キー名・JSON 構造・GAS 送信ペイロード構造・`syncReconcile.ts` 呼び出し契約が 100% 不変であること。
  - `closetData` 更新時に `online` / `visibilitychange` リスナーの再登録が発生しないこと。
  - `npm run check` exit code `0`。
  - **Pixel 9a ⇔ Mac mini 2 端末実機確認（P5 必須）:** 着用記録・奥様 NG 登録/解除・羽織り切替・片付け/戻す・オフライン復帰後の自動同期＆手動「今すぐ同期」がデータ消失・ゾンビ復活なく完了すること。P7 不要。

#### PR 5-2（Step 5b / 境界 D: 画像同期・IndexedDB・`localStorage` — **単独 PR**）— `GasSyncModal.tsx` から画像同期エンジンをサービス層へ抽出
- **対象指摘 ID:** `R-5`（`GasSyncModal.tsx` 画像同期ロジック約 300 行分離・`localStorage` 直接操作抽象化）
- **規模感 / リスク:** M / 中（Google ドライブ画像同期・IndexedDB キャッシュ・`pruneImages` 安全弁に触れるため単独 PR 隔離）
- **対象ファイルと変更内容:**
  1. [src/components/GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L111-L153), [L203-L458](../src/components/GasSyncModal.tsx#L203-L458) に埋め込まれている `refreshPhotoStatus` / `handleSyncImages` / `handleUnifiedSync`（フォルダ変更検出、`getImageSyncPlan`、`fetchImages` 6 件分割取得、Blob 変換、`pruneImages` 安全弁フロー）を純粋な同期サービスモジュール（`imageSyncService.ts` 等）および `useClosetStore` の `isDirty` 状態へ分離。
  2. [GasSyncModal.tsx](../src/components/GasSyncModal.tsx) から生 `localStorage` キー参照（`smart_closet_valid_photo_ids` / `smart_closet_sync_dirty` / `smart_closet_gas_config`）と `: any` キャスト（[L371](../src/components/GasSyncModal.tsx#L371), [L448](../src/components/GasSyncModal.tsx#L448), [L473](../src/components/GasSyncModal.tsx#L473)）を排除し、モーダルをプレゼンテーション層へ純化。
  3. 抽出した画像同期ロジック（フォルダ切替・部分失敗リトライ・`pruneImages` 安全弁）の単体テストを拡充。
- **完了条件（DoD）:**
  - `smart_closet_valid_photo_ids` / `smart_closet_sync_dirty` / `smart_closet_gas_config` および IndexedDB 本保存／下書き分離のキー・挙動が 100% 不変であること。
  - 「今すぐ同期」の実行順序（dirty 時 Push → Pull → 写真差分同期）および通常表示 3 要素 UI が不変であること。
  - `npm run check` exit code `0` ＋ Pixel 9a / Mac mini 実機確認（P5：今すぐ同期・写真再チェック・キャッシュ状態表示）。P7 不要。

#### PR 5-3a（Step 5c-1 / 境界 E: 純 UI 分割）— `AiSyncView.tsx` フォーム共通化 ＆ `useCopyFeedback` フック共通化
- **対象指摘 ID:** `R-2`（単一／まとめ撮り約 887 行重複解消・再試行バナー・買い足し相談分離）, `R-5`（`useCopyFeedback` 共通化・未クリーンアップ `setTimeout` 解消・`FileReader` ヘルパー共通化）, `C-1`（`AiSyncView.tsx` 部分）
- **規模感 / リスク:** M / 低〜中（UI 構造分割のみ、同期・保存・プロンプト内容不変）
- **対象ファイルと変更内容:**
  1. [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx)（2,662 行）を以下の子部品へ分割し、単一／まとめ撮りフォーム約 887 行の重複と再試行バナー 2 箇所コピーを解消：
     - `GarmentDraftEditor`: カテゴリ切替・羽織り切替・13 色チップ・実寸 4 項目・3:4 切り抜きプレビュー・名前・袖丈・スコア（44px）・メモ・相性サマリーの共通フォーム
     - `FailedDriveUploadBanner`: Step 1 / Step 3 共用の未完了ドライブ再試行バナー
     - `ShoppingConsultationSection`: 買い足し相談カード
     - Render ごとに走っていた `assignSequentialIdsForBatch`＋検証 IIFE（[L2008-L2075](../src/components/AiSyncView.tsx#L2008-L2075)）を `useMemo` 化、`: any`（[L857](../src/components/AiSyncView.tsx#L857), [L2059](../src/components/AiSyncView.tsx#L2059)）を排除。
  2. `useCopyFeedback` フックを新設し、[AiSyncView.tsx](../src/components/AiSyncView.tsx)・[ManageView.tsx](../src/components/ManageView.tsx)・[GasSyncModal.tsx](../src/components/GasSyncModal.tsx)・[WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx) のコピー通知＋アンマウント時タイマークリーンアップを統一。あわせて `readFileAsText` ヘルパーで [ManageView.tsx](../src/components/ManageView.tsx#L167-L179) と [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L330-L341) の `FileReader` 重複を解消。
- **完了条件（DoD）:**
  - `AiSyncView.tsx` 単体ファイルが 1,000 行以下（目標 500〜800 行）にスリム化されること。
  - 単一登録・まとめ撮り登録・買い足し相談・ドライブ再試行の画面見た目および操作手順が不変であること。
  - `npm run check` exit code `0` ＋ Pixel 9a / Mac mini 実機確認（P5：単一/まとめ撮り確認パネル・44px タップ領域・買い足し相談コピー）。P7 不要。

#### PR 5-3b（Step 5c-2 / 境界 E: 純 UI 分割）— `TodayView.tsx` / `WardrobeRebuildModal.tsx` 分割・共通カード化・テーマ＆モーダル a11y 統一
- **対象指摘 ID:** `R-5`（`TodayView.tsx` ペア詳細分離・拡大カード＆寸法フォーマッタ共通化、`WardrobeRebuildModal.tsx` Step 1〜3 分割＆ダークテーマ統一、モーダル a11y 統一）, `C-1`（`TodayView` / `WardrobeRebuildModal` 部分）
- **規模感 / リスク:** M / 低〜中（UI 構造・見た目整理のみ、同期・保存・ドメイン不変）
- **対象ファイルと変更内容:**
  1. [src/components/TodayView.tsx](../src/components/TodayView.tsx)（1,383 行）:
     - `zoomItemPair` モーダル（[L1190-L1353](../src/components/TodayView.tsx#L1190-L1353)）を `OutfitDetailModal` へ分離し、ローカル寸法フォーマッタ（[L34-L56](../src/components/TodayView.tsx#L34-L56)）を共通フォーマッタへ統合。
     - PR #53 で重複した拡大アイコン付き選択カード（[TodayView.tsx](../src/components/TodayView.tsx#L383-L462) と [OuterwearPickerModal.tsx](../src/components/OuterwearPickerModal.tsx#L186-L245)）を共通カード部品へ整理。
     - おすすめパンツ・その他パンツの写真タップ領域（[L882-L886](../src/components/TodayView.tsx#L882-L886), [L1012-L1018](../src/components/TodayView.tsx#L1012-L1018)）を `<button type="button">` 化しキーボード操作対応。
  2. [src/components/WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx)（1,370 行）:
     - Step 1（重複検出・統合）・Step 2（コンタクトシート／プロンプト／JSON 取り込み）・Step 3（差分比較・選択適用）を 3 サブコンポーネントへ分割。
     - アプリ全体と同じダークテーマ（`bg-slate-900` / `text-slate-100`）へ統一し、ブロッキング `alert()`（[L242](../src/components/WardrobeRebuildModal.tsx#L242), [L245](../src/components/WardrobeRebuildModal.tsx#L245), [L266](../src/components/WardrobeRebuildModal.tsx#L266), [L407](../src/components/WardrobeRebuildModal.tsx#L407), [L410](../src/components/WardrobeRebuildModal.tsx#L410)）をインラインエラーバナーへ置換。
  3. **モーダル a11y 統一:** [HistoryModal.tsx](../src/components/HistoryModal.tsx#L22)・[GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L538)・`OutfitDetailModal`・[MatrixView.tsx](../src/components/MatrixView.tsx#L610)・[WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L423) に `role="dialog"` / `aria-modal="true"` / `Escape` 閉じを統一（ネストされた `FullscreenPhotoViewer` 表示時は親モーダルを閉じない制御を [OuterwearPickerModal.tsx](../src/components/OuterwearPickerModal.tsx#L40) と同等に保つ）。[App.tsx](../src/App.tsx#L57-L158) のヘッダーボタン `aria-label`・ボトムナビ `aria-current` も補完。
- **完了条件（DoD）:**
  - `TodayView.tsx`・`WardrobeRebuildModal.tsx` がそれぞれ分割され、見通しよく編集可能であること。
  - 朝モードの 3 ステップ UX（トップス→パンツ 0ms 即決→寒い日自動羽織りピッカー・決定カード 3 枠・写真全画面拡大）および全体見直し 2 層（クイック／フル）の挙動・保護ロックが不変であること。
  - `npm run check` exit code `0` ＋ Pixel 9a / Mac mini 実機確認（P5：朝モード全フロー・全モーダルの開閉/Escape・全体見直しダークテーマ視認性・44px タップ領域）。P7 不要。

#### PR 5-4（Step 5d / 境界 D: GAS バックエンド・ドライブ保存 — **単独 PR・P7 再デプロイ必須**）— `gas/Code.gs` 非 `.jpg` 拡張子の退避・削除整合
- **対象指摘 ID:** `R-5`（`gas/Code.gs` 非 `.jpg` 孤立修正）
- **規模感 / リスク:** XS / 中（本番 GAS Web アプリの再デプロイが必要になる唯一の PR のため完全単独隔離）
- **対象ファイルと変更内容:**
  1. [gas/Code.gs](../gas/Code.gs#L1123), [L1133](../gas/Code.gs#L1133), [L1195-L1197](../gas/Code.gs#L1195-L1197): `handleUploadImage` の既存ファイル退避および `handleDeleteImages` のゴミ箱移動を、`scanImageFolder`（[L791](../gas/Code.gs#L791)）と同じ拡張子・大文字小文字ルール（`^<itemId>\.(jpe?g|png|webp)$` の大文字小文字無視）で一致する全既存ファイルを `setTrashed(true)` するよう統一する（単一ファイル構造は維持）。
  2. 分割済み GAS 画像テストに、`S1.png` / `s1.JPG` / `S1.webp` が既存ドライブ上にある状態での上書きアップロード（旧ファイル退避＋新 `S1.jpg` 保存）および `deleteImages`（確実に `deletedItemIds` に含まれ孤立しないこと）の単体テストを追加する。
- **完了条件（DoD）:**
  - `gas/Code.gs` の認証（Fail-Closed `validateToken`）・`meta_config` 正本フォルダ参照・物理削除せず `setTrashed(true)` の 3 原則が不変であること。
  - 既存の `.jpg` ファイルに対する挙動が 100% 後方互換であること。
  - `npm run check` exit code `0`。
  - **マージ後 GAS 再デプロイ＆本番検証（P7 必須）:** [docs/OPERATIONS.md](./OPERATIONS.md#L175-L197)（§4.3）に従い、(1) `clasp push` またはエディタ反映、(2) 既存 Web アプリデプロイの新バージョン更新（URL 不変）、(3) トークンなし GET で Fail-Closed 認証エラー JSON 確認、(4) 実機「今すぐ同期」成功確認を完了すること。

---

## 4. 指摘 ID × PR トレーサビリティマトリクス（全 16 ID 100% 網羅）

| 指摘 ID | 監査レポートでの内容要約 | 担当 PR | リスク境界 |
| :---: | :--- | :--- | :--- |
| **R-1** | テストランナー `data:` URL 制約解消・2 大モノリス分割・循環バレル解消・`normalizeCropBoxInternal` 重複削除・13 色パレット正本化 | **PR 3-1**, **PR 4-2** | 境界 B / C |
| **R-2** | `AiSyncView.tsx` 肥大化・プロンプト抽出・フォーム重複解消・単一登録ドライブ失敗リカバリ統一・袖丈/NG件数/44px 修正 | **PR 2-2** [単独], **PR 2-4**, **PR 4-1**, **PR 5-3a** | 境界 D / E / C / E |
| **R-3** | `useClosetStore.tsx` コミット/同期ヘルパー統一・3 経路 Tombstone 解除漏れ修正・`itemNamesMap` 依存解消・二重永続化整理 | **PR 5-1** [単独] | 境界 D |
| **R-4** | 実害バグ・ガード穴 4 件（#1 確定色保護ロック / #2 朝ペア詳細 NG 表示 / #3 `ItemImage` `fallbackError` / #4 `tsconfig` `functions/`） | **PR 1-2** (#4), **PR 2-1** (#1), **PR 2-4** (#2, #3) | 境界 B / C / E |
| **R-5** | 無効 Tailwind 26 箇所・`GasSyncModal` 画像同期分離・`TodayView`/`WardrobeRebuildModal` 分割＆テーマ/a11y・`useCopyFeedback`・バックアップ `date` 重複排除・`gas/Code.gs` 非 `.jpg` 退避 | **PR 2-3** [単独], **PR 2-4**, **PR 5-2** [単独], **PR 5-3a**, **PR 5-3b**, **PR 5-4** [単独・P7] | 境界 D / E / D / E / E / D |
| **D-1** | バックアップ JSON 仕様と Git `closet.json` 上書き手順の矛盾（`AGENTS.md` / `STYLING_RULES.md` / `README.md`） | **PR 1-1** | 境界 A |
| **D-2** | `README.md` ドライブフォルダ ID 手入力手順の陳腐化 | **PR 1-1** | 境界 A |
| **D-3** | `OUTERWEAR_UX_DESIGN.md` の正本二重化・旧 UI 現在形記述 | **PR 1-1** | 境界 A |
| **D-4** | `OPERATIONS.md` §4.5 `syncTombstones` 例の PR #50 フィールド欠落 | **PR 1-1** | 境界 A |
| **D-5** | `validate-closet.mjs` の Broken Path Guard / Secret Guard 対象漏れ | **PR 1-2** | 境界 B |
| **D-6** | 細部仕様・用語・コメントのズレ（`SPECIFICATION.md`, `MatrixView`, `AiSyncView`, `closetDomain.ts` JSDoc, テスト「12色」） | **PR 1-1**, **PR 2-4**, **PR 3-1**, **PR 4-2** | 境界 A / E / B / C |
| **C-1** | 上位モノリス（`test-gas-sync.mjs`, `closetDomain.ts`, `AiSyncView.tsx`, `TodayView.tsx`, `WardrobeRebuildModal.tsx`）の読み込み増幅 | **PR 3-1**, **PR 4-2**, **PR 5-3a**, **PR 5-3b** | 境界 B / C / E |
| **C-2** | 残存する静的ソース文字列テスト 96 箇所の整理（`AGENTS.md` §6.6 準拠） | **PR 3-1** | 境界 B |
| **C-3** | LLM プロンプト 5 箇所分散・コンポーネント内埋め込みの解消 | **PR 4-1** | 境界 C |
| **C-4** | ドキュメント矛盾・正本二重化による AI 初動裏取りコスト削減 | **PR 1-1** | 境界 A |
| **C-5** | デッドコード（`TODAY_TOP_CATEGORY_FILTER_OPTIONS`）と循環再エクスポートの解消 | **PR 2-4**, **PR 4-2** | 境界 E / C |

---

## 5. 対象外として引き続き維持するもの（スコープクリープ防止）

[CODEBASE_AUDIT_2026_12_10.md](./CODEBASE_AUDIT_2026_12_10.md) §4 の判断を踏襲し、本計画（PR 1-1〜PR 5-4）では以下を実施対象外とする：

- [functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts) のコード構造変更（PR 1-2 で `tsconfig.json` 型検査追加のみ）
- [src/utils/syncReconcile.ts](../src/utils/syncReconcile.ts)・[src/utils/imageStore.ts](../src/utils/imageStore.ts) のリファクタリング
- [gas/Code.gs](../gas/Code.gs) のファイル分割（PR 5-4 は非 `.jpg` 拡張子退避の局所修正のみ）
- Phase 3 共有 UI 部品群・軽量コンポーネントおよび `ManageView.tsx` / `MatrixView.tsx` の構造分割
- Vite 本番バンドルのコード分割（`React.lazy` / `manualChunks`）
- Vitest / Jest / Playwright / ESLint 等の重量ツールチェーン新規導入
- [docs/FEATURE_MAP.md](./FEATURE_MAP.md) §5–§6（完了済み Phase 0〜5 記録）の書き換え
- [src/components/TravelPlannerView.tsx](../src/components/TravelPlannerView.tsx) および [scripts/sync-images.sh](../scripts/sync-images.sh) の単独リファクタリング
