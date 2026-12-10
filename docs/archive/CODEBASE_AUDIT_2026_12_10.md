# Smart Closet コードベース全体監査レポート（2026-12-10）

> [!NOTE]
> **【完了済みアーカイブ】** 本監査レポートの対応項目（Step 1〜5 / 全 14 PR: PR #59〜#72）および GAS `@9` 再デプロイはすべて完了済みです。最新の状態は [README.md](../../README.md) および [CODEBASE_AUDIT_2026_12_11.md](../CODEBASE_AUDIT_2026_12_11.md) を参照してください。

- **監査対象:** `origin/main`（コミット `7976f82` / PR #56 マージ時点、総計 42 ファイル・約 29,340 行）
- **監査基準日:** 2026-12-10
- **前回監査からの差分範囲:** 2026-11-05 全体監査（Opus 5.5・指摘 36 件、適用済）以降の全変更（PR #46–#47 朝のおすすめ改修、PR #48 運用ドキュメント整備、PR #49 `/api/bootstrap-config` Access JWT RS256 検証、PR #50 バックアップ履歴・奥様 NG 統合および復元 Tombstone、PR #51–#52 羽織り 3 ステップ UX ＆ 相性表常時表示、PR #53 トップス・羽織り写真全画面拡大、PR #54–#55 買い足し相談プロンプト改修＆アーカイブ除外、PR #56 `AGENTS.md` モデル名更新）
- **ベースライン検証:** `npm run check` exit code `0`（`validate-data` 約 0.3 秒 / `test-sync` 約 1.2 秒 / `build` 約 1.8 秒、本番バンドル `index-*.js` 553.53 kB・gzip 157.54 kB）
- **本 PR の位置づけ:** 監査結果のみを記録する docs-only レポート（コードおよび既存仕様書は未変更）。本当に優先度の高い指摘のみを厳選し、「ここまでやらなくてよい」領域も明示する。

---

## 0. エグゼクティブサマリ

全体として、**セキュリティ・同期エンジン・共有 UI 部品の品質は高い**。PR #49 の Access JWT 検証（[bootstrap-config.ts](../functions/api/bootstrap-config.ts)）、LWW＋Tombstone 調停（[syncReconcile.ts](../src/utils/syncReconcile.ts)）、IndexedDB 永続化・下書き分離（[imageStore.ts](../src/utils/imageStore.ts)）、Phase 3 共有部品群（[FilterPillBar.tsx](../src/components/FilterPillBar.tsx)・[GarmentActionButtons.tsx](../src/components/GarmentActionButtons.tsx)・[FullscreenPhotoViewer.tsx](../src/components/FullscreenPhotoViewer.tsx)・[OuterwearPickerModal.tsx](../src/components/OuterwearPickerModal.tsx)）は健全であり、大規模な作り直しは不要である。

一方で、監査の 3 観点にまたがる**最重要の構造ボトルネック**と**実害を伴う退行・矛盾**が明確に浮かび上がった：

1. **最大の根本原因（観点 1 ＆ 観点 3）:** [test-gas-sync.mjs](../scripts/test-gas-sync.mjs) が `ts.transpileModule` → `data:text/javascript;base64,...` で TypeScript を単一ファイル単位ロードしているため、テスト対象モジュールが相対 `import` を持てない。この制約が [closetDomain.ts](../src/utils/closetDomain.ts)（4,401 行）と [test-gas-sync.mjs](../scripts/test-gas-sync.mjs)（7,668 行）の**2 大モノリス化**、循環バレル化（[closet.ts](../src/types/closet.ts)）、重複実装、および毎 PR の AI 読み込みトークン増幅を引き起こしている。
2. **UI 最大の保守負債（観点 1 ＆ 観点 3）:** [AiSyncView.tsx](../src/components/AiSyncView.tsx)（2,662 行・`useState` 31 個）が UI 全体の 27.3% を占め、プロンプト 2 種（約 205 行）の直書き・単一/まとめ撮りフォーム約 887 行の重複・単一登録時のドライブ失敗リカバリ漏れを抱えている。
3. **すぐ潰すべき実害バグ・ガード穴（観点 1）:** (a) フル見直し「全項目を選択」で確定色の保護ロックが破られる、(b) 朝モード上下詳細モーダルで NG バッジ・理由が未表示、(c) `ItemImage` でアイテム切替時に `fallbackError` がリセットされない、(d) `tsconfig.json` が `functions/` を型チェック対象に含めていない、(e) Tailwind CSS v3 に未定義のクラス 26 箇所（特にサムネイル高さ `h-18`/`h-13`/`h-22`）が無視されている。
4. **運用事故につながるドキュメント矛盾（観点 2）:** PR #50 でバックアップ JSON が「未マージの `items`＋個人の `wearHistory`/`wifeNgPairs`」へ変わったにもかかわらず、[AGENTS.md](../AGENTS.md)・[STYLING_RULES.md](./STYLING_RULES.md)・[README.md](../README.md) が旧仕様のまま残っている（[README.md](../README.md) の手順どおり実行すると個人着用履歴を公開 Git の `closet.json` に上書き混入させる恐れがある）。また [README.md](../README.md) のドライブフォルダ ID 入力手順は現行 UI（表示専用）で実行不能になっている。

### ファイル規模の偏り（上位 7 ファイルで全体の 62.1%）

| ファイル | 行数 | 全体比 | 状態サマリ |
| :--- | ---: | ---: | :--- |
| [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs) | 7,668 | 26.1% | 単一スクリプト・`data:` URL ロード制約・旧 UI 文字列テスト 96 箇所残存 |
| [src/utils/closetDomain.ts](../src/utils/closetDomain.ts) | 4,401 | 15.0% | 14 責務・86 エクスポート混在（テスト制約により分割不能だった） |
| [src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx) | 2,662 | 9.1% | `useState` 31 個・プロンプト直書き 205 行・単一/まとめ撮り二重実装 |
| [src/hooks/useClosetStore.tsx](../src/hooks/useClosetStore.tsx) | 1,476 | 5.0% | 同期/保存処理の重複・一部経路での Tombstone 解除漏れ・依存配列起因の再発火 |
| [src/components/TodayView.tsx](../src/components/TodayView.tsx) | 1,383 | 4.7% | 左右ペイン＋ペア詳細モーダル同居・ペア詳細 NG 表示欠落 |
| [src/components/WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx) | 1,370 | 4.7% | 3 ステップ同居・アプリ唯一のライトテーマ・誤字 1 箇所 |
| [src/components/GasSyncModal.tsx](../src/components/GasSyncModal.tsx) | 1,064 | 3.6% | 画像同期ロジック約 300 行と `localStorage` 直接操作をモーダルに内包 |

*(規模感の目安: **XS** = 10〜30 行・数十分 / **S** = 〜150 行・1 PR で完結 / **M** = 数百行・設計整理を伴う 1 PR / **L** = 複数ファイル横断・段階的 2 PR 推奨)*

---

## 1. リファクタリング対象（本当に重要なもののみ）

### R-1【最優先・根本原因】テストランナーの `data:` URL 制約解消と 2 大モノリス分割

- **根拠:**
  - [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs#L12-L109) および [L1723-L1729](../scripts/test-gas-sync.mjs#L1723-L1729): `ts.transpileModule()` の出力を `import('data:text/javascript;base64,...')` で実行しているため、テスト対象の `.ts` ファイルが相対パスのランタイム `import` を書けない（型消去される `import type` のみ動作）。
  - この制約が以下の連鎖的な負債を生んでいる：
    1. [src/utils/closetDomain.ts](../src/utils/closetDomain.ts) が **4,401 行・168 KB・14 責務**（色パレット／寸法・切り抜き／スキーマ検証・バックアップ／推薦・朝トップス選定／単一追加・統計／アイテム変更／まとめ撮り／ドライブ再試行／買い足しプロンプト／クリップボード／重複統合／全体見直しプロンプト＆差分適用／フィルター定義／ギャラリー＆羽織り補助）へ肥大化。内部でも着用回数集計（[L2635-L2646](../src/utils/closetDomain.ts#L2635-L2646) vs [L4212-L4226](../src/utils/closetDomain.ts#L4212-L4226)）と寸法フォーマット（[L2658-L2676](../src/utils/closetDomain.ts#L2658-L2676) vs [L322-L347](../src/utils/closetDomain.ts#L322-L347)）が重複。
    2. [src/utils/imageProcessor.ts](../src/utils/imageProcessor.ts#L10-L46) の `normalizeCropBoxInternal` が [src/utils/closetDomain.ts](../src/utils/closetDomain.ts#L353-L390) の `normalizeCropBox` を 37 行丸ごとコピー。
    3. [src/types/closet.ts](../src/types/closet.ts#L390-L500) が純粋な型ファイルであるはずなのに `../utils/closetDomain` から型 17 件＋ランタイム関数・定数 23 件を逆流再エクスポートする循環バレルになっている（一方 [closetDomain.ts](../src/utils/closetDomain.ts#L1-L31) は `../types/closet` を参照）。コンポーネント側も `../types/closet` と `../utils/closetDomain` の両経路から関数を混在 import している。
    4. 13 色パレット定義が [closet.ts](../src/types/closet.ts#L8-L22)・[closetDomain.ts](../src/utils/closetDomain.ts#L37-L51)・[validate-closet.mjs](../scripts/validate-closet.mjs#L22-L36) の 3 箇所に分散。
- **改善の方向性:**
  - Node 20 標準の `node --test` と、既に `vite` の推移依存として入っている `esbuild`（または最小限の TS ローダー）で相対 `import` を解決できるようにし、[test-gas-sync.mjs](../scripts/test-gas-sync.mjs) を責務別テストファイルへ分割する。
  - その上で [closetDomain.ts](../src/utils/closetDomain.ts) を 6〜7 モジュール（例: 色・寸法、検証・バックアップ、推薦・朝モード、追加・編集、重複統合、全体見直し、プロンプト、フィルター定義）へ分割し、[types/closet.ts](../src/types/closet.ts) からランタイム再エクスポートを外す。
- **直す場合のリスクと規模感:**
  - **規模感:** **M〜L**（PR 1: テストランナー刷新＋テスト分割 [M]、PR 2: `closetDomain.ts` 分割＋循環バレル解消 [M〜L] の 2 段階を推奨）。
  - **リスク:** **低〜中**。純粋関数の配置整理であり実行時仕様を変えない。既存アサーション全移行＋ `npm run check` で等価性を機械検証できる。

---

### R-2【高】`AiSyncView.tsx` の肥大化（2,662 行）・プロンプト 5 箇所重複・単一登録ドライブ失敗リカバリ漏れ

- **根拠:**
  - **プロンプト 5 箇所分散とコンポーネント内直書き:** [AiSyncView.tsx](../src/components/AiSyncView.tsx#L549-L819) の `handleCopyPromptAndData` に単一登録用（[L713-L815](../src/components/AiSyncView.tsx#L713-L815)）とまとめ撮り用（[L584-L685](../src/components/AiSyncView.tsx#L584-L685)）の計約 205 行のプロンプトが直書きされている。[closetDomain.ts](../src/utils/closetDomain.ts) 側の 3 プロンプト（[L2618](../src/utils/closetDomain.ts#L2618), [L3271](../src/utils/closetDomain.ts#L3271), [L3358](../src/utils/closetDomain.ts#L3358)）と合わせてスタイリング原則・A4 実寸定義が 5 箇所に手書き複製され、既に内容がズレている（単一登録 [L767-L772](../src/components/AiSyncView.tsx#L767-L772) には初期 24 着固有 ID `S1/P1/...` がハードコード残存、[L637](../src/components/AiSyncView.tsx#L637)・[L769](../src/components/AiSyncView.tsx#L769) では `ベージュ`/`白` の淡色膨張ルールが欠落）。また React ハンドラ内に閉じているため単体テスト不能。
  - **フォームとバナーの約 887 行重複:** 単一確認パネル（[L1623-L2005](../src/components/AiSyncView.tsx#L1623-L2005), 383 行）とまとめ撮り確認カード（[L2046-L2487](../src/components/AiSyncView.tsx#L2046-L2487), 442 行）で 9 種の入力 UI が重複し、ドライブ再試行バナー（[L1320-L1350](../src/components/AiSyncView.tsx#L1320-L1350) と [L2514-L2544](../src/components/AiSyncView.tsx#L2514-L2544)）も完全コピー。重複ゆえの片側修正漏れが既に起きている（単一側スライダー [L1938-L1968](../src/components/AiSyncView.tsx#L1938-L1968) に `min-h-[44px]` が欠落、まとめ撮り側 [L2431](../src/components/AiSyncView.tsx#L2431)・[L2450](../src/components/AiSyncView.tsx#L2450) には付与済）。
  - **実害バグ（単一登録のドライブ送信失敗リカバリ漏れ）:** まとめ撮り（[L1044-L1076](../src/components/AiSyncView.tsx#L1044-L1076)）は送信失敗を `failedDriveUploads`（`smart_closet_failed_drive_uploads`）へ永続化して再試行バナーを出すが、単一登録（[L895-L922](../src/components/AiSyncView.tsx#L895-L922)）は `clearDraftImage()` を先に呼んだ上で `uploadImageToGas(...).then(...)` を `.catch()` なし fire-and-forget 実行し、失敗時も `failedDriveUploads` に保存しない。[SPECIFICATION.md](./SPECIFICATION.md#L127) の「送信失敗時の未完了再試行」が単一登録で欠落している。
  - **付随する軽微バグ:** 手動固定アコーディオンの季節・袖丈プリセット（[L1513-L1516](../src/components/AiSyncView.tsx#L1513-L1516)）が `manualCategory === 'auto'`（初期状態）のときパンツ用プリセットを表示してしまう／奥様 NG 件数バナー（[L1545](../src/components/AiSyncView.tsx#L1545), [L2624](../src/components/AiSyncView.tsx#L2624)）が PR #55 以降も片付けた服を含む `wifeNgPairs.length` を表示している。
- **直す場合のリスクと規模感:**
  - **規模感:** **M〜L**（PR A: プロンプト純粋関数抽出＆共通化＋単一登録ドライブ失敗リカバリ統一 [S〜M]、PR B: 共通フォーム `<GarmentDraftEditor />`・再試行バナー・買い足し相談セクションの分割 [M]）。
  - **リスク:** **中**。下書き復元・画像 3:4 正規化・ドライブ送信の非同期処理を含むため、Pixel 9a 実機で単一/まとめ撮り双方の通電確認が必要。

---

### R-3【高】`useClosetStore.tsx`（1,476 行）の同期・保存重複と Tombstone 解除漏れ・Effect 再発火

- **根拠:**
  - **カスタムデータ保存の 7 箇所コピペによる Tombstone 解除漏れ:** `archiveItem`（[L989-L1018](../src/hooks/useClosetStore.tsx#L989-L1018)）・`unarchiveItem`（[L1020-L1049](../src/hooks/useClosetStore.tsx#L1020-L1049)）・`importCustomData`（[L1130-L1211](../src/hooks/useClosetStore.tsx#L1130-L1211)）・`importBatchGarments`（[L1240-L1265](../src/hooks/useClosetStore.tsx#L1240-L1265)）は単調増加 `updatedAt` 計算と `clearCustomClosetData` / `customClosetDataClearedAt` の解除を行っているが、`toggleShirtOuterwear`（[L865-L881](../src/hooks/useClosetStore.tsx#L865-L881)）・`mergeDuplicateGarments`（[L1276-L1341](../src/hooks/useClosetStore.tsx#L1276-L1341)）・`applyWardrobeRebuild`（[L1343-L1380](../src/hooks/useClosetStore.tsx#L1343-L1380)）の 3 経路では墓標を解除していない（後 2 者は `updatedAt` も生 `Date.now()` を使用）。
  - **`pushToGas` と `pullFromGas` の 45 行完全重複:** [L463-L507](../src/hooks/useClosetStore.tsx#L463-L507) と [L592-L636](../src/hooks/useClosetStore.tsx#L592-L636) で `ReconcileResult` の React State / `stateRef` / `localStorage` / `gasConfig` / `syncStatus` 反映が丸ごと重複。
  - **依存配列 `[itemNamesMap]` 起因のコールバック再生成＆自動同期 Effect 再発火:** `pushToGas`（[L525](../src/hooks/useClosetStore.tsx#L525)）が `stateRef.current` ではなく `[itemNamesMap]`（[L304-L310](../src/hooks/useClosetStore.tsx#L304-L310)）に依存しているため、`closetData` を 1 回更新するたびに `pushToGas` → `pullFromGas` → `triggerBackgroundPush` → 全アクション関数が作り直され、自動同期 `useEffect`（[L729-L775](../src/hooks/useClosetStore.tsx#L729-L775)）がイベントリスナー再登録＋再実行される。`stateRef.current.closetData.items` から関数内で生成すれば依存配列 `[]` で完全に安定化できる。
  - **自己打ち消し `localStorage.removeItem`:** [L485](../src/hooks/useClosetStore.tsx#L485) と [L614](../src/hooks/useClosetStore.tsx#L614) で空墓標キーを削除しても、直後の `useEffect`（[L268-L270](../src/hooks/useClosetStore.tsx#L268-L270)）が無条件に `localStorage.setItem` で再作成している。
- **直す場合のリスクと規模感:**
  - **規模感:** **M**（`commitCustomClosetData` と `applyReconcileResult` の 2 ヘルパー抽出＋依存整理）。
  - **リスク:** **中〜高**。全画面と 2 端末 LWW 同期の心臓部であるため、同期テスト拡充と Pixel 9a ⇔ Mac mini 実機確認が必須。

---

### R-4【高・即効】個別 PR で小さく潰せる実害バグ・品質ガード穴（4 件）

| # | 内容 | 根拠（ファイル・行） | 規模感 | リスク |
| :-: | :--- | :--- | :---: | :---: |
| 1 | **フル見直し「全項目を選択」で確定色の保護ロックが破られる**（`measurements` には `!d.isMeasurementsProtected` があるが `color` に `!d.isColorProtected` が欠落。[SPECIFICATION.md](./SPECIFICATION.md#L183) / [FEATURE_MAP.md](./FEATURE_MAP.md#L157) 違反） | [closetDomain.ts](../src/utils/closetDomain.ts#L3927-L3936), [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L1096) | **XS** | **低** |
| 2 | **朝モード上下詳細モーダルに NG バッジ・NG 理由が表示されない**（NG リストから開いても通常ペアと同じ見た目。[SPECIFICATION.md](./SPECIFICATION.md#L75) からの退行） | [TodayView.tsx](../src/components/TodayView.tsx#L1108-L1113), [L1190-L1353](../src/components/TodayView.tsx#L1190-L1353) | **XS** | **低** |
| 3 | **`ItemImage` で `item.id` 切替時に `fallbackError` がリセットされない**（`FullscreenPhotoViewer` が `key` なしで再利用するため、一度フォールバック失敗するとスワイプ先の他アイテムでもフォールバックが壊れたままになる） | [ItemImage.tsx](../src/components/ItemImage.tsx#L55), [L61-L88](../src/components/ItemImage.tsx#L61-L88), [FullscreenPhotoViewer.tsx](../src/components/FullscreenPhotoViewer.tsx#L220) | **XS** | **低** |
| 4 | **`tsconfig.json` が `functions/` を型チェックしていない**（PR #49 の Access JWT 検証 [bootstrap-config.ts](../functions/api/bootstrap-config.ts) 398 行が `npm run build` / `npm run check` の型検査から完全に抜けている） | [tsconfig.json](../tsconfig.json#L19), [test-gas-sync.mjs](../scripts/test-gas-sync.mjs#L1724) | **XS** | **低** |

---

### R-5【中】無効 Tailwind クラス掃除 ＆ モーダル・同期 UI の段階的整理

- **根拠:**
  - **Tailwind CSS v3 未定義クラス 26 箇所（10 ファイル）:** [tailwind.config.js](../tailwind.config.js#L5-L18) に未定義のためビルド時に無音で無視されている。
    - `h-18` / `h-13` / `h-22`（5 箇所・実害あり：意図した 3:4 サムネイル高さが効かない）: [ManageView.tsx](../src/components/ManageView.tsx#L253), [L335](../src/components/ManageView.tsx#L335), [L385](../src/components/ManageView.tsx#L385), [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L683), [AiSyncView.tsx](../src/components/AiSyncView.tsx#L2292)
    - `animate-fade-in`（9 箇所）: [FullscreenPhotoViewer.tsx](../src/components/FullscreenPhotoViewer.tsx#L131), [GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L538), [HistoryModal.tsx](../src/components/HistoryModal.tsx#L22), [ManageView.tsx](../src/components/ManageView.tsx#L520), [MatrixView.tsx](../src/components/MatrixView.tsx#L364), [L455](../src/components/MatrixView.tsx#L455), [L616](../src/components/MatrixView.tsx#L616), [OuterwearPickerModal.tsx](../src/components/OuterwearPickerModal.tsx#L57), [TodayView.tsx](../src/components/TodayView.tsx#L1191)
    - `py-0.2`（9 箇所）: [App.tsx](../src/App.tsx#L47), [ManageView.tsx](../src/components/ManageView.tsx#L269), [L345](../src/components/ManageView.tsx#L345), [MatrixView.tsx](../src/components/MatrixView.tsx#L391), [L571](../src/components/MatrixView.tsx#L571), [TodayView.tsx](../src/components/TodayView.tsx#L449), [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L540), [L1173](../src/components/WardrobeRebuildModal.tsx#L1173), [L1239](../src/components/WardrobeRebuildModal.tsx#L1239)
    - `bg-slate-850` / `hover:bg-slate-850` / `hover:bg-slate-750`（3 箇所）: [MatrixView.tsx](../src/components/MatrixView.tsx#L442), [AiSyncView.tsx](../src/components/AiSyncView.tsx#L1840), [FilterPillBar.tsx](../src/components/FilterPillBar.tsx#L32)
  - **`GasSyncModal.tsx`（1,064 行）への画像同期エンジン混在:** [L111-L153](../src/components/GasSyncModal.tsx#L111-L153)（`refreshPhotoStatus`）および [L203-L458](../src/components/GasSyncModal.tsx#L203-L458)（`handleSyncImages` / `handleUnifiedSync`、計約 300 行）のネットワーク・IndexedDB 制御がモーダルに直書きされ、生の `localStorage` キー（`smart_closet_valid_photo_ids` / `smart_closet_sync_dirty` / `smart_closet_gas_config` at [L133](../src/components/GasSyncModal.tsx#L133), [L343](../src/components/GasSyncModal.tsx#L343), [L393](../src/components/GasSyncModal.tsx#L393), [L420](../src/components/GasSyncModal.tsx#L420), [L467](../src/components/GasSyncModal.tsx#L467), [L534](../src/components/GasSyncModal.tsx#L534)）を `useClosetStore` をバイパスして操作している。
  - **段階的整理の候補（急がないが機能改修のついでに有効）:**
    - [TodayView.tsx](../src/components/TodayView.tsx)（1,383 行）のペア詳細モーダル（[L1190-L1353](../src/components/TodayView.tsx#L1190-L1353)）分離と、PR #53 で重複した拡大アイコン付きカード（[TodayView.tsx](../src/components/TodayView.tsx#L383-L462) vs [OuterwearPickerModal.tsx](../src/components/OuterwearPickerModal.tsx#L186-L245)）および寸法フォーマッタ（[TodayView.tsx](../src/components/TodayView.tsx#L34-L56) vs [closetDomain.ts](../src/utils/closetDomain.ts#L322-L347)）の共通化。
    - [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx)（1,370 行）の Step 1〜3 分割・ダークテーマ統一・誤字修正（[L407](../src/components/WardrobeRebuildModal.tsx#L407) `適応に失敗` → `適用に失敗`）。
    - コピー通知用タイマー（4 コンポーネントに重複し [ManageView.tsx](../src/components/ManageView.tsx#L99)・[GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L176)・[WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx#L291) でアンマウント時未クリーンアップ）の小さな `useCopyFeedback` フック化、および [HistoryModal.tsx](../src/components/HistoryModal.tsx#L22)・[GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L538)・[TodayView.tsx](../src/components/TodayView.tsx#L1191)・[MatrixView.tsx](../src/components/MatrixView.tsx#L610) のモーダル `role="dialog"` / `Escape` 閉じ統一。
    - [closetDomain.ts](../src/utils/closetDomain.ts#L671)（PR #50）のバックアップ着用履歴重複排除キー（現在 `id` 基準だが [gas/Code.gs](../gas/Code.gs#L429) と [syncReconcile.ts](../src/utils/syncReconcile.ts#L221) は `date` 基準で 1 日 1 件）。
    - [gas/Code.gs](../gas/Code.gs#L1123), [L1133](../gas/Code.gs#L1133), [L1195-L1197](../gas/Code.gs#L1195-L1197): `scanImageFolder`（[L791](../gas/Code.gs#L791)）は `.jpg/.jpeg/.png/.webp` 大文字小文字無視だが、アップロード上書き・削除は `.jpg` 固定のため非 `.jpg` ファイルがドライブに孤立し得る（※修正時は GAS 再デプロイが必要）。
- **直す場合のリスクと規模感:**
  - **規模感:** 無効 Tailwind 掃除は **S（低リスク）**。`GasSyncModal` 画像同期抽出は **M（中リスク）**。`TodayView` / `WardrobeRebuildModal` 分割は **M（低〜中リスク、機能変更と同時実施を推奨）**。

---

## 2. ドキュメントと実装のドリフト

### D-1【重大・運用事故リスク】バックアップ JSON の奥様 NG マージ仕様と Git `closet.json` 上書き手順の矛盾

- **根拠:**
  - [AGENTS.md](../AGENTS.md#L40): *"Runtime wife NG pairs (`smart_closet_wife_ng`) must be merged into exported `closet.json` so that offline/backup data always preserves user decisions."*
  - [docs/STYLING_RULES.md](./STYLING_RULES.md#L58): *"次回 JSON エクスポート時に `ngIds` へマージされる。"*
  - [README.md](../README.md#L47): *"「管理」タブの「💾 データバックアップ」アコーディオンから［JSON保存］でダウンロードし、リポジトリの `src/data/closet.json` に上書きしてコミット＆プッシュする。"*
  - **現行実装（PR #50 `ce505dc`）:** [closetDomain.ts](../src/utils/closetDomain.ts#L605-L617)（`buildClosetBackupData`）および [ManageView.tsx](../src/components/ManageView.tsx#L74-L89) は、奥様 NG 解除不能を防ぐために **未マージの `items`** と **独立した `wearHistory`・`wifeNgPairs`** を含む `ClosetBackupData` を出力する（[SPECIFICATION.md](./SPECIFICATION.md#L188) と [OPERATIONS.md](./OPERATIONS.md#L231) は更新済）。
- **実害:** [README.md](../README.md#L47) の手順どおりに実行すると、**個人の着用履歴日付や奥様 NG コメントが公開 Git リポジトリの `src/data/closet.json` に混入する**（`validate-closet.mjs` はトップレベル余剰キーを弾かない）。また AI エージェントが [AGENTS.md](../AGENTS.md#L40) を信じてマージ仕様へ先祖返りさせる危険がある。
- **直す場合のリスクと規模感:** **規模感: S / リスク: 低**（[AGENTS.md](../AGENTS.md)・[STYLING_RULES.md](./STYLING_RULES.md)・[README.md](../README.md) の 3 箇所を PR #50 仕様に整合させ、Git 正本 `src/data/closet.json` 反映時は `items` のみ反映する旨を明記）。

---

### D-2【高・実行不能手順】`README.md` の Google ドライブフォルダ ID 設定手順が現行 UI と矛盾

- **根拠:**
  - [README.md](../README.md#L145): クラウド同期モーダルの「Google ドライブ画像同期」欄の「ドライブフォルダ ID」に貼り付けて保存すると案内。
  - **現行実装:** [GasSyncModal.tsx](../src/components/GasSyncModal.tsx#L888-L900) は `readOnly` の表示専用フィールド（[SPECIFICATION.md](./SPECIFICATION.md#L210) および [OPERATIONS.md](./OPERATIONS.md#L53) でもスプレッドシート `meta_config` シートのみが正本と定義）。
- **直す場合のリスクと規模感:** **規模感: XS / リスク: 極低**。

---

### D-3【高・正本の二重化と陳腐化】`docs/OUTERWEAR_UX_DESIGN.md` の「正本」扱いと旧 UI 記述の混在

- **根拠:**
  - [docs/SPECIFICATION.md](./SPECIFICATION.md#L7) が [docs/OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md) を「正本」として参照しているが、同書は実装前（PR #51）の設計書であり、§1（[L17-L47](./OUTERWEAR_UX_DESIGN.md#L17-L47)）が PR #52 以前の旧 UI を「現在の画面構成」「現行の羽織り入口」と現在形で記述している。
  - PR #53 で追加されたトップス・羽織りカードからの写真全画面拡大も未反映であり、かつ [README.md](../README.md#L181-L187)・[AGENTS.md](../AGENTS.md#L18-L26)・[validate-closet.mjs](../scripts/validate-closet.mjs#L293-L300) のドキュメント一覧・リンク検査対象のいずれにも登録されていない。
- **直す場合のリスクと規模感:** **規模感: XS / リスク: 極低**。同書を「PR #51–#52 の設計判断アーカイブ（完了記録）」へ位置づけ直し、現行仕様の正本を [FEATURE_MAP.md](./FEATURE_MAP.md) §2 と [SPECIFICATION.md](./SPECIFICATION.md) に一本化する。

---

### D-4【中・復旧手順の取り残し】`docs/OPERATIONS.md` §4.5 の `syncTombstones` 手動編集例に PR #50 追加項目が欠落

- **根拠:**
  - PR #50（`36b1020`, 2026-11-18）で [gas/Code.gs](../gas/Code.gs#L275-L310) の `syncTombstones` に `wearHistoryRestoredAt`・`restoredWearMap`・`restoredWifeNgMap` が永続化されるようになった。
  - [docs/OPERATIONS.md](./OPERATIONS.md#L254-L260)（2026-11-13 更新）の設定例は旧 4 キー（`deletedWearMap`, `deletedWifeNgMap`, `wearHistoryClearedAt`, `customClosetDataClearedAt`）のまま。手順どおり上書きすると復元保護マーカーが消去され、オフライン端末の古い削除墓標が再適用されるリスクがある。
- **直す場合のリスクと規模感:** **規模感: XS / リスク: 極低**。

---

### D-5【中・自動検査ガードの漏れ】`scripts/validate-closet.mjs` のドキュメントリンク検査・シークレット検査漏れ

- **根拠:**
  - Broken Path Guard（[validate-closet.mjs](../scripts/validate-closet.mjs#L293-L300)）の `docFilesToVerify` がハードコード配列であり、[docs/FEATURE_MAP.md](./FEATURE_MAP.md) と [docs/OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md)（および今後追加される `docs/*.md`）が検証されていない。
  - Secret Guard（[validate-closet.mjs](../scripts/validate-closet.mjs#L284-L290)）が `gas/` と `scripts/` を走査対象外にしているため、[README.md](../README.md#L159) で警戒している `npm run gas:pull` による [gas/Code.gs](../gas/Code.gs) への実トークン混入を自動検知できない。
- **直す場合のリスクと規模感:** **規模感: XS / リスク: 極低**（`docs/*.md` の動的列挙＋ `gas/`・`scripts/` 追加）。

---

### D-6【低〜中・細部仕様のズレ】まとめて掃除できる軽微なドリフト一覧

- [SPECIFICATION.md](./SPECIFICATION.md#L152): 第 2 層ドリルダウンカードに `🧥 羽織り` バッジ表示とあるが、[MatrixView.tsx](../src/components/MatrixView.tsx#L417-L433) の相手カード側（パンツ選択時に表示されるシャツ一覧）には未表示（フォーカス見出し [L390](../src/components/MatrixView.tsx#L390) と第 3 層行ヘッダー [L570](../src/components/MatrixView.tsx#L570) のみ）。
- [SPECIFICATION.md](./SPECIFICATION.md#L254): 統一フィルター型定義の対象画面に撤去済みの「朝モード」が残存（実体 `TODAY_TOP_CATEGORY_FILTER_OPTIONS` も [closetDomain.ts](../src/utils/closetDomain.ts#L4112) / [types/closet.ts](../src/types/closet.ts#L490) にデッドコード残存）。
- [SPECIFICATION.md](./SPECIFICATION.md#L234): `src/types/closet.ts` を型定義の唯一の正本としているが、実態は型 17 件が [closetDomain.ts](../src/utils/closetDomain.ts) 側に定義され [types/closet.ts](../src/types/closet.ts#L390-L500) から再エクスポートされている。
- 統一用語集（[FEATURE_MAP.md](./FEATURE_MAP.md) §4）からの軽微な逸脱: [AiSyncView.tsx](../src/components/AiSyncView.tsx#L1159) の見出し `服の追加・AI相談 (Add & AI Sync)`（標準: `追加・相談`）、[MatrixView.tsx](../src/components/MatrixView.tsx#L397) の `シャツ`（標準: `1枚もの` / `羽織り`）、[test-gas-sync.mjs](../scripts/test-gas-sync.mjs#L3161), [L3375](../scripts/test-gas-sync.mjs#L3375), [L3388](../scripts/test-gas-sync.mjs#L3388) の旧表記 `12色パレット`、[closetDomain.ts](../src/utils/closetDomain.ts#L3061) JSDoc の実在しない `deletedGarmentIds`。
- **直す場合のリスクと規模感:** **規模感: S / リスク: 極低**（他 PR に相乗りまたは docs＋デッドコード掃除 PR で一括解消）。

---

## 3. AI 開発を進めるときに無駄な AI コストがかかる構成の診断

`npm run check` の実行速度自体は全体約 3〜4 秒と非常に優秀であり、**ビルドやテスト実行待ちのコストはほぼゼロ**である。一方、**AI エージェントのコンテキスト読み込みトークン・ツール往復回数・無駄なリペアターンを増幅させている構造**が 5 点ある。

### C-1【最大コスト源】上位モノリスによる読み込み増幅（Read Amplification）

- **根拠:**
  - [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs)（7,668 行 / 335 KB：全文換算 約 95k〜110k トークン）、[src/utils/closetDomain.ts](../src/utils/closetDomain.ts)（4,401 行 / 168 KB：約 48k〜55k トークン）、[src/components/AiSyncView.tsx](../src/components/AiSyncView.tsx)（2,662 行 / 約 105 KB）の 3 ファイルだけでリポジトリ全体の **50.2%** を占める。
  - PR #52〜#55 の実績を見ても、ほぼすべての機能変更が `closetDomain.ts` と `test-gas-sync.mjs` に直撃している。20 行の関数追加でも、エージェントは (1) `closetDomain.ts` の探索・編集、(2) `types/closet.ts` の再エクスポート確認、(3) `test-gas-sync.mjs` 先頭（[L30-L93](../scripts/test-gas-sync.mjs#L30-L93)）の import 追加＋末尾 7,668 行付近への追記（しかも `Test Case 20` が [L2858](../scripts/test-gas-sync.mjs#L2858) と [L3107](../scripts/test-gas-sync.mjs#L3107) に重複し番号欠番もある）、(4) 単体テストのみの選択実行不可、という手順を毎回踏む必要があり、**1 PR あたりの入力トークンとターン数が本来より 2〜4 倍に膨らんでいる**。
- **改善時の規模感・リスク:** R-1 と同一（**M〜L / 低〜中リスク**）。投資対効果が最も高い。

---

### C-2【高コスト源】`AGENTS.md` §6.6 に反して残存する 96 箇所の静的ソース文字列テスト

- **根拠:**
  - [scripts/test-gas-sync.mjs](../scripts/test-gas-sync.mjs) 内に、`fs.readFileSync` で `.tsx` / `.ts` / `.md` を読んで文字列一致を検査するアサーションが **96 箇所** 残存している（例: TC 21 [L3016-L3104](../scripts/test-gas-sync.mjs#L3016-L3104)、TC 24 [L3379-L3416](../scripts/test-gas-sync.mjs#L3379-L3416)、TC 26 [L3825-L3900](../scripts/test-gas-sync.mjs#L3825-L3900)、TC 28 [L4440-L4470](../scripts/test-gas-sync.mjs#L4440-L4470)、および循環再エクスポートを固定化している [L3428](../scripts/test-gas-sync.mjs#L3428)）。
- **AI コストへの影響:** 無害な UI 分割・クラス修正・文言調整のたびにテストが落ち、AI が 7,668 行のテストファイルを grep・読込・修正する不要なリペアサイクルが発生する。[AGENTS.md](../AGENTS.md#L72)（§6.6）で「UI ソース文字列テストは追加禁止・壊れたら削除」と合意済みの領域。
- **改善時の規模感・リスク:** **規模感: S / リスク: 極低**（プロンプト等のロジック検証は純粋関数テストへ移し、純粋な JSX 文字列照合は削除）。

---

### C-3【中〜高コスト源】LLM プロンプト文字列の 5 箇所分散とコンポーネント内埋め込み

- **根拠:** [AiSyncView.tsx](../src/components/AiSyncView.tsx#L584-L815)（2 種・約 205 行）と [closetDomain.ts](../src/utils/closetDomain.ts#L2618-L2800), [L3271-L3474](../src/utils/closetDomain.ts#L3271-L3474)（3 種）の計 5 箇所にスタイリング原則・パレット・実寸定義が複製されている。
- **AI コストへの影響:** (a) UI 修正のたびに無関係な日本語長文プロンプトを読み込むトークン浪費、(b) スタイリングルール改定時に 5 箇所＋テストを横断修正する漏れ・PR レビュー往復コスト。
- **改善時の規模感・リスク:** **規模感: S〜M / リスク: 低**（専用プロンプトモジュールへ集約＋共通原則ブロック化）。

---

### C-4【中コスト源】ドキュメント矛盾・正本二重化による初動の裏取りコスト

- **根拠:** D-1（[AGENTS.md](../AGENTS.md#L40) vs [SPECIFICATION.md](./SPECIFICATION.md#L188) のバックアップ仕様矛盾）、D-3（[OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md) の正本二重化＋旧 UI 現在形記述）、[AGENTS.md](../AGENTS.md#L24) の Section-Selective Reading リストに `OuterwearPickerModal.tsx` 等が含まれていない点。
- **AI コストへの影響:** `/plan` や実装初動で仕様書同士が食い違うと、エージェントが実コードを追加走査して真実を裏取りする余計なターンが発生する。
- **改善時の規模感・リスク:** **規模感: XS / リスク: 極低**。

---

### C-5【中コスト源】デッドコードと循環再エクスポートによる探索ノイズ

- **根拠:** PR #52 で朝モード 2 択ピルが撤去された後も `TodayTopCategoryFilter` / `TODAY_TOP_CATEGORY_FILTER_OPTIONS` が [closetDomain.ts](../src/utils/closetDomain.ts#L4110-L4115)・[types/closet.ts](../src/types/closet.ts#L479), [L490](../src/types/closet.ts#L490)・[test-gas-sync.mjs](../scripts/test-gas-sync.mjs#L75), [L5998](../scripts/test-gas-sync.mjs#L5998) に残存（UI 利用 0 件）。また [types/closet.ts](../src/types/closet.ts#L390-L500) のランタイム再エクスポートにより、関数の呼び出し元追跡で 2 経路を調べる手間が発生する。
- **改善時の規模感・リスク:** **規模感: S / リスク: 低**。

---

## 4. ここまでやらなくてよいと判断した領域（判断と理由）

過剰設計やリスクに見合わない変更を避けるため、以下は**意図的にリファクタリング対象から除外**した。

| 対象領域 | 判断 | 理由 |
| :--- | :--- | :--- |
| [functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts)（398 行） | **コード構造は維持**（`tsconfig.json` への型検査追加のみ実施） | PR #49 で RS256 JWKS 検証・未知 `kid` の TTL レート制限（成功時のみ記録）・`teamDomain` 厳格検証・Fail-Closed 応答が一貫実装されており、単一ファイルとして十分に明快。分割する便益がない。 |
| [src/utils/syncReconcile.ts](../src/utils/syncReconcile.ts)（351 行）<br/>[src/utils/imageStore.ts](../src/utils/imageStore.ts)（410 行） | **現状維持** | どちらも単一責務・適正サイズ。PR #50 の復元マーカー処理や下書き DB 分離（`smart_closet_draft_db`）も整理されており、触るリスクのほうが大きい。 |
| [gas/Code.gs](../gas/Code.gs)（1,277 行）のファイル分割 | **分割しない**（非 `.jpg` 拡張子対応も必要時のみ局所修正） | [GasSyncModal.tsx](../src/components/GasSyncModal.tsx) が `?raw` で全文コピペ配布する設計であり、変更のたびに本番 Apps Script の手動再デプロイ（URL 不変のバージョン更新）＋本番検証（P7）が必須となるため、構造整理だけの変更は運用リスクに見合わない。 |
| 共有 UI 部品・軽量コンポーネント（[FilterPillBar.tsx](../src/components/FilterPillBar.tsx), [GarmentActionButtons.tsx](../src/components/GarmentActionButtons.tsx), [FullscreenPhotoViewer.tsx](../src/components/FullscreenPhotoViewer.tsx), [OuterwearPickerModal.tsx](../src/components/OuterwearPickerModal.tsx), [ClosetGallerySection.tsx](../src/components/ClosetGallerySection.tsx), [App.tsx](../src/App.tsx), [HistoryModal.tsx](../src/components/HistoryModal.tsx), [WeatherWidget.tsx](../src/components/WeatherWidget.tsx)）および中規模画面（[ManageView.tsx](../src/components/ManageView.tsx) 636 行 / [MatrixView.tsx](../src/components/MatrixView.tsx) 706 行） | **構造リファクタリング不要**（無効 Tailwind クラスや局所バグのみ修正） | Phase 3 共有部品は 66〜322 行とコンパクトで再利用性が高い。`ManageView` / `MatrixView` も重い処理は既に子コンポーネント・ドメイン関数へ委譲済みで、追加分割の費用対効果が低い。 |
| Vite 本番バンドル（553.53 kB / gzip 157.54 kB）の積極的コード分割（`React.lazy` / `manualChunks`） | **現時点では不要** | ビルド時に 500 kB 超過警告が出るものの、gzip 後 157 KB かつ PWA（Workbox）でプリキャッシュされるため、Pixel 9a / Mac mini の 2 回目以降の起動・朝 1 秒即決（0ms）に実害がない。遅延ロード導入によるタブ切替時の揺らぎやオフライン不整合リスクのほうが大きい。 |
| Vitest / Jest / Playwright / ESLint 等の重量ツールチェーン新規導入 | **不要**（Node 20 標準 `node --test` ＋既存 `esbuild` で十分） | 個人専用・`npm run check` 約 3〜4 秒の軽快さが本リポジトリの大きな強み。[AGENTS.md](../AGENTS.md#L72)（§6.6）のとおり UI 自動テストは書かない方針であり、標準 `node --test` 移行だけで目的（相対 import 解禁・テスト分割・選択実行）を依存ゼロ増で達成できる。 |
| [docs/FEATURE_MAP.md](./FEATURE_MAP.md) §5–§6 の履歴記述（例: [L233](./FEATURE_MAP.md#L233) の `Argon` 表記） | **書き換えない** | [AGENTS.md](../AGENTS.md#L23) および [FEATURE_MAP.md](./FEATURE_MAP.md#L240-L241) で「完了した Phase 0〜5 記録は凍結保持し事後的に書き換えない」と明文化されているため。 |
| [src/components/TravelPlannerView.tsx](../src/components/TravelPlannerView.tsx)（359 行）の単独リファクタリング | **優先度低（急がない）** | 利用頻度が旅行時のみかつ 359 行と小規模で AI コスト源ではない。ただし [L114](../src/components/TravelPlannerView.tsx#L114) の `shirts[0]` フォールバック（NG ペアを返し得る点）と `pants.length === 1` 時の重複 `key`（[L76-L77](../src/components/TravelPlannerView.tsx#L76-L77), [L264](../src/components/TravelPlannerView.tsx#L264)）は軽微バグとして認知しておき、次に同画面を触る際に直す程度で十分。 |
| [scripts/sync-images.sh](../scripts/sync-images.sh)（29 行）の本格改修 | **不要（廃止または放置で十分）** | 初期 24 着セットアップ用のワンショット補助スクリプト（`.png` をそのまま `.jpg` にリネームコピーする軽微バグあり）。現行運用はアプリ内登録→Google ドライブ直アップロードに移行済み。 |

---

## 5. 推奨する着手順序（小さな PR ロードマップ）

リスクを抑えつつ AI コスト削減効果とバグ修正効果を早く得るため、以下の順での分割着手を推奨する。

1. **Step 1（即効・XS〜S・1 PR）: ドキュメントドリフト解消 ＆ 自動ガード穴塞ぎ**
   - D-1〜D-5（[AGENTS.md](../AGENTS.md#L40) / [STYLING_RULES.md](./STYLING_RULES.md#L58) / [README.md](../README.md#L47), [L145](../README.md#L145) / [OPERATIONS.md](./OPERATIONS.md#L254-L260) / [OUTERWEAR_UX_DESIGN.md](./OUTERWEAR_UX_DESIGN.md) のアーカイブ化）を同期。
   - [validate-closet.mjs](../scripts/validate-closet.mjs) の Broken Path Guard（`docs/*.md` 動的走査）・Secret Guard（`gas/`, `scripts/` 追加）および [tsconfig.json](../tsconfig.json#L19) への `functions/` 型チェック追加。
2. **Step 2（即効・S・1 PR）: 実害バグ・デッドコード・無効 Tailwind クラスの一掃**
   - R-4 の 3 バグ修正（確定色保護ロック・朝モードペア詳細の NG 表示・`ItemImage` `fallbackError` リセット）、R-2 の単一登録ドライブ失敗リカバリ統一、`TODAY_TOP_CATEGORY_FILTER_OPTIONS` デッドコード除去、無効 Tailwind クラス 26 箇所修正。
3. **Step 3（基盤・M・1 PR）: テストランナー刷新（`node --test`＋相対 `import` 対応）＆ 静的ソース文字列テスト 96 箇所整理**
   - [test-gas-sync.mjs](../scripts/test-gas-sync.mjs)（7,668 行）をドメイン別テストへ分割。以降のすべての開発で AI の入力トークンとリペア往復を大きく削減できる。
4. **Step 4（構造・M〜L・2 PR）: `closetDomain.ts`（4,401 行）責務分割 ＋ プロンプト 5 箇所集約 ＋ `types/closet.ts` 循環バレル解消**
   - Step 3 で相対 `import` が解禁されてから実施。[imageProcessor.ts](../src/utils/imageProcessor.ts#L10-L46) の重複 `normalizeCropBoxInternal` も同時解消。
5. **Step 5（構造・M・段階実施）: `useClosetStore.tsx` コミット/同期ヘルパー統一 → `AiSyncView.tsx` フォーム共通化 → `GasSyncModal.tsx` 画像同期抽出**
   - まずはバグを含む [useClosetStore.tsx](../src/hooks/useClosetStore.tsx)（R-3）を優先し、`AiSyncView` / `GasSyncModal` / `TodayView` / `WardrobeRebuildModal` の UI 分割は関連機能の改修タイミングで段階的に進める。
