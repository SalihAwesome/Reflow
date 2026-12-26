type Entry = readonly [title: string, text: string];

const english = {
  title: 'Reflow: your Ramadan medicine plan',
  description: 'Send your medicine list to your pharmacy. After a pharmacist approves your plan, you see your dose times for suhoor, iftar and the night.',
  footer: 'Help and information', helpLink: 'Help',
  footerNote: 'Reflow doesn’t replace your doctor or pharmacist.',
  notFound: { title: 'We can’t find this page', text: 'The link may be old, or the address may have a typing mistake.' },
  roles: {
    title: 'For families and pharmacists',
    caregiver: {
      title: 'Follow a relative’s plan',
      text: 'Ask them for an invitation link. You then see their plan, the doses they record and their alerts.',
      action: 'Create a caregiver account',
    },
    pharmacist: {
      title: 'Review plans as a pharmacist',
      text: 'Send a request with your licence number. An administrator approves it before you see any patient.',
      action: 'Request access',
    },
  },
  help: {
    title: 'Questions and answers',
    intro: 'Choose a question to read its answer.',
    groups: [
      ['For patients', [
        ['How do I get a plan?', 'Create a patient account and fill in your profile. Add each medicine, answer the health questions, then choose “Send to my pharmacy”. Your dose times appear after a pharmacist approves the plan and you accept it.'],
        ['How do I know where my case is?', 'Home shows the steps and marks the one you are at.'],
        ['My medicines changed. What do I do?', 'Open Plan and choose “My medicines changed”. Your pharmacist reviews the new list. Your current plan stays active until you accept a new one.'],
        ['I marked a dose by mistake. Can I fix it?', 'Yes. Open Daily log and choose “Undo” or “Change” next to the dose.'],
        ['Can I show my doctor what I recorded?', 'Yes. Open Daily log, then the history. You can print the last 30 days or save them as a PDF.'],
        ['How do reminders work?', 'Choose “Enable dose notifications” on Home. Reminders work in Chrome on Android phones and on computers. On iPhone (iOS 16.4 or later), first tap Share in Safari, choose “Add to Home Screen”, and open Reflow from there.'],
        ['Does Reflow work without internet?', 'Yes, after you open it once with internet. It shows your plan and lets you record doses, and sends them to your pharmacy when the internet is back. Without internet, reminders ring only while Reflow is open on your screen.'],
        ['How do I delete my account?', 'Open your profile, then Account settings, then “Delete account”. This also deletes your records and box photos.'],
      ]],
      ['For families', [
        ['How do I follow a relative’s plan?', 'Ask your relative to open their profile, choose “Manage caregiver access” and create an invitation link. Open the link, create a caregiver account and accept the invitation.'],
        ['What do I see?', 'You see the plan your relative accepted, the doses they record and their alerts. An alert can say that a reading was out of range, but you don’t see the readings.'],
        ['How does my relative end my access?', 'They choose “Remove access” next to your name on the same page.'],
      ]],
      ['For pharmacists', [
        ['How do I get access?', 'Create an account, choose “A pharmacist” and enter your licence number. You can sign in after an administrator approves the request.'],
        ['Does Reflow decide the dose times?', 'Reflow suggests times from its rules. A pharmacist checks and approves every plan before the patient sees it. Medicines without a rule have no suggested time, so the pharmacist sets it.'],
      ]],
    ] as readonly (readonly [string, readonly Entry[]])[],
  },
  privacy: {
    title: 'Privacy',
    intro: 'This page says what Reflow stores, who can see it and how you delete it.',
    demo: 'Reflow is a demo. Don’t enter real health information. Anyone who opens the demo pharmacist account can see what you send to the demo pharmacy.',
    sections: [
      ['What Reflow stores', [
        'Your name, your email address and your password, in a form that nobody can read.',
        'For patients: your age, weight, sex, city and pharmacy, your medicines and box photos, and your health answers.',
        'A phone number, if a patient chooses to add one.',
        'The messages between a patient and their pharmacist, when they were sent and how far each of the two has read.',
        'If you count your medicines: how many units you had, how many you take each time and when you counted.',
        'What you record: doses, glucose readings, symptoms and, if you connect a band, its movement and heart rate summaries.',
        'Your plans, your alerts and, if you turn on notifications, the address of your browser for sending them.',
        'For pharmacists who ask for access: the pharmacy where you work and your licence number.',
      ]],
      ['Who can see it', [
        'The pharmacists of the pharmacy you choose see your case, your plans, what you record and your alerts.',
        'In Reflow, only you and your own pharmacist, the one who approved your newest plan, can read your chat. If your pharmacist changes, the former one can no longer open it, and you still can.',
        'Only your own pharmacist sees your phone number, so they can call you. Only you see your medicine counts.',
        'Everyone who uses a demo account can read its chat.',
        'Caregivers you invite see your accepted plan, the doses you record and your alerts. They don’t see your glucose readings or box photos.',
        'Administrators approve pharmacists and run the database, so they can reach everything that Reflow stores.',
      ]],
      ['Other services', [
        'Supabase stores the data and the photos. Vercel runs the website.',
        'Your phone reads the barcode on a box photo. If there is no readable barcode, Reflow sends the photo to Fireworks AI, which reads the text on the box.',
        'Reflow has no advertising and no visitor tracking.',
      ]],
      ['Cookies', [
        'Reflow uses cookies to keep you signed in and to remember your language. Your browser also remembers which guided tours you finished.',
      ]],
      ['On your phone', [
        'Your browser keeps a copy of your plan and today’s doses, so that Reflow works without internet. Reflow deletes the copy when you sign out or when another account uses the browser.',
        'A dose you record without internet stays on the phone until Reflow sends it, also after you sign out. It holds identification codes and times, not medicine names. Deleting your account removes it.',
      ]],
      ['How long it stays', [
        'Your records stay until you delete your account.',
        'Deleting your account also deletes your chat messages, your phone number and your medicine counts.',
        'Reflow deletes box photos after a pharmacist approves your plan, unless you chose to keep them.',
        'To delete everything, open Account settings and choose “Delete account”. A list of past actions stays. It holds identification codes and times, not names or health details.',
      ]],
    ] as readonly (readonly [string, readonly string[]])[],
  },
  about: {
    title: 'About Reflow',
    intro: 'Reflow helps people in Qatar who take daily medicine plan their doses for Ramadan with a pharmacist.',
    sections: [
      ['How a plan is made', 'You send your medicines and health answers. Reflow suggests a time for each dose and marks what needs attention. A pharmacist checks the plan and approves it. You see dose times only after that.'],
      ['What Reflow doesn’t do', 'Reflow doesn’t diagnose, and it doesn’t change how much medicine you take in a day. It doesn’t replace your doctor or pharmacist. In an emergency, call 999.'],
      ['Where it stands today', 'Reflow is a demo. Its timing rules are drafts that no pharmacist has checked yet, so only the made-up demo patients can get an approved plan. Its prayer times cover Doha.'],
    ] as readonly Entry[],
  },
};

export const siteCopy = {
  en: english,
  ar: {
    title: 'ريفلو: خطة أدويتك في رمضان',
    description: 'أرسل قائمة أدويتك إلى صيدليتك. وبعد أن يعتمد الصيدلي خطتك، تظهر لك مواعيد جرعاتك عند السحور والإفطار وفي الليل.',
    footer: 'المساعدة والمعلومات', helpLink: 'المساعدة',
    footerNote: 'لا يحل ريفلو محل طبيبك أو صيدليك.',
    notFound: { title: 'لم نجد هذه الصفحة', text: 'قد يكون الرابط قديمًا، أو قد يكون في العنوان خطأ في الكتابة.' },
    roles: {
      title: 'للعائلات والصيادلة',
      caregiver: {
        title: 'تابع خطة قريبك',
        text: 'اطلب منه رابط دعوة. وبعدها ترى خطته والجرعات التي يسجّلها وتنبيهاته.',
        action: 'إنشاء حساب مقدم رعاية',
      },
      pharmacist: {
        title: 'راجع الخطط بصفتك صيدليًا',
        text: 'أرسل طلبًا مع رقم ترخيصك. ولن ترى أي مريض قبل أن يوافق عليه أحد المسؤولين.',
        action: 'طلب الوصول',
      },
    },
    help: {
      title: 'أسئلة وأجوبة',
      intro: 'اختر سؤالًا لتقرأ إجابته.',
      groups: [
        ['للمرضى', [
          ['كيف أحصل على خطة؟', 'أنشئ حساب مريض وأكمل ملفك الشخصي. أضف كل دواء، وأجب عن الأسئلة الصحية، ثم أرسل الحالة إلى صيدليتك. تظهر مواعيد جرعاتك بعد أن يعتمد الصيدلي الخطة وتقبلها أنت.'],
          ['كيف أعرف أين وصلت حالتي؟', 'تعرض الصفحة الرئيسية الخطوات وتحدّد الخطوة التي وصلت إليها.'],
          ['تغيّرت أدويتي. ماذا أفعل؟', 'افتح الخطة واختر «تغيّرت أدويتي». يراجع صيدليك القائمة الجديدة، وتبقى خطتك الحالية سارية حتى تقبل خطة جديدة.'],
          ['سجّلت جرعة بالخطأ. هل يمكنني تصحيحها؟', 'نعم. افتح السجل اليومي واختر «تراجع» أو «تغيير» بجانب الجرعة.'],
          ['هل يمكنني أن أعرض ما سجّلته على طبيبي؟', 'نعم. افتح السجل اليومي ثم سجل الجرعات. يمكنك طباعة آخر ٣٠ يومًا أو حفظها بصيغة PDF.'],
          ['كيف تعمل التنبيهات؟', 'اختر «تفعيل تنبيهات الجرعات» في الصفحة الرئيسية. تعمل التنبيهات في متصفح Chrome على هواتف أندرويد وعلى أجهزة الكمبيوتر. على آيفون (iOS 16.4 أو أحدث) اضغط أولاً «مشاركة» في Safari، ثم اختر «إضافة إلى الشاشة الرئيسية»، وافتح Reflow من هناك.'],
          ['هل يعمل ريفلو من دون إنترنت؟', 'نعم، بعد أن تفتحه مرة واحدة مع اتصال بالإنترنت. يعرض خطتك ويتيح لك تسجيل الجرعات، ثم يرسلها إلى صيدليتك عند عودة الإنترنت. ومن دون إنترنت، تعمل التذكيرات فقط ما دام ريفلو مفتوحًا على شاشتك.'],
          ['كيف أحذف حسابي؟', 'افتح ملفك الشخصي ثم إعدادات الحساب ثم «حذف الحساب». يُحذف معه سجلك وصور العلب.'],
        ]],
        ['للعائلات', [
          ['كيف أتابع خطة قريبي؟', 'اطلب من قريبك أن يفتح ملفه الشخصي ويختار «إدارة وصول مقدم الرعاية» وينشئ رابط دعوة. افتح الرابط، وأنشئ حساب مقدم رعاية، ثم اقبل الدعوة.'],
          ['ماذا أرى؟', 'ترى الخطة التي قبلها قريبك والجرعات التي يسجّلها وتنبيهاته. قد يذكر التنبيه أن قراءة ما خارج النطاق، لكنك لا ترى القراءات.'],
          ['كيف ينهي قريبي وصولي؟', 'يختار «إزالة الوصول» بجانب اسمك في الصفحة نفسها.'],
        ]],
        ['للصيادلة', [
          ['كيف أحصل على الوصول؟', 'أنشئ حسابًا واختر «صيدلي» وأدخل رقم ترخيصك. يمكنك تسجيل الدخول بعد أن يوافق أحد المسؤولين على الطلب.'],
          ['هل يقرر ريفلو مواعيد الجرعات؟', 'يقترح ريفلو المواعيد وفق قواعده، ويراجع الصيدلي كل خطة ويعتمدها قبل أن يراها المريض. أما الأدوية التي لا قاعدة لها فيحدّد الصيدلي مواعيدها.'],
        ]],
      ] as readonly (readonly [string, readonly Entry[]])[],
    },
    privacy: {
      title: 'الخصوصية',
      intro: 'توضح هذه الصفحة ما يحفظه ريفلو، ومن يمكنه رؤيته، وكيف تحذفه.',
      demo: 'ريفلو نسخة تجريبية. لا تُدخل معلومات صحية حقيقية. يمكن لأي شخص يفتح حساب الصيدلي التجريبي أن يرى ما ترسله إلى الصيدلية التجريبية.',
      sections: [
        ['ما يحفظه ريفلو', [
          'اسمك وبريدك الإلكتروني وكلمة مرورك بصيغة لا يمكن لأحد قراءتها.',
          'للمرضى: عمرك ووزنك وجنسك ومدينتك وصيدليتك، وأدويتك وصور العلب، وإجاباتك الصحية.',
          'رقم هاتف، إذا اختار المريض إضافته.',
          'الرسائل بين المريض وصيدليه، ووقت إرسالها، وإلى أين وصل كل منهما في قراءتها.',
          'إذا أحصيت أدويتك: عدد الوحدات التي كانت لديك، وكم تأخذ في كل مرة، ووقت العدّ.',
          'ما تسجّله: الجرعات وقراءات السكر والأعراض، وملخصات الحركة ونبض القلب إذا وصلت السوار.',
          'خططك وتنبيهاتك، وعنوان متصفحك لإرسال الإشعارات إذا فعّلتها.',
          'للصيادلة الذين يطلبون الوصول: الصيدلية التي تعمل فيها ورقم ترخيصك.',
        ]],
        ['من يمكنه رؤيته', [
          'يرى صيادلة الصيدلية التي تختارها حالتك وخططك وما تسجّله وتنبيهاتك.',
          'في ريفلو، لا يقرأ محادثتك إلا أنت وصيدليك، وهو من اعتمد أحدث خطة لك. إذا تغيّر صيدليك فلن يستطيع السابق فتحها، وتبقى أنت قادرًا على قراءتها.',
          'لا يرى رقم هاتفك إلا صيدليك، ليتصل بك. ولا يرى عدد أدويتك غيرك.',
          'كل من يستخدم حسابًا تجريبيًا يمكنه قراءة محادثته.',
          'يرى مقدمو الرعاية الذين تدعوهم خطتك المقبولة والجرعات التي تسجّلها وتنبيهاتك، ولا يرون قراءات السكر أو صور العلب.',
          'يوافق المسؤولون على طلبات الصيادلة ويديرون قاعدة البيانات، لذلك يمكنهم الوصول إلى كل ما يحفظه ريفلو.',
        ]],
        ['خدمات أخرى', [
          'تحفظ Supabase البيانات والصور، وتشغّل Vercel الموقع.',
          'يقرأ هاتفك الباركود في صورة العلبة. وإذا لم يوجد باركود واضح، يرسل ريفلو الصورة إلى Fireworks AI لقراءة النص المكتوب على العلبة.',
          'لا توجد في ريفلو إعلانات ولا تتبّع للزوار.',
        ]],
        ['ملفات تعريف الارتباط', [
          'يستخدم ريفلو ملفات تعريف الارتباط لإبقائك مسجّل الدخول ولتذكّر لغتك. ويتذكر متصفحك أيضًا الجولات الإرشادية التي أكملتها.',
        ]],
        ['على هاتفك', [
          'يحتفظ متصفحك بنسخة من خطتك وجرعات اليوم ليعمل ريفلو من دون إنترنت. يحذف ريفلو هذه النسخة عندما تسجّل الخروج أو عندما يستخدم المتصفح حساب آخر.',
          'تبقى الجرعة التي تسجّلها من دون إنترنت على الهاتف حتى يرسلها ريفلو، حتى بعد تسجيل الخروج. وتحتوي على رموز تعريف وأوقات فقط، دون أسماء الأدوية. ويزيلها حذف حسابك.',
        ]],
        ['مدة الاحتفاظ', [
          'يبقى سجلك محفوظًا حتى تحذف حسابك.',
          'يؤدي حذف حسابك أيضًا إلى حذف رسائل محادثتك ورقم هاتفك وعدد أدويتك.',
          'يحذف ريفلو صور العلب بعد أن يعتمد الصيدلي خطتك، إلا إذا اخترت الاحتفاظ بها.',
          'لحذف كل شيء، افتح إعدادات الحساب واختر «حذف الحساب». تبقى قائمة بالإجراءات السابقة تحتوي على رموز تعريف وأوقات فقط، دون أسماء أو تفاصيل صحية.',
        ]],
      ] as readonly (readonly [string, readonly string[]])[],
    },
    about: {
      title: 'عن ريفلو',
      intro: 'يساعد ريفلو من يتناولون أدوية يومية في قطر على ترتيب مواعيد جرعاتهم في رمضان مع صيدلي.',
      sections: [
        ['كيف تُعدّ الخطة', 'ترسل أدويتك وإجاباتك الصحية. يقترح ريفلو موعدًا لكل جرعة ويحدّد ما يحتاج إلى انتباه. يراجع الصيدلي الخطة ويعتمدها، ولا تظهر لك مواعيد الجرعات إلا بعد ذلك.'],
        ['ما لا يفعله ريفلو', 'لا يشخّص ريفلو الأمراض، ولا يغيّر كمية الدواء التي تأخذها في اليوم، ولا يحل محل طبيبك أو صيدليك. في الحالات الطارئة اتصل على ٩٩٩.'],
        ['أين وصل المشروع', 'ريفلو نسخة تجريبية. قواعد المواعيد فيه مسودات لم يراجعها أي صيدلي بعد، ولذلك لا يحصل على خطة معتمدة إلا المرضى التجريبيون. ومواقيت الصلاة فيه خاصة بالدوحة.'],
      ] as readonly Entry[],
    },
  } satisfies typeof english,
};
