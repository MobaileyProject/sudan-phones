import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { Language } from '../types';

export interface CommandItem {
  id: string;
  group: { ar: string; en: string };
  title: { ar: string; en: string };
  subtitle?: { ar: string; en: string };
  keywords?: string;
  badge?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export function QuickCommandModal({
  open,
  onClose,
  lang,
  items,
  placeholder,
  accentClass = 'text-[#0F6B5D] bg-teal-50',
}: {
  open: boolean;
  onClose: () => void;
  lang: Language;
  items: CommandItem[];
  placeholder?: { ar: string; en: string };
  accentClass?: string;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter((item) => {
        const hay = `${item.title.ar} ${item.title.en} ${item.subtitle?.ar || ''} ${item.subtitle?.en || ''} ${item.group.ar} ${item.group.en} ${item.keywords || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 16);
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  const grouped: Array<{ groupLabel: string; entries: Array<{ item: CommandItem; flatIdx: number }> }> = [];
  const groupMap = new Map<string, Array<{ item: CommandItem; flatIdx: number }>>();
  filtered.forEach((item, flatIdx) => {
    const label = lang === 'ar' ? item.group.ar : item.group.en;
    const arr = groupMap.get(label) || [];
    arr.push({ item, flatIdx });
    groupMap.set(label, arr);
  });
  groupMap.forEach((entries, groupLabel) => grouped.push({ groupLabel, entries }));

  return (
    <div
      className="fixed inset-0 z-[85] bg-slate-950/55 backdrop-blur-[2px] flex items-start justify-center p-4 pt-[10vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ar' ? 'البحث والانتقال السريع' : 'Quick Jump Search'}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              placeholder
                ? lang === 'ar'
                  ? placeholder.ar
                  : placeholder.en
                : lang === 'ar'
                  ? 'ابحث للانتقال السريع إلى أي قسم أو إجراء...'
                  : 'Type to jump to any section, record, or action...'
            }
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-2 space-y-3">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {lang === 'ar' ? 'لا توجد نتائج مطابقة لبحثك.' : 'No matching commands or items.'}
            </div>
          ) : (
            grouped.map((g) => (
              <div key={g.groupLabel} className="space-y-1">
                <p className="px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {g.groupLabel}
                </p>
                {g.entries.map(({ item, flatIdx }) => {
                  const isActive = flatIdx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-start flex items-center justify-between gap-3 transition-colors ${
                        isActive ? accentClass : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.icon && <span className="shrink-0">{item.icon}</span>}
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">
                            {lang === 'ar' ? item.title.ar : item.title.en}
                          </p>
                          {item.subtitle && (
                            <p className="text-[11px] opacity-75 truncate">
                              {lang === 'ar' ? item.subtitle.ar : item.subtitle.en}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.badge && (
                          <span className="px-2 py-0.5 rounded-md bg-white/80 border border-slate-200/80 text-[10px] font-mono-num font-bold text-slate-700">
                            {item.badge}
                          </span>
                        )}
                        {isActive && <CornerDownLeft className="w-3.5 h-3.5 opacity-60" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 text-[10px] text-slate-400 flex items-center justify-between">
          <span>
            {lang === 'ar' ? 'استخدم الأسهم للتنقل و Enter للاختيار' : 'Use arrow keys and Enter to jump'}
          </span>
          <span className="font-mono-num" dir="ltr">ESC</span>
        </div>
      </div>
    </div>
  );
}
