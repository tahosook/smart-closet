import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type {
  ClosetData,
  ClosetItem,
  NgPantsCandidateResult,
  SceneMode,
  WearRecord,
  WifeNgPair,
  RecommendationResult,
  SyncStatus,
  GasSyncConfig,
  GasSyncPayload,
  GasSyncResponse,
  SyncTombstones,
  BootstrapConfigResponse,
  BatchGarmentDraftItem,
  BatchGarmentsMergeResult,
  DuplicateMergeSelection,
  DuplicateMergeExecutionResult,
  RebuildItemDiff,
  RebuildFieldSelection,
  RebuildApplyResult,
} from '../types/closet';
import defaultClosetData from '../data/closet.json';
import {
  reconcileSyncResponse,
} from '../utils/syncReconcile';
import {
  STORE_STORAGE_KEYS as STORAGE_KEYS,
  buildItemNamesMap,
  prepareCustomClosetCommit,
  persistTombstonesToStorage,
  resolveCustomClosetCommitSyncPlan,
} from './closetStoreHelpers';
import {
  validateClosetDataSchema,
  validateClosetBackupData,
} from '../utils/closetValidation';
import {
  validateSingleClosetItem,
  mergeSingleItemIntoClosetData,
  setShirtOuterwear,
  validateAndMergeBatchGarments,
  setGarmentArchived,
} from '../utils/garmentRegistration';
import {
  mergeClosetDataWithWifeNg,
  checkIsNgPair,
  calculateRecommendationsForShirt,
  calculateRecommendationsForOutfit,
  getCanonicalNgPairIds,
  WIFE_NG_REASON_DEFAULT,
} from '../utils/recommendations';
import { executeDuplicateMerge } from '../utils/duplicateMerge';
import { applyRebuildDiffs } from '../utils/wardrobeRebuild';
import { deleteImagesFromGas } from '../utils/imageProcessor';
import { deleteImageBlob } from '../utils/imageStore';

function getTodayString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getYesterdayString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function generateSecretToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return 'sc_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface ClosetStoreContextType {
  closetData: ClosetData;
  mergedClosetData: ClosetData;
  shirts: ClosetItem[];
  pants: ClosetItem[];
  archivedItems: ClosetItem[];
  itemMap: Map<string, ClosetItem>;
  wearHistory: WearRecord[];
  todayRecord: WearRecord | undefined;
  yesterdayWornPantsIds: Set<string>;
  wifeNgPairs: WifeNgPair[];
  syncStatus: SyncStatus;
  isDirty: boolean;
  gasConfig: GasSyncConfig;
  getLatestGasConfig: () => GasSyncConfig;
  lastSyncError: string | null;
  isNgPair: (shirtId: string, pantsId: string) => { isNg: boolean; reason: string; isWifeNg: boolean };
  getRecommendationsForShirt: (shirtId: string, scene: SceneMode) => {
    recommended: RecommendationResult[];
    otherOk: RecommendationResult[];
    ngList: NgPantsCandidateResult[];
  };
  getRecommendationsForOutfit: (
    shirtId: string,
    scene: SceneMode,
    outerwearId?: string
  ) => {
    recommended: RecommendationResult[];
    otherOk: RecommendationResult[];
    ngList: NgPantsCandidateResult[];
  };
  recordWear: (shirtId: string, pantsId: string, scene: SceneMode, dateStr?: string, outerwearId?: string) => void;
  updateTodayOuterwear: (outerwearId: string | undefined) => void;
  removeWearRecord: (id: string) => void;
  clearAllWearHistory: () => void;
  registerWifeNg: (shirtId: string, pantsId: string, customReason?: string) => void;
  removeWifeNg: (shirtId: string, pantsId: string) => void;
  toggleShirtOuterwear: (itemId: string, isOuterwear: boolean) => void;
  archiveItem: (itemId: string) => void;
  unarchiveItem: (itemId: string) => void;
  importCustomData: (jsonString: string) => {
    success: boolean;
    mode?: 'single' | 'full' | 'batch_garments';
    addedItem?: ClosetItem;
    updatedPeersCount?: number;
    restoredItemsCount?: number;
    restoredWearCount?: number;
    restoredWifeNgCount?: number;
    error?: string;
  };
  importBatchGarments: (
    drafts: BatchGarmentDraftItem[],
    includedFlags?: boolean[],
    options?: { skipPush?: boolean }
  ) => BatchGarmentsMergeResult;
  triggerBackgroundPush: () => void;
  mergeDuplicateGarments: (
    selections: DuplicateMergeSelection[],
    options?: { deleteImages?: boolean }
  ) => Promise<DuplicateMergeExecutionResult>;
  applyWardrobeRebuild: (
    diffs: RebuildItemDiff[],
    fieldSelections: Record<string, RebuildFieldSelection>
  ) => RebuildApplyResult;
  updateGasConfig: (newConfig: Partial<GasSyncConfig>) => void;
  pullFromGas: () => Promise<boolean>;
  pushToGas: () => Promise<boolean>;
  fetchBootstrapConfig: (options?: { onlyFillMissing?: boolean }) => Promise<boolean>;
}

const ClosetContext = createContext<ClosetStoreContextType | null>(null);

export const ClosetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Master closet data
  const [closetData, setClosetData] = useState<ClosetData>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CUSTOM_DATA);
      if (saved) {
        const parsed = JSON.parse(saved);
        const validation = validateClosetDataSchema(parsed);
        if (validation.valid && validation.data) {
          return validation.data;
        }
        console.warn('Invalid custom closet data found in localStorage, falling back to default:', validation.error);
      }
    } catch (e) {
      console.error('Failed to parse custom closet data:', e);
    }
    return defaultClosetData as ClosetData;
  });

  // 2. Wear history
  const [wearHistory, setWearHistory] = useState<WearRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.WEAR_HISTORY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Failed to parse wear history:', e);
    }
    return [];
  });

  // 3. 奥様NGペア (wifeNgPairs)
  const [wifeNgPairs, setWifeNgPairs] = useState<WifeNgPair[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.WIFE_NG);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Failed to parse wife NG pairs:', e);
    }
    return [];
  });

  // 4. GAS Sync configuration
  const [gasConfig, setGasConfig] = useState<GasSyncConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.GAS_CONFIG);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            ...parsed,
            webAppUrl: typeof parsed.webAppUrl === 'string' ? parsed.webAppUrl : '',
            secretToken: typeof parsed.secretToken === 'string' ? parsed.secretToken : '',
          };
        }
      }
    } catch (e) {
      console.error('Failed to parse GAS config:', e);
    }
    return {
      webAppUrl: '',
      secretToken: '',
      autoSync: true,
      lastSyncedAt: undefined,
    };
  });

  // 5. Tombstones for deleted records and custom data reset (timestamped maps)
  const [tombstones, setTombstones] = useState<SyncTombstones>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SYNC_TOMBSTONES);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          deletedWearMap: parsed.deletedWearMap || {},
          deletedWifeNgMap: parsed.deletedWifeNgMap || {},
          wearHistoryClearedAt: parsed.wearHistoryClearedAt,
          restoredWearMap: parsed.restoredWearMap || {},
          wearHistoryRestoredAt: parsed.wearHistoryRestoredAt,
          restoredWifeNgMap: parsed.restoredWifeNgMap || {},
          clearCustomClosetData: parsed.clearCustomClosetData,
          customClosetDataClearedAt: parsed.customClosetDataClearedAt,
        };
      }
    } catch (e) {
      console.error('Failed to parse tombstones:', e);
    }
    return { deletedWearMap: {}, deletedWifeNgMap: {} };
  });

  // 6. Sync runtime status
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => {
    return gasConfig.webAppUrl ? 'idle' : 'unconfigured';
  });
  const [isDirty, setIsDirty] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.SYNC_DIRTY) === 'true';
    } catch {
      return false;
    }
  });
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const setDirtyFlag = useCallback((dirty: boolean) => {
    if (dirty) {
      localStorage.setItem(STORAGE_KEYS.SYNC_DIRTY, 'true');
    } else {
      localStorage.removeItem(STORAGE_KEYS.SYNC_DIRTY);
    }
    setIsDirty(dirty);
  }, []);

  // Sync state refs & mutation sequence tracking to prevent stale closures and race conditions
  const mutationSeqRef = useRef<number>(0);
  const customDataSeqRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const pendingPushRef = useRef<boolean>(false);
  const lastAutoSyncAtRef = useRef<number>(0);

  const stateRef = useRef({
    closetData,
    wearHistory,
    wifeNgPairs,
    gasConfig,
    tombstones,
  });
  useEffect(() => {
    stateRef.current = { closetData, wearHistory, wifeNgPairs, gasConfig, tombstones };
  }, [closetData, wearHistory, wifeNgPairs, gasConfig, tombstones]);

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.WEAR_HISTORY, JSON.stringify(wearHistory));
  }, [wearHistory]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.WIFE_NG, JSON.stringify(wifeNgPairs));
  }, [wifeNgPairs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.GAS_CONFIG, JSON.stringify(gasConfig));
  }, [gasConfig]);

  useEffect(() => {
    persistTombstonesToStorage(localStorage, tombstones);
  }, [tombstones]);

  // Merged ClosetData incorporating wifeNgPairs
  const mergedClosetData = useMemo<ClosetData>(() => {
    return mergeClosetDataWithWifeNg(closetData, wifeNgPairs);
  }, [closetData, wifeNgPairs]);

  const shirts = useMemo(
    () => closetData.items.filter((item) => item.category === 'shirt' && !item.archived),
    [closetData]
  );
  const pants = useMemo(
    () => closetData.items.filter((item) => item.category === 'pants' && !item.archived),
    [closetData]
  );
  const archivedItems = useMemo(
    () =>
      closetData.items
        .filter((item) => Boolean(item.archived))
        .sort((a, b) => {
          if (a.category !== b.category) {
            return a.category === 'shirt' ? -1 : 1;
          }
          return a.id.localeCompare(b.id, undefined, { numeric: true });
        }),
    [closetData]
  );

  const itemMap = useMemo(() => {
    const map = new Map<string, ClosetItem>();
    closetData.items.forEach((item) => map.set(item.id, item));
    return map;
  }, [closetData]);

  const todayStr = getTodayString();
  const yesterdayStr = getYesterdayString();

  const todayRecord = useMemo(
    () => wearHistory.find((r) => r.date === todayStr),
    [wearHistory, todayStr]
  );

  const yesterdayWornPantsIds = useMemo(() => {
    const ids = new Set<string>();
    wearHistory
      .filter((r) => r.date === yesterdayStr)
      .forEach((r) => ids.add(r.pantsId));

    if (ids.size === 0) {
      const pastRecords = wearHistory
        .filter((r) => r.date < todayStr)
        .sort((a, b) => b.date.localeCompare(a.date));
      if (pastRecords.length > 0) {
        ids.add(pastRecords[0].pantsId);
      }
    }
    return ids;
  }, [wearHistory, yesterdayStr, todayStr]);

  const isNgPair = useCallback(
    (shirtId: string, pantsId: string): { isNg: boolean; reason: string; isWifeNg: boolean } => {
      return checkIsNgPair(shirtId, pantsId, itemMap, wifeNgPairs);
    },
    [itemMap, wifeNgPairs]
  );

  const getRecommendationsForShirt = useCallback(
    (shirtId: string, scene: SceneMode) => {
      return calculateRecommendationsForShirt(
        shirtId,
        scene,
        itemMap,
        pants,
        wifeNgPairs,
        yesterdayWornPantsIds,
        wearHistory,
        todayStr
      );
    },
    [itemMap, pants, wifeNgPairs, yesterdayWornPantsIds, wearHistory, todayStr]
  );

  const getRecommendationsForOutfit = useCallback(
    (shirtId: string, scene: SceneMode, outerwearId?: string) => {
      return calculateRecommendationsForOutfit({
        shirtId,
        outerwearId,
        scene,
        itemMap,
        pants,
        wifeNgPairs,
        yesterdayWornPantsIds,
        wearHistory,
        todayStr,
      });
    },
    [itemMap, pants, wifeNgPairs, yesterdayWornPantsIds, wearHistory, todayStr]
  );

  // -------------------------------------------------------------
  // GAS クラウド同期ロジック (Push / Pull)
  // -------------------------------------------------------------

  const applyReconcileResult = useCallback(
    (
      reconcileResult: ReturnType<typeof reconcileSyncResponse>,
      data: GasSyncResponse
    ) => {
      stateRef.current.wearHistory = reconcileResult.wearHistory;
      stateRef.current.wifeNgPairs = reconcileResult.wifeNgPairs;
      stateRef.current.closetData = reconcileResult.closetData;
      stateRef.current.tombstones = reconcileResult.remainingTombstones;

      setWearHistory(reconcileResult.wearHistory);
      localStorage.setItem(STORAGE_KEYS.WEAR_HISTORY, JSON.stringify(reconcileResult.wearHistory));

      setWifeNgPairs(reconcileResult.wifeNgPairs);
      localStorage.setItem(STORAGE_KEYS.WIFE_NG, JSON.stringify(reconcileResult.wifeNgPairs));

      setClosetData(reconcileResult.closetData);
      if (reconcileResult.isCustomDataPresent) {
        localStorage.setItem(STORAGE_KEYS.CUSTOM_DATA, JSON.stringify(reconcileResult.closetData));
      } else {
        localStorage.removeItem(STORAGE_KEYS.CUSTOM_DATA);
      }

      setTombstones(reconcileResult.remainingTombstones);
      persistTombstonesToStorage(localStorage, reconcileResult.remainingTombstones);

      const syncedAt = data.syncedAt || new Date().toISOString();
      setGasConfig((prev) => {
        const updated: GasSyncConfig = {
          ...prev,
          lastSyncedAt: syncedAt,
          imageFolderId: data.imageFolderId !== undefined ? data.imageFolderId : prev.imageFolderId,
          imagesLastUpdatedAt:
            data.imagesLastUpdatedAt !== undefined
              ? data.imagesLastUpdatedAt
              : prev.imagesLastUpdatedAt,
        };
        localStorage.setItem(STORAGE_KEYS.GAS_CONFIG, JSON.stringify(updated));
        stateRef.current.gasConfig = updated;
        return updated;
      });

      if (reconcileResult.stillDirty) {
        setDirtyFlag(true);
        pendingPushRef.current = true;
        setSyncStatus('syncing');
      } else {
        setDirtyFlag(false);
        setSyncStatus('synced');
      }
    },
    [setDirtyFlag]
  );

  const pushToGas = useCallback(async (): Promise<boolean> => {
    const { webAppUrl, secretToken } = stateRef.current.gasConfig;
    if (!webAppUrl || !webAppUrl.startsWith('http')) {
      setSyncStatus('unconfigured');
      return false;
    }

    // 既に通信中の場合はキューに積んで重複リクエストを抑止 (Single-Flight)
    if (inFlightRef.current) {
      pendingPushRef.current = true;
      return false;
    }

    inFlightRef.current = true;
    setSyncStatus('syncing');
    setLastSyncError(null);

    // 送信時の世代スナップショット
    const sentSeq = mutationSeqRef.current;
    const sentCustomDataSeq = customDataSeqRef.current;
    const hasCustomData = localStorage.getItem(STORAGE_KEYS.CUSTOM_DATA) !== null;
    const sentTombstones: SyncTombstones = {
      deletedWearMap: { ...stateRef.current.tombstones.deletedWearMap },
      deletedWifeNgMap: { ...stateRef.current.tombstones.deletedWifeNgMap },
      wearHistoryClearedAt: stateRef.current.tombstones.wearHistoryClearedAt,
      ...(stateRef.current.tombstones.restoredWearMap &&
      Object.keys(stateRef.current.tombstones.restoredWearMap).length > 0
        ? { restoredWearMap: { ...stateRef.current.tombstones.restoredWearMap } }
        : {}),
      ...(stateRef.current.tombstones.wearHistoryRestoredAt !== undefined
        ? { wearHistoryRestoredAt: stateRef.current.tombstones.wearHistoryRestoredAt }
        : {}),
      ...(stateRef.current.tombstones.restoredWifeNgMap &&
      Object.keys(stateRef.current.tombstones.restoredWifeNgMap).length > 0
        ? { restoredWifeNgMap: { ...stateRef.current.tombstones.restoredWifeNgMap } }
        : {}),
      clearCustomClosetData: stateRef.current.tombstones.clearCustomClosetData,
      customClosetDataClearedAt: stateRef.current.tombstones.customClosetDataClearedAt,
    };

    const payload: GasSyncPayload = {
      action: 'push',
      token: secretToken || undefined,
      wearHistory: stateRef.current.wearHistory,
      wifeNgPairs: stateRef.current.wifeNgPairs,
      customClosetData: hasCustomData ? stateRef.current.closetData : undefined,
      customClosetDataUpdatedAt: hasCustomData ? stateRef.current.closetData.updatedAt : undefined,
      clearCustomClosetData: Boolean(
        sentTombstones.clearCustomClosetData || sentTombstones.customClosetDataClearedAt !== undefined
      ),
      customClosetDataClearedAt: sentTombstones.customClosetDataClearedAt,
      deletedWearMap: sentTombstones.deletedWearMap,
      wearHistoryClearedAt: sentTombstones.wearHistoryClearedAt,
      deletedWifeNgMap: sentTombstones.deletedWifeNgMap,
      ...(sentTombstones.restoredWearMap ? { restoredWearMap: sentTombstones.restoredWearMap } : {}),
      ...(sentTombstones.wearHistoryRestoredAt !== undefined
        ? { wearHistoryRestoredAt: sentTombstones.wearHistoryRestoredAt }
        : {}),
      ...(sentTombstones.restoredWifeNgMap ? { restoredWifeNgMap: sentTombstones.restoredWifeNgMap } : {}),
      itemNamesMap: buildItemNamesMap(stateRef.current.closetData.items),
      imageFolderId: stateRef.current.gasConfig.imageFolderId,
    };

    try {
      const res = await fetch(webAppUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
        redirect: 'follow',
      });

      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }

      const data: GasSyncResponse = await res.json();
      if (!data.ok) {
        throw new Error(data.error || 'GASからのエラーレスポンス');
      }

      const hasInFlightMutations = mutationSeqRef.current > sentSeq;
      const hasInFlightCustomDataChange = customDataSeqRef.current > sentCustomDataSeq;

      const reconcileResult = reconcileSyncResponse({
        serverResponse: data,
        currentLocal: {
          wearHistory: stateRef.current.wearHistory,
          wifeNgPairs: stateRef.current.wifeNgPairs,
          closetData: stateRef.current.closetData,
          hasCustomData: localStorage.getItem(STORAGE_KEYS.CUSTOM_DATA) !== null,
          tombstones: stateRef.current.tombstones,
        },
        sentTombstones,
        hasInFlightMutations,
        hasInFlightCustomDataChange,
        defaultClosetData: defaultClosetData as ClosetData,
      });

      applyReconcileResult(reconcileResult, data);

      return true;
    } catch (err: any) {
      console.warn('GAS Push failed (will retry on next connection):', err);
      setLastSyncError(err?.message || '同期通信エラー');
      setSyncStatus(navigator.onLine ? 'error' : 'offline_pending');
      setDirtyFlag(true);
      return false;
    } finally {
      inFlightRef.current = false;
      if (pendingPushRef.current) {
        pendingPushRef.current = false;
        setTimeout(() => {
          pushToGas();
        }, 50);
      }
    }
  }, [applyReconcileResult, setDirtyFlag]);

  const pullFromGas = useCallback(async (): Promise<boolean> => {
    const { webAppUrl, secretToken } = stateRef.current.gasConfig;
    if (!webAppUrl || !webAppUrl.startsWith('http')) {
      setSyncStatus('unconfigured');
      return false;
    }

    // ローカルに未送信の変更がある場合、Pull すると上書き消失するため Push (双方向マージ) に切り替える
    const isDirty = localStorage.getItem(STORAGE_KEYS.SYNC_DIRTY) === 'true';
    if (isDirty) {
      return pushToGas();
    }

    if (inFlightRef.current) {
      return false;
    }

    inFlightRef.current = true;
    setSyncStatus('syncing');
    setLastSyncError(null);

    const pullStartSeq = mutationSeqRef.current;
    const pullStartCustomSeq = customDataSeqRef.current;

    try {
      const url = new URL(webAppUrl);
      url.searchParams.set('action', 'pull');
      if (secretToken) {
        url.searchParams.set('token', secretToken);
      }

      const res = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'follow',
      });

      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }

      const data: GasSyncResponse = await res.json();
      if (!data.ok) {
        throw new Error(data.error || 'GASからのエラーレスポンス');
      }

      const hasInFlightMutations =
        mutationSeqRef.current > pullStartSeq ||
        localStorage.getItem(STORAGE_KEYS.SYNC_DIRTY) === 'true';
      const hasInFlightCustomDataChange = customDataSeqRef.current > pullStartCustomSeq;

      const reconcileResult = reconcileSyncResponse({
        serverResponse: data,
        currentLocal: {
          wearHistory: stateRef.current.wearHistory,
          wifeNgPairs: stateRef.current.wifeNgPairs,
          closetData: stateRef.current.closetData,
          hasCustomData: localStorage.getItem(STORAGE_KEYS.CUSTOM_DATA) !== null,
          tombstones: stateRef.current.tombstones,
        },
        sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
        hasInFlightMutations,
        hasInFlightCustomDataChange,
        defaultClosetData: defaultClosetData as ClosetData,
      });

      applyReconcileResult(reconcileResult, data);

      return true;
    } catch (err: any) {
      console.warn('GAS Pull failed:', err);
      setLastSyncError(err?.message || '同期通信エラー');
      setSyncStatus(navigator.onLine ? 'error' : 'offline_pending');
      return false;
    } finally {
      inFlightRef.current = false;
      if (pendingPushRef.current) {
        pendingPushRef.current = false;
        setTimeout(() => {
          pushToGas();
        }, 50);
      }
    }
  }, [pushToGas, applyReconcileResult]);

  const triggerBackgroundPush = useCallback(() => {
    setDirtyFlag(true);
    if (stateRef.current.gasConfig.webAppUrl && stateRef.current.gasConfig.autoSync) {
      if (inFlightRef.current) {
        pendingPushRef.current = true;
      } else {
        setTimeout(() => {
          pushToGas();
        }, 50);
      }
    }
  }, [pushToGas, setDirtyFlag]);

  const getLatestGasConfig = useCallback((): GasSyncConfig => {
    return stateRef.current.gasConfig;
  }, []);

  const commitCustomClosetData = useCallback(
    (
      nextData: ClosetData,
      extraTombstoneUpdates?:
        | Partial<SyncTombstones>
        | ((baseTombstones: SyncTombstones, now: number) => Partial<SyncTombstones>),
      options?: { skipPush?: boolean }
    ): ClosetData => {
      mutationSeqRef.current++;
      customDataSeqRef.current++;

      const committed = prepareCustomClosetCommit({
        nextData,
        prevUpdatedAt: stateRef.current.closetData.updatedAt,
        currentTombstones: stateRef.current.tombstones,
        extraTombstoneUpdates,
      });

      localStorage.setItem(STORAGE_KEYS.CUSTOM_DATA, JSON.stringify(committed.closetData));
      persistTombstonesToStorage(localStorage, committed.tombstones);

      stateRef.current.closetData = committed.closetData;
      stateRef.current.tombstones = committed.tombstones;
      setClosetData(committed.closetData);
      setTombstones(committed.tombstones);

      const syncPlan = resolveCustomClosetCommitSyncPlan(localStorage, options);
      setIsDirty(syncPlan.isDirty);
      if (syncPlan.shouldSchedulePush) {
        triggerBackgroundPush();
      }

      return committed.closetData;
    },
    [triggerBackgroundPush]
  );

  const fetchBootstrapConfig = useCallback(
    async (options?: { onlyFillMissing?: boolean }): Promise<boolean> => {
      const onlyFillMissing = options?.onlyFillMissing ?? false;
      try {
        const res = await fetch('/api/bootstrap-config', {
          method: 'GET',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
          },
          cache: 'no-store',
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          return false;
        }
        const data: BootstrapConfigResponse = await res.json();
        if (!data.ok || !data.webAppUrl || !data.secretToken) {
          return false;
        }

        setGasConfig((prev) => {
          // URLと合言葉は対（ペア）として機能するため、片方でも欠けている場合、または手動再取得時は両方をクラウド値で置き換える
          // （旧バージョン等で空URL＋ローカル自動生成トークンが残っていた場合に不一致で認証エラーになるのを防止）
          const isPairIncomplete = !prev.webAppUrl.trim() || !prev.secretToken?.trim();
          const shouldReplace = !onlyFillMissing || isPairIncomplete;
          const nextUrl = shouldReplace ? data.webAppUrl! : prev.webAppUrl;
          const nextToken = shouldReplace ? data.secretToken! : (prev.secretToken ?? '');

          const updated: GasSyncConfig = {
            ...prev,
            webAppUrl: nextUrl,
            secretToken: nextToken,
          };
          localStorage.setItem(STORAGE_KEYS.GAS_CONFIG, JSON.stringify(updated));
          stateRef.current.gasConfig = updated;
          return updated;
        });

        setSyncStatus('idle');
        return true;
      } catch (err) {
        // 静かにフォールバック（手動入力を妨げない）
        return false;
      }
    },
    []
  );

  // 初回マウント時: webAppUrl または secretToken のどちらかが空の場合に自動ブートストラップ実行
  // ※ ローカル開発環境 (import.meta.env.DEV) では Pages Functions (/api/...) が存在しないため
  // 不要な 404 コンソールエラーを防ぐため自動実行をスキップ（手動モーダル実行時は試行可能）
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const currentCfg = stateRef.current.gasConfig;
    if (!currentCfg.webAppUrl.trim() || !currentCfg.secretToken?.trim()) {
      fetchBootstrapConfig({ onlyFillMissing: true });
    }
  }, [fetchBootstrapConfig]);

  // Initial sync on app start, reconnect listener, and visibilitychange listener (with 30s throttle)
  useEffect(() => {
    if (!gasConfig.webAppUrl) {
      setSyncStatus('unconfigured');
      return;
    }

    const runAutoSync = () => {
      const cfg = stateRef.current.gasConfig;
      if (!cfg.webAppUrl || !cfg.autoSync) return;
      const nowMs = Date.now();
      if (nowMs - lastAutoSyncAtRef.current < 30_000) return;
      lastAutoSyncAtRef.current = nowMs;
      const isDirty = localStorage.getItem(STORAGE_KEYS.SYNC_DIRTY) === 'true';
      if (isDirty) {
        pushToGas();
      } else {
        pullFromGas();
      }
    };

    if (gasConfig.autoSync) {
      runAutoSync();
    }

    const handleOnline = () => {
      const cfg = stateRef.current.gasConfig;
      if (cfg.webAppUrl && cfg.autoSync) {
        const stillDirty = localStorage.getItem(STORAGE_KEYS.SYNC_DIRTY) === 'true';
        if (stillDirty) {
          pushToGas();
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runAutoSync();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [gasConfig.webAppUrl, gasConfig.autoSync, pushToGas, pullFromGas]);

  // Actions
  const recordWear = useCallback(
    (
      shirtId: string,
      pantsId: string,
      scene: SceneMode,
      dateStr: string = getTodayString(),
      outerwearId?: string
    ) => {
      mutationSeqRef.current++;
      const now = Math.max(Date.now(), (stateRef.current.tombstones.wearHistoryClearedAt || 0) + 1);
      const replacedRecords = stateRef.current.wearHistory.filter((r) => r.date === dateStr);
      const filtered = stateRef.current.wearHistory.filter((r) => r.date !== dateStr);
      const validOuterwearId = outerwearId && outerwearId !== shirtId ? outerwearId : undefined;
      const newRecord: WearRecord = {
        id: `${dateStr}_${now}`,
        date: dateStr,
        shirtId,
        pantsId,
        ...(validOuterwearId ? { outerwearId: validOuterwearId } : {}),
        scene,
        timestamp: now,
      };
      const updatedWear = [newRecord, ...filtered].sort((a, b) => b.date.localeCompare(a.date));

      let updatedTombstones = stateRef.current.tombstones;
      if (replacedRecords.length > 0) {
        const nextDeletedWearMap = { ...stateRef.current.tombstones.deletedWearMap };
        replacedRecords.forEach((r) => {
          if (r.id !== newRecord.id) {
            nextDeletedWearMap[r.id] = Math.max(nextDeletedWearMap[r.id] || 0, now);
          }
        });
        updatedTombstones = {
          ...stateRef.current.tombstones,
          deletedWearMap: nextDeletedWearMap,
        };
        stateRef.current.tombstones = updatedTombstones;
        setTombstones(updatedTombstones);
      }

      stateRef.current.wearHistory = updatedWear;
      setWearHistory(updatedWear);
      triggerBackgroundPush();
    },
    [triggerBackgroundPush]
  );

  const updateTodayOuterwear = useCallback(
    (outerwearId: string | undefined) => {
      const todayStr = getTodayString();
      const currentTodayRecord = stateRef.current.wearHistory.find((r) => r.date === todayStr);
      if (!currentTodayRecord) return;

      const validOuterwearId =
        outerwearId && outerwearId !== currentTodayRecord.shirtId ? outerwearId : undefined;
      if (currentTodayRecord.outerwearId === validOuterwearId) return;

      mutationSeqRef.current++;
      const now = Math.max(Date.now(), (stateRef.current.tombstones.wearHistoryClearedAt || 0) + 1);
      const filtered = stateRef.current.wearHistory.filter((r) => r.date !== todayStr);
      const newRecord: WearRecord = {
        ...currentTodayRecord,
        id: `${todayStr}_${now}`,
        outerwearId: validOuterwearId,
        timestamp: now,
      };
      const updatedWear = [newRecord, ...filtered].sort((a, b) => b.date.localeCompare(a.date));

      const nextDeletedWearMap = { ...stateRef.current.tombstones.deletedWearMap };
      nextDeletedWearMap[currentTodayRecord.id] = Math.max(
        nextDeletedWearMap[currentTodayRecord.id] || 0,
        now
      );
      const updatedTombstones = {
        ...stateRef.current.tombstones,
        deletedWearMap: nextDeletedWearMap,
      };
      stateRef.current.tombstones = updatedTombstones;
      setTombstones(updatedTombstones);

      stateRef.current.wearHistory = updatedWear;
      setWearHistory(updatedWear);
      triggerBackgroundPush();
    },
    [triggerBackgroundPush]
  );

  const toggleShirtOuterwear = useCallback(
    (itemId: string, isOuterwear: boolean) => {
      const nextData = setShirtOuterwear(stateRef.current.closetData, itemId, isOuterwear);
      if (nextData === stateRef.current.closetData) return;
      commitCustomClosetData(nextData);
    },
    [commitCustomClosetData]
  );


  const removeWearRecord = useCallback(
    (id: string) => {
      mutationSeqRef.current++;
      const now = Math.max(
        Date.now(),
        (stateRef.current.tombstones.deletedWearMap?.[id] || 0) + 1,
        (stateRef.current.tombstones.restoredWearMap?.[id] || 0) + 1
      );
      const updatedWear = stateRef.current.wearHistory.filter((r) => r.id !== id);
      const nextRestoredWearMap = { ...(stateRef.current.tombstones.restoredWearMap || {}) };
      delete nextRestoredWearMap[id];
      const updatedTombstones: SyncTombstones = {
        ...stateRef.current.tombstones,
        deletedWearMap: { ...stateRef.current.tombstones.deletedWearMap, [id]: now },
        restoredWearMap: nextRestoredWearMap,
      };
      stateRef.current.wearHistory = updatedWear;
      stateRef.current.tombstones = updatedTombstones;
      setWearHistory(updatedWear);
      setTombstones(updatedTombstones);
      triggerBackgroundPush();
    },
    [triggerBackgroundPush]
  );

  const clearAllWearHistory = useCallback(() => {
    mutationSeqRef.current++;
    const now = Math.max(
      Date.now(),
      (stateRef.current.tombstones.wearHistoryClearedAt || 0) + 1,
      (stateRef.current.tombstones.wearHistoryRestoredAt || 0) + 1
    );
    const updatedTombstones: SyncTombstones = {
      ...stateRef.current.tombstones,
      wearHistoryClearedAt: now,
      deletedWearMap: {},
      wearHistoryRestoredAt: undefined,
      restoredWearMap: {},
    };
    stateRef.current.wearHistory = [];
    stateRef.current.tombstones = updatedTombstones;
    setWearHistory([]);
    setTombstones(updatedTombstones);
    triggerBackgroundPush();
  }, [triggerBackgroundPush]);

  const registerWifeNg = useCallback(
    (shirtId: string, pantsId: string, customReason = WIFE_NG_REASON_DEFAULT) => {
      if (!shirtId || !pantsId || shirtId === pantsId) return;
      const currentItemMap = new Map<string, ClosetItem>();
      stateRef.current.closetData.items.forEach((it) => currentItemMap.set(it.id, it));
      const { shirtId: normShirtId, pantsId: normPantsId } = getCanonicalNgPairIds(
        shirtId,
        pantsId,
        currentItemMap
      );
      const key = `${normShirtId}_${normPantsId}`;
      const reverseKey = `${normPantsId}_${normShirtId}`;

      mutationSeqRef.current++;
      const prevDeletedAt = Math.max(
        stateRef.current.tombstones.deletedWifeNgMap?.[key] || 0,
        stateRef.current.tombstones.deletedWifeNgMap?.[reverseKey] || 0
      );
      const now = Math.max(Date.now(), prevDeletedAt + 1);
      const normalizedReason = customReason.trim() || WIFE_NG_REASON_DEFAULT;
      const newPair: WifeNgPair = {
        shirtId: normShirtId,
        pantsId: normPantsId,
        reason: normalizedReason,
        createdAt: new Date(now).toISOString(),
      };
      const filteredExisting = stateRef.current.wifeNgPairs.filter(
        (p) =>
          !(
            (p.shirtId === normShirtId && p.pantsId === normPantsId) ||
            (p.shirtId === normPantsId && p.pantsId === normShirtId)
          )
      );
      const updatedWifeNg: WifeNgPair[] = [newPair, ...filteredExisting];
      stateRef.current.wifeNgPairs = updatedWifeNg;
      setWifeNgPairs(updatedWifeNg);

      const nextMap = { ...stateRef.current.tombstones.deletedWifeNgMap };
      delete nextMap[key];
      if (reverseKey !== key) {
        delete nextMap[reverseKey];
      }
      const updatedTombstones: SyncTombstones = {
        ...stateRef.current.tombstones,
        deletedWifeNgMap: nextMap,
      };
      stateRef.current.tombstones = updatedTombstones;
      setTombstones(updatedTombstones);
      triggerBackgroundPush();
    },
    [triggerBackgroundPush]
  );

  const removeWifeNg = useCallback(
    (shirtId: string, pantsId: string) => {
      const currentItemMap = new Map<string, ClosetItem>();
      stateRef.current.closetData.items.forEach((it) => currentItemMap.set(it.id, it));
      const { shirtId: normShirtId, pantsId: normPantsId } = getCanonicalNgPairIds(
        shirtId,
        pantsId,
        currentItemMap
      );
      const key = `${normShirtId}_${normPantsId}`;
      const reverseKey = `${normPantsId}_${normShirtId}`;
      const hasReverseStored = stateRef.current.wifeNgPairs.some(
        (p) => p.shirtId === normPantsId && p.pantsId === normShirtId
      );

      mutationSeqRef.current++;
      const now = Math.max(
        Date.now(),
        (stateRef.current.tombstones.deletedWifeNgMap?.[key] || 0) + 1,
        (stateRef.current.tombstones.deletedWifeNgMap?.[reverseKey] || 0) + 1,
        (stateRef.current.tombstones.restoredWifeNgMap?.[key] || 0) + 1,
        (stateRef.current.tombstones.restoredWifeNgMap?.[reverseKey] || 0) + 1
      );
      const updatedWifeNg = stateRef.current.wifeNgPairs.filter(
        (p) =>
          !(
            (p.shirtId === normShirtId && p.pantsId === normPantsId) ||
            (p.shirtId === normPantsId && p.pantsId === normShirtId)
          )
      );
      const nextRestoredWifeNgMap = { ...(stateRef.current.tombstones.restoredWifeNgMap || {}) };
      delete nextRestoredWifeNgMap[key];
      if (reverseKey !== key) {
        delete nextRestoredWifeNgMap[reverseKey];
      }
      const nextDeletedWifeNgMap = {
        ...stateRef.current.tombstones.deletedWifeNgMap,
        [key]: now,
        ...(hasReverseStored && reverseKey !== key ? { [reverseKey]: now } : {}),
      };
      const updatedTombstones: SyncTombstones = {
        ...stateRef.current.tombstones,
        deletedWifeNgMap: nextDeletedWifeNgMap,
        restoredWifeNgMap: nextRestoredWifeNgMap,
      };
      stateRef.current.wifeNgPairs = updatedWifeNg;
      stateRef.current.tombstones = updatedTombstones;
      setWifeNgPairs(updatedWifeNg);
      setTombstones(updatedTombstones);
      triggerBackgroundPush();
    },
    [triggerBackgroundPush]
  );

  const archiveItem = useCallback(
    (itemId: string) => {
      const updated = setGarmentArchived(stateRef.current.closetData, itemId, true);
      if (updated === stateRef.current.closetData) return;
      commitCustomClosetData(updated);
    },
    [commitCustomClosetData]
  );

  const unarchiveItem = useCallback(
    (itemId: string) => {
      const updated = setGarmentArchived(stateRef.current.closetData, itemId, false);
      if (updated === stateRef.current.closetData) return;
      commitCustomClosetData(updated);
    },
    [commitCustomClosetData]
  );

  const importCustomData = useCallback(
    (
      jsonString: string
    ): {
      success: boolean;
      mode?: 'single' | 'full' | 'batch_garments';
      addedItem?: ClosetItem;
      updatedPeersCount?: number;
      restoredItemsCount?: number;
      restoredWearCount?: number;
      restoredWifeNgCount?: number;
      error?: string;
    } => {
      try {
        const parsed = JSON.parse(jsonString);

        let finalData: ClosetData;
        let mode: 'single' | 'full' | 'batch_garments' = 'full';
        let addedItem: ClosetItem | undefined = undefined;
        let updatedPeersCount = 0;
        let restoredWearHistory: WearRecord[] | undefined = undefined;
        let restoredWifeNgPairs: WifeNgPair[] | undefined = undefined;

        // まとめ撮り服形式（garments 配列を含むオブジェクト、または直接の服ドラフト配列）かどうかの判別
        const isBatchGarmentsCandidate =
          parsed &&
          typeof parsed === 'object' &&
          (Array.isArray((parsed as any).garments) ||
            (Array.isArray(parsed) &&
              parsed.length > 0 &&
              ((parsed[0] as any)?.category === 'shirt' ||
                (parsed[0] as any)?.category === 'pants' ||
                (parsed[0] as any)?.name !== undefined)));

        if (isBatchGarmentsCandidate) {
          const batchMergeRes = validateAndMergeBatchGarments(stateRef.current.closetData, parsed);
          if (!batchMergeRes.valid || !batchMergeRes.data) {
            return {
              success: false,
              error: batchMergeRes.error || 'まとめ撮り一括登録の検証に失敗しました。',
            };
          }
          mode = 'batch_garments';
          finalData = batchMergeRes.data;
          updatedPeersCount = batchMergeRes.appliedCount;
        } else if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray((parsed as any).items) &&
          typeof (parsed as any).id === 'string'
        ) {
          const singleRes = validateSingleClosetItem(parsed, stateRef.current.closetData);
          if (!singleRes.valid || !singleRes.item) {
            return {
              success: false,
              error: singleRes.error || '単一アイテムの検証に失敗しました。',
            };
          }
          mode = 'single';
          addedItem = singleRes.item;
          updatedPeersCount =
            singleRes.item.officeRecommendIds.length +
            singleRes.item.remoteRecommendIds.length +
            singleRes.item.ngIds.length;
          finalData = mergeSingleItemIntoClosetData(stateRef.current.closetData, singleRes.item);
        } else {
          // 全体データ形式（旧形式 items のみ、および新形式 wearHistory / wifeNgPairs 付きバックアップ）
          const validation = validateClosetBackupData(parsed);
          if (!validation.valid || !validation.data) {
            return {
              success: false,
              error: validation.error || 'JSONデータの検証に失敗しました。',
            };
          }
          finalData = validation.data;
          restoredWearHistory = validation.wearHistory;
          restoredWifeNgPairs = validation.wifeNgPairs;
        }

        if (restoredWearHistory !== undefined) {
          localStorage.setItem(STORAGE_KEYS.WEAR_HISTORY, JSON.stringify(restoredWearHistory));
          stateRef.current.wearHistory = restoredWearHistory;
          setWearHistory(restoredWearHistory);
        }

        if (restoredWifeNgPairs !== undefined) {
          const itemMapForRestore = new Map<string, ClosetItem>();
          finalData.items.forEach((it) => itemMapForRestore.set(it.id, it));
          restoredWifeNgPairs = restoredWifeNgPairs.map((pair) => {
            const canon = getCanonicalNgPairIds(pair.shirtId, pair.pantsId, itemMapForRestore);
            return canon.shirtId === pair.shirtId && canon.pantsId === pair.pantsId
              ? pair
              : { ...pair, shirtId: canon.shirtId, pantsId: canon.pantsId };
          });
          localStorage.setItem(STORAGE_KEYS.WIFE_NG, JSON.stringify(restoredWifeNgPairs));
          stateRef.current.wifeNgPairs = restoredWifeNgPairs;
          setWifeNgPairs(restoredWifeNgPairs);
        }

        commitCustomClosetData(finalData, (baseTombstones, now) => {
          const nextDeletedWearMap = { ...baseTombstones.deletedWearMap };
          const nextDeletedWifeNgMap = { ...baseTombstones.deletedWifeNgMap };
          const nextRestoredWearMap = { ...(baseTombstones.restoredWearMap || {}) };
          const nextRestoredWifeNgMap = { ...(baseTombstones.restoredWifeNgMap || {}) };
          let nextWearHistoryClearedAt = baseTombstones.wearHistoryClearedAt;
          let nextWearHistoryRestoredAt = baseTombstones.wearHistoryRestoredAt;

          if (restoredWearHistory !== undefined) {
            let wearRestoreNow = Math.max(
              now,
              (nextWearHistoryClearedAt || 0) + 1,
              (nextWearHistoryRestoredAt || 0) + 1
            );
            for (const rec of restoredWearHistory) {
              const delTs = nextDeletedWearMap[rec.id] || 0;
              if (delTs >= wearRestoreNow) {
                wearRestoreNow = delTs + 1;
              }
            }
            for (const rec of restoredWearHistory) {
              delete nextDeletedWearMap[rec.id];
              nextRestoredWearMap[rec.id] = wearRestoreNow;
            }
            nextWearHistoryRestoredAt = wearRestoreNow;
            if (nextWearHistoryClearedAt !== undefined && wearRestoreNow >= nextWearHistoryClearedAt) {
              nextWearHistoryClearedAt = undefined;
            }
          }

          if (restoredWifeNgPairs !== undefined) {
            let ngRestoreNow = now;
            for (const pair of restoredWifeNgPairs) {
              const key = `${pair.shirtId}_${pair.pantsId}`;
              const delTs = nextDeletedWifeNgMap[key] || 0;
              if (delTs >= ngRestoreNow) {
                ngRestoreNow = delTs + 1;
              }
            }
            for (const pair of restoredWifeNgPairs) {
              const key = `${pair.shirtId}_${pair.pantsId}`;
              delete nextDeletedWifeNgMap[key];
              nextRestoredWifeNgMap[key] = ngRestoreNow;
            }
          }

          return {
            deletedWearMap: nextDeletedWearMap,
            deletedWifeNgMap: nextDeletedWifeNgMap,
            wearHistoryClearedAt: nextWearHistoryClearedAt,
            restoredWearMap: nextRestoredWearMap,
            wearHistoryRestoredAt: nextWearHistoryRestoredAt,
            restoredWifeNgMap: nextRestoredWifeNgMap,
          };
        });

        return {
          success: true,
          mode,
          addedItem,
          updatedPeersCount,
          ...(mode === 'full' ? { restoredItemsCount: finalData.items.length } : {}),
          ...(restoredWearHistory !== undefined ? { restoredWearCount: restoredWearHistory.length } : {}),
          ...(restoredWifeNgPairs !== undefined ? { restoredWifeNgCount: restoredWifeNgPairs.length } : {}),
        };
      } catch (e: any) {
        return { success: false, error: e.message || 'JSONの解析に失敗しました。' };
      }
    },
    [commitCustomClosetData]
  );

  const importBatchGarments = useCallback(
    (
      drafts: BatchGarmentDraftItem[],
      includedFlags?: boolean[],
      options?: { skipPush?: boolean }
    ): BatchGarmentsMergeResult => {
      const result = validateAndMergeBatchGarments(
        stateRef.current.closetData,
        { garments: drafts },
        includedFlags
      );

      if (result.valid && result.data && result.appliedCount > 0) {
        const committedData = commitCustomClosetData(result.data, undefined, {
          skipPush: options?.skipPush,
        });
        return {
          ...result,
          data: committedData,
        };
      }

      return result;
    },
    [commitCustomClosetData]
  );

  const mergeDuplicateGarments = useCallback(
    async (
      selections: DuplicateMergeSelection[],
      options?: { deleteImages?: boolean }
    ): Promise<DuplicateMergeExecutionResult> => {
      const result = executeDuplicateMerge({
        closetData: stateRef.current.closetData,
        wearHistory: stateRef.current.wearHistory,
        wifeNgPairs: stateRef.current.wifeNgPairs,
        selections,
        currentTombstones: stateRef.current.tombstones,
      });

      if (!result.ok) {
        return result;
      }

      localStorage.setItem(STORAGE_KEYS.WEAR_HISTORY, JSON.stringify(result.wearHistory));
      localStorage.setItem(STORAGE_KEYS.WIFE_NG, JSON.stringify(result.wifeNgPairs));
      stateRef.current.wearHistory = result.wearHistory;
      stateRef.current.wifeNgPairs = result.wifeNgPairs;
      setWearHistory(result.wearHistory);
      setWifeNgPairs(result.wifeNgPairs);

      const committedClosetData = commitCustomClosetData(
        result.closetData,
        result.tombstones,
        { skipPush: true }
      );

      // ローカルIndexedDBからの画像キャッシュ削除
      for (const id of result.removedItemIds) {
        try {
          await deleteImageBlob(id);
        } catch (e) {
          console.warn(`ローカル画像キャッシュ削除失敗 [${id}]:`, e);
        }
      }

      // ドライブ上の画像削除（GAS連携が有効な場合、最新の stateRef から設定を参照）
      const currentGasConfig = stateRef.current.gasConfig;
      if (options?.deleteImages && currentGasConfig.webAppUrl && result.removedItemIds.length > 0) {
        try {
          await deleteImagesFromGas({
            webAppUrl: currentGasConfig.webAppUrl,
            secretToken: currentGasConfig.secretToken,
            itemIds: result.removedItemIds,
          });
        } catch (e) {
          console.warn('GAS画像削除リクエスト失敗:', e);
        }
      }

      // 変更をGASへ自動同期
      triggerBackgroundPush();

      return {
        ...result,
        closetData: committedClosetData,
        tombstones: stateRef.current.tombstones,
      };
    },
    [commitCustomClosetData, triggerBackgroundPush]
  );

  const applyWardrobeRebuild = useCallback(
    (
      diffs: RebuildItemDiff[],
      fieldSelections: Record<string, RebuildFieldSelection>
    ): RebuildApplyResult => {
      const result = applyRebuildDiffs({
        closetData: stateRef.current.closetData,
        diffs,
        fieldSelections,
      });

      if (!result.valid || !result.data) {
        return result;
      }

      // localStorage への保存前に最終データへ validateClosetDataSchema を適用
      const schemaValidation = validateClosetDataSchema(result.data);
      if (!schemaValidation.valid) {
        return {
          valid: false,
          appliedItemsCount: 0,
          error: `リビルド適用データのスキーマ検証に失敗しました: ${schemaValidation.error}`,
        };
      }

      const committedData = commitCustomClosetData(result.data);

      return {
        ...result,
        data: committedData,
      };
    },
    [commitCustomClosetData]
  );

  const updateGasConfig = useCallback((newConfig: Partial<GasSyncConfig>) => {
    setGasConfig((prev) => {
      const updated = { ...prev, ...newConfig };
      if (!updated.webAppUrl) {
        setSyncStatus('unconfigured');
      } else if (prev.webAppUrl !== updated.webAppUrl) {
        setSyncStatus('idle');
      }
      return updated;
    });
  }, []);

  const contextValue: ClosetStoreContextType = useMemo(
    () => ({
      closetData,
      mergedClosetData,
      shirts,
      pants,
      archivedItems,
      itemMap,
      wearHistory,
      todayRecord,
      yesterdayWornPantsIds,
      wifeNgPairs,
      syncStatus,
      isDirty,
      gasConfig,
      getLatestGasConfig,
      lastSyncError,
      isNgPair,
      getRecommendationsForShirt,
      getRecommendationsForOutfit,
      recordWear,
      updateTodayOuterwear,
      removeWearRecord,
      clearAllWearHistory,
      registerWifeNg,
      removeWifeNg,
      toggleShirtOuterwear,
      archiveItem,
      unarchiveItem,
      importCustomData,
      importBatchGarments,
      triggerBackgroundPush,
      mergeDuplicateGarments,
      applyWardrobeRebuild,
      updateGasConfig,
      pullFromGas,
      pushToGas,
      fetchBootstrapConfig,
    }),
    [
      closetData,
      mergedClosetData,
      shirts,
      pants,
      archivedItems,
      itemMap,
      wearHistory,
      todayRecord,
      yesterdayWornPantsIds,
      wifeNgPairs,
      syncStatus,
      isDirty,
      gasConfig,
      getLatestGasConfig,
      lastSyncError,
      isNgPair,
      getRecommendationsForShirt,
      getRecommendationsForOutfit,
      recordWear,
      updateTodayOuterwear,
      removeWearRecord,
      clearAllWearHistory,
      registerWifeNg,
      removeWifeNg,
      toggleShirtOuterwear,
      archiveItem,
      unarchiveItem,
      importCustomData,
      importBatchGarments,
      triggerBackgroundPush,
      mergeDuplicateGarments,
      applyWardrobeRebuild,
      updateGasConfig,
      pullFromGas,
      pushToGas,
      fetchBootstrapConfig,
    ]
  );

  return <ClosetContext.Provider value={contextValue}>{children}</ClosetContext.Provider>;
};

export function useClosetStore(): ClosetStoreContextType {
  const context = useContext(ClosetContext);
  if (!context) {
    throw new Error('useClosetStore must be used within a ClosetProvider');
  }
  return context;
}
