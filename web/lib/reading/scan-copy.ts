import type { Drug } from '../contracts/drugs';

export function productName(product: Drug) {
  const ingredient = product.activeIngredient.value;
  return product.brand.value ?? (ingredient ? ingredient.charAt(0).toUpperCase() + ingredient.slice(1) : product.id);
}

export const scanCopy = {
  en: {
    intro: 'Add one medicine at a time.',
    takePhoto: 'Take a photo', tryPhoto: 'Take another photo', reading: 'Reading your box photo…',
    loading: 'Loading the scan screen…', search: 'Search by name', searchTitle: 'Find your medicine',
    searchLabel: 'Medicine name', searchHint: 'Type the name printed on the box.',
    useCache: 'Use the demo cache', cacheTitle: 'Cached demo medicines',
    cached: 'Cached demo result', simulated: 'Simulated scan',
    question: 'Is this your medicine?', confirm: 'Yes, this is my medicine', reject: 'No, this is not my medicine',
    capturedPhoto: 'Your box photo', productPhoto: 'Product box photo', noPhoto: 'Box photo unavailable',
    strength: 'Strength printed on the box', frequency: 'How often do you take it?',
    details: 'Leave anything you’re unsure about blank.', patientEntered: 'Patient-entered',
    confirmed: 'Medicines you confirmed', continue: 'Continue to health questions', addAnother: 'Add another medicine',
    reviewConfirmed: 'Review confirmed medicines', remove: 'Remove from list',
    extendedRelease: 'Extended release', insulinPen: 'Insulin pen', inhaler: 'Inhaler', patch: 'Patch',
    eyeDrops: 'Eye drops', injection: 'Injection',
  },
  ar: {
    intro: 'أضف كل دواء على حدة.',
    takePhoto: 'التقط صورة', tryPhoto: 'التقط صورة أخرى', reading: 'جارٍ قراءة صورة العلبة…',
    loading: 'جارٍ تحميل شاشة المسح…', search: 'ابحث بالاسم', searchTitle: 'ابحث عن دوائك',
    searchLabel: 'اسم الدواء', searchHint: 'اكتب الاسم المطبوع على العلبة.',
    useCache: 'استخدم نتائج العرض المحفوظة', cacheTitle: 'الأدوية المحفوظة للعرض التجريبي',
    cached: 'نتيجة محفوظة للعرض التجريبي', simulated: 'مسح تجريبي',
    question: 'هل هذا دواؤك؟', confirm: 'نعم، هذا دوائي', reject: 'لا، هذا ليس دوائي',
    capturedPhoto: 'صورة العلبة التي التقطتها', productPhoto: 'صورة علبة الدواء', noPhoto: 'صورة العلبة غير متاحة',
    strength: 'التركيز المكتوب على العلبة', frequency: 'كم مرة تستخدم هذا الدواء؟',
    details: 'اترك أي خانة لا تعرف إجابتها فارغة.', patientEntered: 'أدخله المريض',
    confirmed: 'الأدوية التي أكّدتها', continue: 'متابعة إلى الأسئلة الصحية', addAnother: 'أضف دواءً آخر',
    reviewConfirmed: 'راجع الأدوية التي أكّدتها', remove: 'إزالة من القائمة',
    extendedRelease: 'ممتد المفعول', insulinPen: 'قلم إنسولين', inhaler: 'بخاخ', patch: 'لصقة',
    eyeDrops: 'قطرة عين', injection: 'حقنة',
  },
} as const;
