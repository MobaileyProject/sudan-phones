import { Language } from '../types';

export function formatHumanTimestamp(raw: string | undefined | null, lang: Language): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  try {
    return d.toLocaleString(lang === 'ar' ? 'ar-SD' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return raw.slice(0, 16).replace('T', ' ');
  }
}

const DOC_KIND_LABELS: Record<string, { ar: string; en: string }> = {
  id_front: { ar: 'البطاقة القومية — الوجه الأمامي', en: 'National ID (Front)' },
  id_back: { ar: 'البطاقة القومية — الوجه الخلفي', en: 'National ID (Back)' },
  commercial: { ar: 'السجل التجاري / الرخصة', en: 'Commercial Registration' },
  signboard: { ar: 'صورة لافتة / واجهة المتجر', en: 'Storefront / Signboard Photo' },
  storefront: { ar: 'صورة واجهة المتجر', en: 'Storefront Photo' },
  storefront_photo: { ar: 'صورة واجهة المتجر', en: 'Storefront Photo' },
  license: { ar: 'رخصة المحل التجاري', en: 'Business License' },
  document: { ar: 'مستند توثيق', en: 'Verification Document' },
};

export function formatDocKind(kind: string, lang: Language): string {
  const key = (kind || '').toLowerCase().trim();
  const hit = DOC_KIND_LABELS[key];
  if (hit) return lang === 'ar' ? hit.ar : hit.en;
  return kind || (lang === 'ar' ? 'مستند' : 'Document');
}

const AUDIT_ACTION_META: Record<
  string,
  { ar: string; en: string; tone: 'emerald' | 'amber' | 'red' | 'blue' | 'slate' }
> = {
  'verification.decided': { ar: 'قرار توثيق متجر', en: 'Store Verification Decision', tone: 'emerald' },
  'verification.approved': { ar: 'اعتماد وتوثيق متجر', en: 'Store Approved', tone: 'emerald' },
  'verification.rejected': { ar: 'رفض طلب متجر', en: 'Store Rejected', tone: 'red' },
  'verification.documents_accessed': { ar: 'فحص مستندات سرية', en: 'Private Docs Inspected', tone: 'blue' },
  'verification.submitted': { ar: 'إرسال طلب توثيق', en: 'Verification Submitted', tone: 'blue' },
  'listing.status.paused': { ar: 'إيقاف إعلان مؤقتاً', en: 'Listing Paused', tone: 'amber' },
  'listing.status.published': { ar: 'نشر / تفعيل إعلان', en: 'Listing Published', tone: 'emerald' },
  'listing.status.removed': { ar: 'حذف إعلان', en: 'Listing Removed', tone: 'red' },
  'listing.stock': { ar: 'تحديث المخزون', en: 'Stock Updated', tone: 'blue' },
  'listing.price': { ar: 'تحديث السعر', en: 'Price Updated', tone: 'blue' },
  'listing.created': { ar: 'إضافة إعلان جديد', en: 'Listing Created', tone: 'emerald' },
  'listing.updated': { ar: 'تعديل إعلان', en: 'Listing Updated', tone: 'blue' },
  'listing.flagged': { ar: 'تعليم إعلان للمراجعة', en: 'Listing Flagged', tone: 'amber' },
  'listing.removed': { ar: 'إزالة إعلان', en: 'Listing Removed', tone: 'red' },
  'listing.cleared': { ar: 'تبرئة إعلان', en: 'Listing Cleared', tone: 'emerald' },
  'store.suspended': { ar: 'تعليق متجر', en: 'Store Suspended', tone: 'red' },
  'store.created': { ar: 'إنشاء ملف متجر', en: 'Store Created', tone: 'emerald' },
  'store.updated': { ar: 'تحديث بيانات متجر', en: 'Store Updated', tone: 'blue' },
  'report.created': { ar: 'بلاغ عميل جديد', en: 'Customer Report Created', tone: 'amber' },
  'report.resolved': { ar: 'معالجة بلاغ عميل', en: 'Customer Report Resolved', tone: 'emerald' },
  'report.dismissed': { ar: 'استبعاد بلاغ', en: 'Customer Report Dismissed', tone: 'slate' },
  'identity.register': { ar: 'تسجيل حساب جديد', en: 'Account Registered', tone: 'slate' },
  'identity.verified': { ar: 'توثيق رقم/بريد حساب', en: 'Account Verified', tone: 'emerald' },
  'role.created': { ar: 'إنشاء دور إداري', en: 'Admin Role Created', tone: 'blue' },
  'role.updated': { ar: 'تحديث صلاحيات دور', en: 'Admin Role Updated', tone: 'blue' },
  'role.assigned': { ar: 'إسناد دور إداري', en: 'Admin Role Assigned', tone: 'blue' },
  'approval.requested': { ar: 'طلب موافقة مزدوجة', en: 'Dual Approval Requested', tone: 'amber' },
  'approval.decided': { ar: 'قرار موافقة مزدوجة', en: 'Dual Approval Decided', tone: 'emerald' },
  'ad.created': { ar: 'إنشاء إعلان مموّل', en: 'Sponsored Ad Created', tone: 'blue' },
  'ad.updated': { ar: 'تحديث إعلان مموّل', en: 'Sponsored Ad Updated', tone: 'blue' },
};

export function formatAuditAction(
  action: string,
  lang: Language
): { label: string; badgeClass: string } {
  const key = (action || '').toLowerCase().trim();
  const meta = AUDIT_ACTION_META[key];
  const toneClasses = {
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    red: 'bg-red-50 text-red-800 border-red-200',
    blue: 'bg-blue-50 text-blue-800 border-blue-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  if (meta) {
    return {
      label: lang === 'ar' ? meta.ar : meta.en,
      badgeClass: toneClasses[meta.tone],
    };
  }
  return {
    label: action,
    badgeClass: toneClasses.slate,
  };
}
