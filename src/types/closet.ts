export type Category = 'shirt' | 'pants';
export type SceneMode = 'office' | 'remote';

/**
 * 標準色パレット（全13色、青の濃淡3段：濃紺（ネイビー含む）／ブルー／淡青、淡色：白／生成り／ベージュ／グレージュ等）
 * 奥様NG判定3類型（濃紺×濃紺、淡青×ブルー/淡青、生成り・ベージュ×淡色）を再現する語彙
 */
export const GARMENT_COLOR_PALETTE = [
  '白',
  '生成り',
  'ベージュ',
  '黒',
  'チャコール',
  'ミディアムグレー',
  'ライトグレー',
  'グレージュ',
  '濃紺',
  'ブルー',
  '淡青',
  'オリーブ',
  'ブラウン',
] as const;

export type GarmentColor = (typeof GARMENT_COLOR_PALETTE)[number];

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
  score: number;
  affinityReason: string;
  dressScore: number;
  comfortScore: number;
  isOfficeRecommend: boolean;
  isRemoteRecommend: boolean;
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
// まとめ撮り一括登録関連の型定義
// ----------------------------------------------------

export { MAX_BATCH_GARMENTS } from '../utils/closetDomain';
export type {
  ParsedSyncInput,
  FailedDriveUploadItem,
  RetryUploadResult,
} from '../utils/closetDomain';
export {
  FAILED_DRIVE_UPLOADS_STORAGE_KEY,
  parseFailedDriveUploads,
  saveFailedDriveUploadsToStorage,
  loadFailedDriveUploadsFromStorage,
  processDriveRetryUploads,
  buildBatchRebuildFieldSelections,
  formatGarmentMeasurements,
  areMeasurementsEqual,
  setShirtOuterwear,
} from '../utils/closetDomain';
export type {
  SingleRegistrationPromptInput,
  BatchRegistrationPromptInput,
  ShoppingConsultationPromptInput,
  QuickRebuildPromptInput,
  RebuildPromptInput,
} from '../utils/prompts';
export {
  buildSingleRegistrationPrompt,
  buildBatchRegistrationPrompt,
  buildShoppingConsultationPrompt,
  buildQuickRebuildPrompt,
  buildWardrobeRebuildPrompt,
} from '../utils/prompts';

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
// 画面共通フィルター定義の再エクスポート
// ----------------------------------------------------

export type {
  FilterOption,
  ShirtCategoryFilter,
  GalleryCategoryFilter,
  MatrixCategoryFilter,
  MatrixAnalysisFilter,
  MatrixFilter,
  MatrixFilterOption,
} from '../utils/closetDomain';

export {
  SHIRT_CATEGORY_FILTER_OPTIONS,
  GALLERY_CATEGORY_FILTER_OPTIONS,
  MATRIX_CATEGORY_FILTER_OPTIONS,
  MATRIX_ANALYSIS_FILTER_OPTIONS,
  filterAndSortGalleryItems,
  computeWearCountMap,
  resolveNextGalleryViewerItemId,
} from '../utils/closetDomain';

// ----------------------------------------------------
// 朝モード推奨シャツ選定関連の型定義と関数
// ----------------------------------------------------

export type {
  SleeveCategory,
  SelectRecommendedShirtsParams,
  RecommendedShirtScoredItem,
  RecommendedShirtsResult,
  ShouldAutoOpenOuterwearPickerParams,
  ResolveTodayTopSelectionParams,
  TodayTopSelectionResult,
} from '../utils/closetDomain';

export {
  isShirtMatchingSleeveCategory,
  isCollaredShirtTop,
  isTopMatchingScene,
  selectRecommendedShirtsForToday,
  getAvailableOuterwearsForTop,
  getYesterdayWornOuterwearIds,
  shouldAutoOpenOuterwearPicker,
  resolveTodayTopSelection,
} from '../utils/closetDomain';




