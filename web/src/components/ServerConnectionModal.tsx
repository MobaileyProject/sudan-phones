import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  RefreshCw,
  RotateCcw,
  Server,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Language } from '../types';
import {
  getBuildDefaultApiBase,
  getEffectiveApiBase,
  getServerUrlOverride,
  setServerUrlOverride,
  testServerConnection,
} from '../api/client';

export function ServerConnectionModal({
  open,
  lang,
  onClose,
}: {
  open: boolean;
  lang: Language;
  onClose: () => void;
}) {
  const [urlInput, setUrlInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{
    ok: boolean;
    latencyMs: number;
    error?: string;
  } | null>(null);

  const buildDefault = getBuildDefaultApiBase();
  const currentOverride = getServerUrlOverride();
  const effectiveBase = getEffectiveApiBase();

  useEffect(() => {
    if (!open) return;
    setUrlInput(getServerUrlOverride() || getBuildDefaultApiBase() || window.location.origin);
    setStatus(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const res = await testServerConnection(urlInput.trim());
      setStatus({ ok: res.ok, latencyMs: res.latencyMs, error: res.error });
    } catch (err: any) {
      setStatus({ ok: false, latencyMs: 0, error: err?.message || 'Invalid URL' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleaned = urlInput.trim();
      await setServerUrlOverride(cleaned === buildDefault ? null : cleaned);
      window.location.reload();
    } catch (err: any) {
      setStatus({ ok: false, latencyMs: 0, error: err?.message || 'Invalid URL' });
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    await setServerUrlOverride(null);
    window.location.reload();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#EEF3F0]/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0F6B5D] text-white flex items-center justify-center">
              <Server className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'إعدادات اتصال الخادم' : 'Server Connection'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'ar'
                  ? 'ربط التطبيق بالخادم العام أو شبكة جهازك'
                  : 'Connect the app to your public tunnel or local PC'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg hover:bg-slate-200/70 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">
                {lang === 'ar' ? 'الاتصال الحالي:' : 'Active Endpoint:'}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-[#0F6B5D] border border-emerald-200">
                {currentOverride
                  ? lang === 'ar'
                    ? 'مخصص'
                    : 'Custom'
                  : lang === 'ar'
                    ? 'الافتراضي'
                    : 'Built-in'}
              </span>
            </div>
            <p dir="ltr" className="font-mono text-[11px] text-slate-800 break-all">
              {effectiveBase || window.location.origin}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'ar' ? 'رابط الخادم (HTTPS أو شبكة محلية)' : 'Server URL (Public HTTPS or LAN)'}
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Globe className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://your-tunnel.trycloudflare.com"
                  className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#0F6B5D]"
                />
              </div>
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !urlInput.trim()}
                className="h-10 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {testing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-[#0F6B5D]" />
                )}
                {lang === 'ar' ? 'اختبار' : 'Ping'}
              </button>
            </div>
          </div>

          {status && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                status.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {status.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>
                {status.ok
                  ? lang === 'ar'
                    ? `الاتصال ناجح (${status.latencyMs} مللي ثانية)`
                    : `Connected successfully (${status.latencyMs} ms)`
                  : lang === 'ar'
                    ? `فشل الاتصال: ${status.error}`
                    : `Connection failed: ${status.error}`}
              </span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          {currentOverride ? (
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'استعادة الافتراضي' : 'Reset Default'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              {lang === 'ar' ? 'حفظ وإعادة الاتصال' : 'Save & Reconnect'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
