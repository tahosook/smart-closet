# Smart Closet リファクタリング完了後 再監査レポート（2026-12-11）

> [!NOTE]
> **対応状況:** 本レポートの指摘 F-1〜F-6 は 3 本の PR（PR #74: F-1、PR #75: F-3〜F-5、本 PR: F-2＋F-6）ですべて対応完了しています。

- **監査対象:** `main` ブランチ（`1671c95` — Step 1〜5 全 14 本 PR #59〜#72 マージ完了 ＆ GAS 本番 `@9` 再デプロイ後）
- **監査観点:** (1) リファクタリングの残り・新規不具合 (2) ドキュメントと実装のドリフト (3) AI 開発コストの無駄
- **精査基準:** 実際に起きる実害（データ損失・同期不整合・誤操作・具体的なトークン浪費）と対応コストの釣り合いで厳格に選別。前回監査（[CODEBASE_AUDIT_2026_12_10.md](./archive/CODEBASE_AUDIT_2026_12_10.md)）と計画書（[REFACTORING_PLAN_2026_12.md](./archive/REFACTORING_PLAN_2026_12.md)）の対応済み項目は再指摘せず、14 本の変更で新たに生まれた問題および残存する実害のみを対象とした。
- **成果物種別:** docs-only（コード変更なし）

---

## 0. エグゼクティブサマリ（結論）

### 定量的な改善結果（14 本 PR マージ前後）

| 指標 | リファクタリング前（`38132c4`） | 現在（`1671c95`） |
| :--- | ---: | ---: |
| 上位 7 ファイルの全体行数占有率 | 62.1% | **27.0%** |
| リポジトリ最大ファイル | `test-gas-sync.mjs`（7,668 行） | [gas-sync.test.mjs](../scripts/tests/gas-sync.test.mjs)（1,526 行） |
| `src/` 最大ファイル | `closetDomain.ts`（4,401 行） | [useClosetStore.tsx](../src/hooks/useClosetStore.tsx)（1,400 行） |
| UI 最大ファイル | `AiSyncView.tsx`（2,662 行） | [AiSyncView.tsx](../src/components/AiSyncView.tsx)（965 行 / -63.7%） |
| 旧 UI 静的ソース文字列テスト | 96 箇所 | **0 箇所（全廃）** |
| 自動検証（`npm run check`） | exit 0 | exit 0（47 テスト / 9 スイート・`functions/` 含む厳格型検査） |

### 総合結論
1. **追加の構造リファクタリング（さらなるファイル分割）は不要。** 残る中〜大規模ファイル（`useClosetStore.tsx`, `gas/Code.gs`, `prompts.ts`, `AiSyncView.tsx`, `GasSyncModal.tsx`, 分割済みテスト群）はいずれもこれ以上分割すると探索往復や保守リスクが悪化する領域に入っている。
2. **一方で、実コードの裏取りにより「放置すると実害があり、小さいコストで潰せる残件」が 6 件（高 2 件・中 4 件）見つかった。**
   - うち **最重要（高）は 2 件**：① `commitCustomClosetData({ skipPush: true })` とまとめ撮り一括登録の画像保存例外における**未同期放置・写真復旧キュー欠落・二重登録リスク**（`F-1`）、② 14 本の変更で新たに生まれた**ドキュメントドリフト**（`PENDING_RETRY_<ID>` 退避領域・GAS 非 `.jpg` 退避仕様・分割後ファイル導線の未同期、`F-2`）。
   - 残る **中 4 件**は、いずれも極小コスト（各数行〜数十行）で誤操作・誤提出・AI grep 汚染を解消できる（`F-3`〜`F-6`）。
3. すべて対応する場合でも **最大 3 本の小さな PR** で完全に打ち止めにできる。最小限にするなら **高 2 件のみ（2 PR）** でも十分実利が大きい。

---

## 1. 要対応として精査した指摘（全 6 件）

| ID | 観点 | 概要 | 実際に起きる実害 | 対応コスト / リスク | 重要度 |
| :-: | :--- | :--- | :--- | :---: | :---: |
| **F-1** | コード（同期・保存） | `commitCustomClosetData({ skipPush: true })` の `isDirty` 未設定 ＆ まとめ撮り画像保存例外パス | 同期停滞（別端末更新時に上書き消失）・写真復旧キュー消失・再押下による二重登録 | **S〜M** / 中（単独 PR） | **高** |
| **F-2** | ドキュメントドリフト | 14 PR で新設された不変条件・分割構成・表記変更の未同期 | 次回改修時のデータ退避領域破壊・GAS 孤立バグ退行・AI 探索 1 往復浪費 | **XS〜S** / 極低（docs-only） | **高** |
| **F-3** | コード（純 UI） | 単一登録確認パネル編集時の `jsonInput` 監視 `useEffect` 再発火 | 「自動切り抜き OFF」が勝手に ON へ戻る・種別変更警告が即消滅・1 文字ごとに Canvas 再エンコード | **XS** / 低 | **中〜高** |
| **F-4** | コード（純 UI） | まとめ撮り種別変更後の部分失敗で確認パネル消滅 ＆ Step 2 手動固定の不可視袖丈残留 | 部分失敗リカバリ不能（既存 ID 重複エラー）・パンツ登録プロンプトへのシャツ袖丈誤混入 | **XS** / 極低 | **中** |
| **F-5** | コード（純 UI） | `WardrobeRebuildModal` の `contactSheets` が閉鎖・切替・重複統合後に未クリア | 削除済み ID を含む旧コンタクトシートの誤提出＋画像データメモリ残留 | **XS** / 極低 | **中** |
| **F-6** | AI 開発コスト | 完了済み監査・計画書 2 本の `docs/` 直下残存と呼び出し元ゼロ互換ファサード 2 本 | 毎回の `git grep` 汚染（約 95 KB）・Broken Path Guard ロックイン・二重ヒット | **XS** / 極低 | **中（任意）** |

---

### F-1【高】`commitCustomClosetData({ skipPush: true })` の `isDirty` 未設定 ＆ まとめ撮り一括登録の画像保存例外パス

- **根拠:**
  - [src/hooks/useClosetStore.tsx](../src/hooks/useClosetStore.tsx#L630-L680)（`triggerBackgroundPush` と `commitCustomClosetData`）
  - [src/hooks/useClosetStore.tsx](../src/hooks/useClosetStore.tsx#L1226-L1257)（`mergeDuplicateGarments`）
  - [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L708-L862)（`handleApplyBatchGarments`、特に L714・L761-763・L798・L814・L827）
- **原因:**
  1. `commitCustomClosetData` は `options?.skipPush === true` のとき `triggerBackgroundPush()` をスキップするが、`setDirtyFlag(true)` も `triggerBackgroundPush()` 内部にしかないため、`localStorage` へ `CUSTOM_DATA` を永続化済みなのに `SYNC_DIRTY` が `false` のままになる。
  2. `handleApplyBatchGarments` は L714 で `{ skipPush: true }` により先に服データを永続化した後、最大 3 着分の画像処理・IndexedDB 本保存（L762）・GAS 逐次アップロード（数秒〜十数秒）を実行し、L814 で初めて `triggerBackgroundPush()` を呼ぶ。
  3. さらに単一登録側は PR #62 で `saveImageBlob` 失敗時に `savePendingRetryImage` へ退避する保護を入れたが、まとめ撮り側の `await saveImageBlob(...)`（L762）と `await clearDraftImage()`（L827）は `try/catch` で保護されていない。
- **実際に起きる実害:**
  - **同期停滞と後続上書き消失:** まとめ撮りアップロード中や重複統合の GAS 画像削除待機中にアプリ切替・リロードした場合、または L762/L827 で例外が出た場合、`SYNC_DIRTY` が `false` のまま残る。`syncReconcile.ts` の LWW により直後の `pullFromGas()` 単体では巻き戻らないものの、UI 上は「同期済み（最新です）」と誤表示され、自動同期・手動「今すぐ同期」のいずれも `pushToGas()` を行わない。他端末へ永久に反映されず、別端末から更新が入って `serverUpd >= localUpd` になった瞬間にローカル未送信分が上書き消失する。
  - **まとめ撮り画像保存失敗時の復旧不能＆二重登録:** L762 の `saveImageBlob` が例外を投げると L853 の `catch` へ飛び、① `recordFailedDriveUploads`（L798）が未実行で先行着の失敗キューが消える、② 確認パネルと `jsonInput` が消されずエラー表示のまま残るため、ユーザーが再押下すると**既に L714 で登録済みの服が新連番で二重登録**される。
- **対応方針・コスト:**
  - 規模 **S〜M** / リスク **中**（同期・保存に触れるため**単独 PR** 必須）。
  - `commitCustomClosetData` は `skipPush: true` でも必ず `setDirtyFlag(true)` を実行し、`pushToGas()` のスケジューリングのみ抑止する。
  - `handleApplyBatchGarments` の `saveImageBlob` / `clearDraftImage` を `try/catch` 保護し、PR #62 の単一登録と同様に `PENDING_RETRY_<ID>` 退避＋`recordFailedDriveUploads`・`triggerBackgroundPush` の確実な実行へ統一、回帰テストを追加する。

---

### F-2【高】14 本の PR で新たに生まれたドキュメントドリフト（不変条件・構成・表記）

- **根拠（すべて実コード裏取り済み）:**
  1. **専用下書き DB の退避キー `PENDING_RETRY_<ID>` 欠落（PR #62 起因）:**
     - [docs/SPECIFICATION.md](./SPECIFICATION.md#L92), [L127](./SPECIFICATION.md#L127)、[.agents/skills/manage-wardrobe/SKILL.md](../.agents/skills/manage-wardrobe/SKILL.md#L22-L25)、[docs/FEATURE_MAP.md](./FEATURE_MAP.md#L53) は依然「`smart_closet_draft_db` は `CURRENT_DRAFT` 1 枠のみ」「再試行はドライブ送信失敗のみ」と記載。
     - 実態は [src/utils/imageStore.ts](../src/utils/imageStore.ts#L416-L495) にアイテム固有の退避キー `PENDING_RETRY_<ID>` があり、単一登録の IndexedDB 本保存失敗（`needsLocalSave: true`）も [FailedDriveUploadBanner.tsx](../src/components/FailedDriveUploadBanner.tsx#L21-L58) から復旧する。
  2. **GAS 画像操作の非 `.jpg` 一括退避ルール欠落（PR #72 起因）:**
     - [docs/SPECIFICATION.md](./SPECIFICATION.md#L277-L289)（§5）に画像エンドポイントおよび [gas/Code.gs](../gas/Code.gs#L1167-L1267) の `collectMatchingImageFiles`（`SUPPORTED_IMAGE_REGEX` 準拠で `.jpg/.jpeg/.png/.webp` 大文字小文字不問を一括 `setTrashed(true)`）の仕様記載がない。
  3. **分割後モジュール・子コンポーネント導線と表記のズレ（PR #65〜#71 起因）:**
     - [AGENTS.md](../AGENTS.md#L13-L24) の Layer Responsibilities に新設された `imageSyncService.ts`・`closetStoreHelpers.ts`・`useCopyFeedback.ts`・`fileReader.ts`・13 個の UI 子コンポーネント・`scripts/tests/` 単体実行コマンド・`test-gas-sync.mjs` が薄い互換ラッパーである旨、および共通部品 `GarmentSelectCard.tsx`（[.github/pull_request_template.md](../.github/pull_request_template.md#L14) も同様）が未記載。
     - [docs/SPECIFICATION.md](./SPECIFICATION.md#L261) が旧互換ファサード `closetDomain.ts` を参照したまま（実体は [src/utils/recommendations.ts](../src/utils/recommendations.ts#L131)）。
     - [docs/SPECIFICATION.md](./SPECIFICATION.md#L60) の実寸目安例が廃止済みの `📏 W 82 / 股下 72cm` のまま（PR #71 で [formatGarmentMeasurements](../src/utils/garmentColors.ts#L287-L314) に統一され実画面は `📏 ウエスト82cm / 股下72cm`）。
     - [docs/SPECIFICATION.md](./SPECIFICATION.md#L206), [L217-L229](./SPECIFICATION.md#L217-L229) に画像同期サービス抽出、`WardrobeRebuildModal` のダークテーマ統一・`alert()` 廃止・`isMerging` 中クローズ抑止、全モーダル共通 `role="dialog"` / `Escape`（入れ子 `FullscreenPhotoViewer` 抑止含む）規約が未記載。
     - [docs/FEATURE_MAP.md](./FEATURE_MAP.md#L83) が `useClosetStore` に `clearCustomClosetData` が残存と記載しているが、実態は Context アクション関数ではなく `SyncTombstones` の互換フィールドのみ。
- **実際に起きる実害:**
  - ①②の欠落は、次回ストレージ／GAS 改修時に `smart_closet_draft_db` 全消去による未保存写真消失や、`getFilesByName(id + '.jpg')` への先祖返り（非 `.jpg` 孤立バグ再発）を招く。
  - ③の導線ズレにより、AI エージェントが毎回の作業で親ファイル（749〜965 行）や互換ラッパーを余分に読む探索 1 往復＋トークン浪費と、既存共通部品の重複実装が起きる。
- **対応方針・コスト:**
  - 規模 **XS〜S** / リスク **極低**（docs-only 1 PR、ランタイム影響ゼロ。`FEATURE_MAP.md` §5–§6 の凍結記録は変更しない）。

---

### F-3【中〜高】単一登録確認パネル編集時の `jsonInput` 監視 `useEffect` 再発火（切り抜き拒否の無効化・警告消失・Canvas 負荷）

- **根拠:**
  - [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L352-L382)（特に L357-359, L361）
  - [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L385-L442)（3:4 プレビュー再生成）
  - [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L444-L460)（`handleSwitchCategory`, `handleUpdateDraftField`）
  - [src/components/GarmentDraftEditor.tsx](../src/components/GarmentDraftEditor.tsx#L158-L165)（`showCategorySwitchedNotice`）
- **原因:**
  - 確認パネルで項目を編集または種別切替すると `setJsonInput(JSON.stringify(...))` が呼ばれ、直後に `useEffect([jsonInput, mergedClosetData.items])` が再発火する。その内部で無条件に `setApplySmartCrop(true)`（L358）・`setIsCategorySwitched(false)`（L361）・新オブジェクト/配列参照での `setDraftCropBox` / `setDraftBatchGarments` を実行している。
- **実際に起きる実害:**
  1. **切り抜き拒否のサイレント無効化:** 切り抜き結果がおかしいと判断して「✂️ 自動切り抜きを適用」を外したあと、アイテム名・色・メモ・実寸・スコアを 1 箇所でも編集すると `applySmartCrop` が自動で `true` に戻り、意図しない切り抜き画像がそのまま IndexedDB と Google ドライブへ保存される。
  2. **種別変更警告の実質デッドコード化:** 単一確認パネルで「シャツ⇔パンツ」を切り替えても直後に `isCategorySwitched` が `false` へ上書きされるため、「⚠️ 種別を変更したため、相性リストは未設定（0件）になりました」の警告が一切表示されない。
  3. **入力ごとの Canvas 再エンコード:** 単一・まとめ撮りともにアイテム名やメモを 1 文字打つたびに 900×1200 JPEG の Canvas 再生成（まとめ撮りは最大 3 枚）が走り、Pixel 9a の入力体感悪化・バッテリー消費を招く。
- **対応方針・コスト:**
  - 規模 **XS** / リスク **低**（純 UI のみ）。インライン編集起因の `setJsonInput` を ref で識別し外部貼り付け時のみ再パース／リセットを行う＋プレビュー `useEffect` の依存を座標シリアライズ値へ変更する。

---

### F-4【中】まとめ撮り種別変更後の部分失敗リカバリ破損 ＆ Step 2 手動固定の不可視袖丈残留

- **根拠:**
  - まとめ撮り種別変更: [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L467-L474), [L816-L825](../src/components/AiSyncView.tsx#L816-L825)、[src/utils/closetValidation.ts](../src/utils/closetValidation.ts#L466-L480)
  - Step 2 手動固定: [src/components/PromptGenerationSection.tsx](../src/components/PromptGenerationSection.tsx#L45-L49), [L133-L166](../src/components/PromptGenerationSection.tsx#L133-L166), [L229-L252](../src/components/PromptGenerationSection.tsx#L229-L252)、[src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx#L685-L695)
- **原因と実際に起きる実害:**
  1. **まとめ撮り部分失敗で確認パネル消滅:** `handleSwitchBatchItemCategory` が単一登録用の `switchDraftItemCategory` の戻り値（`id`, `imageUrl` 付き）をそのまま配列要素へ格納している。まとめ撮りで 2 着を同カテゴリへ切替後、1 着が成功（例: `P16` 確定）・もう 1 着がバリデーション失敗して `remainingDrafts` に書き戻されると、`parseSyncInputJson` の既存 ID 衝突チェックに該当して `kind: 'invalid'` となり、**確認パネルごと消滅**して生 JSON から `"id"` を手動削除するまで再登録できなくなる。
  2. **Step 2 の不可視袖丈残留＆連続登録時未リセット:** `manualCategory === 'shirt'` でシャツ用袖丈（例: `'長袖・通年'`）を選択後に `'pants'` へ切り替えると、`manualSleeve` がクリアされず選択肢ボタンから消えるため、画面上は未選択に見えるのに解除不能のままパンツ用プロンプトに `- 季節・袖丈指定: "長袖・通年"` が混入する。また 1 着登録成功後に `optionalNote` はクリアされるが手動固定値（種別・名前・袖丈・羽織り）は残り、アコーディオンを閉じたまま 2 着目を登録すると前回の固定指示がそのまま混入する（PR 5-3a 以前からの既存挙動だが、分割により子コンポーネント内部状態となったため親からのリセット連携が必要）。
- **対応方針・コスト:**
  - 規模 **XS** / リスク **極低**（純 UI のみ、F-3 と同 PR に同梱可能）。`handleSwitchBatchItemCategory` で `id` / `imageUrl` を除外し、`manualCategory` 変更時の不整合袖丈クリア＋登録成功時リセットキーを追加する。

---

### F-5【中】`WardrobeRebuildModal` の `contactSheets` がモーダル閉鎖・モード切替・重複統合後に未クリア

- **根拠:**
  - [src/components/ManageView.tsx](../src/components/ManageView.tsx#L615-L619)（モーダル常時マウント）
  - [src/components/WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L73), [L112-L131](../src/components/WardrobeRebuildModal.tsx#L112-L131), [L188-L201](../src/components/WardrobeRebuildModal.tsx#L188-L201), [L253-L259](../src/components/WardrobeRebuildModal.tsx#L253-L259), [L298-L300](../src/components/WardrobeRebuildModal.tsx#L298-L300)
- **原因と実際に起きる実害:**
  - `WardrobeRebuildModal` は常時マウントのため `isOpen === false` でも状態が残るが、閉鎖時・モード切替時・重複統合成功時のいずれでも `contactSheets` が `[]` にリセットされていない（モード切替時は `mergeSuccessMessage` も未クリア）。
  - フル見直しでシート生成後に Step 1 で重複統合した場合や、モーダルを閉じて服を増減させたあと再開した場合、Step 2 に**削除済み ID を含む旧コンタクトシート画像**と旧枚数のプロンプトがそのまま残り、誤提出による ID 不一致エラー・やり直しを招く（1800×2400 画像データのメモリ残留も発生）。
- **対応方針・コスト:**
  - 規模 **XS** / リスク **極低**（数行追加、F-3・F-4 と同 PR に同梱可能）。閉鎖時・モード切替時・重複統合成功時に `setContactSheets([])` と `setMergeSuccessMessage(null)` を実行する。

---

### F-6【中（任意）】完了済み監査・計画ドキュメント 2 本の `docs/` 直下残存と呼び出し元ゼロ互換ファサードの整理

- **根拠:**
  - [CODEBASE_AUDIT_2026_12_10.md](./archive/CODEBASE_AUDIT_2026_12_10.md)（252 行 / 44.4 KB / リンク 260 件）と [REFACTORING_PLAN_2026_12.md](./archive/REFACTORING_PLAN_2026_12.md)（386 行 / 50.4 KB / リンク 129 件）：合計 **94.8 KB（ドキュメント総バイト数の 33.5%）**。旧構成への言及（`closetDomain.ts` 71 回、`test-gas-sync.mjs` 52 回等）と陳腐化した `#L` 行番号アンカー 277 件を含む。
  - [scripts/validate-closet.mjs](../scripts/validate-closet.mjs#L155-L171)（`collectDocFilesToVerify` が `docs` 直下の `.md` ファイルすべてを Broken Path Guard 対象にするため、これらが直下にある限り旧互換ファサードの削除が CI エラーになる）。
  - 旧互換ファサード `closetDomain.ts`（101 行・`src/`/`functions/`/`scripts/` からの import **0 件**）および旧テストラッパー `test-gas-sync.mjs`（24 行・`package.json`/CI からの参照 **0 件**）。
- **実際に起きる実害:**
  - AI が `git grep` でファイルや関数を探索するたびに旧監査・計画書 2 本の 95 KB 分の旧記述と `closetDomain.ts` の二重定義がヒットし、出力切り詰めや「どちらが正本か」の余計な確認トークンを継続的に消費する。
  - 完了バナーがないため、新規セッションの AI が未着手計画と誤認する恐れがある。
- **対応方針・コスト:**
  - 規模 **XS** / リスク **極低**。完了済み監査・計画書を `docs` 配下のアーカイブ用サブディレクトリへ移設して完了バナーを追記する（`validate-closet.mjs` は `docs` 直下のファイルのみ Broken Path Guard 対象とするためロックインが解消され、Secret Guard の再帰走査は維持される）。あわせて呼び出し元ゼロの `closetDomain.ts`（および手動実行の必要がなければ `test-gas-sync.mjs`）を削除し、[prompts-clipboard-validator.test.mjs](../scripts/tests/prompts-clipboard-validator.test.mjs#L413) のダミーパス参照のみ差し替える。
  - *※互換ファサード削除を急がない場合でも、完了済み監査・計画書のアーカイブ移設（＋完了バナー）だけは F-2 の docs-only PR 内で安全に実施できる。*

---

## 2. 対応不要と判断したもの（理由付き）

以下は今回すべて実コード・ドキュメントを確認したうえで、「理論上きれいになるだけ」「将来困るかもしれない程度」「これ以上触ると逆に悪化する」と判断し、対応対象から除外した領域である。

### 2.1 コード構造・ファイル分割（現状が最適点）

| 対象 | 現状規模 | 対応不要と判断した理由 |
| :--- | :--- | :--- |
| [src/hooks/useClosetStore.tsx](../src/hooks/useClosetStore.tsx) | 1,400 行 | 純粋コミット／永続化ヘルパー（[closetStoreHelpers.ts](../src/hooks/closetStoreHelpers.ts)）と LWW 調停（[syncReconcile.ts](../src/utils/syncReconcile.ts)）は分離済み。残りは 6 本の `Ref` を共有する同期本体であり、これ以上分割すると最重要境界（境界 D）の追跡コストと回帰リスクが逆に増える。 |
| [gas/Code.gs](../gas/Code.gs) | 1,334 行 | アプリ内ワンクリックコピー（`?raw` import）と GAS 単一ファイル運用の正本。変更のたびに本番再デプロイ（P7）が必須になるため分割の ROI は明確にマイナス。PR 5-4 の `collectMatchingImageFiles` 含めコード品質に問題なし。 |
| [src/utils/prompts.ts](../src/utils/prompts.ts) | 985 行 | 容量の主因は日本語プロンプト本文であり複雑性ではない。5 プロンプト共通のスタイリング原則・A4 基準を 1 ファイルで SSOT 管理しており、分割すると語彙変更時の同期漏れを招く。 |
| [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx) | 965 行 | PR 5-3a で 2,662 行→965 行（-63.7%）へ縮小済み。JSX は約 100 行で 5 セクションのオーケストレーターに純化済み。状態ハンドラの別フック化は総コード量を減らさず 2 ファイル往復を増やすだけ。 |
| [src/components/GasSyncModal.tsx](../src/components/GasSyncModal.tsx) | 856 行 | 画像同期ロジック（408 行）を [imageSyncService.ts](../src/utils/imageSyncService.ts) へ抽出済み。残りは折りたたみ UI と手順 JSX が中心で、追加分割は props バケツリレーを増やすのみ。 |
| 中規模 UI 群（`TodayView`, `MatrixView`, `WardrobeRebuildModal`, `ManageView`, `GarmentDraftEditor`） | 各 570〜749 行 | いずれも 800 行未満（1 回の読み込みで完結）のスイートスポットに収まっている。 |
| テスト群（[scripts/tests/](../scripts/tests) 配下 9 ファイル） | 最大 1,526 行（計 7,920 行） | 7,668 行モノリスから領域別に分割済み、UI 文字列テスト 0 件。行数の大半はフィクスチャデータであり、さらなる細分化はテスト探索とモック重複を増やす。 |

### 2.2 軽微なコード・UX 差異（実害が極小のため単独対応不要）

- **[RebuildPromptInputStep.tsx](../src/components/RebuildPromptInputStep.tsx#L185-L207) のコピー失敗時テキスト:** 失敗時は赤背景に変わるがラベルが「プロンプトをコピー」のまま。機能破綻はなく、実害極小（他修正のついでがあれば直す程度で十分）。
- **[useClosetStore.tsx](../src/hooks/useClosetStore.tsx#L1302-L1312)（`updateGasConfig` 内の `setSyncStatus` 呼び出し）:** React StrictMode の観点では綺麗ではないが、実運用上の破損は起きていない。
- **[useClosetStore.tsx](../src/hooks/useClosetStore.tsx#L54-L60) `getTodayString()` と [recommendations.ts](../src/utils/recommendations.ts#L313) `getTodayDateString()` の 6 行重複:** 挙動同一で保守コストゼロ。
- **[AiSyncView.tsx](../src/components/AiSyncView.tsx#L570), [L621](../src/components/AiSyncView.tsx#L621) のドライブアップロード後 `modifiedTime` の IndexedDB meta 未反映:** 次回同期時にアップロード元端末で 1 回だけ再取得が走る程度で、データ損失や表示崩れは起きない。
- **[GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L140) 等の数秒トースト用 `setTimeout` 未クリーンアップ:** `AppShell` に常時マウントされており、アンマウント起点の実害なし。
- **[WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L538-L586) の `isMerging` 中の Step 2 タブクリック可能:** 閉じる操作・モード切替は既に抑止済みであり、数秒間の統合中に別ステップタブを押す極端な操作のみ（F-5 修正時に `disabled={isMerging}` を 1 行足す程度で十分）。
- **[WeatherWidget.tsx](../src/components/WeatherWidget.tsx#L109) の位置情報失敗時 `alert()`:** 発生頻度が極めて低く、ドキュメント上の禁止制約もない。
- **[TravelPlannerView.tsx](../src/components/TravelPlannerView.tsx#L73-L77) の現役パンツ 1 本時のキー重複 / [TodayView.tsx](../src/components/TodayView.tsx) 起動直後 300ms 天気取得競合:** 発生条件が極端で実害軽微。
- **[scripts/validate-closet.mjs](../scripts/validate-closet.mjs#L22-L36) の 13 色配列二重定義 / [bootstrap-config.test.mjs](../scripts/tests/bootstrap-config.test.mjs#L563-L609)（TC 14）のインライン再実装:** 素の Node 実行速度と独立性を保つメリットがあり、実害なし。

### 2.3 ドキュメント・運用上の対応不要領域

- **[docs/OPERATIONS.md](./OPERATIONS.md) / [docs/STYLING_RULES.md](./STYLING_RULES.md) / [README.md](../README.md):** 全文を現行実装（`bootstrap-config.ts`, `gas/Code.gs`, `garmentColors.ts`, `prompts.ts`, `package.json`, `clasp` 運用）と突合した結果、実害のあるドリフトはゼロ。
- **[docs/FEATURE_MAP.md](./FEATURE_MAP.md#L168-L245)（§5–§6）および [docs/OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md):** 凍結された完了フェーズ記録および設計決定アーカイブであり、書き換え対象外。
- **[docs/SPECIFICATION.md](./SPECIFICATION.md#L79)（「利用可能なシャツがありません」vs 実装「利用可能なトップスがありません」）および [L190](./SPECIFICATION.md#L190)（バックアップ `wearHistory` 日付重複排除の詳細）:** 仕様矛盾や誤操作を招く実害がない（F-2 の修正ついでに整える程度で十分）。
- **ツール・CI 設定（`package.json`, `tsconfig.json`, `scripts/ts-loader.mjs`, `.github/workflows/ci.yml`）および実コードのその他モジュール（`wardrobeRebuild.ts` 保護ロック、`syncReconcile.ts`、`ItemImage.tsx`、`TodayView` 系の入れ子 `Escape` 抑止と 44px タップ領域、`functions/api/bootstrap-config.ts`）:** 不具合・リグレッションなし。

---

## 3. オーナー判断向けの進め方オプション

今回の監査で「今すぐ大規模に手を入れるべきもの」は **存在しません**。実害ベースで以下の 3 オプションから選択できます：

- **オプション A（最小・高優先度のみ：計 2 PR）**
  1. **PR-A（単独・境界 D）:** `F-1`（`commitCustomClosetData` の `isDirty` 保証＋まとめ撮り画像保存例外の安全化・回帰テスト）
  2. **PR-B（docs-only・境界 A）:** `F-2`（14 PR 後の不変条件・構成・表記のドキュメント同期）
- **オプション B（実害バグ＋仕上げ完了：計 3 PR）**
  1. **PR-A（単独・境界 D）:** `F-1`
  2. **PR-B（純 UI・境界 E）:** `F-3`＋`F-4`＋`F-5`（登録確認パネル・手動固定・全体見直しシートクリアのバグ修正）
  3. **PR-C（整理・境界 A/B）:** `F-2`＋`F-6`（ドキュメント同期＋完了済み監査/計画書のアーカイブ移設＋呼び出し元ゼロ互換ファサード整理）
- **オプション C（何もしない／運用回避のみ）**
  - 日常の朝モード（1 秒即決）や通常同期には直接支障がないため、改修を凍結する判断も成立する。その場合は「まとめ撮り登録の通信完了前にアプリを閉じない」「単一登録で自動切り抜きを外した後に他項目を編集した場合は、適用前に切り抜きチェックを再確認する」点だけ運用上留意する。
