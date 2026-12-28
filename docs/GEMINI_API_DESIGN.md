# Gemini API（無料枠）段階導入設計書 (`docs/GEMINI_API_DESIGN.md`)

> [!NOTE]
> **ドキュメントの位置づけ（実装前設計書・docs-only PR）:**
> 本ドキュメントは、Smart Closet (`smart-closet`) において Gemini API 無料枠（`gemini-helium` 等の検索グラウンディング非依存モデル）を段階導入するための承認前設計書である。
> 既存の仕様正本（[docs/FEATURE_MAP.md](./FEATURE_MAP.md) §1〜§4、[docs/SPECIFICATION.md](./SPECIFICATION.md)、[docs/OPERATIONS.md](./OPERATIONS.md)、[AGENTS.md](../AGENTS.md)）への未実装仕様の混在を防ぐため、まず本設計書のみを docs-only PR としてレビュー・マージし、承認後に PR 1〜4 で段階実装を行う。

---

## 1. 背景・前提条件と検討結果の判断

### 1.1 Gemini API 無料枠の制約（前提ルール）
- **`gemini-helium` など Gemini 3 以降:** 通常のテキスト／マルチモーダル生成（`generateContent`）は無料枠で利用可能だが、**Google 検索グラウンディングは無料枠不可**（有料 Tier のみ、月 5,000 検索無料枠あり）。
- **Gemini 2.5 Flash-Lite:** 無料枠で検索グラウンディング可能（500 RPD、ただし過去利用者制限あり）。
- **姉妹プロジェクト（`sake-collection`）での先行知見:** 検索不要な食事相談を Helium API 化し、検索が必要な登録・相場確認はコピー方式を維持するハイブリッド方針が有効だった。

### 1.2 Smart Closet 現行 5 機能の棚卸しと検索グラウンディング要否

[src/utils/prompts.ts](../src/utils/prompts.ts) に集約されている全 5 プロンプトを棚卸しした結果、**現行プロンプトの範囲では 5 機能すべて検索グラウンディング不要**である。

| # | 機能（プロンプト生成関数） | 画面入口 | 入力データ | 出力形式 | 検索要否 | 本計画での扱い |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **新規 1 着登録**<br/>`buildSingleRegistrationPrompt` | 追加・相談タブ<br/>([PromptGenerationSection.tsx](../src/components/PromptGenerationSection.tsx)) | テキスト＋**写真 1 枚**<br/>（長辺 1200px JPEG） | 単一 JSON<br/>（色・実寸・`cropBox`・相性） | **不要** | **API 化対象（PR 4）**<br/>＋コピー方式維持 |
| 2 | **まとめ撮り一括登録**<br/>`buildBatchRegistrationPrompt` | 追加・相談タブ<br/>([PromptGenerationSection.tsx](../src/components/PromptGenerationSection.tsx)) | テキスト＋**写真 1 枚（最大 3 着）**<br/>（長辺 2000px JPEG） | `{ garments: [...] }` JSON | **不要** | **コピー方式維持（対象外）** |
| 3 | **ワードローブ買い足し相談**<br/>`buildShoppingConsultationPrompt` | 追加・相談タブ<br/>([ShoppingConsultationSection.tsx](../src/components/ShoppingConsultationSection.tsx)) | **テキストのみ**<br/>（集計サマリ・現役服・履歴・奥様NG・1行メモ） | 自然言語の対話<br/>（初回 2〜3 案＋逆質問） | **原則不要**<br/>（※） | **API 化対象（PR 3）**<br/>＋コピー方式維持 |
| 4 | **全体見直し：クイック見直し**<br/>`buildQuickRebuildPrompt` | 管理タブ → [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx) | **テキストのみ**<br/>（全着属性＋奥様NG＋ルール） | `{ rebuildItems: [...] }` JSON<br/>（相性・羽織りのみ） | **不要** | **コピー方式維持（対象外）** |
| 5 | **全体見直し：フル見直し**<br/>`buildWardrobeRebuildPrompt` | 管理タブ → [WardrobeRebuildModal.tsx](../src/components/WardrobeRebuildModal.tsx) | テキスト＋**コンタクトシート複数枚**<br/>（1800×2400px × ⌈着数/12⌉枚） | `{ rebuildItems: [...] }` JSON<br/>（全属性＋相性） | **不要** | **コピー方式維持（対象外）** |

> ※ 買い足し相談プロンプトは仕様上「ユーザーから明示的に求められるまで、特定のブランド名・商品名・価格帯を提示しない」設計であり、初回提案〜条件詰めは完全に検索不要。2 ターン目以降で実売商品・在庫・価格を検索して調べたい場合のみ、併設するコピー方式から Gemini アプリへ移行する。

### 1.3 採択方針（案 3）と対象外機能の判断理由

本計画では **案 3（PR 1〜4：ポリシー・設計ドキュメント／Pages Functions プロキシ基盤／買い足し相談 API／単一登録 API）** を採択し、**まとめ撮り一括登録** および **全体見直し（クイック・フル）** はコピー方式を維持する。

- **新規 1 着登録（単一）を対象にする理由:**
  - スマホ（Pixel 9a）で「写真選択 → プロンプトコピー → Gemini アプリ起動 → 写真再添付＆貼り付け → JSON コピー → アプリ復帰＆貼り付け」という往復負荷が最も高く、API 化の体感メリットが最大であるため。
  - 入力は 1200px JPEG 1 枚（目安 100〜300KB）、出力は単一 JSON のみでペイロード・トークン規模が小さく、既存の Step 3 確認・微修正パネルと安全に接続できるため。
- **買い足し相談を対象にする理由:**
  - テキストのみで画像プライバシー論点を踏まず、ストア書き込み（`closetData` 更新）も発生しないため、PR 4 に先立ってプロキシ基盤・無料枠クォータ・応答品質を低リスクに実戦検証する先行ターゲットとして最適であるため。
- **まとめ撮り一括登録を対象外（コピー方式維持）にする理由:**
  - 長辺 2000px の 1 枚写真から最大 3 着それぞれの `cropBox` 切り抜き座標・A4 比実寸・13 色判定を同時に行う高難度タスクであり、無料枠モデルでは Google AI Pro（Web／アプリ版）に比べ空間検出・色境界精度の劣化リスクが高いため。
- **全体見直し（クイック／フル）を対象外（コピー方式維持）にする理由:**
  - 実行頻度が年数回と低く、投資対効果が小さいため。
  - フル見直しは 1800×2400px のコンタクトシート複数枚送信＋全着分の巨大 JSON 出力となり、ペイロード上限・タイムアウト・出力トークン上限のリスクが高い。クイック見直しも着数増加に伴い全着相性 JSON が肥大化するため、上位モデルを使えるコピー方式を維持する方が安全・高精度である。
- **朝モード（0ms 即決）への不変制約:**
  - 朝モード（推薦判定・着用記録・奥様NG除外・羽織り選択）は一切 LLM を呼び出さず、0ms ローカル完結を厳守する。

---

## 2. システムアーキテクチャ：方式 A（Cloudflare Pages Functions プロキシ）

### 2.1 方式比較と方式 A 採択の理由

Smart Closet はすでに本番環境で **Cloudflare Access（Google OAuth 2.0）＋ Cloudflare Pages Functions（RS256 JWT＋`ALLOWED_EMAILS` 暗号検証）** を稼働させている（[functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts)）。この既存基盤を活かし、**方式 A（Pages Functions プロキシ）** を採択する。

| 観点 | **方式 A（採択）: Pages Functions プロキシ (`/api/gemini`)** | 方式 B（不採用）: クライアント BYOK（`localStorage` 保存・直叩き） |
| :--- | :--- | :--- |
| **API キーの保管場所** | Cloudflare Pages Production Secret (`GEMINI_API_KEY`) のみ | 各端末の `localStorage`（XSS 時の即時漏洩リスク） |
| **同期・バックアップ混入リスク** | **構造的にゼロ**（ブラウザ側にキーが存在しない） | 別キー隔離・同期除外・バックアップ除外の自前維持が必要 |
| **複数端末運用（Pixel 9a / Mac mini）** | 端末ごとの手入力不要・ローテーションも 1 か所で完結 | 端末ごとにキー手入力・ローテーション時の再入力が必要 |
| **Preview / ローカル開発の安全性** | Secret 未登録時は Fail-Closed (404) → 自動でコピー方式へ | 誤って開発端末にキーを残留させるリスクあり |
| **PWA Workbox 互換性** | [vite.config.ts](../vite.config.ts) の `navigateFallbackDenylist` に `/^\/api\//` が登録済み | 影響なし |

### 2.2 全体構成図（方式 A）

```mermaid
flowchart TD
    subgraph Client["端末 (Pixel 9a / Mac mini)"]
        UI["追加・相談タブ (AiSyncView / ShoppingConsultationSection)"]
        Prompts["プロンプト正本 (src/utils/prompts.ts)"]
        ClientUtil["純粋 API クライアント (geminiClient.ts 新設予定)"]
        Step3["既存 Step 3 検証・確認パネル (parseSyncInputJson)"]
        CopyFallback["コピー方式フォールバック (useCopyFeedback)"]
    end

    subgraph CF["Cloudflare Edge Infrastructure"]
        CFA["Cloudflare Access (Zero Trust)<br/>Google OAuth 2.0"]
        AuthLib["共通 JWT 検証 (_lib/accessAuth.ts 抽出予定)<br/>RS256 / iss / aud / exp / ALLOWED_EMAILS"]
        Bootstrap["GET /api/bootstrap-config<br/>(functions/api/bootstrap-config.ts)"]
        GeminiProxy["POST /api/gemini (api/gemini.ts 新設予定)<br/>Secret: GEMINI_API_KEY / GEMINI_MODEL<br/>Fail-Closed・モデル制限・グラウンディング無効固定"]
    end

    subgraph Google["Google Gemini API (Free Tier 専用プロジェクト)"]
        GeminiAPI["generativelanguage.googleapis.com<br/>v1beta/models/{model}:generateContent<br/>(x-goog-api-key ヘッダー)"]
    end

    UI --> Prompts
    Prompts --> ClientUtil
    Prompts --> CopyFallback
    ClientUtil -->|"POST /api/gemini (JSON / inlineData)"| CFA
    CFA --> GeminiProxy
    GeminiProxy --> AuthLib
    Bootstrap --> AuthLib
    GeminiProxy -->|"HTTPS + x-goog-api-key"| GeminiAPI
    GeminiAPI -->|"生成結果 (テキスト or JSON)"| GeminiProxy
    GeminiProxy -->|"no-store JSON レスポンス"| ClientUtil
    ClientUtil -->|"単一登録: jsonInput へ自動投入"| Step3
    ClientUtil -.->|"404 / 429 / 5xx / タイムアウト / オフライン"| CopyFallback
```

### 2.3 Access JWT 検証の共通化
- 現在 [functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts) 内に実装されている以下の検証処理を、Pages Functions 配下の共通ヘルパー（`_lib/accessAuth.ts` として抽出予定）へ切り出す。
  - `normalizeTeamDomain` / `extractAccessJwt`（`Cf-Access-Jwt-Assertion` 優先、`CF_Authorization` Cookie フォールバック）
  - JWKS 取得・10 分 TTL キャッシュ・未知 `kid` 再取得レート制御
  - RS256 署名検証、`iss` / `aud` / `exp` / `nbf` / `email` クレーム検証
  - `Cf-Access-Authenticated-User-Email` ヘッダー整合チェックおよび `ALLOWED_EMAILS` 必須照合
- `/api/bootstrap-config` と `/api/gemini` の双方から同一モジュールを呼び出し、認証の二重実装・ドリフトを防止する。

### 2.4 `/api/gemini` エンドポイント仕様（案）

- **エンドポイント:** `POST /api/gemini`（疎通・利用可否確認用に `GET /api/gemini` または `POST` 応答ステータスを利用。未設定時は Fail-Closed で `404` を返す）
- **必須ヘッダー・レスポンス制御:**
  - すべてのレスポンスに `Cache-Control: no-store, no-cache, must-revalidate, private` および `Pragma: no-cache` を付与。
  - `Content-Type: application/json` のみ受理（`Content-Length` / ボディサイズ上限で過大ペイロードを拒否）。
- **リクエスト構造（論理仕様）:**
  - `task`: `'shopping_consultation' | 'single_registration'`（許可タスク種別をホワイトリスト制限）
  - `contents`: 会話ターン配列（単一登録は 1 ターン固定、買い足し相談はマルチターン履歴の最大ターン数上限あり・例: 最大 6 ターン / 12 メッセージ）
  - `image`（`single_registration` 時は**必須**、`shopping_consultation` 時は**禁止／送信不可**）: `{ mimeType: 'image/jpeg', base64Data: string }`（`single_registration` での欠落・空データ、`shopping_consultation` での添付、非 `image/jpeg`、上限超過サイズは `invalid_request` として Fail-Closed で拒否）
- **サーバー側で強制する制約（クライアントからの上書き不可）:**
  1. **モデルホワイトリスト:** クライアントにモデル指定を許さず、サーバー環境変数 `GEMINI_MODEL`（および許可モデル一覧）のみを使用。無料枠プレビューモデルの ID 変更・廃止時も環境変数更新＋再デプロイで追従可能にする。
  2. **検索グラウンディング完全無効化:** `tools` に `google_search` 等を一切設定せず、クライアントからの `tools` 指定も受け付けない。
  3. **出力形式・トークン上限:** `single_registration` では `responseMimeType: 'application/json'` と安全な `maxOutputTokens` 上限を設定。`shopping_consultation` では自然言語テキスト出力＋適切な `maxOutputTokens` 上限を設定。
  4. **ペイロードサイズ上限:** リクエスト全体上限を設定（単一 1200px JPEG は実測 100〜300KB、Base64 膨張後でも 400KB 程度のため、上限 2MB 程度で十分な余裕と DoS/誤送信防止を両立）。
  5. **タイムアウト・上流エラー分類:** 上流 Gemini API 呼び出しにタイムアウト（例: 45〜55 秒）を設定し、クライアントへは以下の分類コードで返却する（生のキーや機密スタックトレースは返さない）。
     - `unconfigured`（404: Secret 未設定／Preview 環境）
     - `unauthorized`（401 / 403: Access セッション切れ・許可外メール）
     - `quota_exceeded`（429: 無料枠 RPM / RPD 超過）
     - `upstream_unavailable`（502 / 503 / 504: Gemini 側混雑・タイムアウト）
     - `invalid_request`（400 / 413: サイズ超過・形式不正・`single_registration` での `image` 欠落・`shopping_consultation` での `image` 添付）
     - `invalid_response`（502: 応答テキスト欠落・安全フィルタ停止等）

### 2.5 写真送信（`inlineData`）の仕様と注意点

- **画像ソースの再利用:** [src/utils/imageProcessor.ts](../src/utils/imageProcessor.ts) の `processGarmentImage(file, 1200, 0.85)` で生成済み・専用下書き枠に保存済みの `previewDataUrl` から純粋 Base64 を抽出して送信する（新規変換パイプライン不要）。単一登録の自動解析は下書き写真が選択されている場合のみ実行可能とし、未選択時は実行を無効化して写真選択を案内する。
- **解像度方針:** A4 白用紙（210×297mm）の輪郭・ホワイトバランス補正・13 色境界判定・`cropBox` 座標（`0..1000`）の精度維持のため、単一登録の現行解像度（長辺 1200px, JPEG 0.85）を落とさずに送信する。
- **検証ゲートの維持:** Gemini API から返却された JSON は絶対にストアへ直接保存せず、Step 3 の `jsonInput` へ自動展開して既存の `parseSyncInputJson`・`validateSingleClosetItem`・色未確定警告（`appendUnconfirmedColorNote`）・3:4 切り抜きプレビュー＆切り抜き ON/OFF トグル・手動微修正を通過させてからユーザーが明示的に保存する。
- **二重送信防止:** リクエスト実行中はボタンを無効化し、`AbortController` によるキャンセル・タイムアウト制御と、ページ離脱／モード切替時の進行中結果破棄を行う。

---

## 3. キー管理と混入防止・課金ゼロ保証

### 3.1 環境変数・Secret の正本管理

Cloudflare Pages（`smart-closet`）の **Production 環境のみ** に以下を追加登録する（**Preview 環境には未登録のまま維持**し、Fail-Closed でコピー方式へフォールバックさせる）。

| 変数名 | 種別 | 登録環境 | 用途 |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Encrypted Secret | **Production のみ** | Google AI Studio（Free Tier 専用プロジェクト）発行の API キー |
| `GEMINI_MODEL` | Plaintext / Encrypted | **Production のみ** | 使用する無料枠モデル ID（例: Helium 系の安定／対象モデル ID。未設定時は Fail-Closed 404 または明示デフォルト） |

既存の 5 つの Production Secret（`GAS_WEB_APP_URL`, `GAS_SECRET_TOKEN`, `ALLOWED_EMAILS`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`）のうち、Access 検証用の 3 つを `/api/gemini` でも共用する。

### 3.2 同期・バックアップ・ブラウザ・Git への混入防止

1. **ブラウザ非保持（構造的隔離）:**
   - 方式 A により `GEMINI_API_KEY` はブラウザへ一切配布しない（`GET /api/bootstrap-config` のレスポンスにも含めない）。
   - `localStorage`、`IndexedDB`、`GasSyncConfig`、`GasSyncPayload`、スプレッドシート `meta_config` シート、バックアップ JSON（`ClosetBackupData`）のいずれにも API キーが存在しない構造を維持する。
2. **バックアップ JSON 非混入のテスト担保:**
   - `buildClosetBackupData` は引き続き `items` / `wearHistory` / `wifeNgPairs` のみを出力し、認証情報・設定系フィールドを含めないことを単体テストで継続保証する。
3. **Secret Guard の強化（[scripts/validate-closet.mjs](../scripts/validate-closet.mjs)）:**
   - 現行の `scanFilesForSecrets`（GAS URL / `sc_...` / `GOCSPX-...`）に **Google API キー形式（`AIza` で始まる 39 文字のトークンパターン）の検出ルール**を追加し、ソースコード・設定・ドキュメント・テストへの誤コミットを CI で自動遮断する。
4. **URL・ログ非露出:**
   - 上流 Gemini API 呼び出し時は URL クエリ（`?key=...`）を禁止し、必ず `x-goog-api-key` HTTP ヘッダーを使用する。
   - サーバー／クライアント双方のエラーメッセージ・ログに、API キー・プロンプト全文・服の写真 Base64 を出力しない。

### 3.3 課金ゼロのハード保証とローテーション方針

- **課金アカウント未紐付け（プロジェクトレベルの上限保証）:**
  - `GEMINI_API_KEY` は Google AI Studio 上で **Cloud Billing（課金アカウント）を一切紐付けない Free Tier 専用プロジェクト**から発行する。これにより、仮にバグや過剰リクエストが起きても 429 レート制限で停止し、**課金は物理的に発生しない**。
- **ローテーション・漏洩時対応（PR 1 で [docs/OPERATIONS.md](./OPERATIONS.md) §4 に追記）:**
  - 定期棚卸し（年 1 回・10 月のインフラ棚卸し時）または漏洩疑い時に、Google AI Studio で旧キーを即時無効化 → 新キー発行 → Cloudflare Pages Production Secret `GEMINI_API_KEY` 更新 → `Retry deployment` の 1 か所更新で全端末へ反映完了。

---

## 4. 無料枠データ利用の明示とポリシー改定

### 4.1 無料枠データ取扱いに関する重要事実と同意前提
- **Google Gemini API 無料枠では、送信されたプロンプトおよび画像（`inlineData`）が Google の製品改善・モデル学習および人間レビュアーの参照に利用され得る**（有料 Tier とポリシーが異なる）。
- Smart Closet はこれまで「服の写真を Git にコミットせず、非公開 Google ドライブ＋Cloudflare Access で隔離する」強いプライバシー方針を採っている。
- 本設計では以下を前提条件とする：
  1. **明示的オプトイン実行:** 自動バックグラウンド送信は一切行わず、ユーザーが「✨ Gemini で自動解析」または「✨ Gemini に直接相談」ボタンを押した時に限り送信する。
  2. **画面上の常時・初回明示:**
     - **単一登録（写真送信）:** 実行ボタン付近に「※ 無料枠 Gemini API へ写真・服データを送信します（Google のサービス改善に利用される場合があります）。部屋の写り込み等が気になる場合は下のコピー方式をご利用ください」と明記する。
     - **買い足し相談（テキスト送信）:** 実行ボタン付近に「※ 無料枠 Gemini API へワードローブ要約・奥様NG傾向・相談メモを送信します（写真は送信しません）」と明記する。
  3. **いつでもコピー方式を選べる自由:** 無料枠への送信を避けたい服・相談では、同じ画面から従来どおりコピー方式を選択できる。

### 4.2 改定が必要なポリシー・正本ドキュメント一覧（PR 1 で先行更新）

| 対象ファイル | 現行の記述・制約 | PR 1 での改定内容 |
| :--- | :--- | :--- |
| [AGENTS.md](../AGENTS.md) §3.1 | 外部 LLM API への直接通信コードを全面禁止 | 「無料枠・課金ゼロ保証（Billing 未紐付け）・Pages Functions プロキシ経由・コピー方式フォールバック常設・朝モード 0ms 非干渉」を条件に、買い足し相談および単一登録でのオプション Gemini API 連携を許容する旨へ改定 |
| [docs/FEATURE_MAP.md](./FEATURE_MAP.md) §2・§4 | 追加・相談タブはプロンプトコピー方式のみ記載 | 追加・相談タブの本拠地一覧に「Gemini 直接相談（買い足し）」「Gemini 自動解析（単一登録）」および統一用語（コピー方式フォールバック、無料枠送信注記等）を先行反映 |
| [docs/SPECIFICATION.md](./SPECIFICATION.md) §1・Tab 2 | 「完全サーバーレス・API キーレス（外部 LLM 通信なし）」と記載 | フロントエンド API キーレス（プロキシ方式）＋任意 Gemini API 連携＋コピー方式フォールバック仕様へ更新 |
| [docs/OPERATIONS.md](./OPERATIONS.md) §1〜§5 | 外部 API は Open-Meteo と GAS のみ記載 | 構成図、Production Secret (`GEMINI_API_KEY`, `GEMINI_MODEL`)、ローテーション手順、§5.3 Tier 2 実機確認トリガー（`/api/gemini` 変更時）を追記 |
| [site/privacy.html](../site/privacy.html) | 外部送信は Open-Meteo の気象座標のみと記載 | ユーザーが任意機能（買い足し相談／単一登録自動解析）を明示実行した際に限り、Cloudflare Pages Functions 経由で Google Gemini API へ服データ・相談文・服の写真を送信する旨および無料枠利用時のデータ取扱いを追記し、GitHub Pages へ公開反映 |

> ※ `gas/Code.gs` は一切変更しない（Gemini 連携は Cloudflare Pages Functions 側で完結するため、GAS 再デプロイ不要）。

---

## 5. コピー方式を残すフォールバック設計

「無料枠の仕様変更・レート制限・障害・オフライン時でも、Smart Closet が絶対に詰まらないこと」を設計上の絶対条件とする。

### 5.1 構造原則
1. **プロンプト SSOT 共用:** [src/utils/prompts.ts](../src/utils/prompts.ts) の `buildShoppingConsultationPrompt` / `buildSingleRegistrationPrompt` を API 送信とコピー方式で 100% 共用する（API 専用の別プロンプトを作って乖離させない）。
2. **確認・検証ゲートの共用:** 単一登録の API 結果 JSON は Step 3 の `jsonInput` へ自動投入する。確認パネル・13 色パレット微修正・色未確定警告・3:4 切り抜きプレビュー・手動切替・決定論的マージを 100% そのまま通過させる。
3. **入力データの完全保全:** API 呼び出しがどの理由で失敗しても、下書き写真（`smart_closet_draft_db`）・補足メモ・手動固定設定・買い足し相談メモは一切消去しない。

### 5.2 状態別フォールバック動作マトリクス

| 発生状況 | ユーザーへの表示（日常語） | フォールバック挙動 |
| :--- | :--- | :--- |
| **API 未設定 / Preview 環境 / ローカル開発（404 `unconfigured`）** | エラー扱いせず静かにフォールバック（初回判定後または実行時に案内） | コピー方式ボタンを主操作としてそのまま利用可能（既存 UX・E2E テスト無影響） |
| **オフライン（`navigator.onLine === false`）** | 「オフラインのため自動解析は利用できません。コピー方式をご利用ください」 | 通信を発行せず即座にコピーボタンを提示 |
| **無料枠クォータ超過（429 `quota_exceeded`）** | 「Gemini API の無料枠上限に達しました。しばらく待つか、プロンプトをコピーして Gemini アプリで続行してください」 | 同カード内に「📋 プロンプトをコピーして手動で続行」ボタンを即時表示 |
| **Access 認証切れ（401 / 403 `unauthorized`）** | 「ログインセッションの期限が切れています。ページを再読み込みして再ログインしてください」 | 再読み込み案内 ＋ コピー方式ボタンを表示（下書き写真は IndexedDB に保持） |
| **混雑・タイムアウト・通信障害（502/503/504 `upstream_unavailable` / Abort）** | 「Gemini との通信がタイムアウトまたは混雑しています。再試行するかコピー方式をご利用ください」 | 「再試行」ボタン ＋ 「📋 プロンプトをコピー」ボタンを並置 |
| **有効な応答の欠落・異常停止（502 `invalid_response`：応答テキスト欠落・安全フィルタ停止・出力途切れ等）** | 「Gemini から有効な回答を取得できませんでした。再試行するか、プロンプトをコピーして Gemini アプリで続行してください」 | 入力（下書き写真・補足メモ・相談メモ・会話履歴）を保持し、単一登録時は `jsonInput` を破損値で上書きせず、「再試行」ボタン ＋ 「📋 プロンプトをコピー」ボタンを表示 |
| **JSON 構文・スキーマ検証失敗（単一登録）** | 「Gemini の回答に一部不備がありました。下で内容を確認・修正するか、コピー方式でやり直してください」 | 生レスポンスを Step 3 の `jsonInput` に展開し、手動微修正・再実行・コピー方式のいずれでも続行可能にする |
| **買い足し相談で実売商品を検索したい場合** | 相談結果カード下部に常設導線を表示 | 「📋 この条件をコピーして Gemini アプリで詳しく相談（商品検索など）」を常時配置 |

---

## 6. 段階的 PR 分割計画（本 PR ＋ PR 1〜4）

重い変更を安全に進め、問題があればどの段階でも即座にロールバック・打ち止めできるよう、以下の 5 PR（本設計書 PR ＋ 実装 4 PR）に分割する。

| PR | 種別・目的 | 主な変更対象（予定） | 検証レイヤー（[OPERATIONS.md](./OPERATIONS.md) §5） | 依存・ゲート |
| :--- | :--- | :--- | :--- | :--- |
| **PR 0（本 PR）** | **設計書作成（docs-only）** | [docs/GEMINI_API_DESIGN.md](./GEMINI_API_DESIGN.md) 新設のみ | Tier 1（`npm run check`、ドキュメントのみのため実機不要） | ユーザーレビュー・マージ後に PR 1 着手 |
| **PR 1** | **ポリシー・正本ドキュメント先行改定 ＆ Secret Guard 強化** | [AGENTS.md](../AGENTS.md)、[docs/FEATURE_MAP.md](./FEATURE_MAP.md)、[docs/SPECIFICATION.md](./SPECIFICATION.md)、[docs/OPERATIONS.md](./OPERATIONS.md)、[site/privacy.html](../site/privacy.html)、[scripts/validate-closet.mjs](../scripts/validate-closet.mjs)＋テスト | Tier 1（`npm run check` ＋ `npm run validate-site`） | PR 0 マージ後。本番アプリ挙動変化なし |
| **PR 2** | **Access 認証共通化 ＆ `/api/gemini` プロキシ基盤 ＋ 純粋クライアント** | [functions/api/bootstrap-config.ts](../functions/api/bootstrap-config.ts) からの JWT 検証抽出（Pages Functions 配下 `_lib/accessAuth.ts` 新設予定）、`/api/gemini` 新設（Pages Functions 配下 `api/gemini.ts` 新設予定）、純粋クライアント新設（ユーティリティ層 `geminiClient.ts` 新設予定）＋単体テスト | **Tier 2 例外実機確認対象**（トリガー 2: Cloudflare Pages Functions 変更）＋ Tier 1 | PR 1 マージ後。マージ後に Production Secret（`GEMINI_API_KEY`, `GEMINI_MODEL`）登録・本番疎通＆Preview 404 確認 |
| **PR 3** | **買い足し相談 API 化（テキストのみ・低リスク先行）** | [ShoppingConsultationSection.tsx](../src/components/ShoppingConsultationSection.tsx) への直接相談 UI・簡易追質問（最大ターン数制限付き）・エラー時コピーフォールバック・無料枠送信注記の追加 ＋ テスト | Tier 1（`npm run check` ＋ `npm run test:ui`）＋ 本番で実モデル応答・クォータ挙動確認 | PR 2 マージ＆本番疎通確認後 |
| **PR 4** | **新規 1 着登録 API 化（写真 `inlineData` 送信）** | [AiSyncView.tsx](../src/components/AiSyncView.tsx) / [PromptGenerationSection.tsx](../src/components/PromptGenerationSection.tsx) への単一登録自動解析ボタン・Step 3 自動流し込み・エラー時コピーフォールバック・無料枠写真送信注記の追加 ＋ テスト | Tier 1（`npm run check` ＋ `npm run test:ui`）＋ **Tier 2/3 実機確認**（Pixel 9a カメラ/写真選択〜自動解析〜3:4 プレビュー〜保存） | PR 3 完了後 ＋ **§7.2 の実写真精度事前検証ゲート通過後** |

---

## 7. 完了条件（Definition of Done）と打ち止め基準

### 7.1 本設計書 PR（PR 0：docs-only）の完了条件
- [ ] 本設計書に、検討結果の判断・方式 A（Pages Functions プロキシ）・キー管理と混入防止・無料枠データ利用の明示・フォールバック設計・PR 分割・完了条件が網羅されていること。
- [ ] コード変更を含まない docs-only PR であること。
- [ ] `npm run check` が exit code 0（Broken Path Guard・Secret Guard 含む）で通過すること。

### 7.2 PR 4（単一登録・写真送信）着手前の事前検証ゲート
PR 4 のコード実装に入る前に、実際の服写真（A4 白用紙あり 3〜5 枚：シャツ・パンツ・濃紺系や淡色系の境界色を含む）を用いて対象モデル（Helium 無料枠）で以下を確認する。
1. **JSON 構文・スキーマ適合:** `parseSyncInputJson` および `validateSingleClosetItem` をエラーなく通過する割合が実用レベルであること。
2. **13 色パレット判定精度:** 濃紺／ブルー／淡青、白／生成り／ベージュ等の奥様 NG 境界色で致命的な誤判定が多発しないこと。
3. **A4 実寸目安 ＆ `cropBox` 精度:** 3:4 切り抜き結果で服が大きく見切れたり背景ばかりになったりしないこと（軽微なズレは Step 3 プレビューで確認・微修正可能であること）。
4. **相性ルール遵守:** `officeRecommendIds` / `remoteRecommendIds` と `ngIds` の重複や存在しない ID の捏造が起きないこと。

### 7.3 各実装 PR（PR 1〜4）共通の完了条件
- [ ] `npm run check` が exit code 0 で通過すること（`validate-data` / `test-sync` / `build`）。
- [ ] UI を変更する PR（PR 3・PR 4）で `npm run test:ui` が通過し、モバイル（Pixel 9a）のタップ領域 44×44px・横はみ出しなし・コンソールエラー 0 が保たれていること。
- [ ] `gas/Code.gs` を変更していないこと（変更不要の確認）。
- [ ] API 未設定（Preview 環境／ローカルテスト）において既存のコピー方式が 100% そのまま動作し、エラーやコンソール警告を出さないこと。
- [ ] 朝モード（0ms 即決）のコードパスおよび起動・描画速度に一切影響しないこと。

### 7.4 全体リリース完了条件（PR 4 マージ後）
- [ ] Google AI Studio の **Billing 未紐付けプロジェクト**から発行した `GEMINI_API_KEY` と対象モデル ID `GEMINI_MODEL` が、Cloudflare Pages の Production Secret のみに登録され、Preview 環境には未登録であること。
- [ ] [site/privacy.html](../site/privacy.html) の更新版が GitHub Pages へ公開反映済みであること。
- [ ] 本番環境（Pixel 9a / Mac mini）で以下を実機確認済みであること：
  1. Preview 環境で `/api/gemini` が 404（Fail-Closed）となり、コピー方式のみで正常動作すること。
  2. 本番環境で買い足し相談（テキスト）が応答し、コピー方式へもワンタップで切り替えられること。
  3. 本番環境で新規 1 着登録（写真 1 枚）が自動解析され、Step 3 確認パネル・3:4 切り抜きプレビューを経て正常に登録・Drive 同期できること。
  4. ネットワーク切断（オフライン）や 429 相当エラー時に、下書き写真・メモが失われずコピー方式へフォールバックできること。

### 7.5 打ち止め・撤退基準（リスク管理）
- **PR 4 着手前ゲート不通過時:** PR 3（買い足し相談 API）までで打ち止めとし、単一登録もコピー方式を維持する（PR 1〜3 は独立して価値が残る）。
- **無料枠の大幅縮小・モデル廃止・障害多発時:** Cloudflare Pages Production Secret の `GEMINI_API_KEY` を削除して再デプロイするだけで、コード変更なしに全端末が即座に Fail-Closed → コピー方式へ安全に切り替わる（ゼロダウンタイム撤退が可能）。
