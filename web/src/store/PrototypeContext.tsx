import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import {
  initSystemNotifications,
  listenSystemNotificationTaps,
  showSystemMessageNotification,
  subscribePushToken,
} from '../lib/systemNotifications';
import {
  AdAnalyticsMetadata,
  AdminPermission,
  AdminRole,
  AdminUser,
  AuditLogEntry,
  BilingualText,
  BrandId,
  CityId,
  CustomerNotification,
  CustomerReport,
  DualApprovalRequest,
  IncomingMessageBanner,
  Language,
  Listing,
  LiveChatThread,
  PortalMode,
  PriceAlert,
  RatingReview,
  RatingSummary,
  ReportReasonId,
  ReportTargetType,
  SimulationState,
  SponsoredAd,
  SponsoredAdPaymentStatus,
  SponsoredAdStatus,
  Store,
  StoreStaffMember,
  UsedAvailability,
  VerificationDocument,
} from '../types';
import {
  buildRatingIndex,
  EMPTY_RATING_SUMMARY,
  getPhoneModelRatingKey,
} from '../data/ratingsData';
import {
  api,
  ApiBrand,
  ApiError,
  ApiMe,
  ApiSession,
  getCachedAuth,
  initSessionStorage,
  normalizeSudanPhone,
  setCachedAuth,
} from '../api/client';
import {
  bi,
  mapAdminRole,
  mapAdminUser,
  mapAuditLog,
  mapDualApproval,
  mapListing,
  mapReport,
  mapSponsoredAd,
  mapStore,
} from '../api/mappers';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'warning' | 'error' | 'info';
  text: BilingualText;
}

const FALLBACK_STORE: Store = {
  id: '0',
  name: bi('متجري'),
  city: 'khartoum',
  address: bi(''),
  locationGuidance: bi(''),
  description: bi(''),
  openingHours: bi(''),
  phone: '',
  whatsapp: '',
  contactAvailable: true,
  verificationStatus: 'draft',
  bannerImage: '',
  applicantName: bi(''),
  applicantPhone: '',
  documents: [],
  reviewHistory: [],
  staff: [],
  stats: {
    views7d: 0,
    contactClicks7d: 0,
    dailyViews: ['1', '2', '3', '4', '5', '6', '7'].map((d) => ({
      day: bi(d),
      views: 0,
      contacts: 0,
    })),
  },
};

const FOUNDER_ROLE: AdminRole = {
  id: 'founder',
  name: { ar: 'المؤسس (صلاحيات كاملة)', en: 'Founder (Full Access)' },
  description: { ar: 'صلاحيات كاملة للتوثيق والإشراف والحوكمة', en: 'Full verification, moderation and governance access' },
  permissions: [
    'review_stores',
    'view_private_evidence',
    'moderate_listings',
    'suspend_stores',
    'manage_roles',
    'view_audit_logs',
    'approve_sensitive',
  ],
};

const FALLBACK_ADMIN: AdminUser = {
  id: '0',
  name: bi('Admin'),
  email: '',
  roleId: 'founder',
  city: 'khartoum',
  lastActive: 'Now',
};

interface PrototypeContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  portal: PortalMode;
  setPortal: (portal: PortalMode) => void;
  selectedCity: CityId | 'all';
  setSelectedCity: (city: CityId | 'all') => void;
  hasCompletedCitySelection: boolean;
  setHasCompletedCitySelection: (v: boolean) => void;

  // Live Auth Session & Profile
  session: ApiSession;
  me: ApiMe | null;
  isLoadingLive: boolean;
  loginWithBackend: (payload: { phone?: string; email?: string; password: string }) => Promise<ApiSession>;
  loginWithGoogle: (idToken: string) => Promise<ApiSession>;
  hydrateSession: () => Promise<void>;
  logoutSession: () => Promise<void>;
  updateMeProfile: (payload: { name?: string; preferred_city?: string; preferred_locale?: 'ar' | 'en' }) => Promise<ApiMe>;
  refreshPublicData: () => Promise<void>;
  refreshMerchantData: () => Promise<void>;
  refreshAdminData: () => Promise<void>;
  fetchContactMethods: (listingId: string) => Promise<{ phone_url: string; whatsapp_url: string }>;

  // Entities
  brands: ApiBrand[];
  stores: Store[];
  listings: Listing[];
  adminOverview: {
    stores: number;
    verified_stores: number;
    pending_verifications: number;
    published_listings: number;
    flagged_listings: number;
    open_reports: number;
    pending_approvals: number;
    contact_leads_7d: number;
    active_sponsored_ads?: number;
    ad_revenue_sdg?: number;
  } | null;
  adminRoles: AdminRole[];
  adminUsers: AdminUser[];
  auditLogs: AuditLogEntry[];
  dualApprovals: DualApprovalRequest[];
  sponsoredAds: SponsoredAd[];
  activeOpenAds: SponsoredAd[];
  merchantSponsoredAds: SponsoredAd[];
  saveSponsoredAd: (
    payload: {
      id?: string;
      storeId: string;
      listingId?: string | null;
      titleAr: string;
      titleEn: string;
      subtitleAr: string;
      subtitleEn: string;
      ctaLabelAr: string;
      ctaLabelEn: string;
      badgeAr?: string;
      badgeEn?: string;
      imageUrl: string;
      targetCity: CityId | 'all';
      status: SponsoredAdStatus;
      priority: number;
      skipDelaySec: number;
      paidAmountSdg: number;
      paymentStatus: SponsoredAdPaymentStatus;
      paymentRef?: string;
      startsAt: string;
      endsAt: string;
    }
  ) => Promise<SponsoredAd>;
  toggleSponsoredAdStatus: (adId: string, nextStatus: SponsoredAdStatus) => Promise<void>;
  deleteSponsoredAd: (adId: string) => Promise<void>;
  trackAdImpression: (adId: string, meta?: AdAnalyticsMetadata) => void;
  trackAdClick: (adId: string, meta?: AdAnalyticsMetadata) => void;
  favoriteIds: string[];
  toggleFavorite: (listingId: string) => void;
  archiveListing: (listingId: string) => Promise<void>;
  toggleListingStatus: (listingId: string, nextStatus: 'paused' | 'published') => Promise<void>;
  deleteAdminRole: (roleId: string) => Promise<void>;

  activeMerchantStoreId: string;
  setActiveMerchantStoreId: (id: string) => void;
  activeAdminUserId: string;
  setActiveAdminUserId: (id: string) => void;
  activeMerchantRoleView: 'owner' | 'clerk';
  setActiveMerchantRoleView: (role: 'owner' | 'clerk') => void;

  activeMerchantStore: Store;
  activeAdminUser: AdminUser;
  activeAdminRole: AdminRole;
  hasAdminPermission: (perm: AdminPermission) => boolean;
  publicListings: Listing[];
  cachedPublicListings: Listing[];
  cachedAtLabel: string;
  getStoreById: (id: string) => Store | undefined;

  reviews: RatingReview[];
  getStoreRatingSummary: (storeId: string) => RatingSummary;
  getProductRatingSummary: (listingId: string) => RatingSummary;
  getModelRatingFromProducts: (brand: BrandId, model: string) => RatingSummary;
  submitStoreRating: (storeId: string, rating: number, authorName: string, comment?: string) => void;
  submitProductRating: (
    listingId: string,
    rating: number,
    authorName: string,
    comment?: string
  ) => void;

  customerReports: CustomerReport[];
  submitCustomerReport: (payload: {
    targetType: ReportTargetType;
    targetId: string;
    targetTitle: BilingualText;
    storeId?: string;
    reasonId: ReportReasonId;
    details?: string;
    reporterContact?: string;
  }) => void;
  resolveCustomerReport: (reportId: string, status: 'reviewed' | 'dismissed') => void;

  sim: SimulationState;
  updateSim: (patch: Partial<SimulationState>) => void;
  reconnectAndRefresh: () => void;

  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], text: BilingualText) => void;
  dismissToast: (id: string) => void;

  registerOrUpdateStore: (storeId: string | null, data: Partial<Store>, submitForReview?: boolean) => string;
  updateStoreDocuments: (storeId: string, docs: VerificationDocument[]) => void;
  submitStoreResubmission: (storeId: string, note: BilingualText) => void;
  reviewStoreApplication: (storeId: string, decision: 'approved' | 'changes_requested' | 'rejected', note: BilingualText) => void;

  createOrPublishListing: (
    listing: Omit<Listing, 'id' | 'createdAt' | 'updatedAt' | 'viewsCount' | 'contactClicks' | 'priceHistory' | 'version'>,
    mode: 'draft' | 'publish'
  ) => string;
  updateListingQuick: (
    listingId: string,
    updates: {
      priceSdg?: number;
      stockQty?: number;
      usedAvailability?: UsedAvailability;
      publicationStatus?: Listing['publicationStatus'];
      statusReason?: BilingualText;
      usdPrice?: number | null;
      acceptsTradeIn?: boolean;
    },
    actorName?: BilingualText
  ) => Promise<void>;
  fixAndRepublishListing: (listingId: string) => Promise<void>;
  recordContactClick: (listingId: string, storeId: string) => void;

  updateStoreProfile: (storeId: string, patch: Partial<Store>) => Promise<boolean>;
  requestStoreReverification: (storeId: string, note: BilingualText) => void;
  addStoreStaff: (storeId: string, member: Omit<StoreStaffMember, 'id' | 'addedAt' | 'active'>) => void;
  removeStoreStaff: (storeId: string, staffId: string) => void;

  moderateListing: (listingId: string, action: 'clear' | 'flag' | 'remove', reason: BilingualText) => void;
  suspendStoreDirectOrRequest: (storeId: string, reason: BilingualText, viaDualApproval: boolean) => void;
  saveAdminRole: (role: AdminRole) => void;
  assignAdminRole: (userId: string, roleId: string) => void;
  createDualApprovalRequest: (
    req: Omit<DualApprovalRequest, 'id' | 'createdAt' | 'requesterId' | 'requesterName' | 'status'>
  ) => void;
  resolveDualApproval: (requestId: string, decision: 'approved' | 'rejected', note: BilingualText) => boolean;

  customerDeepLinkListingId: string | null;
  setCustomerDeepLinkListingId: (id: string | null) => void;
  customerDeepLinkStoreId: string | null;
  setCustomerDeepLinkStoreId: (id: string | null) => void;

  chatThreads: LiveChatThread[];
  setChatThreads: React.Dispatch<React.SetStateAction<LiveChatThread[]>>;
  chatThreadsLoaded: boolean;
  messagesUnreadCount: number;
  notifications: CustomerNotification[];
  unreadNotificationsCount: number;
  priceAlerts: PriceAlert[];
  setPriceAlerts: React.Dispatch<React.SetStateAction<PriceAlert[]>>;
  activeOpenThreadKey: string | null;
  setActiveOpenThreadKey: (key: string | null) => void;
  openMessagesRequest: { threadKey: string | null; ts: number } | null;
  requestOpenMessages: (threadKey?: string | null) => void;
  clearOpenMessagesRequest: () => void;
  topMessageAlert: IncomingMessageBanner | null;
  dismissTopMessageAlert: () => void;
  refreshMessagingAndNotifications: () => Promise<void>;
  markChatThreadRead: (mode: 'buyer' | 'merchant', threadKey: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

interface UiPrefsValue {
  lang: Language;
  brokenImages: boolean;
  lowDataMode: boolean;
}

const UiPrefsContext = createContext<UiPrefsValue>({
  lang: 'ar',
  brokenImages: false,
  lowDataMode: false,
});

export function useUiPrefs(): UiPrefsValue {
  return useContext(UiPrefsContext);
}

const PUBLIC_CACHE_KEY = 'sp_public_snapshot_v1';
const PUBLIC_CACHE_TTL_MS = 30 * 60 * 1000;

interface PublicCatalogSnapshot {
  ts: number;
  brands: ApiBrand[];
  stores: Store[];
  listings: Listing[];
}

function readPublicSnapshot(): PublicCatalogSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicCatalogSnapshot;
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > PUBLIC_CACHE_TTL_MS) return null;
    if (!Array.isArray(parsed.listings) || !Array.isArray(parsed.stores)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePublicSnapshotAsync(snapshot: PublicCatalogSnapshot): void {
  if (typeof window === 'undefined') return;
  window.setTimeout(() => {
    try {
      window.localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore quota / storage errors
    }
  }, 250);
}

const PrototypeContext = createContext<PrototypeContextValue | null>(null);

function detectInitialPortal(): PortalMode {
  if (typeof window === 'undefined') return 'customer';
  if (import.meta.env.VITE_APP_MODE === 'mobile') return 'customer';
  const p = window.location.pathname.toLowerCase();
  if (p.endsWith('/merchant') || p.includes('/merchant/')) return 'merchant';
  if (p.endsWith('/admin') || p.includes('/admin/')) return 'admin';
  const h = window.location.hash.replace('#', '').toLowerCase();
  if (h === 'merchant' || h === 'admin' || h === 'customer') return h;
  return 'customer';
}

export function PrototypeProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Language>('ar');
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.theme;
    try {
      window.localStorage.removeItem('sp_theme_v1');
    } catch {
      // ignore
    }
  }, []);
  const [portal, setPortalState] = useState<PortalMode>(detectInitialPortal);
  const [selectedCity, setSelectedCity] = useState<CityId | 'all'>('all');
  const [hasCompletedCitySelection, setHasCompletedCitySelection] = useState<boolean>(true);

  const initialCachedAuth = getCachedAuth();
  const initialPublicSnapshot = useMemo(() => readPublicSnapshot(), []);
  const [session, setSession] = useState<ApiSession>(
    () =>
      initialCachedAuth?.session ?? {
        authenticated: false,
        role: 'guest',
        permissions: [],
        user_id: null,
        merchant: false,
        phone_verified: false,
        email_verified: false,
      }
  );
  const [me, setMe] = useState<ApiMe | null>(() => initialCachedAuth?.me ?? null);
  const [isLoadingLive, setIsLoadingLive] = useState<boolean>(() => !initialPublicSnapshot);

  const [brands, setBrands] = useState<ApiBrand[]>(() => initialPublicSnapshot?.brands ?? []);
  const [stores, setStores] = useState<Store[]>(() => initialPublicSnapshot?.stores ?? []);
  const [listings, setListings] = useState<Listing[]>(() => initialPublicSnapshot?.listings ?? []);
  const [merchantStore, setMerchantStore] = useState<Store>(FALLBACK_STORE);
  const [merchantListings, setMerchantListings] = useState<Listing[]>([]);
  const [adminVerifications, setAdminVerifications] = useState<any[]>([]);
  const [adminOverview, setAdminOverview] = useState<PrototypeContextValue['adminOverview']>(null);
  const [adminRoles, setAdminRoles] = useState<AdminRole[]>([FOUNDER_ROLE]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [dualApprovals, setDualApprovals] = useState<DualApprovalRequest[]>([]);
  const [sponsoredAds, setSponsoredAds] = useState<SponsoredAd[]>([]);
  const [activeOpenAds, setActiveOpenAds] = useState<SponsoredAd[]>([]);
  const [merchantSponsoredAds, setMerchantSponsoredAds] = useState<SponsoredAd[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [reviews, setReviews] = useState<RatingReview[]>([]);
  const [customerReports, setCustomerReports] = useState<CustomerReport[]>([]);
  const [chatThreads, setChatThreads] = useState<LiveChatThread[]>([]);
  const [chatThreadsLoaded, setChatThreadsLoaded] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);
  const [activeOpenThreadKey, setActiveOpenThreadKeyState] = useState<string | null>(null);
  const [openMessagesRequest, setOpenMessagesRequest] = useState<{ threadKey: string | null; ts: number } | null>(null);
  const [topMessageAlert, setTopMessageAlert] = useState<IncomingMessageBanner | null>(null);

  const activeOpenThreadKeyRef = useRef<string | null>(null);
  const setActiveOpenThreadKey = useCallback((key: string | null) => {
    activeOpenThreadKeyRef.current = key;
    setActiveOpenThreadKeyState(key);
  }, []);
  const pollInFlightRef = useRef<boolean>(false);
  const lastPollIdentityRef = useRef<string>('');
  const baselineReadyRef = useRef<boolean>(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const lastIncomingMsgIdByThreadRef = useRef<Map<string, string>>(new Map());
  const prevNotifsSigRef = useRef<string>('');
  const prevAlertsSigRef = useRef<string>('');
  const prevThreadsSigRef = useRef<string>('');
  const alertTimerRef = useRef<number | null>(null);

  const [activeMerchantStoreId, setActiveMerchantStoreId] = useState<string>('0');
  const [activeAdminUserId, setActiveAdminUserId] = useState<string>('0');
  const [activeMerchantRoleView, setActiveMerchantRoleView] = useState<'owner' | 'clerk'>('owner');
  const [customerDeepLinkListingId, setCustomerDeepLinkListingId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('listing');
    } catch {
      return null;
    }
  });
  const [customerDeepLinkStoreId, setCustomerDeepLinkStoreId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('store');
    } catch {
      return null;
    }
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [cachedAtLabel, setCachedAtLabel] = useState<string>('Live');

  const [sim, setSim] = useState<SimulationState>(() => {
    let savedLowData = false;
    try {
      savedLowData = window.localStorage.getItem('sp_low_data_v1') === '1';
    } catch {
      // ignore
    }
    return {
      startupMode: 'ready',
      offlineMode: 'online',
      lowDataMode: savedLowData,
      brokenImages: false,
      skeletonLoading: false,
      submissionOutcome: 'normal',
      merchantSessionExpired: false,
      staffPermissionRevoked: false,
      mobileFrameStyle: 'expanded',
    };
  });

  const pushToast = useCallback((tone: ToastMessage['tone'], text: BilingualText) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const updateSim = useCallback((patch: Partial<SimulationState>) => {
    setSim((prev) => {
      const next = { ...prev, ...patch };
      if (patch.lowDataMode !== undefined) {
        try {
          window.localStorage.setItem('sp_low_data_v1', patch.lowDataMode ? '1' : '0');
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  const setPortal = useCallback((next: PortalMode) => {
    setPortalState(next);
  }, []);

  const refreshPublicData = useCallback(async () => {
    try {
      const fetchAllPages = async <T,>(
        fetcher: (offset: number, limit: number) => Promise<{ data?: T[] }>
      ): Promise<T[]> => {
        const limit = 100;
        const collected: T[] = [];
        for (let page = 0; page < 20; page++) {
          const res = await fetcher(page * limit, limit);
          const batch = res.data || [];
          collected.push(...batch);
          if (batch.length < limit) break;
        }
        return collected;
      };

      const [rawListings, rawStores, brandsRes, adsRes, productRatingsRes] = await Promise.all([
        fetchAllPages((offset, limit) => api.searchListings({ limit, offset })),
        fetchAllPages((offset, limit) => api.getFeaturedStores({ limit, offset })),
        api.getBrands(),
        api.getActiveAds().catch(() => ({ data: [] })),
        api.getAllProductRatings().catch(() => ({ data: [] })),
      ]);
      const mappedListings = rawListings.map(mapListing);
      const mappedStores = rawStores.map((s: any) => mapStore(s));
      const loadedBrands = brandsRes.data || [];
      setListings((prev) => {
        const byId = new Map(mappedListings.map((l) => [l.id, l]));
        for (const item of prev) {
          if (!byId.has(item.id) && item.publicationStatus === 'flagged') {
            byId.set(item.id, item);
          }
        }
        return Array.from(byId.values());
      });
      setStores((prev) => {
        const byId = new Map(mappedStores.map((s) => [s.id, s]));
        for (const st of prev) {
          if (!byId.has(st.id) && st.verificationStatus !== 'verified') {
            byId.set(st.id, st);
          }
        }
        return Array.from(byId.values());
      });
      setBrands(loadedBrands);
      setActiveOpenAds((adsRes.data || []).map(mapSponsoredAd));
      setCachedAtLabel(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      writePublicSnapshotAsync({
        ts: Date.now(),
        brands: loadedBrands,
        stores: mappedStores,
        listings: mappedListings,
      });

      // Load live product ratings immediately, then hydrate top store ratings non-blocking
      const productReviews: RatingReview[] = [];
      for (const item of productRatingsRes.data || []) {
        const listingIdStr = String(item.listing_id);
        const brandSlug = String(item.brand_slug || '').toLowerCase();
        const modelName = String(item.model_name || '');
        productReviews.push({
          id: `pr-${item.id}`,
          targetType: 'product',
          targetId: listingIdStr,
          listingId: listingIdStr,
          modelKey: brandSlug && modelName ? getPhoneModelRatingKey(brandSlug, modelName) : undefined,
          storeId: item.store_id ? String(item.store_id) : undefined,
          storeName: item.store_name || undefined,
          rating: Number(item.stars || 5),
          authorName: item.author_name || 'Customer',
          comment: item.comment || undefined,
          createdAt: String(item.created_at || '').slice(0, 10),
        });
      }
      setReviews((prev) => {
        const existingStoreReviews = prev.filter((r) => r.targetType === 'store');
        return [...productReviews, ...existingStoreReviews];
      });

      // Hydrate store ratings in background so startup isn't blocked by 10 extra HTTP calls
      void Promise.all(
        mappedStores.slice(0, 10).map(async (st: Store) => {
          try {
            const r = await api.getStoreRatings(st.id);
            return (r.data || []).map(
              (item: any): RatingReview => ({
                id: `sr-${item.id}`,
                targetType: 'store',
                targetId: st.id,
                rating: item.stars,
                authorName: item.author_name || 'Customer',
                comment: item.comment || undefined,
                createdAt: String(item.created_at || '').slice(0, 10),
              })
            );
          } catch {
            return [] as RatingReview[];
          }
        })
      ).then((nestedStoreReviews) => {
        const storeReviews = nestedStoreReviews.flat();
        if (storeReviews.length > 0) {
          setReviews([...productReviews, ...storeReviews]);
        }
      });
    } catch {
      // Preserve existing/cached catalog on transient offline failures
    }
  }, []);

  const refreshMerchantData = useCallback(async () => {
    try {
      const [storeRes, staffRes, listingsRes, adsRes] = await Promise.all([
        api.getMyStore(),
        api.getMyStaff().catch(() => ({ data: [] })),
        api.getMyListings().catch(() => ({ data: [] })),
        api.getMyStoreAds().catch(() => ({ data: { campaigns: [] } })),
      ]);
      let dailyViews: { day: BilingualText; views: number; contacts: number }[] = [];
      let dashStats = { views: 0, contact_leads: 0 };
      if (storeRes.data?.status === 'verified') {
        try {
          const dash = await api.getMyDashboard();
          if (dash.data) {
            const contactsByDay = new Map<string, number>();
            for (const c of dash.data.daily_contacts || []) {
              contactsByDay.set(String(c.day || ''), Number(c.count || 0));
            }
            dailyViews = (dash.data.daily_views || []).map((d: any) => ({
              day: bi(String(d.day || '').slice(5)),
              views: Number(d.count || 0),
              contacts: contactsByDay.get(String(d.day || '')) ?? 0,
            }));
            dashStats = { views: dash.data.views || 0, contact_leads: dash.data.contact_leads || 0 };
          }
        } catch {
          // ignore transient dashboard errors
        }
      }
      const staffList: StoreStaffMember[] = (staffRes.data || []).map((m: any) => ({
        id: String(m.id),
        name: bi(m.name),
        phone: m.phone || '',
        role: m.role === 'owner' ? 'owner' : m.role === 'manager' ? 'manager' : 'clerk',
        active: true,
        addedAt: (m.created_at || '').slice(0, 10),
      }));
      const mapped = mapStore(storeRes.data, staffList, dailyViews);
      mapped.stats.views7d = dashStats.views;
      mapped.stats.contactClicks7d = dashStats.contact_leads;
      setMerchantStore(mapped);
      setActiveMerchantStoreId(mapped.id);
      setMerchantListings((listingsRes.data || []).map(mapListing));
      setMerchantSponsoredAds((adsRes.data?.campaigns || []).map(mapSponsoredAd));
      // Merge merchant store into stores list
      setStores((prev) => {
        const exists = prev.some((s) => s.id === mapped.id);
        return exists ? prev.map((s) => (s.id === mapped.id ? mapped : s)) : [mapped, ...prev];
      });
    } catch {
      // not a merchant or unauthenticated
    }
  }, []);

  const refreshAdminData = useCallback(async () => {
    try {
      const [overviewRes, verifRes, modRes, repRes, rolesRes, usersRes, apprRes, auditRes, adminAdsRes] = await Promise.all([
        api.getAdminOverview().catch(() => ({ data: null })),
        api.getAdminVerifications().catch(() => ({ data: [] })),
        api.getModerationQueue().catch(() => ({ data: [] })),
        api.getAdminReports('all').catch(() => ({ data: [] })),
        api.getAdminRoles().catch(() => ({ data: [] })),
        api.getAdminUsers().catch(() => ({ data: [] })),
        api.getDualApprovals('all').catch(() => ({ data: [] })),
        api.getAuditEvents().catch(() => ({ data: [] })),
        api.getAdminAds().catch(() => ({ data: [] })),
      ]);
      if (overviewRes.data) {
        const ov: any = overviewRes.data;
        setAdminOverview({
          ...ov,
          published_listings: ov.published_listings ?? ov.active_listings ?? 0,
          contact_leads_7d: ov.contact_leads_7d ?? ov.contact_leads ?? 0,
        });
      }
      const verifs = verifRes.data || [];
      setAdminVerifications(verifs);
      // Merge pending verification stores into stores list for A-03/A-04
      if (verifs.length > 0) {
        setStores((prev) => {
          const byId = new Map(prev.map((s) => [s.id, s]));
          for (const v of verifs) {
            const p = v.profile || {};
            const sid = String(v.store_id);
            byId.set(sid, {
              ...(byId.get(sid) || FALLBACK_STORE),
              id: sid,
              name: bi(p.name || `Store #${sid}`),
              city: (p.city || 'khartoum') as CityId,
              address: bi(p.address || ''),
              phone: p.phone || '',
              whatsapp: p.whatsapp || '',
              verificationStatus: v.status === 'pending_verification' ? 'submitted' : 'verified',
              submittedAt: v.submitted_at,
              ...({ _verificationId: v.id, _verificationVersion: v.version } as any),
            });
          }
          return Array.from(byId.values());
        });
      }
      if ((modRes.data || []).length > 0) {
        setListings((prev) => {
          const byId = new Map(prev.map((l) => [l.id, l]));
          for (const raw of modRes.data) {
            const mapped = mapListing(raw);
            byId.set(mapped.id, mapped);
          }
          return Array.from(byId.values());
        });
      }
      setCustomerReports((repRes.data || []).map(mapReport));
      const mappedRoles = [FOUNDER_ROLE, ...(rolesRes.data || []).map(mapAdminRole)];
      setAdminRoles(mappedRoles);
      const mappedUsers = (usersRes.data || []).map(mapAdminUser);
      if (mappedUsers.length > 0) {
        setAdminUsers(mappedUsers);
        setActiveAdminUserId(mappedUsers[0].id);
      }
      setDualApprovals((apprRes.data || []).map(mapDualApproval));
      setAuditLogs((auditRes.data || []).map(mapAuditLog));
      setSponsoredAds((adminAdsRes.data || []).map(mapSponsoredAd));
    } catch {
      // ignore if not admin
    }
  }, []);

  const hydrateSession = useCallback(async () => {
    // Run public catalog fetch in parallel with session hydration (no cold-start waterfall)
    const publicPromise = refreshPublicData();
    try {
      await initSessionStorage();
      const nativeCached = getCachedAuth();
      if (nativeCached) {
        setSession(nativeCached.session);
        if (nativeCached.me) setMe(nativeCached.me);
      }
      const sess = await api.getSession();
      setSession(sess);
      if (sess.authenticated) {
        const [meResult, favResult] = await Promise.allSettled([
          api.getMe(),
          api.getFavorites(),
        ]);
        const fetchedMe: ApiMe | null =
          meResult.status === 'fulfilled'
            ? meResult.value.data
            : nativeCached?.me ?? null;
        setMe(fetchedMe);
        setCachedAuth({ session: sess, me: fetchedMe });
        if (favResult.status === 'fulfilled') {
          const ids = (favResult.value.data || []).map((l: any) =>
            String(typeof l === 'object' ? l.id : l)
          );
          setFavoriteIds(ids);
        }
      } else {
        setMe(null);
        setCachedAuth(null);
      }
    } catch {
      // offline or unreachable — preserve cached session/me so user isn't kicked out
    } finally {
      await publicPromise;
      setIsLoadingLive(false);
    }
  }, [refreshPublicData]);

  useEffect(() => {
    hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    if (portal === 'merchant' && session.authenticated && (session.merchant || session.role === 'merchant')) {
      refreshMerchantData();
    } else if (portal === 'admin' && session.authenticated && session.role === 'admin') {
      refreshAdminData();
    }
  }, [portal, session, refreshMerchantData, refreshAdminData]);

  const loginWithBackend = useCallback(
    async (payload: { phone?: string; email?: string; password: string }) => {
      const clean = payload.phone
        ? { phone: normalizeSudanPhone(payload.phone), password: payload.password }
        : { email: payload.email?.trim(), password: payload.password };
      const sess = await api.login(clean);
      setSession(sess);
      let fetchedMe: ApiMe | null = null;
      try {
        const meRes = await api.getMe();
        fetchedMe = meRes.data;
        setMe(fetchedMe);
      } catch {
        setMe(null);
      }
      setCachedAuth({ session: sess, me: fetchedMe });
      api
        .getFavorites()
        .then((favRes) => {
          const ids = (favRes.data || []).map((l: any) => String(typeof l === 'object' ? l.id : l));
          setFavoriteIds(ids);
        })
        .catch(() => {});
      if (sess.merchant || sess.role === 'merchant') await refreshMerchantData();
      if (sess.role === 'admin') await refreshAdminData();
      return sess;
    },
    [refreshMerchantData, refreshAdminData]
  );

  const loginWithGoogle = useCallback(
    async (idToken: string) => {
      const sess = await api.loginGoogle(idToken);
      setSession(sess);
      const meRes = await api.getMe().catch(() => null);
      const fetchedMe = meRes ? meRes.data : null;
      if (fetchedMe) setMe(fetchedMe);
      setCachedAuth({ session: sess, me: fetchedMe });
      return sess;
    },
    []
  );

  const logoutSession = useCallback(async () => {
    await api.logout().catch(() => {});
    setCachedAuth(null);
    setSession({
      authenticated: false,
      role: 'guest',
      permissions: [],
      user_id: null,
      merchant: false,
      phone_verified: false,
      email_verified: false,
    });
    setMe(null);
    setFavoriteIds([]);
    setMerchantStore(FALLBACK_STORE);
    setMerchantListings([]);
    setMerchantSponsoredAds([]);
    setAdminOverview(null);
    setAdminVerifications([]);
    setAdminRoles([FOUNDER_ROLE]);
    setAdminUsers([]);
    setAuditLogs([]);
    setDualApprovals([]);
    setSponsoredAds([]);
    setChatThreads([]);
    setChatThreadsLoaded(false);
    setNotifications([]);
    setPriceAlerts([]);
    setTopMessageAlert(null);
    setActiveOpenThreadKey(null);
  }, [setActiveOpenThreadKey]);

  const dismissTopMessageAlert = useCallback(() => {
    if (alertTimerRef.current !== null) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
    setTopMessageAlert(null);
  }, []);

  const langRef = useRef(lang);
  langRef.current = lang;

  const showTopMessageAlert = useCallback((banner: IncomingMessageBanner) => {
    if (alertTimerRef.current !== null) {
      window.clearTimeout(alertTimerRef.current);
    }
    setTopMessageAlert(banner);
    alertTimerRef.current = window.setTimeout(() => {
      setTopMessageAlert((cur) => (cur?.id === banner.id ? null : cur));
      alertTimerRef.current = null;
    }, 7000);
    const activeLang = langRef.current;
    void showSystemMessageNotification({
      id: banner.id,
      title: activeLang === 'ar' ? banner.titleAr : banner.titleEn,
      body: activeLang === 'ar' ? banner.bodyAr : banner.bodyEn,
      threadKey: banner.threadKey ?? undefined,
      storeId: banner.storeId ?? undefined,
    });
  }, []);

  const requestOpenMessages = useCallback((threadKey?: string | null) => {
    setOpenMessagesRequest({ threadKey: threadKey || null, ts: Date.now() });
  }, []);

  const clearOpenMessagesRequest = useCallback(() => {
    setOpenMessagesRequest(null);
  }, []);

  const isMerchantSession = Boolean(
    session.authenticated && (session.merchant || session.role === 'merchant')
  );
  const messagingMode: 'merchant' | 'buyer' = isMerchantSession ? 'merchant' : 'buyer';
  const pollIdentity = `${session.authenticated}:${session.user_id ?? 'anon'}:${messagingMode}`;

  const simOfflineRef = useRef(sim.offlineMode);
  simOfflineRef.current = sim.offlineMode;

  const markChatThreadRead = useCallback(
    async (mode: 'buyer' | 'merchant', threadKey: string) => {
      if (!threadKey) return;
      const notifType = mode === 'merchant' ? 'new_message' : 'chat_reply';
      setChatThreads((prev) =>
        prev.map((t) => (t.thread_key === threadKey ? { ...t, unread_count: 0 } : t))
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n.threadKey === threadKey && n.type === notifType ? { ...n, read: true } : n
        )
      );
      try {
        if (mode === 'merchant') {
          await api.markStoreChatRead(threadKey);
        } else {
          await api.markBuyerChatRead(threadKey);
        }
      } catch {
        // Ignore transient network failure
      }
    },
    []
  );

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await api.markNotificationsRead();
    } catch {
      // ignore
    }
  }, []);

  const refreshMessagingAndNotifications = useCallback(async () => {
    if (pollInFlightRef.current || simOfflineRef.current !== 'online') return;
    pollInFlightRef.current = true;
    const identitySnapshot = pollIdentity;
    try {
      const [notifsRes, alertsRes, chatsRes] = await Promise.all([
        api.getNotifications().catch(() => null),
        api.getPriceAlerts().catch(() => null),
        (messagingMode === 'merchant'
          ? api.getMyStoreChats()
          : session.authenticated
            ? api.getMyBuyerChats()
            : Promise.resolve(null)
        ).catch(() => null),
      ]);
      if (lastPollIdentityRef.current !== identitySnapshot) return;

      const mappedNotifs: CustomerNotification[] | null = notifsRes
        ? (notifsRes.data || []).map((n: any) => ({
            id: String(n.id),
            type: n.type || 'system',
            titleAr: n.title_ar || n.titleAr || '',
            titleEn: n.title_en || n.titleEn || '',
            bodyAr: n.body_ar || n.bodyAr || '',
            bodyEn: n.body_en || n.bodyEn || '',
            listingId: n.listing_id != null ? String(n.listing_id) : undefined,
            storeId: n.store_id != null ? String(n.store_id) : undefined,
            threadKey: n.thread_key ? String(n.thread_key) : undefined,
            read: Boolean(n.read),
            createdAt: n.created_at || new Date().toISOString(),
          }))
        : null;

      const mappedAlerts: PriceAlert[] | null = alertsRes
        ? (alertsRes.data || []).map((a: any) => ({
            id: String(a.id),
            listingId: String(a.listing_id),
            model: a.model || a.model_title || '',
            targetPriceSdg: a.target_price_sdg != null ? Number(a.target_price_sdg) : null,
            initialPriceSdg: Number(a.initial_price_sdg ?? a.current_price_sdg ?? 0),
            createdAt: a.created_at || new Date().toISOString(),
          }))
        : null;

      const incomingRole = messagingMode === 'merchant' ? 'customer' : 'store';
      const activeKey = activeOpenThreadKeyRef.current;

      const rawThreads: LiveChatThread[] | null = chatsRes
        ? (chatsRes.data || []).map((t: any) => ({
            ...t,
            unread_count:
              activeKey && t.thread_key === activeKey ? 0 : Number(t.unread_count || 0),
          }))
        : null;

      if (rawThreads && activeKey) {
        const original = (chatsRes?.data || []).find((t: any) => t.thread_key === activeKey);
        if (original && Number(original.unread_count || 0) > 0) {
          if (messagingMode === 'merchant') {
            api.markStoreChatRead(activeKey).catch(() => {});
          } else {
            api.markBuyerChatRead(activeKey).catch(() => {});
          }
        }
      }

      const finalNotifs =
        mappedNotifs && activeKey
          ? mappedNotifs.map((n) =>
              n.threadKey === activeKey &&
              (n.type === 'new_message' || n.type === 'chat_reply')
                ? { ...n, read: true }
                : n
            )
          : mappedNotifs;

      if (!baselineReadyRef.current) {
        if (finalNotifs) {
          for (const n of finalNotifs) seenNotifIdsRef.current.add(n.id);
        }
        if (rawThreads) {
          for (const t of rawThreads) {
            const incomingMsgs = (t.messages || []).filter(
              (m) => m.sender_role === incomingRole && !m.is_auto_reply
            );
            if (incomingMsgs.length > 0) {
              lastIncomingMsgIdByThreadRef.current.set(
                t.thread_key,
                String(incomingMsgs[incomingMsgs.length - 1].id)
              );
            }
          }
        }
        if (finalNotifs !== null || rawThreads !== null) {
          baselineReadyRef.current = true;
        }
      } else {
        const alertedThreadKeys = new Set<string>();
        if (finalNotifs) {
          for (const n of finalNotifs) {
            if (
              !n.read &&
              (n.type === 'new_message' || n.type === 'chat_reply') &&
              !seenNotifIdsRef.current.has(n.id) &&
              !(n.threadKey && activeKey === n.threadKey)
            ) {
              if (n.threadKey) alertedThreadKeys.add(n.threadKey);
              showTopMessageAlert({
                id: n.id,
                titleAr: n.titleAr,
                titleEn: n.titleEn,
                bodyAr: n.bodyAr,
                bodyEn: n.bodyEn,
                threadKey: n.threadKey,
                storeId: n.storeId,
                createdAt: n.createdAt,
              });
              break;
            }
          }
          for (const n of finalNotifs) seenNotifIdsRef.current.add(n.id);
        }

        if (rawThreads) {
          for (const t of rawThreads) {
            const incomingMsgs = (t.messages || []).filter(
              (m) => m.sender_role === incomingRole && !m.is_auto_reply
            );
            if (incomingMsgs.length > 0) {
              const latest = incomingMsgs[incomingMsgs.length - 1];
              const latestId = String(latest.id);
              const prevId = lastIncomingMsgIdByThreadRef.current.get(t.thread_key);
              if (
                latestId !== prevId &&
                t.unread_count > 0 &&
                !alertedThreadKeys.has(t.thread_key) &&
                activeKey !== t.thread_key
              ) {
                const peer =
                  messagingMode === 'merchant'
                    ? t.customer_name || 'عميل جديد'
                    : t.store_name || t.customer_name || 'المتجر';
                const peerEn =
                  messagingMode === 'merchant'
                    ? t.customer_name || 'Customer'
                    : t.store_name || t.customer_name || 'Store';
                showTopMessageAlert({
                  id: `msg-${t.thread_key}-${latestId}`,
                  titleAr: `رسالة جديدة من ${peer}`,
                  titleEn: `New message from ${peerEn}`,
                  bodyAr: latest.text,
                  bodyEn: latest.text,
                  threadKey: t.thread_key,
                  storeId: String(t.store_id),
                  createdAt: latest.created_at,
                });
                alertedThreadKeys.add(t.thread_key);
              }
              lastIncomingMsgIdByThreadRef.current.set(t.thread_key, latestId);
            }
          }
        }
      }

      if (finalNotifs !== null) {
        const sig = finalNotifs.map((n) => `${n.id}:${n.read ? 1 : 0}`).join('|');
        if (sig !== prevNotifsSigRef.current) {
          prevNotifsSigRef.current = sig;
          setNotifications(finalNotifs);
        }
      }
      if (mappedAlerts !== null) {
        const sig = mappedAlerts
          .map((a) => `${a.id}:${a.targetPriceSdg ?? ''}:${a.initialPriceSdg}`)
          .join('|');
        if (sig !== prevAlertsSigRef.current) {
          prevAlertsSigRef.current = sig;
          setPriceAlerts(mappedAlerts);
        }
      }
      if (rawThreads !== null) {
        const sig = rawThreads
          .map((t) => {
            const msgs = t.messages || [];
            const lastId = msgs.length > 0 ? msgs[msgs.length - 1].id : '';
            return `${t.thread_key}:${t.unread_count}:${msgs.length}:${lastId}`;
          })
          .join('|');
        if (sig !== prevThreadsSigRef.current) {
          prevThreadsSigRef.current = sig;
          setChatThreads(rawThreads);
        }
        setChatThreadsLoaded((prev) => (prev ? prev : true));
      }
    } finally {
      pollInFlightRef.current = false;
    }
  }, [messagingMode, pollIdentity, showTopMessageAlert]);

  useEffect(() => {
    if (lastPollIdentityRef.current !== pollIdentity) {
      lastPollIdentityRef.current = pollIdentity;
      baselineReadyRef.current = false;
      seenNotifIdsRef.current.clear();
      lastIncomingMsgIdByThreadRef.current.clear();
      prevNotifsSigRef.current = '';
      prevAlertsSigRef.current = '';
      prevThreadsSigRef.current = '';
      setChatThreadsLoaded(false);
      setTopMessageAlert(null);
    }
    refreshMessagingAndNotifications();

    // FCM handles background push; poll gently at 15s only when foregrounded & visible
    const intervalId = window.setInterval(() => {
      if (simOfflineRef.current !== 'online') return;
      if (document.visibilityState !== 'visible') return;
      refreshMessagingAndNotifications();
    }, 15000);

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshMessagingAndNotifications();
      }
    };
    const handleFocus = () => {
      refreshMessagingAndNotifications();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisible);

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) refreshMessagingAndNotifications();
    })
      .then((h) => {
        appStateHandle = h;
      })
      .catch(() => {});

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisible);
      appStateHandle?.remove().catch(() => {});
    };
  }, [pollIdentity, refreshMessagingAndNotifications]);

  useEffect(() => {
    const handleIncomingUrl = (rawUrl?: string | null) => {
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        const storeParam = parsed.searchParams.get('store');
        const listingParam = parsed.searchParams.get('listing');
        if (storeParam) {
          setPortal('customer');
          setCustomerDeepLinkStoreId(storeParam);
          return;
        }
        if (listingParam) {
          setPortal('customer');
          setCustomerDeepLinkListingId(listingParam);
          return;
        }
        if (parsed.protocol === 'sd.sudanphones.app:') {
          const segments = `${parsed.hostname}${parsed.pathname}`.split('/').filter(Boolean);
          if (segments[0] === 'store' && segments[1]) {
            setPortal('customer');
            setCustomerDeepLinkStoreId(segments[1]);
          } else if (segments[0] === 'listing' && segments[1]) {
            setPortal('customer');
            setCustomerDeepLinkListingId(segments[1]);
          }
        }
      } catch {
        // Ignore malformed deep link URL
      }
    };

    CapApp.getLaunchUrl()
      .then((launch) => handleIncomingUrl(launch?.url))
      .catch(() => {});

    let urlOpenHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('appUrlOpen', ({ url }) => {
      handleIncomingUrl(url);
    })
      .then((h) => {
        urlOpenHandle = h;
      })
      .catch(() => {});

    return () => {
      urlOpenHandle?.remove().catch(() => {});
    };
  }, []);

  useEffect(() => {
    void initSystemNotifications();
    return subscribePushToken((token) => {
      api.registerPushToken(token, 'android').catch(() => {});
    });
  }, [session.authenticated, session.user_id]);

  useEffect(() => {
    return listenSystemNotificationTaps(
      ({ threadKey }) => {
        dismissTopMessageAlert();
        requestOpenMessages(threadKey || null);
      },
      () => {
        void refreshMessagingAndNotifications();
      }
    );
  }, [dismissTopMessageAlert, requestOpenMessages, refreshMessagingAndNotifications]);

  const messagesUnreadCount = useMemo(
    () => chatThreads.reduce((sum, t) => sum + Number(t.unread_count || 0), 0),
    [chatThreads]
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const updateMeProfile = useCallback(
    async (payload: { name?: string; preferred_city?: string; preferred_locale?: 'ar' | 'en' }) => {
      const res = await api.updateMe(payload);
      setMe(res.data);
      setCachedAuth({ session, me: res.data });
      return res.data;
    },
    [session]
  );

  const fetchContactMethods = useCallback(async (listingId: string) => {
    const res = await api.getContactMethods(listingId);
    return res.data;
  }, []);

  const allListings = useMemo(() => {
    if (portal === 'merchant' && merchantListings.length > 0) {
      const byId = new Map(listings.map((l) => [l.id, l]));
      for (const ml of merchantListings) byId.set(ml.id, ml);
      return Array.from(byId.values());
    }
    return listings;
  }, [portal, listings, merchantListings]);

  const publicListings = useMemo(() => {
    const verifiedIds = new Set(stores.filter((s) => s.verificationStatus === 'verified').map((s) => s.id));
    return listings.filter((l) => {
      if (verifiedIds.size > 0 && !verifiedIds.has(l.storeId)) return false;
      if (l.publicationStatus !== 'published') return false;
      if (l.condition === 'new' && (l.stockQty ?? 0) <= 0) return false;
      if (l.condition === 'used' && l.usedAvailability && l.usedAvailability !== 'available') return false;
      return true;
    });
  }, [listings, stores]);

  const activeMerchantStore = useMemo(() => {
    if (merchantStore.id !== '0') return merchantStore;
    return stores.find((s) => s.id === activeMerchantStoreId) || stores[0] || FALLBACK_STORE;
  }, [merchantStore, stores, activeMerchantStoreId]);

  const activeAdminUser = useMemo(() => {
    if (me && session.role === 'admin') {
      const matched = adminUsers.find((u) => u.id === String(me.id));
      if (matched) return matched;
      return {
        ...FALLBACK_ADMIN,
        id: String(me.id),
        name: bi(me.name || 'Admin'),
        email: me.email || '',
        roleId: me.is_founder ? 'founder' : (me.admin_role_name || 'delegated'),
      };
    }
    return adminUsers.find((u) => u.id === activeAdminUserId) || adminUsers[0] || FALLBACK_ADMIN;
  }, [me, session.role, adminUsers, activeAdminUserId]);

  const activeAdminRole = useMemo(() => {
    if (me && session.role === 'admin') {
      if (me.is_founder) return FOUNDER_ROLE;
      const perms = (me.admin_permissions || []) as AdminPermission[];
      const roleLabel = me.admin_role_name || 'Operations Staff';
      return {
        id: roleLabel.toLowerCase().replace(/\s+/g, '_'),
        name: bi(roleLabel),
        description: bi(roleLabel),
        permissions: perms,
        isSystemFounder: false,
      };
    }
    return adminRoles.find((r) => r.id === activeAdminUser.roleId) || FOUNDER_ROLE;
  }, [me, session.role, adminRoles, activeAdminUser]);

  const hasAdminPermission = useCallback(
    (perm: AdminPermission) => {
      if (session.role !== 'admin') return false;
      if (me?.is_founder) return true;
      if (me && Array.isArray(me.admin_permissions)) {
        const granted = new Set(me.admin_permissions);
        if (granted.has(perm)) return true;
        if (perm === 'review_stores' && granted.has('verify_stores')) return true;
        if (perm === 'view_audit_logs' && granted.has('view_audit')) return true;
        return false;
      }
      return activeAdminRole.id === 'founder' || activeAdminRole.permissions.includes(perm);
    },
    [session.role, me, activeAdminRole]
  );

  const storesByIdMap = useMemo(() => {
    const map = new Map<string, Store>();
    for (const s of stores) {
      map.set(s.id, s);
    }
    return map;
  }, [stores]);

  const ratingIndex = useMemo(
    () => buildRatingIndex(reviews, listings),
    [reviews, listings]
  );

  const getStoreById = useCallback(
    (id: string) => storesByIdMap.get(id),
    [storesByIdMap]
  );

  const getStoreRatingSummary = useCallback(
    (storeId: string) => ratingIndex.byStore.get(storeId) ?? EMPTY_RATING_SUMMARY,
    [ratingIndex]
  );

  const getProductRatingSummary = useCallback(
    (listingId: string) => ratingIndex.byProduct.get(listingId) ?? EMPTY_RATING_SUMMARY,
    [ratingIndex]
  );

  const getModelRatingFromProducts = useCallback(
    (brand: BrandId, model: string) =>
      ratingIndex.byModel.get(getPhoneModelRatingKey(brand, model)) ?? EMPTY_RATING_SUMMARY,
    [ratingIndex]
  );

  const submitStoreRating = useCallback(
    (storeId: string, rating: number, authorName: string, comment?: string) => {
      if (!session.authenticated) {
        pushToast('warning', {
          ar: 'يرجى تسجيل الدخول بحسابك أولاً لإضافة تقييم.',
          en: 'Please sign in with your account first to submit a rating.',
        });
        return;
      }
      const resolvedAuthor = authorName.trim() || me?.name || 'Customer';
      api
        .submitStoreRating(storeId, rating, comment || '', resolvedAuthor)
        .then(() => {
          setReviews((prev) => [
            {
              id: `sr-${Date.now()}`,
              targetType: 'store',
              targetId: storeId,
              rating,
              authorName: resolvedAuthor,
              comment: comment?.trim() || undefined,
              createdAt: new Date().toISOString().slice(0, 10),
            },
            ...prev.filter((r) => !(r.targetType === 'store' && r.targetId === storeId && r.authorName === resolvedAuthor)),
          ]);
          pushToast('success', { ar: 'تم حفظ تقييم المتجر في قاعدة البيانات.', en: 'Store rating saved to database.' });
        })
        .catch((err: ApiError) => {
          pushToast('error', { ar: err.message, en: err.message });
        });
    },
    [session.authenticated, me, pushToast]
  );

  const submitProductRating = useCallback(
    (listingId: string, rating: number, authorName: string, comment?: string) => {
      if (!session.authenticated) {
        pushToast('warning', {
          ar: 'يرجى تسجيل الدخول بحسابك أولاً لإضافة تقييم.',
          en: 'Please sign in with your account first to submit a rating.',
        });
        return;
      }
      const targetListing = listings.find((l) => l.id === listingId);
      const targetStore = targetListing ? stores.find((s) => s.id === targetListing.storeId) : undefined;
      const resolvedAuthor = authorName.trim() || me?.name || 'Customer';

      api
        .submitProductRating(listingId, rating, comment || '', resolvedAuthor)
        .then((res) => {
          const saved = res?.data;
          const modelKey =
            saved?.brand_slug && saved?.model_name
              ? getPhoneModelRatingKey(saved.brand_slug, saved.model_name)
              : targetListing
                ? getPhoneModelRatingKey(targetListing.brand, targetListing.model)
                : undefined;

          setReviews((prev) => [
            {
              id: saved?.id ? `pr-${saved.id}` : `pr-${Date.now()}`,
              targetType: 'product',
              targetId: listingId,
              listingId,
              modelKey,
              storeId: targetListing?.storeId,
              storeName: saved?.store_name || (targetStore ? `${targetStore.name.ar} — ${targetStore.name.en}` : undefined),
              rating: saved?.stars ?? rating,
              authorName: saved?.author_name || resolvedAuthor,
              comment: comment?.trim() || undefined,
              createdAt: String(saved?.created_at || new Date().toISOString()).slice(0, 10),
            },
            ...prev,
          ]);
          pushToast('success', {
            ar: 'تم حفظ تقييم المنتج وتحديث تقييم الموديل تلقائياً.',
            en: 'Product rating saved and linked model rating updated automatically.',
          });
        })
        .catch((err: ApiError) => {
          pushToast('error', { ar: err.message, en: err.message });
        });
    },
    [listings, stores, me, pushToast]
  );

  const submitCustomerReport = useCallback(
    (payload: {
      targetType: ReportTargetType;
      targetId: string;
      targetTitle: BilingualText;
      storeId?: string;
      reasonId: ReportReasonId;
      details?: string;
      reporterContact?: string;
    }) => {
      if (!session.authenticated) {
        pushToast('warning', {
          ar: 'يرجى تسجيل الدخول بحسابك أولاً لإرسال بلاغ.',
          en: 'Please sign in with your account first to submit a report.',
        });
        return;
      }
      api
        .submitReport({
          target_type: payload.targetType,
          target_id: Number(payload.targetId),
          reason: payload.reasonId,
          details: payload.details?.trim() || payload.reasonId,
          reporter_contact: payload.reporterContact?.trim() || '',
        })
        .then(() => {
          pushToast('success', {
            ar: 'تم إرسال البلاغ بنجاح إلى فريق المراجعة.',
            en: 'Report submitted to the moderation team.',
          });
        })
        .catch((err: ApiError) => {
          pushToast('error', { ar: err.message, en: err.message });
        });
    },
    [pushToast]
  );

  const resolveCustomerReport = useCallback(
    (reportId: string, status: 'reviewed' | 'dismissed') => {
      api
        .resolveReport(reportId, status, status === 'reviewed' ? 'Reviewed by admin' : 'Dismissed')
        .then(() => {
          setCustomerReports((prev) =>
            prev.map((r) => (r.id === reportId ? { ...r, status } : r))
          );
          pushToast('success', { ar: 'تم تحديث حالة البلاغ.', en: 'Report status updated.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [pushToast]
  );

  const recordContactClick = useCallback((listingId: string) => {
    api.recordContactEvent(listingId, 'whatsapp').catch(() => {});
  }, []);

  const updateListingQuick = useCallback(
    async (
      listingId: string,
      updates: {
        priceSdg?: number;
        stockQty?: number;
        usedAvailability?: UsedAvailability;
        publicationStatus?: Listing['publicationStatus'];
        statusReason?: BilingualText;
        usdPrice?: number | null;
        acceptsTradeIn?: boolean;
      }
    ) => {
      const current = allListings.find((l) => l.id === listingId) as any;
      if (!current) return;
      let version = current._version || 1;
      try {
        if (updates.usdPrice !== undefined || updates.acceptsTradeIn !== undefined) {
          const editPayload: Record<string, unknown> = { version };
          if (updates.usdPrice !== undefined) editPayload.usd_price = updates.usdPrice;
          if (updates.acceptsTradeIn !== undefined) {
            editPayload.accepts_trade_in = updates.acceptsTradeIn;
          }
          const editRes: any = await api.editListing(listingId, editPayload);
          if (editRes?.data?.version) version = editRes.data.version;
        }
        if (updates.priceSdg !== undefined && updates.priceSdg !== current.priceSdg) {
          const res: any = await api.updateListingPrice(listingId, version, updates.priceSdg);
          if (res?.data?.version) version = res.data.version;
        }
        if (updates.stockQty !== undefined || updates.usedAvailability !== undefined) {
          const qty =
            current.condition === 'used'
              ? updates.usedAvailability === 'available'
                ? 1
                : 0
              : updates.stockQty ?? current.stockQty ?? 0;
          await api.updateListingStock(listingId, version, qty, updates.usedAvailability);
        }
        await Promise.all([refreshMerchantData(), refreshPublicData()]);
        pushToast('success', { ar: 'تم حفظ تحديث السعر والمخزون على الخادم.', en: 'Price & stock saved to server.' });
      } catch (err: any) {
        pushToast('error', { ar: err?.message || 'فشل الحفظ', en: err?.message || 'Save failed' });
        throw err;
      }
    },
    [allListings, refreshMerchantData, refreshPublicData, pushToast]
  );

  const updateStoreProfile = useCallback(
    (_storeId: string, patch: Partial<Store>) => {
      const body: Record<string, unknown> = {};
      if (patch.city) body.city = patch.city;
      if (patch.openingHours) body.opening_hours = patch.openingHours.ar || patch.openingHours.en;
      if (patch.address) body.address = patch.address.ar || patch.address.en;
      if (patch.description) body.description = patch.description.ar || patch.description.en;
      if (patch.phone) body.phone = normalizeSudanPhone(patch.phone);
      if (patch.whatsapp) body.whatsapp = normalizeSudanPhone(patch.whatsapp);
      if (patch.latitude !== undefined) body.latitude = patch.latitude;
      if (patch.longitude !== undefined) body.longitude = patch.longitude;
      if (patch.acceptsTradeIn !== undefined) body.accepts_trade_in = patch.acceptsTradeIn;
      return api
        .updateStoreSettings(body)
        .then(async () => {
          await Promise.all([refreshMerchantData(), refreshPublicData()]);
          pushToast('success', { ar: 'تم حفظ إعدادات المتجر.', en: 'Store settings saved.' });
          return true;
        })
        .catch((err: ApiError) => {
          pushToast('error', { ar: err.message, en: err.message });
          return false;
        });
    },
    [refreshMerchantData, refreshPublicData, pushToast]
  );

  const toggleFavorite = useCallback(
    (listingId: string) => {
      const exists = favoriteIds.includes(listingId);
      const next = exists ? favoriteIds.filter((id) => id !== listingId) : [listingId, ...favoriteIds];
      setFavoriteIds(next);
      if (session.authenticated) {
        const req = exists ? api.removeFavorite(listingId) : api.addFavorite(listingId);
        req.catch(() => {});
      }
      pushToast('info', {
        ar: exists ? 'تمت الإزالة من المفضلة.' : 'تم الحفظ في المفضلة.',
        en: exists ? 'Removed from saved favorites.' : 'Saved to favorites.',
      });
    },
    [favoriteIds, session.authenticated, pushToast]
  );

  const archiveListing = useCallback(
    async (listingId: string) => {
      await api.archiveListing(listingId);
      await Promise.all([refreshMerchantData(), refreshPublicData()]);
      pushToast('info', { ar: 'تم أرشفة/إزالة الإعلان بنجاح.', en: 'Listing archived successfully.' });
    },
    [refreshMerchantData, refreshPublicData, pushToast]
  );

  const toggleListingStatus = useCallback(
    async (listingId: string, nextStatus: 'paused' | 'published') => {
      const current = allListings.find((l) => l.id === listingId) as any;
      const res = await api.updateListingStatus(listingId, {
        status: nextStatus,
        ...(current?._version ? { version: current._version } : {}),
      });
      if (res?.data) {
        const updatedMapped = mapListing(res.data);
        setListings((prev) =>
          prev.some((l) => l.id === updatedMapped.id)
            ? prev.map((l) => (l.id === updatedMapped.id ? updatedMapped : l))
            : [updatedMapped, ...prev]
        );
      }
      await Promise.all([refreshMerchantData(), refreshPublicData()]);
      pushToast('success', {
        ar: nextStatus === 'paused' ? 'تم إيقاف الإعلان مؤقتاً.' : 'تم إعادة نشر الإعلان للعملاء.',
        en: nextStatus === 'paused' ? 'Listing paused.' : 'Listing reposted publicly.',
      });
    },
    [allListings, refreshMerchantData, refreshPublicData, pushToast]
  );

  const deleteAdminRole = useCallback(
    async (roleId: string) => {
      await api.deleteAdminRole(roleId);
      await refreshAdminData();
      pushToast('warning', {
        ar: 'تم إرسال طلب حذف الدور للموافقة المزدوجة.',
        en: 'Role deletion submitted for dual approval.',
      });
    },
    [refreshAdminData, pushToast]
  );

  const requestStoreReverification = useCallback(
    (_storeId: string, note: BilingualText) => {
      api
        .requestReverification({ note: note.ar || note.en })
        .then(() => {
          pushToast('success', {
            ar: 'تم إرسال طلب إعادة التوثيق لفريق المؤسس.',
            en: 'Re-verification request submitted to founders.',
          });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [pushToast]
  );

  const addStoreStaff = useCallback(
    (_storeId: string, member: Omit<StoreStaffMember, 'id' | 'addedAt' | 'active'>) => {
      api
        .addStaff({
          name: member.name.ar || member.name.en,
          phone: normalizeSudanPhone(member.phone),
          role: member.role === 'manager' ? 'manager' : 'clerk',
        })
        .then((res: any) => {
          refreshMerchantData();
          const code = res?.data?.invite_code;
          pushToast('success', {
            ar: code
              ? `تمت إضافة الموظف لفريق المتجر. رمز الدعوة: ${code}`
              : 'تمت إضافة الموظف لفريق المتجر.',
            en: code
              ? `Staff member added. Invite code: ${code}`
              : 'Staff member added.',
          });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [refreshMerchantData, pushToast]
  );

  const removeStoreStaff = useCallback(
    (_storeId: string, staffId: string) => {
      api
        .removeStaff(staffId)
        .then(() => {
          refreshMerchantData();
          pushToast('info', { ar: 'تمت إزالة الموظف من المتجر.', en: 'Staff member removed.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [refreshMerchantData, pushToast]
  );

  const reviewStoreApplication = useCallback(
    (storeId: string, decision: 'approved' | 'changes_requested' | 'rejected', note: BilingualText) => {
      const verif = adminVerifications.find((v) => String(v.store_id) === storeId);
      if (!verif) {
        pushToast('error', { ar: 'لم يتم العثور على طلب التوثيق.', en: 'Verification application not found.' });
        return;
      }
      api
        .decideVerification(verif.id, decision, verif.version || 1, note.ar || note.en || '')
        .then(async () => {
          await refreshPublicData();
          await refreshAdminData();
          pushToast('success', { ar: 'تم تسجيل قرار التوثيق بنجاح.', en: 'Verification decision saved.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [adminVerifications, refreshAdminData, refreshPublicData, pushToast]
  );

  const moderateListing = useCallback(
    (listingId: string, action: 'clear' | 'flag' | 'remove', reason: BilingualText) => {
      const item = allListings.find((l) => l.id === listingId) as any;
      api
        .moderateListing(listingId, action, item?._version || 1, reason.ar || reason.en || 'Moderated')
        .then(async (res: any) => {
          const updatedRaw = res?.data?.listing;
          if (updatedRaw) {
            const updatedMapped = mapListing(updatedRaw);
            setListings((prev) => {
              const exists = prev.some((l) => l.id === updatedMapped.id);
              return exists
                ? prev.map((l) => (l.id === updatedMapped.id ? updatedMapped : l))
                : [updatedMapped, ...prev];
            });
          }
          await refreshPublicData();
          await refreshAdminData();
          pushToast('success', { ar: 'تم تنفيذ إجراء الإشراف.', en: 'Moderation action applied.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [allListings, refreshAdminData, refreshPublicData, pushToast]
  );

  const suspendStoreDirectOrRequest = useCallback(
    (storeId: string, reason: BilingualText) => {
      api
        .suspendStore(storeId, reason.ar || reason.en || 'Policy violation')
        .then(() => {
          refreshAdminData();
          pushToast('warning', {
            ar: 'تم إرسال طلب تعليق المتجر للموافقة المزدوجة.',
            en: 'Store suspension submitted for dual approval.',
          });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [refreshAdminData, pushToast]
  );

  const resolveDualApproval = useCallback(
    (requestId: string, decision: 'approved' | 'rejected') => {
      const req = dualApprovals.find((d) => d.id === requestId) as any;
      api
        .decideDualApproval(requestId, decision === 'approved' ? 'approve' : 'reject', req?._version || 1)
        .then(() => {
          refreshAdminData();
          refreshPublicData();
          pushToast('success', { ar: 'تم حسم طلب الموافقة المزدوجة.', en: 'Dual approval decided.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
      return true;
    },
    [dualApprovals, refreshAdminData, refreshPublicData, pushToast]
  );

  const normalizeAdminPermsForBackend = useCallback((perms: string[]) => {
    const map: Record<string, string> = {
      review_stores: 'verify_stores',
      verify_stores: 'verify_stores',
      moderate_listings: 'moderate_listings',
      view_audit_logs: 'view_audit',
      view_audit: 'view_audit',
      view_metrics: 'view_metrics',
    };
    const allowed = new Set<string>();
    perms.forEach((p) => {
      const mapped = map[p];
      if (mapped) allowed.add(mapped);
    });
    return Array.from(allowed);
  }, []);

  const saveAdminRole = useCallback(
    (role: AdminRole) => {
      const raw = role as any;
      api
        .saveAdminRole({
          ...(Number(role.id) ? { id: Number(role.id), version: raw._version || 1 } : {}),
          name: role.name.en || role.name.ar,
          description: role.description.en || role.description.ar,
          permissions: normalizeAdminPermsForBackend(role.permissions),
        })
        .then(() => {
          refreshAdminData();
          pushToast('success', { ar: 'تم حفظ الدور الإداري.', en: 'Admin role saved.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [normalizeAdminPermsForBackend, refreshAdminData, pushToast]
  );

  const assignAdminRole = useCallback(
    (userId: string, roleId: string) => {
      const targetRole = adminRoles.find((r) => r.id === roleId) as any;
      if (!targetRole || roleId === 'founder') {
        pushToast('info', {
          ar: 'أدوار المؤسسين تُدار من إعدادات النظام العليا.',
          en: 'Founder roles are managed at the superuser level.',
        });
        return;
      }
      const existingUsers: number[] = Array.isArray(targetRole._userIds) ? targetRole._userIds : [];
      const uid = Number(userId);
      const nextUsers = existingUsers.includes(uid) ? existingUsers : [...existingUsers, uid];
      api
        .saveAdminRole({
          id: Number(targetRole.id),
          version: targetRole._version || 1,
          name: targetRole.name.en || targetRole.name.ar,
          description: targetRole.description.en || targetRole.description.ar,
          permissions: normalizeAdminPermsForBackend(targetRole.permissions),
          user_ids: nextUsers,
        })
        .then(() => {
          refreshAdminData();
          pushToast('success', { ar: 'تم تحديث تعيين الدور بنجاح.', en: 'Role assignment saved.' });
        })
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
    },
    [adminRoles, normalizeAdminPermsForBackend, refreshAdminData, pushToast]
  );

  const registerOrUpdateStore = useCallback(
    (_storeId: string | null, data: Partial<Store>) => {
      api
        .updateStoreProfile({
          name: data.name?.ar || data.name?.en || 'My Store',
          city: data.city || 'khartoum',
          address: data.address?.ar || data.address?.en || '',
          phone: normalizeSudanPhone(data.phone || ''),
          whatsapp: normalizeSudanPhone(data.whatsapp || data.phone || ''),
          description: data.description?.ar || '',
        })
        .then(() => refreshMerchantData())
        .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
      return activeMerchantStore.id;
    },
    [activeMerchantStore.id, refreshMerchantData, pushToast]
  );

  const updateStoreDocuments = useCallback(() => {}, []);
  const submitStoreResubmission = useCallback(() => {}, []);
  const createOrPublishListing = useCallback(() => '0', []);
  const fixAndRepublishListing = useCallback(
    async (listingId?: string) => {
      if (listingId) {
        try {
          await toggleListingStatus(listingId, 'published');
          return;
        } catch (err: any) {
          pushToast('error', {
            ar: err?.message || 'يتطلب الإعلان مراجعة الإدارة أو تحديث البيانات أولاً.',
            en: err?.message || 'Listing requires editing or admin clearance before republishing.',
          });
        }
      }
      await refreshMerchantData();
    },
    [toggleListingStatus, pushToast, refreshMerchantData]
  );
  const createDualApprovalRequest = useCallback(
    (req: Omit<DualApprovalRequest, 'id' | 'createdAt' | 'requesterId' | 'requesterName' | 'status'>) => {
      if (req.actionType === 'suspend_store') {
        api
          .suspendStore(req.targetId, req.reason.ar || req.reason.en || 'Policy violation')
          .then(() => {
            refreshAdminData();
            pushToast('warning', {
              ar: 'تم إنشاء طلب تعليق المتجر بانتظار موافقة مؤسس ثانٍ.',
              en: 'Store suspension request created awaiting second founder approval.',
            });
          })
          .catch((err: ApiError) => pushToast('error', { ar: err.message, en: err.message }));
      }
    },
    [refreshAdminData, pushToast]
  );

  const saveSponsoredAd = useCallback(
    async (payload: {
      id?: string;
      storeId: string;
      listingId?: string | null;
      titleAr: string;
      titleEn: string;
      subtitleAr: string;
      subtitleEn: string;
      ctaLabelAr: string;
      ctaLabelEn: string;
      badgeAr?: string;
      badgeEn?: string;
      imageUrl: string;
      targetCity: CityId | 'all';
      status: SponsoredAdStatus;
      priority: number;
      skipDelaySec: number;
      paidAmountSdg: number;
      paymentStatus: SponsoredAdPaymentStatus;
      paymentRef?: string;
      startsAt: string;
      endsAt: string;
    }) => {
      const apiBody = {
        store_id: Number(payload.storeId),
        listing_id: payload.listingId ? Number(payload.listingId) : null,
        title_ar: payload.titleAr,
        title_en: payload.titleEn,
        subtitle_ar: payload.subtitleAr,
        subtitle_en: payload.subtitleEn,
        cta_label_ar: payload.ctaLabelAr,
        cta_label_en: payload.ctaLabelEn,
        badge_ar: payload.badgeAr ?? '',
        badge_en: payload.badgeEn ?? '',
        image_url: payload.imageUrl,
        target_city: payload.targetCity,
        status: payload.status,
        priority: payload.priority,
        skip_delay_sec: payload.skipDelaySec,
        paid_amount_sdg: payload.paidAmountSdg,
        payment_status: payload.paymentStatus,
        payment_ref: payload.paymentRef ?? '',
        starts_at: payload.startsAt,
        ends_at: payload.endsAt,
      };
      const res = payload.id
        ? await api.updateAdminAd(payload.id, apiBody)
        : await api.createAdminAd(apiBody);
      const mapped = mapSponsoredAd(res.data);
      await Promise.all([refreshAdminData(), refreshPublicData()]);
      pushToast('success', {
        ar: payload.id ? 'تم تحديث الحملة الإعلانية بنجاح.' : 'تم إنشاء وتشغيل الحملة الإعلانية.',
        en: payload.id ? 'Sponsored ad campaign updated.' : 'Sponsored ad campaign created.',
      });
      return mapped;
    },
    [refreshAdminData, refreshPublicData, pushToast]
  );

  const toggleSponsoredAdStatus = useCallback(
    async (adId: string, nextStatus: SponsoredAdStatus) => {
      await api.updateAdminAd(adId, { status: nextStatus });
      await Promise.all([refreshAdminData(), refreshPublicData()]);
      pushToast('info', {
        ar: nextStatus === 'active' ? 'تم تفعيل الإعلان عند فتح التطبيق.' : 'تم إيقاف الحملة مؤقتاً.',
        en: nextStatus === 'active' ? 'App-open ad activated.' : 'Ad campaign paused.',
      });
    },
    [refreshAdminData, refreshPublicData, pushToast]
  );

  const deleteSponsoredAd = useCallback(
    async (adId: string) => {
      await api.deleteAdminAd(adId);
      await Promise.all([refreshAdminData(), refreshPublicData()]);
      pushToast('info', {
        ar: 'تم حذف الحملة الإعلانية.',
        en: 'Sponsored ad campaign deleted.',
      });
    },
    [refreshAdminData, refreshPublicData, pushToast]
  );

  const syncUpdatedAd = useCallback((updated: SponsoredAd) => {
    setActiveOpenAds((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setSponsoredAds((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setMerchantSponsoredAds((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  }, []);

  const trackAdImpression = useCallback(
    (adId: string, meta?: AdAnalyticsMetadata) => {
      api
        .recordAdImpression(adId, {
          city: meta?.city,
          locale: meta?.locale,
          source: meta?.source || 'app_open_overlay',
        })
        .then((res) => {
          syncUpdatedAd(mapSponsoredAd(res.data));
        })
        .catch(() => {});
    },
    [syncUpdatedAd]
  );

  const trackAdClick = useCallback(
    (adId: string, meta?: AdAnalyticsMetadata) => {
      api
        .recordAdClick(adId, {
          city: meta?.city,
          locale: meta?.locale,
          listing_id: meta?.listingId ? Number(meta.listingId) : null,
          time_to_click_ms: meta?.timeToClickMs,
          source: meta?.source || 'app_open_overlay',
        })
        .then((res) => {
          syncUpdatedAd(mapSponsoredAd(res.data));
        })
        .catch(() => {});
    },
    [syncUpdatedAd]
  );

  const reconnectAndRefresh = useCallback(() => {
    updateSim({ offlineMode: 'online' });
    hydrateSession();
  }, [updateSim, hydrateSession]);

  const uiPrefsValue = useMemo<UiPrefsValue>(
    () => ({
      lang,
      brokenImages: sim.brokenImages,
      lowDataMode: sim.lowDataMode,
    }),
    [lang, sim.brokenImages, sim.lowDataMode]
  );

  const contextValue = useMemo<PrototypeContextValue>(
    () => ({
      lang,
      setLang,
      portal,
      setPortal,
      selectedCity,
      setSelectedCity,
      hasCompletedCitySelection,
      setHasCompletedCitySelection,
      session,
      me,
      isLoadingLive,
      loginWithBackend,
      loginWithGoogle,
      hydrateSession,
      logoutSession,
      updateMeProfile,
      refreshPublicData,
      refreshMerchantData,
      refreshAdminData,
      fetchContactMethods,
      brands,
      stores,
      listings: allListings,
      adminOverview,
      adminRoles,
      adminUsers,
      auditLogs,
      dualApprovals,
      sponsoredAds,
      activeOpenAds,
      merchantSponsoredAds,
      saveSponsoredAd,
      toggleSponsoredAdStatus,
      deleteSponsoredAd,
      trackAdImpression,
      trackAdClick,
      favoriteIds,
      toggleFavorite,
      archiveListing,
      toggleListingStatus,
      deleteAdminRole,
      activeMerchantStoreId,
      setActiveMerchantStoreId,
      activeAdminUserId,
      setActiveAdminUserId,
      activeMerchantRoleView,
      setActiveMerchantRoleView,
      activeMerchantStore,
      activeAdminUser,
      activeAdminRole,
      hasAdminPermission,
      publicListings,
      cachedPublicListings: publicListings,
      cachedAtLabel,
      getStoreById,
      reviews,
      getStoreRatingSummary,
      getProductRatingSummary,
      getModelRatingFromProducts,
      submitStoreRating,
      submitProductRating,
      customerReports,
      submitCustomerReport,
      resolveCustomerReport,
      sim,
      updateSim,
      reconnectAndRefresh,
      toasts,
      pushToast,
      dismissToast,
      registerOrUpdateStore,
      updateStoreDocuments,
      submitStoreResubmission,
      reviewStoreApplication,
      createOrPublishListing,
      updateListingQuick,
      fixAndRepublishListing,
      recordContactClick,
      updateStoreProfile,
      requestStoreReverification,
      addStoreStaff,
      removeStoreStaff,
      moderateListing,
      suspendStoreDirectOrRequest,
      saveAdminRole,
      assignAdminRole,
      createDualApprovalRequest,
      resolveDualApproval,
      customerDeepLinkListingId,
      setCustomerDeepLinkListingId,
      customerDeepLinkStoreId,
      setCustomerDeepLinkStoreId,
      chatThreads,
      setChatThreads,
      chatThreadsLoaded,
      messagesUnreadCount,
      notifications,
      unreadNotificationsCount,
      priceAlerts,
      setPriceAlerts,
      activeOpenThreadKey,
      setActiveOpenThreadKey,
      openMessagesRequest,
      requestOpenMessages,
      clearOpenMessagesRequest,
      topMessageAlert,
      dismissTopMessageAlert,
      refreshMessagingAndNotifications,
      markChatThreadRead,
      markAllNotificationsRead,
    }),
    [
      lang,
      portal,
      selectedCity,
      hasCompletedCitySelection,
      session,
      me,
      isLoadingLive,
      loginWithBackend,
      loginWithGoogle,
      hydrateSession,
      logoutSession,
      updateMeProfile,
      refreshPublicData,
      refreshMerchantData,
      refreshAdminData,
      fetchContactMethods,
      brands,
      stores,
      allListings,
      adminOverview,
      adminRoles,
      adminUsers,
      auditLogs,
      dualApprovals,
      sponsoredAds,
      activeOpenAds,
      merchantSponsoredAds,
      saveSponsoredAd,
      toggleSponsoredAdStatus,
      deleteSponsoredAd,
      trackAdImpression,
      trackAdClick,
      favoriteIds,
      toggleFavorite,
      archiveListing,
      toggleListingStatus,
      deleteAdminRole,
      activeMerchantStoreId,
      activeAdminUserId,
      activeMerchantRoleView,
      activeMerchantStore,
      activeAdminUser,
      activeAdminRole,
      hasAdminPermission,
      publicListings,
      cachedAtLabel,
      getStoreById,
      reviews,
      getStoreRatingSummary,
      getProductRatingSummary,
      getModelRatingFromProducts,
      submitStoreRating,
      submitProductRating,
      customerReports,
      submitCustomerReport,
      resolveCustomerReport,
      sim,
      updateSim,
      reconnectAndRefresh,
      toasts,
      pushToast,
      dismissToast,
      registerOrUpdateStore,
      updateStoreDocuments,
      submitStoreResubmission,
      reviewStoreApplication,
      createOrPublishListing,
      updateListingQuick,
      fixAndRepublishListing,
      recordContactClick,
      updateStoreProfile,
      requestStoreReverification,
      addStoreStaff,
      removeStoreStaff,
      moderateListing,
      suspendStoreDirectOrRequest,
      saveAdminRole,
      assignAdminRole,
      createDualApprovalRequest,
      resolveDualApproval,
      customerDeepLinkListingId,
      customerDeepLinkStoreId,
      chatThreads,
      chatThreadsLoaded,
      messagesUnreadCount,
      notifications,
      unreadNotificationsCount,
      priceAlerts,
      activeOpenThreadKey,
      setActiveOpenThreadKey,
      openMessagesRequest,
      requestOpenMessages,
      clearOpenMessagesRequest,
      topMessageAlert,
      dismissTopMessageAlert,
      refreshMessagingAndNotifications,
      markChatThreadRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <UiPrefsContext.Provider value={uiPrefsValue}>
      <PrototypeContext.Provider value={contextValue}>
        {children}
      </PrototypeContext.Provider>
    </UiPrefsContext.Provider>
  );
}

export function usePrototype(): PrototypeContextValue {
  const ctx = useContext(PrototypeContext);
  if (!ctx) throw new Error('usePrototype must be used inside PrototypeProvider');
  return ctx;
}
