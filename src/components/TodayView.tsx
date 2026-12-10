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
import {
  SceneMode,
  ClosetItem,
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
import { GarmentSelectCard } from './GarmentSelectCard';
import { TodayPantsPanel } from './TodayPantsPanel';
import { OutfitDetailModal } from './OutfitDetailModal';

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

  const zoomPairNgStatus = useMemo(
    () => (zoomItemPair ? isNgPair(zoomItemPair.shirt.id, zoomItemPair.pants.id) : null),
    [zoomItemPair, isNgPair]
  );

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

  const renderTopCard = (shirt: ClosetItem, zoomItems: ClosetItem[], muted = false) => (
    <GarmentSelectCard
      key={shirt.id}
      item={shirt}
      isSelected={shirt.id === selectedShirt.id}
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
        <TodayPantsPanel
          selectedShirt={selectedShirt}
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
