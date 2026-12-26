import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Command,
  Copy,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Globe,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  MapPin,
  Megaphone,
  Menu,
  MessageCircle,
  MessageSquare,
  Minus,
  MousePointerClick,
  Package,
  PauseCircle,
  Percent,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store as StoreIcon,
  Trash2,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  CityId,
  DeviceCondition,
  Listing,
  PublicationStatus,
  StoreStaffRole,
  UsedAvailability,
} from '../../types';
import {
  CITIES,
  formatCity,
  formatCondition,
  formatListingTitle,
  formatPublicationStatus,
  formatSdg,
  formatStaffRole,
  formatUsedAvailability,
  formatUsedGrade,
  tText,
} from '../../i18n/translations';
import { usePrototype } from '../../store/PrototypeContext';
import {
  ConfirmDialog,
  LtrValue,
  OfflineBanner,
  PublicationStatusLabel,
  SafeImage,
  TableRowsSkeleton,
  VerificationStatusLabel,
} from '../../components/DesignSystem';
import { CommandItem, QuickCommandModal } from '../../components/QuickCommandModal';
import { ServerConnectionModal } from '../../components/ServerConnectionModal';
import merchantWelcomeHero from '../../assets/images/merchant_welcome_hero.jpg';
import merchantAdsShowcase from '../../assets/images/merchant_ads_showcase.jpg';
import {
  MerchantAuthView,
  MerchantOnboardingFlow,
  MerchantVerificationTracker,
} from './MerchantOnboarding';
import { computeUsdRatePriceUpdates } from '../../utils/marketplaceHelpers';

const MerchantListingWizard = lazy(() =>
  import('./MerchantListingWizard').then((m) => ({ default: m.MerchantListingWizard }))
);
const MerchantInboxPanel = lazy(() =>
  import('./MerchantInboxPanel').then((m) => ({ default: m.MerchantInboxPanel }))
);
const MerchantListingEditModal = lazy(() =>
  import('./MerchantListingEditModal').then((m) => ({ default: m.MerchantListingEditModal }))
);
const MerchantAdRequestModal = lazy(() =>
  import('./MerchantAdRequestModal').then((m) => ({ default: m.MerchantAdRequestModal }))
);
const MerchantPriceListModal = lazy(() =>
  import('./MerchantPriceListModal').then((m) => ({ default: m.MerchantPriceListModal }))
);

const RealStoreMapPicker = lazy(() =>
  import('../../components/RealStoreMapPicker').then((m) => ({ default: m.RealStoreMapPicker }))
);

type MerchantSection =
  | 'dashboard'
  | 'inventory'
  | 'inbox'
  | 'ads'
  | 'create_listing'
  | 'verification'
  | 'onboarding'
  | 'settings'
  | 'auth';

type InventorySortMode = 'newest' | 'price_asc' | 'price_desc' | 'stock_asc' | 'views_desc';

export function MerchantPortal() {
  const {
    lang,
    setLang,
    listings,
    session,
    me,
    logoutSession,
    activeMerchantStore,
    activeMerchantRoleView,
    merchantSponsoredAds,
    updateListingQuick,
    archiveListing,
    toggleListingStatus,
    refreshMerchantData,
    refreshPublicData,
    fixAndRepublishListing,
    updateStoreProfile,
    requestStoreReverification,
    addStoreStaff,
    removeStoreStaff,
    setPortal,
    setCustomerDeepLinkListingId,
    pushToast,
    messagesUnreadCount,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    openMessagesRequest,
    clearOpenMessagesRequest,
  } = usePrototype();

  const [section, setSection] = useState<MerchantSection>(() =>
    !session.authenticated ? 'auth' : !session.merchant ? 'onboarding' : 'dashboard'
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Inventory Filters & Sorting
  const [invSearch, setInvSearch] = useState('');
  const [invCondition, setInvCondition] = useState<'all' | DeviceCondition>('all');
  const [invStatus, setInvStatus] = useState<'all' | PublicationStatus>('all');
  const [invStockFilter, setInvStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [invSort, setInvSort] = useState<InventorySortMode>('newest');
  const [inlineStockBusyId, setInlineStockBusyId] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [manualCoordsOpen, setManualCoordsOpen] = useState(false);

  // Quick Price & Stock Modal
  const [quickEditListing, setQuickEditListing] = useState<Listing | null>(null);
  const [qePrice, setQePrice] = useState('');
  const [qeUsdPrice, setQeUsdPrice] = useState('');
  const [qeTradeIn, setQeTradeIn] = useState(false);
  const [qeStock, setQeStock] = useState('');
  const [qeUsedAv, setQeUsedAv] = useState<UsedAvailability>('available');
  const [qeState, setQeState] = useState<'idle' | 'saving' | 'conflict' | 'uncertain' | 'failed'>('idle');
  const [listingToArchive, setListingToArchive] = useState<Listing | null>(null);

  // Bulk Price Adjustment Modal
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<'percent' | 'usd_rate'>('percent');
  const [bulkPercent, setBulkPercent] = useState('5');
  const [bulkUsdRate, setBulkUsdRate] = useState('2700');
  const [bulkRoundTo, setBulkRoundTo] = useState('1000');
  const [bulkCondition, setBulkCondition] = useState<'all' | 'new' | 'used'>('all');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Excel Import ref
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [excelImporting, setExcelImporting] = useState(false);

  // Printable Store QR Code Poster Modal
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [priceListOpen, setPriceListOpen] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);

  // Full Edit Modal, Duplicate Busy, Status Toggle Busy, Ad Request Modal, Inbox Unread, Quick USD Rate Updater
  const [fullEditListing, setFullEditListing] = useState<Listing | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [togglingStatusId, setTogglingStatusId] = useState<string | null>(null);
  const [adRequestOpen, setAdRequestOpen] = useState(false);
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [pendingInboxThreadKey, setPendingInboxThreadKey] = useState<string | null>(null);
  const [quickUsdRate, setQuickUsdRate] = useState<string>('2700');
  const [quickUsdBusy, setQuickUsdBusy] = useState(false);
  const [qrSharedDone, setQrSharedDone] = useState(false);

  // Protected verified identity re-verification modal state
  const [reverifyOpen, setReverifyOpen] = useState(false);
  const [reverifyNote, setReverifyNote] = useState('');

  // Settings & Staff State
  const hydratedStoreIdRef = useRef<string | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [sCity, setSCity] = useState<CityId>(activeMerchantStore.city);
  const [sAddressAr, setSAddressAr] = useState(activeMerchantStore.address.ar);
  const [sHoursAr, setSHoursAr] = useState(activeMerchantStore.openingHours.ar);
  const [sPhone, setSPhone] = useState(activeMerchantStore.phone);
  const [sWhatsapp, setSWhatsapp] = useState(activeMerchantStore.whatsapp);
  const [sDescAr, setSDescAr] = useState(activeMerchantStore.description.ar);
  const [sLat, setSLat] = useState<string>(activeMerchantStore.latitude != null ? String(activeMerchantStore.latitude) : '');
  const [sLng, setSLng] = useState<string>(activeMerchantStore.longitude != null ? String(activeMerchantStore.longitude) : '');
  const [sAcceptsTradeIn, setSAcceptsTradeIn] = useState<boolean>(Boolean(activeMerchantStore.acceptsTradeIn));

  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<StoreStaffRole>('clerk');
  const [staffToRemove, setStaffToRemove] = useState<string | null>(null);

  React.useEffect(() => {
    if (!session.authenticated) {
      setSection('auth');
    } else if (!session.merchant && section === 'dashboard') {
      setSection('onboarding');
    } else if (section === 'auth') {
      setSection(session.merchant ? 'dashboard' : 'onboarding');
    }
  }, [session.authenticated, session.merchant, section]);

  const inboxUnread = messagesUnreadCount;

  React.useEffect(() => {
    if (!openMessagesRequest) return;
    setSection('inbox');
    if (openMessagesRequest.threadKey) {
      setPendingInboxThreadKey(openMessagesRequest.threadKey);
    }
    setNotifPopoverOpen(false);
    clearOpenMessagesRequest();
  }, [openMessagesRequest, clearOpenMessagesRequest]);

  React.useEffect(() => {
    const storeChanged = hydratedStoreIdRef.current !== activeMerchantStore.id;
    if (!storeChanged && settingsDirty) return;
    hydratedStoreIdRef.current = activeMerchantStore.id;
    setSCity(activeMerchantStore.city);
    setSAddressAr(activeMerchantStore.address.ar);
    setSHoursAr(activeMerchantStore.openingHours.ar);
    setSPhone(activeMerchantStore.phone);
    setSWhatsapp(activeMerchantStore.whatsapp);
    setSDescAr(activeMerchantStore.description.ar);
    setSLat(activeMerchantStore.latitude != null ? String(activeMerchantStore.latitude) : '');
    setSLng(activeMerchantStore.longitude != null ? String(activeMerchantStore.longitude) : '');
    setSAcceptsTradeIn(Boolean(activeMerchantStore.acceptsTradeIn));
    setSettingsDirty(false);
  }, [
    activeMerchantStore.id,
    activeMerchantStore.city,
    activeMerchantStore.address.ar,
    activeMerchantStore.openingHours.ar,
    activeMerchantStore.phone,
    activeMerchantStore.whatsapp,
    activeMerchantStore.description.ar,
    activeMerchantStore.latitude,
    activeMerchantStore.longitude,
    activeMerchantStore.acceptsTradeIn,
    settingsDirty,
  ]);

  const storeListings = useMemo(
    () => listings.filter((l) => l.storeId === activeMerchantStore.id),
    [listings, activeMerchantStore.id]
  );

  const activePublishedCount = storeListings.filter((l) => l.publicationStatus === 'published').length;
  const pausedListingsCount = storeListings.filter((l) => l.publicationStatus === 'paused').length;
  const activeAdsCount = merchantSponsoredAds.filter((a) => a.status === 'active').length;
  const outOfStockListings = storeListings.filter(
    (l) =>
      (l.condition === 'new' && (l.stockQty ?? 0) === 0) ||
      (l.condition === 'used' && l.usedAvailability === 'sold')
  );
  const needsAttentionCount = storeListings.filter(
    (l) => l.publicationStatus === 'needs_correction' || l.publicationStatus === 'flagged'
  ).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    const list = storeListings.filter((l) => {
      if (invCondition !== 'all' && l.condition !== invCondition) return false;
      if (invStatus === ('needs_attention' as any)) {
        if (l.publicationStatus !== 'flagged' && l.publicationStatus !== 'needs_correction') return false;
      } else if (invStatus !== 'all' && l.publicationStatus !== invStatus) {
        return false;
      }
      if (invStockFilter === 'out_of_stock') {
        const isOut =
          (l.condition === 'new' && (l.stockQty ?? 0) === 0) ||
          (l.condition === 'used' && l.usedAvailability === 'sold');
        if (!isOut) return false;
      }
      if (invStockFilter === 'in_stock') {
        const isIn =
          (l.condition === 'new' && (l.stockQty ?? 0) > 0) ||
          (l.condition === 'used' && l.usedAvailability === 'available');
        if (!isIn) return false;
      }
      if (q) {
        return (
          l.model.toLowerCase().includes(q) ||
          l.arabicBrandPrefix.toLowerCase().includes(q) ||
          (l.usedUnitCode ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    const sorted = [...list];
    if (invSort === 'price_asc') sorted.sort((a, b) => a.priceSdg - b.priceSdg);
    else if (invSort === 'price_desc') sorted.sort((a, b) => b.priceSdg - a.priceSdg);
    else if (invSort === 'stock_asc') {
      sorted.sort((a, b) => {
        const sa = a.condition === 'new' ? a.stockQty ?? 0 : a.usedAvailability === 'available' ? 1 : 0;
        const sb = b.condition === 'new' ? b.stockQty ?? 0 : b.usedAvailability === 'available' ? 1 : 0;
        return sa - sb;
      });
    } else if (invSort === 'views_desc') {
      sorted.sort((a, b) => (b.viewsCount ?? 0) - (a.viewsCount ?? 0));
    }
    return sorted;
  }, [storeListings, invSearch, invCondition, invStatus, invStockFilter, invSort]);

  const handleInlineStockStep = async (item: Listing, delta: number) => {
    if (item.condition !== 'new' || inlineStockBusyId === item.id) return;
    const nextQty = Math.max(0, (item.stockQty ?? 0) + delta);
    if (nextQty === (item.stockQty ?? 0)) return;
    setInlineStockBusyId(item.id);
    try {
      await updateListingQuick(
        item.id,
        { priceSdg: item.priceSdg, stockQty: nextQty },
        { ar: me?.name || activeMerchantStore.name.ar, en: me?.name || activeMerchantStore.name.en }
      );
    } finally {
      setInlineStockBusyId(null);
    }
  };

  const openQuickEdit = (item: Listing) => {
    setQuickEditListing(item);
    setQePrice(String(item.priceSdg));
    setQeUsdPrice(item.usdPrice != null ? String(item.usdPrice) : '');
    setQeTradeIn(Boolean(item.acceptsTradeIn));
    setQeStock(String(item.stockQty ?? 1));
    setQeUsedAv(item.usedAvailability ?? 'available');
    setQeState('idle');
  };

  const commitQuickEdit = async () => {
    if (!quickEditListing) return;
    setQeState('saving');
    try {
      const usdVal = qeUsdPrice.trim() ? Number(qeUsdPrice) : null;
      const tradeInChanged = qeTradeIn !== Boolean(quickEditListing.acceptsTradeIn);
      const usdChanged = usdVal !== (quickEditListing.usdPrice ?? null);
      await updateListingQuick(
        quickEditListing.id,
        {
          priceSdg: Number(qePrice) || quickEditListing.priceSdg,
          stockQty: quickEditListing.condition === 'new' ? Math.max(0, Number(qeStock) || 0) : undefined,
          usedAvailability: quickEditListing.condition === 'used' ? qeUsedAv : undefined,
          ...(tradeInChanged ? { acceptsTradeIn: qeTradeIn } : {}),
          ...(usdChanged ? { usdPrice: usdVal != null && usdVal > 0 ? usdVal : null } : {}),
        },
        { ar: me?.name || activeMerchantStore.name.ar, en: me?.name || activeMerchantStore.name.en }
      );
      setQuickEditListing(null);
      setQeState('idle');
    } catch (err: any) {
      if (err?.status === 409) {
        setQeState('conflict');
      } else {
        setQeState('failed');
      }
    }
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = storeListings.map((l) => ({
      listing_id: Number(l.id),
      brand: l.brand,
      model: l.model,
      storage_gb: l.storageGb,
      ram_gb: l.ramGb ?? 8,
      color: l.color.en || l.color.ar,
      condition: l.condition,
      price_sdg: l.priceSdg,
      usd_price: l.usdPrice ?? '',
      stock_qty: l.condition === 'new' ? l.stockQty ?? 0 : l.usedAvailability === 'available' ? 1 : 0,
      accepts_trade_in: l.acceptsTradeIn ? 'yes' : 'no',
      status: l.publicationStatus,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
    const safeName = (activeMerchantStore.name.en || activeMerchantStore.name.ar || 'store')
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
      .slice(0, 32);
    XLSX.writeFile(wb, `sudan-phones-${safeName}-inventory.xlsx`);
    pushToast('success', {
      ar: `تم تصدير ${rows.length} إعلان إلى ملف Excel بنجاح.`,
      en: `Exported ${rows.length} listings to Excel (.xlsx).`,
    });
  };

  const handleImportExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExcelImporting(true);
    try {
      const [buf, XLSX] = await Promise.all([file.arrayBuffer(), import('xlsx')]);
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet);
      const payloadRows = rawRows
        .filter((r) => r.listing_id != null && Number(r.listing_id) > 0)
        .map((r) => {
          const item: {
            listing_id: number;
            price?: number;
            quantity?: number;
            usd_price?: number | null;
            accepts_trade_in?: boolean;
          } = { listing_id: Number(r.listing_id) };
          const p = r.price_sdg ?? r.price;
          if (p !== undefined && p !== '' && !Number.isNaN(Number(p))) item.price = Number(p);
          const q = r.stock_qty ?? r.quantity;
          if (q !== undefined && q !== '' && !Number.isNaN(Number(q))) item.quantity = Number(q);
          if (r.usd_price !== undefined && r.usd_price !== '' && !Number.isNaN(Number(r.usd_price))) {
            item.usd_price = Number(r.usd_price);
          }
          if (r.accepts_trade_in !== undefined && r.accepts_trade_in !== '') {
            const v = String(r.accepts_trade_in).toLowerCase().trim();
            item.accepts_trade_in = v === 'true' || v === 'yes' || v === '1' || v === 'نعم';
          }
          return item;
        });
      if (payloadRows.length === 0) {
        pushToast('warning', {
          ar: 'لم يتم العثور على صفوف صالحة تحتوي على عمود listing_id. قم بتصدير ملف المخزون أولاً كقالب.',
          en: 'No valid rows with listing_id found. Export your inventory first to get the exact template.',
        });
        return;
      }
      const res = await api.bulkImportListings(payloadRows);
      await Promise.all([refreshMerchantData(), refreshPublicData()]);
      pushToast('success', {
        ar: `تم تحديث ${res.data.updated_count} إعلان من ملف Excel (تم تخطي ${res.data.skipped_count}).`,
        en: `Updated ${res.data.updated_count} listings from Excel (${res.data.skipped_count} skipped).`,
      });
    } catch (err: any) {
      pushToast('error', {
        ar: err?.message || 'فشل استيراد ملف Excel.',
        en: err?.message || 'Failed to import Excel file.',
      });
    } finally {
      setExcelImporting(false);
    }
  };

  const handleBulkPriceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkBusy(true);
    try {
      const payload =
        bulkMode === 'percent'
          ? {
              mode: 'percent' as const,
              percent: Number(bulkPercent),
              round_to: Number(bulkRoundTo) || 1000,
              condition: bulkCondition,
            }
          : {
              mode: 'usd_rate' as const,
              usd_rate: Number(bulkUsdRate),
              round_to: Number(bulkRoundTo) || 1000,
              condition: bulkCondition,
            };
      const res = await api.bulkUpdatePrices(payload);
      await Promise.all([refreshMerchantData(), refreshPublicData()]);
      setBulkPriceOpen(false);
      pushToast('success', {
        ar: `تم تحديث أسعار ${res.data.updated_count} إعلان دفعة واحدة.`,
        en: `Bulk-updated prices for ${res.data.updated_count} listings.`,
      });
    } catch (err: any) {
      pushToast('error', {
        ar: err?.message || 'فشل التحديث الجماعي للأسعار.',
        en: err?.message || 'Bulk price update failed.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const publicOrigin =
    (import.meta.env.VITE_PUBLIC_WEB_URL as string | undefined)?.replace(/\/$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://mobiely.sd');
  const storePublicUrl = `${publicOrigin}/?store=${activeMerchantStore.id}`;

  const handleCopyStoreUrl = async () => {
    try {
      await navigator.clipboard.writeText(storePublicUrl);
      pushToast('success', {
        ar: 'تم نسخ رابط متجرك بنجاح.',
        en: 'Store link copied to clipboard.',
      });
    } catch {
      pushToast('info', { ar: storePublicUrl, en: storePublicUrl });
    }
  };

  const openQrPoster = async () => {
    try {
      const url = await QRCode.toDataURL(storePublicUrl, {
        width: 320,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      setQrDataUrl(url);
      setQrSharedDone(true);
      setQrModalOpen(true);
    } catch {
      pushToast('error', { ar: 'تعذر توليد رمز QR.', en: 'Failed to generate QR code.' });
    }
  };

  const handleDuplicateListing = async (item: Listing) => {
    setDuplicatingId(item.id);
    try {
      await api.duplicateListing(item.id);
      await Promise.all([refreshMerchantData(), refreshPublicData()]);
      pushToast('success', {
        ar: `تم نسخ "${item.model}" بنجاح — يمكنك تعديل السعة أو اللون الآن.`,
        en: `Duplicated "${item.model}" — you can now edit its storage or color.`,
      });
    } catch (err: any) {
      pushToast('error', {
        ar: err?.message || 'تعذر نسخ الإعلان.',
        en: err?.message || 'Could not duplicate listing.',
      });
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleShareListingWhatsApp = (item: Listing) => {
    const storeName = tText(activeMerchantStore.name, lang);
    const listingLink = `${storePublicUrl}&listing=${encodeURIComponent(item.id)}`;
    const priceLabel = formatSdg(item.priceSdg, lang);
    const condLabel =
      item.condition === 'new'
        ? lang === 'ar'
          ? item.sealedBox
            ? 'جديد (مغلف)'
            : 'جديد'
          : item.sealedBox
            ? 'New (Sealed)'
            : 'New'
        : lang === 'ar'
          ? `مستعمل${item.batteryHealthPct ? ` · بطارية ${item.batteryHealthPct}%` : ''}`
          : `Used${item.batteryHealthPct ? ` · Battery ${item.batteryHealthPct}%` : ''}`;
    const specs = `${item.storageGb >= 1024 ? `${item.storageGb / 1024}TB` : `${item.storageGb}GB`}${item.ramGb ? ` / ${item.ramGb}GB RAM` : ''}`;
    const extras: string[] = [];
    if (item.warrantyMonths && item.warrantyMonths > 0) {
      extras.push(lang === 'ar' ? `ضمان ${item.warrantyMonths} شهر` : `${item.warrantyMonths}m warranty`);
    }
    if (item.acceptsTradeIn) {
      extras.push(lang === 'ar' ? 'يقبل الاستبدال' : 'Trade-in accepted');
    }
    const lines =
      lang === 'ar'
        ? [
            `📱 *${item.brand} ${item.model}*`,
            `💾 ${specs} · ${condLabel}`,
            `💰 السعر: *${priceLabel}*`,
            ...(extras.length ? [`✅ ${extras.join(' · ')}`] : []),
            `🏪 متوفر الآن لدى *${storeName}*`,
            `🔗 ${listingLink}`,
          ]
        : [
            `📱 *${item.brand} ${item.model}*`,
            `💾 ${specs} · ${condLabel}`,
            `💰 Price: *${priceLabel}*`,
            ...(extras.length ? [`✅ ${extras.join(' · ')}`] : []),
            `🏪 Available now at *${storeName}*`,
            `🔗 ${listingLink}`,
          ];
    const message = lines.join('\n');
    const waUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(message).catch(() => {});
    }
    pushToast('success', {
      ar: 'تم تجهيز رسالة العرض على واتساب ونسخها للحافظة.',
      en: 'WhatsApp product pitch opened and copied to clipboard.',
    });
  };

  const handleToggleListingStatus = async (item: Listing) => {
    if (item.publicationStatus !== 'published' && item.publicationStatus !== 'paused') return;
    const nextStatus = item.publicationStatus === 'paused' ? 'published' : 'paused';
    setTogglingStatusId(item.id);
    try {
      await toggleListingStatus(item.id, nextStatus);
    } catch (err: any) {
      pushToast('error', {
        ar: err?.message || 'تعذر تحديث حالة الإعلان.',
        en: err?.message || 'Could not update listing status.',
      });
    } finally {
      setTogglingStatusId(null);
    }
  };

  const renderStatusToggleButton = (item: Listing, iconOnly: boolean) => {
    if (item.publicationStatus !== 'published' && item.publicationStatus !== 'paused') return null;
    const isPaused = item.publicationStatus === 'paused';
    const label = isPaused
      ? lang === 'ar'
        ? 'إعادة النشر'
        : 'Repost'
      : lang === 'ar'
        ? 'إيقاف مؤقت'
        : 'Pause';
    const Icon = isPaused ? PlayCircle : PauseCircle;
    return (
      <button
        type="button"
        disabled={togglingStatusId === item.id}
        onClick={() => handleToggleListingStatus(item)}
        title={label}
        aria-label={label}
        className={`${
          iconOnly ? 'h-8 w-8 inline-flex items-center justify-center' : 'h-8 px-2.5 inline-flex items-center gap-1 text-xs font-semibold'
        } rounded-lg border disabled:opacity-45 ${
          isPaused
            ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
            : 'border-amber-200 text-amber-700 hover:bg-amber-50'
        }`}
      >
        <Icon className="w-3.5 h-3.5" />
        {!iconOnly && <span>{label}</span>}
      </button>
    );
  };

  const usdRatePreview = useMemo(() => {
    const r = Number(quickUsdRate);
    if (!r || r <= 0) return [];
    return computeUsdRatePriceUpdates(storeListings, r, 1000);
  }, [storeListings, quickUsdRate]);

  const handleApplyQuickUsdRate = async () => {
    const r = Number(quickUsdRate);
    if (!r || r <= 0 || usdRatePreview.length === 0) return;
    setQuickUsdBusy(true);
    try {
      const res = await api.bulkUpdatePrices({
        mode: 'usd_rate',
        usd_rate: r,
        round_to: 1000,
        condition: 'all',
      });
      await Promise.all([refreshMerchantData(), refreshPublicData()]);
      pushToast('success', {
        ar: `تم تحديث أسعار ${res.data.updated_count} هاتف تلقائياً حسب سعر صرف ${r.toLocaleString('en-US')} ج.س/$.`,
        en: `Updated ${res.data.updated_count} phones automatically at ${r.toLocaleString('en-US')} SDG/USD.`,
      });
    } catch (err: any) {
      pushToast('error', {
        ar: err?.message || 'فشل تحديث الأسعار بسعر الصرف.',
        en: err?.message || 'Failed to apply USD exchange rate.',
      });
    } finally {
      setQuickUsdBusy(false);
    }
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      pushToast('warning', {
        ar: 'متصفحك لا يدعم تحديد الموقع الجغرافي (GPS). أدخل الإحداثيات يدوياً.',
        en: 'Geolocation is not supported in this browser. Enter coordinates manually.',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSLat(pos.coords.latitude.toFixed(6));
        setSLng(pos.coords.longitude.toFixed(6));
        setSettingsDirty(true);
        pushToast('success', {
          ar: 'تم التقاط موقع المتجر بنجاح. اضغط "حفظ التغييرات" لتثبيته.',
          en: 'Store GPS coordinates captured. Click Save Settings to persist.',
        });
      },
      () => {
        pushToast('error', {
          ar: 'تعذر الوصول للموقع الجغرافي. تأكد من منح إذن الموقع أو أدخل الإحداثيات يدوياً.',
          en: 'Could not read GPS location. Allow location permission or enter coordinates manually.',
        });
      }
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sAddressAr.trim() || sPhone.replace(/\D/g, '').length < 9) {
      pushToast('error', {
        ar: 'يرجى التحقق من العنوان ورقم الهاتف قبل الحفظ.',
        en: 'Please verify store address and phone number before saving.',
      });
      return;
    }
    const ok = await updateStoreProfile(activeMerchantStore.id, {
      city: activeMerchantStore.verificationStatus === 'verified' ? activeMerchantStore.city : sCity,
      address: { ar: sAddressAr.trim(), en: sAddressAr.trim() },
      openingHours: { ar: sHoursAr.trim(), en: sHoursAr.trim() },
      phone: sPhone.trim(),
      whatsapp: sWhatsapp.trim(),
      description: { ar: sDescAr.trim(), en: sDescAr.trim() },
      latitude: sLat.trim() ? Number(sLat) : null,
      longitude: sLng.trim() ? Number(sLng) : null,
      acceptsTradeIn: sAcceptsTradeIn,
    });
    if (ok) setSettingsDirty(false);
  };

  const handleAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim()) return;
    addStoreStaff(activeMerchantStore.id, {
      name: { ar: newStaffName.trim(), en: newStaffName.trim() },
      phone: newStaffPhone.trim(),
      role: newStaffRole,
    });
    setNewStaffName('');
    setNewStaffPhone('');
    setAddStaffOpen(false);
  };

  const navGroups: Array<{
    labelAr: string;
    labelEn: string;
    items: {
      id: MerchantSection;
      ar: string;
      en: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      highlightBadge?: boolean;
      amberDot?: boolean;
    }[];
  }> = [
    {
      labelAr: 'العمليات اليومية',
      labelEn: 'Daily Operations',
      items: [
        { id: 'dashboard', ar: 'لوحة المتجر', en: 'Dashboard', icon: LayoutDashboard },
        {
          id: 'inventory',
          ar: 'المخزون والإعلانات',
          en: 'Inventory',
          icon: Package,
          badge: storeListings.length,
          amberDot: outOfStockListings.length > 0 || needsAttentionCount > 0,
        },
        {
          id: 'inbox',
          ar: 'رسائل العملاء',
          en: 'Customer Inbox',
          icon: MessageSquare,
          badge: inboxUnread > 0 ? inboxUnread : undefined,
          highlightBadge: inboxUnread > 0,
        },
        { id: 'create_listing', ar: 'إضافة هاتف', en: 'Add Phone', icon: Plus },
      ],
    },
    {
      labelAr: 'النمو والترويج',
      labelEn: 'Growth & Ads',
      items: [
        {
          id: 'ads',
          ar: 'الحملات المموّلة',
          en: 'Sponsored Ads',
          icon: Megaphone,
          badge: activeAdsCount > 0 ? activeAdsCount : undefined,
        },
      ],
    },
    {
      labelAr: 'المتجر والفريق',
      labelEn: 'Store & Team',
      items: [
        {
          id: 'verification',
          ar: activeMerchantStore.verificationStatus === 'verified' ? 'التوثيق والهوية' : 'توثيق المتجر',
          en: activeMerchantStore.verificationStatus === 'verified' ? 'Verification & Identity' : 'Store Verification',
          icon: ShieldCheck,
          amberDot: activeMerchantStore.verificationStatus !== 'verified',
        },
        { id: 'settings', ar: 'الإعدادات والفريق', en: 'Settings & Staff', icon: Settings },
      ],
    },
  ];

  const commandItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: 'act-add-phone',
        group: { ar: 'إجراءات سريعة', en: 'Quick Actions' },
        title: { ar: 'إضافة هاتف جديد أو مستعمل', en: 'Add New or Used Phone' },
        subtitle: { ar: 'معالج نشر هاتف جديد للمتجر', en: 'Launch the listing creation wizard' },
        keywords: 'add listing create new phone إضافة هاتف جديد مستعمل',
        icon: <Plus className="w-4 h-4" />,
        onSelect: () => setSection('create_listing'),
      },
      {
        id: 'act-bulk-price',
        group: { ar: 'إجراءات سريعة', en: 'Quick Actions' },
        title: { ar: 'تعديل جماعي للأسعار (نسبة % أو سعر الدولار)', en: 'Bulk Price Adjust (% or USD Rate)' },
        subtitle: { ar: 'تحديث أسعار جميع الهواتف دفعة واحدة', en: 'Update all listings by percentage or SDG/USD rate' },
        keywords: 'bulk price usd dollar exchange rate سعر الصرف دولار تعديل جماعي',
        icon: <Percent className="w-4 h-4" />,
        onSelect: () => setBulkPriceOpen(true),
      },
      {
        id: 'act-qr',
        group: { ar: 'إجراءات سريعة', en: 'Quick Actions' },
        title: { ar: 'ملصق QR ورابط المتجر', en: 'Printable Store QR Poster & Link' },
        subtitle: { ar: 'طباعة أو مشاركة رابط المتجر المباشر', en: 'Print poster or copy direct store link' },
        keywords: 'qr code poster print share link ملصق باركود رابط',
        icon: <QrCode className="w-4 h-4" />,
        onSelect: () => openQrPoster(),
      },
      {
        id: 'act-request-ad',
        group: { ar: 'إجراءات سريعة', en: 'Quick Actions' },
        title: { ar: 'طلب حملة إعلان مموّل عند فتح التطبيق', en: 'Request Sponsored App-Open Ad' },
        subtitle: { ar: 'ترويج هاتف أو المتجر لجميع المستخدمين', en: 'Promote a listing or store to app visitors' },
        keywords: 'ad campaign sponsor promote إعلان ممول ترويج حملة',
        icon: <Megaphone className="w-4 h-4" />,
        onSelect: () => setAdRequestOpen(true),
      },
      {
        id: 'act-export-excel',
        group: { ar: 'إجراءات سريعة', en: 'Quick Actions' },
        title: { ar: 'تصدير المخزون إلى Excel (.xlsx)', en: 'Export Inventory to Excel (.xlsx)' },
        keywords: 'excel export csv spreadsheet تصدير اكسل',
        icon: <FileSpreadsheet className="w-4 h-4" />,
        onSelect: () => handleExportExcel(),
      },
      {
        id: 'nav-dashboard',
        group: { ar: 'الأقسام', en: 'Sections' },
        title: { ar: 'لوحة المتجر والإحصائيات', en: 'Store Dashboard & Analytics' },
        keywords: 'dashboard home overview stats لوحة الرئيسية احصائيات',
        icon: <LayoutDashboard className="w-4 h-4" />,
        onSelect: () => setSection('dashboard'),
      },
      {
        id: 'nav-inventory',
        group: { ar: 'الأقسام', en: 'Sections' },
        title: { ar: 'المخزون والإعلانات', en: 'Inventory & Listings' },
        badge: String(storeListings.length),
        keywords: 'inventory listings phones stock المخزون الهواتف',
        icon: <Package className="w-4 h-4" />,
        onSelect: () => setSection('inventory'),
      },
      {
        id: 'nav-inbox',
        group: { ar: 'الأقسام', en: 'Sections' },
        title: { ar: 'رسائل العملاء', en: 'Customer Inbox' },
        badge: inboxUnread > 0 ? String(inboxUnread) : undefined,
        keywords: 'inbox messages chat customers رسائل عملاء محادثات',
        icon: <MessageSquare className="w-4 h-4" />,
        onSelect: () => setSection('inbox'),
      },
      {
        id: 'nav-ads',
        group: { ar: 'الأقسام', en: 'Sections' },
        title: { ar: 'الحملات المموّلة ومعدل النقر (CTR)', en: 'Sponsored Ads & CTR Analytics' },
        keywords: 'sponsored ads ctr impressions حملات ممولة',
        icon: <Megaphone className="w-4 h-4" />,
        onSelect: () => setSection('ads'),
      },
      {
        id: 'nav-verification',
        group: { ar: 'الأقسام', en: 'Sections' },
        title: { ar: 'التوثيق وهوية المتجر', en: 'Verification & Store Identity' },
        keywords: 'verification onboarding docs توثيق مستندات',
        icon: <ShieldCheck className="w-4 h-4" />,
        onSelect: () => setSection('verification'),
      },
      {
        id: 'nav-settings',
        group: { ar: 'الأقسام', en: 'Sections' },
        title: { ar: 'إعدادات المتجر، الخريطة، والفريق', en: 'Store Settings, Map Pin & Staff' },
        keywords: 'settings staff map gps phone whatsapp اعدادات فريق خريطة',
        icon: <Settings className="w-4 h-4" />,
        onSelect: () => setSection('settings'),
      },
    ];

    for (const item of storeListings.slice(0, 30)) {
      items.push({
        id: `listing-${item.id}`,
        group: { ar: 'هواتف مخزونك (تحديث سريع)', en: 'Your Inventory (Quick Edit)' },
        title: {
          ar: `${formatListingTitle(item.arabicBrandPrefix, item.model, 'ar')} (${item.storageGb} GB)`,
          en: `${item.model} (${item.storageGb} GB)`,
        },
        subtitle: {
          ar: `${formatSdg(item.priceSdg, 'ar')} · ${formatCondition(item.condition, 'ar')}`,
          en: `${formatSdg(item.priceSdg, 'en')} · ${formatCondition(item.condition, 'en')}`,
        },
        keywords: `${item.brand} ${item.model} ${item.usedUnitCode || ''} ${item.storageGb}`,
        badge: item.condition === 'new' ? `${item.stockQty ?? 0}` : undefined,
        icon: <Edit3 className="w-3.5 h-3.5" />,
        onSelect: () => {
          setSection('inventory');
          openQuickEdit(item);
        },
      });
    }
    return items;
  }, [storeListings, inboxUnread]);

  const isOwner = activeMerchantRoleView === 'owner';

  const SidebarContent = (
    <div className="flex flex-col h-full">
      {/* Store Identity Block */}
      <div className="p-4 border-b border-slate-200 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0F6B5D] text-white flex items-center justify-center shrink-0 shadow-xs">
            <StoreIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              {lang === 'ar' ? 'بوابة التاجر — موبايلي' : 'Mobiely Store Portal'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {tText(activeMerchantStore.name, lang)}
            </p>
          </div>
        </div>
        <VerificationStatusLabel status={activeMerchantStore.verificationStatus} lang={lang} />
      </div>

      {/* Grouped Navigation Links */}
      <nav className="flex-1 p-3 space-y-4 overflow-y-auto thin-scroll">
        {navGroups.map((group) => (
          <div key={group.labelEn} className="space-y-1">
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {lang === 'ar' ? group.labelAr : group.labelEn}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                section === item.id || (item.id === 'verification' && section === 'onboarding');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full h-10 px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-teal-50 text-[#0F6B5D] border border-teal-200/80 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{lang === 'ar' ? item.ar : item.en}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {item.amberDot && (
                      <span className="w-2 h-2 rounded-full bg-amber-500" title={lang === 'ar' ? 'يحتاج متابعة' : 'Needs attention'} />
                    )}
                    {item.badge !== undefined && (
                      <span
                        className={`text-[11px] font-mono-num ${
                          item.highlightBadge
                            ? 'px-1.5 py-0.5 rounded-full bg-rose-600 text-white font-bold'
                            : active
                              ? 'px-1.5 py-0.5 rounded-md bg-teal-100/80 text-[#0F6B5D] font-bold'
                              : 'text-slate-500'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            {group.labelEn === 'Growth & Ads' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setPriceListOpen(true);
                  }}
                  className="w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                >
                  <MessageSquare className="w-4 h-4 shrink-0 text-[#0F6B5D]" />
                  <span className="truncate">{lang === 'ar' ? 'قائمة أسعار واتساب' : 'WhatsApp Price List'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    openQrPoster();
                  }}
                  className="w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                >
                  <QrCode className="w-4 h-4 shrink-0 text-[#0F6B5D]" />
                  <span className="truncate">{lang === 'ar' ? 'ملصق QR المتجر' : 'Store QR Poster'}</span>
                </button>
              </>
            )}
          </div>
        ))}
      </nav>

      {/* Store Scope Summary Footer */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600 space-y-2">
        <div>
          <p className="font-semibold text-slate-800 truncate">{tText(activeMerchantStore.name, lang)}</p>
          <p className="truncate">
            {formatCity(activeMerchantStore.city, lang)} ·{' '}
            {isOwner
              ? lang === 'ar'
                ? 'مالك المتجر'
                : 'Store Owner'
              : lang === 'ar'
                ? 'موظف مبيعات'
                : 'Sales Clerk'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMobileNavOpen(false);
            setServerModalOpen(true);
          }}
          className="w-full h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold transition-colors"
        >
          {lang === 'ar' ? 'إعدادات اتصال الخادم' : 'Server Connection'}
        </button>
        {session.authenticated && (
          <button
            type="button"
            onClick={() => logoutSession()}
            className="w-full h-8 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-700 font-semibold transition-colors"
          >
            {lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#EEF3F0]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-e border-slate-200 flex-col shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-white h-full shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200">
              <span className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'قائمة التاجر' : 'Merchant Menu'}
              </span>
              <button type="button" onClick={() => setMobileNavOpen(false)} className="p-2 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{SidebarContent}</div>
          </div>
          <div className="flex-1 bg-slate-950/40" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        <OfflineBanner />

        {/* Merchant Top Context Bar */}
        <header className="h-14 px-4 lg:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open menu'}
              className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 truncate">
                {tText(activeMerchantStore.name, lang)}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                {formatCity(activeMerchantStore.city, lang)} ·{' '}
                {isOwner
                  ? lang === 'ar'
                    ? 'صلاحية: مالك المتجر'
                    : 'Role: Store Owner'
                  : lang === 'ar'
                    ? 'صلاحية: موظف مبيعات (وصول محدود)'
                    : 'Role: Sales Clerk (Restricted)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden md:inline-flex h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-xs items-center gap-2 transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'انتقال سريع...' : 'Quick jump...'}</span>
              <kbd dir="ltr" className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono-num text-slate-500">
                Ctrl+K
              </kbd>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifPopoverOpen((o) => !o)}
                aria-label={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
                title={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
                className={`relative h-9 w-9 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                  notifPopoverOpen
                    ? 'border-[#0F6B5D] bg-teal-50 text-[#0F6B5D]'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -end-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#0F6B5D] text-white text-[9px] font-bold font-mono-num flex items-center justify-center ring-2 ring-white">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
              {notifPopoverOpen && (
                <div className="absolute end-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-slate-200 shadow-xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      {lang === 'ar' ? 'إشعارات المتجر' : 'Store Notifications'}
                    </span>
                    {unreadNotificationsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllNotificationsRead()}
                        className="text-[11px] font-semibold text-[#0F6B5D] hover:underline"
                      >
                        {lang === 'ar' ? 'قراءة الكل' : 'Mark read'}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        {lang === 'ar' ? 'لا توجد إشعارات جديدة حالياً.' : 'No notifications yet.'}
                      </p>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifPopoverOpen(false);
                            if (n.type === 'new_message' || n.type === 'chat_reply') {
                              setSection('inbox');
                              if (n.threadKey) setPendingInboxThreadKey(n.threadKey);
                            }
                          }}
                          className={`w-full px-3.5 py-2.5 text-start hover:bg-slate-50 transition-colors ${
                            !n.read ? 'bg-teal-50/50' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {lang === 'ar' ? n.titleAr : n.titleEn}
                            </p>
                            {!n.read && (
                              <span className="w-2 h-2 rounded-full bg-[#0F6B5D] shrink-0" />
                            )}
                          </div>
                          {(n.bodyAr || n.bodyEn) && (
                            <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                              {lang === 'ar' ? n.bodyAr : n.bodyEn}
                            </p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setNotifPopoverOpen(false);
                setSection('inbox');
              }}
              aria-label={lang === 'ar' ? 'رسائل العملاء' : 'Customer Messages'}
              title={lang === 'ar' ? 'رسائل العملاء' : 'Customer Messages'}
              className={`relative h-9 w-9 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                section === 'inbox'
                  ? 'border-[#0F6B5D] bg-teal-50 text-[#0F6B5D]'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              {inboxUnread > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#C81E3A] text-white text-[9px] font-bold font-mono-num flex items-center justify-center ring-2 ring-white">
                  {inboxUnread}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPortal('customer')}
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <StoreIcon className="w-3.5 h-3.5 text-[#0F6B5D]" />
              <span className="hidden md:inline">{lang === 'ar' ? 'السوق' : 'Storefront'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('create_listing')}
              className="h-9 px-3.5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">
                {lang === 'ar' ? 'إضافة هاتف' : 'Add Phone'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-8 max-w-6xl w-full mx-auto">
          {section === 'auth' && (
            <MerchantAuthView
              onAuthenticated={(mode) => {
                setSection(mode === 'register' ? 'onboarding' : 'dashboard');
              }}
            />
          )}

          {section === 'onboarding' && (
            <MerchantOnboardingFlow onFinished={() => setSection('verification')} />
          )}

          {section === 'verification' && (
            <MerchantVerificationTracker
              onStartOnboarding={() => setSection('onboarding')}
              onGoToAddListing={() => setSection('create_listing')}
            />
          )}

          {section === 'create_listing' && (
            <Suspense
              fallback={
                <div className="bg-white border border-slate-200 rounded-2xl p-6">
                  <TableRowsSkeleton rows={4} />
                </div>
              }
            >
              <MerchantListingWizard
                onComplete={() => setSection('inventory')}
                onGoToVerification={() => setSection('verification')}
              />
            </Suspense>
          )}

          {section === 'inbox' && (
            <Suspense
              fallback={
                <div className="bg-white border border-slate-200 rounded-2xl p-6">
                  <TableRowsSkeleton rows={4} />
                </div>
              }
            >
              <MerchantInboxPanel
                initialThreadKey={pendingInboxThreadKey}
                onInitialThreadConsumed={() => setPendingInboxThreadKey(null)}
              />
            </Suspense>
          )}

          {/* DEDICATED SPONSORED ADS WORKSPACE */}
          {section === 'ads' && (() => {
            const totalAdViews = merchantSponsoredAds.reduce((sum, a) => sum + a.impressions, 0);
            const totalAdClicks = merchantSponsoredAds.reduce((sum, a) => sum + a.clicks, 0);
            const storeAdCtr =
              totalAdViews > 0 ? ((totalAdClicks / totalAdViews) * 100).toFixed(1) : '0.0';

            return (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Megaphone className="w-5 h-5 text-[#0F6B5D]" />
                      {lang === 'ar' ? 'الحملات الإعلانية المموّلة ومعدل النقر (CTR)' : 'Sponsored Ads & Click-Through Analytics'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'ar'
                        ? 'اعرض هاتفك أو متجرك للمشترين عند فتح تطبيق موبايلي وتابع مرات الظهور والنقرات لحظياً.'
                        : 'Promote your store or top phone on Mobiely app-open and track live impressions, clicks, and CTR.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => refreshMerchantData()}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {lang === 'ar' ? 'تحديث' : 'Refresh'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdRequestOpen(true)}
                      className="h-9 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      {lang === 'ar' ? 'طلب إعلان مموّل جديد' : 'Request Sponsored Ad'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200">
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <Eye className="w-4 h-4 text-slate-400" />
                      {lang === 'ar' ? 'مرات الظهور' : 'Ad Impressions'}
                    </p>
                    <p className="text-2xl font-bold text-slate-900 font-mono-num mt-1">
                      {totalAdViews.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-slate-200">
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <MousePointerClick className="w-4 h-4 text-[#0F6B5D]" />
                      {lang === 'ar' ? 'نقرات العملاء على الإعلان' : 'Ad Clicks'}
                    </p>
                    <p className="text-2xl font-bold text-[#0F6B5D] font-mono-num mt-1">
                      {totalAdClicks.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="bg-teal-50/70 p-4 rounded-2xl border border-teal-200">
                    <p className="text-xs text-teal-900 flex items-center gap-1.5 font-semibold">
                      <TrendingUp className="w-4 h-4 text-[#0F6B5D]" />
                      {lang === 'ar' ? 'متوسط معدل النقر (CTR)' : 'Click-Through Rate'}
                    </p>
                    <p className="text-2xl font-extrabold text-[#0F6B5D] font-mono-num mt-1">
                      {storeAdCtr}%
                    </p>
                  </div>
                </div>

                {merchantSponsoredAds.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                    <div className="relative h-44 sm:h-52 bg-[#EEF3F0] overflow-hidden">
                      <img
                        src={merchantAdsShowcase}
                        alt={lang === 'ar' ? 'الإعلانات المموّلة على موبايلي' : 'Mobiely Sponsored Ads Showcase'}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-950/20 to-transparent flex items-end p-6">
                        <div className="space-y-1 text-white max-w-lg">
                          <h3 className="text-base font-bold">
                            {lang === 'ar' ? 'ضاعف مبيعاتك بحملات موبايلي المموّلة' : 'Boost Store Visits with App-Open Ads'}
                          </h3>
                          <p className="text-xs text-emerald-100/95 leading-relaxed">
                            {lang === 'ar'
                              ? 'اختر هاتفاً من مخزونك أو روّج لمتجرك بالكامل لتظهر صورتك عند فتح تطبيق موبايلي للمشترين في ولايتك أو جميع ولايات السودان.'
                              : 'Promote a featured listing or your storefront on app launch to reach high-intent buyers in your city or nationwide.'}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="p-5 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-slate-600">
                        {lang === 'ar'
                          ? 'ابدأ من 75,000 ج.س لمدة 3 أيام مع إحصائيات مشاهدات ونقرات حية.'
                          : 'Packages start at 75,000 SDG for 3 days with live impression & click tracking.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setAdRequestOpen(true)}
                        className="h-10 px-5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        {lang === 'ar' ? 'ابدأ أول حملة إعلانية' : 'Launch First Campaign'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {merchantSponsoredAds.map((ad) => {
                      const adCtr =
                        ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(1) : '0.0';
                      const linkedListing = ad.listingId
                        ? listings.find((l) => l.id === ad.listingId)
                        : undefined;
                      return (
                        <div
                          key={ad.id}
                          className="p-4 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row gap-4 items-start sm:items-center"
                        >
                          <div className="w-16 h-20 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                            <SafeImage src={ad.imageUrl} alt={tText(ad.title, lang)} aspectClass="w-16 h-20" />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  ad.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : ad.status === 'paused'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {ad.status === 'active'
                                  ? lang === 'ar'
                                    ? 'نشط الآن'
                                    : 'Live Now'
                                  : ad.status === 'paused'
                                    ? lang === 'ar'
                                      ? 'قيد المراجعة / متوقف'
                                      : 'Pending / Paused'
                                    : ad.status}
                              </span>
                              <span className="text-[11px] text-slate-500 font-mono-num" dir="ltr">
                                {ad.startsAt} → {ad.endsAt}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {linkedListing
                                ? formatListingTitle(linkedListing.arabicBrandPrefix, linkedListing.model, lang)
                                : tText(ad.title, lang)}
                            </p>
                            <div className="h-1.5 w-full max-w-xs rounded-full bg-slate-100 overflow-hidden">
                              <div
                                style={{ width: `${Math.min(100, Math.max(4, Number(adCtr) * 3))}%` }}
                                className="h-full rounded-full bg-[#0F6B5D]"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono-num">
                              <span>
                                {ad.impressions.toLocaleString('en-US')} {lang === 'ar' ? 'ظهور' : 'views'}
                              </span>
                              <span>·</span>
                              <span className="font-semibold text-slate-900">
                                {ad.clicks.toLocaleString('en-US')} {lang === 'ar' ? 'نقرة' : 'clicks'}
                              </span>
                            </div>
                          </div>
                          <div className="sm:text-end shrink-0 flex sm:flex-col items-center sm:items-end gap-2">
                            <span className="px-3 py-1 rounded-lg bg-teal-50 border border-teal-200 text-xs font-extrabold text-[#0F6B5D] font-mono-num">
                              {adCtr}% CTR
                            </span>
                            {ad.dailyStats.length > 0 && (
                              <div className="flex items-end gap-1 h-8">
                                {ad.dailyStats.slice(-7).map((d) => {
                                  const maxC = Math.max(...ad.dailyStats.map((x) => x.clicks), 1);
                                  const h = Math.max(4, Math.round((d.clicks / maxC) * 28));
                                  return (
                                    <div
                                      key={d.date}
                                      title={`${d.date}: ${d.clicks} clicks / ${d.impressions} views`}
                                      style={{ height: `${h}px` }}
                                      className="w-2 rounded-t bg-[#0F6B5D]/80"
                                    />
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* M-05: MERCHANT DASHBOARD */}
          {section === 'dashboard' && (
            <div className="space-y-5">
              {/* Verification Gate Notice if not verified */}
              {activeMerchantStore.verificationStatus !== 'verified' && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                    <p className="text-xs font-medium text-amber-950">
                      {lang === 'ar'
                        ? 'هذا المتجر ليس في حالة "موثّق" حالياً — نشر الإعلانات مقفل حتى اكتمال التوثيق.'
                        : 'This store is not yet verified — listing publication is locked until verification completes.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('verification')}
                    className="h-9 px-4 rounded-xl bg-amber-800 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    {lang === 'ar' ? 'مراجعة حالة التوثيق' : 'View Verification Status'}
                  </button>
                </div>
              )}

              {/* Action-Needed Priority Strip (only appears when immediate tasks exist) */}
              {(inboxUnread > 0 || outOfStockListings.length > 0 || needsAttentionCount > 0) && (
                <div className="bg-gradient-to-l from-teal-50/90 to-white border border-teal-200/80 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <Sparkles className="w-4 h-4 text-[#0F6B5D] shrink-0" />
                    <span>{lang === 'ar' ? 'مهام تحتاج متابعتك الآن:' : 'Needs your attention right now:'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {inboxUnread > 0 && (
                      <button
                        type="button"
                        onClick={() => setSection('inbox')}
                        className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {lang === 'ar' ? `${inboxUnread} رسالة غير مقروءة` : `${inboxUnread} unread message(s)`}
                      </button>
                    )}
                    {outOfStockListings.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setInvStockFilter('out_of_stock');
                          setInvStatus('all');
                          setSection('inventory');
                        }}
                        className="h-8 px-3 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {lang === 'ar' ? `${outOfStockListings.length} نفد مخزونه` : `${outOfStockListings.length} out of stock`}
                      </button>
                    )}
                    {needsAttentionCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setInvStatus('flagged');
                          setInvStockFilter('all');
                          setSection('inventory');
                        }}
                        className="h-8 px-3 rounded-lg bg-orange-100 hover:bg-orange-200 text-orange-950 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {lang === 'ar' ? `${needsAttentionCount} يحتاج تصحيح` : `${needsAttentionCount} needs fix`}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {lang === 'ar' ? 'ملخص نشاط المتجر' : 'Store Activity Overview'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {lang === 'ar'
                      ? 'إحصائيات التصفح ونقرات التواصل والمهام السريعة لمتجرك خلال آخر 7 أيام.'
                      : 'Live listing views, buyer leads, and quick actions over the last 7 days.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkPriceOpen(true)}
                    disabled={storeListings.length === 0}
                    className="h-9 px-3.5 rounded-xl border border-teal-200 bg-teal-50/70 hover:bg-teal-50 text-[#0F6B5D] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <Percent className="w-3.5 h-3.5" />
                    {lang === 'ar' ? 'تعديل جماعي للأسعار' : 'Bulk Prices'}
                  </button>
                  <button
                    type="button"
                    onClick={openQrPoster}
                    className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#0F6B5D]" />
                    {lang === 'ar' ? 'ملصق QR' : 'Store QR'}
                  </button>
                </div>
              </div>

              {/* Guided 3-Step Store Launch Checklist (Auto-collapses cleanly when 100% done!) */}
              {(() => {
                const step1Done = activeMerchantStore.verificationStatus === 'verified';
                const step2Done = storeListings.length >= 3;
                const step3Done = qrSharedDone || activeMerchantStore.stats.views7d > 0;
                const doneCount = [step1Done, step2Done, step3Done].filter(Boolean).length;
                const allDone = doneCount === 3;
                if (allDone && !checklistExpanded) {
                  return (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 font-semibold text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        {lang === 'ar'
                          ? 'انطلاقة متجرك مكتملة 100% — المتجر موثّق ومنشور ومرئي للمشترين.'
                          : 'Store setup 100% complete — verified, stocked, and visible to buyers.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setChecklistExpanded(true)}
                        className="text-[11px] font-bold text-emerald-800 hover:underline inline-flex items-center gap-1"
                      >
                        {lang === 'ar' ? 'عرض الخطوات' : 'Show steps'}
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }
                return (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {lang === 'ar' ? 'قائمة انطلاقة متجرك (3 خطوات)' : 'Store Launch Checklist (3 Steps)'}
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          {lang === 'ar'
                            ? `أكملت ${doneCount} من 3 خطوات أساسية لظهور متجرك بقوة للمشترين.`
                            : `${doneCount} of 3 essential setup steps completed for buyer visibility.`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#0F6B5D] tabular-nums">
                          {Math.round((doneCount / 3) * 100)}%
                        </span>
                        {allDone && (
                          <button
                            type="button"
                            onClick={() => setChecklistExpanded(false)}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-0.5"
                          >
                            {lang === 'ar' ? 'إخفاء' : 'Hide'}
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setSection('verification')}
                        className={`p-3 rounded-xl border text-start flex items-start gap-2.5 transition-colors ${
                          step1Done
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : 'bg-slate-50 border-slate-200 hover:border-[#0F6B5D]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            step1Done ? 'text-emerald-600' : 'text-slate-300'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            {lang === 'ar' ? '1. توثيق المتجر الفعلي' : '1. Verify Physical Store'}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {step1Done
                              ? lang === 'ar'
                                ? 'تم الاعتماد بنجاح'
                                : 'Verified & live'
                              : lang === 'ar'
                                ? 'أكمل ملف التوثيق الآن'
                                : 'Complete verification docs'}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSection('create_listing')}
                        className={`p-3 rounded-xl border text-start flex items-start gap-2.5 transition-colors ${
                          step2Done
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : 'bg-slate-50 border-slate-200 hover:border-[#0F6B5D]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            step2Done ? 'text-emerald-600' : 'text-slate-300'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            {lang === 'ar' ? '2. أضف أول 3 هواتف' : '2. Publish First 3 Phones'}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            {lang === 'ar'
                              ? `${Math.min(storeListings.length, 3)} / 3 هواتف في مخزونك`
                              : `${Math.min(storeListings.length, 3)} / 3 phones listed`}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={openQrPoster}
                        className={`p-3 rounded-xl border text-start flex items-start gap-2.5 transition-colors ${
                          step3Done
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : 'bg-slate-50 border-slate-200 hover:border-[#0F6B5D]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            step3Done ? 'text-emerald-600' : 'text-slate-300'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            {lang === 'ar' ? '3. شارك رابط وملصق QR المتجر' : '3. Share Store Link & QR'}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {lang === 'ar' ? 'اطبع الكود أو شاركه في واتساب' : 'Print poster or share on WhatsApp'}
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Store Growth & Conversion Health Score + Daily WhatsApp Incentive Strip */}
              {(() => {
                const hasMapPin =
                  activeMerchantStore.latitude != null && activeMerchantStore.longitude != null;
                const hasHoursAndWa = Boolean(
                  (activeMerchantStore.openingHours.ar || activeMerchantStore.openingHours.en) &&
                    (activeMerchantStore.whatsapp || activeMerchantStore.phone)
                );
                const usdLinkedCount = storeListings.filter((l) => l.usdPrice && l.usdPrice > 0).length;
                const healthChecks = [
                  {
                    ok: activeMerchantStore.verificationStatus === 'verified',
                    pts: 20,
                    ar: 'توثيق المتجر الفعلي',
                    en: 'Verified physical store badge',
                    ctaAr: 'إكمال التوثيق',
                    ctaEn: 'Verify Now',
                    action: () => setSection('verification'),
                  },
                  {
                    ok: activePublishedCount > 0,
                    pts: 20,
                    ar: 'نشر هواتف متوفرة للعملاء',
                    en: 'Active in-stock phones listed',
                    ctaAr: 'إضافة هاتف',
                    ctaEn: 'Add Phone',
                    action: () => setSection('create_listing'),
                  },
                  {
                    ok: hasMapPin,
                    pts: 15,
                    ar: 'تثبيت موقع المتجر على الخريطة',
                    en: 'Pin store location on map',
                    ctaAr: 'تحديد الموقع',
                    ctaEn: 'Pin on Map',
                    action: () => setSection('settings'),
                  },
                  {
                    ok: hasHoursAndWa,
                    pts: 15,
                    ar: 'إضافة ساعات العمل ورقم واتساب',
                    en: 'Add opening hours & WhatsApp',
                    ctaAr: 'تحديث البيانات',
                    ctaEn: 'Update Info',
                    action: () => setSection('settings'),
                  },
                  {
                    ok: usdLinkedCount > 0,
                    pts: 15,
                    ar: 'ربط الأسعار بالدولار للتحديث بضغطة زر',
                    en: 'Link USD prices for 1-tap rate sync',
                    ctaAr: 'تعديل الأسعار',
                    ctaEn: 'Set USD Prices',
                    action: () => setSection('inventory'),
                  },
                  {
                    ok: outOfStockListings.length === 0 && storeListings.length > 0,
                    pts: 15,
                    ar: 'تحديث الهواتف التي نفد مخزونها',
                    en: 'Restock or pause out-of-stock phones',
                    ctaAr: 'مراجعة المخزون',
                    ctaEn: 'Review Stock',
                    action: () => {
                      setInvStatus('all');
                      setInvStockFilter('out_of_stock');
                      setSection('inventory');
                    },
                  },
                ];
                const score = healthChecks.reduce((sum, c) => sum + (c.ok ? c.pts : 0), 0);
                const pendingTips = healthChecks.filter((c) => !c.ok).slice(0, 2);

                return (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-emerald-200 flex flex-col items-center justify-center shrink-0">
                        <span className="text-base font-extrabold text-[#0F6B5D] font-mono-num leading-none">
                          {score}%
                        </span>
                        <span className="text-[9px] font-bold text-emerald-700 mt-0.5">
                          {lang === 'ar' ? 'قوة المتجر' : 'SCORE'}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            {score >= 85
                              ? lang === 'ar'
                                ? 'متجرك جاهز لجذب أعلى عدد من المشترين!'
                                : 'Your store is optimized for maximum buyer reach!'
                              : lang === 'ar'
                                ? 'نصائح سريعة لمضاعفة زيارات وطلبات متجرك'
                                : 'Quick wins to boost your store views & buyer leads'}
                          </h3>
                        </div>
                        <div className="h-1.5 w-full max-w-md bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0F6B5D] rounded-full transition-all duration-300"
                            style={{ width: `${score}%` }}
                          />
                        </div>
                        {pendingTips.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {pendingTips.map((tip) => (
                              <button
                                key={tip.en}
                                type="button"
                                onClick={tip.action}
                                className="h-7 px-2.5 rounded-lg bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-[#0F6B5D]/40 text-[11px] font-semibold text-slate-700 hover:text-[#0F6B5D] inline-flex items-center gap-1.5 transition-colors"
                              >
                                <span>{lang === 'ar' ? tip.ar : tip.en}</span>
                                <span className="text-[#0F6B5D] font-bold">
                                  ({lang === 'ar' ? tip.ctaAr : tip.ctaEn})
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPriceListOpen(true)}
                        className="h-10 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>{lang === 'ar' ? 'قائمة أسعار اليوم للواتساب' : 'WhatsApp Price List'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={openQrPoster}
                        className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <QrCode className="w-4 h-4 text-[#0F6B5D]" />
                        <span>{lang === 'ar' ? 'ملصق QR' : 'QR Poster'}</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {storeListings.length === 0 && activeMerchantStore.stats.views7d === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                  <div className="relative h-44 sm:h-52 bg-[#EEF3F0] overflow-hidden">
                    <img
                      src={merchantWelcomeHero}
                      alt={lang === 'ar' ? 'ابدأ عرض هواتف متجرك على موبايلي' : 'Launch your phone catalog on Mobiely'}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/15 to-transparent flex items-end p-6">
                      <div className="text-white space-y-1 max-w-lg">
                        <h3 className="text-base sm:text-lg font-bold">
                          {lang === 'ar' ? 'أطلق واجهة متجرك الرقمية على موبايلي' : 'Launch Your Digital Storefront on Mobiely'}
                        </h3>
                        <p className="text-xs text-emerald-100/95 leading-relaxed">
                          {lang === 'ar'
                            ? 'أضف أول هاتف جديد أو مستعمل ليبدأ العملاء في جميع ولايات السودان بمشاهدة عروضك والتواصل معك.'
                            : 'Publish your first new or inspected used phone so customers across Sudan can discover your store and reach you.'}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="p-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-600">
                      {lang === 'ar'
                        ? 'إضافة الهاتف تستغرق أقل من دقيقة واحدة مع صور واضحة وسعر بالجنيه أو الدولار.'
                        : 'Adding a phone takes under a minute with clear photos and SDG or USD-pegged pricing.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSection('create_listing')}
                      className="h-10 px-5 rounded-xl bg-[#0F6B5D] text-white text-xs font-semibold hover:bg-[#0B5348] inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      {lang === 'ar' ? 'إضافة أول هاتف' : 'Create First Listing'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Clickable 4-Column KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setInvStatus('published');
                        setInvStockFilter('all');
                        setSection('inventory');
                      }}
                      className="bg-white border border-slate-200 hover:border-[#0F6B5D]/50 rounded-2xl p-4 space-y-1 text-start transition-colors"
                    >
                      <p className="text-xs text-slate-500">
                        {lang === 'ar' ? 'الإعلانات المنشورة' : 'Active Live Listings'}
                      </p>
                      <p className="text-2xl font-bold text-slate-900 font-mono-num">
                        {activePublishedCount}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {lang === 'ar'
                          ? `من أصل ${storeListings.length} إعلان في المخزون`
                          : `of ${storeListings.length} total items`}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInvStockFilter('out_of_stock');
                        setInvStatus('all');
                        setSection('inventory');
                      }}
                      className="bg-white border border-slate-200 hover:border-amber-400 rounded-2xl p-4 space-y-1 text-start transition-colors"
                    >
                      <p className="text-xs text-slate-500">
                        {lang === 'ar' ? 'تنبيهات نفاد المخزون' : 'Out-of-Stock Alerts'}
                      </p>
                      <p
                        className={`text-2xl font-bold font-mono-num ${
                          outOfStockListings.length > 0 ? 'text-amber-700' : 'text-slate-900'
                        }`}
                      >
                        {outOfStockListings.length}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {needsAttentionCount > 0
                          ? lang === 'ar'
                            ? `+ ${needsAttentionCount} يحتاج تصحيح`
                            : `+ ${needsAttentionCount} needs attention`
                          : lang === 'ar'
                            ? 'المخزون محدّث'
                            : 'Inventory up to date'}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInvSort('views_desc');
                        setSection('inventory');
                      }}
                      className="bg-white border border-slate-200 hover:border-[#0F6B5D]/50 rounded-2xl p-4 space-y-1 text-start transition-colors"
                    >
                      <p className="text-xs text-slate-500">
                        {lang === 'ar' ? 'مشاهدات المتجر والإعلانات (7 أيام)' : 'Store & Listing Views (7d)'}
                      </p>
                      <p className="text-2xl font-bold text-slate-900 font-mono-num">
                        {activeMerchantStore.stats.views7d.toLocaleString('en-US')}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-medium">
                        {lang === 'ar' ? 'تصفح طبيعي من تطبيق العملاء' : 'Organic customer discovery'}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSection('inbox')}
                      className="bg-white border border-slate-200 hover:border-[#0F6B5D]/50 rounded-2xl p-4 space-y-1 text-start transition-colors"
                    >
                      <p className="text-xs text-slate-500">
                        {lang === 'ar' ? 'نقرات واتساب والاتصال (7 أيام)' : 'Buyer Contact Clicks (7d)'}
                      </p>
                      <p className="text-2xl font-bold text-[#0F6B5D] font-mono-num">
                        {activeMerchantStore.stats.contactClicks7d.toLocaleString('en-US')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {inboxUnread > 0
                          ? lang === 'ar'
                            ? `${inboxUnread} رسالة جديدة في الصندوق`
                            : `${inboxUnread} unread in inbox`
                          : lang === 'ar'
                            ? 'مجمّعة بدون كشف هوية العميل'
                            : 'Anonymized aggregate leads'}
                      </p>
                    </button>
                  </div>

                  {/* Chart + Quick Actions Row */}
                  <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5">
                    {/* Clean Readable 7-Day Bar Chart with REAL Views & Contacts */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            {lang === 'ar'
                              ? 'المشاهدات مقابل نقرات التواصل خلال 7 أيام'
                              : '7-Day Views vs. Contact Clicks'}
                          </h3>
                          <p className="text-[11px] text-slate-500">
                            {lang === 'ar'
                              ? 'إجمالي التفاعل اليومي على أجهزة متجرك (بيانات حية)'
                              : 'Live daily discovery views & WhatsApp/call handoffs'}
                          </p>
                        </div>
                        <div className="flex items-center gap-4 text-[11px] text-slate-600">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                            {lang === 'ar' ? 'مشاهدات' : 'Views'}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-[#0F6B5D]" />
                            {lang === 'ar' ? 'نقرات تواصل' : 'Contact clicks'}
                          </span>
                        </div>
                      </div>

                      {activeMerchantStore.stats.dailyViews.length > 0 ? (
                        <div className="grid grid-cols-7 gap-2 items-end h-48 pt-4">
                          {activeMerchantStore.stats.dailyViews.map((d, idx) => {
                            const maxV = Math.max(
                              ...activeMerchantStore.stats.dailyViews.map((x) => x.views),
                              1
                            );
                            const maxC = Math.max(
                              ...activeMerchantStore.stats.dailyViews.map((x) => x.contacts),
                              1
                            );
                            const vHeight = Math.max(10, Math.round((d.views / maxV) * 110));
                            const cHeight =
                              d.contacts > 0
                                ? Math.max(12, Math.round((d.contacts / maxC) * 90))
                                : 4;
                            return (
                              <div key={idx} className="flex flex-col items-center gap-1">
                                <span className="text-[10px] font-mono-num text-slate-400">
                                  {d.views}
                                </span>
                                <div className="flex items-end gap-1 h-28">
                                  <div
                                    title={`${d.views} ${lang === 'ar' ? 'مشاهدة' : 'views'}`}
                                    style={{ height: `${vHeight}px` }}
                                    className="w-3.5 sm:w-4 rounded-t bg-slate-200 hover:bg-slate-300 transition-colors"
                                  />
                                  <div
                                    title={`${d.contacts} ${lang === 'ar' ? 'نقرة تواصل' : 'contact clicks'}`}
                                    style={{ height: `${cHeight}px` }}
                                    className="w-3.5 sm:w-4 rounded-t bg-[#0F6B5D] hover:bg-[#0B5348] transition-colors"
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-slate-600">
                                  {tText(d.day, lang)}
                                </span>
                                <span className="text-[10px] font-mono-num font-bold text-[#0F6B5D]">
                                  {d.contacts}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 py-8 text-center">
                          {lang === 'ar' ? 'ستظهر البيانات اليومية بعد نشر الإعلانات.' : 'Daily trend appears once listings receive views.'}
                        </p>
                      )}
                    </div>

                    {/* Quick Actions & Sponsored Ad Shortcut */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <h3 className="text-sm font-bold text-slate-900">
                        {lang === 'ar' ? 'إجراءات سريعة' : 'Quick Actions'}
                      </h3>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setSection('create_listing')}
                          className="w-full h-10 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <Plus className="w-4 h-4" />
                          {lang === 'ar' ? 'إضافة هاتف جديد أو مستعمل' : 'Add New or Used Listing'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('inventory')}
                          className="w-full h-10 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <Edit3 className="w-4 h-4 text-[#0F6B5D]" />
                          {lang === 'ar' ? 'تحديث الأسعار والمخزون بسرعة' : 'Quick Update Price & Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('ads')}
                          className="w-full h-10 px-4 rounded-xl border border-teal-200 bg-teal-50/70 hover:bg-teal-50 text-[#0F6B5D] text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <Megaphone className="w-4 h-4" />
                          {lang === 'ar'
                            ? `الحملات المموّلة (${activeAdsCount} نشط)`
                            : `Sponsored Ads (${activeAdsCount} live)`}
                        </button>
                        <button
                          type="button"
                          onClick={openQrPoster}
                          className="w-full h-10 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <QrCode className="w-4 h-4 text-[#0F6B5D]" />
                          {lang === 'ar' ? 'ملصق QR قابل للطباعة للمتجر' : 'Printable Store QR Poster'}
                        </button>
                      </div>

                      {outOfStockListings.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 space-y-2">
                          <p className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'هواتف نفذت كميتها' : 'Out-of-Stock Items'}
                          </p>
                          {outOfStockListings.slice(0, 4).map((item) => (
                            <div
                              key={item.id}
                              className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-semibold text-slate-900 truncate">
                                {formatListingTitle(item.arabicBrandPrefix, item.model, lang)}
                              </span>
                              <button
                                type="button"
                                onClick={() => openQuickEdit(item)}
                                className="text-[11px] font-bold text-[#0F6B5D] hover:underline whitespace-nowrap"
                              >
                                {lang === 'ar' ? 'تحديث المخزون' : 'Restock'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Smart USD <-> SDG Exchange Rate Quick-Updater */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <DollarSign className="w-4 h-4 text-[#0F6B5D]" />
                          {lang === 'ar'
                            ? 'تحديث الأسعار السريع بسعر صرف الدولار (USD → SDG)'
                            : 'Smart USD ↔ SDG Exchange Rate Quick-Updater'}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {lang === 'ar'
                            ? 'أدخل سعر صرف اليوم ليتم تعديل جميع الهواتف المربوطة بسعر مرجعي بالدولار بضغطة واحدة (مقرّبة لأقرب 1,000 ج.س).'
                            : 'Enter today’s SDG/USD rate to recalculate all USD-linked listings in one click (rounded to nearest 1,000 SDG).'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuickUsdRate(String(Math.max(100, (Number(quickUsdRate) || 2700) - 50)))}
                          className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-mono-num font-bold text-slate-700"
                        >
                          -50
                        </button>
                        <input
                          type="number"
                          min={100}
                          step={10}
                          dir="ltr"
                          value={quickUsdRate}
                          onChange={(e) => setQuickUsdRate(e.target.value)}
                          aria-label="USD to SDG rate"
                          className="w-28 h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono-num font-bold text-slate-900 focus:outline-none focus:border-[#0F6B5D]"
                        />
                        <button
                          type="button"
                          onClick={() => setQuickUsdRate(String((Number(quickUsdRate) || 2700) + 50))}
                          className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-mono-num font-bold text-slate-700"
                        >
                          +50
                        </button>
                        <button
                          type="button"
                          disabled={quickUsdBusy || usdRatePreview.length === 0}
                          onClick={handleApplyQuickUsdRate}
                          className="h-9 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {quickUsdBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                          {lang === 'ar'
                            ? `تطبيق على ${usdRatePreview.length} هاتف`
                            : `Apply to ${usdRatePreview.length} Phones`}
                        </button>
                      </div>
                    </div>
                    {usdRatePreview.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                        {usdRatePreview.slice(0, 3).map((u) => {
                          const item = storeListings.find((l) => l.id === u.listingId);
                          if (!item) return null;
                          return (
                            <div
                              key={u.listingId}
                              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-semibold text-slate-800 truncate">{item.model}</span>
                              <span className="font-mono-num text-[#0F6B5D] font-bold shrink-0">
                                {formatSdg(u.newPriceSdg, lang)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        {lang === 'ar'
                          ? 'أضف "سعر مرجعي بالدولار" لأي هاتف في المخزون لتفعيل التحديث التلقائي بسعر الصرف.'
                          : 'Set a Reference USD Price on your listings to enable 1-tap exchange rate updates.'}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* M-09, M-10, M-13: INVENTORY MANAGEMENT & QUICK UPDATES */}
          {section === 'inventory' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {lang === 'ar' ? 'إدارة المخزون والإعلانات' : 'Inventory & Publication Status'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {lang === 'ar'
                      ? 'الإعلانات المستوفية تنشر تلقائياً بعد معالجة الصور. اضغط "تحديث سريع" لتعديل السعر أو الكمية فوراً.'
                      : 'Valid listings publish automatically after automated photo checks. Use Quick Update for instant SDG price & stock edits.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPriceListOpen(true)}
                    disabled={storeListings.length === 0}
                    className="h-10 px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <MessageSquare className="w-4 h-4 text-[#0F6B5D]" />
                    {lang === 'ar' ? 'قائمة أسعار واتساب' : 'WhatsApp Price List'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkPriceOpen(true)}
                    disabled={storeListings.length === 0}
                    className="h-10 px-3.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[#0F6B5D] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <Percent className="w-4 h-4" />
                    {lang === 'ar' ? 'تعديل جماعي للأسعار' : 'Bulk Price Adjust'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    disabled={storeListings.length === 0}
                    className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    {lang === 'ar' ? 'تصدير Excel' : 'Export Excel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    disabled={excelImporting}
                    className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <Upload className="w-4 h-4 text-blue-700" />
                    {excelImporting
                      ? lang === 'ar'
                        ? 'جاري الاستيراد...'
                        : 'Importing...'
                      : lang === 'ar'
                        ? 'استيراد Excel'
                        : 'Import Excel'}
                  </button>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleImportExcelFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setSection('create_listing')}
                    className="h-10 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    {lang === 'ar' ? 'إضافة هاتف' : 'Add Listing'}
                  </button>
                </div>
              </div>

              {/* 1-Click Quick Status Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    {
                      id: 'all',
                      labelAr: 'الكل',
                      labelEn: 'All',
                      count: storeListings.length,
                      active: invStatus === 'all' && invStockFilter === 'all',
                      onClick: () => {
                        setInvStatus('all');
                        setInvStockFilter('all');
                      },
                    },
                    {
                      id: 'published',
                      labelAr: 'منشور',
                      labelEn: 'Published',
                      count: activePublishedCount,
                      active: invStatus === 'published' && invStockFilter === 'all',
                      onClick: () => {
                        setInvStatus('published');
                        setInvStockFilter('all');
                      },
                    },
                    {
                      id: 'paused',
                      labelAr: 'متوقف مؤقتاً',
                      labelEn: 'Paused',
                      count: pausedListingsCount,
                      active: invStatus === 'paused',
                      onClick: () => {
                        setInvStatus('paused');
                        setInvStockFilter('all');
                      },
                    },
                    {
                      id: 'out_of_stock',
                      labelAr: 'نفد المخزون',
                      labelEn: 'Out of Stock',
                      count: outOfStockListings.length,
                      active: invStockFilter === 'out_of_stock',
                      onClick: () => {
                        setInvStatus('all');
                        setInvStockFilter('out_of_stock');
                      },
                    },
                    {
                      id: 'needs_fix',
                      labelAr: 'يحتاج تصحيح',
                      labelEn: 'Needs Fix',
                      count: needsAttentionCount,
                      active:
                        invStatus === ('needs_attention' as any) ||
                        invStatus === 'flagged' ||
                        invStatus === 'needs_correction',
                      onClick: () => {
                        setInvStatus('needs_attention' as any);
                        setInvStockFilter('all');
                      },
                    },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={pill.onClick}
                    className={`h-8 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      pill.active
                        ? 'bg-[#0F6B5D] text-white border-[#0F6B5D]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span>{lang === 'ar' ? pill.labelAr : pill.labelEn}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num ${
                        pill.active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Filter & Sort Toolbar */}
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="relative lg:col-span-2">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    placeholder={lang === 'ar' ? 'ابحث بالموديل أو كود القطعة...' : 'Search model or unit code...'}
                    className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F6B5D]"
                  />
                </div>
                <select
                  value={invCondition}
                  onChange={(e) => setInvCondition(e.target.value as 'all' | DeviceCondition)}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                >
                  <option value="all">{lang === 'ar' ? 'كل الحالات (جديد ومستعمل)' : 'All Conditions'}</option>
                  <option value="new">{lang === 'ar' ? 'جديد (بالمخزون)' : 'New (Stock Qty)'}</option>
                  <option value="used">{lang === 'ar' ? 'مستعمل (قطعة فردية)' : 'Used (Single Unit)'}</option>
                </select>
                <select
                  value={invStatus}
                  onChange={(e) => setInvStatus(e.target.value as 'all' | PublicationStatus)}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                >
                  <option value="all">{lang === 'ar' ? 'كل حالات النشر' : 'All Publication Statuses'}</option>
                  <option value="published">{formatPublicationStatus('published', lang)}</option>
                  <option value="paused">{formatPublicationStatus('paused', lang)}</option>
                  <option value="processing">{formatPublicationStatus('processing', lang)}</option>
                  <option value="draft">{formatPublicationStatus('draft', lang)}</option>
                  <option value="needs_correction">{formatPublicationStatus('needs_correction', lang)}</option>
                  <option value="flagged">{formatPublicationStatus('flagged', lang)}</option>
                  <option value="removed_suspended">{formatPublicationStatus('removed_suspended', lang)}</option>
                </select>
                <select
                  value={invSort}
                  onChange={(e) => setInvSort(e.target.value as InventorySortMode)}
                  aria-label={lang === 'ar' ? 'ترتيب المخزون' : 'Sort inventory'}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                >
                  <option value="newest">{lang === 'ar' ? 'الترتيب: الأحدث' : 'Sort: Newest'}</option>
                  <option value="price_asc">{lang === 'ar' ? 'السعر: الأقل أولاً' : 'Price: Low → High'}</option>
                  <option value="price_desc">{lang === 'ar' ? 'السعر: الأعلى أولاً' : 'Price: High → Low'}</option>
                  <option value="stock_asc">{lang === 'ar' ? 'الأقل مخزوناً أولاً' : 'Lowest Stock First'}</option>
                  <option value="views_desc">{lang === 'ar' ? 'الأكثر مشاهدة' : 'Most Viewed'}</option>
                </select>
              </div>

              {/* Inventory List / Table */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                {storeListings.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-bold text-slate-900">
                      {lang === 'ar' ? 'لا توجد هواتف مسجلة لهذا المتجر بعد' : 'No listings in this store yet'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSection('create_listing')}
                      className="h-10 px-5 rounded-xl bg-[#0F6B5D] text-white text-xs font-semibold"
                    >
                      {lang === 'ar' ? '+ إنشاء أول إعلان' : '+ Create First Listing'}
                    </button>
                  </div>
                ) : filteredInventory.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-bold text-slate-900">
                      {lang === 'ar' ? 'لا توجد نتائج مطابقة للفلاتر الحالية' : 'No matching inventory items'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setInvSearch('');
                        setInvCondition('all');
                        setInvStatus('all');
                        setInvStockFilter('all');
                      }}
                      className="h-9 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {lang === 'ar' ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Desktop Dense Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-start border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                            <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الهاتف والمواصفات' : 'Device & Variant'}</th>
                            <th className="py-3 px-3 text-start">{lang === 'ar' ? 'النوع' : 'Condition'}</th>
                            <th className="py-3 px-3 text-end">{lang === 'ar' ? 'السعر (ج.س)' : 'Price (SDG)'}</th>
                            <th className="py-3 px-3 text-start">{lang === 'ar' ? 'المخزون / القطعة' : 'Stock / Unit'}</th>
                            <th className="py-3 px-3 text-start">{lang === 'ar' ? 'حالة النشر' : 'Status'}</th>
                            <th className="py-3 px-4 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {filteredInventory.map((item) => (
                            <React.Fragment key={item.id}>
                              <tr className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-3">
                                    <SafeImage
                                      src={item.photos[0]?.url}
                                      alt={item.model}
                                      aspectClass="w-12 h-10 rounded-lg shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <p className="font-bold text-slate-900 truncate">
                                        {formatListingTitle(item.arabicBrandPrefix, item.model, lang)}
                                      </p>
                                      <p className="text-[11px] text-slate-500">
                                        <span dir="ltr" className="font-mono-num">{item.storageGb} GB</span> · {tText(item.color, lang)}
                                        {item.usedUnitCode ? ` · #${item.usedUnitCode}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                                  {formatCondition(item.condition, lang)}
                                  {item.condition === 'used' && item.usedGrade && (
                                    <span className="block text-[10px] text-slate-500">
                                      {formatUsedGrade(item.usedGrade, lang)}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-end font-mono-num font-bold text-slate-900 whitespace-nowrap">
                                  {formatSdg(item.priceSdg, lang)}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  {item.condition === 'new' ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={inlineStockBusyId === item.id || (item.stockQty ?? 0) <= 0}
                                        onClick={() => handleInlineStockStep(item, -1)}
                                        aria-label={lang === 'ar' ? 'إنقاص قطعة' : 'Decrease stock'}
                                        className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center disabled:opacity-35"
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <span
                                        className={`min-w-[24px] text-center font-bold font-mono-num ${
                                          (item.stockQty ?? 0) === 0 ? 'text-red-700' : 'text-slate-800'
                                        }`}
                                      >
                                        {item.stockQty ?? 0}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={inlineStockBusyId === item.id}
                                        onClick={() => handleInlineStockStep(item, 1)}
                                        aria-label={lang === 'ar' ? 'زيادة قطعة' : 'Increase stock'}
                                        className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-teal-50 hover:border-[#0F6B5D] text-slate-700 inline-flex items-center justify-center disabled:opacity-35"
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-slate-700 font-medium">
                                      {formatUsedAvailability(item.usedAvailability, lang)}
                                    </span>
                                  )}
                                  <span className="block text-[10px] text-slate-400 font-mono-num mt-0.5">
                                    {item.viewsCount ?? 0} {lang === 'ar' ? 'مشاهدة' : 'views'} · {item.contactClicks ?? 0}{' '}
                                    {lang === 'ar' ? 'تواصل' : 'leads'}
                                  </span>
                                </td>
                                <td className="py-3 px-3">
                                  <PublicationStatusLabel status={item.publicationStatus} lang={lang} />
                                </td>
                                <td className="py-3 px-4 text-end whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openQuickEdit(item)}
                                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-[#0F6B5D] text-slate-800 font-semibold"
                                      >
                                        {lang === 'ar' ? 'تحديث سريع' : 'Quick Edit'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setFullEditListing(item)}
                                        title={lang === 'ar' ? 'تعديل كامل للتفاصيل والمواصفات' : 'Full Listing Edit'}
                                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-[#0F6B5D] text-slate-700 font-semibold inline-flex items-center gap-1"
                                      >
                                        <SlidersHorizontal className="w-3.5 h-3.5" />
                                        <span className="hidden xl:inline">{lang === 'ar' ? 'تعديل كامل' : 'Full Edit'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleShareListingWhatsApp(item)}
                                        title={lang === 'ar' ? 'مشاركة الهاتف على واتساب' : 'Share phone on WhatsApp'}
                                        aria-label={lang === 'ar' ? 'مشاركة الهاتف على واتساب' : 'Share phone on WhatsApp'}
                                        className="h-8 w-8 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 hover:border-emerald-300 inline-flex items-center justify-center"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={duplicatingId === item.id}
                                        onClick={() => handleDuplicateListing(item)}
                                        title={lang === 'ar' ? 'نسخ الإعلان' : 'Duplicate Listing'}
                                        className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0F6B5D] hover:border-[#0F6B5D] inline-flex items-center justify-center disabled:opacity-45"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                      {renderStatusToggleButton(item, true)}
                                      {item.publicationStatus === 'published' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setCustomerDeepLinkListingId(item.id);
                                            setPortal('customer');
                                          }}
                                          title={lang === 'ar' ? 'عرض في تطبيق العملاء' : 'View in Customer App'}
                                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0F6B5D] inline-flex items-center justify-center"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setListingToArchive(item)}
                                        title={lang === 'ar' ? 'حذف / أرشفة الإعلان' : 'Archive / Delete Listing'}
                                        className="h-8 w-8 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                  </div>
                                </td>
                              </tr>
                              {item.statusReason && (
                                <tr className="bg-amber-50/40">
                                  <td colSpan={6} className="px-4 py-2.5 text-[11px] text-slate-700">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span>
                                        <strong className="text-slate-900">
                                          {lang === 'ar' ? 'تفاصيل الحالة: ' : 'Status note: '}
                                        </strong>
                                        {tText(item.statusReason, lang)}
                                      </span>
                                      {(item.publicationStatus === 'needs_correction' ||
                                        item.publicationStatus === 'draft' ||
                                        item.publicationStatus === 'flagged') && (
                                        <button
                                          type="button"
                                          onClick={() => fixAndRepublishListing(item.id)}
                                          className="h-7 px-3 rounded-lg bg-[#0F6B5D] text-white font-semibold hover:bg-[#0B5348]"
                                        >
                                          {lang === 'ar'
                                            ? 'تصحيح وإعادة النشر التلقائي'
                                            : 'Fix & Auto-Republish'}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile / Tablet Card Adaptation (Full Parity with Desktop Stock Stepper, Views/Leads & Archive) */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {filteredInventory.map((item) => (
                        <div key={item.id} className="p-4 space-y-3">
                          <div className="flex items-start gap-3">
                            <SafeImage
                              src={item.photos[0]?.url}
                              alt={item.model}
                              aspectClass="w-16 h-14 rounded-xl shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {formatListingTitle(item.arabicBrandPrefix, item.model, lang)}
                              </p>
                              <p className="text-xs text-slate-500">
                                {formatCondition(item.condition, lang)} · {item.storageGb} GB
                              </p>
                              <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                                <p className="text-sm font-bold text-[#0F6B5D] font-mono-num">
                                  {formatSdg(item.priceSdg, lang)}
                                </p>
                                <span className="inline-flex items-center gap-2 text-[11px] text-slate-500 font-mono-num">
                                  <span className="inline-flex items-center gap-0.5">
                                    <Eye className="w-3 h-3 text-slate-400" />
                                    {item.viewsCount ?? 0}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[#0F6B5D] font-semibold">
                                    <MessageSquare className="w-3 h-3" />
                                    {item.contactClicks ?? 0}
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <PublicationStatusLabel status={item.publicationStatus} lang={lang} />
                              {item.condition === 'new' ? (
                                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 h-9 overflow-hidden">
                                  <button
                                    type="button"
                                    disabled={inlineStockBusyId === item.id || (item.stockQty ?? 0) <= 0}
                                    onClick={() => handleInlineStockStep(item, -1)}
                                    aria-label={lang === 'ar' ? 'إنقاص المخزون' : 'Decrease stock'}
                                    className="w-9 h-full text-sm font-bold text-slate-700 hover:bg-slate-200/70 disabled:opacity-35"
                                  >
                                    −
                                  </button>
                                  <span className="px-2.5 text-xs font-bold font-mono-num text-slate-900">
                                    {item.stockQty ?? 0}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={inlineStockBusyId === item.id}
                                    onClick={() => handleInlineStockStep(item, 1)}
                                    aria-label={lang === 'ar' ? 'زيادة المخزون' : 'Increase stock'}
                                    className="w-9 h-full text-sm font-bold text-[#0F6B5D] hover:bg-teal-100/70 disabled:opacity-35"
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    item.usedAvailability === 'available'
                                      ? 'bg-emerald-50 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {formatUsedAvailability(item.usedAvailability ?? 'available', lang)}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openQuickEdit(item)}
                                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800"
                              >
                                {lang === 'ar' ? 'تحديث سريع' : 'Quick Edit'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setFullEditListing(item)}
                                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                              >
                                {lang === 'ar' ? 'تعديل' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShareListingWhatsApp(item)}
                                aria-label={lang === 'ar' ? 'مشاركة الهاتف على واتساب' : 'Share phone on WhatsApp'}
                                className="h-9 w-9 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 inline-flex items-center justify-center"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={duplicatingId === item.id}
                                onClick={() => handleDuplicateListing(item)}
                                aria-label={lang === 'ar' ? 'نسخ الإعلان' : 'Duplicate listing'}
                                className="h-9 w-9 rounded-lg border border-slate-200 text-slate-600 inline-flex items-center justify-center"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              {renderStatusToggleButton(item, false)}
                              <button
                                type="button"
                                onClick={() => setListingToArchive(item)}
                                aria-label={lang === 'ar' ? 'أرشفة الإعلان' : 'Archive listing'}
                                className="h-9 w-9 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {item.statusReason && (
                            <div className="p-2.5 rounded-lg bg-amber-50 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                              <span>{tText(item.statusReason, lang)}</span>
                              {(item.publicationStatus === 'needs_correction' ||
                                item.publicationStatus === 'draft' ||
                                item.publicationStatus === 'flagged') && (
                                <button
                                  type="button"
                                  onClick={() => fixAndRepublishListing(item.id)}
                                  className="px-2.5 py-1 rounded bg-[#0F6B5D] text-white font-semibold"
                                >
                                  {lang === 'ar' ? 'تصحيح وإعادة المراجعة' : 'Correct & Resubmit'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* M-11: STORE SETTINGS & STAFF MANAGEMENT */}
          {section === 'settings' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {lang === 'ar' ? 'إعدادات المتجر وفريق العمل' : 'Store Settings & Staff'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {lang === 'ar'
                      ? 'تحكم في العنوان وساعات العمل وأرقام التواصل وصلاحيات الموظفين.'
                      : 'Manage store profile, hours, WhatsApp/phone contacts, and staff roles.'}
                  </p>
                </div>
              </div>

              {!isOwner && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'صلاحية موظف مبيعات: تعديل أرقام التواصل الأساسية، الهوية الموثّقة، وإدارة فريق العمل مقتصرة على مالك المتجر فقط.'
                      : 'Sales Clerk Permissions: Editing primary store contacts, verified business identity, and staff access are restricted to the Store Owner.'}
                  </span>
                </div>
              )}

              {/* Step 7E: Protected Verified Business Identity Card */}
              {activeMerchantStore.verificationStatus === 'verified' && (
                <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex items-center gap-2 text-xs font-bold text-teal-300">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? 'هوية المتجر الموثّق محمية ضد التعديل المباشر'
                          : 'Verified Business Identity Is Locked Against Direct Edits'}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-white">
                      {tText(activeMerchantStore.name, lang)} · {formatCity(activeMerchantStore.city, lang)}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {lang === 'ar'
                        ? 'لحماية ثقة المشترين، لا يمكن تغيير اسم المتجر القانوني أو الولاية الموثّقة مباشرة بعد الاعتماد. لتحديث الهوية أو نقل الموقع إلى ولاية أخرى، أرسل طلب إعادة توثيق لفريق المؤسس.'
                        : 'To protect buyer trust, the approved store name and verified state cannot be edited freely after verification. Submit a re-verification request to update protected business identity.'}
                    </p>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setReverifyNote('');
                        setReverifyOpen(true);
                      }}
                      className="h-10 px-4 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {lang === 'ar' ? 'طلب إعادة توثيق الهوية' : 'Request Identity Re-verification'}
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* Store Profile Form */}
                <form
                  onSubmit={handleSaveSettings}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      {lang === 'ar' ? 'الملف العام وأرقام التواصل' : 'Public Profile & Contact Numbers'}
                    </h3>
                    {settingsDirty && (
                      <span className="text-[11px] font-semibold text-amber-700">
                        {lang === 'ar' ? 'توجد تغييرات غير محفوظة' : 'Unsaved changes'}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ar' ? 'الولاية الموثّقة' : 'Verified State'}
                    </label>
                    <select
                      disabled={!isOwner || activeMerchantStore.verificationStatus === 'verified'}
                      value={sCity}
                      onChange={(e) => {
                        setSCity(e.target.value as CityId);
                        setSettingsDirty(true);
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      {CITIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {tText(c.name, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ar' ? 'العنوان الفعلي' : 'Physical Address'}
                    </label>
                    <input
                      type="text"
                      disabled={!isOwner}
                      value={sAddressAr}
                      onChange={(e) => {
                        setSAddressAr(e.target.value);
                        setSettingsDirty(true);
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ar' ? 'ساعات العمل' : 'Opening Hours'}
                    </label>
                    <input
                      type="text"
                      value={sHoursAr}
                      onChange={(e) => {
                        setSHoursAr(e.target.value);
                        setSettingsDirty(true);
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {lang === 'ar' ? 'رقم الهاتف الرئيسي' : 'Primary Phone'}
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        disabled={!isOwner}
                        value={sPhone}
                        onChange={(e) => {
                          setSPhone(e.target.value);
                          setSettingsDirty(true);
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono-num disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {lang === 'ar' ? 'رقم واتساب الاستفسارات' : 'Primary WhatsApp'}
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        disabled={!isOwner}
                        value={sWhatsapp}
                        onChange={(e) => {
                          setSWhatsapp(e.target.value);
                          setSettingsDirty(true);
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono-num disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ar' ? 'وصف المتجر' : 'Store Description'}
                    </label>
                    <textarea
                      rows={3}
                      value={sDescAr}
                      onChange={(e) => {
                        setSDescAr(e.target.value);
                        setSettingsDirty(true);
                      }}
                      className="w-full p-3 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  {/* Interactive Store Map Pin (Leaflet OSM + Search + GPS Blue Dot) */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#0F6B5D]" />
                        {lang === 'ar' ? 'موقع المتجر على الخريطة (GPS)' : 'Store Location on Interactive Map'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDetectGps}
                          className="h-7 px-2.5 rounded-lg bg-white border border-teal-200 text-[#0F6B5D] hover:bg-teal-50 text-[11px] font-semibold"
                        >
                          {lang === 'ar' ? 'موقعي الحالي' : 'Use GPS'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setManualCoordsOpen((v) => !v)}
                          className="h-7 px-2.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 text-[11px] font-semibold"
                        >
                          {manualCoordsOpen
                            ? lang === 'ar'
                              ? 'إخفاء الإحداثيات'
                              : 'Hide Lat/Lng'
                            : lang === 'ar'
                              ? 'إدخال يدوي'
                              : 'Manual Lat/Lng'}
                        </button>
                      </div>
                    </div>

                    <Suspense
                      fallback={
                        <div className="h-56 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-xs text-slate-500">
                          {lang === 'ar' ? 'جاري تحميل الخريطة...' : 'Loading map...'}
                        </div>
                      }
                    >
                      <RealStoreMapPicker
                        lat={Number(sLat) || 15.6093}
                        lng={Number(sLng) || 32.5316}
                        lang={lang}
                        cityHintEn={CITIES.find((c) => c.id === sCity)?.name.en || 'Khartoum'}
                        onChange={(pt) => {
                          setSLat(pt.lat.toFixed(6));
                          setSLng(pt.lng.toFixed(6));
                          setSettingsDirty(true);
                        }}
                      />
                    </Suspense>

                    {manualCoordsOpen && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            {lang === 'ar' ? 'خط العرض (Latitude)' : 'Latitude'}
                          </label>
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            value={sLat}
                            onChange={(e) => {
                              setSLat(e.target.value);
                              setSettingsDirty(true);
                            }}
                            placeholder="15.5007"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            {lang === 'ar' ? 'خط الطول (Longitude)' : 'Longitude'}
                          </label>
                          <input
                            type="number"
                            step="any"
                            dir="ltr"
                            value={sLng}
                            onChange={(e) => {
                              setSLng(e.target.value);
                              setSettingsDirty(true);
                            }}
                            placeholder="32.5599"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono-num"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Store-Wide Trade-In Toggle */}
                  <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={sAcceptsTradeIn}
                      onChange={(e) => {
                        setSAcceptsTradeIn(e.target.checked);
                        setSettingsDirty(true);
                      }}
                      className="w-4 h-4 accent-[#0F6B5D]"
                    />
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#0F6B5D]" />
                      {lang === 'ar' ? 'المتجر يقبل استبدال الهواتف (Trade-In)' : 'Store accepts phone Trade-In'}
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={openQrPoster}
                      className="h-10 px-4 rounded-xl border border-teal-200 bg-teal-50/70 hover:bg-teal-50 text-[#0F6B5D] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <QrCode className="w-4 h-4" />
                      {lang === 'ar' ? 'طباعة ملصق QR للمتجر' : 'Store QR Poster'}
                    </button>
                    <button
                      type="submit"
                      disabled={!settingsDirty}
                      className="h-10 px-5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold disabled:opacity-45"
                    >
                      {lang === 'ar' ? 'حفظ التغييرات' : 'Save Settings'}
                    </button>
                  </div>
                </form>

                {/* Staff List & Management */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#0F6B5D]" />
                      <h3 className="text-sm font-bold text-slate-900">
                        {lang === 'ar'
                          ? `فريق المتجر (${activeMerchantStore.staff.length})`
                          : `Store Staff (${activeMerchantStore.staff.length})`}
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={!isOwner}
                      onClick={() => setAddStaffOpen(true)}
                      className="h-9 px-3 rounded-xl bg-[#0F6B5D] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      {lang === 'ar' ? 'إضافة موظف' : 'Add Staff'}
                    </button>
                  </div>

                  {addStaffOpen && isOwner && (
                    <form
                      onSubmit={handleAddStaff}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                    >
                      <p className="text-xs font-bold text-slate-900">
                        {lang === 'ar' ? 'دعوة عضو جديد لفريق المتجر' : 'Add New Staff Member'}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          value={newStaffName}
                          onChange={(e) => setNewStaffName(e.target.value)}
                          placeholder={lang === 'ar' ? 'اسم الموظف' : 'Staff full name'}
                          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                        <input
                          type="tel"
                          dir="ltr"
                          required
                          value={newStaffPhone}
                          onChange={(e) => setNewStaffPhone(e.target.value)}
                          placeholder="+249 91 ..."
                          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono-num"
                        />
                      </div>
                      <select
                        value={newStaffRole}
                        onChange={(e) => setNewStaffRole(e.target.value as StoreStaffRole)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        <option value="manager">{formatStaffRole('manager', lang)}</option>
                        <option value="clerk">{formatStaffRole('clerk', lang)}</option>
                      </select>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAddStaffOpen(false)}
                          className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
                        >
                          {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                        </button>
                        <button
                          type="submit"
                          className="h-8 px-4 rounded-lg bg-[#0F6B5D] text-white text-xs font-semibold"
                        >
                          {lang === 'ar' ? 'إضافة' : 'Add'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-slate-100">
                    {activeMerchantStore.staff.map((m) => (
                      <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {tText(m.name, lang)}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatStaffRole(m.role, lang)} · <LtrValue>{m.phone}</LtrValue>
                          </p>
                        </div>
                        {m.role !== 'owner' && isOwner && (
                          <button
                            type="button"
                            onClick={() => setStaffToRemove(m.id)}
                            aria-label="Remove staff"
                            className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs text-red-700 hover:bg-red-50 flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'إزالة' : 'Remove'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* M-10: Quick Price & Stock Update Modal (with History, Conflict & Uncertain Save States) */}
      {quickEditListing && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'ar' ? 'تحديث سريع للسعر والمخزون' : 'Quick Price & Stock Update'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatListingTitle(quickEditListing.arabicBrandPrefix, quickEditListing.model, lang)} ·{' '}
                  {quickEditListing.storageGb} GB
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickEditListing(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Current vs Proposed */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500 mb-1">
                  {lang === 'ar' ? 'القيمة الحالية' : 'Current Value'}
                </p>
                <p className="text-sm font-bold text-slate-900 font-mono-num">
                  {formatSdg(quickEditListing.priceSdg, lang)}
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {quickEditListing.condition === 'new'
                    ? `${quickEditListing.stockQty ?? 0} ${lang === 'ar' ? 'قطع' : 'units'}`
                    : formatUsedAvailability(quickEditListing.usedAvailability, lang)}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200">
                <p className="text-[11px] text-[#0F6B5D] font-semibold mb-1">
                  {lang === 'ar' ? 'القيمة المقترحة' : 'Proposed Value'}
                </p>
                <p className="text-sm font-bold text-[#0F6B5D] font-mono-num">
                  {formatSdg(Number(qePrice) || 0, lang)}
                </p>
                <p className="text-[11px] text-slate-700 mt-0.5">
                  {quickEditListing.condition === 'new'
                    ? `${Number(qeStock) || 0} ${lang === 'ar' ? 'قطع' : 'units'}`
                    : formatUsedAvailability(qeUsedAv, lang)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ar' ? 'السعر الجديد (ج.س)' : 'New Price (SDG)'}
                </label>
                <input
                  type="number"
                  value={qePrice}
                  onChange={(e) => setQePrice(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              {quickEditListing.condition === 'new' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'ar' ? 'الكمية الجديدة' : 'New Stock Quantity'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={qeStock}
                    onChange={(e) => setQeStock(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'ar' ? 'حالة القطعة الفردية' : 'Used Unit Availability'}
                  </label>
                  <select
                    value={qeUsedAv}
                    onChange={(e) => setQeUsedAv(e.target.value as UsedAvailability)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                  >
                    <option value="available">{formatUsedAvailability('available', lang)}</option>
                    <option value="reserved">{formatUsedAvailability('reserved', lang)}</option>
                    <option value="sold">{formatUsedAvailability('sold', lang)}</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ar' ? 'السعر المرجعي بالدولار (اختياري)' : 'Reference USD Price (Optional)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  value={qeUsdPrice}
                  onChange={(e) => setQeUsdPrice(e.target.value)}
                  placeholder="350"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qeTradeIn}
                    onChange={(e) => setQeTradeIn(e.target.checked)}
                    className="w-4 h-4 accent-[#0F6B5D]"
                  />
                  {lang === 'ar' ? 'يقبل الاستبدال (Trade-In)' : 'Accepts Trade-In'}
                </label>
              </div>
            </div>

            {/* Connection Lost / Save Failure State */}
            {qeState === 'failed' && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <WifiOff className="w-4 h-4 text-red-700" />
                  {lang === 'ar'
                    ? 'تعذر حفظ التحديث بسبب انقطاع الشبكة'
                    : 'Could not save update right now'}
                </p>
                <p className="leading-relaxed">
                  {lang === 'ar'
                    ? 'القيم الجديدة التي أدخلتها محفوظة في هذه النافذة ولم تُفقد. أعد المحاولة عند عودة الاتصال.'
                    : 'Your entered price and stock values are still preserved in this dialog. Retry once connection stabilizes.'}
                </p>
                <button
                  type="button"
                  onClick={() => commitQuickEdit()}
                  className="h-8 px-3 rounded-lg bg-red-700 text-white font-semibold"
                >
                  {lang === 'ar' ? 'إعادة المحاولة' : 'Retry Save'}
                </button>
              </div>
            )}

            {/* Staff Edit Conflict Banner (Plain User-Facing Language — No Technical Jargon) */}
            {qeState === 'conflict' && (
              <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-950 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-orange-700" />
                  {lang === 'ar'
                    ? 'تعارض في التعديل: تم تحديث هذا الإعلان من جلسة أخرى للتو'
                    : 'Update conflict: This listing was updated from another session'}
                </p>
                <p className="leading-relaxed">
                  {lang === 'ar'
                    ? 'تغيّر السعر أو المخزون أثناء قيامك بالتعديل. حدّث البيانات لمراجعة أحدث حالة ثم أعد الحفظ.'
                    : 'The price or stock changed while you were editing. Refresh to see the latest values and save again.'}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await refreshMerchantData();
                    setQeState('idle');
                  }}
                  className="h-8 px-3 rounded-lg bg-orange-700 text-white font-semibold"
                >
                  {lang === 'ar' ? 'تحديث أحدث نسخة' : 'Refresh Latest Version'}
                </button>
              </div>
            )}

            {/* Uncertain / Pending Save State (C-09 & M-10) */}
            {qeState === 'uncertain' && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-700" />
                  {lang === 'ar'
                    ? 'حالة الحفظ غير مؤكدة بسبب بطء الشبكة'
                    : 'Save status uncertain due to slow connection'}
                </p>
                <p className="leading-relaxed">
                  {lang === 'ar'
                    ? 'لم نتلق تأكيداً نهائياً بعد — تجنّب الضغط المتكرر على الحفظ، واضغط "التحقق من الحالة" لمعرفة آخر سعر محفوظ.'
                    : 'We have not received final confirmation yet — avoid duplicate clicks and check current status first.'}
                </p>
                <button
                  type="button"
                  onClick={() => commitQuickEdit()}
                  className="h-8 px-3 rounded-lg bg-amber-800 text-white font-semibold"
                >
                  {lang === 'ar' ? 'التحقق من الحالة وإكمال الحفظ' : 'Check Status & Finalize'}
                </button>
              </div>
            )}

            {/* Price-Change History */}
            {quickEditListing.priceHistory.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                  <History className="w-3.5 h-3.5" />
                  {lang === 'ar' ? 'سجل تغييرات السعر السابقة' : 'Price Change History'}
                </p>
                <div className="space-y-1 max-h-24 overflow-y-auto thin-scroll">
                  {quickEditListing.priceHistory.map((h) => (
                    <div key={h.id} className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>
                        <span className="line-through text-slate-400 font-mono-num">
                          {formatSdg(h.oldPriceSdg, lang)}
                        </span>{' '}
                        {lang === 'ar' ? '←' : '→'}{' '}
                        <strong className="text-slate-900 font-mono-num">{formatSdg(h.newPriceSdg, lang)}</strong>
                      </span>
                      <span className="text-slate-400">{tText(h.changedBy, lang)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setQuickEditListing(null)}
                className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={qeState === 'saving' || qeState === 'uncertain'}
                onClick={() => commitQuickEdit()}
                className="h-10 px-5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {qeState === 'saving' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                {lang === 'ar' ? 'حفظ التحديث الفوري' : 'Save Update'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Protected Identity Re-verification Dialog */}
      <ConfirmDialog
        open={reverifyOpen}
        title={lang === 'ar' ? 'طلب إعادة توثيق هوية المتجر' : 'Request Verified Identity Re-verification'}
        description={
          lang === 'ar'
            ? 'اذكر التغيير المطلوب (مثل الاسم القانوني الجديد أو الانتقال إلى ولاية أخرى). ستبقى إعلاناتك الحالية نشطة حتى يراجع فريق التوثيق المستندات الجديدة.'
            : 'Describe the identity update needed (such as a new legal store name or relocating to another state). Our verification team will review your updated proof.'
        }
        confirmLabel={lang === 'ar' ? 'إرسال طلب إعادة التوثيق' : 'Submit Re-verification Request'}
        cancelLabel={lang === 'ar' ? 'إلغاء' : 'Cancel'}
        confirmDisabled={!reverifyNote.trim()}
        onConfirm={() => {
          requestStoreReverification(activeMerchantStore.id, {
            ar: reverifyNote.trim(),
            en: reverifyNote.trim(),
          });
          setReverifyOpen(false);
          setReverifyNote('');
        }}
        onCancel={() => setReverifyOpen(false)}
      >
        <textarea
          rows={3}
          value={reverifyNote}
          onChange={(e) => setReverifyNote(e.target.value)}
          placeholder={
            lang === 'ar'
              ? 'مثال: تحديث اسم المتجر التجاري وفق السجل الجديد...'
              : 'Example: Updating store trade name to match our commercial registration...'
          }
          className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F6B5D]"
        />
      </ConfirmDialog>

      {/* Bulk Price Adjustment Modal */}
      {bulkPriceOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]">
          <form
            onSubmit={handleBulkPriceSubmit}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#0F6B5D]" />
                {lang === 'ar' ? 'تعديل جماعي لأسعار المخزون' : 'Bulk Price Adjustment'}
              </h3>
              <button type="button" onClick={() => setBulkPriceOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setBulkMode('percent')}
                className={`h-9 rounded-lg font-semibold ${
                  bulkMode === 'percent' ? 'bg-white text-[#0F6B5D] shadow-sm' : 'text-slate-600'
                }`}
              >
                {lang === 'ar' ? 'نسبة مئوية (+/- %)' : 'Percentage (+/- %)'}
              </button>
              <button
                type="button"
                onClick={() => setBulkMode('usd_rate')}
                className={`h-9 rounded-lg font-semibold ${
                  bulkMode === 'usd_rate' ? 'bg-white text-[#0F6B5D] shadow-sm' : 'text-slate-600'
                }`}
              >
                {lang === 'ar' ? 'سعر صرف الدولار (USD)' : 'USD → SDG Rate'}
              </button>
            </div>

            {bulkMode === 'percent' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ar' ? 'نسبة التغيير (% — سالب للتخفيض، موجب للزيادة)' : 'Change Percentage (% — negative to discount)'}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={-90}
                  max={500}
                  required
                  dir="ltr"
                  value={bulkPercent}
                  onChange={(e) => setBulkPercent(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ar' ? 'سعر صرف الدولار اليوم (ج.س / 1$)' : 'Exchange Rate (SDG per 1 USD)'}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  dir="ltr"
                  value={bulkUsdRate}
                  onChange={(e) => setBulkUsdRate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  {lang === 'ar'
                    ? 'سيتم تحديث الإعلانات التي تحتوي على "سعر مرجعي بالدولار" تلقائياً.'
                    : 'Applies to all listings that have a Reference USD Price set.'}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ar' ? 'تقريب لأقرب (ج.س)' : 'Round To (SDG)'}
                </label>
                <select
                  value={bulkRoundTo}
                  onChange={(e) => setBulkRoundTo(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono-num"
                >
                  <option value="1">1 SDG</option>
                  <option value="1000">1,000 SDG</option>
                  <option value="5000">5,000 SDG</option>
                  <option value="10000">10,000 SDG</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ar' ? 'نطاق التحديث' : 'Condition Scope'}
                </label>
                <select
                  value={bulkCondition}
                  onChange={(e) => setBulkCondition(e.target.value as 'all' | 'new' | 'used')}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="all">{lang === 'ar' ? 'الكل (جديد ومستعمل)' : 'All Listings'}</option>
                  <option value="new">{lang === 'ar' ? 'الجديد فقط' : 'New Only'}</option>
                  <option value="used">{lang === 'ar' ? 'المستعمل فقط' : 'Used Only'}</option>
                </select>
              </div>
            </div>

            {/* Live Impact Preview */}
            {(() => {
              const roundTo = Math.max(1, Number(bulkRoundTo) || 1000);
              const scoped = storeListings.filter(
                (l) => bulkCondition === 'all' || l.condition === bulkCondition
              );
              const previews = scoped
                .map((l) => {
                  let rawNew: number | null = null;
                  if (bulkMode === 'percent') {
                    const pct = Number(bulkPercent);
                    if (!Number.isNaN(pct)) rawNew = l.priceSdg * (1 + pct / 100);
                  } else {
                    const rate = Number(bulkUsdRate);
                    if (l.usdPrice && l.usdPrice > 0 && rate > 0) rawNew = l.usdPrice * rate;
                  }
                  if (rawNew === null) return null;
                  const nextPrice = Math.max(roundTo, Math.round(rawNew / roundTo) * roundTo);
                  return { listing: l, nextPrice };
                })
                .filter((x): x is { listing: Listing; nextPrice: number } => Boolean(x));
              return (
                <div className="p-3 rounded-xl bg-[#EEF3F0]/80 border border-emerald-200/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      {lang === 'ar' ? 'معاينة التغيير قبل التطبيق' : 'Live Impact Preview'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-[#0F6B5D] tabular-nums">
                      {lang === 'ar' ? `${previews.length} هاتف سيتأثر` : `${previews.length} listings affected`}
                    </span>
                  </div>
                  {previews.slice(0, 3).map(({ listing: l, nextPrice }) => (
                    <div key={l.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-slate-700">{l.model} ({l.storageGb}GB)</span>
                      <span className="shrink-0 font-mono-num">
                        <span className="line-through text-slate-400">{formatSdg(l.priceSdg, lang)}</span>{' '}
                        {lang === 'ar' ? '←' : '→'}{' '}
                        <strong className="text-[#0F6B5D]">{formatSdg(nextPrice, lang)}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBulkPriceOpen(false)}
                className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={bulkBusy}
                className="h-10 px-5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold disabled:opacity-50"
              >
                {bulkBusy
                  ? lang === 'ar'
                    ? 'جاري التحديث...'
                    : 'Updating...'
                  : lang === 'ar'
                    ? 'تطبيق التعديل الجماعي'
                    : 'Apply Bulk Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Store QR Code Poster Modal */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[1px]"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 text-center"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0F6B5D]">
                {lang === 'ar' ? 'ملصق متجرك الموثّق' : 'Verified Store Poster'}
              </span>
              <button type="button" onClick={() => setQrModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              id="qr-print-sheet"
              className="p-6 rounded-2xl border-2 border-[#0F6B5D] bg-gradient-to-b from-teal-50/50 to-white space-y-3"
            >
              <p className="text-xs font-bold text-[#0F6B5D] tracking-wide">
                {lang === 'ar' ? 'موبايلي · Mobiely' : 'Mobiely · موبايلي'}
              </p>
              <h3 className="text-lg font-extrabold text-slate-900">
                {tText(activeMerchantStore.name, lang)}
              </h3>
              <p className="text-xs text-slate-600">
                {formatCity(activeMerchantStore.city, lang)} · {tText(activeMerchantStore.address, lang)}
              </p>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="Store QR Code"
                  className="w-52 h-52 mx-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                />
              )}
              <p className="text-xs font-semibold text-slate-800">
                {lang === 'ar'
                  ? 'امسح الكود لمشاهدة جميع هواتفنا وأسعار اليوم المحدّثة'
                  : "Scan to browse our live phone inventory & today's SDG prices"}
              </p>
              <p dir="ltr" className="text-[10px] font-mono-num text-slate-400 break-all">
                {storePublicUrl}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleCopyStoreUrl}
                className="h-10 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4 text-[#0F6B5D]" />
                {lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `${tText(activeMerchantStore.name, lang)} — ${storePublicUrl}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold flex items-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4 text-emerald-700" />
                {lang === 'ar' ? 'واتساب' : 'WhatsApp'}
              </a>
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`store-${activeMerchantStore.id}-qr.png`}
                  className="h-10 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  {lang === 'ar' ? 'تحميل PNG' : 'Download PNG'}
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="h-10 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                {lang === 'ar' ? 'طباعة الملصق' : 'Print Poster'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Archive / Delete Listing Confirmation */}
      <ConfirmDialog
        open={Boolean(listingToArchive)}
        title={lang === 'ar' ? 'حذف / أرشفة الإعلان؟' : 'Archive / Delete Listing?'}
        description={
          lang === 'ar'
            ? `سيتم إخفاء "${listingToArchive?.model}" فوراً من تطبيق العملاء وإزالته من المخزون النشط.`
            : `This will immediately hide "${listingToArchive?.model}" from customers and archive it.`
        }
        confirmLabel={lang === 'ar' ? 'نعم، حذف الإعلان' : 'Yes, Archive'}
        cancelLabel={lang === 'ar' ? 'إلغاء' : 'Cancel'}
        tone="danger"
        onConfirm={async () => {
          if (listingToArchive) {
            await archiveListing(listingToArchive.id);
          }
          setListingToArchive(null);
        }}
        onCancel={() => setListingToArchive(null)}
      />

      {/* Remove Staff Confirmation */}
      <ConfirmDialog
        open={Boolean(staffToRemove)}
        title={lang === 'ar' ? 'إزالة عضو من فريق المتجر؟' : 'Remove staff member?'}
        description={
          lang === 'ar'
            ? 'سيفقد هذا العضو صلاحية الدخول وتحديث الأسعار أو المخزون فوراً.'
            : 'This staff member will immediately lose access to manage store inventory.'
        }
        confirmLabel={lang === 'ar' ? 'نعم، إزالة الموظف' : 'Yes, Remove'}
        cancelLabel={lang === 'ar' ? 'إلغاء' : 'Cancel'}
        tone="danger"
        onConfirm={() => {
          if (staffToRemove) removeStoreStaff(activeMerchantStore.id, staffToRemove);
          setStaffToRemove(null);
        }}
        onCancel={() => setStaffToRemove(null)}
      />
      {/* Full Listing Edit Modal */}
      {fullEditListing && (
        <Suspense fallback={null}>
          <MerchantListingEditModal
            listing={fullEditListing}
            onClose={() => setFullEditListing(null)}
          />
        </Suspense>
      )}

      {/* Self-Serve Sponsored Ad Request Modal */}
      {adRequestOpen && (
        <Suspense fallback={null}>
          <MerchantAdRequestModal
            storeListings={storeListings}
            defaultCity={activeMerchantStore.city}
            onClose={() => setAdRequestOpen(false)}
          />
        </Suspense>
      )}

      {/* Global Quick-Jump Command Palette (Ctrl+K) */}
      <QuickCommandModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        lang={lang}
        items={commandItems}
        placeholder={{
          ar: 'ابحث عن هاتف، قسم، أو إجراء (مثال: آيفون، سعر الصرف، QR)...',
          en: 'Jump to phone, section, or tool (e.g. iPhone, USD rate, QR)...',
        }}
      />

      {/* Mobile Bottom Quick-Navigation Bar for One-Hand Store Management */}
      {session.authenticated && (
        <nav
          aria-label={lang === 'ar' ? 'التنقل السريع للمتجر' : 'Store quick navigation'}
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-2 py-1.5 grid grid-cols-5 gap-1"
        >
          {(
            [
              { id: 'dashboard', ar: 'الرئيسية', en: 'Home', icon: LayoutDashboard },
              { id: 'inventory', ar: 'المخزون', en: 'Stock', icon: Package },
              { id: 'create_listing', ar: 'إضافة', en: 'Add', icon: Plus, primary: true },
              { id: 'inbox', ar: 'الرسائل', en: 'Inbox', icon: MessageSquare, badge: inboxUnread },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${
                  'primary' in tab && tab.primary
                    ? 'bg-[#0F6B5D] text-white'
                    : active
                      ? 'text-[#0F6B5D] bg-teal-50'
                      : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="truncate">{lang === 'ar' ? tab.ar : tab.en}</span>
                {'badge' in tab && tab.badge > 0 && (
                  <span className="absolute top-0.5 end-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-slate-500"
          >
            <Menu className="w-4 h-4 mb-0.5" />
            <span>{lang === 'ar' ? 'المزيد' : 'More'}</span>
          </button>
        </nav>
      )}
      {priceListOpen && (
        <Suspense fallback={null}>
          <MerchantPriceListModal
            open={priceListOpen}
            lang={lang}
            store={activeMerchantStore}
            listings={storeListings}
            storePublicUrl={storePublicUrl}
            onClose={() => setPriceListOpen(false)}
            onCopied={() =>
              pushToast('success', {
                ar: 'تم نسخ قائمة أسعار اليوم! الصقها مباشرة في حالة أو مجموعات واتساب.',
                en: "Today's price list copied! Paste directly into WhatsApp Status or groups.",
              })
            }
          />
        </Suspense>
      )}

      <ServerConnectionModal
        open={serverModalOpen}
        lang={lang}
        onClose={() => setServerModalOpen(false)}
      />
    </div>
  );
}
