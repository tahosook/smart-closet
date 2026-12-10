import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Building2,
  Home,
  Check,
  Undo2,
  Thermometer,
  X,
  Maximize2,
  ArrowUp,
} from 'lucide-react';
import {
  SceneMode,
  ClosetItem,
  GarmentMeasurements,
  SleeveCategory,
} from '../types/closet';
import {
  selectRecommendedShirtsForToday,
  getAvailableOuterwearsForTop,
  getYesterdayWornOuterwearIds,
  shouldAutoOpenOuterwearPicker,
  resolveTodayTopSelection,
} from '../utils/recommendations';
import { useClosetStore } from '../hooks/useClosetStore';
import { WeatherWidget, WeatherData } from './WeatherWidget';
import { ItemImage } from './ItemImage';
import { FullscreenPhotoViewer } from './FullscreenPhotoViewer';
import { OuterwearPickerModal } from './OuterwearPickerModal';

function formatPantsMeasurements(m?: GarmentMeasurements): string | null {
  if (!m) return null;
  const parts: string[] = [];
  if (m.waist !== undefined) parts.push(`W ${m.waist}`);
  if (m.inseam !== undefined) parts.push(`股下 ${m.inseam}`);
  if (parts.length === 0) {
    if (m.totalLength !== undefined) parts.push(`総丈 ${m.totalLength}`);
    if (m.hemWidth !== undefined) parts.push(`裾幅 ${m.hemWidth}`);
  }
  return parts.length > 0 ? parts.join(' / ') + 'cm' : null;
}

function formatShirtMeasurements(m?: GarmentMeasurements): string | null {
  if (!m) return null;
  const parts: string[] = [];
  if (m.bodyLength !== undefined) parts.push(`着丈 ${m.bodyLength}`);
  if (m.chestWidth !== undefined) parts.push(`身幅 ${m.chestWidth}`);
  if (parts.length === 0) {
    if (m.shoulderWidth !== undefined) parts.push(`肩幅 ${m.shoulderWidth}`);
    if (m.sleeveLength !== undefined) parts.push(`袖丈 ${m.sleeveLength}`);
  }
  return parts.length > 0 ? parts.join(' / ') + 'cm' : null;
}

export const TodayView: React.FC = () => {
  const {
    shirts,
    wearHistory,
    itemMap,
    todayRecord,
    yesterdayWornPantsIds,
    getRecommendationsForShirt,
    isNgPair,
    recordWear,
    updateTodayOuterwear,
    registerWifeNg,
    removeWifeNg,
  } = useClosetStore();

  const [scene, setScene] = useState<SceneMode>(todayRecord?.scene ?? 'office');
  const [sleeveCategory, setSleeveCategory] = useState<SleeveCategory>('long');
  const [showAllMatchingShirts, setShowAllMatchingShirts] = useState(false);
  const [showHiddenShirts, setShowHiddenShirts] = useState(false);
  const [showOtherPants, setShowOtherPants] = useState(false);
  const [showNgAccordion, setShowNgAccordion] = useState(false);
  const [isOuterwearPickerOpen, setIsOuterwearPickerOpen] = useState(false);
  const [toastState, setToastState] = useState<{
    message: string;
    showOuterwearShortcut?: boolean;
  } | null>(null);
  const [zoomItemPair, setZoomItemPair] = useState<{ shirt: ClosetItem; pants: ClosetItem } | null>(
    null
  );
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
      sleeveCategory: 'long',
      scene: todayRecord?.scene ?? 'office',
      wearHistory,
      limit: 1,
    });
    return initialRecs.recommendedShirts[0]?.id || shirts[0]?.id || 'S1';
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

  // 天気・シーン・着用履歴に基づくトップス候補と羽織り主役ルートの算出
  const todayTopSelection = useMemo(
    () =>
      resolveTodayTopSelection({
        shirts,
        scene,
        sleeveCategory,
        wearHistory,
        currentSelectedId: selectedShirtId,
      }),
    [shirts, scene, sleeveCategory, wearHistory, selectedShirtId]
  );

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
        scene: targetScene,
        sleeveCategory: targetSleeveCategory,
        wearHistory,
        currentSelectedId: selectedShirtId,
      });
      if (nextResult.nextSelectedShirtId && nextResult.nextSelectedShirtId !== selectedShirtId) {
        setSelectedShirtId(nextResult.nextSelectedShirtId);
      }
    },
    [shirts, wearHistory, selectedShirtId]
  );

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

  const selectedShirt = useMemo(
    () =>
      shirts.find((s) => s.id === selectedShirtId) ||
      matchingSingleShirts[0] ||
      matchingOuterwearShirts[0] ||
      shirts[0],
    [selectedShirtId, shirts, matchingSingleShirts, matchingOuterwearShirts]
  );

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

  const { recommended, otherOk, ngList } = useMemo(
    () => (selectedShirt ? getRecommendationsForShirt(selectedShirt.id, scene) : { recommended: [], otherOk: [], ngList: [] }),
    [getRecommendationsForShirt, selectedShirt, scene]
  );

  // If today's chosen pants is in NG list for this shirt, auto-expand so user knows what's selected
  const isSelectedPantsInNg = useMemo(
    () =>
      Boolean(
        todayRecord &&
          selectedShirt &&
          todayRecord.shirtId === selectedShirt.id &&
          ngList.some((item) => item.pants.id === todayRecord.pantsId)
      ),
    [todayRecord, selectedShirt?.id, ngList]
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
    if (!zoomItemPair || !todayRecord?.outerwearId) return undefined;
    if (
      todayRecord.shirtId !== zoomItemPair.shirt.id ||
      todayRecord.pantsId !== zoomItemPair.pants.id
    ) {
      return undefined;
    }
    return itemMap.get(todayRecord.outerwearId);
  }, [zoomItemPair, todayRecord, itemMap]);

  const pairZoomItems = useMemo(() => {
    if (!zoomItemPair) return [];
    return zoomOuterwear
      ? [zoomItemPair.shirt, zoomItemPair.pants, zoomOuterwear]
      : [zoomItemPair.shirt, zoomItemPair.pants];
  }, [zoomItemPair, zoomOuterwear]);

  const handleRegisterWifeNg = (pantsItem: ClosetItem) => {
    registerWifeNg(selectedShirt.id, pantsItem.id);
    showToast(`🚨「${selectedShirt.name} × ${pantsItem.name}」を奥様NGに登録しました`);
  };

  const handleRemoveWifeNg = (pantsItem: ClosetItem) => {
    removeWifeNg(selectedShirt.id, pantsItem.id);
    showToast(`「${selectedShirt.name} × ${pantsItem.name}」の奥様NGを解除しました`);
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

  const renderTopCard = (shirt: ClosetItem, zoomItems: ClosetItem[], muted = false) => {
    const isSelected = shirt.id === selectedShirt.id;
    return (
      <div
        key={shirt.id}
        className={`min-h-[44px] flex flex-col text-left p-1.5 rounded-xl border transition-all relative ${
          isSelected
            ? 'bg-blue-950/70 border-blue-500 ring-2 ring-blue-500/50 shadow-lg'
            : muted
              ? 'bg-slate-800/40 border-slate-700/40 hover:border-slate-600 hover:bg-slate-800 opacity-75 hover:opacity-100'
              : 'bg-slate-800/80 border-slate-700/60 hover:border-slate-600 hover:bg-slate-800'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectShirt(shirt.id)}
          className="absolute inset-0 z-10 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          aria-pressed={isSelected}
          aria-label={`${shirt.id} ${shirt.name} を選択`}
        />
        <div className="aspect-square w-full rounded-lg overflow-hidden bg-slate-900 relative">
          <ItemImage
            item={shirt}
            className="w-full h-full pointer-events-none"
            imgClassName="object-contain"
          />
          <button
            type="button"
            onClick={() =>
              setFullscreenViewer({
                items: zoomItems,
                currentItemId: shirt.id,
              })
            }
            className="absolute bottom-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-end justify-end p-1 group/zoom focus:outline-none"
            title={`${shirt.id} ${shirt.name} の写真を拡大`}
            aria-label={`${shirt.id} ${shirt.name} の写真を拡大`}
          >
            <span className="w-6 h-6 rounded-md bg-slate-900/85 border border-slate-600/60 text-slate-300 group-hover/zoom:text-white group-hover/zoom:bg-slate-800 group-focus-visible/zoom:ring-2 group-focus-visible/zoom:ring-blue-400 backdrop-blur-sm flex items-center justify-center shadow transition-colors">
              <Maximize2 className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
        <div className="mt-1 px-0.5 pointer-events-none">
          <div className="flex items-center justify-between">
            <span
              className={`text-[10px] font-bold ${muted ? 'text-slate-400' : 'text-blue-400'}`}
            >
              {shirt.id}
            </span>
            <span
              className={`text-[9px] truncate max-w-[55px] ${
                muted ? 'text-amber-400/80' : 'text-slate-400'
              }`}
            >
              {shirt.seasonSleeve.split('・')[0]}
            </span>
          </div>
          <div
            className={`text-[11px] font-semibold line-clamp-1 leading-tight mt-0.5 ${
              muted ? 'text-slate-300' : 'text-slate-100'
            }`}
          >
            {shirt.name}
          </div>
          {shirt.isOuterwear && (
            <span className="inline-block mt-0.5 px-1 py-0.5 rounded text-[8px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-700/60">
              🧥 羽織り
            </span>
          )}
        </div>

        {isSelected && (
          <div className="absolute top-1 right-1 z-20 bg-blue-600 text-white p-0.5 rounded-full shadow pointer-events-none">
            <Check className="w-3 h-3 stroke-[3]" />
          </div>
        )}
      </div>
    );
  };

  const renderTodayOuterwearShortcut = () => {
    if (!todayRecord || (!todayOuterwear && todayAvailableOuterwears.length === 0)) {
      return null;
    }
    return (
      <div className="mt-2.5 pt-2 border-t border-slate-700/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          <span className="flex-shrink-0">🧥</span>
          {todayOuterwear ? (
            <span className="font-semibold text-amber-200 truncate">{todayOuterwear.name}</span>
          ) : (
            <span className="text-slate-400 truncate">羽織り：なし</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleOpenOuterwearPicker}
            className="min-h-[44px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-950/60 hover:bg-amber-900/70 text-amber-200 border border-amber-700/60 transition-colors"
          >
            {todayOuterwear ? '変更' : '＋ 羽織りを足す'}
          </button>
          {todayOuterwear && (
            <button
              type="button"
              onClick={handleClearTodayOuterwear}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-700/70 transition-colors"
              title="羽織りを解除"
              aria-label="羽織りを解除"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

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

      {/* 3. Step 1: Tops Grid (Single-piece recommendations default, outerwear-as-main inside expand) */}
      <section ref={shirtSectionRef} className="scroll-mt-16 space-y-2">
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
      </section>
        </div>

        {/* Right Pane (Desktop 7 cols): Instant Pants Decision Panel, Other Pants, NG List */}
        <div className="space-y-4 lg:col-span-7">
          {/* 4. Lower: Instant Pants Decision Panel (Large Photo Cards) */}
          <section ref={recommendationsRef} className="scroll-mt-16 space-y-3 pt-1 lg:pt-0">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span>【1秒即決】おすすめパンツ（写真拡大版）</span>
          </h2>
          <span className="text-xs text-slate-400">
            {selectedShirt.name.split('（')[0]} に合う候補
          </span>
        </div>

        {/* Selected Shirt Context Capsule with Mobile Quick Return */}
        <div className="p-2.5 bg-slate-800/80 border border-slate-700/80 rounded-xl flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-slate-900 border border-slate-700/60">
              <ItemImage item={selectedShirt} showBadge={false} className="w-full h-full" imgClassName="object-contain" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-blue-400">{selectedShirt.id}</span>
                <div className="text-xs font-bold text-white truncate">{selectedShirt.name}</div>
                {selectedShirt.isOuterwear && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-700/60">
                    🧥 羽織り
                  </span>
                )}
                {selectedShirt.color && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                    🎨 {selectedShirt.color}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">{selectedShirt.notes}</div>
            </div>
          </div>

          <button
            onClick={handleScrollToShirts}
            className="lg:hidden flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-3 py-2 -my-1 rounded-lg bg-blue-950/70 hover:bg-blue-900 border border-blue-700/50 text-[11px] font-bold text-blue-300 flex-shrink-0 transition-colors active:scale-95 shadow"
            title="トップス一覧へ戻る"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>トップス変更</span>
          </button>
        </div>

        {/* Top Recommendations (1st to 3rd candidates) with ENLARGED photos */}
        {topRecommendations.length === 0 ? (
          <div className="p-6 bg-slate-800/40 border border-dashed border-slate-700 rounded-2xl text-center text-slate-400 text-sm">
            このトップスに合う推奨パンツがありません。
          </div>
        ) : (
          <div className="space-y-3.5">
            {topRecommendations.map((rec) => {
              const p = rec.pants;
              const isTodayChosen =
                todayRecord?.shirtId === selectedShirt.id && todayRecord?.pantsId === p.id;
              const rankLabels = ['🥇 第1候補', '🥈 第2候補', '🥉 第3候補'];
              const rankColors = [
                'bg-amber-500/20 text-amber-300 border-amber-500/40',
                'bg-slate-300/20 text-slate-200 border-slate-400/40',
                'bg-amber-700/20 text-amber-400 border-amber-700/40',
              ];

              return (
                <div
                  key={p.id}
                  className={`p-3.5 rounded-2xl border transition-all ${
                    isTodayChosen
                      ? 'bg-slate-800/95 border-emerald-500/80 ring-2 ring-emerald-500/30'
                      : 'bg-slate-800/90 border-slate-700/80 shadow-md'
                  }`}
                >
                  <div className="flex gap-3.5 items-stretch">
                    {/* Enlarged Pants Photo Card (Optimized for 1:2 ~ 3:5 portrait aspect ratio) */}
                    <div
                      onClick={() => setZoomItemPair({ shirt: selectedShirt, pants: p })}
                      className="w-36 h-52 sm:w-44 sm:h-60 flex-shrink-0 rounded-2xl overflow-hidden bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 border border-slate-700/80 shadow-inner relative group cursor-pointer"
                      title="タップして上下拡大プレビュー"
                    >
                      <ItemImage
                        item={p}
                        className="w-full h-full p-1"
                        imgClassName="object-contain drop-shadow-md transition-transform group-hover:scale-105"
                      />

                      {/* Mini Shirt Thumbnail overlay in top-right corner */}
                      <div
                        className="absolute top-1.5 right-1.5 w-8 h-10 rounded-lg border border-slate-600/80 overflow-hidden shadow-lg bg-slate-900"
                        title="選択中のトップス"
                      >
                        <ItemImage item={selectedShirt} showBadge={false} className="w-full h-full" />
                      </div>

                      {/* Zoom hint icon */}
                      <div className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-400 backdrop-blur-sm group-hover:text-white transition-colors">
                        <Maximize2 className="w-3 h-3" />
                      </div>
                    </div>

                    {/* Information & Action Buttons */}
                    <div className="flex-1 flex flex-col justify-between min-w-0">
                      <div>
                        {/* Badges row */}
                        <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              rankColors[rec.rank - 1] || 'bg-slate-700 text-slate-300'
                            }`}
                          >
                            {rankLabels[rec.rank - 1] || `第${rec.rank}候補`}
                          </span>

                          {rec.isYesterdayWorn && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-950/70 text-rose-300 border border-rose-800/70 flex items-center gap-1">
                              ⚠️ 昨日着用（冷却中）
                            </span>
                          )}

                          <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                            ドレス度 {p.dressScore}
                          </span>

                          {p.color && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                              🎨 {p.color}
                            </span>
                          )}

                          {formatPantsMeasurements(p.measurements) && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                              📏 {formatPantsMeasurements(p.measurements)}
                            </span>
                          )}
                        </div>

                        {/* Pants Name */}
                        <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2">
                          {p.name}
                        </h3>

                        {/* Affinity Reason */}
                        <p className="text-xs text-slate-300 leading-relaxed mt-1.5 line-clamp-3">
                          {rec.affinityReason}
                        </p>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-700/50">
                        <button
                          onClick={() => handleSelectWear(p)}
                          className={`flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                            isTodayChosen
                              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/40'
                              : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-900/40 active:scale-[0.98]'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isTodayChosen ? '本日着用中' : '✅ 今日これ着る'}</span>
                        </button>

                        <button
                          onClick={() => handleRegisterWifeNg(p)}
                          className="min-h-[44px] min-w-[44px] py-2.5 px-3 rounded-xl text-[11px] font-semibold bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 flex items-center justify-center gap-1 transition-colors active:scale-[0.98]"
                          title="🚨 奥様NGに登録する（候補から除外）"
                        >
                          <span>🚨 奥様NGに登録</span>
                        </button>
                      </div>

                      {isTodayChosen && renderTodayOuterwearShortcut()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Other Acceptable Pants Toggle (Enlarged cards) */}
        {(remainingRecommendations.length > 0 || otherOk.length > 0) && (
          <div className="pt-1">
            <button
              onClick={() => setShowOtherPants(!showOtherPants)}
              className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-slate-300 flex items-center justify-between"
            >
              <span>その他の着用可能パンツ（{remainingRecommendations.length + otherOk.length}本）</span>
              {showOtherPants ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showOtherPants && (
              <div className="grid grid-cols-2 gap-2.5 mt-2">
                {[...remainingRecommendations, ...otherOk].map((rec) => {
                  const p = rec.pants;
                  const isTodayChosen =
                    todayRecord?.shirtId === selectedShirt.id && todayRecord?.pantsId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border flex flex-col justify-between ${
                        isTodayChosen
                          ? 'bg-slate-800/95 border-emerald-500/80 ring-1 ring-emerald-500/30'
                          : 'bg-slate-800/80 border-slate-700/60'
                      }`}
                    >
                      <div
                        onClick={() => setZoomItemPair({ shirt: selectedShirt, pants: p })}
                        className="aspect-[3/4] w-full rounded-xl overflow-hidden bg-slate-950 mb-2 border border-slate-700/40 cursor-pointer"
                        title="タップして拡大プレビュー"
                      >
                        <ItemImage item={p} className="w-full h-full p-1" />
                      </div>
                      <div className="min-w-0">
                        {rec.isYesterdayWorn && (
                          <span className="text-[9px] text-rose-300 bg-rose-950 px-1 py-0.5 rounded block mb-1 truncate">
                            ⚠️ 昨日着用（冷却中）
                          </span>
                        )}
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <div className="text-xs font-bold text-white truncate">{p.name}</div>
                          {p.color && (
                            <span className="text-[9px] text-slate-300 flex-shrink-0">
                              🎨 {p.color}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">{p.notes}</div>
                      </div>
                      <div className="flex gap-1.5 mt-2.5">
                        <button
                          onClick={() => handleSelectWear(p)}
                          className={`flex-1 min-h-[44px] py-2 px-2 rounded-lg text-xs font-bold text-white transition-colors flex items-center justify-center ${
                            isTodayChosen
                              ? 'bg-emerald-600'
                              : 'bg-slate-700 hover:bg-blue-600'
                          }`}
                        >
                          {isTodayChosen ? '着用中' : '着る'}
                        </button>
                        <button
                          onClick={() => handleRegisterWifeNg(p)}
                          className="min-h-[44px] min-w-[44px] py-2 px-2.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                          title="🚨 奥様NGに登録する（候補から除外）"
                        >
                          <span>🚨 奥様NGに登録</span>
                        </button>
                      </div>
                      {isTodayChosen && renderTodayOuterwearShortcut()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 5. NG Accordion */}
        <div className="pt-2">
          <button
            onClick={() => setShowNgAccordion(!showNgAccordion)}
            className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-rose-900/40 text-xs font-semibold text-rose-300 flex items-center justify-between transition-colors"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              <span>🚫 このトップスのNGパンツ（{ngList.length}本）</span>
              {isSelectedPantsInNg && (
                <span className="text-[10px] bg-emerald-950/90 text-emerald-300 border border-emerald-700/60 px-1.5 py-0.5 rounded font-bold">
                  本日着用中あり
                </span>
              )}
            </div>
            {showNgAccordion ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showNgAccordion && (
            <div className="space-y-2 mt-2">
              {ngList.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-400 bg-slate-900/60 rounded-xl">
                  このトップスにはNGパンツはありません。すべてのパンツと合わせられます。
                </div>
              ) : (
                ngList.map(({ pants: p, reason, isWifeNg }) => {
                  const isTodayChosen =
                    todayRecord?.shirtId === selectedShirt.id && todayRecord?.pantsId === p.id;
                  const isYesterdayWorn = yesterdayWornPantsIds.has(p.id);

                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border transition-all space-y-2.5 ${
                        isTodayChosen
                          ? 'bg-slate-900/95 border-emerald-500/80 ring-1 ring-emerald-500/30'
                          : 'bg-slate-900/90 border-rose-900/40'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {/* Photo thumbnail with pair zoom preview (tap to preview & wear) */}
                        <button
                          type="button"
                          onClick={() => setZoomItemPair({ shirt: selectedShirt, pants: p })}
                          className="w-12 h-16 rounded-lg overflow-hidden bg-slate-950 border border-slate-800 flex-shrink-0 cursor-pointer group relative"
                          title="タップして上下拡大プレビュー・着用"
                        >
                          <ItemImage
                            item={p}
                            showBadge={false}
                            className="w-full h-full"
                            imgClassName="object-contain transition-transform group-hover:scale-105"
                          />
                          <div className="absolute bottom-1 right-1 p-0.5 rounded bg-slate-900/80 text-slate-400">
                            <Maximize2 className="w-2.5 h-2.5" />
                          </div>
                        </button>

                        {/* Info area: ID, name, NG badge, cooling badge, color, today wear badge, reason */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold text-slate-400">{p.id}</span>
                            <span className="text-xs font-bold text-slate-200 truncate">{p.name}</span>
                            {isWifeNg ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-900/80 text-rose-200 border border-rose-700/60">
                                🚨 奥様NG
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-950/90 text-rose-300 border border-rose-800/60">
                                × 絶対NG
                              </span>
                            )}
                            {isTodayChosen && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-950/90 text-emerald-300 border border-emerald-700/60 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                本日着用中
                              </span>
                            )}
                            {isYesterdayWorn && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-950/70 text-rose-300 border border-rose-800/70">
                                ⚠️ 昨日着用（冷却中）
                              </span>
                            )}
                            {p.color && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                                🎨 {p.color}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-rose-400/95 leading-snug line-clamp-2 mt-1">
                            理由: {reason}
                          </div>
                        </div>
                      </div>

                      {/* アクションボタン（奥様NG解除ボタン） */}
                      {isWifeNg && (
                        <div className="flex items-center justify-end pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleRemoveWifeNg(p)}
                            className="min-h-[44px] min-w-[44px] px-3 py-2 bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/80 rounded-xl transition-colors flex items-center justify-center gap-1 text-xs font-semibold flex-shrink-0 active:scale-[0.98]"
                            title="🚨 奥様NGを解除する"
                          >
                            <Undo2 className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>🚨 奥様NGを解除する</span>
                          </button>
                        </div>
                      )}

                      {isTodayChosen && renderTodayOuterwearShortcut()}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </section>
        </div>
      </div>

      {/* Large Zoom Preview Modal (Side-by-side or 3-garment preview) */}
      {zoomItemPair && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
          <div
            className={`bg-slate-900 border border-slate-700 rounded-3xl w-full p-5 space-y-4 shadow-2xl relative ${
              zoomOuterwear ? 'max-w-lg' : 'max-w-sm'
            }`}
          >
            <button
              onClick={() => {
                setZoomItemPair(null);
                setFullscreenViewer(null);
              }}
              className="absolute top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white rounded-full bg-slate-800 transition-colors"
              title="閉じる"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <h3 className="text-sm font-bold text-white">上下コーディネート詳細</h3>
              <p className="text-[11px] text-slate-400">色の相性とシルエットの確認（写真をタップで全画面拡大）</p>
            </div>

            {/* Side-by-side large photo showcase */}
            <div className={`grid gap-2.5 items-stretch ${zoomOuterwear ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <div className="p-2.5 sm:p-3 bg-slate-800/80 rounded-2xl border border-slate-700 flex flex-col items-center">
                <div className="text-[10px] font-bold text-blue-400 mb-1">{zoomItemPair.shirt.id} (トップス)</div>
                <button
                  type="button"
                  onClick={() =>
                    setFullscreenViewer({
                      items: pairZoomItems,
                      currentItemId: zoomItemPair.shirt.id,
                    })
                  }
                  className="w-full h-36 sm:h-44 rounded-xl overflow-hidden bg-slate-950 mb-2 relative group cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 text-left"
                  title={`${zoomItemPair.shirt.id} ${zoomItemPair.shirt.name} を全画面で拡大`}
                  aria-label={`${zoomItemPair.shirt.id} ${zoomItemPair.shirt.name} を全画面で拡大`}
                >
                  <ItemImage
                    item={zoomItemPair.shirt}
                    className="w-full h-full"
                    imgClassName="object-contain transition-transform group-hover:scale-105"
                  />
                  <div className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-300 backdrop-blur-sm group-hover:text-white transition-colors">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </div>
                </button>
                <div className="text-xs font-bold text-white text-center line-clamp-1">
                  {zoomItemPair.shirt.name}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
                  {zoomItemPair.shirt.color && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                      🎨 {zoomItemPair.shirt.color}
                    </span>
                  )}
                  {formatShirtMeasurements(zoomItemPair.shirt.measurements) && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                      📏 {formatShirtMeasurements(zoomItemPair.shirt.measurements)}
                    </span>
                  )}
                </div>
              </div>

              <div className="p-2.5 sm:p-3 bg-slate-800/80 rounded-2xl border border-slate-700 flex flex-col items-center">
                <div className="text-[10px] font-bold text-emerald-400 mb-1">{zoomItemPair.pants.id} (パンツ)</div>
                <button
                  type="button"
                  onClick={() =>
                    setFullscreenViewer({
                      items: pairZoomItems,
                      currentItemId: zoomItemPair.pants.id,
                    })
                  }
                  className="w-full h-36 sm:h-44 rounded-xl overflow-hidden bg-slate-950 mb-2 relative group cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 text-left"
                  title={`${zoomItemPair.pants.id} ${zoomItemPair.pants.name} を全画面で拡大`}
                  aria-label={`${zoomItemPair.pants.id} ${zoomItemPair.pants.name} を全画面で拡大`}
                >
                  <ItemImage
                    item={zoomItemPair.pants}
                    className="w-full h-full"
                    imgClassName="object-contain transition-transform group-hover:scale-105"
                  />
                  <div className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-300 backdrop-blur-sm group-hover:text-white transition-colors">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </div>
                </button>
                <div className="text-xs font-bold text-white text-center line-clamp-1">
                  {zoomItemPair.pants.name}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
                  {zoomItemPair.pants.color && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                      🎨 {zoomItemPair.pants.color}
                    </span>
                  )}
                  {formatPantsMeasurements(zoomItemPair.pants.measurements) && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                      📏 {formatPantsMeasurements(zoomItemPair.pants.measurements)}
                    </span>
                  )}
                </div>
              </div>

              {zoomOuterwear && (
                <div className="p-2.5 sm:p-3 bg-amber-950/20 rounded-2xl border border-amber-500/50 flex flex-col items-center">
                  <div className="text-[10px] font-bold text-amber-300 mb-1">{zoomOuterwear.id} (羽織り)</div>
                  <button
                    type="button"
                    onClick={() =>
                      setFullscreenViewer({
                        items: pairZoomItems,
                        currentItemId: zoomOuterwear.id,
                      })
                    }
                    className="w-full h-36 sm:h-44 rounded-xl overflow-hidden bg-slate-950 mb-2 relative group cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500 text-left"
                    title={`${zoomOuterwear.id} ${zoomOuterwear.name} を全画面で拡大`}
                    aria-label={`${zoomOuterwear.id} ${zoomOuterwear.name} を全画面で拡大`}
                  >
                    <ItemImage
                      item={zoomOuterwear}
                      className="w-full h-full"
                      imgClassName="object-contain transition-transform group-hover:scale-105"
                    />
                    <div className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-300 backdrop-blur-sm group-hover:text-white transition-colors">
                      <Maximize2 className="w-3.5 h-3.5" />
                    </div>
                  </button>
                  <div className="text-xs font-bold text-amber-100 text-center line-clamp-1">
                    {zoomOuterwear.name}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
                    {zoomOuterwear.color && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-amber-200 bg-slate-900 border border-amber-700/50">
                        🎨 {zoomOuterwear.color}
                      </span>
                    )}
                    {formatShirtMeasurements(zoomOuterwear.measurements) && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                        📏 {formatShirtMeasurements(zoomOuterwear.measurements)}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* NG / Office ineligibility warning */}
            {(() => {
              const ngStatus = isNgPair(zoomItemPair.shirt.id, zoomItemPair.pants.id);
              const isOfficeIneligible = !ngStatus.isNg && scene === 'office' && zoomItemPair.pants.dressScore < 3.0;
              if (!ngStatus.isNg && !isOfficeIneligible) return null;

              return (
                <div
                  className={`p-2.5 rounded-xl border space-y-1 ${
                    ngStatus.isNg
                      ? 'bg-rose-950/50 border-rose-800/60'
                      : 'bg-amber-950/40 border-amber-800/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ngStatus.isNg ? (
                      ngStatus.isWifeNg ? (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-900/80 text-rose-200 border border-rose-700/60">
                          🚨 奥様NG
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-950/90 text-rose-300 border border-rose-800/60">
                          × 絶対NG
                        </span>
                      )
                    ) : (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-950/90 text-amber-300 border border-amber-700/60">
                        🏢 出社対象外
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-[11px] leading-snug ${
                      ngStatus.isNg ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  >
                    理由:{' '}
                    {ngStatus.isNg
                      ? ngStatus.reason || '相性NG'
                      : `ドレス度 ${zoomItemPair.pants.dressScore.toFixed(1)} のためオフィス出社モードの対象外です`}
                  </div>
                </div>
              );
            })()}

            {/* Action button inside modal */}
            <button
              onClick={() => {
                handleSelectWear(zoomItemPair.pants);
                setZoomItemPair(null);
                setFullscreenViewer(null);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/40 flex items-center justify-center gap-1.5 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>この組み合わせを着る</span>
            </button>
          </div>
        </div>
      )}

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
      {todayRecord && todayShirt && todayPants && (
        <OuterwearPickerModal
          isOpen={isOuterwearPickerOpen}
          onClose={() => setIsOuterwearPickerOpen(false)}
          baseShirt={todayShirt}
          basePants={todayPants}
          availableOuterwears={todayAvailableOuterwears}
          selectedOuterwearId={todayRecord.outerwearId}
          yesterdayWornOuterwearIds={yesterdayWornOuterwearIds}
          onSelectOuterwear={handleSelectPickerOuterwear}
        />
      )}
    </div>
  );
};
