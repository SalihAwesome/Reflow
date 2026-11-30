import type { PlanIssue } from '../../lib/engine/plan-check';
import type { ShellLanguage } from '../../lib/shell/routes';

export const reviewCopy = {
  en: {
    queue: 'Review queue', queueHint: 'Cases with red flags or unresolved medicines appear first.',
    case: 'Case review', selectCase: 'Choose a patient to review their case.',
    sections: { summary: 'Summary', checks: 'Checks', medicines: 'Medicines', plan: 'Plan lines', decision: 'Decision' },
    checksOnDraft: 'Checks will appear when a draft is available.', checksOnApproved: 'Checks are complete for this version.',
    linesOnDraft: 'Plan lines will appear when a draft is available.',
    risk: 'Fasting risk', score: 'IDF-DAR score', riskFactors: 'Risk factors', noFactors: 'No scored factors recorded.',
    category: { high: 'High risk', incomplete: 'Incomplete', moderate: 'Moderate risk', low: 'Low risk' },
    flags: 'Red flags', unconfirmed: 'Unconfirmed medicine', confirmed: 'Medicine confirmed', demo: 'Demo patient',
    reviewRedFlags: 'Review red flags and start the draft', flagsReviewed: 'Red flags reviewed by',
    newerRedFlags: 'A newer case reports red flags. Open the newer case to review its plan.',
    openNewerCase: 'Open the newer case', chooseTiming: 'Choose a time',
    signIn: 'Pharmacist sign-in', email: 'Email', password: 'Password', enter: 'Sign in', loading: 'Loading cases…',
    pending: 'Saving…', refresh: 'Refresh page', back: 'Back to review queue',
    medicines: 'Medicines and box readings', noMedicines: 'No medicine details recorded.',
    photo: 'Box photo', removed: 'Photo deleted after approval', missingPhoto: 'No box photo available',
    photoPending: 'Photo removal pending', ingredient: 'Active ingredient', strength: 'Strength', form: 'Dosage form',
    frequency: 'Doses per day', enteredStrength: 'Patient-entered strength', enteredFrequency: 'Patient-entered frequency',
    source: 'Reading source', missing: 'Not recorded',
    sources: { camera: 'Camera', manual: 'Manual selection', cache: 'Cached reading', simulation: 'Simulated' },
    plan: 'Draft plan', noDraft: 'This case needs clinician review before a draft can be prepared.',
    unsigned: 'Draft rule, not reviewed', rule: 'Rule', unscheduled: 'Unscheduled, pharmacist decides',
    waiting: 'Waiting for prescriber', waitingPharmacist: 'Waiting for pharmacist', sent: 'Sent to prescriber',
    sign: 'Approve line', schedule: 'Edit time or dose', resolve: 'Resolve unscheduled line', add: 'Add another dose',
    record: 'Record prescriber decision', send: 'Mark sent to prescriber', note: 'Add console-only note',
    noteLabel: 'Console-only note', save: 'Save', timing: 'Timing', time: 'Local time', beforeMeal: 'Minutes before suhoor',
    dose: 'Dose quantity in prescribed doses', unit: 'prescribed doses', prescriber: 'Prescriber name', fixed: 'Fixed time',
    slots: { suhoor: 'Suhoor', iftar: 'Iftar', night: 'Night' },
    labels: { move: 'Move', adjust: 'Adjust', prescriber: 'Prescriber', 'not-advised': 'Not advised' },
    signFasting: 'Sign fasting advice', checks: 'Plan checks', warning: 'Warning', blocked: 'Blocks approval',
    unavailableCheck: 'The check needs the case’s fasting window and complete plan data.',
    noBlocks: 'Whole-plan check passed.', confirmationNeeded: 'Medicine confirmation is required before scheduling.',
    approval: 'Plan approval', approve: 'Approve plan', needsReview: 'Resolve the outstanding items before approval.',
    approved: 'Plan approved', licence: 'Licence', pendingCleanup: 'Retry photo cleanup',
    audit: 'Edit history', before: 'Previous', after: 'Updated', noChanges: 'No edits recorded.',
  },
  ar: {
    queue: 'قائمة المراجعة', queueHint: 'تظهر الحالات ذات علامات الخطر أو الأدوية غير المحسومة أولًا.',
    case: 'مراجعة الحالة', selectCase: 'اختر مريضًا لمراجعة حالته.',
    sections: { summary: 'الملخص', checks: 'الفحوصات', medicines: 'الأدوية', plan: 'بنود الخطة', decision: 'القرار' },
    checksOnDraft: 'تظهر الفحوصات عند توفر المسودة.', checksOnApproved: 'اكتملت فحوصات هذه النسخة.',
    linesOnDraft: 'تظهر بنود الخطة عند توفر المسودة.',
    risk: 'مخاطر الصيام', score: 'درجة الاتحاد الدولي للسكري ودار', riskFactors: 'عوامل الخطر', noFactors: 'لم تُسجّل عوامل مُحتسبة.',
    category: { high: 'مخاطر عالية', incomplete: 'تقييم غير مكتمل', moderate: 'مخاطر متوسطة', low: 'مخاطر منخفضة' },
    flags: 'علامات الخطر', unconfirmed: 'دواء غير مؤكّد', confirmed: 'تم تأكيد الدواء', demo: 'مريض تجريبي',
    reviewRedFlags: 'راجع علامات الخطر وابدأ المسودة', flagsReviewed: 'راجع علامات الخطر',
    newerRedFlags: 'توجد حالة أحدث تتضمن علامات خطر. افتح الحالة الأحدث لمراجعة خطتها.',
    openNewerCase: 'افتح الحالة الأحدث', chooseTiming: 'اختر وقتًا',
    signIn: 'تسجيل دخول الصيدلي', email: 'البريد الإلكتروني', password: 'كلمة المرور', enter: 'تسجيل الدخول', loading: 'جارٍ تحميل الحالات…',
    pending: 'جارٍ الحفظ…', refresh: 'إعادة تحميل الصفحة', back: 'العودة إلى قائمة المراجعة',
    medicines: 'الأدوية ونتائج قراءة العلب', noMedicines: 'لم تُسجّل تفاصيل الأدوية.',
    photo: 'صورة العلبة', removed: 'حُذفت الصورة بعد الاعتماد', missingPhoto: 'صورة العلبة غير متاحة',
    photoPending: 'بانتظار حذف الصورة', ingredient: 'المادة الفعّالة', strength: 'التركيز', form: 'الشكل الدوائي',
    frequency: 'الجرعات في اليوم', enteredStrength: 'التركيز الذي أدخله المريض', enteredFrequency: 'التكرار الذي أدخله المريض',
    source: 'مصدر القراءة', missing: 'غير مسجّل',
    sources: { camera: 'الكاميرا', manual: 'اختيار يدوي', cache: 'قراءة مخزّنة', simulation: 'محاكاة' },
    plan: 'مسودة الخطة', noDraft: 'تحتاج الحالة إلى مراجعة مختص قبل إعداد مسودة.',
    unsigned: 'قاعدة مسودة غير مراجَعة', rule: 'القاعدة', unscheduled: 'غير مجدول، يقرّر الصيدلي',
    waiting: 'بانتظار الطبيب الواصف', waitingPharmacist: 'بانتظار الصيدلي', sent: 'أُحيل إلى الطبيب الواصف',
    sign: 'اعتماد البند', schedule: 'تعديل الوقت أو الجرعة', resolve: 'معالجة البند غير المجدول', add: 'إضافة جرعة أخرى',
    record: 'تسجيل قرار الطبيب الواصف', send: 'تسجيل الإحالة إلى الطبيب الواصف', note: 'إضافة ملاحظة للصيدلي فقط',
    noteLabel: 'ملاحظة للصيدلي فقط', save: 'حفظ', timing: 'التوقيت', time: 'التوقيت المحلي', beforeMeal: 'دقائق قبل السحور',
    dose: 'الكمية بالجرعات الموصوفة', unit: 'جرعات موصوفة', prescriber: 'اسم الطبيب الواصف', fixed: 'وقت ثابت',
    slots: { suhoor: 'السحور', iftar: 'الإفطار', night: 'الليل' },
    labels: { move: 'تغيير الوقت', adjust: 'تعديل الجرعة', prescriber: 'الطبيب الواصف', 'not-advised': 'غير منصوح به' },
    signFasting: 'اعتماد توصية الصيام', checks: 'فحوصات الخطة', warning: 'تنبيه', blocked: 'يمنع الاعتماد',
    unavailableCheck: 'يتطلّب الفحص فترة الصيام وبيانات الخطة الكاملة.',
    noBlocks: 'اجتازت الخطة الفحص.', confirmationNeeded: 'يجب تأكيد الدواء قبل جدولته.',
    approval: 'اعتماد الخطة', approve: 'اعتماد الخطة', needsReview: 'عالج البنود المعلّقة قبل الاعتماد.',
    approved: 'اعتُمدت الخطة', licence: 'الترخيص', pendingCleanup: 'إعادة محاولة حذف الصور',
    audit: 'سجل التعديلات', before: 'قبل التعديل', after: 'بعد التعديل', noChanges: 'لم تُسجّل تعديلات.',
  },
} as const;

const issueLabels = {
  'waiting-for-prescriber': ['The prescriber decision is still pending.', 'لا يزال قرار الطبيب الواصف معلقًا.'],
  'prescriber-decision-missing': ['Record the prescriber’s decision.', 'سجّل قرار الطبيب الواصف.'],
  'unsigned-rule': ['This patient’s plan uses a rule that needs review.', 'تستخدم خطة المريض قاعدة تحتاج إلى مراجعة.'],
  'unscheduled': ['Resolve the unscheduled medicine.', 'عالج الدواء غير المجدول.'],
  'needs-pharmacist': ['Sign the plan line as the reviewing pharmacist.', 'اعتمد بند الخطة بصفتك الصيدلي المراجع.'],
  'patient-entered': ['Verify the patient-entered frequency and sign the line.', 'تحقق من التكرار الذي أدخله المريض واعتمد البند.'],
  'fasting-not-advised': ['Review and sign the fasting advice.', 'راجع توصية الصيام واعتمدها.'],
  'band-modes-mismatch': ['Verify or save a plan line to refresh monitoring for the confirmed medicines.', 'اعتمد بندًا في الخطة أو احفظه لتحديث المراقبة حسب الأدوية المؤكّدة.'],
  'wake-time-unknown': ['The patient’s wake time is unknown.', 'وقت استيقاظ المريض غير معروف.'],
  'min-gap': ['The interval between doses is too short.', 'الفاصل بين الجرعات قصير جدًا.'],
  'min-gap-unset': ['Confirm the minimum interval for this medicine.', 'تحقق من الحد الأدنى للفاصل بين جرعات هذا الدواء.'],
  'interaction-gap': ['These medicines need more time between doses.', 'تحتاج هذه الأدوية إلى فاصل زمني أطول.'],
  'food-rule': ['Review the meal requirements for this medicine.', 'راجع متطلبات تناول الدواء مع الطعام.'],
  'pill-burden': ['Review the tablet count in this slot.', 'راجع عدد الأقراص في هذا التوقيت.'],
  'no-split': ['This dose must not be split.', 'هذه الجرعة لا تقبل التقسيم.'],
} satisfies Partial<Record<PlanIssue['code'], readonly [string, string]>>;

export function issueLabel(code: PlanIssue['code'], lang: ShellLanguage) {
  const messages: Partial<Record<PlanIssue['code'], readonly [string, string]>> = issueLabels;
  return messages[code]?.[lang === 'en' ? 0 : 1]
    ?? (lang === 'ar' ? 'راجع تفاصيل هذا البند.' : 'Review this plan item.');
}

const arabicFactors: Record<string, string> = {
  pregnancy: 'الحمل', 'diabetes-type': 'نوع السكري', duration: 'مدة الإصابة بالسكري', treatment: 'علاج السكري',
  hypoglycemia: 'انخفاض سكر الدم', a1c: 'السكر التراكمي', 'glucose-monitoring': 'مراقبة سكر الدم',
  'hyperglycemic-emergencies': 'حالات فرط سكر الدم الطارئة', macrovascular: 'أمراض الأوعية الدموية الكبيرة',
  nephropathy: 'وظائف الكلى', 'other-microvascular': 'مضاعفات الأوعية الدموية الصغيرة الأخرى',
  'cognition-frailty': 'القدرات الإدراكية والهشاشة', 'physical-labor': 'الجهد البدني',
  'fasting-education': 'التثقيف حول الصيام', 'fasting-hours': 'ساعات الصيام',
};

export function arabicFactorName(id: string) {
  return arabicFactors[id];
}
