import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { X, Layers, Zap } from 'lucide-react';
import { useClosetStore } from '../hooks/useClosetStore';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import { readFileAsText } from '../utils/fileReader';
import { getImageBlob } from '../utils/imageStore';
import {
  computeImageHashesFromBlob,
  generateRebuildContactSheets,
  type RebuildContactSheetResult,
} from '../utils/imageProcessor';
import {
  detectDuplicateGarmentGroups,
  previewDuplicateMerge,
} from '../utils/duplicateMerge';
import {
  validateAndBuildRebuildDiffs,
  buildBatchRebuildFieldSelections,
} from '../utils/wardrobeRebuild';
import {
  buildWardrobeRebuildPrompt,
  buildQuickRebuildPrompt,
} from '../utils/prompts';
import type {
  DuplicateGroupCandidate,
  DuplicateMergeSelection,
  RebuildItemDiff,
  RebuildFieldSelection,
  RebuildFieldKey,
  RebuildMode,
} from '../types/closet';
import { RebuildDuplicateStep } from './RebuildDuplicateStep';
import { RebuildPromptInputStep } from './RebuildPromptInputStep';
import { RebuildDiffStep } from './RebuildDiffStep';

interface WardrobeRebuildModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: RebuildMode;
}

export const WardrobeRebuildModal: React.FC<WardrobeRebuildModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'quick',
}) => {
  const {
    closetData,
    wearHistory,
    wifeNgPairs,
    mergeDuplicateGarments,
    applyWardrobeRebuild,
    gasConfig,
  } = useClosetStore();

  const [rebuildMode, setRebuildMode] = useState<RebuildMode>(initialMode);
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);

  // ----------------------------------------------------
  // Step 1: 重複検出・統合ステート
  // ----------------------------------------------------
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroupCandidate[]>([]);
  const [isDetectingDuplicates, setIsDetectingDuplicates] = useState(false);
  const [mergeSelections, setMergeSelections] = useState<Record<string, DuplicateMergeSelection>>({});
  const [deleteImagesOnGas, setDeleteImagesOnGas] = useState(true);
  const [isMerging, setIsMerging] = useState(false);
  const [mergeSuccessMessage, setMergeSuccessMessage] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);

  // ----------------------------------------------------
  // Step 2: コンタクトシート＆プロンプト生成ステート
  // ----------------------------------------------------
  const [contactSheets, setContactSheets] = useState<RebuildContactSheetResult[]>([]);
  const [isGeneratingSheets, setIsGeneratingSheets] = useState(false);
  const [contactSheetError, setContactSheetError] = useState<string | null>(null);
  const { status: copyStatus, copy: copyPromptWithFeedback } = useCopyFeedback();
  const [rebuildJsonInput, setRebuildJsonInput] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const contactSheetGenRef = useRef(0);

  const invalidateAndClearContactSheets = useCallback(() => {
    contactSheetGenRef.current++;
    setContactSheets([]);
    setIsGeneratingSheets(false);
    setContactSheetError(null);
  }, []);

  useEffect(() => {
    return () => {
      contactSheetGenRef.current++;
    };
  }, []);

  // ----------------------------------------------------
  // Step 3: 差分比較＆選択適用ステート
  // ----------------------------------------------------
  const [rebuildDiffs, setRebuildDiffs] = useState<RebuildItemDiff[]>([]);
  const [fieldSelections, setFieldSelections] = useState<Record<string, RebuildFieldSelection>>({});
  const [isApplyingRebuild, setIsApplyingRebuild] = useState(false);
  const [rebuildSuccessMessage, setRebuildSuccessMessage] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  const isCloseBlocked = isMerging;

  const handleRequestClose = useCallback(() => {
    if (isCloseBlocked) return;
    onClose();
  }, [isCloseBlocked, onClose]);

  // Escape キーでモーダルを閉じる（重複統合中は抑止）
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCloseBlocked) {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCloseBlocked, handleRequestClose]);

  // モーダルオープン時の初期化
  useEffect(() => {
    if (!isOpen) {
      // モーダルが閉じたら初期化
      setActiveStep(1);
      setMergeSuccessMessage(null);
      setMergeError(null);
      setDuplicateGroups([]);
      invalidateAndClearContactSheets();
      setRebuildSuccessMessage(null);
      setApplyError(null);
      setParseError(null);
      setSelectedFileName(null);
      setRebuildDiffs([]);
      setFieldSelections({});
      setRebuildJsonInput('');
      return;
    }

    setRebuildMode(initialMode);
    setActiveStep(1);
  }, [isOpen, initialMode]);

  // フル見直し時の重複検出（フルモード選択時のみ写真ハッシュ照合を実行）
  useEffect(() => {
    if (!isOpen || rebuildMode !== 'full') {
      return;
    }

    let isMounted = true;
    const runDuplicateDetection = async () => {
      setIsDetectingDuplicates(true);
      try {
        const hashes: Record<string, { sha256: string; dhash: string }> = {};
        for (const item of closetData.items) {
          const blob = await getImageBlob(item.id);
          if (blob) {
            try {
              const h = await computeImageHashesFromBlob(blob);
              hashes[item.id] = h;
            } catch (e) {
              console.warn(`画像ハッシュ計算失敗 [${item.id}]:`, e);
            }
          }
        }

        if (!isMounted) return;

        const groups = detectDuplicateGarmentGroups({
          items: closetData.items,
          imageHashes: hashes,
        });

        setDuplicateGroups(groups);

        const initialSelections: Record<string, DuplicateMergeSelection> = {};
        for (const g of groups) {
          initialSelections[g.groupId] = {
            survivorId: g.defaultSurvivorId,
            removedIds: g.itemIds.filter((id) => id !== g.defaultSurvivorId),
            included: true,
          };
        }
        setMergeSelections(initialSelections);
      } catch (err) {
        console.error('重複検出エラー:', err);
      } finally {
        if (isMounted) setIsDetectingDuplicates(false);
      }
    };

    runDuplicateDetection();

    return () => {
      isMounted = false;
    };
  }, [isOpen, rebuildMode, closetData.items]);

  const handleSwitchMode = (newMode: RebuildMode) => {
    if (isMerging || newMode === rebuildMode) return;
    setRebuildMode(newMode);
    setActiveStep(1);
    setParseError(null);
    setMergeSuccessMessage(null);
    setMergeError(null);
    invalidateAndClearContactSheets();
    setApplyError(null);
    setRebuildSuccessMessage(null);
    setRebuildDiffs([]);
    setFieldSelections({});
    setRebuildJsonInput('');
    setSelectedFileName(null);
  };

  // 重複検出・統合プレビューの計算
  const mergePreview = useMemo(() => {
    const selectionsList = Object.values(mergeSelections);
    return previewDuplicateMerge({
      closetData,
      wearHistory,
      wifeNgPairs,
      selections: selectionsList,
    });
  }, [closetData, wearHistory, wifeNgPairs, mergeSelections]);

  // 重複統合の survivor 切り替え
  const handleSurvivorChange = (groupId: string, newSurvivorId: string) => {
    const group = duplicateGroups.find((g) => g.groupId === groupId);
    if (!group) return;

    setMergeSelections((prev) => ({
      ...prev,
      [groupId]: {
        ...prev[groupId],
        survivorId: newSurvivorId,
        removedIds: group.itemIds.filter((id) => id !== newSurvivorId),
      },
    }));
  };

  // 重複統合グループの対象チェック切り替え
  const handleToggleGroupIncluded = (groupId: string) => {
    setMergeSelections((prev) => ({
      ...prev,
      [groupId]: {
        ...prev[groupId],
        included: !prev[groupId]?.included,
      },
    }));
  };

  // 重複統合の実行
  const handleExecuteMerge = async () => {
    const selectionsList = Object.values(mergeSelections).filter((s) => s.included);
    if (selectionsList.length === 0) return;

    setIsMerging(true);
    setMergeSuccessMessage(null);
    setMergeError(null);
    try {
      const res = await mergeDuplicateGarments(selectionsList, {
        deleteImages: deleteImagesOnGas && Boolean(gasConfig.webAppUrl),
      });

      if (res.ok) {
        setMergeSuccessMessage(
          `重複の統合が完了しました（${res.mergedCount}組を統合、${res.removedItemIds.length}着を整理）。`
        );
        // 重複グループリストと旧コンタクトシート（削除済みIDを含むため）をクリアし、進行中生成を無効化
        setDuplicateGroups([]);
        invalidateAndClearContactSheets();
      } else {
        setMergeError(`重複統合に失敗しました: ${res.error || '不明なエラー'}`);
      }
    } catch (err) {
      setMergeError(`重複統合中にエラーが発生しました: ${(err as Error).message}`);
    } finally {
      setIsMerging(false);
    }
  };

  // ----------------------------------------------------
  // Step 2: コンタクトシート生成とプロンプトコピー
  // ----------------------------------------------------
  const handleGenerateContactSheets = async () => {
    const generationId = ++contactSheetGenRef.current;
    setIsGeneratingSheets(true);
    setContactSheetError(null);
    try {
      const blobsMap = new Map<string, Blob>();
      for (const item of closetData.items) {
        if (contactSheetGenRef.current !== generationId) return;
        const b = await getImageBlob(item.id);
        if (b) blobsMap.set(item.id, b);
      }

      const sheets = await generateRebuildContactSheets(closetData.items, blobsMap, 12);
      if (contactSheetGenRef.current !== generationId) return;
      setContactSheets(sheets);
    } catch (err) {
      if (contactSheetGenRef.current !== generationId) return;
      setContactSheetError(`コンタクトシートの生成に失敗しました: ${(err as Error).message}`);
    } finally {
      if (contactSheetGenRef.current === generationId) {
        setIsGeneratingSheets(false);
      }
    }
  };

  const generatedPrompt = useMemo(() => {
    if (rebuildMode === 'quick') {
      return buildQuickRebuildPrompt({
        items: closetData.items,
        wifeNgPairs,
      });
    }
    const sheetsCount =
      contactSheets.length > 0 ? contactSheets.length : Math.ceil(closetData.items.length / 12);
    return buildWardrobeRebuildPrompt({
      items: closetData.items,
      contactSheetsCount: sheetsCount,
      wifeNgPairs,
    });
  }, [rebuildMode, closetData.items, wifeNgPairs, contactSheets.length]);

  const handleCopyPrompt = async () => {
    await copyPromptWithFeedback(generatedPrompt);
  };

  const processRebuildJsonText = (rawText: string) => {
    setParseError(null);
    const result = validateAndBuildRebuildDiffs(rawText, closetData.items, rebuildMode);
    if (!result.valid || !result.diffs) {
      setParseError(result.error || 'JSONの解析に失敗しました。');
      return false;
    }

    setRebuildSuccessMessage(null);
    setApplyError(null);
    setRebuildDiffs(result.diffs);

    const initialFieldSelections: Record<string, RebuildFieldSelection> = {};
    for (const d of result.diffs) {
      initialFieldSelections[d.id] = { ...d.defaultSelection };
    }
    setFieldSelections(initialFieldSelections);
    // クイックは Step 2 (全2ステップ)、フルは Step 3 (全3ステップ) へ遷移
    setActiveStep(rebuildMode === 'quick' ? 2 : 3);
    return true;
  };

  const handleParseRebuildJson = () => {
    processRebuildJsonText(rebuildJsonInput);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setParseError(null);

    try {
      const text = await readFileAsText(file);

      if (!text || !text.trim()) {
        setParseError(
          '選択されたファイルが空です。Geminiの回答JSONが含まれるファイル（.json / .txt）を選択してください。'
        );
        return;
      }

      setRebuildJsonInput(text);
      processRebuildJsonText(text);
    } catch (err) {
      console.error('File read error:', err);
      setParseError(
        'ファイルの読み取りに失敗しました。別のファイルを選択するか、テキストを貼り付けてください。'
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // ----------------------------------------------------
  // Step 3: 差分選択適用のハンドラ
  // ----------------------------------------------------
  const handleToggleField = (itemId: string, field: RebuildFieldKey) => {
    setFieldSelections((prev) => {
      const current = prev[itemId] || {
        name: false,
        color: false,
        seasonSleeve: false,
        scores: false,
        measurements: false,
        notes: false,
        compatibility: false,
        isOuterwear: false,
      };
      return {
        ...prev,
        [itemId]: {
          ...current,
          [field]: !current[field],
        },
      };
    });
  };

  const handleBatchSelectAll = (select: boolean, filterProtected = false) => {
    setFieldSelections(() => buildBatchRebuildFieldSelections(rebuildDiffs, select, filterProtected));
  };

  const handleApplyRebuild = () => {
    if (isApplyingRebuild || Boolean(rebuildSuccessMessage)) return;

    setIsApplyingRebuild(true);
    setRebuildSuccessMessage(null);
    setApplyError(null);
    try {
      const res = applyWardrobeRebuild(rebuildDiffs, fieldSelections);
      if (res.valid) {
        setRebuildSuccessMessage(
          rebuildMode === 'quick'
            ? `クイック見直しの適用が完了しました（${res.appliedItemsCount}着のデータを更新）。変更は自動でクラウドへ同期されます。`
            : `フル見直しの適用が完了しました（${res.appliedItemsCount}着のデータを更新）。変更は自動でクラウドへ同期されます。`
        );
        contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setApplyError(`適用に失敗しました: ${res.error || '不明なエラー'}`);
      }
    } catch (err) {
      setApplyError(`見直し適用エラー: ${(err as Error).message}`);
    } finally {
      setIsApplyingRebuild(false);
    }
  };

  if (!isOpen) return null;

  const isDiffStep = rebuildMode === 'quick' ? activeStep === 2 : activeStep === 3;
  const isPromptInputStep = rebuildMode === 'quick' ? activeStep === 1 : activeStep === 2;
  const isDuplicateStep = rebuildMode === 'full' && activeStep === 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wardrobe-rebuild-modal-title"
      onClick={handleRequestClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-700 text-slate-100 w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        {/* ヘッダー */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60 text-white">
          <div>
            <h2 id="wardrobe-rebuild-modal-title" className="text-lg font-bold flex items-center gap-2">
              {rebuildMode === 'quick' ? (
                <>
                  <Zap className="w-5 h-5 text-amber-400" />
                  ⚡ ワードローブ クイック見直し（相性・羽織り）
                </>
              ) : (
                <>
                  <Layers className="w-5 h-5 text-indigo-400" />
                  📸 ワードローブ フル見直し ＆ 重複統合
                </>
              )}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {rebuildMode === 'quick'
                ? '写真を使わず、登録済みの文字情報と最新ルールから相性・羽織りを高速に再判定します'
                : '保存写真を正本として、13色パレット・属性・相性を丸ごと見直します'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isCloseBlocked}
            className="p-2 -mr-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
            title={isCloseBlocked ? '重複統合の完了までお待ちください' : '閉じる'}
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* モード切替タブ */}
        <div className="flex border-b border-slate-800 bg-slate-950/40 text-xs font-medium">
          <button
            type="button"
            onClick={() => handleSwitchMode('quick')}
            className={`flex-1 py-2.5 px-3 text-center border-b-2 flex items-center justify-center gap-1.5 transition-colors min-h-[44px] ${
              rebuildMode === 'quick'
                ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>⚡ クイック見直し（写真不要・約1分）</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('full')}
            className={`flex-1 py-2.5 px-3 text-center border-b-2 flex items-center justify-center gap-1.5 transition-colors min-h-[44px] ${
              rebuildMode === 'full'
                ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>📸 フル見直し ＆ 重複統合（写真を正本）</span>
          </button>
        </div>

        {/* ステップナビゲーション */}
        <div className="flex border-b border-slate-800 bg-slate-950/30 text-xs sm:text-sm font-medium">
          {rebuildMode === 'quick' ? (
            <>
              <button
                type="button"
                onClick={() => setActiveStep(1)}
                className={`flex-1 py-3 px-2 sm:px-4 text-center border-b-2 transition-colors min-h-[44px] flex items-center justify-center gap-1.5 ${
                  activeStep === 1
                    ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center text-xs font-bold">
                  1
                </span>
                <span>プロンプト生成 ＆ JSON取り込み</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveStep(2)}
                disabled={rebuildDiffs.length === 0}
                className={`flex-1 py-3 px-2 sm:px-4 text-center border-b-2 transition-colors min-h-[44px] flex items-center justify-center gap-1.5 ${
                  activeStep === 2
                    ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                    : 'border-transparent text-slate-500 disabled:opacity-50'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center text-xs font-bold">
                  2
                </span>
                <span>差分比較 ＆ 選択適用</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveStep(1)}
                className={`flex-1 py-3 px-2 sm:px-4 text-center border-b-2 transition-colors min-h-[44px] flex items-center justify-center gap-1.5 ${
                  activeStep === 1
                    ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center text-xs font-bold">
                  1
                </span>
                <span>重複の検出・統合</span>
                {duplicateGroups.length > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] bg-amber-500 text-slate-950 font-bold rounded-full">
                    {duplicateGroups.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveStep(2)}
                disabled={isMerging}
                className={`flex-1 py-3 px-2 sm:px-4 text-center border-b-2 transition-colors min-h-[44px] flex items-center justify-center gap-1.5 ${
                  activeStep === 2
                    ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                    : 'border-transparent text-slate-400 hover:text-slate-200 disabled:opacity-50'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center text-xs font-bold">
                  2
                </span>
                <span>写真シート＆Gemini分析</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveStep(3)}
                disabled={isMerging || rebuildDiffs.length === 0}
                className={`flex-1 py-3 px-2 sm:px-4 text-center border-b-2 transition-colors min-h-[44px] flex items-center justify-center gap-1.5 ${
                  activeStep === 3
                    ? 'border-indigo-400 text-indigo-300 bg-slate-900 font-bold'
                    : 'border-transparent text-slate-500 disabled:opacity-50'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center text-xs font-bold">
                  3
                </span>
                <span>差分比較＆選択適用</span>
              </button>
            </>
          )}
        </div>

        {/* コンテンツエリア */}
        <div ref={contentScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-slate-900">
          {isDuplicateStep && (
            <RebuildDuplicateStep
              items={closetData.items}
              duplicateGroups={duplicateGroups}
              isDetectingDuplicates={isDetectingDuplicates}
              mergeSelections={mergeSelections}
              mergePreview={mergePreview}
              deleteImagesOnGas={deleteImagesOnGas}
              isMerging={isMerging}
              mergeSuccessMessage={mergeSuccessMessage}
              mergeError={mergeError}
              onDismissMergeError={() => setMergeError(null)}
              onToggleGroupIncluded={handleToggleGroupIncluded}
              onSurvivorChange={handleSurvivorChange}
              onChangeDeleteImagesOnGas={setDeleteImagesOnGas}
              onExecuteMerge={handleExecuteMerge}
              onNextStep={() => setActiveStep(2)}
            />
          )}

          {isPromptInputStep && (
            <RebuildPromptInputStep
              rebuildMode={rebuildMode}
              itemsCount={closetData.items.length}
              contactSheets={contactSheets}
              isGeneratingSheets={isGeneratingSheets}
              contactSheetError={contactSheetError}
              generatedPrompt={generatedPrompt}
              copyStatus={copyStatus}
              rebuildJsonInput={rebuildJsonInput}
              selectedFileName={selectedFileName}
              parseError={parseError}
              fileInputRef={fileInputRef}
              onGenerateContactSheets={handleGenerateContactSheets}
              onDismissContactSheetError={() => setContactSheetError(null)}
              onCopyPrompt={handleCopyPrompt}
              onChangeJsonInput={setRebuildJsonInput}
              onFileSelect={handleFileSelect}
              onParseRebuildJson={handleParseRebuildJson}
            />
          )}

          {isDiffStep && (
            <RebuildDiffStep
              rebuildMode={rebuildMode}
              rebuildDiffs={rebuildDiffs}
              fieldSelections={fieldSelections}
              isApplyingRebuild={isApplyingRebuild}
              rebuildSuccessMessage={rebuildSuccessMessage}
              applyError={applyError}
              onDismissApplyError={() => setApplyError(null)}
              onToggleField={handleToggleField}
              onBatchSelectAll={handleBatchSelectAll}
              onBackToInputStep={() => setActiveStep(rebuildMode === 'quick' ? 1 : 2)}
              onApplyRebuild={handleApplyRebuild}
              onClose={handleRequestClose}
            />
          )}
        </div>

        {/* フッター */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
          <div>
            奥様NG原則準拠 / クライアント直接LLM呼び出し不使用（Human-in-the-loop）
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isCloseBlocked}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700 rounded-lg font-bold transition-colors min-h-[44px] flex items-center justify-center"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
