import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { useClosetStore } from '../hooks/useClosetStore';
import type {
  Category,
  ClosetItem,
  GarmentMeasurements,
  GarmentCropBox,
  BatchGarmentDraftItem,
  FailedDriveUploadItem,
} from '../types/closet';
import {
  isValidGarmentColor,
  normalizeCropBox,
  validateGarmentMeasurements,
} from '../utils/garmentColors';
import { parseSyncInputJson } from '../utils/closetValidation';
import {
  getNextSequentialId,
  switchDraftItemCategory,
  assignSequentialIdsForBatch,
  validateSingleClosetItem,
} from '../utils/garmentRegistration';
import {
  saveFailedDriveUploadsToStorage,
  loadFailedDriveUploadsFromStorage,
  processDriveRetryUploads,
  mergeFailedDriveUploads,
} from '../utils/driveRetry';
import {
  saveDraftImage,
  getDraftImage,
  clearDraftImage,
  saveImageBlob,
  getImageDataUrl,
  savePendingRetryImage,
  getPendingRetryImage,
  deletePendingRetryImage,
} from '../utils/imageStore';
import {
  processGarmentImage,
  cropAndNormalizeGarmentImage,
  uploadImageToGas,
} from '../utils/imageProcessor';
import { PhotoDraftSection } from './PhotoDraftSection';
import { PromptGenerationSection } from './PromptGenerationSection';
import { updateMeasurementValue } from './GarmentDraftEditor';
import { type EvaluatedBatchDraftEntry } from './BatchGarmentConfirmationPanel';
import { JsonApplySection } from './JsonApplySection';
import { ShoppingConsultationSection } from './ShoppingConsultationSection';

export const AiSyncView: React.FC = () => {
  const {
    mergedClosetData,
    wifeNgPairs,
    gasConfig,
    shirts,
    pants,
    wearHistory,
    importCustomData,
    importBatchGarments,
    triggerBackgroundPush,
  } = useClosetStore();

  const activeWifeNgPairs = useMemo(() => {
    const activeShirtIdSet = new Set(shirts.map((s) => s.id));
    const activePantsIdSet = new Set(pants.map((p) => p.id));
    return wifeNgPairs.filter(
      (ng) => activeShirtIdSet.has(ng.shirtId) && activePantsIdSet.has(ng.pantsId)
    );
  }, [shirts, pants, wifeNgPairs]);

  // Registration Mode ('single' or 'batch')
  const [registrationMode, setRegistrationMode] = useState<'single' | 'batch'>('single');
  const [jsonInput, setJsonInput] = useState('');
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [optionalNote, setOptionalNote] = useState('');

  // Photo state (Dedicated draft 1 slot)
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [currentBlob, setCurrentBlob] = useState<Blob | null>(null);
  const [isDraftRestored, setIsDraftRestored] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageUploadStatus, setImageUploadStatus] = useState<{
    type: 'idle' | 'uploading' | 'success' | 'error';
    text: string;
  }>({ type: 'idle', text: '' });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Step 3: Parsed draft item for confirmation & inline fine-tuning (Single mode)
  const [draftEditItem, setDraftEditItem] = useState<Partial<ClosetItem> | null>(null);
  const [draftCropBox, setDraftCropBox] = useState<GarmentCropBox | null>(null);
  const [applySmartCrop, setApplySmartCrop] = useState<boolean>(true);
  const [normalizedPreviewUrl, setNormalizedPreviewUrl] = useState<string | null>(null);
  const [isCategorySwitched, setIsCategorySwitched] = useState(false);
  const [isApplyingSingle, setIsApplyingSingle] = useState(false);

  // Step 3: Batch garments drafts & toggles (Batch mode)
  const [draftBatchGarments, setDraftBatchGarments] = useState<BatchGarmentDraftItem[] | null>(null);
  const [batchIncludedFlags, setBatchIncludedFlags] = useState<boolean[]>([]);
  const [batchSmartCropFlags, setBatchSmartCropFlags] = useState<boolean[]>([]);
  const [batchNormalizedPreviews, setBatchNormalizedPreviews] = useState<(string | null)[]>([]);
  const [isApplyingBatch, setIsApplyingBatch] = useState(false);

  // Drive アップロード失敗時の画像再試行管理（localStorage永続化連携）
  const [failedDriveUploads, setFailedDriveUploads] = useState<FailedDriveUploadItem[]>([]);
  const [isRetryingDriveUploads, setIsRetryingDriveUploads] = useState(false);
  const [jsonParseWarning, setJsonParseWarning] = useState<string | null>(null);

  const nextShirtId = getNextSequentialId(mergedClosetData.items, 'shirt');
  const nextPantsId = getNextSequentialId(mergedClosetData.items, 'pants');
  const activeItems = useMemo(
    () => mergedClosetData.items.filter((item) => !item.archived),
    [mergedClosetData.items]
  );

  // Step 3 まとめ撮り確認パネル用の連番ID割り当て＆リアルタイム検証結果を useMemo 化
  const batchEvaluatedEntries = useMemo<EvaluatedBatchDraftEntry[]>(() => {
    if (!draftBatchGarments || draftBatchGarments.length === 0) return [];
    const assignedBatch = assignSequentialIdsForBatch(
      mergedClosetData.items,
      draftBatchGarments,
      batchIncludedFlags
    );
    return draftBatchGarments.map((draft, idx) => {
      const isIncluded = batchIncludedFlags[idx] !== false;
      const assignedId = isIncluded ? assignedBatch[idx]?.id : undefined;
      const category = draft.category;
      const candidateId = assignedId || (category === 'pants' ? 'P999' : 'S999');
      const tempCandidate: Record<string, unknown> = {
        id: candidateId,
        category: category === 'pants' ? 'pants' : 'shirt',
        name: draft.name || '無名',
        color: draft.color,
        imageUrl: `/images/${candidateId}.jpg`,
        seasonSleeve: draft.seasonSleeve || '通年',
        dressScore: draft.dressScore ?? 3.5,
        comfortScore: draft.comfortScore ?? 3.5,
        isOuterwear: draft.isOuterwear,
        measurements: draft.measurements,
        officeRecommendIds: draft.officeRecommendIds || [],
        remoteRecommendIds: draft.remoteRecommendIds || [],
        ngIds: draft.ngIds || [],
        ngReason: draft.ngReason || 'なし',
        notes: draft.notes || '',
      };
      const validation =
        category === 'shirt' || category === 'pants'
          ? validateSingleClosetItem(tempCandidate, mergedClosetData)
          : { valid: false, error: '種別（category）が未設定です。' };

      return {
        draft,
        assignedId,
        isIncluded,
        isColorValid: isValidGarmentColor(draft.color),
        validation,
      };
    });
  }, [mergedClosetData, draftBatchGarments, batchIncludedFlags]);

  const batchIncludedCount = useMemo(
    () => batchIncludedFlags.filter(Boolean).length,
    [batchIncludedFlags]
  );

  // マウント時に専用下書き枠と未完了アップロードキューを復元
  useEffect(() => {
    let isMounted = true;
    getDraftImage().then((draft) => {
      if (!isMounted || !draft) return;
      setCurrentBlob(draft.blob);
      setPreviewDataUrl(draft.dataUrl);
      setIsDraftRestored(true);
    });

    if (typeof window !== 'undefined' && window.localStorage) {
      const restored = loadFailedDriveUploadsFromStorage(window.localStorage);
      if (restored.length > 0) {
        setFailedDriveUploads(restored);
      }
    }

    return () => {
      isMounted = false;
    };
  }, []);

  const handleClearPhoto = async () => {
    await clearDraftImage();
    setCurrentBlob(null);
    setPreviewDataUrl(null);
    setNormalizedPreviewUrl(null);
    setBatchNormalizedPreviews([]);
    setIsDraftRestored(false);
    setImageUploadStatus({ type: 'idle', text: '' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleModeSwitch = async (targetMode: 'single' | 'batch') => {
    if (targetMode === registrationMode) return;
    if (previewDataUrl || currentBlob) {
      const isSingleToBatch = targetMode === 'batch';
      const msg = isSingleToBatch
        ? 'まとめ撮りモードは高解像度（長辺2000px）で切り抜くため、下書き写真をクリアします。服を並べてA4用紙と一緒に再度撮影または選択してください。'
        : '通常モード（1着ずつ）に切り替えるため、下書き写真をクリアします。写真を再度選択してください。';
      if (!window.confirm(`${msg}\n\nモードを切り替えますか？`)) {
        return;
      }
      await handleClearPhoto();
      setImportStatus({
        type: 'success',
        message: `${isSingleToBatch ? 'まとめ撮り' : '通常（1着ずつ）'}モードに切り替えました。写真を再選択してください。`,
      });
    }
    setRegistrationMode(targetMode);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingImage(true);
    setImageUploadStatus({ type: 'idle', text: '' });

    try {
      const maxDimension = registrationMode === 'batch' ? 2000 : 1200;
      const { blob, dataUrl } = await processGarmentImage(file, maxDimension, 0.85);
      setCurrentBlob(blob);
      setPreviewDataUrl(dataUrl);
      setIsDraftRestored(false);
      await saveDraftImage(blob, dataUrl);
    } catch (err: unknown) {
      console.error('Image processing failed:', err);
      setImageUploadStatus({
        type: 'error',
        text: err instanceof Error ? err.message : '写真の処理に失敗しました。',
      });
    } finally {
      setIsProcessingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRetryDriveUploads = async () => {
    const hasLocalSavePending = failedDriveUploads.some((item) => item.needsLocalSave === true);
    if (failedDriveUploads.length === 0 || (!gasConfig.webAppUrl && !hasLocalSavePending)) return;
    setIsRetryingDriveUploads(true);
    setImageUploadStatus({
      type: 'uploading',
      text: hasLocalSavePending
        ? `未完了画像（${failedDriveUploads.length}着）の端末内本保存・ドライブ送信を再試行中...`
        : `Google ドライブへ未完了画像（${failedDriveUploads.length}着）を再アップロード中...`,
    });

    try {
      const hasDriveConfig = Boolean(gasConfig.webAppUrl);
      const result = await processDriveRetryUploads(
        failedDriveUploads,
        getImageDataUrl,
        async (payload) => {
          if (!gasConfig.webAppUrl) {
            return { ok: false, error: 'GAS URL が未設定です' };
          }
          return uploadImageToGas({
            webAppUrl: gasConfig.webAppUrl,
            secretToken: gasConfig.secretToken,
            itemId: payload.itemId,
            dataUrl: payload.dataUrl,
          });
        },
        {
          hasDriveConfig,
          saveImageBlobFn: saveImageBlob,
          recoverLocalImageFn: async (item) => {
            const staged = await getPendingRetryImage(item.pendingImageKey || item.itemId);
            if (!staged?.blob || !staged?.dataUrl) return null;
            return { blob: staged.blob, dataUrl: staged.dataUrl };
          },
          cleanupRecoveredImageFn: async (item) => {
            await deletePendingRetryImage(item.pendingImageKey || item.itemId);
          },
        }
      );

      const locallySavedSet = new Set(result.locallySavedItemIds);
      const stillFailed = failedDriveUploads
        .filter((item) => result.failedItemIds.includes(item.itemId))
        .map((item): FailedDriveUploadItem => {
          if (!locallySavedSet.has(item.itemId)) return item;
          const {
            needsLocalSave: _removedFlag,
            pendingImageKey: _removedKey,
            cropBox: _removedCrop,
            ...rest
          } = item;
          return rest;
        });

      setFailedDriveUploads(stillFailed);
      if (typeof window !== 'undefined' && window.localStorage) {
        saveFailedDriveUploadsToStorage(window.localStorage, stillFailed);
      }

      if (stillFailed.length === 0) {
        setImageUploadStatus({
          type: 'success',
          text: hasDriveConfig
            ? `Google ドライブへ未完了画像の再アップロードが全着完了しました！（${result.succeededItemIds.length}着成功）`
            : `端末内 IndexedDB への未完了画像の保存が完了しました！（${result.succeededItemIds.length}着成功）`,
        });
        triggerBackgroundPush();
      } else {
        const errorNotes: string[] = [];
        if (result.missingImageItemIds.length > 0) {
          errorNotes.push(`※${result.missingImageItemIds.join(', ')} は端末内に画像データがありません`);
        }
        if (result.readErrorItemIds && result.readErrorItemIds.length > 0) {
          errorNotes.push(`※${result.readErrorItemIds.join(', ')} は画像読み出しでエラーが発生しました`);
        }
        const hasPendingLocalSaveInFailed = stillFailed.some((item) => item.needsLocalSave === true);
        const detailMsg =
          errorNotes.length > 0
            ? `（${errorNotes.join(' / ')}）`
            : hasPendingLocalSaveInFailed
            ? '（端末内 IndexedDB への本保存が完了していません。下書き写真から再度お試しください）'
            : '（端末内 IndexedDB には保存済みです）';
        setImageUploadStatus({
          type: 'error',
          text: `画像再試行: ${result.succeededItemIds.length}着成功 / ${stillFailed.length}着失敗${detailMsg}`,
        });
      }
    } catch (e) {
      console.error('Failed to retry drive uploads:', e);
      setImageUploadStatus({
        type: 'error',
        text: '画像の再保存・再アップロード中に予期せぬエラーが発生しました。',
      });
    } finally {
      setIsRetryingDriveUploads(false);
    }
  };

  // JSON入力のリアルタイム解析
  useEffect(() => {
    const parseRes = parseSyncInputJson(jsonInput, mergedClosetData.items);
    if (parseRes.kind === 'single' && parseRes.item) {
      setDraftEditItem(parseRes.item);
      setDraftCropBox(parseRes.cropBox ?? null);
      if (parseRes.cropBox && normalizeCropBox(parseRes.cropBox)) {
        setApplySmartCrop(true);
      }
      setDraftBatchGarments(null);
      setIsCategorySwitched(false);
      setJsonParseWarning(null);
    } else if (parseRes.kind === 'batch_garments' && parseRes.batchGarments) {
      setDraftBatchGarments(parseRes.batchGarments);
      setBatchIncludedFlags((prev) =>
        prev.length === parseRes.batchGarments!.length ? prev : parseRes.batchGarments!.map(() => true)
      );
      setBatchSmartCropFlags((prev) =>
        prev.length === parseRes.batchGarments!.length ? prev : parseRes.batchGarments!.map(() => true)
      );
      setDraftEditItem(null);
      setDraftCropBox(null);
      setIsCategorySwitched(false);
      setJsonParseWarning(null);
    } else {
      setDraftEditItem(null);
      setDraftCropBox(null);
      setDraftBatchGarments(null);
      setIsCategorySwitched(false);
      setJsonParseWarning(jsonInput.trim() ? (parseRes.error ?? 'JSON構文が無効です') : null);
    }
  }, [jsonInput, mergedClosetData.items]);

  // 3:4 プレビュー生成（単一）
  useEffect(() => {
    let isMounted = true;
    if (!previewDataUrl || typeof document === 'undefined') {
      setNormalizedPreviewUrl(null);
      return;
    }

    const effectiveCropBox =
      applySmartCrop && draftCropBox && normalizeCropBox(draftCropBox) ? draftCropBox : null;

    cropAndNormalizeGarmentImage(previewDataUrl, effectiveCropBox, 0.06, 0.85)
      .then((res) => {
        if (isMounted) setNormalizedPreviewUrl(res.dataUrl);
      })
      .catch((err) => {
        console.warn('Failed to generate 3:4 preview:', err);
        if (isMounted) setNormalizedPreviewUrl(null);
      });

    return () => {
      isMounted = false;
    };
  }, [previewDataUrl, draftCropBox, applySmartCrop]);

  // 3:4 プレビュー生成（まとめ撮り）
  useEffect(() => {
    let isMounted = true;
    if (
      !previewDataUrl ||
      !draftBatchGarments ||
      draftBatchGarments.length === 0 ||
      typeof document === 'undefined'
    ) {
      setBatchNormalizedPreviews([]);
      return;
    }

    Promise.all(
      draftBatchGarments.map(async (draft, idx) => {
        const shouldCrop = batchSmartCropFlags[idx] !== false;
        const cropBox =
          shouldCrop && draft.cropBox && normalizeCropBox(draft.cropBox) ? draft.cropBox : null;
        try {
          const res = await cropAndNormalizeGarmentImage(previewDataUrl, cropBox, 0.06, 0.85);
          return res.dataUrl;
        } catch (err) {
          console.warn(`Failed to generate 3:4 preview for batch item ${idx}:`, err);
          return null;
        }
      })
    ).then((previews) => {
      if (isMounted) setBatchNormalizedPreviews(previews);
    });

    return () => {
      isMounted = false;
    };
  }, [previewDataUrl, draftBatchGarments, batchSmartCropFlags]);

  const handleSwitchCategory = (targetCategory: Category) => {
    if (!draftEditItem || draftEditItem.category === targetCategory) return;
    const switched = switchDraftItemCategory(draftEditItem, targetCategory, mergedClosetData.items);
    setDraftEditItem(switched);
    setIsCategorySwitched(true);
    setJsonInput(JSON.stringify(switched, null, 2));
  };

  const handleUpdateDraftField = <K extends keyof BatchGarmentDraftItem>(
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => {
    if (!draftEditItem) return;
    const updated = { ...draftEditItem, [field]: value };
    setDraftEditItem(updated);
    setJsonInput(JSON.stringify(updated, null, 2));
  };

  const handleUpdateMeasurement = (key: keyof GarmentMeasurements, rawVal: string) => {
    if (!draftEditItem) return;
    handleUpdateDraftField('measurements', updateMeasurementValue(draftEditItem.measurements, key, rawVal));
  };

  const handleSwitchBatchItemCategory = (idx: number, targetCategory: Category) => {
    if (!draftBatchGarments || draftBatchGarments[idx]?.category === targetCategory) return;
    const switched = switchDraftItemCategory(draftBatchGarments[idx], targetCategory, mergedClosetData.items);
    const nextList = [...draftBatchGarments];
    nextList[idx] = switched as BatchGarmentDraftItem;
    setDraftBatchGarments(nextList);
    setJsonInput(JSON.stringify({ garments: nextList }, null, 2));
  };

  const handleUpdateBatchItemField = <K extends keyof BatchGarmentDraftItem>(
    idx: number,
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => {
    if (!draftBatchGarments) return;
    const nextList = [...draftBatchGarments];
    nextList[idx] = { ...nextList[idx], [field]: value };
    setDraftBatchGarments(nextList);
    setJsonInput(JSON.stringify({ garments: nextList }, null, 2));
  };

  const handleUpdateBatchMeasurement = (
    idx: number,
    key: keyof GarmentMeasurements,
    rawVal: string
  ) => {
    if (!draftBatchGarments) return;
    handleUpdateBatchItemField(
      idx,
      'measurements',
      updateMeasurementValue(draftBatchGarments[idx].measurements, key, rawVal)
    );
  };

  const recordFailedDriveUploads = (newFailedUploads: FailedDriveUploadItem[]) => {
    if (newFailedUploads.length === 0) return;
    const updatedFailed = mergeFailedDriveUploads(failedDriveUploads, newFailedUploads);
    setFailedDriveUploads(updatedFailed);
    if (typeof window !== 'undefined' && window.localStorage) {
      saveFailedDriveUploadsToStorage(window.localStorage, updatedFailed);
    }
  };

  // Step 3: 単一アイテムの適用
  const handleApplyJson = async () => {
    if (isApplyingSingle) return;
    setImportStatus(null);
    const parseRes = parseSyncInputJson(jsonInput, mergedClosetData.items);

    if (!parseRes.item || parseRes.kind !== 'single') {
      setImportStatus({
        type: 'error',
        message: parseRes.error || '有効な単一アイテムのJSONテキストを貼り付けてください。',
      });
      return;
    }

    setIsApplyingSingle(true);
    try {
      const candidateWithCrop = (draftEditItem
        ? { ...draftEditItem }
        : { ...parseRes.item }) as BatchGarmentDraftItem;

      const { cropBox: _unusedCropBox, ...candidateItem } = candidateWithCrop;
      candidateItem.measurements = validateGarmentMeasurements(
        candidateItem.measurements,
        candidateItem.category
      );

      const res = importCustomData(JSON.stringify(candidateItem));

      if (res.success) {
        const addedItem = res.addedItem;
        let extraMsg = '';
        let shouldPreservePhoto = false;

        if (currentBlob && addedItem) {
          const effectiveCropBox =
            applySmartCrop && draftCropBox && normalizeCropBox(draftCropBox) ? draftCropBox : null;
          let finalBlob = currentBlob;
          let finalDataUrl = previewDataUrl;
          let isNormalized = false;

          if (previewDataUrl && typeof document !== 'undefined') {
            try {
              const normalized = await cropAndNormalizeGarmentImage(
                previewDataUrl,
                effectiveCropBox,
                0.06,
                0.85
              );
              finalBlob = normalized.blob;
              finalDataUrl = normalized.dataUrl;
              isNormalized = true;
            } catch (cropErr) {
              console.warn('Smart crop failed, fallback to original blob:', cropErr);
            }
          }

          const label = isNormalized ? '3:4正規化版' : '元画像フォールバック';
          let localSaveOk = false;

          try {
            await saveImageBlob(addedItem.id, finalBlob, Date.now());
            localSaveOk = true;
          } catch (saveErr: unknown) {
            console.error('Failed to save image blob to IndexedDB:', saveErr);
            let stagedKey: string | null = null;
            if (finalDataUrl) {
              try {
                stagedKey = await savePendingRetryImage(addedItem.id, finalBlob, finalDataUrl);
              } catch (stageErr: unknown) {
                console.error('Failed to stage pending retry image:', stageErr);
              }
            }

            if (stagedKey) {
              recordFailedDriveUploads([
                {
                  itemId: addedItem.id,
                  label,
                  failedAt: Date.now(),
                  needsLocalSave: true,
                  pendingImageKey: stagedKey,
                },
              ]);
              try {
                await clearDraftImage();
              } catch (clearErr: unknown) {
                console.warn('Failed to clear draft image after staging:', clearErr);
              }
              setImageUploadStatus({
                type: 'error',
                text: '端末内 IndexedDB への本保存に失敗したため、アイテム専用領域へ画像を退避しました（下のボタンから本保存・送信を再試行できます）。',
              });
              extraMsg =
                '（※端末内 IndexedDB への本保存に失敗したため、画像を専用退避領域へ保持しました。下の「失敗した画像のみ再試行」から本保存と送信を再試行できます）';
            } else {
              shouldPreservePhoto = true;
              setImageUploadStatus({
                type: 'error',
                text: '端末内 IndexedDB への画像保存に失敗しました（下書き写真は保持されています）。',
              });
              extraMsg = '（※端末内への画像保存に失敗しました）';
            }
          }

          if (localSaveOk) {
            if (gasConfig.webAppUrl && finalDataUrl) {
              setImageUploadStatus({
                type: 'uploading',
                text: `Google ドライブへ「${addedItem.id}.jpg（${label}）」を自動アップロード中...`,
              });
              try {
                const uploadRes = await uploadImageToGas({
                  webAppUrl: gasConfig.webAppUrl,
                  secretToken: gasConfig.secretToken,
                  itemId: addedItem.id,
                  dataUrl: finalDataUrl,
                });
                if (uploadRes.ok) {
                  setImageUploadStatus({
                    type: 'success',
                    text: `Google ドライブへ「${addedItem.id}.jpg（${label}）」として自動保存しました！`,
                  });
                  extraMsg = isNormalized
                    ? '（Google ドライブへ3:4正規化画像を自動保存しました）'
                    : '（※画像正規化に失敗したため、Google ドライブへ元画像を自動保存しました）';
                } else {
                  recordFailedDriveUploads([
                    { itemId: addedItem.id, label, failedAt: Date.now() },
                  ]);
                  setImageUploadStatus({
                    type: 'error',
                    text: `ドライブ保存エラー: ${uploadRes.error || '通信エラー'}（端末内 IndexedDB には保存済みです。下のボタンから画像のみ再試行できます）`,
                  });
                  extraMsg =
                    '（※Google ドライブへの画像アップロードに失敗しました。下の「失敗した画像のみ再試行」から画像のみ再送信できます）';
                }
              } catch (uploadErr: unknown) {
                const errMsg = uploadErr instanceof Error ? uploadErr.message : '通信エラー';
                recordFailedDriveUploads([
                  { itemId: addedItem.id, label, failedAt: Date.now() },
                ]);
                setImageUploadStatus({
                  type: 'error',
                  text: `ドライブ保存エラー: ${errMsg}（端末内 IndexedDB には保存済みです。下のボタンから画像のみ再試行できます）`,
                });
                extraMsg =
                  '（※Google ドライブへの画像アップロードに失敗しました。下の「失敗した画像のみ再試行」から画像のみ再送信できます）';
              }
            } else {
              extraMsg = isNormalized
                ? `（端末内 IndexedDB に「${addedItem.id}（3:4正規化版）」として保存完了）`
                : `（※画像正規化に失敗したため、端末内 IndexedDB に「${addedItem.id}（元画像）」として保存完了）`;
            }

            try {
              await clearDraftImage();
            } catch (clearErr: unknown) {
              console.warn('Failed to clear draft image:', clearErr);
            }
          }
        }

        const colorStatusNote = !addedItem?.color
          ? addedItem?.notes?.includes('色の目安：')
            ? '（色未確定・メモに目安記録済）'
            : '（色未確定）'
          : '';

        setImportStatus({
          type: 'success',
          message: addedItem
            ? `「${addedItem.name} (${addedItem.id})」${colorStatusNote}を追加し、相手アイテム ${res.updatedPeersCount || 0}着の相性リストへ自動マージ＆クラウド同期を開始しました！ ${extraMsg}`
            : 'クローゼットデータを適用し、保存しました！',
        });

        setJsonInput('');
        setDraftEditItem(null);
        setDraftCropBox(null);
        setOptionalNote('');
        setIsCategorySwitched(false);
        if (!shouldPreservePhoto) {
          setNormalizedPreviewUrl(null);
          setCurrentBlob(null);
          setPreviewDataUrl(null);
          setIsDraftRestored(false);
        }
      } else {
        setImportStatus({
          type: 'error',
          message: res.error || 'JSONの検証に失敗しました。形式を確認してください。',
        });
      }
    } finally {
      setIsApplyingSingle(false);
    }
  };

  // Step 3: まとめ撮り服の一括マージ・保存・画像処理
  const handleApplyBatchGarments = async () => {
    if (!draftBatchGarments || draftBatchGarments.length === 0) return;
    setImportStatus(null);
    setIsApplyingBatch(true);

    try {
      const result = importBatchGarments(draftBatchGarments, batchIncludedFlags, { skipPush: true });

      if (!result.valid && result.appliedCount === 0) {
        setImportStatus({
          type: 'error',
          message: result.error || 'まとめ撮り一括登録の検証に失敗しました。',
        });
        return;
      }

      const appliedResults = result.results.filter(
        (r) => r.status === 'applied' && r.assignedId && r.item
      );

      let uploadSuccessCount = 0;
      const newFailedUploads: FailedDriveUploadItem[] = [];

      if (previewDataUrl && appliedResults.length > 0) {
        for (let i = 0; i < result.results.length; i++) {
          const resItem = result.results[i];
          if (resItem.status !== 'applied' || !resItem.assignedId) continue;

          const draft = draftBatchGarments[i];
          const shouldCrop = batchSmartCropFlags[i] !== false;
          const effectiveCropBox =
            shouldCrop && draft?.cropBox && normalizeCropBox(draft.cropBox)
              ? draft.cropBox
              : null;

          let finalBlob = currentBlob;
          let finalDataUrl = previewDataUrl;
          let isNormalized = false;

          try {
            const normalized = await cropAndNormalizeGarmentImage(
              previewDataUrl,
              effectiveCropBox,
              0.06,
              0.85
            );
            finalBlob = normalized.blob;
            finalDataUrl = normalized.dataUrl;
            isNormalized = true;
          } catch (cropErr) {
            console.warn(`Smart crop failed for ${resItem.assignedId}, fallback to original blob:`, cropErr);
          }

          if (finalBlob) {
            await saveImageBlob(resItem.assignedId, finalBlob, Date.now());
          }

          if (gasConfig.webAppUrl && finalDataUrl) {
            const label = isNormalized ? '3:4正規化版' : '元画像フォールバック';
            setImageUploadStatus({
              type: 'uploading',
              text: `Google ドライブへ「${resItem.assignedId}.jpg（${label}）」を一括アップロード中 (${uploadSuccessCount + newFailedUploads.length + 1}/${appliedResults.length}着)...`,
            });
            try {
              const uploadRes = await uploadImageToGas({
                webAppUrl: gasConfig.webAppUrl,
                secretToken: gasConfig.secretToken,
                itemId: resItem.assignedId,
                dataUrl: finalDataUrl,
              });
              if (uploadRes.ok) {
                uploadSuccessCount++;
              } else {
                newFailedUploads.push({
                  itemId: resItem.assignedId,
                  label,
                  failedAt: Date.now(),
                });
              }
            } catch {
              newFailedUploads.push({
                itemId: resItem.assignedId,
                label,
                failedAt: Date.now(),
              });
            }
          }
        }
      }

      recordFailedDriveUploads(newFailedUploads);

      if (gasConfig.webAppUrl && appliedResults.length > 0) {
        if (newFailedUploads.length === 0) {
          setImageUploadStatus({
            type: 'success',
            text: `Google ドライブへ全${uploadSuccessCount}着の画像を保存しました！`,
          });
        } else {
          setImageUploadStatus({
            type: 'error',
            text: `ドライブ保存: ${uploadSuccessCount}着成功 / ${newFailedUploads.length}着失敗（端末内 IndexedDB には全着保存済みです。下のボタンで画像のみ再試行できます）`,
          });
        }
      }

      triggerBackgroundPush();

      const remaining = result.remainingDrafts ?? [];
      if (remaining.length > 0) {
        setJsonInput(JSON.stringify({ garments: remaining }, null, 2));
        setDraftBatchGarments(remaining);
        setBatchIncludedFlags(remaining.map(() => true));
        setBatchSmartCropFlags(remaining.map(() => true));
        setImportStatus({
          type: 'success',
          message: `一部の服（${result.appliedCount}着）を登録しました！ 失敗した ${remaining.length}着 は下書きに残しています。内容を確認・修正して再登録してください。`,
        });
      } else {
        await clearDraftImage();
        setCurrentBlob(null);
        setPreviewDataUrl(null);
        setBatchNormalizedPreviews([]);
        setIsDraftRestored(false);
        setJsonInput('');
        setDraftBatchGarments(null);
        setBatchIncludedFlags([]);
        setBatchSmartCropFlags([]);
        setOptionalNote('');

        const unconfirmedCount = appliedResults.filter((r) => r.unconfirmedColorHint || r.warning).length;
        const colorNoteMsg =
          unconfirmedCount > 0
            ? `（うち${unconfirmedCount}着は色未確定として登録し、メモに目安を追記しました。後から写真からのフル見直しで確定できます）`
            : '';
        const uploadWarningMsg =
          newFailedUploads.length > 0
            ? ` ※Google ドライブへの画像アップロードに${newFailedUploads.length}着失敗しました。下の「失敗した画像のみ再試行」から画像のみアップロードできます。`
            : '';

        setImportStatus({
          type: 'success',
          message: `全${result.appliedCount}着を一括マージ・保存しました！ ${colorNoteMsg}${uploadWarningMsg}`,
        });
      }
    } catch (err: unknown) {
      console.error('Failed to apply batch garments:', err);
      setImportStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'まとめ撮り登録に失敗しました。',
      });
    } finally {
      setIsApplyingBatch(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header card */}
      <div className="p-4 bg-gradient-to-r from-blue-950/70 via-slate-900 to-indigo-950/70 border border-blue-800/50 rounded-2xl shadow-xl">
        <div className="flex items-center gap-2 text-blue-400 font-bold text-sm mb-1">
          <Sparkles className="w-4 h-4 text-blue-400" />
          <span>追加・相談</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          新しい服の写真を選ぶだけで、Gemini が種別・A4参照の色パレット・寸法・名前・切り抜き範囲・既存服との相性を全自動判定します。事前の種別選択や名前入力は不要です。
        </p>
      </div>

      {/* Step 1: Photo selection & draft storage */}
      <PhotoDraftSection
        registrationMode={registrationMode}
        onModeSwitch={handleModeSwitch}
        fileInputRef={fileInputRef}
        onFileSelect={handleFileSelect}
        isProcessingImage={isProcessingImage}
        previewDataUrl={previewDataUrl}
        onClearPhoto={handleClearPhoto}
        isDraftRestored={isDraftRestored}
        imageUploadStatus={imageUploadStatus}
        nextShirtId={nextShirtId}
        nextPantsId={nextPantsId}
        failedDriveUploads={failedDriveUploads}
        isRetryingDriveUploads={isRetryingDriveUploads}
        onRetryDriveUploads={handleRetryDriveUploads}
      />

      {/* Step 2: Memo & Prompt Generation */}
      <PromptGenerationSection
        registrationMode={registrationMode}
        items={mergedClosetData.items}
        wifeNgPairs={wifeNgPairs}
        activeWifeNgCount={activeWifeNgPairs.length}
        nextShirtId={nextShirtId}
        nextPantsId={nextPantsId}
        optionalNote={optionalNote}
        onChangeOptionalNote={setOptionalNote}
      />

      {/* Step 3: Apply JSON & Confirmation Panels */}
      <JsonApplySection
        registrationMode={registrationMode}
        nextShirtId={nextShirtId}
        nextPantsId={nextPantsId}
        jsonInput={jsonInput}
        onChangeJsonInput={setJsonInput}
        jsonParseWarning={jsonParseWarning}
        draftEditItem={draftEditItem}
        draftCropBox={draftCropBox}
        previewDataUrl={previewDataUrl}
        normalizedPreviewUrl={normalizedPreviewUrl}
        applySmartCrop={applySmartCrop}
        onToggleSmartCrop={setApplySmartCrop}
        onSwitchSingleCategory={handleSwitchCategory}
        onUpdateSingleField={handleUpdateDraftField}
        onUpdateSingleMeasurement={handleUpdateMeasurement}
        isCategorySwitched={isCategorySwitched}
        isApplyingSingle={isApplyingSingle}
        onApplySingle={handleApplyJson}
        draftBatchGarments={draftBatchGarments}
        batchEvaluatedEntries={batchEvaluatedEntries}
        batchIncludedCount={batchIncludedCount}
        batchNormalizedPreviews={batchNormalizedPreviews}
        batchSmartCropFlags={batchSmartCropFlags}
        onToggleBatchInclude={(idx, checked) => {
          const next = [...batchIncludedFlags];
          next[idx] = checked;
          setBatchIncludedFlags(next);
        }}
        onToggleBatchSmartCrop={(idx, checked) => {
          const next = [...batchSmartCropFlags];
          next[idx] = checked;
          setBatchSmartCropFlags(next);
        }}
        onSwitchBatchCategory={handleSwitchBatchItemCategory}
        onUpdateBatchField={handleUpdateBatchItemField}
        onUpdateBatchMeasurement={handleUpdateBatchMeasurement}
        isApplyingBatch={isApplyingBatch}
        onApplyBatch={handleApplyBatchGarments}
        failedDriveUploads={failedDriveUploads}
        isRetryingDriveUploads={isRetryingDriveUploads}
        onRetryDriveUploads={handleRetryDriveUploads}
        importStatus={importStatus}
      />

      {/* Gemini Stylist Shopping Consultation */}
      <ShoppingConsultationSection
        items={mergedClosetData.items}
        activeItemsCount={activeItems.length}
        activeShirtsCount={shirts.length}
        activePantsCount={pants.length}
        wifeNgPairs={wifeNgPairs}
        activeWifeNgCount={activeWifeNgPairs.length}
        wearHistory={wearHistory}
      />
    </div>
  );
};
