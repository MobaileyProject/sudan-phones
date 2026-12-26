import React, { useEffect, useState } from 'react';
import { Copy, Eye, Megaphone, RefreshCw, Sparkles, X } from 'lucide-react';
import { CityId, Listing } from '../../types';
import { CITIES, formatCity, formatListingTitle, formatSdg } from '../../i18n/translations';
import { api } from '../../api/client';
import { usePrototype } from '../../store/PrototypeContext';
import merchantAdsShowcase from '../../assets/images/merchant_ads_showcase.jpg';

const DURATION_PACKAGES = [
  { days: 3, priceSdg: 75000, ar: '3 أيام', en: '3 Days' },
  { days: 7, priceSdg: 150000, ar: '7 أيام (الأكثر طلباً)', en: '7 Days (Popular)' },
  { days: 14, priceSdg: 260000, ar: '14 يوماً', en: '14 Days' },
  { days: 30, priceSdg: 480000, ar: '30 يوماً', en: '30 Days' },
];

export function MerchantAdRequestModal({
  storeListings,
  defaultCity,
  onClose,
}: {
  storeListings: Listing[];
  defaultCity: CityId;
  onClose: () => void;
}) {
  const { lang, refreshMerchantData, pushToast } = usePrototype();
  const [listingId, setListingId] = useState<string>(storeListings[0]?.id || '');
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [subtitleAr, setSubtitleAr] = useState('');
  const [subtitleEn, setSubtitleEn] = useState('');
  const [targetCity, setTargetCity] = useState<string>(defaultCity || 'all');
  const [durationDays, setDurationDays] = useState<number>(7);
  const [paymentRef, setPaymentRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedPkg =
    DURATION_PACKAGES.find((p) => p.days === durationDays) || DURATION_PACKAGES[1];
  const selectedListing = storeListings.find((l) => l.id === listingId);
  const previewHeadline =
    (lang === 'ar' ? titleAr || titleEn : titleEn || titleAr).trim() ||
    (lang === 'ar' ? 'عروض الأسبوع على الهواتف' : 'Weekly Flagship Phone Offers');
  const previewSubtitle =
    (lang === 'ar' ? subtitleAr || subtitleEn : subtitleEn || subtitleAr).trim() ||
    (lang === 'ar' ? 'ضمان معتمد ومعاينة فورية في المتجر' : 'Verified warranty & in-store inspection');
  const previewImage = selectedListing?.photos[0]?.url || merchantAdsShowcase;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAr.trim() && !titleEn.trim()) {
      pushToast('error', {
        ar: 'يرجى إدخال عنوان الإعلان.',
        en: 'Please enter an ad headline.',
      });
      return;
    }
    if (!paymentRef.trim()) {
      pushToast('error', {
        ar: 'يرجى إدخال رقم إشعار تحويل بنكك (Bankak) لتتمكن الإدارة من مطابقة الدفع.',
        en: 'Please enter your Bankak transfer reference number for payment verification.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await api.requestStoreAd({
        listing_id: listingId ? Number(listingId) : null,
        title_ar: titleAr.trim() || titleEn.trim(),
        title_en: titleEn.trim() || titleAr.trim(),
        subtitle_ar: subtitleAr.trim() || subtitleEn.trim(),
        subtitle_en: subtitleEn.trim() || subtitleAr.trim(),
        target_city: targetCity,
        duration_days: durationDays,
        paid_amount_sdg: selectedPkg.priceSdg,
        payment_ref: paymentRef.trim(),
        image_url: selectedListing?.photos[0]?.url || undefined,
      });
      await refreshMerchantData();
      pushToast('success', {
        ar: 'تم إرسال طلب الحملة الإعلانية للمراجعة والتفعيل.',
        en: 'Sponsored ad request submitted for admin review.',
      });
      onClose();
    } catch (err: any) {
      pushToast('error', {
        ar: err?.message || 'تعذر إرسال طلب الإعلان.',
        en: err?.message || 'Failed to submit ad request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#EEF3F0]/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0F6B5D] text-white flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'طلب حملة إعلان مموّل' : 'Request Sponsored Ad Campaign'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'ar'
                  ? 'يظهر إعلانك عند فتح التطبيق للمشترين في الولاية المستهدفة'
                  : 'Featured spotlight shown when buyers open Mobiely in your target state'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg hover:bg-slate-200/70 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4">
          {/* Live Visual Preview Banner */}
          <div className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-[#0B3D34] via-[#0F6B5D] to-[#134E4A] p-4 text-white overflow-hidden relative">
            <img
              src={merchantAdsShowcase}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none"
            />
            <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4">
              <div className="w-24 h-24 rounded-2xl overflow-hidden bg-white/10 border border-white/20 shrink-0 shadow-md">
                <img
                  src={previewImage}
                  alt={previewHeadline}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 min-w-0 text-center sm:text-start space-y-1">
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold">
                  <Eye className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'معاينة فورية للإعلان' : 'Live Ad Preview'}</span>
                  <span>·</span>
                  <span>
                    {targetCity === 'all'
                      ? lang === 'ar'
                        ? 'كل السودان'
                        : 'All Sudan'
                      : formatCity(targetCity as CityId, lang)}
                  </span>
                </div>
                <p className="text-sm font-bold truncate">{previewHeadline}</p>
                <p className="text-xs text-emerald-100/90 line-clamp-2">{previewSubtitle}</p>
                <div className="pt-1 flex items-center justify-center sm:justify-start gap-2 text-[11px] font-semibold">
                  <span className="px-2.5 py-0.5 rounded-lg bg-white text-[#0F6B5D]">
                    {lang === 'ar' ? 'عرض التفاصيل' : 'View Offer'}
                  </span>
                  <span className="text-emerald-100 tabular-nums">
                    {lang === 'ar' ? selectedPkg.ar : selectedPkg.en}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'ar' ? 'ربط الإعلان بهاتف محدد (اختياري)' : 'Link to Specific Phone (Optional)'}
            </label>
            <select
              value={listingId}
              onChange={(e) => setListingId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#0F6B5D]"
            >
              <option value="">
                {lang === 'ar' ? 'ترويج صفحة المتجر بالكامل' : 'Promote Entire Store Profile'}
              </option>
              {storeListings.map((l) => (
                <option key={l.id} value={l.id}>
                  {formatListingTitle(l.arabicBrandPrefix, l.model, lang)} ({l.storageGb}GB — {formatSdg(l.priceSdg, lang)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ar' ? 'عنوان الإعلان (بالعربية) *' : 'Headline (Arabic) *'}
              </label>
              <input
                type="text"
                required
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder={lang === 'ar' ? 'عروض الأسبوع على الآيفون' : 'Weekly iPhone Offers'}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F6B5D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ar' ? 'عنوان الإعلان (بالإنجليزية)' : 'Headline (English)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Weekly iPhone Offers"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F6B5D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ar' ? 'وصف مختصر (بالعربية)' : 'Subtitle (Arabic)'}
              </label>
              <input
                type="text"
                value={subtitleAr}
                onChange={(e) => setSubtitleAr(e.target.value)}
                placeholder={lang === 'ar' ? 'ضمان 12 شهر وإمكانية الاستبدال الفوري' : '12-month warranty & trade-in'}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F6B5D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ar' ? 'وصف مختصر (بالإنجليزية - اختياري)' : 'Subtitle (English - Optional)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={subtitleEn}
                onChange={(e) => setSubtitleEn(e.target.value)}
                placeholder="12-month warranty & instant trade-in"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F6B5D]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              {lang === 'ar' ? 'الباقة والمدة' : 'Campaign Package & Duration'}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {DURATION_PACKAGES.map((pkg) => {
                const active = durationDays === pkg.days;
                return (
                  <button
                    key={pkg.days}
                    type="button"
                    onClick={() => setDurationDays(pkg.days)}
                    className={`p-3 rounded-xl border text-start transition-colors ${
                      active
                        ? 'border-[#0F6B5D] bg-teal-50/70 ring-1 ring-[#0F6B5D]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">
                      {lang === 'ar' ? pkg.ar : pkg.en}
                    </p>
                    <p className="text-xs font-semibold text-[#0F6B5D] mt-0.5 tabular-nums">
                      {formatSdg(pkg.priceSdg, lang)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bankak Payment Guidance */}
          <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <p className="font-bold text-emerald-950 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#0F6B5D]" />
                {lang === 'ar' ? 'بيانات التحويل عبر بنكك (Bankak)' : 'Bankak Transfer Instructions'}
              </p>
              <p className="text-emerald-900/90 text-[11px]">
                {lang === 'ar'
                  ? 'حوّل قيمة الباقة إلى حساب موبايلي المعتمد ثم أدخل رقم الإشعار أدناه لتفعيل حملتك سريعاً.'
                  : 'Transfer the package total via Bankak and paste your receipt reference below for fast activation.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText('4812095');
                pushToast('info', {
                  ar: 'تم نسخ رقم الحساب التجريبي.',
                  en: 'Account number copied.',
                });
              }}
              className="h-8 px-2.5 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-[#0F6B5D] inline-flex items-center gap-1 shrink-0"
            >
              <Copy className="w-3 h-3" />
              <span dir="ltr" className="tabular-nums">4812095</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ar' ? 'الولاية المستهدفة' : 'Target State / City'}
              </label>
              <select
                value={targetCity}
                onChange={(e) => setTargetCity(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="all">{lang === 'ar' ? 'كل السودان' : 'All Sudan'}</option>
                {CITIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ar' ? c.name.ar : c.name.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ar' ? 'رقم إشعار تحويل بنكك (Bankak) *' : 'Bankak Transfer Ref # *'}
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="BNK-2026-4812"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs tabular-nums focus:outline-none focus:border-[#0F6B5D]"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="text-xs">
            <span className="text-slate-500">{lang === 'ar' ? 'الإجمالي: ' : 'Total: '}</span>
            <span className="font-bold text-slate-900 tabular-nums">
              {formatSdg(selectedPkg.priceSdg, lang)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              {lang === 'ar' ? 'إرسال الطلب للإدارة' : 'Submit Ad Request'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
