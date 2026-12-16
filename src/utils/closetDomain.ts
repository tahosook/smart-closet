/**
 * 後方互換性のための薄いドメインファサード。
 * 新規・既存の内部コードおよびテストは各専門モジュールから直接インポートする:
 * - garmentColors.ts
 * - closetValidation.ts
 * - garmentRegistration.ts
 * - recommendations.ts
 * - wardrobeStats.ts
 * - duplicateMerge.ts
 * - wardrobeRebuild.ts
 * - driveRetry.ts
 * - clipboard.ts
 * - prompts.ts
 */

export {
  GARMENT_COLOR_PALETTE,
  GARMENT_COLOR_ANCHOR_GUIDE,
  appendUnconfirmedColorNote,
  isValidGarmentColor,
  inferGarmentColor,
  validateGarmentMeasurements,
  areMeasurementsEqual,
  formatGarmentMeasurements,
  normalizeCropBox,
} from './garmentColors';

export {
  validateClosetDataSchema,
  buildClosetBackupData,
  validateClosetBackupData,
  parseSyncInputJson,
} from './closetValidation';

export {
  MAX_BATCH_GARMENTS,
  getNextSequentialId,
  validateSingleClosetItem,
  mergeSingleItemIntoClosetData,
  switchDraftItemCategory,
  isGarmentActive,
  setGarmentArchived,
  setShirtOuterwear,
  sanitizeDraftPeerReferences,
  assignSequentialIdsForBatch,
  validateAndMergeBatchGarments,
} from './garmentRegistration';

export {
  mergeClosetDataWithWifeNg,
  checkIsNgPair,
  getAffinityReason,
  calculateRecommendationsForShirt,
  calculateRecommendationsForOutfit,
  isShirtMatchingSleeveCategory,
  isCollaredShirtTop,
  isTopMatchingScene,
  getTodayDateString,
  computeWearRotationMetrics,
  getLayeringHarmonyAdjustment,
  selectRecommendedShirtsForToday,
  getAvailableOuterwearsForTop,
  getYesterdayWornOuterwearIds,
  shouldAutoOpenOuterwearPicker,
  resolveTodayTopSelection,
  resolveTodayOuterwearSelection,
  selectRecommendedTopsForOuterwear,
  recommendOuterwearsForOutfit,
} from './recommendations';

export {
  SHIRT_CATEGORY_FILTER_OPTIONS,
  GALLERY_CATEGORY_FILTER_OPTIONS,
  MATRIX_CATEGORY_FILTER_OPTIONS,
  MATRIX_ANALYSIS_FILTER_OPTIONS,
  analyzeWardrobeStats,
  filterAndSortGalleryItems,
  computeWearCountMap,
  resolveNextGalleryViewerItemId,
} from './wardrobeStats';

export {
  computeHammingDistance,
  detectDuplicateGarmentGroups,
  previewDuplicateMerge,
  executeDuplicateMerge,
} from './duplicateMerge';

export {
  parseRebuildInputJson,
  computeRebuildDiffs,
  buildBatchRebuildFieldSelections,
  applyRebuildDiffs,
  validateAndBuildRebuildDiffs,
} from './wardrobeRebuild';

export {
  FAILED_DRIVE_UPLOADS_STORAGE_KEY,
  parseFailedDriveUploads,
  mergeFailedDriveUploads,
  saveFailedDriveUploadsToStorage,
  loadFailedDriveUploadsFromStorage,
  processDriveRetryUploads,
} from './driveRetry';

export { copyTextToClipboard } from './clipboard';
export type { CopyFeedbackStatus } from './clipboard';
