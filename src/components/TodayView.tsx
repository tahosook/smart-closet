import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Building2,
  Home,
  Thermometer,
  X,
} from 'lucide-react';
import type {
  SceneMode,
  ClosetItem,
  SleeveCategory,
  TodayStartMode,
} from '../types/closet';
import {
  selectRecommendedShirtsForToday,
  getAvailableOuterwearsForTop,
  getYesterdayWornOuterwearIds,
  shouldAutoOpenOuterwearPicker,
  resolveTodayTopSelection,
  resolveTodayOuterwearSelection,
  selectRecommendedTopsForOuterwear,
  recommendOuterwearsForOutfit,
} from '../utils/recommendations';
import { useClosetStore } from '../hooks/useClosetStore';
import { WeatherWidget, type WeatherData } from './WeatherWidget';
import { ItemImage } from './ItemImage';
import { FullscreenPhotoViewer } from './FullscreenPhotoViewer';
import { OuterwearPickerModal } from './OuterwearPickerModal';
import { GarmentSelectCard } from './GarmentSelectCard';
import { TodayPantsPanel } from './TodayPantsPanel';
import { OutfitDetailModal } from './OutfitDetailModal';
import {
  type NgReasonChoice,
  NgReasonSelector,
  resolveNgReasonText,
} from './NgReasonSelector';

export const TodayView: React.FC = () => {
  const {
    shirts,
    pants,
    wearHistory,
    wifeNgPairs,
    itemMap,
    todayRecord,
    yesterdayWornPantsIds,
    getRecommendationsForShirt,
    getRecommendationsForOutfit,
    isNgPair,
    recordWear,
    updateTodayOuterwear,
    registerWifeNg,
    removeWifeNg,
  } = useClosetStore();

  const activeOuterwears = useMemo(() => shirts.filter((s) => Boolean(s.isOuterwear)), [shirts]);
  const [startMode, setStartMode] = useState<TodayStartMode>('top');
  const effectiveStartMode: TodayStartMode = activeOuterwears.length > 0 ? startMode : 'top';

  const [scene, setScene] = useState<SceneMode>(todayRecord?.scene ?? 'office');
  const [sleeveCategory, setSleeveCategory] = useState<SleeveCategory>('long');
  const [showAllMatchingShirts, setShowAllMatchingShirts] = useState(false);
  const [showHiddenShirts, setShowHiddenShirts] = useState(false);
  const [showAllMatchingOuterwears, setShowAllMatchingOuterwears] = useState(false);
  const [showHiddenOuterwears, setShowHiddenOuterwears] = useState(false);
  const [showAllTopsForOuterwear, setShowAllTopsForOuterwear] = useState(false);
  const [showHiddenTopsForOuterwear, setShowHiddenTopsForOuterwear] = useState(false);
  const [showOtherPants, setShowOtherPants] = useState(false);
  const [showNgAccordion, setShowNgAccordion] = useState(false);
  const [isOuterwearPickerOpen, setIsOuterwearPickerOpen] = useState(false);
  const [ngRegisterPrompt, setNgRegisterPrompt] = useState<{
    top: ClosetItem;
    outerwear?: ClosetItem;
    pants: ClosetItem;
  } | null>(null);
  const [ngReasonChoice, setNgReasonChoice] = useState<NgReasonChoice>(null);
  const [toastState, setToastState] = useState<{
    message: string;
    showOuterwearShortcut?: boolean;
  } | null>(null);
  const [zoomItemPair, setZoomItemPair] = useState<{
    shirt: ClosetItem;
    pants: ClosetItem;
    outerwear?: ClosetItem;
  } | null>(null);
  const [fullscreenViewer, setFullscreenViewer] = useState<{
    items: ClosetItem[];
    currentItemId: string;
  } | null>(null);

  const recommendationsRef = useRef<HTMLElement>(null);
  const shirtSectionRef = useRef<HTMLElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Default selected top: today's recorded shirt (if active), or #1 recommended top for initial scene / long sleeve
  const [selectedShirtId, setSelectedShirtId] = useState<string>(() => {
    if (todayRecord?.shirtId && shirts.some((s) => s.id === todayRecord.shirtId)) {
      return todayRecord.shirtId;
    }
    const initialRecs = selectRecommendedShirtsForToday({
      shirts,
      pants,
      wifeNgPairs,
      sleeveCategory: 'long',
      scene: todayRecord?.scene ?? 'office',
      wearHistory,
      limit: 1,
    });
    return initialRecs.recommendedShirts[0]?.id || '';
  });

  const [selectedOuterwearId, setSelectedOuterwearId] = useState<string>(() => {
    if (
      todayRecord?.outerwearId &&
      shirts.some((s) => s.id === todayRecord.outerwearId && Boolean(s.isOuterwear))
    ) {
      return todayRecord.outerwearId;
    }
    return '';
  });

  const [selectedTopForOuterwearId, setSelectedTopForOuterwearId] = useState<string>(() => {
    if (
      todayRecord?.shirtId &&
      shirts.some((s) => s.id === todayRecord.shirtId && !s.isOuterwear)
    ) {
      return todayRecord.shirtId;
    }
    return '';
  });

  const handleSelectShirt = (shirtId: string) => {
    setSelectedShirtId(shirtId);
    // On mobile (< lg), smoothly scroll to recommendations so user immediately sees recommended bottoms
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setTimeout(() => {
        recommendationsRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 50);
    }
  };

  const handleScrollToShirts = () => {
    shirtSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const showToast = useCallback((message: string, showOuterwearShortcut = false) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastState({ message, showOuterwearShortcut });
    toastTimerRef.current = setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!ngRegisterPrompt) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNgRegisterPrompt(null);
        setNgReasonChoice(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ngRegisterPrompt]);

  // 天気・シーン・着用履歴に基づくトップス候補と羽織り主役ルートの算出
  const todayTopSelection = useMemo(
    () =>
      resolveTodayTopSelection({
        shirts,
        pants,
        wifeNgPairs,
        scene,
        sleeveCategory,
        wearHistory,
        currentSelectedId: selectedShirtId,
      }),
    [shirts, pants, wifeNgPairs, scene, sleeveCategory, wearHistory, selectedShirtId]
  );

  // 羽織り起点モード Step 1: おすすめ羽織り候補の算出
  const todayOuterwearSelection = useMemo(
    () =>
      resolveTodayOuterwearSelection({
        shirts,
        pants,
        scene,
        sleeveCategory,
        wearHistory,
        wifeNgPairs,
        currentSelectedOuterwearId: selectedOuterwearId,
      }),
    [shirts, pants, scene, sleeveCategory, wearHistory, wifeNgPairs, selectedOuterwearId]
  );

  const selectedStartingOuterwear = useMemo(() => {
    if (activeOuterwears.length === 0) return undefined;
    const explicit = selectedOuterwearId
      ? activeOuterwears.find((o) => o.id === selectedOuterwearId)
      : undefined;
    if (explicit) return explicit;
    return todayOuterwearSelection.nextSelectedOuterwearId
      ? activeOuterwears.find((o) => o.id === todayOuterwearSelection.nextSelectedOuterwearId)
      : undefined;
  }, [activeOuterwears, selectedOuterwearId, todayOuterwearSelection.nextSelectedOuterwearId]);

  // 羽織り起点モード Step 2a: 選択中羽織りに合う1枚ものトップス候補の算出
  const topsForOuterwearSelection = useMemo(() => {
    if (!selectedStartingOuterwear) return null;
    return selectRecommendedTopsForOuterwear({
      outerwear: selectedStartingOuterwear,
      shirts,
      pants,
      scene,
      sleeveCategory,
      wearHistory,
      wifeNgPairs,
      currentSelectedTopId: selectedTopForOuterwearId,
    });
  }, [
    selectedStartingOuterwear,
    shirts,
    pants,
    scene,
    sleeveCategory,
    wearHistory,
    wifeNgPairs,
    selectedTopForOuterwearId,
  ]);

  const {
    recommendedShirts,
    matchingSingleShirts,
    matchingOuterwearShirts,
    hiddenSingleShirts,
    hiddenOuterwearShirts,
  } = todayTopSelection;

  // 選択の自動変更ヘルパー:
  // 選択中トップスが新しい条件（シーン・気温）の母集団の外に出た場合のみ移動する。
  // 羽織りを主役トップスとして選択中にシーンを切り替えても、気温条件を満たしていれば維持する。
  const ensureSelectionInPopulation = useCallback(
    (targetScene: SceneMode, targetSleeveCategory: SleeveCategory) => {
      const nextResult = resolveTodayTopSelection({
        shirts,
        pants,
        wifeNgPairs,
        scene: targetScene,
        sleeveCategory: targetSleeveCategory,
        wearHistory,
        currentSelectedId: selectedShirtId,
      });
      if ((nextResult.nextSelectedShirtId ?? '') !== selectedShirtId) {
        setSelectedShirtId(nextResult.nextSelectedShirtId ?? '');
      }

      const nextOuterRes = resolveTodayOuterwearSelection({
        shirts,
        pants,
        scene: targetScene,
        sleeveCategory: targetSleeveCategory,
        wearHistory,
        wifeNgPairs,
        currentSelectedOuterwearId: selectedOuterwearId,
      });
      const resolvedOuterId = nextOuterRes.nextSelectedOuterwearId ?? '';
      if (resolvedOuterId !== selectedOuterwearId) {
        setSelectedOuterwearId(resolvedOuterId);
      }

      const targetOuter = resolvedOuterId ? shirts.find((s) => s.id === resolvedOuterId) : undefined;
      if (targetOuter) {
        const nextTopForOuterRes = selectRecommendedTopsForOuterwear({
          outerwear: targetOuter,
          shirts,
          pants,
          scene: targetScene,
          sleeveCategory: targetSleeveCategory,
          wearHistory,
          wifeNgPairs,
          currentSelectedTopId: selectedTopForOuterwearId,
        });
        if ((nextTopForOuterRes.nextSelectedTopId ?? '') !== selectedTopForOuterwearId) {
          setSelectedTopForOuterwearId(nextTopForOuterRes.nextSelectedTopId ?? '');
        }
      } else if (selectedTopForOuterwearId !== '') {
        setSelectedTopForOuterwearId('');
      }
    },
    [
      shirts,
      pants,
      wearHistory,
      wifeNgPairs,
      selectedShirtId,
      selectedOuterwearId,
      selectedTopForOuterwearId,
    ]
  );

  const handleSwitchStartMode = (nextMode: TodayStartMode) => {
    if (nextMode === 'outerwear' && activeOuterwears.length === 0) return;
    if (nextMode === 'outerwear') {
      const preferredOuterId =
        todayRecord?.outerwearId && activeOuterwears.some((o) => o.id === todayRecord.outerwearId)
          ? todayRecord.outerwearId
          : todayRecord?.shirtId && activeOuterwears.some((o) => o.id === todayRecord.shirtId)
            ? todayRecord.shirtId
            : undefined;
      const outerRes = resolveTodayOuterwearSelection({
        shirts,
        pants,
        scene,
        sleeveCategory,
        wearHistory,
        wifeNgPairs,
        currentSelectedOuterwearId: preferredOuterId ?? selectedOuterwearId,
      });
      const nextOuterId = outerRes.nextSelectedOuterwearId ?? '';
      setSelectedOuterwearId(nextOuterId);
      const nextOuter = nextOuterId ? shirts.find((s) => s.id === nextOuterId) : undefined;
      if (nextOuter) {
        const preferredTopId =
          todayRecord?.outerwearId === nextOuter.id &&
          shirts.some((s) => s.id === todayRecord.shirtId && !s.isOuterwear)
            ? todayRecord.shirtId
            : selectedTopForOuterwearId;
        const topRes = selectRecommendedTopsForOuterwear({
          outerwear: nextOuter,
          shirts,
          pants,
          scene,
          sleeveCategory,
          wearHistory,
          wifeNgPairs,
          currentSelectedTopId: preferredTopId,
        });
        setSelectedTopForOuterwearId(topRes.nextSelectedTopId ?? '');
      } else {
        setSelectedTopForOuterwearId('');
      }
    }
    setStartMode(nextMode);
  };

  const handleSelectStartingOuterwear = (outerId: string) => {
    setSelectedOuterwearId(outerId);
    const nextOuter = shirts.find((s) => s.id === outerId);
    if (nextOuter) {
      const topRes = selectRecommendedTopsForOuterwear({
        outerwear: nextOuter,
        shirts,
        pants,
        scene,
        sleeveCategory,
        wearHistory,
        wifeNgPairs,
      });
      setSelectedTopForOuterwearId(topRes.nextSelectedTopId ?? '');
    } else {
      setSelectedTopForOuterwearId('');
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setTimeout(() => {
        recommendationsRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 50);
    }
  };

  const handleSceneChange = (nextScene: SceneMode) => {
    setScene(nextScene);
    ensureSelectionInPopulation(nextScene, sleeveCategory);
  };

  const handleCategoryChange = (nextCategory: SleeveCategory) => {
    setSleeveCategory(nextCategory);
    ensureSelectionInPopulation(scene, nextCategory);
  };

  const handleWeatherLoaded = useCallback(
    (data: WeatherData) => {
      setSleeveCategory(data.recommendedCategory);
      ensureSelectionInPopulation(scene, data.recommendedCategory);
    },
    [ensureSelectionInPopulation, scene]
  );

  const selectedShirt = useMemo(() => {
    const explicit = selectedShirtId ? shirts.find((s) => s.id === selectedShirtId) : undefined;
    if (explicit) return explicit;
    return todayTopSelection.nextSelectedShirtId
      ? shirts.find((s) => s.id === todayTopSelection.nextSelectedShirtId)
      : undefined;
  }, [selectedShirtId, shirts, todayTopSelection.nextSelectedShirtId]);

  const selectedTopForOuterwear = useMemo(() => {
    if (!topsForOuterwearSelection) return undefined;
    const selectableTops = [
      ...topsForOuterwearSelection.matchingTops,
      ...topsForOuterwearSelection.hiddenTops,
    ];
    const explicit = selectedTopForOuterwearId
      ? selectableTops.find((t) => t.id === selectedTopForOuterwearId)
      : undefined;
    if (explicit) return explicit;
    return topsForOuterwearSelection.nextSelectedTopId
      ? selectableTops.find((t) => t.id === topsForOuterwearSelection.nextSelectedTopId)
      : undefined;
  }, [topsForOuterwearSelection, selectedTopForOuterwearId]);

  const activePanelShirt =
    effectiveStartMode === 'outerwear' ? selectedTopForOuterwear : selectedShirt;

  const totalMatchingTopCount = matchingSingleShirts.length + matchingOuterwearShirts.length;
  const totalHiddenTopCount = hiddenSingleShirts.length + hiddenOuterwearShirts.length;
  const canExpandAllMatchingTops =
    matchingSingleShirts.length > recommendedShirts.length || matchingOuterwearShirts.length > 0;
  const allMatchingTops = useMemo(
    () => [...matchingSingleShirts, ...matchingOuterwearShirts],
    [matchingSingleShirts, matchingOuterwearShirts]
  );
  const allHiddenTops = useMemo(
    () => [...hiddenSingleShirts, ...hiddenOuterwearShirts],
    [hiddenSingleShirts, hiddenOuterwearShirts]
  );

  const isSelectedOuterwearHidden = useMemo(
    () =>
      selectedStartingOuterwear
        ? todayOuterwearSelection.hiddenOuterwears.some((o) => o.id === selectedStartingOuterwear.id)
        : false,
    [todayOuterwearSelection.hiddenOuterwears, selectedStartingOuterwear]
  );

  const yesterdayWornOuterwearIds = useMemo(
    () => getYesterdayWornOuterwearIds(wearHistory),
    [wearHistory]
  );

  const todayShirt = todayRecord ? itemMap.get(todayRecord.shirtId) : undefined;
  const todayPants = todayRecord ? itemMap.get(todayRecord.pantsId) : undefined;
  const todayOuterwear = todayRecord?.outerwearId
    ? itemMap.get(todayRecord.outerwearId)
    : undefined;

  const todayAvailableOuterwears = useMemo(
    () => (todayShirt ? getAvailableOuterwearsForTop(shirts, todayShirt.id) : []),
    [shirts, todayShirt]
  );

  const outerwearPickerRecommendations = useMemo(() => {
    if (!todayShirt || !todayPants) return null;
    return recommendOuterwearsForOutfit({
      baseShirt: todayShirt,
      basePants: todayPants,
      scene: todayRecord?.scene ?? scene,
      sleeveCategory,
      availableOuterwears: todayAvailableOuterwears,
      itemMap,
      wifeNgPairs,
      wearHistory,
    });
  }, [
    todayShirt,
    todayPants,
    todayRecord?.scene,
    scene,
    sleeveCategory,
    todayAvailableOuterwears,
    itemMap,
    wifeNgPairs,
    wearHistory,
  ]);

  const selectedShirtAvailableOuterwears = useMemo(
    () => (selectedShirt ? getAvailableOuterwearsForTop(shirts, selectedShirt.id) : []),
    [shirts, selectedShirt]
  );

  const showDecisionThirdSlot = Boolean(todayOuterwear) || todayAvailableOuterwears.length > 0;

  const handleOpenOuterwearPicker = () => {
    if (!todayRecord || !todayShirt || !todayPants) return;
    setToastState(null);
    setIsOuterwearPickerOpen(true);
  };

  const handleSelectPickerOuterwear = (outerwearId: string | undefined) => {
    updateTodayOuterwear(outerwearId);
  };

  const handleClearTodayOuterwear = () => {
    if (!todayRecord) return;
    updateTodayOuterwear(undefined);
    showToast('🧥 羽織りを解除しました');
  };

  // If selected shirt is in hidden tops accordion, auto-expand so user knows what's selected
  const isSelectedShirtHidden = useMemo(
    () =>
      selectedShirt
        ? hiddenSingleShirts.some((s) => s.id === selectedShirt.id) ||
          hiddenOuterwearShirts.some((s) => s.id === selectedShirt.id)
        : false,
    [hiddenSingleShirts, hiddenOuterwearShirts, selectedShirt]
  );

  const { recommended, otherOk, ngList } = useMemo(() => {
    if (effectiveStartMode === 'outerwear' && selectedStartingOuterwear && activePanelShirt) {
      return getRecommendationsForOutfit(
        activePanelShirt.id,
        scene,
        selectedStartingOuterwear.id
      );
    }
    return selectedShirt
      ? getRecommendationsForShirt(selectedShirt.id, scene)
      : { recommended: [], otherOk: [], ngList: [] };
  }, [
    effectiveStartMode,
    selectedStartingOuterwear,
    activePanelShirt,
    getRecommendationsForOutfit,
    getRecommendationsForShirt,
    selectedShirt,
    scene,
  ]);

  // If today's chosen pants is in NG list for this outfit, auto-expand so user knows what's selected
  const isSelectedPantsInNg = useMemo(
    () =>
      Boolean(
        todayRecord &&
          activePanelShirt &&
          todayRecord.shirtId === activePanelShirt.id &&
          (effectiveStartMode !== 'outerwear' ||
            !selectedStartingOuterwear ||
            todayRecord.outerwearId === selectedStartingOuterwear.id) &&
          ngList.some((item) => item.pants.id === todayRecord.pantsId)
      ),
    [todayRecord, activePanelShirt?.id, effectiveStartMode, selectedStartingOuterwear?.id, ngList]
  );

  // Auto-expand NG accordion once when selected shirt's worn pants is in NG list,
  // while allowing user to freely toggle (collapse/open) afterwards.
  useEffect(() => {
    if (isSelectedPantsInNg) {
      setShowNgAccordion(true);
    }
  }, [isSelectedPantsInNg]);

  const topRecommendations = recommended.slice(0, 3);
  const remainingRecommendations = recommended.slice(3);

  const handleSelectWear = (pantsItem: ClosetItem) => {
    if (effectiveStartMode === 'outerwear' && selectedStartingOuterwear && selectedTopForOuterwear) {
      recordWear(
        selectedTopForOuterwear.id,
        pantsItem.id,
        scene,
        undefined,
        selectedStartingOuterwear.id
      );
      showToast(
        `✅ 今日のコーデ「${selectedTopForOuterwear.name} × ${pantsItem.name} ＋ 🧥 ${selectedStartingOuterwear.name}」を決定しました！`
      );
      return;
    }

    if (!selectedShirt) return;

    const isSameShirtAsToday = Boolean(todayRecord && todayRecord.shirtId === selectedShirt.id);
    const preservedOuterwearId = isSameShirtAsToday ? todayRecord?.outerwearId : undefined;
    const validPreservedOuterwearId =
      preservedOuterwearId && preservedOuterwearId !== selectedShirt.id
        ? preservedOuterwearId
        : undefined;

    recordWear(selectedShirt.id, pantsItem.id, scene, undefined, validPreservedOuterwearId);

    const shouldAutoOpen = shouldAutoOpenOuterwearPicker({
      sleeveCategory,
      selectedShirt,
      currentOuterwearId: validPreservedOuterwearId,
      availableOuterwearCount: selectedShirtAvailableOuterwears.length,
      isSameShirtAsToday,
    });

    if (shouldAutoOpen) {
      setToastState(null);
      setIsOuterwearPickerOpen(true);
      return;
    }

    const preservedOuterwear = validPreservedOuterwearId
      ? itemMap.get(validPreservedOuterwearId)
      : undefined;
    const outerwearPart = preservedOuterwear ? ` ＋ 🧥 ${preservedOuterwear.name}` : '';
    const canOfferShortcut =
      !validPreservedOuterwearId && selectedShirtAvailableOuterwears.length > 0;

    showToast(
      `✅ 今日のコーデ「${selectedShirt.name} × ${pantsItem.name}${outerwearPart}」を決定しました！`,
      canOfferShortcut
    );
  };

  const zoomOuterwear = useMemo(() => {
    if (!zoomItemPair) return undefined;
    if (zoomItemPair.outerwear) return zoomItemPair.outerwear;
    if (!todayRecord?.outerwearId) return undefined;
    if (
      todayRecord.shirtId !== zoomItemPair.shirt.id ||
      todayRecord.pantsId !== zoomItemPair.pants.id
    ) {
      return undefined;
    }
    return itemMap.get(todayRecord.outerwearId);
  }, [zoomItemPair, todayRecord, itemMap]);

  const zoomPairNgStatus = useMemo(() => {
    if (!zoomItemPair) return null;
    const shirtNg = isNgPair(zoomItemPair.shirt.id, zoomItemPair.pants.id);
    const hasDistinctOuterwear = Boolean(
      zoomOuterwear && zoomOuterwear.id !== zoomItemPair.shirt.id
    );
    const outerNg = hasDistinctOuterwear
      ? isNgPair(zoomOuterwear!.id, zoomItemPair.pants.id)
      : { isNg: false, reason: '', isWifeNg: false };
    const outerTopNg = hasDistinctOuterwear
      ? isNgPair(zoomOuterwear!.id, zoomItemPair.shirt.id)
      : { isNg: false, reason: '', isWifeNg: false };

    if (!shirtNg.isNg && !outerNg.isNg && !outerTopNg.isNg) {
      return shirtNg;
    }

    const parts: string[] = [];
    if (shirtNg.isNg) parts.push(`トップス×パンツ: ${shirtNg.reason}`);
    if (outerNg.isNg) parts.push(`羽織り×パンツ: ${outerNg.reason}`);
    if (outerTopNg.isNg) parts.push(`羽織り×トップス: ${outerTopNg.reason}`);

    const reason = parts.length === 1 && shirtNg.isNg ? shirtNg.reason : parts.join(' / ');
    return {
      isNg: true,
      isWifeNg: shirtNg.isWifeNg || outerNg.isWifeNg || outerTopNg.isWifeNg,
      reason,
    };
  }, [zoomItemPair, zoomOuterwear, isNgPair]);

  const closeNgRegisterPrompt = () => {
    setNgRegisterPrompt(null);
    setNgReasonChoice(null);
  };

  const handleRegisterWifeNg = (pantsItem: ClosetItem) => {
    if (
      effectiveStartMode === 'outerwear' &&
      selectedStartingOuterwear &&
      selectedTopForOuterwear
    ) {
      setNgReasonChoice(null);
      setNgRegisterPrompt({
        top: selectedTopForOuterwear,
        outerwear: selectedStartingOuterwear,
        pants: pantsItem,
      });
      return;
    }
    if (!selectedShirt) return;
    const contextOuterwear =
      todayRecord?.shirtId === selectedShirt.id &&
      todayRecord?.pantsId === pantsItem.id &&
      todayOuterwear &&
      todayOuterwear.id !== selectedShirt.id
        ? todayOuterwear
        : undefined;
    setNgReasonChoice(null);
    setNgRegisterPrompt({
      top: selectedShirt,
      outerwear: contextOuterwear,
      pants: pantsItem,
    });
  };

  const handleConfirmNgRegister = (
    target: 'top_pants' | 'outerwear_pants' | 'outerwear_top'
  ) => {
    if (!ngRegisterPrompt) return;
    const { top, outerwear, pants: pantsItem } = ngRegisterPrompt;
    const reason = resolveNgReasonText(ngReasonChoice);
    const isSelf = ngReasonChoice === 'self';
    const badge = isSelf ? '⚠️' : '🚨';
    const label = isSelf ? '実績NG' : '奥様NG';

    if (target === 'top_pants') {
      registerWifeNg(top.id, pantsItem.id, reason);
      showToast(`${badge}「${top.name} × ${pantsItem.name}」を${label}に登録しました`);
    } else if (target === 'outerwear_pants' && outerwear) {
      registerWifeNg(outerwear.id, pantsItem.id, reason);
      showToast(`${badge}「${outerwear.name} × ${pantsItem.name}」を${label}に登録しました`);
    } else if (target === 'outerwear_top' && outerwear) {
      registerWifeNg(outerwear.id, top.id, reason);
      showToast(`${badge}「${outerwear.name} × ${top.name}」を${label}に登録しました`);
    }
    closeNgRegisterPrompt();
  };

  const handleRemoveWifeNg = (pantsItem: ClosetItem) => {
    const targetTop = activePanelShirt || selectedShirt;
    if (!targetTop) return;
    removeWifeNg(targetTop.id, pantsItem.id);
    showToast(`「${targetTop.name} × ${pantsItem.name}」の実績NGを解除しました`);
  };

  const handleRemoveOuterwearWifeNg = (pantsItem: ClosetItem) => {
    if (!selectedStartingOuterwear) return;
    removeWifeNg(selectedStartingOuterwear.id, pantsItem.id);
    showToast(`「${selectedStartingOuterwear.name} × ${pantsItem.name}」の実績NGを解除しました`);
  };

  const handleRemoveOuterTopWifeNg = (top: ClosetItem) => {
    if (!selectedStartingOuterwear) return;
    removeWifeNg(selectedStartingOuterwear.id, top.id);
    showToast(`「${selectedStartingOuterwear.name} × ${top.name}」の実績NGを解除しました`);
  };

  if (shirts.length === 0) {
    return (
      <div className="p-8 text-center bg-slate-900/80 border border-slate-800 rounded-2xl space-y-3">
        <div className="text-3xl">👕</div>
        <h3 className="text-base font-bold text-white">利用可能なトップスがありません</h3>
        <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
          すべてのトップスが「片付けた服」に入っているか、登録されていません。「管理」タブの「ワードローブ整理」セクションから「出す」で戻すことができます。
        </p>
      </div>
    );
  }

  const renderTopCard = (shirt: ClosetItem, zoomItems: ClosetItem[], muted = false) => (
    <GarmentSelectCard
      key={shirt.id}
      item={shirt}
      isSelected={shirt.id === selectedShirt?.id}
      onSelect={() => handleSelectShirt(shirt.id)}
      onZoom={() =>
        setFullscreenViewer({
          items: zoomItems,
          currentItemId: shirt.id,
        })
      }
      accentTone="blue"
      muted={muted}
      showOuterwearBadge
    />
  );

  return (
    <div className="space-y-2.5 lg:space-y-4 pb-20">
      {/* Toast Alert */}
      {toastState && (
        <div className="fixed top-16 left-4 right-4 z-50 flex items-center justify-between gap-2 p-3 bg-slate-900/95 border border-blue-500/80 rounded-xl shadow-2xl backdrop-blur-md text-white text-xs sm:text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span className="line-clamp-2">{toastState.message}</span>
          </div>
          {toastState.showOuterwearShortcut && todayRecord && todayShirt && todayPants && (
            <button
              type="button"
              onClick={handleOpenOuterwearPicker}
              className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 flex-shrink-0 transition-colors"
            >
              ＋🧥 羽織りを足す
            </button>
          )}
        </div>
      )}

      {/* 2-Pane Responsive Grid (Desktop Mac mini & Mobile Pixel 9a) */}
      <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {/* Left Pane (Desktop 5 cols): Weather, Scene, Today Decision Banner, Shirt Grid */}
        <div className="space-y-2.5 lg:space-y-4 lg:col-span-5 lg:sticky lg:top-20">
          {/* 1. Weather Widget */}
          <WeatherWidget
            onWeatherLoaded={handleWeatherLoaded}
            activeCategory={sleeveCategory}
            onCategoryChange={handleCategoryChange}
          />

      {/* 2. Scene Selector */}
      <div className="bg-slate-800/90 p-1 rounded-xl sm:rounded-2xl border border-slate-700/80 flex shadow-md">
        <button
          onClick={() => handleSceneChange('office')}
          className={`flex-1 min-h-[44px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
            scene === 'office'
              ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>🏢 オフィス出社</span>
        </button>
        <button
          onClick={() => handleSceneChange('remote')}
          className={`flex-1 min-h-[44px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
            scene === 'remote'
              ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Home className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>🚶 外出</span>
        </button>
      </div>

      {/* Today's Decision Card (3-Slot Hub: Shirt × Pants ＋ Outerwear) */}
      {todayRecord && todayShirt && todayPants && (
        <div className="p-2.5 sm:p-3 bg-gradient-to-r from-emerald-950/80 to-slate-900 border border-emerald-600/70 rounded-xl sm:rounded-2xl space-y-2 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span className="text-[11px] text-emerald-300 font-bold tracking-wider">
                本日の決定コーディネート
              </span>
            </div>
            <span className="text-[10px] bg-emerald-900/60 text-emerald-300 px-2 py-0.5 rounded-md border border-emerald-700/50 flex-shrink-0">
              {todayRecord.scene === 'office' ? '出社' : '外出'}
            </span>
          </div>

          <div className="flex items-stretch gap-1.5">
            {/* Slot 1: Main Top */}
            <div className="flex-1 min-w-0 p-1.5 rounded-xl bg-slate-900/80 border border-slate-700/70 flex flex-col items-center text-center">
              <div className="w-9 h-11 rounded-md overflow-hidden bg-slate-950">
                <ItemImage
                  item={todayShirt}
                  showBadge={false}
                  className="w-full h-full"
                  imgClassName="object-contain"
                />
              </div>
              <div className="text-[10px] font-semibold text-white line-clamp-1 mt-1 w-full">
                {todayShirt.name}
              </div>
            </div>

            <div className="flex items-center text-slate-400 font-bold text-xs flex-shrink-0">
              ×
            </div>

            {/* Slot 2: Pants */}
            <div className="flex-1 min-w-0 p-1.5 rounded-xl bg-slate-900/80 border border-slate-700/70 flex flex-col items-center text-center">
              <div className="w-9 h-11 rounded-md overflow-hidden bg-slate-950">
                <ItemImage
                  item={todayPants}
                  showBadge={false}
                  className="w-full h-full"
                  imgClassName="object-contain"
                />
              </div>
              <div className="text-[10px] font-semibold text-white line-clamp-1 mt-1 w-full">
                {todayPants.name}
              </div>
            </div>

            {/* Slot 3: Outerwear Slot */}
            {showDecisionThirdSlot && (
              <>
                <div className="flex items-center text-slate-400 font-bold text-xs flex-shrink-0">
                  ＋
                </div>
                {todayOuterwear ? (
                  <div className="flex-[1.25] min-w-0 rounded-xl bg-amber-950/30 border border-amber-500/50 flex items-stretch overflow-hidden">
                    <button
                      type="button"
                      onClick={handleOpenOuterwearPicker}
                      className="flex-1 min-w-0 min-h-[44px] p-1.5 flex flex-col items-center justify-center text-center hover:bg-amber-950/50 transition-colors"
                      title="タップして羽織りを変更"
                    >
                      <div className="w-9 h-11 rounded-md overflow-hidden bg-slate-950">
                        <ItemImage
                          item={todayOuterwear}
                          showBadge={false}
                          className="w-full h-full"
                          imgClassName="object-contain"
                        />
                      </div>
                      <div className="text-[10px] font-semibold text-amber-200 line-clamp-1 mt-1 w-full">
                        {todayOuterwear.name}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearTodayOuterwear}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center border-l border-amber-500/30 text-slate-300 hover:text-rose-300 hover:bg-rose-950/50 transition-colors flex-shrink-0"
                      title="羽織りを解除"
                      aria-label="羽織りを解除"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenOuterwearPicker}
                    className="flex-1 min-w-0 min-h-[44px] p-1.5 rounded-xl border border-dashed border-amber-500/50 bg-amber-950/20 hover:bg-amber-950/40 flex flex-col items-center justify-center text-center transition-colors"
                  >
                    <span className="text-xs font-bold text-amber-300 leading-tight">＋ 🧥</span>
                    <span className="text-[10px] font-bold text-amber-200 leading-tight mt-0.5">
                      羽織りを足す
                    </span>
                    <span className="text-[9px] text-slate-400 leading-tight mt-0.5">
                      （タップで選択）
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. Step 1: Start Mode Switcher + Top or Outerwear Grid */}
      <section ref={shirtSectionRef} className="scroll-mt-16 space-y-2">
        {activeOuterwears.length > 0 && (
          <div className="bg-slate-800/90 p-1 rounded-xl sm:rounded-2xl border border-slate-700/80 flex shadow-md">
            <button
              type="button"
              onClick={() => handleSwitchStartMode('top')}
              className={`flex-1 min-h-[44px] py-2 px-2.5 rounded-lg sm:rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                effectiveStartMode === 'top'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>👔 トップスから</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchStartMode('outerwear')}
              className={`flex-1 min-h-[44px] py-2 px-2.5 rounded-lg sm:rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                effectiveStartMode === 'outerwear'
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-900/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>🧥 羽織りから</span>
            </button>
          </div>
        )}

        {effectiveStartMode === 'top' ? (
          <>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                <span>今日のトップスを選ぶ（1タップ）</span>
              </h2>
              <span className="text-xs text-blue-400 font-medium">
                {!showAllMatchingShirts && canExpandAllMatchingTops
                  ? `おすすめ ${recommendedShirts.length}着 / 気温適合 ${totalMatchingTopCount}着`
                  : `気温に最適 ${totalMatchingTopCount}着`}
              </span>
            </div>

            {/* Default View: Recommended Single-Piece Tops (Max 3) */}
            {!showAllMatchingShirts ? (
              recommendedShirts.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {recommendedShirts.map((shirt) => renderTopCard(shirt, recommendedShirts, false))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 text-center">
                  この条件のおすすめ1枚ものはありません。下のボタンから他のトップスを選べます。
                </div>
              )
            ) : (
              <div className="space-y-3">
                {/* Expanded Section 1: Single-Piece Tops */}
                {matchingSingleShirts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-300 px-1">
                      👔 1枚もの（気温適合 {matchingSingleShirts.length}着）
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {matchingSingleShirts.map((shirt) => renderTopCard(shirt, allMatchingTops, false))}
                    </div>
                  </div>
                )}

                {/* Expanded Section 2: Outerwear as Main Top */}
                {matchingOuterwearShirts.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    <div className="px-1 space-y-0.5">
                      <div className="text-[11px] font-bold text-indigo-300">
                        🧥 羽織りを主役トップスとして選ぶ（{matchingOuterwearShirts.length}着）
                      </div>
                      <p className="text-[10px] text-slate-400">
                        ※ インナーの上から羽織りを1枚で着てパンツを合わせる場合
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {matchingOuterwearShirts.map((shirt) => renderTopCard(shirt, allMatchingTops, false))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* All Matching Tops Expand Toggle (Bar 1 - Retained) */}
            {canExpandAllMatchingTops && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowAllMatchingShirts(!showAllMatchingShirts)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/50 text-[11px] font-medium text-slate-300 hover:text-white flex items-center justify-between transition-colors active:scale-[0.99]"
                >
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                    <span>
                      {showAllMatchingShirts
                        ? '✨ おすすめのトップスに絞る'
                        : `👕 気温に合うトップスを全部見る（全${totalMatchingTopCount}着）`}
                    </span>
                  </div>
                  {showAllMatchingShirts ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              </div>
            )}

            {/* Hidden Tops Accordion Toggle (Bar 2 - Retained) */}
            {totalHiddenTopCount > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowHiddenShirts(!showHiddenShirts)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/50 text-[11px] font-medium text-slate-400 hover:text-slate-200 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center gap-1.5">
                    <Thermometer className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      {showHiddenShirts || isSelectedShirtHidden
                        ? '気温外のトップスを折りたたむ'
                        : `今日の気温外のトップスも見る（${totalHiddenTopCount}着）`}
                    </span>
                  </div>
                  {showHiddenShirts || isSelectedShirtHidden ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {(showHiddenShirts || isSelectedShirtHidden) && (
                  <div className="mt-2 p-2.5 bg-slate-900/60 rounded-xl border border-slate-800 space-y-3">
                    <div className="text-[10px] text-slate-400 font-semibold px-1">
                      ※ 気温目安に合っていませんが、タップすれば選択できます
                    </div>
                    {hiddenSingleShirts.length > 0 && (
                      <div className="grid grid-cols-3 gap-2">
                        {hiddenSingleShirts.map((shirt) => renderTopCard(shirt, allHiddenTops, true))}
                      </div>
                    )}
                    {hiddenOuterwearShirts.length > 0 && (
                      <div
                        className={`space-y-1.5 ${
                          hiddenSingleShirts.length > 0 ? 'pt-2 border-t border-slate-800' : ''
                        }`}
                      >
                        <div className="text-[10px] font-bold text-indigo-300 px-1">
                          🧥 気温外の羽織りを主役トップスとして選ぶ（{hiddenOuterwearShirts.length}着）
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {hiddenOuterwearShirts.map((shirt) => renderTopCard(shirt, allHiddenTops, true))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                <span>今日の羽織りを選ぶ（1タップ）</span>
              </h2>
              <span className="text-xs text-amber-300 font-medium">
                {!showAllMatchingOuterwears &&
                todayOuterwearSelection.matchingOuterwears.length >
                  todayOuterwearSelection.recommendedOuterwears.length
                  ? `おすすめ ${todayOuterwearSelection.recommendedOuterwears.length}着 / 気温適合 ${todayOuterwearSelection.matchingOuterwears.length}着`
                  : `気温に最適 ${todayOuterwearSelection.matchingOuterwears.length}着`}
              </span>
            </div>

            {!showAllMatchingOuterwears ? (
              todayOuterwearSelection.recommendedOuterwears.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {todayOuterwearSelection.recommendedOuterwears.map((outer, idx) => (
                    <GarmentSelectCard
                      key={outer.id}
                      item={outer}
                      isSelected={outer.id === selectedStartingOuterwear?.id}
                      onSelect={() => handleSelectStartingOuterwear(outer.id)}
                      onZoom={() =>
                        setFullscreenViewer({
                          items: todayOuterwearSelection.recommendedOuterwears,
                          currentItemId: outer.id,
                        })
                      }
                      accentTone="amber"
                      showColor
                      rankBadge={['🥇 第1候補', '🥈 第2候補', '🥉 第3候補'][idx]}
                      isYesterdayWorn={yesterdayWornOuterwearIds.has(outer.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 text-center">
                  今日の気温に合う羽織りがありません。下の「気温外の羽織りも見る」から選べます。
                </div>
              )
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {todayOuterwearSelection.matchingOuterwears.map((outer) => (
                  <GarmentSelectCard
                    key={outer.id}
                    item={outer}
                    isSelected={outer.id === selectedStartingOuterwear?.id}
                    onSelect={() => handleSelectStartingOuterwear(outer.id)}
                    onZoom={() =>
                      setFullscreenViewer({
                        items: todayOuterwearSelection.matchingOuterwears,
                        currentItemId: outer.id,
                      })
                    }
                    accentTone="amber"
                    showColor
                    isYesterdayWorn={yesterdayWornOuterwearIds.has(outer.id)}
                  />
                ))}
              </div>
            )}

            {todayOuterwearSelection.matchingOuterwears.length >
              todayOuterwearSelection.recommendedOuterwears.length && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowAllMatchingOuterwears(!showAllMatchingOuterwears)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/50 text-[11px] font-medium text-slate-300 hover:text-white flex items-center justify-between transition-colors active:scale-[0.99]"
                >
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                    <span>
                      {showAllMatchingOuterwears
                        ? '✨ おすすめの羽織りに絞る'
                        : `🧥 気温に合う羽織りを全部見る（全${todayOuterwearSelection.matchingOuterwears.length}着）`}
                    </span>
                  </div>
                  {showAllMatchingOuterwears ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              </div>
            )}

            {todayOuterwearSelection.hiddenOuterwears.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowHiddenOuterwears(!showHiddenOuterwears)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/50 text-[11px] font-medium text-slate-400 hover:text-slate-200 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center gap-1.5">
                    <Thermometer className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      {showHiddenOuterwears || isSelectedOuterwearHidden
                        ? '気温外の羽織りを折りたたむ'
                        : `今日の気温外の羽織りも見る（${todayOuterwearSelection.hiddenOuterwears.length}着）`}
                    </span>
                  </div>
                  {showHiddenOuterwears || isSelectedOuterwearHidden ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {(showHiddenOuterwears || isSelectedOuterwearHidden) && (
                  <div className="mt-2 p-2.5 bg-slate-900/60 rounded-xl border border-slate-800 space-y-2">
                    <div className="text-[10px] text-slate-400 font-semibold px-1">
                      ※ 気温目安に合っていませんが、タップすれば選択できます
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {todayOuterwearSelection.hiddenOuterwears.map((outer) => (
                        <GarmentSelectCard
                          key={outer.id}
                          item={outer}
                          isSelected={outer.id === selectedStartingOuterwear?.id}
                          onSelect={() => handleSelectStartingOuterwear(outer.id)}
                          onZoom={() =>
                            setFullscreenViewer({
                              items: todayOuterwearSelection.hiddenOuterwears,
                              currentItemId: outer.id,
                            })
                          }
                          accentTone="amber"
                          muted
                          showColor
                          isYesterdayWorn={yesterdayWornOuterwearIds.has(outer.id)}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
        </div>

        {/* Right Pane (Desktop 7 cols): Instant Pants Decision Panel, Other Pants, NG List */}
        <TodayPantsPanel
          selectedShirt={activePanelShirt}
          startMode={effectiveStartMode}
          selectedOuterwear={
            effectiveStartMode === 'outerwear' ? selectedStartingOuterwear : undefined
          }
          outerwearTopSelection={
            effectiveStartMode === 'outerwear' && topsForOuterwearSelection
              ? {
                  recommendedTops: topsForOuterwearSelection.recommendedTops,
                  matchingTops: topsForOuterwearSelection.matchingTops,
                  hiddenTops: topsForOuterwearSelection.hiddenTops,
                  ngTops: topsForOuterwearSelection.ngTops,
                  showAllTops: showAllTopsForOuterwear,
                  onToggleShowAllTops: () => setShowAllTopsForOuterwear((prev) => !prev),
                  showHiddenTops: showHiddenTopsForOuterwear,
                  onToggleShowHiddenTops: () => setShowHiddenTopsForOuterwear((prev) => !prev),
                  onSelectTop: (topId) => setSelectedTopForOuterwearId(topId),
                  onRemoveOuterTopWifeNg: handleRemoveOuterTopWifeNg,
                  onZoomTop: (items, currentItemId) =>
                    setFullscreenViewer({ items, currentItemId }),
                }
              : undefined
          }
          todayRecord={todayRecord}
          todayOuterwear={todayOuterwear}
          todayAvailableOuterwearsCount={todayAvailableOuterwears.length}
          yesterdayWornPantsIds={yesterdayWornPantsIds}
          topRecommendations={topRecommendations}
          remainingRecommendations={remainingRecommendations}
          otherOk={otherOk}
          ngList={ngList}
          showOtherPants={showOtherPants}
          onToggleOtherPants={() => setShowOtherPants(!showOtherPants)}
          showNgAccordion={showNgAccordion}
          onToggleNgAccordion={() => setShowNgAccordion(!showNgAccordion)}
          isSelectedPantsInNg={isSelectedPantsInNg}
          recommendationsRef={recommendationsRef}
          onScrollToShirts={handleScrollToShirts}
          onZoomPair={setZoomItemPair}
          onSelectWear={handleSelectWear}
          onRegisterWifeNg={handleRegisterWifeNg}
          onRemoveWifeNg={handleRemoveWifeNg}
          onRemoveOuterwearWifeNg={handleRemoveOuterwearWifeNg}
          onOpenOuterwearPicker={handleOpenOuterwearPicker}
          onClearTodayOuterwear={handleClearTodayOuterwear}
        />
      </div>

      {/* Large Zoom Preview Modal (Side-by-side or 3-garment preview) */}
      <OutfitDetailModal
        pair={zoomItemPair}
        outerwear={zoomOuterwear}
        scene={scene}
        ngStatus={zoomPairNgStatus}
        isFullscreenOpen={Boolean(fullscreenViewer)}
        onClose={() => {
          setZoomItemPair(null);
          setFullscreenViewer(null);
        }}
        onOpenFullscreen={(items, currentItemId) =>
          setFullscreenViewer({ items, currentItemId })
        }
        onSelectWear={handleSelectWear}
      />

      {/* Single Item Fullscreen Zoom Overlay */}
      {fullscreenViewer && (
        <FullscreenPhotoViewer
          items={fullscreenViewer.items}
          currentItemId={fullscreenViewer.currentItemId}
          onSelectItem={(id) =>
            setFullscreenViewer((prev) => (prev ? { ...prev, currentItemId: id } : null))
          }
          onClose={() => setFullscreenViewer(null)}
          showDetailsFooter={false}
        />
      )}

      {/* Step 3: Outerwear Picker Modal / Bottom Sheet */}
      {todayRecord && todayShirt && todayPants && outerwearPickerRecommendations && (
        <OuterwearPickerModal
          isOpen={isOuterwearPickerOpen}
          onClose={() => setIsOuterwearPickerOpen(false)}
          baseShirt={todayShirt}
          basePants={todayPants}
          recommendations={outerwearPickerRecommendations}
          selectedOuterwearId={todayRecord.outerwearId}
          onSelectOuterwear={handleSelectPickerOuterwear}
          onRemoveNgPair={(idA, idB) => {
            removeWifeNg(idA, idB);
            showToast('実績NGを解除しました');
          }}
        />
      )}

      {/* Unified NG Target & Optional Reason Modal */}
      {ngRegisterPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ng-register-title"
          onClick={closeNgRegisterPrompt}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="ng-register-title" className="text-sm font-bold text-white">
                  {ngRegisterPrompt.outerwear ? '🚨 NGの対象を選択' : '🚨 NG登録（候補から除外）'}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {ngRegisterPrompt.outerwear
                    ? 'NGにする組み合わせを選んでください。'
                    : 'この組み合わせを今後のおすすめ候補から除外します。'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeNgRegisterPrompt}
                className="min-w-[44px] min-h-[44px] -mt-1 -mr-1 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                aria-label="閉じる"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <NgReasonSelector value={ngReasonChoice} onChange={setNgReasonChoice} />

            {ngRegisterPrompt.outerwear ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleConfirmNgRegister('top_pants')}
                  className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700/60 text-left transition-colors"
                >
                  <div className="text-xs font-bold text-blue-300">👔 トップス × パンツ</div>
                  <div className="text-xs text-slate-200 mt-0.5 truncate">
                    {ngRegisterPrompt.top.name} × {ngRegisterPrompt.pants.name}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleConfirmNgRegister('outerwear_pants')}
                  className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700/60 text-left transition-colors"
                >
                  <div className="text-xs font-bold text-amber-300">🧥 羽織り × パンツ</div>
                  <div className="text-xs text-slate-200 mt-0.5 truncate">
                    {ngRegisterPrompt.outerwear.name} × {ngRegisterPrompt.pants.name}
                  </div>
                </button>

                {ngRegisterPrompt.outerwear.id !== ngRegisterPrompt.top.id && (
                  <button
                    type="button"
                    onClick={() => handleConfirmNgRegister('outerwear_top')}
                    className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700/60 text-left transition-colors"
                  >
                    <div className="text-xs font-bold text-emerald-300">
                      🧥×👔 羽織り × トップス（1枚もの）
                    </div>
                    <div className="text-xs text-slate-200 mt-0.5 truncate">
                      {ngRegisterPrompt.outerwear.name} × {ngRegisterPrompt.top.name}
                    </div>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-200">
                  <div className="text-[11px] font-bold text-blue-300 mb-0.5">
                    👔 トップス × パンツ
                  </div>
                  <div className="truncate">
                    {ngRegisterPrompt.top.name} × {ngRegisterPrompt.pants.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleConfirmNgRegister('top_pants')}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-900/40 transition-colors"
                >
                  NGに登録する（候補から除外）
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={closeNgRegisterPrompt}
              className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-xs font-semibold text-slate-300 border border-slate-700/60 transition-colors"
            >
              キャンセル
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
