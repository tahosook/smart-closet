export type Category = 'shirt' | 'pants';
export type SceneMode = 'office' | 'remote';

/**
 * 標準色パレット（全13色、青の濃淡3段：濃紺（ネイビー含む）／ブルー／淡青、淡色：白／生成り／ベージュ／グレージュ等）
 * 奥様NG判定3類型（濃紺×濃紺、淡青×ブルー/淡青、生成り・ベージュ×淡色）を再現する語彙
 * ※ ランタイム配列（GARMENT_COLOR_PALETTE）の唯一の正本は src/utils/garmentColors.ts
 */
export type GarmentColor =
  | '白'
  | '生成り'
  | 'ベージュ'
  | '黒'
  | 'チャコール'
  | 'ミディアムグレー'
  | 'ライトグレー'
  | 'グレージュ'
  | '濃紺'
  | 'ブルー'
  | '淡青'
  | 'オリーブ'
  | 'ブラウン';

/**
 * 主要実寸目安（cm、A4用紙 210×297mm 基準で推定／手動修正可）
 */
export interface GarmentMeasurements {
  // シャツ用 (category === 'shirt')
  bodyLength?: number;    // 着丈 (cm): 後ろ襟ぐり中央〜裾
  chestWidth?: number;    // 身幅 (cm): 両脇下の平置き直線幅
  shoulderWidth?: number; // 肩幅 (cm): 左肩先〜右肩先の直線幅
  sleeveLength?: number;  // 袖丈 (cm): 肩先〜袖口

  // パンツ用 (category === 'pants')
  waist?: number;         // ウエスト (cm): 平置き上端幅×2 の内周目安
  inseam?: number;        // 股下 (cm): 内股の縫い目〜裾
  totalLength?: number;   // 総丈 (cm): ウエスト上端〜裾までの全長
  hemWidth?: number;      // 裾幅 (cm): 裾の平置き幅
}

/**
 * Gemini Vision による服領域の正規化座標 (0〜1000)
 */
export interface GarmentCropBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface ClosetItem {
  id: string;
  category: Category;
  name: string;
  imageUrl: string;
  seasonSleeve: string;
  dressScore: number;
  comfortScore: number;
  officeRecommendIds: string[];
  remoteRecommendIds: string[];
  ngIds: string[];
  ngReason: string;
  notes: string;
  color?: GarmentColor;
  measurements?: GarmentMeasurements;
  isOuterwear?: boolean; // シャツのうち羽織り（カーディガン・ジップアップ・ジップパーカー・ニットジャケット等）の場合 true
  archived?: boolean;
}

export interface ClosetData {
  items: ClosetItem[];
  updatedAt?: number; // カスタム服データの作成・インポート時刻
}

export interface WearRecord {
  id: string;
  date: string; // YYYY-MM-DD
  shirtId: string;
  pantsId: string;
  outerwearId?: string; // 追加選択された羽織りID（任意・1着まで）
  scene: SceneMode;
  timestamp: number;
}

export interface WifeNgPair {
  shirtId: string;
  pantsId: string;
  reason: string;
  createdAt: string;
}

export interface ClosetBackupData extends ClosetData {
  wearHistory?: WearRecord[];
  wifeNgPairs?: WifeNgPair[];
}

export interface RecommendationResult {
  pants: ClosetItem;
  rank: number;
  isYesterdayWorn: boolean;
  coolingTier?: number;
  score: number;
  affinityReason: string;
  dressScore: number;
  comfortScore: number;
  isOfficeRecommend: boolean;
  isRemoteRecommend: boolean;
  isOuterwearOfficeRecommend?: boolean;
  isOuterwearRemoteRecommend?: boolean;
}

export interface NgPantsCandidateResult {
  pants: ClosetItem;
  reason: string;
  isWifeNg: boolean;
  ngSource?: 'shirt' | 'outerwear' | 'both' | 'dress';
  shirtIsWifeNg?: boolean;
  outerwearIsWifeNg?: boolean;
}

export type SyncStatus = 'unconfigured' | 'idle' | 'syncing' | 'synced' | 'offline_pending' | 'error';

export interface GasSyncConfig {
  webAppUrl: string;
  secretToken?: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  imageFolderId?: string;
  imagesLastUpdatedAt?: number;
}

export interface SyncTombstones {
  deletedWearMap: Record<string, number>;   // { [id]: deletedAtTimestamp }
  wearHistoryClearedAt?: number;
  deletedWifeNgMap: Record<string, number>; // { [shirtId_pantsId]: deletedAtTimestamp }
  restoredWearMap?: Record<string, number>; // バックアップ復元による個別着用履歴のTombstone解除時刻
  wearHistoryRestoredAt?: number;           // バックアップ復元による全履歴クリアのTombstone解除時刻
  restoredWifeNgMap?: Record<string, number>; // バックアップ復元による奥様NGのTombstone解除時刻
  clearCustomClosetData?: boolean;
  customClosetDataClearedAt?: number;       // カスタムデータリセット実行時刻タイムスタンプ
}

export interface GasSyncPayload {
  action: 'push' | 'pull';
  token?: string;
  wearHistory?: WearRecord[];
  wifeNgPairs?: WifeNgPair[];
  customClosetData?: ClosetData;
  customClosetDataUpdatedAt?: number;       // 送信カスタム服データの更新時刻
  clearCustomClosetData?: boolean;
  customClosetDataClearedAt?: number;       // カスタムデータ削除時刻
  deletedWearMap?: Record<string, number>;
  wearHistoryClearedAt?: number;
  deletedWifeNgMap?: Record<string, number>;
  restoredWearMap?: Record<string, number>;
  wearHistoryRestoredAt?: number;
  restoredWifeNgMap?: Record<string, number>;
  itemNamesMap?: Record<string, string>;
  imageFolderId?: string;
}

export interface GasSyncResponse {
  ok: boolean;
  error?: string;
  wearHistory?: WearRecord[];
  wifeNgPairs?: WifeNgPair[];
  customClosetData?: ClosetData | null;
  customClosetDataClearedAt?: number;       // サーバー側のカスタムデータ削除時刻
  tombstones?: SyncTombstones;              // サーバー側の削除 Tombstone 状態
  imageFolderId?: string;                   // サーバー meta_config の画像フォルダID (Single Source of Truth)
  imagesLastUpdatedAt?: number;             // ドライブ内画像の最新更新タイムスタンプ (超軽量チェック用)
  syncedAt?: string;
}

// ----------------------------------------------------
// Google ドライブ画像同期関連の型定義 (Phase 1〜2, Issue #4)
// ----------------------------------------------------

export interface DriveImageFileInfo {
  fileId: string;
  thumbnailLink?: string | null;
  modifiedTime: number;
  mimeType?: string;
  size?: number;
}

export interface GetImageSyncPlanRequest {
  action: 'getImageSyncPlan';
  token?: string;
  imageFolderId?: string;
  localMeta: Record<string, number>; // { [itemId]: lastModifiedTimestamp }
}

export interface GetImageSyncPlanResponse {
  ok: boolean;
  error?: string;
  validItemIds: string[];            // ドライブ上に現存する全有効アイテムID (大文字正規化済み、Prune用)
  neededItemIds: string[];           // 新規または更新された取得対象アイテムID
  imagesLastUpdatedAt: number;       // フォルダ内の最新更新タイムスタンプ
  warnings?: string[];               // 非対応形式 (HEIC等) の注意喚起警告 (指摘B)
  files?: Record<string, DriveImageFileInfo>; // neededItemIds 分のファイル情報 (Issue #4: 再走査回避用)
}

export interface FetchImagesRequest {
  action: 'fetchImages';
  token?: string;
  imageFolderId?: string;
  itemIds: string[];                 // チャンク指定された取得対象アイテムID (6〜8件)
  files?: Record<string, DriveImageFileInfo>; // プランで取得したファイル情報（指定時はフォルダ再走査をスキップ）
}

export interface FetchImagesResponse {
  ok: boolean;
  error?: string;
  images: Record<string, string>;    // { [itemId]: "data:image/jpeg;base64,..." }
  timestamps: Record<string, number>;// { [itemId]: modifiedTimestamp }
  warnings?: string[];               // 非対応形式やサイズ超過等の警告
}

// ----------------------------------------------------
// Cloudflare Pages Functions ブートストラップ関連の型定義
// ----------------------------------------------------

export interface BootstrapConfigResponse {
  ok: boolean;
  webAppUrl?: string;
  secretToken?: string;
  userEmail?: string;
  error?: string;
}

// ----------------------------------------------------
// Google ドライブ画像直接アップロード関連の型定義
// ----------------------------------------------------

export interface UploadImageRequest {
  action: 'uploadImage';
  token?: string;
  itemId: string;
  mimeType: string;
  base64Data: string; // data URL または純粋な base64
}

export interface UploadImageResponse {
  ok: boolean;
  error?: string;
  itemId?: string;
  fileId?: string;
  modifiedTime?: number;
}

// ----------------------------------------------------
// Google ドライブ画像削除関連の型定義 (重複検出・統合用)
// ----------------------------------------------------

export interface DeleteImagesRequest {
  action: 'deleteImages';
  token?: string;
  itemIds: string[];
}

export interface DeleteImagesResponse {
  ok: boolean;
  error?: string;
  deletedItemIds?: string[];
  notFoundItemIds?: string[];
}

// ----------------------------------------------------
// 重複検出・統合関連の型定義
// ----------------------------------------------------

export type DuplicateMatchReason = 'exact_photo' | 'similar_photo' | 'identical_details' | 'manual';

export interface DuplicateGroupCandidate {
  groupId: string;
  category: Category;
  itemIds: string[];
  defaultSurvivorId: string;
  reason: DuplicateMatchReason;
  similarityDetail: string;
}

export interface DuplicateMergeSelection {
  survivorId: string;
  removedIds: string[];
  included: boolean;
}

export interface DuplicateMergePreview {
  totalRemovedCount: number;
  affectedWearRecordsCount: number;
  affectedWifeNgCount: number;
  affectedPeerItemsCount: number;
  itemsAfterCount: number;
}

export interface DuplicateMergeExecutionResult {
  ok: boolean;
  closetData: ClosetData;
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
  tombstones: SyncTombstones;
  mergedCount: number;
  removedItemIds: string[];
  error?: string;
}

// ----------------------------------------------------
// 全体見直し・差分選択適用関連の型定義
// ----------------------------------------------------

export type RebuildMode = 'quick' | 'full';

export interface RebuildCandidateItem {
  id: string;
  category: Category;
  name: string;
  color?: GarmentColor;
  isOuterwear?: boolean;
  seasonSleeve: string;
  dressScore: number;
  comfortScore: number;
  measurements?: GarmentMeasurements;
  officeRecommendIds: string[];
  remoteRecommendIds: string[];
  ngIds: string[];
  ngReason: string;
  notes: string;
}

export interface RebuildPayload {
  rebuildItems: RebuildCandidateItem[];
}

export type RebuildFieldKey =
  | 'name'
  | 'color'
  | 'isOuterwear'
  | 'seasonSleeve'
  | 'scores'
  | 'measurements'
  | 'notes'
  | 'compatibility';

export type RebuildFieldSelection = Record<RebuildFieldKey, boolean>;

export interface RebuildItemDiff {
  id: string;
  category: Category;
  before: ClosetItem;
  after: ClosetItem;
  changedFields: RebuildFieldKey[];
  isColorProtected: boolean;
  isMeasurementsProtected: boolean;
  defaultSelection: RebuildFieldSelection;
}

export interface RebuildApplyResult {
  valid: boolean;
  data?: ClosetData;
  appliedItemsCount: number;
  error?: string;
}

export interface RebuildValidationResult {
  valid: boolean;
  diffs?: RebuildItemDiff[];
  items?: RebuildCandidateItem[];
  error?: string;
}

// ----------------------------------------------------
// ワードローブ分析・インサイト関連の型定義
// ----------------------------------------------------

export interface ItemCompatibilityStats {
  item: ClosetItem;
  officeRecommendIds: string[];
  remoteRecommendIds: string[];
  acceptableIds: string[];
  ngIds: string[];
  wifeNgIds: string[];
  isBottleneck: boolean;
  bottleneckReason?: string;
}

export interface WardrobeAnalysisResult {
  shirtStats: ItemCompatibilityStats[];
  pantsStats: ItemCompatibilityStats[];
  bottleneckShirts: ItemCompatibilityStats[];
  bottleneckPants: ItemCompatibilityStats[];
  officeAcePants: ClosetItem[];
}

// ----------------------------------------------------
// まとめ撮り一括登録・ドライブ再試行関連の型定義
// ----------------------------------------------------

export interface FailedDriveUploadItem {
  itemId: string;
  label: string;
  failedAt?: number;
  /** 単一登録で IndexedDB 本保存（saveImageBlob）自体が失敗した場合の復旧フラグ */
  needsLocalSave?: boolean;
  /** アイテム固有の退避領域（PENDING_RETRY_<ID>）の参照キー（共有下書きとは分離） */
  pendingImageKey?: string;
  /** 単一登録の本保存リトライ用 cropBox メタデータ（画像本体は localStorage に保存しない） */
  cropBox?: GarmentCropBox;
}

/**
 * まとめ撮り1着分の下書きペイロード型（SingleItem + 個別cropBox）
 */
export interface BatchGarmentDraftItem extends Partial<ClosetItem> {
  cropBox?: GarmentCropBox | null;
}

export interface BatchGarmentsPayload {
  garments: BatchGarmentDraftItem[];
}

export interface BatchGarmentItemResult {
  index: number;
  status: 'applied' | 'failed' | 'skipped';
  assignedId?: string;
  name?: string;
  category?: Category;
  item?: ClosetItem;
  cropBox?: GarmentCropBox | null;
  updatedPeersCount?: number;
  warning?: string;
  unconfirmedColorHint?: string;
  error?: string;
}

export interface BatchGarmentsMergeResult {
  valid: boolean;
  data?: ClosetData;
  results: BatchGarmentItemResult[];
  appliedCount: number;
  failedCount: number;
  skippedCount: number;
  remainingDrafts: BatchGarmentDraftItem[];
  error?: string;
}

// ----------------------------------------------------
// 画面共通フィルター定義（型定義の唯一の正本）
// ----------------------------------------------------

export interface FilterOption<T extends string = string> {
  id: T;
  label: string;
}

/**
 * シャツ分類フィルター（ワードローブ整理）
 */
export type ShirtCategoryFilter = 'all' | 'single' | 'outerwear';

/**
 * ギャラリー分類フィルター（写真一覧）
 */
export type GalleryCategoryFilter = 'all' | 'shirt' | 'outerwear' | 'pants';

/**
 * 相性マトリクス表示フィルター
 */
export type MatrixCategoryFilter = 'all' | 'single_shirt' | 'outerwear';
export type MatrixAnalysisFilter = 'warning' | 'office' | 'long' | 'short';
export type MatrixFilter = MatrixCategoryFilter | MatrixAnalysisFilter;

// ----------------------------------------------------
// 朝モード推奨シャツ選定関連の型定義
// ----------------------------------------------------

/**
 * 気象連動の推奨袖丈区分
 */
export type SleeveCategory = 'short' | 'seven' | 'long';

export interface SelectRecommendedShirtsParams {
  shirts: ClosetItem[];
  sleeveCategory: SleeveCategory;
  scene: SceneMode;
  wearHistory: WearRecord[];
  todayStr?: string;
  limit?: number;
  // 後方互換性用（内部ではパンツ相性に依存しない）
  itemMap?: Map<string, ClosetItem>;
  pants?: ClosetItem[];
  wifeNgPairs?: WifeNgPair[];
  yesterdayWornPantsIds?: Set<string>;
}

export interface RecommendedShirtScoredItem {
  shirt: ClosetItem;
  coolingTier: number; // 0: 4日以上前または未着用, 1: 2〜3日前, 2: 昨日（または直近記録日）
  daysSinceLastWorn: number;
  recentWearCount: number;
  totalWearCount: number;
  priorityScore: number;
}

export interface RecommendedShirtsResult {
  recommendedShirts: ClosetItem[];
  matchingShirts: ClosetItem[];
  hiddenShirts: ClosetItem[];
  scoredCandidates: RecommendedShirtScoredItem[];
}

export interface ShouldAutoOpenOuterwearPickerParams {
  sleeveCategory: SleeveCategory;
  selectedShirt?: ClosetItem;
  currentOuterwearId?: string;
  availableOuterwearCount: number;
  isSameShirtAsToday: boolean;
}

export interface ResolveTodayTopSelectionParams {
  shirts: ClosetItem[];
  scene: SceneMode;
  sleeveCategory: SleeveCategory;
  wearHistory: WearRecord[];
  currentSelectedId?: string;
  todayStr?: string;
  pants?: ClosetItem[];
  wifeNgPairs?: WifeNgPair[];
}

export type TodayStartMode = 'top' | 'outerwear';

export interface WearRotationMetrics {
  coolingTier: number; // 0: 4日以上前または未着用, 1: 2〜3日前, 2: 昨日（または直近記録日）
  daysSinceLastWorn: number;
  recentWearCount: number;
  totalWearCount: number;
  rotationScore: number;
}

export interface TodayTopSelectionResult {
  recommendedShirts: ClosetItem[];
  matchingSingleShirts: ClosetItem[];
  matchingOuterwearShirts: ClosetItem[];
  hiddenSingleShirts: ClosetItem[];
  hiddenOuterwearShirts: ClosetItem[];
  nextSelectedShirtId?: string;
}

export interface CalculateRecommendationsForOutfitParams {
  shirtId: string;
  outerwearId?: string;
  scene: SceneMode;
  itemMap: Map<string, ClosetItem>;
  pants: ClosetItem[];
  wifeNgPairs: WifeNgPair[];
  yesterdayWornPantsIds: Set<string>;
  wearHistory?: WearRecord[];
  todayStr?: string;
}

export interface RecommendedOuterwearScoredItem {
  outerwear: ClosetItem;
  coolingTier: number;
  daysSinceLastWorn: number;
  recentWearCount: number;
  totalWearCount: number;
  priorityScore: number;
  hasValidPants: boolean;
  hasSceneRecPants: boolean;
}

export interface ResolveTodayOuterwearSelectionParams {
  shirts: ClosetItem[];
  pants: ClosetItem[];
  scene: SceneMode;
  sleeveCategory: SleeveCategory;
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
  currentSelectedOuterwearId?: string;
  todayStr?: string;
  limit?: number;
}

export interface TodayOuterwearSelectionResult {
  recommendedOuterwears: ClosetItem[];
  matchingOuterwears: ClosetItem[];
  hiddenOuterwears: ClosetItem[];
  scoredCandidates: RecommendedOuterwearScoredItem[];
  nextSelectedOuterwearId?: string;
}

export interface SelectRecommendedTopsForOuterwearParams {
  outerwear: ClosetItem;
  shirts: ClosetItem[];
  pants: ClosetItem[];
  scene: SceneMode;
  sleeveCategory: SleeveCategory;
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
  currentSelectedTopId?: string;
  todayStr?: string;
  limit?: number;
}

export interface NgTopCandidate {
  top: ClosetItem;
  reason: string;
  isWifeNg: boolean;
}

export interface TopsForOuterwearResult {
  recommendedTops: ClosetItem[];
  matchingTops: ClosetItem[];
  hiddenTops: ClosetItem[];
  ngTops: NgTopCandidate[];
  scoredCandidates: RecommendedShirtScoredItem[];
  nextSelectedTopId?: string;
}

export interface RecommendedOuterwearForOutfitItem {
  outerwear: ClosetItem;
  isYesterdayWorn: boolean;
  coolingTier: number;
  compatTier: number; // 2: primary推奨, 1: secondary推奨, 0: 着用可
  score: number;
  reasonLabel: string;
}

export interface NgOuterwearCandidate {
  outerwear: ClosetItem;
  reason: string;
  isWifeNg: boolean;
  pantsIsWifeNg?: boolean;
  shirtIsWifeNg?: boolean;
}

export interface OuterwearPickerRecommendationsResult {
  recommended: RecommendedOuterwearForOutfitItem[];
  otherMatching: RecommendedOuterwearForOutfitItem[];
  hiddenOk: RecommendedOuterwearForOutfitItem[];
  ngList: NgOuterwearCandidate[];
  isUsingTempFallback: boolean;
}




