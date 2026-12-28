# Smart Closet インフラ構成・運用リファレンス (`docs/OPERATIONS.md`)

本ドキュメントは、Smart Closet (`smart-closet`) のインフラストラクチャ構成、Cloudflare Pages / Zero Trust / Google Cloud OAuth / GAS の接続関係、環境変数・シークレットの保管場所（正本）、運用手順（合言葉ローテーション・家族追加・復旧手順）、および検証レイヤーと実機確認チェックリスト（正本）を記録・再現するためのリファレンスである。

---

## 1. システム全体アーキテクチャ & 接続関係図

```mermaid
flowchart TD
    subgraph Client["端末 (Pixel 9a / Mac mini)"]
        PWA["Smart Closet PWA (React + Vite)"]
        Local["localStorage (0ms即決)"]
        IDB["IndexedDB (服の写真Blobs)"]
    end

    subgraph CF["Cloudflare Edge Infrastructure"]
        CFA["Cloudflare Access (Zero Trust)<br/>アプリ: smart-closet-production<br/>認証: Google OAuth 2.0<br/>セッション: 1か月"]
        Pages["Cloudflare Pages (smart-closet)<br/>URL: smart-closet-djw.pages.dev"]
        Func["Pages Functions (/api/bootstrap-config)<br/>※Production Secret (URL/合言葉/許可メール/Access検証設定) 保持<br/>※Access JWT (RS256) 暗号検証実施"]
        GeminiFunc["Pages Functions (/api/gemini・PR 2 予定)<br/>※Production Secret (GEMINI_API_KEY / GEMINI_MODEL)<br/>※Free Tier 専用・グラウンディング無効固定"]
    end

    subgraph GoogleCloud["Google Cloud / Google Workspace"]
        OAuth["Google Cloud OAuth 2.0<br/>プロジェクト: cloudflare-access"]
        GeminiAPI["Google Gemini API (Free Tier・PR 2 予定)<br/>※Cloud Billing 未紐付けプロジェクト"]
        GAS["Google Apps Script Web App<br/>(gas/Code.gs)<br/>認証: Fail-Closed validateToken"]
        Sheet[("Google スプレッドシート<br/>・wear_history<br/>・wife_ng<br/>・analytics<br/>・meta_config (正本)")]
        Drive[("Google ドライブ (非公開)<br/>写真フォルダ: SmartCloset_Photos<br/>{ID}.jpg")]
    end

    Client -->|1. HTTPS リクエスト| CFA
    CFA -->|2. Google ログイン認証| OAuth
    CFA -->|3. 認証ヘッダー付与| Pages
    Pages --> PWA
    PWA -.->|初回未設定時: GET /api/bootstrap-config| Func
    Func -.->|URL & 合言葉を配布 (no-store)| PWA
    PWA -.->|任意明示実行時 (PR 3〜4 予定): POST /api/gemini| GeminiFunc
    GeminiFunc -.->|x-goog-api-key ヘッダー| GeminiAPI
    PWA <-->|バックグラウンド同期 (Push/Pull)| GAS
    GAS <--> Sheet
    GAS <--> Drive
    PWA <-->|写真Blobs保存・取得| IDB
    PWA <-->|日常データ記録| Local
```

---

## 2. データの正本 (Single Source of Truth) 一覧

| 設定・データ項目 | 正本の保管場所 (Single Source of Truth) | PWA への反映・同期経路 | 備考 |
| :--- | :--- | :--- | :--- |
| **服マスタデータ** | Git リポジトリ (`src/data/closet.json`) | ビルド時に静的バンドル | 24着の初期定義・採点・相性マトリクス |
| **GAS ソースコード** | Git リポジトリ (`gas/Code.gs`) | `clasp push` で Apps Script プロジェクトへ反映 | コード単体で完結する Single Source of Truth |
| **GAS ウェブアプリ URL** | Google Apps Script デプロイ設定<br/>＋ Cloudflare Pages Production Secret (`GAS_WEB_APP_URL`) | Pages Functions `/api/bootstrap-config` 経由で PWA に自動ブートストラップ | 公開リポジトリやビルド成果物には非公開 |
| **シークレット合言葉** | スプレッドシート `meta_config` シート (`secretToken`)<br/>＋ Cloudflare Pages Production Secret (`GAS_SECRET_TOKEN`) | Pages Functions `/api/bootstrap-config` 経由で PWA に自動ブートストラップ | GAS の Fail-Closed 認証に必須 |
| **写真フォルダ ID** | スプレッドシート `meta_config` シート (`imageFolderId`) | GAS 初回同期 (Pull/Push) のレスポンスから PWA へ自動配信 | **Cloudflare 側では二重管理せず、スプレッドシートのみを唯一の正本とする** |
| **服の写真実体** | Google ドライブ非公開フォルダ (`SmartCloset_Photos`) | GAS `fetchImages` 経由で Base64 取得し端末の `IndexedDB` へキャッシュ | Git リポジトリには一切コミットしない完全プライベート構成 |
| **着用履歴・奥様NG** | スプレッドシート (`wear_history`, `wife_ng`) ＋ 端末 `localStorage` | GAS 双方向マージ (LWW + Tombstones) で Pixel ⇔ Mac 間自動同期 | オフライン時は保留し次回接続時に自動同期。<br/>※管理タブのバックアップ JSON（`ClosetBackupData`）にも `wearHistory` と `wifeNgPairs`（登録日付き）が含まれ、アプリ内復元時は対応 Tombstone を解除してクラウド同期へ定着させる。スプレッドシートの版数履歴からの復旧手順は §4.5 参照。 |

---

## 3. 構築済みインフラ設定実績（2026-10-25 構築・検証済み）

### 3.1 Cloudflare Pages
- **プロジェクト名:** `smart-closet`
- **本番 URL:** `https://smart-closet-djw.pages.dev`
- **GitHub 連携:** GitHub App `Cloudflare Workers and Pages` を「Only select repositories」で `tahosook/smart-closet` のみに限定認可。
- **ビルド設定:**
  - ビルドコマンド: `npm run build`
  - 出力ディレクトリ: `dist`
  - フレームワークプリセット: `None` (Vite)
  - PWA 更新配信設定: `public/_headers` で `/`, `/index.html`, `/sw.js`, `/workbox-*.js`, `/manifest.webmanifest` に `Cache-Control: no-cache, no-store, must-revalidate` を指定し、`vite.config.ts` の `navigateFallbackDenylist` に `/^\/api\//` と `/^\/cdn-cgi\//` を設定（Cloudflare Access 認証コールバック横取り防止）。アプリ側（`src/utils/pwaUpdate.ts`）は復帰時・60分ごとに更新確認を行い、新版有効化時に自動リロードする。
- **ビルド環境変数 (Production / Preview 共通):**
  - `NODE_VERSION`: `26`（※Cloudflare Pages ダッシュボード側の環境変数設定と揃えて維持）
  - `VITE_BASE_PATH`: `/`
- **ランタイム環境変数 / Secret (★Production 環境のみ登録、Preview 環境には未登録):**
  - `GAS_WEB_APP_URL`: デプロイ済み GAS ウェブアプリの URL (Encrypted)
  - `GAS_SECRET_TOKEN`: スプレッドシート `meta_config` と一致するシークレット合言葉 (Encrypted)
  - `ALLOWED_EMAILS`: `tahosook@gmail.com` (Encrypted)
  - `CF_ACCESS_TEAM_DOMAIN`: `https://smart-closet-djw-pages.cloudflareaccess.com` (Encrypted / Plaintext) — Access JWT の `iss` 検証および JWKS（`/cdn-cgi/access/certs`）取得元
  - `CF_ACCESS_AUD`: `smart-closet-production` の Application Audience (AUD) Tag (Encrypted) — Access JWT の `aud` 検証用
  - **（PR 2 導入予定・[docs/GEMINI_API_DESIGN.md](./GEMINI_API_DESIGN.md) 参照）Gemini API プロキシ用 Secret（Production のみ・Preview 未登録維持）:**
    - `GEMINI_API_KEY`: Google AI Studio（**Cloud Billing 未紐付けの Free Tier 専用プロジェクト**）発行の API キー (Encrypted)
    - `GEMINI_MODEL`: 使用する無料枠モデル ID（Plaintext / Encrypted）
  - *※ Preview 環境ではこれらが未登録のため `/api/bootstrap-config` および `/api/gemini`（予定）は 404 となり、安全に手入力／コピー方式モードへフォールバックします。また、Production でも必須環境変数が揃わない場合は Fail-Closed で 404 を返します。*

### 3.2 Cloudflare Zero Trust (Access)
- **プラン:** Free プラン（支払い方法として Google Pay 登録済み、現時点で課金なし）
- **チーム名:** `smart-closet-djw-pages`
- **チームドメイン:** `https://smart-closet-djw-pages.cloudflareaccess.com`
- **Access アプリケーション:**
  - アプリケーション名: `smart-closet-production`
  - アプリケーションタイプ: `Self-hosted`
  - アプリケーションドメイン: `smart-closet-djw.pages.dev` (パス空欄＝ドメイン全体を保護)
  - セッション期間: `1か月 (1 month)`
- **アクセスポリシー:**
  - ポリシー名: `Allow tahosook only`
  - Action: `Allow`
  - Include ルール: `Selector: Emails` / `Value: tahosook@gmail.com`

### 3.3 Google Cloud (Identity Provider / OAuth 2.0)
- **Cloudflare Access 側の設定:** Zero Trust > Settings > Authentication > Login methods に `Google` を追加済み。
- **Google Cloud プロジェクト:** `cloudflare-access`
- **OAuth 2.0 クライアント ID / シークレット:**
  - 保管場所: Google Cloud Console (APIs & Services > Credentials) および Cloudflare Zero Trust Authentication 設定画面
  - 承認済みのリダイレクト URI: `https://smart-closet-djw-pages.cloudflareaccess.com/cdn-cgi/access/callback`
- **OAuth 同意画面ステータス:** **「本番公開 (In Production)」**（Testing 時の7日リフレッシュトークン失効を回避するため移行済み）
  - ユーザー制限の正本: Cloudflare Zero Trust Access ポリシー（`Allow tahosook only`）および Pages Production Secret `ALLOWED_EMAILS`（`tahosook@gmail.com`）で許可アカウントのみに限定（Testing 時代のテストユーザー限定運用は廃止）
  - アプリケーション ホームページ: `https://tahosook.github.io/smart-closet/`
  - プライバシー ポリシー リンク: `https://tahosook.github.io/smart-closet/privacy.html`
  - 承認済みドメイン: `tahosook.github.io`（※ `github.io` は Public Suffix List のため `tahosook.github.io` を登録。Cloudflare Access の Redirect URI 用に `cloudflareaccess.com` 等も維持）

### 3.4 GitHub Pages（OAuth 同意画面用の公開案内ページ専用）
- **PWA 本体の GitHub Pages 公開は廃止維持:** 旧デプロイワークフロー（`.github/workflows/deploy.yml`）による PWA 本体の GitHub Pages 配信は廃止済みであり、PWA 本体は引き続き Cloudflare Pages（`https://smart-closet-djw.pages.dev`）＋ Cloudflare Access でのみ提供する。
- **公開案内ページとしての運用:** Google OAuth 同意画面が要求する公開ホームページおよびプライバシーポリシーを提供するため、`site/`（`site/index.html`, `site/privacy.html`, `site/icon.svg`）を `.github/workflows/deploy-pages.yml` 経由で GitHub Pages（`https://tahosook.github.io/smart-closet/`）にデプロイする。
- **公開範囲の原則:** `site/` にはアプリ概要とプライバシーポリシーのみを配置し、PWA 本体・服マスタデータ・個人データ・シークレットは一切含めない。
- **PR 時の静的検証（デプロイなし）:** `site/**` や検証機構を変更する PR では、読み取り専用ワークフロー（`.github/workflows/site-verify.yml`）が `npm run validate-site`（`scripts/validate-site.mjs`）を実行し、必須ファイル・許可拡張子・HTML 構文・相対リンク整合性・静的セキュリティ・シークレット／メール非含有を検証する（PR ではデプロイを実行せず、`main` 反映時の `.github/workflows/deploy-pages.yml` でもデプロイ直前に同一検証をゲート実行する）。

### 3.5 インフラ設定の定期再検証ルール
2026-10-25 の初期構築設定が時間経過や仕様変更でドリフト・失効することを防ぐため、以下のタイミングで設定状態と動作を再検証します。

| 検証タイミング（いつ） | 対象コンポーネント | 確認・実施する具体的内容（何を） | 異常時の対応 |
| :--- | :--- | :--- | :--- |
| **月次（毎月1日頃：Access セッション 1か月の満了に伴う再ログイン時）** | **Cloudflare Access & Google OAuth** | 1. Pixel 9a / Mac mini で Access のセッション期限切れ後に Google ログイン画面へ正常にリダイレクトされ、再認証が通過するか確認。<br/>2. Google Cloud Console (`cloudflare-access`) の OAuth 同意画面ステータス（「In Production」）が維持されているか確認。 | OAuth エラー時は Google Cloud Console の Credentials / Redirect URI と Zero Trust > Settings > Authentication > Login methods (`Google`) の Client ID / Secret を再照合。 |
| **四半期ごと（1月・4月・7月・10月の月初）および設定変更時** | **Cloudflare Pages Secrets & スプレッドシート `meta_config` の整合** | 1. Cloudflare Pages (`smart-closet`) の Production Secret（`GAS_WEB_APP_URL`, `GAS_SECRET_TOKEN`, `ALLOWED_EMAILS`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`、および PR 2 導入後の `GEMINI_API_KEY` / `GEMINI_MODEL`）が登録・暗号化維持されており、Preview 環境には未登録のままであることを確認。<br/>2. スプレッドシート `meta_config` シートの `secretToken`・`imageFolderId` が意図した正本値と一致しているか確認。<br/>3. クラウド同期モーダルの「☁️ クラウドから設定を自動取得」を実行し、`/api/bootstrap-config` から正常に設定が配布され「今すぐ同期」が成功するか確認。<br/>4. （PR 2 導入後）Google AI Studio で `GEMINI_API_KEY` のプロジェクトに Cloud Billing が未紐付けのまま維持されていることを確認（年 1 回・10 月の定期棚卸し時にキーローテーションも実施）。 | 不一致がある場合は §4.1（または §4.6）の手順に従って正本値を揃え、Pages の「Retry deployment」を実行。 |
| **半年ごと（4月・10月の衣替え・全体見直し時）** | **Access ポリシー & GitHub 連携権限** | 1. Cloudflare Zero Trust > Access > Applications (`smart-closet-production`) の Include ルールが許可メールアドレスのみに限定されているか確認。<br/>2. GitHub App `Cloudflare Workers and Pages` の認可対象リポジトリが `tahosook/smart-closet` のみに限定されているか確認。 | 意図しないアカウントやリポジトリが含まれている場合は即座に削除し、§4.1 の合言葉ローテーションを実施。 |

### 3.6 依存関係の自動更新（Dependabot）と GitHub セキュリティ設定
依存更新 PR を自動で受け取りつつ既存検証を弱めず安全に運用するため、[.github/dependabot.yml](../.github/dependabot.yml) で以下を構成する。

- **対象・スケジュール・PR 上限:**
  - `npm`: 週次（月曜 08:00 `Asia/Tokyo`）、`open-pull-requests-limit: 3`。
  - `github-actions`: 週次（月曜 08:15 `Asia/Tokyo`）、`open-pull-requests-limit: 3`（グループ化せず個別 PR）。
- **npm グループ化方針（`minor` / `patch` のみ単一グループ化、`major` は個別 PR）:**
  - `npm-minor-and-patch`: `patterns: ["*"]`（全 npm 依存パッケージの `minor` / `patch` 更新を 1 つの PR に集約）
- **不変条件（絶対制約）:**
  - 既存の検証（`check` の `npm run check` および `ui-verify` の Playwright 実ビルド検証・証跡生成）は Dependabot PR でも一切スキップ・緩和しない。
  - **自動マージ禁止:** `allow_auto_merge: false` を維持し、auto-merge ワークフローは追加しない。すべての更新 PR は CI 通過後に人間が差分を確認して手動マージする。
  - `ui-verify-comment` ジョブは Step Summary 出力を常に維持しつつ、Dependabot 初回 PR 等の read-only `GITHUB_TOKEN`（HTTP 403）の場合のみ PR 固定コメントの投稿・更新をスキップして正常終了する（403 以外の API エラーは従来どおり失敗させる）。
  - ワークフローの `concurrency` により、Dependabot の rebase や連続 push 時は古い `pull_request` ランを自動キャンセルし、`main` push は非キャンセルで完走させる。
- **GitHub UI チェックリスト（repo ファイル追加だけでは有効化されない項目）:**
  - **Advanced Security:** `Dependabot alerts` および `Dependabot security updates` を Enable（導入時は未有効のため GitHub UI から有効化する）。
  - **General:** `Allow auto-merge` が OFF のままであることを確認。
  - **Actions > General:** `Workflow permissions` が `Read repository contents and packages permissions`、`Allow GitHub Actions to create and approve pull requests` が OFF のままであることを確認。
  - **Rulesets / Branch Protection（将来導入時）:** required checks は `check` と `ui-verify` のみを対象とし、PR コメント専用ジョブ `ui-verify-comment` は required checks に含めない。
- **将来の機械的 PR 本文チェック導入時の fail-closed 免除設計基準:**
  - 現時点で本リポジトリに機械的な PR 本文チェックは未導入のため新設しない。将来導入する場合は、`dependabot[bot]`（`type === 'Bot'`）かつ同一リポジトリ発の `dependabot/*` ブランチであることを検証した上で、以下の **両方** を `git diff --name-status --no-renames -z` の厳密照合で免除対象とする（条件逸脱や取得失敗時は fail-closed で免除しない）:
    1. `npm` 更新: `dependabot/npm_and_yarn/*` かつ変更がルート直下の `package.json` / `package-lock.json` の `M` 変更のみ。
    2. `github-actions` 更新: `dependabot/github_actions/*` かつ変更が既存の `.github/workflows/*.yml` の `M` 変更のみ。

---

## 4. 運用手順ランブック

### 4.1 シークレット合言葉 (`secretToken`) の脅威モデル・ローテーション方針・漏洩時対応

#### 脅威モデルと合言葉の役割
- **二重防御における位置づけ:**
  1. **フロントエンド（PWA ＆ `/api/bootstrap-config`）:** Cloudflare Access（Google OAuth 2.0）でエッジ保護した上で、Pages Function 側でも Access JWT（`Cf-Access-Jwt-Assertion` / `CF_Authorization`）の RS256 署名・`iss`（`CF_ACCESS_TEAM_DOMAIN`）・`aud`（`CF_ACCESS_AUD`）・`exp`/`nbf`・`email` 一致および `ALLOWED_EMAILS` を暗号検証（Fail-Closed）し、多層防御でオーナー（および明示的に追加した家族）以外のアクセスを遮断します。
  2. **バックエンド（GAS Web アプリ `gas/Code.gs`）:** GAS Web アプリはブラウザから CORS Simple Request で直接通信する仕様上、デプロイ設定が「アクセスできるユーザー: 全員」となります。そのため、万が一 GAS の実行 URL（`https://script.google.com/macros/s/.../exec`）が外部に知られるか推測された場合でも、第2の防壁として `meta_config` シートの `secretToken` による **Fail-Closed 認証（`validateToken`）** が機能し、正しい合言葉を持たないリクエスト（データの読み書き・写真の取得／アップロード／削除）をすべて拒否します。
- **保護対象と限界:**
  - `secretToken` と `GAS_WEB_APP_URL` が**同時に**第三者へ漏洩した場合、その第三者は GAS エンドポイントへ直接リクエストを送ることで、スプレッドシートのデータ（着用履歴・奥様NG・カスタム服データ）および Google ドライブ非公開フォルダ内の服写真へアクセス可能になります（Google アカウント自体の他ファイルにはアクセス不可ですが、GAS に付与された権限範囲の操作が可能になります）。

#### ローテーション方針と漏洩時の対応（「いつ・何を確認／実施するか」）

| トリガー（いつ） | 確認すること（何を） | 実施するアクション（どうするか） |
| :--- | :--- | :--- |
| **① 定期ローテーション（年1回：毎年10月のインフラ棚卸し時）** | ・直近1年間の同期エラー有無<br/>・スプレッドシート `meta_config` と Cloudflare Pages Production Secret の稼働状態 | 下部の「ローテーション実行手順（1〜3）」を実施し、新しい合言葉へ更新する。 |
| **② 端末の紛失・盗難・譲渡・廃棄時（発生時即時）** | ・紛失端末でログインしていた Google アカウントのセッション状態<br/>・スプレッドシート（`wear_history`, `wife_ng`, `meta_config`）および写真フォルダ（`SmartCloset_Photos`）に不審な書き換え・削除がないか | 1. Google アカウントの「デバイス」管理画面から紛失端末をログアウトさせる。<br/>2. Cloudflare Zero Trust > Access > Applications でセッションを無効化（Revoke）する。<br/>3. 下部の「ローテーション実行手順（1〜3）」を即座に実施して旧合言葉を無効化する。 |
| **③ 合言葉または GAS URL の漏洩疑い時（Git への誤コミット、画面共有・スクショへの映り込み、共有家族アカウントの変更時など・発生時即時）** | 1. `npm run validate-data`（Secret Guard）の検出結果と Git コミット履歴。<br/>2. スプレッドシートの「変更履歴（版数履歴）」および Google ドライブの「アクティビティ」で、意図しない日時・内容のアクセスや改ざんがないか確認。 | 1. **合言葉の即時無効化:** スプレッドシート `meta_config` の `secretToken` を直ちに新しい値へ書き換える（この瞬間に旧合言葉による通信は即座に拒否される）。<br/>2. **GAS URL も漏洩した場合:** Apps Script エディタの「デプロイを管理」で既存デプロイをアーカイブ（無効化）し、「新しいデプロイ」で新 URL を発行した上で、Cloudflare Pages の `GAS_WEB_APP_URL` も併せて更新する。<br/>3. 下部の「ローテーション実行手順（2〜3）」を完了させ、万一データ改ざんがあった場合は §4.5 の復旧手順でスプレッドシートを復元する。 |

#### ローテーション実行手順
合言葉を変更（ローテーション）する場合は、保管場所である **以下の2か所を同じ新しい合言葉に更新** します（新しい合言葉はアプリのクラウド同期モーダル ＞ セットアップガイド内の「合言葉を再生成」ボタン等で生成可能）：

1. **スプレッドシートの `meta_config` シートを更新:**
   - スプレッドシートを開き、`meta_config` シートの `secretToken` 行（通常2行目）の B列（値）に新しい合言葉を入力します（※この時点で旧合言葉による通信は即座に拒否されます）。
2. **Cloudflare Pages の Production Secret を更新:**
   - Cloudflare Dashboard > Workers & Pages > `smart-closet` > Settings > Variables and Secrets を開きます。
   - Production の `GAS_SECRET_TOKEN` を新しい合言葉に書き換えて保存します。
   - **Deployments** タブを開き、最新デプロイの三点リーダーメニューから **「Retry deployment」** を実行して Functions に反映させます。
3. **クライアント端末への反映と動作確認:**
   - Pixel 9a や Mac mini でアプリを開き、雲アイコン（クラウド同期モーダル）＞「接続設定」の「☁️ クラウドから設定を自動取得」ボタンをタップすると、新しい合言葉に即座に切り替わります（または手動入力して「設定を保存」）。
   - 続けて「今すぐ同期」をタップし、エラーなく「同期完了しました」と表示されることを確認します。

---

### 4.2 将来ユーザー（信頼できる家族等）を追加する際の手順
将来、信頼できる家族などに同じワードローブ・着用履歴データを共有する場合、以下の **2か所** の設定を追加します（人ごとにデータを分離するマルチテナント化は不要で、同じデータを共有する前提です）。

> [!NOTE]
> **OAuth 同意画面が「In Production」であることの運用上の位置づけ:**
> 現在 Google Cloud の OAuth 同意画面は **「本番公開 (In Production)」** に移行済みのため、Google Cloud Console 側の「Test users」追加は不要です。アクセス許可は Cloudflare Zero Trust（エッジ認証）と Cloudflare Pages の `ALLOWED_EMAILS`（Pages Function の JWT 検証）の 2 段階で制御します。

1. **Cloudflare Zero Trust (`smart-closet-production` アプリケーション):**
   - Cloudflare Zero Trust Dashboard > Access > Applications > `smart-closet-production` を開きます。
   - Policies タブで対象ポリシーを編集し、Include ルールの Emails に家族のメールアドレスを追加します。
2. **Cloudflare Pages (`smart-closet` プロジェクト):**
   - Workers & Pages > `smart-closet` > Settings > Variables and Secrets を開きます。
   - Production の `ALLOWED_EMAILS` をカンマ区切りで更新します（例: `tahosook@gmail.com,family@example.com`）。
   - **Deployments** タブから **「Retry deployment」** を実行して反映します。
3. **反映確認:**
   - 家族のスマートフォン等のブラウザで `https://smart-closet-djw.pages.dev` にアクセスし、Google ログインを通過すると、手入力不要で同期設定が自動プロビジョニングされ、同じクローゼットデータが表示されます。

---

### 4.3 `gas/Code.gs` マージ後の手動デプロイ・本番検証手順
`gas/Code.gs` の変更は、GitHub へマージしただけでは本番の Google Apps Script Web アプリには反映されません。`gas/Code.gs` を変更する PR のマージ後は、必ず以下の手順で**既存のデプロイを新バージョンに更新**し、本番検証を実施してください。

> [!WARNING]
> **新規デプロイ作成の禁止（URL 不変の原則）:**
> 「新しいデプロイ」を作成するとウェブアプリ URL が変わってしまい、Cloudflare Pages の `GAS_WEB_APP_URL` や各端末の設定と不整合を起こします。必ず**既存のデプロイを編集して新バージョンを割り当てる**ことで、デプロイ URL を不変に保ってください。

1. **`gas/Code.gs` の Apps Script プロジェクトへの反映:**
   - `clasp push` を実行するか、スプレッドシートの「拡張機能」>「Apps Script」エディタを開き、マージ後の最新の `gas/Code.gs` 全文を貼り付けて保存（`Cmd+S` / `Ctrl+S`）します。
2. **既存 Web アプリ デプロイの新バージョンへの更新（URL 不変）:**
   - Apps Script エディタ右上の **「デプロイ」>「デプロイを管理」** を開きます。
   - 現在稼働中のウェブアプリ デプロイを選択し、右上の鉛筆アイコン（編集）をクリックします。
   - 「バージョン」ドロップダウンで **「新バージョン」** を選択し、**「デプロイ」** をクリックして完了します（※「デプロイ」>「新しいデプロイ」は選択しないこと）。
   - 表示されるウェブアプリ URL が従来と変わっていないことを確認します。
3. **デプロイ後の本番検証手順:**
   - **① トークンなし GET による Fail-Closed 認証エラー確認:**
     ブラウザ（シークレットウィンドウ等）または `curl -L "<GAS_WEB_APP_URL>"` で、トークンパラメータを付与せずに本番ウェブアプリ URL へ GET リクエストを送ります。Fail-Closed 認証が機能し、以下の認証エラー JSON が返ることを確認します。
     ```json
     {"ok":false,"error":"認証エラー: トークンが無効または未設定です"}
     ```
   - **② 実機での手動同期確認:**
     Pixel 9a または Mac mini で本番アプリ（`https://smart-closet-djw.pages.dev`）を開き、クラウド同期モーダルから **「今すぐ同期」** を押下して、エラーなく双方向同期が完了することを確認します。

---

### 4.4 GAS および Cloudflare Pages のロールバック手順
デプロイ後に不具合や同期エラーが発覚した場合は、影響範囲に応じて以下の手順で即座にロールバック（切り戻し）を実施します。

#### A. Google Apps Script (`gas/Code.gs`) のロールバック手順（URL 不変）
1. **方式1：Apps Script の「デプロイを管理」から旧バージョンへ即時切り戻す（最速・推奨）:**
   - スプレッドシートの「拡張機能」>「Apps Script」を開き、右上の **「デプロイ」>「デプロイを管理」** を開きます。
   - 現在稼働中のウェブアプリ デプロイを選択し、右上の鉛筆アイコン（編集）をクリックします。
   - 「バージョン」ドロップダウンから、問題なく稼働していた **1つ前のバージョン番号** を選択し、**「デプロイ」** をクリックします（ウェブアプリ URL は変わりません）。
2. **方式2：Git 上の正常な `gas/Code.gs` から新バージョンとして再デプロイする:**
   - Git で問題のあるコミットを `git revert` するか、正常稼働していたコミットの `gas/Code.gs` を取得します。
   - §4.3 の手順 1〜2 に従い、Apps Script エディタへ貼り付けて保存し、既存デプロイの「新バージョン」としてデプロイします。
3. **切り戻し後の本番確認:**
   - §4.3 の手順 3（① トークンなし GET での Fail-Closed 認証エラー確認、② 実機での「今すぐ同期」成功確認）を実施し、正常復旧を確認します。

#### B. Cloudflare Pages（フロントエンド PWA / Pages Functions）のロールバック手順
1. **方式1：Cloudflare Dashboard から過去の正常デプロイへ即時 Rollback する（最速・数秒で反映）:**
   - Cloudflare Dashboard > Workers & Pages > `smart-closet` > **Deployments** タブを開きます。
   - Production デプロイ履歴の中から、切り戻したい正常なデプロイの右端にある三点リーダーメニュー（`...`）をクリックし、**「Rollback to this deployment」** を選択して確定します。
   - *※注意: Cloudflare Pages の即時 Rollback はビルド成果物と Functions コードを当時の状態に戻しますが、Settings > Variables and Secrets の環境変数・Secret 値は現在の設定が維持されます。Secret 変更起因の障害の場合は Secret 値も戻した上で「Retry deployment」を実行してください。*
2. **方式2：GitHub の `main` ブランチで Revert PR をマージする（恒久対応）:**
   - 即時 Rollback 後に `main` ブランチへ別コミットが push されると再び最新状態がデプロイされるため、恒久的には GitHub 上で該当 PR の **Revert PR** を作成・マージして Git の正本履歴と本番デプロイを一致させます。
3. **切り戻し後の端末反映確認:**
   - Pixel 9a / Mac mini でアプリを再読み込み（PWA Service Worker の更新反映のため必要に応じてタスクキルまたはスーパーリロード）し、画面表示および操作が正常であることを確認します。

---

### 4.5 着用履歴・奥様NGの誤消去・破損時の復旧手順

#### 前提知識：バックアップ JSON の対象範囲と「全履歴をクリア」の伝播仕様
1. **アプリのバックアップ JSON に含まれるもの:**
   - 管理タブ ＞「💾 データバックアップ（JSON保存・コピー・復元）」で出力される JSON は `ClosetBackupData` スキーマです。
   - ここには本来の相性データ（未マージの `items`）と分離して、**着用履歴（`wearHistory`）** および **登録日（`createdAt`）を含む独立した奥様NG一覧（`wifeNgPairs`）** が含まれます（`items` のみで `ngIds` に奥様NGがマージされた旧形式のバックアップも従来どおり復元可能）。
   - 手元にバックアップ JSON がある場合は、管理タブ ＞「💾 データバックアップ」内の復元 UI から復元でき、対応する削除 Tombstone の解除マーカー（`wearHistoryRestoredAt`, `restoredWearMap`, `restoredWifeNgMap`）が GAS へ送信されるため、同期後も復元データが定着します。バックアップ JSON が手元にない場合は、以下の **Google スプレッドシート（`wear_history` シートおよび `wife_ng` シート）の版数履歴（変更履歴）** から復旧できます。
2. **「全履歴をクリア」や個別削除が全端末・スプレッドシートへ伝播する仕組み（Sync Tombstone）:**
   - 着用履歴モーダルで **「全履歴をクリア」**（または履歴の個別削除、奥様NGの解除）を実行すると、端末の `localStorage`（`smart_closet_sync_tombstones`）に削除タイムスタンプ（墓標：`wearHistoryClearedAt`、`deletedWearMap`、`deletedWifeNgMap`）が記録され、バックグラウンド Push によってスプレッドシートの `meta_config` シート内の `syncTombstones` 行へ永続化されます。
   - その後、別の端末（例: Pixel で全消去した後の Mac）が同期（Push/Pull）を行うと、サーバーの `syncTombstones` に記録された削除時刻（`wearHistoryClearedAt` 等）以前の古いデータはすべて「削除済み」としてフィルタリングされ、**全端末およびスプレッドシートから一斉に消去されます（古い端末から勝手に復活しないための LWW + Tombstone 設計）。**

> [!CAUTION]
> **復旧時の最重要ポイント（Tombstone の同時リセット）:**
> 誤って「全履歴をクリア」や奥様NG解除を行った後にスプレッドシートのデータだけを戻しても、端末側または `meta_config` シート側に**削除墓標（`syncTombstones`）が残っていると、次回同期時に「削除時刻より前のデータ」と判定されて再び自動消去されてしまいます。** 復旧時は必ず以下の手順どおりに `meta_config` の `syncTombstones` と端末側の状態を処理してください。

#### 復旧手順（スプレッドシートの版数履歴から戻す手順）

1. **全端末の自動同期の一時停止（またはアプリを閉じる）:**
   - 作業中に端末から削除墓標が再送信されるのを防ぐため、手元の端末（Pixel 9a / Mac mini）でクラウド同期モーダル ＞「接続設定」の「自動同期」チェックを一旦外して保存するか、ブラウザのタブを閉じます。
2. **Google スプレッドシートの「変更履歴（版数履歴）」からデータを復元:**
   - PC で対象の Google スプレッドシートを開き、上部メニュー **「ファイル」>「変更履歴」>「変更履歴を表示」**（`Cmd+Option+Shift+H` / `Ctrl+Alt+Shift+H`）を開きます。
   - 右ペインのタイムラインから、誤消去や破損が発生する直前の正常な版を選択します。
   - **【原則推奨】方法B（対象シートのデータのみを戻す）:**
     着用履歴や奥様NGのデータのみの復旧が目的なら、`meta_config`（合言葉や画像フォルダID）を巻き戻さず安全に復旧できるため、**原則として方法Bを推奨**します。過去の版の `wear_history` シートや `wife_ng` シートの該当セル範囲をコピーし、現在のシートへ貼り付けて復旧します。
   - **方法A（スプレッドシート全体を過去版へ戻す場合）:**
     **【事前準備（必須）】** 「この版を復元」をクリックする**前**に、現在の `meta_config` シートを開き、A列 `syncTombstones` の B列（値）に含まれる `customClosetDataClearedAt` の数値タイムスタンプをメモ等に控えておきます（全体復元により過去の値に巻き戻るため、手順3で書き戻すのに使用します）。その後、変更履歴のタイムラインから上部の **「この版を復元」** をクリックして確定します（`wear_history`、`wife_ng`、`meta_config` のすべてが当時の状態に戻ります）。
3. **`meta_config` シートの確認と設定値・墓標の整合調整:**
   スプレッドシートの `meta_config` シートを開き、以下の点を確認・調整します。
   - **① 削除墓標（`syncTombstones`）の限定リセット（方法A・B共通）:**
     A列が `syncTombstones` の行を確認します。方法Bでシート行のみを戻した場合や、方法Aで復元した過去版に誤削除時の墓標が含まれている場合は、B列（JSON文字列）を編集し、**復旧対象に対応する墓標項目のみをリセット**します。
     - **リセットする項目:** `deletedWearMap` を `{}`、`deletedWifeNgMap` を `{}`、`wearHistoryClearedAt` を `0` に書き換えます。
     - **保持・復旧すべき項目（重要）:** カスタム服データ自体の復旧を行わない場合、B列全体を空欄にしたり、`customClosetDataClearedAt` および PR #50 で追加された復元保護マーカー（`wearHistoryRestoredAt`, `restoredWearMap`, `restoredWifeNgMap`）を消去してはいけません。
       - `customClosetDataClearedAt` を消去または過去の古い値に巻き戻すと、意図的に削除済みのカスタム服データが別端末や後続同期で再出現（ゾンビ復活）する原因になります。
         - **方法Bの場合:** 現在設定されている数値タイムスタンプをそのまま保持してください。
         - **方法Aの場合:** 全体復元により過去の値（または `0`）に巻き戻っているため、**手順2の復元前に控えておいた数値タイムスタンプ**を書き戻してください。
       - `wearHistoryRestoredAt`・`restoredWearMap`・`restoredWifeNgMap` は、オフライン端末に残存する古い削除墓標の再適用を防ぐ復元保護マーカーです（未設定時はそれぞれ `0` / `{}` / `{}`）。すでに設定されている場合はそのまま保持してください。
     *(設定例: `{"deletedWearMap":{},"deletedWifeNgMap":{},"wearHistoryClearedAt":0,"wearHistoryRestoredAt":<保持値または0>,"restoredWearMap":<保持値または{}>,"restoredWifeNgMap":<保持値または{}>,"customClosetDataClearedAt":<保持または控えておいた値>}`)*
   - **② `secretToken` および `imageFolderId` の整合確認（★方法Aを実行した場合に必須）:**
     方法Aでシート全体を過去版に戻した場合、`meta_config` の `secretToken` や `imageFolderId` も過去の値に戻ってしまいます。しかし Cloudflare Pages 側の Production Secret（`GAS_SECRET_TOKEN`）は自動で巻き戻らないため、値が食い違うと以降のすべての同期が認証エラーとなります。必ず `meta_config` の `secretToken` が Cloudflare Pages Production の `GAS_SECRET_TOKEN` と一致していること、および `imageFolderId` が現在の正しい写真フォルダIDであることを確認し、食い違いがある場合は現在の正本値へ書き直してください。
4. **誤消去を実行した端末のローカル墓標クリアと「シートから取り直す」の実行:**
   - 誤消去を実行した端末で、もし未送信の削除墓標が残っている（「未送信の変更があります」表示になっている）場合は、ブラウザの開発者ツール（Application > Local Storage）またはサイトデータ消去で `smart_closet_sync_tombstones` と `smart_closet_sync_dirty` を削除します（※これを残したまま同期すると、端末側の未送信墓標が再び Push されてしまいます）。
   - クラウド同期モーダルを開き、折りたたみ「詳細・復旧（個別でやり直す場合）」の中の **「📥 シートから取り直す」**（または未送信がない状態で「今すぐ同期」）をタップします。
   - 復元された着用履歴・奥様NGが端末に表示されることを確認し、手順1でオフにした場合は「自動同期」をオンに戻します。
5. **他方の端末への反映:**
   - もう一方の端末でもアプリを開き、「今すぐ同期」（または「📥 シートから取り直す」）を実行して、両端末ともに復旧後のデータで揃っていることを確認します。

---

### 4.6 `GEMINI_API_KEY` の管理・ローテーション・緊急停止手順（PR 2 導入後に適用）
`GEMINI_API_KEY` はブラウザ・`localStorage`・`IndexedDB`・GAS・スプレッドシート・バックアップ JSON・Git のいずれにも保持せず、Cloudflare Pages の Production Secret のみで管理する（設計正本: [docs/GEMINI_API_DESIGN.md](./GEMINI_API_DESIGN.md)）。

1. **定期ローテーション（年 1 回：毎年 10 月のインフラ棚卸し時）および漏洩疑い時:**
   - Google AI Studio（**Cloud Billing 未紐付けの Free Tier 専用プロジェクト**）で旧キーを無効化（漏洩疑い時は即時）し、新キーを発行する。
   - Cloudflare Dashboard > Workers & Pages > `smart-closet` > Settings > Variables and Secrets で Production の `GEMINI_API_KEY` を更新して保存する（Preview 環境には登録しない）。
   - **Deployments** タブから最新デプロイの **「Retry deployment」** を実行すると、全端末（Pixel 9a / Mac mini）で手入力不要のまま新キーへ切り替わる。
   - 漏洩疑いが Git 誤コミット起因の場合は `npm run validate-data`（Secret Guard の `AIza...` 検出）および Git 履歴を確認する。
2. **緊急停止・ゼロダウンタイム撤退（無料枠大幅縮小・モデル廃止・障害多発時）:**
   - Cloudflare Pages Production の `GEMINI_API_KEY` を削除し、**「Retry deployment」** を実行する。
   - `/api/gemini` は即座に Fail-Closed（404）を返し、コード変更なしで全端末が安全にコピー方式フォールバックへ切り替わる。

---

## 5. 検証レイヤーと実機確認チェックリスト（正本）

日常の PR ごとに人間が毎回実機（Pixel 9a / Mac mini）で定型確認を行う運用をやめ、**人間の関与を「例外・リリース時・主観（感触）の判断」へ寄せる**ための単一の正本（Single Source of Truth）である。PR テンプレート（[.github/pull_request_template.md](../.github/pull_request_template.md)）の P5 欄は本章を参照して判断・記入する。

### 5.1 基本方針
1. **SSOT は増やすより寄せる:** 実機確認・例外判定・主観チェックの基準は本章のみに集約し、別紙の QA ドキュメントは作らない。
2. **本番のみの確認はリリース・定期検証へ寄せる:** Cloudflare Access（Google OAuth）・`/api/bootstrap-config` の実シークレット・GAS 実デプロイ・Google Drive 写真同期・2端末間同期は、日常 UI/ロジック PR では検証せず、§3.5（定期再検証）および §4.3（GAS 変更時）・大型リリース時に実施する。
3. **主観は代行対象外:** 片手操作の押し心地、朝 1 秒で迷わない直感性、配色の違和感など人間の感覚・審美判断は自動化・AI 採点しない。

### 5.2 検証レイヤーの線引き（3層モデル）

| 層 | 実行タイミング | 担い手 | 検証範囲 |
| :--- | :--- | :--- | :--- |
| **Tier 1: 日常 PR の自動検証 ＆ 証跡** | 全 PR（CI） | 自動（`npm run check` ＋ `npm run test:ui` / `ui-verify`） | `closet.json` 整合性、Privacy / Secret / Broken Path Guard、ロジック・GAS モック単体テスト、型チェック・本番ビルド、主要 UI フロー（朝1秒即決・不変条件・片付け・PWA オフライン起動）、横はみ出し・コンソールエラー 0・44×44px タップ領域、プレビュー画面証跡（6画面＋PR固定コメント自動更新） |
| **Tier 2: 例外トリガー時の実機確認** | §5.3 の該当 PR／マージ後のみ | 人間（Pixel 9a / Mac mini） | 本番インフラ境界（GAS・Access・Workbox/SW 実更新）、OS 固有 API（カメラ・ファイル選択・クリップボード・IndexedDB・Geolocation）、レイアウト骨格の大幅変更 |
| **Tier 3: リリース・定期・主観確認** | 月次・四半期・半年（§3.5）＋ 大型リリース時 | 人間 | Cloudflare Access 再ログイン、Production Secrets と `meta_config` の整合、実 GAS＋Drive＋2端末同期、**主観チェック（§5.4）** |

### 5.3 Tier 2：例外実機確認トリガー（非該当の日常 PR は実機確認不要）

以下のトリガーに**1つも該当しない**変更（ロジック改善、既存構造内の文言・軽微な表示調整、ドキュメント・テスト・CI 変更など）は、Tier 1（自動検証＋プレビュー証跡）のみで完了とし、定型的な実機確認を省略する。

| トリガー（変更対象・内容） | 確認端末 | 実施する確認内容 |
| :--- | :--- | :--- |
| **1. `gas/Code.gs` の変更** | 本番確認（`curl` ＋ Pixel 9a または Mac mini） | §4.3 準拠（既存デプロイのバージョン更新、トークンなし GET の Fail-Closed エラー JSON 確認、実機「今すぐ同期」成功確認） |
| **2. Cloudflare Access / PWA 更新・配信基盤の変更**<br/>（`functions/api/bootstrap-config.ts`, Pages Functions の `/api/gemini`［PR 2 新設予定］および共通 JWT 検証ヘルパー［PR 2 抽出予定］, `public/_headers`, `vite.config.ts` の PWA/Workbox 設定, `src/utils/pwaUpdate.ts`, `src/utils/pwaUpdateScheduler.ts`） | Pixel 9a または Mac mini | Access 認証通過、`/api/bootstrap-config` からの設定自動取得、`/api/gemini` の本番疎通・Preview 環境での 404（Fail-Closed）確認、PWA 更新検出・リロード、`/api/`・`/cdn-cgi/` 非横取りの確認 |
| **3. OS・ブラウザ固有機能の変更**<br/>（カメラ撮影・ファイル選択・クリップボードコピー・IndexedDB 写真保存・Geolocation 現在地取得） | Pixel 9a（必要に応じて Mac mini） | 該当する 1 操作のみ実機で動作・権限ダイアログ・再試行挙動を確認 |
| **4. 画面骨格・ナビゲーション・片手操作導線の大幅変更** | Pixel 9a ＆ Mac mini | 親指リーチ、スクロール干渉、2ペイン・相性表の視認性を実機で確認 |

### 5.4 Tier 3：リリース時・定期・主観確認チェックリスト

定期再検証（§3.5）および大きめの機能リリース時は、自動検証で代替できない以下の項目のみ人間が確認する。

1. **本番インフラ結合（定期 §3.5 ＋ リリース時）:**
   - [ ] Pixel 9a / Mac mini で Cloudflare Access 認証通過後、クラウド同期（「今すぐ同期」）がエラーなく完了する。
   - [ ] 新規写真登録・Google Drive アップロード・他端末への `fetchImages` キャッシュ反映が崩れていない（画像まわりの変更を含むリリース時）。
2. **主観チェック（自動化・AI 代行の対象外）:**
   - [ ] **片手操作の心地よさ（Pixel 9a）:** 朝の「今日着る服」の選択から着用記録まで、片手親指の自然な動きで迷わず 1 秒即決できるか。
   - [ ] **視覚バランス・視認性（Pixel 9a / Mac mini）:** ダークテーマ基調で文字・バッジ・画像コントラストに疲れや圧迫感がないか。
   - [ ] **実生活での納得感:** 奥様NG の即時除外や 3 着重ね着の提案結果に、生活上の違和感がないか。

### 5.5 実機確認の対象外（省略可能）基準
- ドキュメント（`docs/`, `README.md`, `AGENTS.md`）・PR テンプレート・CI ワークフロー・テストコードのみの変更。
- ロジック層（`src/utils/`, `src/hooks/`）のリファクタリングやバグ修正のうち、§5.3 のトリガーに該当しないもの。
- §5.3 に該当しない UI 調整 PR（Tier 1 の `npm run check` ＋ `npm run test:ui` ＋ プレビュー証跡のみで完結）。
- Dependabot による自動依存更新 PR（PR テンプレート記入は対象外。CI の `check`・`ui-verify` 通過と差分確認後に手動マージする。ただし `vite-plugin-pwa`・`vite` 等の更新や major 更新で §5.3 トリガー2 の PWA 更新・配信基盤に影響する変更が含まれる場合は、マージ後に例外実機確認を検討する）。
