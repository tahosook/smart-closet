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
  persistAndUploadGarmentImage,
  processBatchGarmentImages,
  type BatchGarmentImagesSummary,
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
import {
  PromptGenerationSection,
  type SingleAnalysisStatus,
} from './PromptGenerationSection';
import { updateMeasurementValue } from './GarmentDraftEditor';
import { type EvaluatedBatchDraftEntry } from './BatchGarmentConfirmationPanel';
import { JsonApplySection } from './JsonApplySection';
import { ShoppingConsultationSection } from './ShoppingConsultationSection';
import { callGeminiProxy, extractJpegBase64 } from '../utils/geminiClient';
import {
  classifySingleRegistrationApiText,
  type SingleRegistrationManualOverrides,
} from '../utils/geminiRegistration';
import { buildSingleRegistrationPrompt } from '../utils/prompts';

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

  const [promptResetSignal, setPromptResetSignal] = useState(0);
  const skipNextJsonParseRef = useRef<{ json: string; items: ClosetItem[] } | null>(null);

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

  // 単一登録の任意 Gemini API 自動解析ステート
  const [isAnalyzingSingle, setIsAnalyzingSingle] = useState(false);
  const [isGeminiUnconfigured, setIsGeminiUnconfigured] = useState(false);
  const [singleAnalysisStatus, setSingleAnalysisStatus] = useState<SingleAnalysisStatus | null>(null);
  const singleAnalyzeAbortRef = useRef<AbortController | null>(null);
  const singleAnalyzeSeqRef = useRef<number>(0);

  const cancelSingleAnalysis = () => {
    singleAnalyzeSeqRef.current += 1;
    const controller = singleAnalyzeAbortRef.current;
    singleAnalyzeAbortRef.current = null;
    controller?.abort();
    setIsAnalyzingSingle(false);
  };

  useEffect(() => {
    return () => {
      singleAnalyzeSeqRef.current += 1;
      singleAnalyzeAbortRef.current?.abort();
      singleAnalyzeAbortRef.current = null;
    };
  }, []);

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
    cancelSingleAnalysis();
    setSingleAnalysisStatus(null);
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
    cancelSingleAnalysis();
    setSingleAnalysisStatus(null);
    setRegistrationMode(targetMode);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingImage(true);
    setImageUploadStatus({ type: 'idle', text: '' });
    cancelSingleAnalysis();
    setSingleAnalysisStatus(null);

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

  const singleEffectiveCropBox = useMemo<GarmentCropBox | null>(() => {
    if (!applySmartCrop || !draftCropBox) return null;
    return normalizeCropBox(draftCropBox) ?? null;
  }, [applySmartCrop, draftCropBox]);

  const singleCropSpecKey = singleEffectiveCropBox
    ? `${singleEffectiveCropBox.ymin},${singleEffectiveCropBox.xmin},${singleEffectiveCropBox.ymax},${singleEffectiveCropBox.xmax}`
    : 'full';

  const batchCropSpecsKey = useMemo(() => {
    if (!draftBatchGarments || draftBatchGarments.length === 0) return '';
    return draftBatchGarments
      .map((draft, idx) => {
        const shouldCrop = batchSmartCropFlags[idx] !== false;
        const norm = shouldCrop ? normalizeCropBox(draft.cropBox) : undefined;
        return norm ? `${norm.ymin},${norm.xmin},${norm.ymax},${norm.xmax}` : 'full';
      })
      .join('|');
  }, [draftBatchGarments, batchSmartCropFlags]);

  // JSON入力のリアルタイム解析（確認パネルからのインライン編集起因時は設定・警告を上書きしない）
  useEffect(() => {
    const skipTarget = skipNextJsonParseRef.current;
    if (skipTarget && skipTarget.json === jsonInput && skipTarget.items === mergedClosetData.items) {
      skipNextJsonParseRef.current = null;
      return;
    }
    skipNextJsonParseRef.current = null;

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

  // 3:4 プレビュー生成（単一：座標または切り抜きON/OFFが変化したときのみ再生成）
  useEffect(() => {
    let isMounted = true;
    if (!previewDataUrl || typeof document === 'undefined') {
      setNormalizedPreviewUrl(null);
      return;
    }

    let cropBox: GarmentCropBox | null = null;
    if (singleCropSpecKey !== 'full') {
      const [ymin, xmin, ymax, xmax] = singleCropSpecKey.split(',').map(Number);
      cropBox = { ymin, xmin, ymax, xmax };
    }

    cropAndNormalizeGarmentImage(previewDataUrl, cropBox, 0.06, 0.85)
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
  }, [previewDataUrl, singleCropSpecKey]);

  // 3:4 プレビュー生成（まとめ撮り：座標配列または各着切り抜きON/OFFが変化したときのみ再生成）
  useEffect(() => {
    let isMounted = true;
    if (!previewDataUrl || !batchCropSpecsKey || typeof document === 'undefined') {
      setBatchNormalizedPreviews([]);
      return;
    }

    const specs = batchCropSpecsKey.split('|');
    Promise.all(
      specs.map(async (spec, idx) => {
        let cropBox: GarmentCropBox | null = null;
        if (spec !== 'full') {
          const [ymin, xmin, ymax, xmax] = spec.split(',').map(Number);
          cropBox = { ymin, xmin, ymax, xmax };
        }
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
  }, [previewDataUrl, batchCropSpecsKey]);

  const setJsonInputFromInlineDraft = (nextJson: string) => {
    skipNextJsonParseRef.current = { json: nextJson, items: mergedClosetData.items };
    setJsonInput(nextJson);
  };

  const handleSwitchCategory = (targetCategory: Category) => {
    if (!draftEditItem || draftEditItem.category === targetCategory) return;
    const switched = switchDraftItemCategory(draftEditItem, targetCategory, mergedClosetData.items);
    setDraftEditItem(switched);
    setIsCategorySwitched(true);
    setJsonInputFromInlineDraft(JSON.stringify(switched, null, 2));
  };

  const handleUpdateDraftField = <K extends keyof BatchGarmentDraftItem>(
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => {
    if (!draftEditItem) return;
    const updated = { ...draftEditItem, [field]: value };
    setDraftEditItem(updated);
    setJsonInputFromInlineDraft(JSON.stringify(updated, null, 2));
  };

  const handleUpdateMeasurement = (key: keyof GarmentMeasurements, rawVal: string) => {
    if (!draftEditItem) return;
    handleUpdateDraftField('measurements', updateMeasurementValue(draftEditItem.measurements, key, rawVal));
  };

  const handleSwitchBatchItemCategory = (idx: number, targetCategory: Category) => {
    if (!draftBatchGarments || draftBatchGarments[idx]?.category === targetCategory) return;
    // まとめ撮りドラフトには固定 ID / imageUrl を持たせず、部分失敗時の既存 ID 衝突を防止する
    const {
      id: _unusedId,
      imageUrl: _unusedImageUrl,
      ...switchedWithoutIds
    } = switchDraftItemCategory(draftBatchGarments[idx], targetCategory, mergedClosetData.items);
    const nextList = [...draftBatchGarments];
    nextList[idx] = switchedWithoutIds as BatchGarmentDraftItem;
    setDraftBatchGarments(nextList);
    setJsonInputFromInlineDraft(JSON.stringify({ garments: nextList }, null, 2));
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
    setJsonInputFromInlineDraft(JSON.stringify({ garments: nextList }, null, 2));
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

  const handleAnalyzeSingleWithGemini = async (
    overrides: SingleRegistrationManualOverrides
  ) => {
    if (registrationMode !== 'single' || isAnalyzingSingle || isProcessingImage) return;

    if (!previewDataUrl) {
      setSingleAnalysisStatus({
        type: 'error',
        code: 'invalid_request',
        message: '写真を選択してから自動解析を実行してください。',
        canRetry: false,
      });
      return;
    }

    const imagePayload = extractJpegBase64(previewDataUrl);
    if (!imagePayload) {
      setSingleAnalysisStatus({
        type: 'error',
        code: 'invalid_request',
        message: 'JPEG 形式の写真のみ自動解析に対応しています。写真を再選択するかコピー方式をご利用ください。',
        canRetry: false,
      });
      return;
    }

    cancelSingleAnalysis();
    const seq = singleAnalyzeSeqRef.current;
    const controller = new AbortController();
    singleAnalyzeAbortRef.current = controller;

    setIsAnalyzingSingle(true);
    setSingleAnalysisStatus(null);
    setImportStatus(null);

    try {
      const promptText = buildSingleRegistrationPrompt({
        items: mergedClosetData.items,
        wifeNgPairs,
        nextShirtId,
        nextPantsId,
        optionalNote,
        manualCategory: overrides.manualCategory,
        manualIsOuterwear: overrides.manualIsOuterwear,
        manualItemName: overrides.manualItemName,
        manualSleeve: overrides.manualSleeve,
      });

      const result = await callGeminiProxy(
        {
          task: 'single_registration',
          contents: [{ role: 'user', text: promptText }],
          image: imagePayload,
        },
        { signal: controller.signal }
      );

      if (singleAnalyzeSeqRef.current !== seq || singleAnalyzeAbortRef.current !== controller) {
        return;
      }

      if (result.ok) {
        const outcome = classifySingleRegistrationApiText(result.text, mergedClosetData.items);
        if (outcome.kind === 'ready') {
          setJsonInput(outcome.rawText);
          setSingleAnalysisStatus({
            type: 'success',
            message: outcome.message,
          });
        } else {
          // 既存の Step 3 入力（jsonInput）を自動で上書きせず、明示操作時のみ反映できるようにする
          setSingleAnalysisStatus({
            type: 'warning',
            message: outcome.message,
            canRetry: true,
            failedRawText: outcome.rawText,
          });
        }
        return;
      }

      if (result.code === 'unconfigured') {
        setIsGeminiUnconfigured(true);
        setSingleAnalysisStatus({
          type: 'unconfigured',
          code: result.code,
          message: result.message,
          canRetry: false,
        });
        return;
      }

      setSingleAnalysisStatus({
        type: 'error',
        code: result.code,
        message: result.message,
        canRetry: result.code !== 'unauthorized' && result.code !== 'aborted',
      });
    } finally {
      if (singleAnalyzeAbortRef.current === controller) {
        singleAnalyzeAbortRef.current = null;
        setIsAnalyzingSingle(false);
      }
    }
  };

  // Step 3: 単一アイテムの適用
  const handleApplyJson = async () => {
    if (isApplyingSingle) return;
    cancelSingleAnalysis();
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
          if (gasConfig.webAppUrl && finalDataUrl) {
            setImageUploadStatus({
              type: 'uploading',
              text: `Google ドライブへ「${addedItem.id}.jpg（${label}）」を自動アップロード中...`,
            });
          }

          const imageRes = await persistAndUploadGarmentImage(
            addedItem.id,
            finalBlob,
            finalDataUrl,
            label,
            gasConfig,
            {
              saveImageBlobFn: saveImageBlob,
              savePendingRetryImageFn: savePendingRetryImage,
              uploadImageToGasFn: uploadImageToGas,
            }
          );

          if (imageRes.localSaveOk) {
            if (imageRes.driveOutcome === 'uploaded') {
              setImageUploadStatus({
                type: 'success',
                text: `Google ドライブへ「${addedItem.id}.jpg（${label}）」として自動保存しました！`,
              });
              extraMsg = isNormalized
                ? '（Google ドライブへ3:4正規化画像を自動保存しました）'
                : '（※画像正規化に失敗したため、Google ドライブへ元画像を自動保存しました）';
            } else if (imageRes.driveOutcome === 'failed' && imageRes.failedItem) {
              recordFailedDriveUploads([imageRes.failedItem]);
              setImageUploadStatus({
                type: 'error',
                text: `ドライブ保存エラー: ${imageRes.driveError || '通信エラー'}（端末内 IndexedDB には保存済みです。下のボタンから画像のみ再試行できます）`,
              });
              extraMsg =
                '（※Google ドライブへの画像アップロードに失敗しました。下の「失敗した画像のみ再試行」から画像のみ再送信できます）';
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
          } else if (imageRes.stagedForRetry && imageRes.failedItem) {
            recordFailedDriveUploads([imageRes.failedItem]);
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
        setSingleAnalysisStatus(null);
        setPromptResetSignal((prev) => prev + 1);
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

      const targets = result.results.flatMap((resItem, idx) => {
        if (resItem.status !== 'applied' || !resItem.assignedId) return [];
        const draft = draftBatchGarments[idx];
        const shouldCrop = batchSmartCropFlags[idx] !== false;
        const effectiveCropBox =
          shouldCrop && draft?.cropBox && normalizeCropBox(draft.cropBox)
            ? draft.cropBox
            : null;
        return [{ assignedId: resItem.assignedId, cropBox: effectiveCropBox }];
      });

      let imageSummary: BatchGarmentImagesSummary = {
        failedUploads: [],
        uploadSuccessCount: 0,
        driveFailureCount: 0,
        localSaveSuccessCount: 0,
        stagedLocalSaveCount: 0,
        unstagedLocalSaveCount: 0,
      };
      let imageBatchUnexpectedError = false;

      if (previewDataUrl && targets.length > 0) {
        try {
          imageSummary = await processBatchGarmentImages(
            targets,
            previewDataUrl,
            currentBlob,
            gasConfig,
            {
              cropAndNormalizeFn: cropAndNormalizeGarmentImage,
              saveImageBlobFn: saveImageBlob,
              savePendingRetryImageFn: savePendingRetryImage,
              uploadImageToGasFn: uploadImageToGas,
              onUploadProgress: ({ itemId, label, index, total }) => {
                setImageUploadStatus({
                  type: 'uploading',
                  text: `Google ドライブへ「${itemId}.jpg（${label}）」を一括アップロード中 (${index}/${total}着)...`,
                });
              },
            }
          );
        } catch (imgErr: unknown) {
          console.error('Unexpected error during batch image processing:', imgErr);
          imageBatchUnexpectedError = true;
        }
      }

      // 既に result.appliedCount > 0 の服データは保存済みのため、失敗キュー記録とクラウド同期開始は必ず実行する
      recordFailedDriveUploads(imageSummary.failedUploads);
      triggerBackgroundPush();

      if (imageBatchUnexpectedError) {
        setImageUploadStatus({
          type: 'error',
          text: '一部の画像処理中に予期せぬエラーが発生しました（服データは保存済みです）。',
        });
      } else if (imageSummary.stagedLocalSaveCount > 0 || imageSummary.unstagedLocalSaveCount > 0) {
        const parts: string[] = [];
        if (imageSummary.stagedLocalSaveCount > 0) {
          parts.push(`${imageSummary.stagedLocalSaveCount}着を専用退避領域へ保持（下のボタンから本保存・送信を再試行できます）`);
        }
        if (imageSummary.unstagedLocalSaveCount > 0) {
          parts.push(`${imageSummary.unstagedLocalSaveCount}着の退避にも失敗（下書き写真は保持しています）`);
        }
        if (imageSummary.driveFailureCount > 0) {
          parts.push(`ドライブ送信失敗 ${imageSummary.driveFailureCount}着`);
        }
        setImageUploadStatus({
          type: 'error',
          text: `端末内 IndexedDB への一部画像の保存に失敗しました（${parts.join(' / ')}）`,
        });
      } else if (gasConfig.webAppUrl && appliedResults.length > 0) {
        if (imageSummary.driveFailureCount === 0) {
          setImageUploadStatus({
            type: 'success',
            text: `Google ドライブへ全${imageSummary.uploadSuccessCount}着の画像を保存しました！`,
          });
        } else {
          setImageUploadStatus({
            type: 'error',
            text: `ドライブ保存: ${imageSummary.uploadSuccessCount}着成功 / ${imageSummary.driveFailureCount}着失敗（端末内 IndexedDB には全着保存済みです。下のボタンで画像のみ再試行できます）`,
          });
        }
      }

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
        const shouldPreservePhoto =
          imageSummary.unstagedLocalSaveCount > 0 || imageBatchUnexpectedError;
        if (!shouldPreservePhoto) {
          try {
            await clearDraftImage();
          } catch (clearErr: unknown) {
            console.warn('Failed to clear draft image:', clearErr);
          }
          setCurrentBlob(null);
          setPreviewDataUrl(null);
          setBatchNormalizedPreviews([]);
          setIsDraftRestored(false);
        }

        // 服データは登録済みのため、入力JSON・確認パネルは確実にクリアして二重登録を防止する
        setJsonInput('');
        setDraftBatchGarments(null);
        setBatchIncludedFlags([]);
        setBatchSmartCropFlags([]);
        setOptionalNote('');
        setPromptResetSignal((prev) => prev + 1);

        const unconfirmedCount = appliedResults.filter((r) => r.unconfirmedColorHint || r.warning).length;
        const colorNoteMsg =
          unconfirmedCount > 0
            ? `（うち${unconfirmedCount}着は色未確定として登録し、メモに目安を追記しました。後から写真からのフル見直しで確定できます）`
            : '';
        const imageNotes: string[] = [];
        if (imageSummary.stagedLocalSaveCount > 0) {
          imageNotes.push(
            `端末内 IndexedDB への本保存に失敗した${imageSummary.stagedLocalSaveCount}着を専用退避領域へ保持しました。下の「失敗した画像のみ再試行」から本保存と送信を再試行できます`
          );
        }
        if (imageSummary.unstagedLocalSaveCount > 0 || imageBatchUnexpectedError) {
          imageNotes.push('一部画像の保存に失敗したため下書き写真を保持しています');
        }
        if (imageSummary.driveFailureCount > 0) {
          imageNotes.push(
            `Google ドライブへの画像アップロードに${imageSummary.driveFailureCount}着失敗しました。下の「失敗した画像のみ再試行」から画像のみアップロードできます`
          );
        }
        const uploadWarningMsg = imageNotes.length > 0 ? ` ※${imageNotes.join(' / ')}` : '';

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
      <div className="p-4 bg-linear-to-r from-blue-950/70 via-slate-900 to-indigo-950/70 border border-blue-800/50 rounded-2xl shadow-xl">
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
        resetSignal={promptResetSignal}
        hasPhoto={Boolean(previewDataUrl)}
        isProcessingImage={isProcessingImage}
        isAnalyzing={isAnalyzingSingle}
        isApiUnconfigured={isGeminiUnconfigured}
        analysisStatus={singleAnalysisStatus}
        onAnalyzeWithGemini={handleAnalyzeSingleWithGemini}
        onCancelAnalysis={cancelSingleAnalysis}
        onRetryAnalysis={handleAnalyzeSingleWithGemini}
        onApplyFailedRawText={(rawText) => {
          setJsonInput(rawText);
          setSingleAnalysisStatus(null);
        }}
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
