import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, MessageSquare, Share2, Sparkles, X } from 'lucide-react';
import { Language, Listing, Store } from '../../types';
import { formatCity, formatCondition, formatSdg, tText } from '../../i18n/translations';

export function MerchantPriceListModal({
  open,
  lang,
  store,
  listings,
  storePublicUrl,
  onClose,
  onCopied,
}: {
  open: boolean;
  lang: Language;
  store: Store;
  listings: Listing[];
  storePublicUrl: string;
  onClose: () => void;
  onCopied: () => void;
}) {
  const [scope, setScope] = useState<'all' | 'new' | 'used'>('all');
  const [includeLink, setIncludeLink] = useState(true);
  const [includeTradeIn, setIncludeTradeIn] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const inStockListings = useMemo(() => {
    return listings.filter((l) => {
      if (l.publicationStatus !== 'published') return false;
      const available =
        l.condition === 'new' ? (l.stockQty ?? 0) > 0 : l.usedAvailability === 'available';
      if (!available) return false;
      if (scope !== 'all' && l.condition !== scope) return false;
      return true;
    });
  }, [listings, scope]);

  const messageText = useMemo(() => {
    const storeName = tText(store.name, lang);
    const cityName = formatCity(store.city, lang);
    const todayStr = new Date().toLocaleDateString(lang === 'ar' ? 'ar-SD' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    const header =
      lang === 'ar'
        ? `📱 *أسعار اليوم — ${storeName}*\n📍 ${cityName}${store.address.ar ? ` · ${store.address.ar}` : ''}\n📅 ${todayStr}\n━━━━━━━━━━━━━━━━━━`
        : `📱 *Today's Prices — ${storeName}*\n📍 ${cityName}${store.address.en ? ` · ${store.address.en}` : ''}\n📅 ${todayStr}\n━━━━━━━━━━━━━━━━━━`;

    if (inStockListings.length === 0) {
      return `${header}\n${
        lang === 'ar'
          ? 'لا توجد هواتف متوفرة في المخزون ضمن هذا التصنيف حالياً.'
          : 'No in-stock phones match this filter right now.'
      }`;
    }

    const byBrand = new Map<string, Listing[]>();
    for (const item of inStockListings) {
      const key = (item.arabicBrandPrefix || item.brand || 'Other').trim();
      const arr = byBrand.get(key) || [];
      arr.push(item);
      byBrand.set(key, arr);
    }

    const sections: string[] = [];
    byBrand.forEach((items, brandLabel) => {
      const sorted = [...items].sort((a, b) => a.priceSdg - b.priceSdg);
      const rows = sorted.map((l) => {
        const condTag =
          l.condition === 'used'
            ? lang === 'ar'
              ? ` (${formatCondition('used', 'ar')}${l.batteryHealthPct ? ` · بطارية ${l.batteryHealthPct}%` : ''})`
              : ` (Used${l.batteryHealthPct ? ` · ${l.batteryHealthPct}% Batt` : ''})`
            : l.sealedBox
              ? lang === 'ar'
                ? ' (جديد مختوم)'
                : ' (Sealed)'
              : '';
        const tradeTag =
          includeTradeIn && l.acceptsTradeIn
            ? lang === 'ar'
              ? ' 🔄 يقبل الاستبدال'
              : ' 🔄 Trade-in'
            : '';
        return `• ${l.model} (${l.storageGb}GB)${condTag} — *${formatSdg(l.priceSdg, lang)}*${tradeTag}`;
      });
      sections.push(`🔹 *${brandLabel}*\n${rows.join('\n')}`);
    });

    const footerParts: string[] = ['━━━━━━━━━━━━━━━━━━'];
    if (store.whatsapp || store.phone) {
      footerParts.push(
        lang === 'ar'
          ? `📞 للطلب والاستفسار: ${store.whatsapp || store.phone}`
          : `📞 Order / Inquiry: ${store.whatsapp || store.phone}`
      );
    }
    if (includeLink) {
      footerParts.push(
        lang === 'ar'
          ? `🔗 تصفّح الصور والمواصفات الكاملة على موبايلي:\n${storePublicUrl}`
          : `🔗 Browse photos & full specs on Mobiely:\n${storePublicUrl}`
      );
    }

    return `${header}\n\n${sections.join('\n\n')}\n\n${footerParts.join('\n')}`;
  }, [inStockListings, store, lang, includeLink, includeTradeIn, storePublicUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      onCopied();
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#ECFDF5]/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0F6B5D] text-white flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'قائمة أسعار اليوم الجاهزة للواتساب' : "Today's WhatsApp Price List"}
              </h3>
              <p className="text-[11px] text-slate-600">
                {lang === 'ar'
                  ? `منسّقة تلقائياً من مخزونك المتوفر (${inStockListings.length} هاتف) لنشرها في حالات ومجموعات واتساب`
                  : `Auto-formatted from your in-stock catalog (${inStockListings.length} phones) for WhatsApp Status & groups`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg hover:bg-white/80 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto thin-scroll flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'new', ar: 'جديد فقط', en: 'New Only' },
                  { id: 'used', ar: 'مستعمل فقط', en: 'Used Only' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScope(tab.id)}
                  className={`h-8 px-3 rounded-lg transition-colors ${
                    scope === tab.id ? 'bg-white text-[#0F6B5D] shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {lang === 'ar' ? tab.ar : tab.en}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTradeIn}
                  onChange={(e) => setIncludeTradeIn(e.target.checked)}
                  className="w-4 h-4 accent-[#0F6B5D]"
                />
                <span>{lang === 'ar' ? 'إظهار الاستبدال' : 'Trade-in badge'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLink}
                  onChange={(e) => setIncludeLink(e.target.checked)}
                  className="w-4 h-4 accent-[#0F6B5D]"
                />
                <span>{lang === 'ar' ? 'رابط المتجر' : 'Store link'}</span>
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-[#EEF3F0]/70 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#0F6B5D] inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'معاينة الرسالة' : 'Message Preview'}
              </span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {inStockListings.length} {lang === 'ar' ? 'هاتف متوفر' : 'in stock'}
              </span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed max-h-64 overflow-y-auto thin-scroll bg-white rounded-xl border border-slate-200/80 p-3.5">
              {messageText}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-[#0F6B5D]" />}
            <span>
              {copied
                ? lang === 'ar'
                  ? 'تم النسخ!'
                  : 'Copied!'
                : lang === 'ar'
                  ? 'نسخ القائمة'
                  : 'Copy Price List'}
            </span>
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(messageText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="h-10 px-5 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{lang === 'ar' ? 'مشاركة مباشرة على واتساب' : 'Share Directly on WhatsApp'}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
