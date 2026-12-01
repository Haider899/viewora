import React, { createContext, useContext, useState, useEffect } from 'react';

export type LanguageCode = 'EN' | 'UR' | 'AR' | 'HI' | 'BN';

export const SUPPORTED_LANGUAGES: Array<{
  code: LanguageCode;
  label: string;
  native: string;
  dir: 'ltr' | 'rtl';
  googleCode: string;
}> = [
  { code: 'EN', label: 'English', native: 'English', dir: 'ltr', googleCode: 'en' },
  { code: 'UR', label: 'Urdu', native: 'اردو', dir: 'rtl', googleCode: 'ur' },
  { code: 'AR', label: 'Arabic', native: 'العربية', dir: 'rtl', googleCode: 'ar' },
  { code: 'HI', label: 'Hindi', native: 'हिन्दी', dir: 'ltr', googleCode: 'hi' },
  { code: 'BN', label: 'Bengali', native: 'বাংলা', dir: 'ltr', googleCode: 'bn' },
];

const TRANSLATIONS: Record<LanguageCode, Record<string, string>> = {
  EN: {
    welcomeBack: 'Welcome Back!',
    loginSubtitle: 'Login to your account to continue',
    emailOrUsername: 'Email or Username',
    password: 'Password',
    logIn: 'Log In',
    signingIn: 'Signing in…',
    forgotPassword: 'Forgot Password?',
    newUser: 'New User?',
    signUp: 'Sign Up',
    createAccount: 'Create Your Account',
    createSubtitle: 'Join U-Ads in under a minute',
    fullName: 'Full Name',
    emailAddress: 'Email Address',
    confirmPassword: 'Confirm Password',
    alreadyHaveAccount: 'Already have an account?',
    signIn: 'Sign In',
    heroLine1: 'Grow Your',
    heroLine2: 'Earnings with',
    heroSub: 'Watch Ads, Earn Real USD & Grow with Our Trusted Platform',
    startEarningWith: 'Start Earning with',
    signupHeroSub: 'Create your account — watch ads and earn 95% advertiser revenue share.',
    secureFooter: 'A secure and reliable platform for your financial growth and success.',
    or: 'or',
    home: 'Home',
    ads: 'Ads',
    packages: 'Packages',
    deposit: 'Deposit',
    withdraw: 'Withdraw',
    referrals: 'Referrals',
    transactions: 'Transactions',
    support: 'Support',
    profile: 'Profile',
    settings: 'Settings',
  },
  UR: {
    welcomeBack: 'خوش آمدید!',
    loginSubtitle: 'جاری رکھنے کے لیے اپنے اکاؤنٹ میں لاگ ان کریں',
    emailOrUsername: 'ای میل یا یوزرنیم',
    password: 'پاس ورڈ',
    logIn: 'لاگ ان کریں',
    signingIn: 'لاگ ان ہو رہا ہے…',
    forgotPassword: 'پاس ورڈ بھول گئے؟',
    newUser: 'نئے صارف؟',
    signUp: 'اکاؤنٹ بنائیں',
    createAccount: 'نیا اکاؤنٹ بنائیں',
    createSubtitle: 'ایک منٹ سے کم وقت میں U-Ads جوائن کریں',
    fullName: 'پورا نام',
    emailAddress: 'ای میل ایڈریس',
    confirmPassword: 'پاس ورڈ کی تصدیق کریں',
    alreadyHaveAccount: 'پہلے سے اکاؤنٹ موجود ہے؟',
    signIn: 'لاگ ان',
    heroLine1: 'اپنی کمائی',
    heroLine2: 'بڑھائیں',
    heroSub: 'اشتہارات دیکھیں، حقیقی USD کمائیں اور اعتماد کے ساتھ آگے بڑھیں',
    startEarningWith: 'کمائی شروع کریں',
    signupHeroSub: 'اپنا اکاؤنٹ بنائیں — اشتہارات دیکھیں اور 95% ریونیو شیئر کمائیں۔',
    secureFooter: 'آپ کی مالی ترقی اور کامیابی کے لیے ایک محفوظ اور قابل اعتماد پلیٹ فارم۔',
    or: 'یا',
    home: 'ہوم',
    ads: 'اشتہارات',
    packages: 'پیکجز',
    deposit: 'ڈپازٹ',
    withdraw: 'ودڈرال',
    referrals: 'ریفرلز',
    transactions: 'لین دین',
    support: 'سپورٹ',
    profile: 'پروفائل',
    settings: 'سیٹنگز',
  },
  AR: {
    welcomeBack: 'مرحباً بعودتك!',
    loginSubtitle: 'سجّل الدخول إلى حسابك للمتابعة',
    emailOrUsername: 'البريد الإلكتروني أو اسم المستخدم',
    password: 'كلمة المرور',
    logIn: 'تسجيل الدخول',
    signingIn: 'جارٍ تسجيل الدخول…',
    forgotPassword: 'نسيت كلمة المرور؟',
    newUser: 'مستخدم جديد؟',
    signUp: 'إنشاء حساب',
    createAccount: 'أنشئ حسابك',
    createSubtitle: 'انضم إلى U-Ads في أقل من دقيقة',
    fullName: 'الاسم الكامل',
    emailAddress: 'البريد الإلكتروني',
    confirmPassword: 'تأكيد كلمة المرور',
    alreadyHaveAccount: 'لديك حساب بالفعل؟',
    signIn: 'تسجيل الدخول',
    heroLine1: 'نمِّ أرباحك',
    heroLine2: 'مع منصة',
    heroSub: 'شاهد الإعلانات واكسب دولارات حقيقية عبر منصتنا الموثوقة',
    startEarningWith: 'ابدأ الربح مع',
    signupHeroSub: 'أنشئ حسابك — شاهد الإعلانات واربح 95% من عوائد المعلنين.',
    secureFooter: 'منصة آمنة وموثوقة لنموك المالي ونجاحك.',
    or: 'أو',
    home: 'الرئيسية',
    ads: 'الإعلانات',
    packages: 'الباقات',
    deposit: 'إيداع',
    withdraw: 'سحب',
    referrals: 'الإحالات',
    transactions: 'المعاملات',
    support: 'الدعم',
    profile: 'الملف الشخصي',
    settings: 'الإعدادات',
  },
  HI: {
    welcomeBack: 'वापसी पर स्वागत है!',
    loginSubtitle: 'जारी रखने के लिए अपने खाते में लॉग इन करें',
    emailOrUsername: 'ईमेल या यूज़रनेम',
    password: 'पासवर्ड',
    logIn: 'लॉग इन करें',
    signingIn: 'लॉग इन हो रहा है…',
    forgotPassword: 'पासवर्ड भूल गए?',
    newUser: 'नए उपयोगकर्ता?',
    signUp: 'साइन अप करें',
    createAccount: 'अपना खाता बनाएं',
    createSubtitle: 'एक मिनट से भी कम समय में U-Ads से जुड़ें',
    fullName: 'पूरा नाम',
    emailAddress: 'ईमेल पता',
    confirmPassword: 'पासवर्ड की पुष्टि करें',
    alreadyHaveAccount: 'पहले से खाता है?',
    signIn: 'साइन इन करें',
    heroLine1: 'अपनी कमाई',
    heroLine2: 'बढ़ाएं',
    heroSub: 'विज्ञापन देखें, असली USD कमाएं और हमारे भरोसेमंद प्लेटफॉर्म के साथ बढ़ें',
    startEarningWith: 'कमाई शुरू करें',
    signupHeroSub: 'अपना खाता बनाएं — विज्ञापन देखें और 95% विज्ञापनदाता राजस्व हिस्सा कमाएं।',
    secureFooter: 'आपकी वित्तीय वृद्धि और सफलता के लिए एक सुरक्षित और विश्वसनीय प्लेटफॉर्म।',
    or: 'या',
    home: 'होम',
    ads: 'विज्ञापन',
    packages: 'पैकेज',
    deposit: 'डिपॉज़िट',
    withdraw: 'निकासी',
    referrals: 'रेफरल',
    transactions: 'लेन-देन',
    support: 'सहायता',
    profile: 'प्रोफ़ाइल',
    settings: 'सेटिंग्स',
  },
  BN: {
    welcomeBack: 'স্বাগতম!',
    loginSubtitle: 'চালিয়ে যেতে আপনার অ্যাকাউন্টে লগ ইন করুন',
    emailOrUsername: 'ইমেইল অথবা ইউজারনেম',
    password: 'পাসওয়ার্ড',
    logIn: 'লগ ইন করুন',
    signingIn: 'লগ ইন হচ্ছে…',
    forgotPassword: 'পাসওয়ার্ড ভুলে গেছেন?',
    newUser: 'নতুন ব্যবহারকারী?',
    signUp: 'সাইন আপ করুন',
    createAccount: 'আপনার অ্যাকাউন্ট তৈরি করুন',
    createSubtitle: 'এক মিনিটেরও কম সময়ে U-Ads-এ যোগ দিন',
    fullName: 'পুরো নাম',
    emailAddress: 'ইমেইল ঠিকানা',
    confirmPassword: 'পাসওয়ার্ড নিশ্চিত করুন',
    alreadyHaveAccount: 'ইতিমধ্যেই অ্যাকাউন্ট আছে?',
    signIn: 'সাইন ইন করুন',
    heroLine1: 'আপনার আয়',
    heroLine2: 'বাড়িয়ে নিন',
    heroSub: 'বিজ্ঞাপন দেখুন, আসল USD আয় করুন এবং আমাদের বিশ্বস্ত প্ল্যাটফর্মে এগিয়ে যান',
    startEarningWith: 'আয় শুরু করুন',
    signupHeroSub: 'আপনার অ্যাকাউন্ট তৈরি করুন — বিজ্ঞাপন দেখুন এবং 95% বিজ্ঞাপনদাতা রেভিনিউ শেয়ার আয় করুন।',
    secureFooter: 'আপনার আর্থিক উন্নতি ও সাফল্যের জন্য একটি নিরাপদ ও বিশ্বস্ত প্ল্যাটফর্ম।',
    or: 'অথবা',
    home: 'হোম',
    ads: 'বিজ্ঞাপন',
    packages: 'প্যাকেজ',
    deposit: 'ডিপোজিট',
    withdraw: 'উইথড্র',
    referrals: 'রেফারেল',
    transactions: 'লেনদেন',
    support: 'সাপোর্ট',
    profile: 'প্রোফাইল',
    settings: 'সেটিংস',
  },
};

/**
 * Instant 0ms Built-In UI Phrase Dictionary (English -> UR / AR / HI / BN)
 * Covers all common UI headings, buttons, labels, and statuses immediately before any network fallback!
 */
const BUILTIN_PHRASES: Record<Exclude<LanguageCode, 'EN'>, Record<string, string>> = {
  UR: {
    'Dashboard': 'ڈیش بورڈ',
    'Overview': 'جائزہ',
    'Earn': 'کمائی',
    'Money': 'رقم',
    'Grow': 'ترقی',
    'Help': 'مدد',
    'Account': 'اکاؤنٹ',
    'Home': 'ہوم',
    'Ads': 'اشتہارات',
    'Packages': 'پیکجز',
    'Deposit': 'ڈپازٹ',
    'Withdraw': 'ودڈرال',
    'Transactions': 'لین دین',
    'Referrals': 'ریفرلز',
    'Support': 'سپورٹ',
    'Profile': 'پروفائل',
    'Settings': 'سیٹنگز',
    'Notifications': 'نوٹیفکیشنز',
    'Sign Out': 'لاگ آؤٹ',
    'Cancel': 'منسوخ کریں',
    'Confirm': 'تصدیق کریں',
    'Save': 'محفوظ کریں',
    'Search': 'تلاش کریں',
    'Refresh': 'تازہ کریں',
    'Copy': 'کاپی کریں',
    'Copied': 'کاپی ہو گیا',
    'Copy Code': 'کوڈ کاپی کریں',
    'Copy Link': 'لنک کاپی کریں',
    'View All': 'سب دیکھیں',
    'View Packages': 'پیکجز دیکھیں',
    'All Packages': 'تمام پیکجز',
    'Watch Ads': 'اشتہارات دیکھیں',
    'Open Ads Page': 'اشتہارات کا صفحہ کھولیں',
    'Credit Balance': 'کریڈٹ بیلنس',
    'Add Credit Balance': 'کریڈٹ بیلنس شامل کریں',
    'My Earnings — Withdrawable Balance (USD)': 'میری کمائی — قابلِ نکلوائی بیلنس (USD)',
    'My Earnings (Withdrawable)': 'میری کمائی (نکلوانے کے قابل)',
    'Video Ad Rewards': 'ویڈیو اشتہار انعامات',
    'Today Ads Earning': 'آج کے اشتہارات کی کمائی',
    'Referral Earnings': 'ریفرل کمائی',
    'Bonuses': 'بونس',
    'Total Commissions': 'کل کمیشن',
    'Total Commissions Earned': 'کل حاصل شدہ کمیشن',
    'Bonuses Earned': 'حاصل شدہ بونس',
    'View My Referrals': 'میرے ریفرلز دیکھیں',
    'View My Commissions': 'میرا کمیشن دیکھیں',
    'View Bonuses': 'بونس دیکھیں',
    'Invest Here — Lifetime Packages': 'یہاں انویسٹ کریں — لائف ٹائم پیکجز',
    'Lifetime Packages (USD)': 'لائف ٹائم پیکجز (USD)',
    'Current Plan': 'موجودہ پلان',
    'Current Lifetime Plan': 'موجودہ لائف ٹائم پلان',
    'Included': 'شامل ہے',
    'Included in Your Tier': 'آپ کے پلان میں شامل',
    'Active': 'فعال',
    'Pending': 'زیر التواء',
    'Approved': 'منظور شدہ',
    'Completed': 'مکمل',
    'Rejected': 'مسترد',
    'Claimed': 'حاصل کر لیا',
    'Claimed Today': 'آج حاصل کر لیا',
    'Daily Limit Reached': 'روزانہ حد مکمل ہو گئی',
    'Validity': 'مدت',
    'Lifetime': 'لائف ٹائم',
    'Daily Ads Access': 'روزانہ اشتہارات',
    'Reward per Ad': 'فی اشتہار انعام',
    'Referral Commission': 'ریفرل کمیشن',
    'Daily Bonus': 'روزانہ بونس',
    'Recent Activity': 'حالیہ سرگرمی',
    'Step 1 · Choose Payment Channel': 'مرحلہ 1 · ادائیگی کا طریقہ منتخب کریں',
    'Step 2 · Submit Transfer Details': 'مرحلہ 2 · ادائیگی کی تفصیلات جمع کرائیں',
    'Recipient Details': 'وصول کنندہ کی تفصیلات',
    'Account Name': 'اکاؤنٹ کا نام',
    'Wallet Address / Account Number': 'والٹ ایڈریس / اکاؤنٹ نمبر',
    'Deposit Amount (USD)': 'ڈپازٹ رقم (USD)',
    'Payment Receipt Screenshot': 'ادائیگی کی رسید کا اسکرین شاٹ',
    'Upload receipt image (required)': 'رسید کی تصویر اپ لوڈ کریں (لازمی)',
    'Submit Deposit for Verification': 'تصدیق کے لیے ڈپازٹ جمع کرائیں',
    'Your Deposit History': 'آپ کی ڈپازٹ ہسٹری',
    'Request a USD Payout': 'USD ودڈرال کی درخواست کریں',
    'Payout Channel': 'ادائیگی کا چینل',
    'Withdrawal Amount (USD)': 'نکلوانے کی رقم (USD)',
    'Recipient Name': 'وصول کنندہ کا نام',
    'Submit Withdrawal Request': 'ودڈرال کی درخواست جمع کرائیں',
    'Your Payout History': 'آپ کی ودڈرال ہسٹری',
    'Current Referral Rank': 'موجودہ ریفرل رینک',
    'Next Milestone Bonus': 'اگلا مائل اسٹون بونس',
    'Total Invited': 'کل مدعو افراد',
    'Qualified Referrals': 'کوالیفائیڈ ریفرلز',
    'Your Invitation Link': 'آپ کا دعوتی لنک',
    'Personal Referral Code': 'ذاتی ریفرل کوڈ',
    'Commission Rates by Referral Position': 'ریفرل پوزیشن کے مطابق کمیشن ریٹ',
    'Your Referral Network': 'آپ کا ریفرل نیٹ ورک',
    'Commission History': 'کمیشن ہسٹری',
    'Talk to a human': 'نمائندے سے بات کریں',
    'U-Ads Support': 'U-Ads سپورٹ',
    'Online 24/7': '24/7 آن لائن',
    'Send': 'بھیجیں',
    'Write a message...': 'پیغام لکھیں...',
    'Search ads...': 'اشتہارات تلاش کریں...',
    'Join Our Official Community': 'ہماری آفیشل کمیونٹی جوائن کریں',
    'Orange': 'نارنجی',
    'Green': 'سبز',
    'Hide these popups?': 'یہ پاپ اپس چھپائیں؟',
    'For this session': 'اس سیشن کے لیے',
    'Permanently': 'ہمیشہ کے لیے',
    'Successfully Withdrawn': 'کامیابی سے نکلوایا گیا',
    'Payment Successful': 'ادائیگی کامیاب',
  },
  AR: {
    'Dashboard': 'لوحة التحكم',
    'Overview': 'نظرة عامة',
    'Earn': 'الأرباح',
    'Money': 'الأموال',
    'Grow': 'النمو',
    'Help': 'المساعدة',
    'Account': 'الحساب',
    'Home': 'الرئيسية',
    'Ads': 'الإعلانات',
    'Packages': 'الباقات',
    'Deposit': 'إيداع',
    'Withdraw': 'سحب',
    'Transactions': 'المعاملات',
    'Referrals': 'الإحالات',
    'Support': 'الدعم',
    'Profile': 'الملف الشخصي',
    'Settings': 'الإعدادات',
    'Notifications': 'الإشعارات',
    'Sign Out': 'تسجيل الخروج',
    'Cancel': 'إلغاء',
    'Confirm': 'تأكيد',
    'Save': 'حفظ',
    'Search': 'بحث',
    'Refresh': 'تحديث',
    'Copy': 'نسخ',
    'Copied': 'تم النسخ',
    'Copy Code': 'نسخ الرمز',
    'Copy Link': 'نسخ الرابط',
    'View All': 'عرض الكل',
    'View Packages': 'عرض الباقات',
    'All Packages': 'جميع الباقات',
    'Watch Ads': 'شاهد الإعلانات',
    'Open Ads Page': 'فتح صفحة الإعلانات',
    'Credit Balance': 'رصيد الاشتراك',
    'Add Credit Balance': 'إضافة رصيد',
    'My Earnings — Withdrawable Balance (USD)': 'أرباحي — الرصيد القابل للسحب (USD)',
    'My Earnings (Withdrawable)': 'أرباحي (قابل للسحب)',
    'Video Ad Rewards': 'مكافآت إعلانات الفيديو',
    'Today Ads Earning': 'أرباح إعلانات اليوم',
    'Referral Earnings': 'أرباح الإحالات',
    'Bonuses': 'المكافآت',
    'Total Commissions': 'إجمالي العمولات',
    'Total Commissions Earned': 'إجمالي العمولات المكتسبة',
    'Bonuses Earned': 'المكافآت المكتسبة',
    'View My Referrals': 'عرض إحالاتي',
    'View My Commissions': 'عرض عمولاتي',
    'View Bonuses': 'عرض المكافآت',
    'Invest Here — Lifetime Packages': 'استثمر هنا — باقات مدى الحياة',
    'Lifetime Packages (USD)': 'باقات مدى الحياة (USD)',
    'Current Plan': 'الباقة الحالية',
    'Current Lifetime Plan': 'باقتك الحالية مدى الحياة',
    'Included': 'مشمول',
    'Included in Your Tier': 'مشمول في باقتك',
    'Active': 'نشط',
    'Pending': 'قيد الانتظار',
    'Approved': 'مقبول',
    'Completed': 'مكتمل',
    'Rejected': 'مرفوض',
    'Claimed': 'تم الاستلام',
    'Claimed Today': 'تم الاستلام اليوم',
    'Daily Limit Reached': 'تم بلوغ الحد اليومي',
    'Validity': 'الصلاحية',
    'Lifetime': 'مدى الحياة',
    'Daily Ads Access': 'الإعلانات اليومية',
    'Reward per Ad': 'مكافأة لكل إعلان',
    'Referral Commission': 'عمولة الإحالة',
    'Daily Bonus': 'المكافأة اليومية',
    'Recent Activity': 'النشاط الأخير',
    'Step 1 · Choose Payment Channel': 'الخطوة 1 · اختر قناة الدفع',
    'Step 2 · Submit Transfer Details': 'الخطوة 2 · إرسال تفاصيل التحويل',
    'Recipient Details': 'بيانات المستلم',
    'Account Name': 'اسم الحساب',
    'Wallet Address / Account Number': 'عنوان المحفظة / رقم الحساب',
    'Deposit Amount (USD)': 'مبلغ الإيداع (USD)',
    'Payment Receipt Screenshot': 'صورة إيصال الدفع',
    'Upload receipt image (required)': 'رفع صورة الإيصال (مطلوب)',
    'Submit Deposit for Verification': 'إرسال الإيداع للتحقق',
    'Your Deposit History': 'سجل إيداعاتك',
    'Request a USD Payout': 'طلب سحب بالدولار',
    'Payout Channel': 'قناة السحب',
    'Withdrawal Amount (USD)': 'مبلغ السحب (USD)',
    'Recipient Name': 'اسم المستلم',
    'Submit Withdrawal Request': 'إرسال طلب السحب',
    'Your Payout History': 'سجل سحوباتك',
    'Current Referral Rank': 'رتبة الإحالة الحالية',
    'Next Milestone Bonus': 'مكافأة الإنجاز التالية',
    'Total Invited': 'إجمالي المدعوين',
    'Qualified Referrals': 'الإحالات المؤهلة',
    'Your Invitation Link': 'رابط الدعوة الخاص بك',
    'Personal Referral Code': 'رمز الإحالة الشخصي',
    'Commission Rates by Referral Position': 'نسب العمولة حسب ترتيب الإحالة',
    'Your Referral Network': 'شبكة إحالاتك',
    'Commission History': 'سجل العمولات',
    'Talk to a human': 'تحدث إلى موظف',
    'U-Ads Support': 'دعم U-Ads',
    'Online 24/7': 'متصل 24/7',
    'Send': 'إرسال',
    'Write a message...': 'اكتب رسالة...',
    'Search ads...': 'ابحث في الإعلانات...',
    'Join Our Official Community': 'انضم إلى مجتمعنا الرسمي',
    'Orange': 'برتقالي',
    'Green': 'أخضر',
    'Hide these popups?': 'إخفاء هذه الإشعارات؟',
    'For this session': 'لهذه الجلسة فقط',
    'Permanently': 'نهائياً',
    'Successfully Withdrawn': 'تم السحب بنجاح',
    'Payment Successful': 'تم الدفع بنجاح',
  },
  HI: {
    'Dashboard': 'डैशबोर्ड',
    'Overview': 'सारांश',
    'Earn': 'कमाएं',
    'Money': 'पैसे',
    'Grow': 'बढ़ें',
    'Help': 'मदद',
    'Account': 'खाता',
    'Home': 'होम',
    'Ads': 'विज्ञापन',
    'Packages': 'पैकेज',
    'Deposit': 'डिपॉज़िट',
    'Withdraw': 'निकासी',
    'Transactions': 'लेन-देन',
    'Referrals': 'रेफरल',
    'Support': 'सहायता',
    'Profile': 'प्रोफ़ाइल',
    'Settings': 'सेटिंग्स',
    'Notifications': 'सूचनाएं',
    'Sign Out': 'साइन आउट',
    'Cancel': 'रद्द करें',
    'Confirm': 'पुष्टि करें',
    'Save': 'सहेजें',
    'Search': 'खोजें',
    'Refresh': 'रिफ्रेश',
    'Copy': 'कॉपी करें',
    'Copied': 'कॉपी हो गया',
    'Copy Code': 'कोड कॉपी करें',
    'Copy Link': 'लिंक कॉपी करें',
    'View All': 'सभी देखें',
    'View Packages': 'पैकेज देखें',
    'All Packages': 'सभी पैकेज',
    'Watch Ads': 'विज्ञापन देखें',
    'Open Ads Page': 'विज्ञापन पेज खोलें',
    'Credit Balance': 'क्रेडिट बैलेंस',
    'Add Credit Balance': 'क्रेडिट बैलेंस जोड़ें',
    'My Earnings — Withdrawable Balance (USD)': 'मेरी कमाई — निकासी योग्य बैलेंस (USD)',
    'My Earnings (Withdrawable)': 'मेरी कमाई (निकासी योग्य)',
    'Video Ad Rewards': 'वीडियो विज्ञापन रिवॉर्ड',
    'Today Ads Earning': 'आज की विज्ञापन कमाई',
    'Referral Earnings': 'रेफरल कमाई',
    'Bonuses': 'बोनस',
    'Total Commissions': 'कुल कमीशन',
    'Total Commissions Earned': 'कुल अर्जित कमीशन',
    'Bonuses Earned': 'अर्जित बोनस',
    'View My Referrals': 'मेरे रेफरल देखें',
    'View My Commissions': 'मेरा कमीशन देखें',
    'View Bonuses': 'बोनस देखें',
    'Invest Here — Lifetime Packages': 'यहाँ निवेश करें — लाइफटाइम पैकेज',
    'Lifetime Packages (USD)': 'लाइफटाइम पैकेज (USD)',
    'Current Plan': 'वर्तमान प्लान',
    'Current Lifetime Plan': 'वर्तमान लाइफटाइम प्लान',
    'Included': 'शामिल है',
    'Included in Your Tier': 'आपके प्लान में शामिल',
    'Active': 'सक्रिय',
    'Pending': 'लंबित',
    'Approved': 'स्वीकृत',
    'Completed': 'पूर्ण',
    'Rejected': 'अस्वीकृत',
    'Claimed': 'क्लेम किया गया',
    'Claimed Today': 'आज क्लेम किया गया',
    'Daily Limit Reached': 'दैनिक सीमा पूरी हुई',
    'Validity': 'वैधता',
    'Lifetime': 'लाइफटाइम',
    'Daily Ads Access': 'दैनिक विज्ञापन',
    'Reward per Ad': 'प्रति विज्ञापन रिवॉर्ड',
    'Referral Commission': 'रेफरल कमीशन',
    'Daily Bonus': 'दैनिक बोनस',
    'Recent Activity': 'हाल की गतिविधि',
    'Step 1 · Choose Payment Channel': 'चरण 1 · भुगतान माध्यम चुनें',
    'Step 2 · Submit Transfer Details': 'चरण 2 · ट्रांसफ़र विवरण जमा करें',
    'Recipient Details': 'प्राप्तकर्ता का विवरण',
    'Account Name': 'खाता नाम',
    'Wallet Address / Account Number': 'वॉलेट पता / खाता संख्या',
    'Deposit Amount (USD)': 'डिपॉज़िट राशि (USD)',
    'Payment Receipt Screenshot': 'भुगतान रसीद का स्क्रीनशॉट',
    'Upload receipt image (required)': 'रसीद की छवि अपलोड करें (आवश्यक)',
    'Submit Deposit for Verification': 'सत्यापन के लिए डिपॉज़िट सबमिट करें',
    'Your Deposit History': 'आपका डिपॉज़िट इतिहास',
    'Request a USD Payout': 'USD निकासी का अनुरोध करें',
    'Payout Channel': 'भुगतान माध्यम',
    'Withdrawal Amount (USD)': 'निकासी राशि (USD)',
    'Recipient Name': 'प्राप्तकर्ता का नाम',
    'Submit Withdrawal Request': 'निकासी अनुरोध सबमिट करें',
    'Your Payout History': 'आपका निकासी इतिहास',
    'Current Referral Rank': 'वर्तमान रेफरल रैंक',
    'Next Milestone Bonus': 'अगला माइलस्टोन बोनस',
    'Total Invited': 'कुल आमंत्रित',
    'Qualified Referrals': 'योग्य रेफरल',
    'Your Invitation Link': 'आपका आमंत्रण लिंक',
    'Personal Referral Code': 'व्यक्तिगत रेफरल कोड',
    'Commission Rates by Referral Position': 'रेफरल स्थिति के अनुसार कमीशन दरें',
    'Your Referral Network': 'आपका रेफरल नेटवर्क',
    'Commission History': 'कमीशन इतिहास',
    'Talk to a human': 'एजेंट से बात करें',
    'U-Ads Support': 'U-Ads सहायता',
    'Online 24/7': '24/7 ऑनलाइन',
    'Send': 'भेजें',
    'Write a message...': 'संदेश लिखें...',
    'Search ads...': 'विज्ञापन खोजें...',
    'Join Our Official Community': 'हमारे आधिकारिक समुदाय से जुड़ें',
    'Orange': 'नारंगी',
    'Green': 'हरा',
    'Hide these popups?': 'ये पॉपअप छिपाएं?',
    'For this session': 'इस सत्र के लिए',
    'Permanently': 'हमेशा के लिए',
    'Successfully Withdrawn': 'सफलतापूर्वक निकाला गया',
    'Payment Successful': 'भुगतान सफल',
  },
  BN: {
    'Dashboard': 'ড্যাশবোর্ড',
    'Overview': 'সংক্ষিপ্ত বিবরণ',
    'Earn': 'আয় করুন',
    'Money': 'অর্থ',
    'Grow': 'বৃদ্ধি',
    'Help': 'সহায়তা',
    'Account': 'অ্যাকাউন্ট',
    'Home': 'হোম',
    'Ads': 'বিজ্ঞাপন',
    'Packages': 'প্যাকেজ',
    'Deposit': 'ডিপোজিট',
    'Withdraw': 'উইথড্র',
    'Transactions': 'লেনদেন',
    'Referrals': 'রেফারেল',
    'Support': 'সাপোর্ট',
    'Profile': 'প্রোফাইল',
    'Settings': 'সেটিংস',
    'Notifications': 'নোটিফিকেশন',
    'Sign Out': 'সাইন আউট',
    'Cancel': 'বাতিল করুন',
    'Confirm': 'নিশ্চিত করুন',
    'Save': 'সংরক্ষণ করুন',
    'Search': 'খুঁজুন',
    'Refresh': 'রিফ্রেশ',
    'Copy': 'কপি করুন',
    'Copied': 'কপি হয়েছে',
    'Copy Code': 'কোড কপি করুন',
    'Copy Link': 'লিঙ্ক কপি করুন',
    'View All': 'সব দেখুন',
    'View Packages': 'প্যাকেজ দেখুন',
    'All Packages': 'সব প্যাকেজ',
    'Watch Ads': 'বিজ্ঞাপন দেখুন',
    'Open Ads Page': 'বিজ্ঞাপন পেজ খুলুন',
    'Credit Balance': 'ক্রেডিট ব্যালেন্স',
    'Add Credit Balance': 'ক্রেডিট ব্যালেন্স যোগ করুন',
    'My Earnings — Withdrawable Balance (USD)': 'আমার আয় — উত্তোলনযোগ্য ব্যালেন্স (USD)',
    'My Earnings (Withdrawable)': 'আমার আয় (উত্তোলনযোগ্য)',
    'Video Ad Rewards': 'ভিডিও বিজ্ঞাপন রিওয়ার্ড',
    'Today Ads Earning': 'আজকের বিজ্ঞাপন আয়',
    'Referral Earnings': 'রেফারেল আয়',
    'Bonuses': 'বোনাস',
    'Total Commissions': 'মোট কমিশন',
    'Total Commissions Earned': 'মোট অর্জিত কমিশন',
    'Bonuses Earned': 'অর্জিত বোনাস',
    'View My Referrals': 'আমার রেফারেল দেখুন',
    'View My Commissions': 'আমার কমিশন দেখুন',
    'View Bonuses': 'বোনাস দেখুন',
    'Invest Here — Lifetime Packages': 'এখানে বিনিয়োগ করুন — লাইফটাইম প্যাকেজ',
    'Lifetime Packages (USD)': 'লাইফটাইম প্যাকেজ (USD)',
    'Current Plan': 'বর্তমান প্ল্যান',
    'Current Lifetime Plan': 'বর্তমান লাইফটাইম প্ল্যান',
    'Included': 'অন্তর্ভুক্ত',
    'Included in Your Tier': 'আপনার প্ল্যানে অন্তর্ভুক্ত',
    'Active': 'সক্রিয়',
    'Pending': 'অপেক্ষমাণ',
    'Approved': 'অনুমোদিত',
    'Completed': 'সম্পন্ন',
    'Rejected': 'বাতিল',
    'Claimed': 'সংগৃহীত',
    'Claimed Today': 'আজ সংগৃহীত',
    'Daily Limit Reached': 'দৈনিক সীমা পূর্ণ হয়েছে',
    'Validity': 'মেয়াদ',
    'Lifetime': 'লাইফটাইম',
    'Daily Ads Access': 'দৈনিক বিজ্ঞাপন',
    'Reward per Ad': 'প্রতি বিজ্ঞাপন রিওয়ার্ড',
    'Referral Commission': 'রেফারেল কমিশন',
    'Daily Bonus': 'দৈনিক বোনাস',
    'Recent Activity': 'সাম্প্রতিক কার্যক্রম',
    'Step 1 · Choose Payment Channel': 'ধাপ ১ · পেমেন্ট মাধ্যম নির্বাচন করুন',
    'Step 2 · Submit Transfer Details': 'ধাপ ২ · ট্রান্সফার বিবরণ জমা দিন',
    'Recipient Details': 'প্রাপকের বিবরণ',
    'Account Name': 'অ্যাকাউন্টের নাম',
    'Wallet Address / Account Number': 'ওয়ালেট ঠিকানা / অ্যাকাউন্ট নম্বর',
    'Deposit Amount (USD)': 'ডিপোজিট পরিমাণ (USD)',
    'Payment Receipt Screenshot': 'পেমেন্ট রসিদের স্ক্রিনশট',
    'Upload receipt image (required)': 'রসিদের ছবি আপলোড করুন (আবশ্যক)',
    'Submit Deposit for Verification': 'যাচাইয়ের জন্য ডিপোজিট জমা দিন',
    'Your Deposit History': 'আপনার ডিপোজিট ইতিহাস',
    'Request a USD Payout': 'USD উইথড্র অনুরোধ করুন',
    'Payout Channel': 'পেমেন্ট মাধ্যম',
    'Withdrawal Amount (USD)': 'উইথড্র পরিমাণ (USD)',
    'Recipient Name': 'প্রাপকের নাম',
    'Submit Withdrawal Request': 'উইথড্র অনুরোধ জমা দিন',
    'Your Payout History': 'আপনার উইথড্র ইতিহাস',
    'Current Referral Rank': 'বর্তমান রেফারেল র‍্যাঙ্ক',
    'Next Milestone Bonus': 'পরবর্তী মাইলস্টোন বোনাস',
    'Total Invited': 'মোট আমন্ত্রিত',
    'Qualified Referrals': 'যোগ্য রেফারেল',
    'Your Invitation Link': 'আপনার আমন্ত্রণ লিঙ্ক',
    'Personal Referral Code': 'ব্যক্তিগত রেফারেল কোড',
    'Commission Rates by Referral Position': 'রেফারেল অবস্থান অনুযায়ী কমিশন হার',
    'Your Referral Network': 'আপনার রেফারেল নেটওয়ার্ক',
    'Commission History': 'কমিশন ইতিহাস',
    'Talk to a human': 'প্রতিনিধির সাথে কথা বলুন',
    'U-Ads Support': 'U-Ads সাপোর্ট',
    'Online 24/7': '২৪/৭ অনলাইন',
    'Send': 'পাঠান',
    'Write a message...': 'বার্তা লিখুন...',
    'Search ads...': 'বিজ্ঞাপন খুঁজুন...',
    'Join Our Official Community': 'আমাদের অফিসিয়াল কমিউনিটিতে যোগ দিন',
    'Orange': 'কমলা',
    'Green': 'সবুজ',
    'Hide these popups?': 'এই পপআপগুলো লুকাবেন?',
    'For this session': 'এই সেশনের জন্য',
    'Permanently': 'স্থায়ীভাবে',
    'Successfully Withdrawn': 'সফলভাবে উত্তোলন হয়েছে',
    'Payment Successful': 'পেমেন্ট সফল হয়েছে',
  },
};

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'CODE', 'PRE', 'TEXTAREA', 'IMG', 'VIDEO', 'AUDIO']);
const SKIP_EXACT = new Set([
  'U-ADS',
  'U-Ads',
  'EN',
  'UR',
  'AR',
  'HI',
  'BN',
  'English',
  'اردو',
  'العربية',
  'हिन्दी',
  'বাংলা',
  'USD',
  'PKR',
  'INR',
  'BDT',
  'AED',
  'SAR',
  'QAR',
  'OMR',
  'BHD',
  'KWD',
]);

// Store original English strings losslessly so switching EN <-> UR <-> AR <-> HI <-> BN is 100% reversible
const originalTextMap = new WeakMap<Text, string>();
const lastWrittenTextMap = new WeakMap<Text, string>();
const originalPlaceholderMap = new WeakMap<Element, string>();
const lastWrittenPlaceholderMap = new WeakMap<Element, string>();

// In-memory + localStorage dynamic translation cache per language
const dynamicCache: Record<string, Record<string, string>> = {};
const inflightRequests = new Map<string, Promise<string | null>>();

function getLangCache(lang: Exclude<LanguageCode, 'EN'>): Record<string, string> {
  if (!dynamicCache[lang]) {
    try {
      const raw = localStorage.getItem(`uads_i18n_v2_${lang}`);
      dynamicCache[lang] = raw ? JSON.parse(raw) : {};
    } catch {
      dynamicCache[lang] = {};
    }
  }
  return dynamicCache[lang];
}

let cacheFlushTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleCacheFlush(lang: Exclude<LanguageCode, 'EN'>) {
  if (cacheFlushTimer) return;
  cacheFlushTimer = setTimeout(() => {
    cacheFlushTimer = null;
    try {
      const cache = dynamicCache[lang];
      if (!cache) return;
      const keys = Object.keys(cache);
      // Keep localStorage lean (max 800 cached phrases per language)
      if (keys.length > 800) {
        const trimmed: Record<string, string> = {};
        keys.slice(-600).forEach((k) => {
          trimmed[k] = cache[k];
        });
        dynamicCache[lang] = trimmed;
      }
      localStorage.setItem(`uads_i18n_v2_${lang}`, JSON.stringify(dynamicCache[lang]));
    } catch {}
  }, 600);
}

function shouldSkipText(raw: string): boolean {
  const s = raw.trim();
  if (!s || s.length < 2) return true;
  if (SKIP_EXACT.has(s)) return true;
  // Must contain at least two Latin letters to be translatable English
  if (!/[A-Za-z]{2,}/.test(s)) return true;
  // Skip emails, URLs, member codes (UAD-...), masked names (Dav***), TRC-20 addresses, IBANs
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  if (/^UAD-[A-Z0-9-]+$/i.test(s)) return true;
  if (/^[A-Za-z0-9]{2,6}\*{2,}$/.test(s)) return true;
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return true;
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return true;
  // Skip pure numbers/currency/time/percentage symbols
  if (/^[\d$€£¥.,+\-/%:#·•\s()]+$/.test(s)) return true;
  return false;
}

function isInsideSkippedElement(el: Element | null): boolean {
  let curr = el;
  while (curr && curr !== document.body) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.getAttribute('data-notranslate') === 'true' || curr.classList.contains('notranslate')) {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
}

function lookupInstantTranslation(lang: Exclude<LanguageCode, 'EN'>, text: string): string | null {
  const trimmed = text.trim();
  const dict = BUILTIN_PHRASES[lang];
  if (dict[trimmed]) return dict[trimmed];
  const cache = getLangCache(lang);
  if (cache[trimmed]) return cache[trimmed];
  return null;
}

async function fetchRemoteTranslation(
  lang: Exclude<LanguageCode, 'EN'>,
  googleCode: string,
  text: string
): Promise<string | null> {
  const trimmed = text.trim();
  const key = `${lang}:${trimmed}`;
  if (inflightRequests.has(key)) {
    return inflightRequests.get(key)!;
  }

  const promise = (async () => {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
        googleCode
      )}&dt=t&q=${encodeURIComponent(trimmed)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translated = data[0]
          .map((seg: any) => (Array.isArray(seg) ? String(seg[0] || '') : ''))
          .join('')
          .trim();
        if (translated) {
          const cache = getLangCache(lang);
          cache[trimmed] = translated;
          scheduleCacheFlush(lang);
          return translated;
        }
      }
    } catch {
      // Network unavailable or blocked — silent graceful fallback
    } finally {
      inflightRequests.delete(key);
    }
    return null;
  })();

  inflightRequests.set(key, promise);
  return promise;
}

function preserveEdgeSpaces(original: string, translatedCore: string): string {
  const lead = original.match(/^\s*/)?.[0] || '';
  const trail = original.match(/\s*$/)?.[0] || '';
  return `${lead}${translatedCore}${trail}`;
}

interface LanguageContextValue {
  lang: LanguageCode;
  setLang: (code: LanguageCode) => void;
  t: (key: string, fallback?: string) => string;
}

const STORAGE_KEY = 'uads_language';

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'EN',
  setLang: () => {},
  t: (key, fallback) => fallback || TRANSLATIONS.EN[key] || key,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
      if (saved && saved in TRANSLATIONS) return saved;
    } catch {}
    return 'EN';
  });

  useEffect(() => {
    const meta = SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];
    document.documentElement.lang = lang.toLowerCase();
    document.documentElement.dir = meta.dir;

    let cancelled = false;
    let isMutating = false;

    const translateDomTree = (root: Node) => {
      if (cancelled || !document.body) return;
      isMutating = true;

      const pendingNodes = new Map<string, Array<{ type: 'text'; node: Text; raw: string } | { type: 'placeholder'; el: Element; raw: string }>>();

      try {
        // 1. Walk all text nodes (NEVER touches images, svgs, code, scripts, numbers, emails, URLs)
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let current: Node | null;
        while ((current = walker.nextNode())) {
          const textNode = current as Text;
          const parent = textNode.parentElement;
          if (!parent || isInsideSkippedElement(parent)) continue;

          const currentVal = textNode.nodeValue || '';
          const lastWritten = lastWrittenTextMap.get(textNode);

          // Detect fresh React updates to this node
          let orig = originalTextMap.get(textNode);
          if (orig === undefined || (lastWritten !== undefined && currentVal !== lastWritten)) {
            orig = currentVal;
            originalTextMap.set(textNode, orig);
          }

          if (lang === 'EN') {
            if (currentVal !== orig) {
              lastWrittenTextMap.set(textNode, orig);
              textNode.nodeValue = orig;
            }
            continue;
          }

          if (shouldSkipText(orig)) continue;

          const instant = lookupInstantTranslation(lang, orig);
          if (instant) {
            const nextVal = preserveEdgeSpaces(orig, instant);
            if (textNode.nodeValue !== nextVal) {
              lastWrittenTextMap.set(textNode, nextVal);
              textNode.nodeValue = nextVal;
            }
          } else {
            const core = orig.trim();
            const bucket = pendingNodes.get(core) || [];
            bucket.push({ type: 'text', node: textNode, raw: orig });
            pendingNodes.set(core, bucket);
          }
        }

        // 2. Also translate input/textarea placeholders
        const rootEl = root instanceof Element ? root : document.body;
        const inputs = rootEl.querySelectorAll('input[placeholder], textarea[placeholder]');
        inputs.forEach((el) => {
          if (isInsideSkippedElement(el)) return;
          const curPh = el.getAttribute('placeholder') || '';
          const lastPh = lastWrittenPlaceholderMap.get(el);
          let origPh = originalPlaceholderMap.get(el);
          if (origPh === undefined || (lastPh !== undefined && curPh !== lastPh)) {
            origPh = curPh;
            originalPlaceholderMap.set(el, origPh);
          }
          if (lang === 'EN') {
            if (curPh !== origPh) {
              lastWrittenPlaceholderMap.set(el, origPh);
              el.setAttribute('placeholder', origPh);
            }
            return;
          }
          if (shouldSkipText(origPh)) return;
          const instant = lookupInstantTranslation(lang, origPh);
          if (instant) {
            if (el.getAttribute('placeholder') !== instant) {
              lastWrittenPlaceholderMap.set(el, instant);
              el.setAttribute('placeholder', instant);
            }
          } else {
            const core = origPh.trim();
            const bucket = pendingNodes.get(core) || [];
            bucket.push({ type: 'placeholder', el, raw: origPh });
            pendingNodes.set(core, bucket);
          }
        });
      } finally {
        isMutating = false;
      }

      // 3. Async-translate any dynamic English phrases not in the instant dictionary & cache in localStorage
      if (lang !== 'EN' && pendingNodes.size > 0) {
        const entries = Array.from(pendingNodes.entries()).slice(0, 60);
        const batchSize = 8;
        (async () => {
          for (let i = 0; i < entries.length; i += batchSize) {
            if (cancelled) return;
            const slice = entries.slice(i, i + batchSize);
            await Promise.all(
              slice.map(async ([core, targets]) => {
                const translated = await fetchRemoteTranslation(lang, meta.googleCode, core);
                if (cancelled || !translated) return;
                isMutating = true;
                try {
                  for (const tgt of targets) {
                    if (tgt.type === 'text') {
                      if (!tgt.node.isConnected) continue;
                      const nextVal = preserveEdgeSpaces(tgt.raw, translated);
                      lastWrittenTextMap.set(tgt.node, nextVal);
                      tgt.node.nodeValue = nextVal;
                    } else {
                      if (!tgt.el.isConnected) continue;
                      lastWrittenPlaceholderMap.set(tgt.el, translated);
                      tgt.el.setAttribute('placeholder', translated);
                    }
                  }
                } finally {
                  isMutating = false;
                }
              })
            );
          }
        })();
      }
    };

    // Initial full-page translation pass
    const rafId = requestAnimationFrame(() => translateDomTree(document.body));

    // Observe dynamic route/tab/modal DOM updates automatically
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const observer = new MutationObserver(() => {
      if (isMutating || cancelled || lang === 'EN') return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        translateDomTree(document.body);
      }, 90);
    });

    if (lang !== 'EN') {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (debounceTimer) clearTimeout(debounceTimer);
      observer.disconnect();
    };
  }, [lang]);

  const setLang = (code: LanguageCode) => {
    setLangState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {}
  };

  const t = (key: string, fallback?: string) => {
    return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.EN[key] || fallback || key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
