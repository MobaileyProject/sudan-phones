import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  Smartphone,
} from 'lucide-react';
import { api, ApiStoreChatMessage } from '../api/client';
import { formatSdg } from '../i18n/translations';
import { usePrototype } from '../store/PrototypeContext';
import { LiveChatThread } from '../types';

export type UnifiedChatThread = LiveChatThread;

function formatTime(iso: string, lang: 'ar' | 'en'): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(lang === 'ar' ? 'ar-SD' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getInitial(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '؟';
  return cleaned[0].toUpperCase();
}

export function UnifiedMessagesView({
  mode,
  initialThreadKey,
  onInitialThreadConsumed,
  onUnreadCountChange,
  onNotificationsChanged,
  embeddedInCustomerApp = false,
}: {
  mode: 'merchant' | 'buyer';
  initialThreadKey?: string | null;
  onInitialThreadConsumed?: () => void;
  onUnreadCountChange?: (totalUnread: number) => void;
  onNotificationsChanged?: () => void;
  embeddedInCustomerApp?: boolean;
}) {
  const {
    lang,
    pushToast,
    chatThreads,
    setChatThreads,
    chatThreadsLoaded,
    refreshMessagingAndNotifications,
    markChatThreadRead,
    setActiveOpenThreadKey,
  } = usePrototype();
  const [refreshing, setRefreshing] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [threadFilter, setThreadFilter] = useState<'all' | 'unread'>('all');
  const endRef = useRef<HTMLDivElement | null>(null);
  const onUnreadCountChangeRef = useRef(onUnreadCountChange);
  onUnreadCountChangeRef.current = onUnreadCountChange;

  const threads = chatThreads;
  const loading = !chatThreadsLoaded || refreshing;
  const unreadThreadsCount = useMemo(
    () => threads.filter((t) => (t.unread_count || 0) > 0).length,
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return threads.filter((t) => {
      if (threadFilter === 'unread' && !(t.unread_count > 0)) return false;
      if (!q) return true;
      const peer = mode === 'merchant' ? t.customer_name : t.store_name || t.customer_name;
      return (
        peer.toLowerCase().includes(q) ||
        (t.listing_title || '').toLowerCase().includes(q) ||
        (t.last_message_text || '').toLowerCase().includes(q) ||
        (t.customer_phone || '').toLowerCase().includes(q)
      );
    });
  }, [threads, threadSearch, threadFilter, mode]);

  useEffect(() => {
    if (!chatThreadsLoaded) return;
    const totalUnread = threads.reduce((acc, t) => acc + (t.unread_count || 0), 0);
    onUnreadCountChangeRef.current?.(totalUnread);
  }, [threads, chatThreadsLoaded]);

  const loadThreads = async () => {
    setRefreshing(true);
    try {
      await refreshMessagingAndNotifications();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    refreshMessagingAndNotifications();
    return () => {
      setActiveOpenThreadKey(null);
    };
  }, [mode, refreshMessagingAndNotifications, setActiveOpenThreadKey]);

  const activeThread = activeKey
    ? threads.find((t) => t.thread_key === activeKey) || null
    : null;

  useEffect(() => {
    setActiveOpenThreadKey(activeKey);
  }, [activeKey, setActiveOpenThreadKey]);

  useEffect(() => {
    if (activeThread) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
      if (activeThread.unread_count > 0) {
        markChatThreadRead(mode, activeThread.thread_key);
      }
    }
  }, [activeThread?.messages.length, activeKey, activeThread?.unread_count, mode, markChatThreadRead]);

  const handleOpenThread = async (threadKey: string) => {
    setActiveKey(threadKey);
    setActiveOpenThreadKey(threadKey);
    const target = threads.find((t) => t.thread_key === threadKey);
    if (target && target.unread_count > 0) {
      await markChatThreadRead(mode, threadKey);
      onNotificationsChanged?.();
    }
  };

  // If opened directly from a notification, open that exact person's thread
  useEffect(() => {
    if (!initialThreadKey) return;
    if (threads.some((t) => t.thread_key === initialThreadKey)) {
      handleOpenThread(initialThreadKey);
      onInitialThreadConsumed?.();
    } else if (chatThreadsLoaded) {
      refreshMessagingAndNotifications().then(() => {
        setActiveKey(initialThreadKey);
        setActiveOpenThreadKey(initialThreadKey);
        onInitialThreadConsumed?.();
      });
    }
  }, [initialThreadKey, threads.length, chatThreadsLoaded]);

  const quickReplies =
    mode === 'merchant'
      ? lang === 'ar'
        ? [
            'أهلاً بك! الجهاز متوفر حالياً في الفرع ويمكنك المعاينة اليوم.',
            'نعم نقبل الاستبدال بعد فحص جهازك في المتجر.',
            'السعر نهائي ويشمل الضمان المعلن والفاتورة.',
          ]
        : [
            'Hello! This phone is currently in stock and ready for inspection.',
            'Yes, we accept trade-ins after inspecting your current device.',
            'The price includes our stated warranty and store receipt.',
          ]
      : [];

  const handleSend = async (overrideText?: string) => {
    if (!activeThread || sending) return;
    const text = (overrideText ?? replyDraft).trim();
    if (!text) return;
    const previousDraft = replyDraft;
    setSending(true);
    if (!overrideText) setReplyDraft('');
    try {
      let updatedMsgs: ApiStoreChatMessage[] = [];
      if (mode === 'merchant') {
        const res = await api.replyToStoreChat(activeThread.thread_key, text);
        updatedMsgs = res.data?.messages || [];
      } else {
        const res = await api.sendStoreMessage(
          activeThread.store_id,
          {
            text,
            listing_id: activeThread.listing_id ?? undefined,
            listing_title: activeThread.listing_title,
            listing_price_sdg: activeThread.listing_price_sdg ?? undefined,
          },
          lang
        );
        updatedMsgs = res.data?.messages || [];
      }

      setChatThreads((prev) =>
        prev.map((t) =>
          t.thread_key === activeThread.thread_key
            ? {
                ...t,
                unread_count: 0,
                last_message_text: text,
                last_message_at: new Date().toISOString(),
                messages: updatedMsgs.length > 0 ? updatedMsgs : t.messages,
              }
            : t
        )
      );
      await refreshMessagingAndNotifications();
      onNotificationsChanged?.();
    } catch (err: any) {
      if (!overrideText) setReplyDraft(previousDraft);
      pushToast('error', {
        ar: err?.message || 'تعذر إرسال الرسالة. تم حفظ مسودتك لإعادة المحاولة.',
        en: err?.message || 'Failed to send message. Your draft was preserved.',
      });
    } finally {
      setSending(false);
    }
  };

  const renderConversationPane = (thread: LiveChatThread, showBackButton: boolean) => {
    const peerName =
      mode === 'merchant'
        ? thread.customer_name
        : thread.store_name || thread.customer_name;
    const peerPhone =
      mode === 'merchant'
        ? thread.customer_phone
        : thread.store_phone || thread.customer_phone;
    const waDigits = peerPhone ? peerPhone.replace(/\D/g, '') : '';

    return (
      <div className="flex-1 min-w-0 h-full flex flex-col bg-white overflow-hidden">
        <header className="shrink-0 bg-white border-b border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {showBackButton && (
              <button
                type="button"
                onClick={() => {
                  setActiveKey(null);
                  setReplyDraft('');
                }}
                aria-label={lang === 'ar' ? 'العودة إلى الرسائل' : 'Back to messages'}
                className={`w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200 transition-colors shrink-0 ${
                  mode === 'merchant' && !embeddedInCustomerApp ? 'lg:hidden' : ''
                }`}
              >
                {lang === 'ar' ? (
                  <ArrowRight className="w-5 h-5" />
                ) : (
                  <ArrowLeft className="w-5 h-5" />
                )}
              </button>
            )}
            <div className="w-10 h-10 rounded-full bg-[#0F6B5D]/12 text-[#0F6B5D] font-bold text-sm flex items-center justify-center shrink-0">
              {getInitial(peerName)}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900 truncate leading-tight">
                {peerName}
              </h2>
              {peerPhone && (
                <p className="text-[11px] text-slate-500 tabular-nums truncate mt-0.5" dir="ltr">
                  {peerPhone}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {mode === 'merchant' && waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span>
              </a>
            )}
            {peerPhone && (
              <a
                href={`tel:${peerPhone.replace(/\s+/g, '')}`}
                aria-label={lang === 'ar' ? 'اتصال مباشر' : 'Call'}
                className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-[#0F6B5D]" />
                <span className="hidden sm:inline">
                  {lang === 'ar' ? 'اتصال' : 'Call'}
                </span>
              </a>
            )}
          </div>
        </header>

        {thread.listing_title && (
          <div className="shrink-0 px-4 py-2 bg-[#F4F8F6] border-b border-slate-200/80 flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-slate-800 min-w-0 truncate">
              <Smartphone className="w-3.5 h-3.5 text-[#0F6B5D] shrink-0" />
              <span className="truncate">{thread.listing_title}</span>
            </span>
            {thread.listing_price_sdg ? (
              <span className="font-bold text-[#0F6B5D] tabular-nums whitespace-nowrap shrink-0">
                {formatSdg(thread.listing_price_sdg, lang)}
              </span>
            ) : null}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 py-4 space-y-3 bg-[#F3F6F4]">
          {thread.messages.map((m) => {
            const isMine =
              mode === 'merchant' ? m.sender_role === 'store' : m.sender_role === 'customer';
            return (
              <div
                key={m.id}
                className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 space-y-1 text-[13px] leading-relaxed shadow-xs ${
                    isMine
                      ? 'bg-[#0F6B5D] text-white rounded-be-sm'
                      : 'bg-white border border-slate-200/80 text-slate-900 rounded-bs-sm'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  <div
                    className={`flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${
                      isMine ? 'text-teal-100' : 'text-slate-400'
                    }`}
                  >
                    {m.is_auto_reply && (
                      <span>{lang === 'ar' ? 'رد تلقائي ·' : 'Auto-reply ·'}</span>
                    )}
                    <span>{formatTime(m.created_at, lang)}</span>
                    {isMine && <CheckCheck className="w-3 h-3 shrink-0" />}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <div className="shrink-0 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
          {quickReplies.length > 0 && (
            <div className="px-3 pt-2.5 pb-1 flex items-center gap-2 overflow-x-auto thin-scroll">
              {quickReplies.map((qr) => (
                <button
                  key={qr}
                  type="button"
                  onClick={() => setReplyDraft(qr)}
                  disabled={sending}
                  title={
                    lang === 'ar'
                      ? 'اضغط لإدراج الرد في مربع الكتابة وتعديله قبل الإرسال'
                      : 'Click to insert into composer and edit before sending'
                  }
                  className="h-8 px-3 rounded-lg border border-slate-200 hover:border-[#0F6B5D] hover:bg-teal-50/50 bg-slate-50 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors"
                >
                  {qr}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 flex items-center gap-2 w-full"
          >
            <input
              type="text"
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              placeholder={
                mode === 'merchant'
                  ? lang === 'ar'
                    ? 'اكتب ردك للعميل...'
                    : 'Write your reply...'
                  : lang === 'ar'
                    ? 'اكتب رسالتك للمتجر...'
                    : 'Write a message...'
              }
              className="flex-1 min-w-0 h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0F6B5D]"
            />
            <button
              type="submit"
              disabled={sending || !replyDraft.trim()}
              aria-label={lang === 'ar' ? 'إرسال' : 'Send'}
              className="h-11 px-4 rounded-xl bg-[#0F6B5D] hover:bg-[#0B5348] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 shrink-0 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'إرسال' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  };

  // =========================================================================
  // MERCHANT SPLIT-PANE INBOX (Keeps Portal Sidebar & Top Header Accessible!)
  // =========================================================================
  if (mode === 'merchant' && !embeddedInCustomerApp) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {lang === 'ar' ? 'رسائل العملاء' : 'Customer Inbox'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'ar'
                ? 'تواصل فوري مع المشترين وردّ بنقرة واحدة مع قوالب الرد السريع.'
                : 'Respond to buyer inquiries in real time with one-tap quick replies and WhatsApp handoff.'}
            </p>
          </div>
          <button
            type="button"
            onClick={loadThreads}
            disabled={loading}
            aria-label={lang === 'ar' ? 'تحديث الرسائل' : 'Refresh messages'}
            className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] min-h-[560px] lg:h-[calc(100vh-13rem)]">
          {/* Left/Start Thread List Column (hidden on mobile when a thread is open) */}
          <div
            className={`${
              activeThread ? 'hidden lg:flex' : 'flex'
            } flex-col border-e border-slate-200 bg-white min-h-0`}
          >
            <div className="p-3 border-b border-slate-100 space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder={lang === 'ar' ? 'ابحث باسم العميل أو الهاتف...' : 'Search customer or phone...'}
                  className="w-full h-9 ps-9 pe-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:border-[#0F6B5D]"
                />
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setThreadFilter('all')}
                  className={`h-7 rounded-lg transition-colors ${
                    threadFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {lang === 'ar' ? `الكل (${threads.length})` : `All (${threads.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setThreadFilter('unread')}
                  className={`h-7 rounded-lg transition-colors ${
                    threadFilter === 'unread' ? 'bg-white text-[#0F6B5D] shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {lang === 'ar'
                    ? `غير مقروء (${unreadThreadsCount})`
                    : `Unread (${unreadThreadsCount})`}
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll divide-y divide-slate-100">
              {loading && threads.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {lang === 'ar' ? 'جاري تحميل الرسائل...' : 'Loading messages...'}
                </div>
              ) : filteredThreads.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#0F6B5D] flex items-center justify-center mx-auto">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-slate-800">
                    {threadFilter === 'unread'
                      ? lang === 'ar'
                        ? 'كل المحادثات مقروءة'
                        : 'All conversations read'
                      : lang === 'ar'
                        ? 'لا توجد محادثات مطابقة'
                        : 'No conversations yet'}
                  </p>
                </div>
              ) : (
                filteredThreads.map((t) => {
                  const isSelected = activeKey === t.thread_key;
                  const hasUnread = t.unread_count > 0;
                  return (
                    <button
                      key={t.thread_key}
                      type="button"
                      onClick={() => handleOpenThread(t.thread_key)}
                      className={`w-full px-3.5 py-3 text-start transition-colors flex items-center gap-3 ${
                        isSelected
                          ? 'bg-teal-50/90 border-s-3 border-s-[#0F6B5D]'
                          : hasUnread
                            ? 'bg-[#0F6B5D]/[0.04] hover:bg-slate-50'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-full bg-[#0F6B5D]/12 text-[#0F6B5D] font-bold text-sm flex items-center justify-center shrink-0">
                        {getInitial(t.customer_name)}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {t.customer_name}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {formatTime(t.last_message_at, lang)}
                          </span>
                        </div>
                        {t.listing_title && (
                          <p className="text-[11px] font-medium text-[#0F6B5D] truncate">
                            {t.listing_title}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-[11px] truncate ${
                              hasUnread ? 'font-semibold text-slate-800' : 'text-slate-500'
                            }`}
                          >
                            {t.last_message_text}
                          </p>
                          {hasUnread && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0F6B5D] text-white text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {t.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right/End Conversation Pane */}
          <div className={`${activeThread ? 'flex' : 'hidden lg:flex'} flex-col min-h-0`}>
            {activeThread ? (
              renderConversationPane(activeThread, true)
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center bg-slate-50/70 space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-100 text-[#0F6B5D] flex items-center justify-center">
                  <MessageSquare className="w-7 h-7" />
                </div>
                <div className="space-y-1 max-w-xs">
                  <p className="text-sm font-bold text-slate-900">
                    {lang === 'ar' ? 'اختر محادثة للرد على العميل' : 'Select a conversation to reply'}
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {lang === 'ar'
                      ? 'يمكنك التبديل بين العملاء أو العودة لأي قسم في بوابة المتجر بسلاسة دون مغادرة الشاشة.'
                      : 'Switch between buyers or navigate anywhere in your Store Portal seamlessly.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // BUYER / CUSTOMER MOBILE FOCUSED CHAT VIEW
  // =========================================================================
  if (activeThread) {
    const peerName = activeThread.store_name || activeThread.customer_name;
    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="fixed inset-0 z-50 bg-[#EEF3F0] flex flex-col"
        role="region"
        aria-label={peerName}
      >
        <div className="w-full max-w-3xl mx-auto h-full flex flex-col bg-white sm:shadow-xl sm:border-x sm:border-slate-200 overflow-hidden">
          {renderConversationPane(activeThread, true)}
        </div>
      </div>
    );
  }

  // =========================================================================
  // BUYER CONVERSATIONS LIST
  // =========================================================================
  return (
    <div className={embeddedInCustomerApp ? 'space-y-3' : 'space-y-4 max-w-3xl mx-auto'}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#172B20]">
            {lang === 'ar' ? 'الرسائل' : 'Messages'}
          </h2>
          <p className="text-xs text-[#5E7669] mt-0.5">
            {lang === 'ar'
              ? 'محادثاتك المباشرة مع المتاجر الموثّقة.'
              : 'Your direct conversations with verified stores.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadThreads}
          disabled={loading}
          aria-label={lang === 'ar' ? 'تحديث الرسائل' : 'Refresh messages'}
          className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {loading && threads.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
          {lang === 'ar' ? 'جاري تحميل الرسائل...' : 'Loading messages...'}
        </div>
      ) : threads.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#0F6B5D]/10 text-[#0F6B5D] flex items-center justify-center mx-auto">
            <MessageSquare className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-slate-900">
            {lang === 'ar' ? 'لا توجد رسائل بعد' : 'No messages yet'}
          </p>
          <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
            {lang === 'ar'
              ? 'تواصل مع أي متجر من صفحة الهاتف أو المتجر وستظهر جميع محادثاتك هنا.'
              : 'Message any store from a phone listing or store page and your conversations will appear here.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden divide-y divide-slate-100 shadow-xs">
          {threads.map((t) => {
            const peerName = t.store_name || t.customer_name;
            const hasUnread = t.unread_count > 0;
            return (
              <button
                key={t.thread_key}
                type="button"
                onClick={() => handleOpenThread(t.thread_key)}
                className={`w-full px-4 py-3.5 text-start transition-colors flex items-center gap-3 hover:bg-slate-50 active:bg-slate-100/80 ${
                  hasUnread ? 'bg-[#0F6B5D]/[0.04]' : ''
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-[#0F6B5D]/12 text-[#0F6B5D] font-bold text-sm flex items-center justify-center shrink-0">
                  {getInitial(peerName)}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-slate-900 truncate">
                      {peerName}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatTime(t.last_message_at, lang)}
                    </span>
                  </div>
                  {t.listing_title && (
                    <p className="text-[11.5px] font-medium text-[#0F6B5D] truncate">
                      {t.listing_title}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p
                      className={`text-xs truncate ${
                        hasUnread ? 'font-semibold text-slate-800' : 'text-slate-500'
                      }`}
                    >
                      {t.last_message_text}
                    </p>
                    {hasUnread ? (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0F6B5D] text-white text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {t.unread_count}
                      </span>
                    ) : lang === 'ar' ? (
                      <ChevronLeft className="w-4 h-4 text-slate-300 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
