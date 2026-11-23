import { getLocales } from 'expo-localization';
import { useSyncExternalStore } from 'react';

const en = {
  appName: 'Majlis Cards',
  tagline: 'Play the classics with friends — nearby or anywhere',
  yourName: 'Your name',
  games: 'Games',
  comingSoon: 'Coming soon',
  playBots: 'Play with bots',
  hostOnline: 'Host online table',
  joinOnline: 'Join with code',
  nearby: 'Nearby (WiFi / Bluetooth)',
  nearbyNote: 'Local WiFi & Bluetooth tables need the installed app build. Coming in the next updates.',
  roomCode: 'Room code',
  join: 'Join',
  start: 'Start game',
  waiting: 'Waiting for players…',
  shareCode: 'Share this code with friends',
  emptySeatsBots: 'Empty seats will be filled with bots',
  us: 'Us',
  them: 'Them',
  pass: 'Pass',
  hokum: 'Hokum',
  sun: 'Sun',
  ashkal: 'Ashkal',
  double: 'Double',
  doubleLocked: 'Double (locked)',
  triple: 'Three',
  four: 'Four',
  fourLocked: 'Four (locked)',
  gahwa: 'Qahwa',
  declare: 'Declare project',
  yourTurn: 'Your turn',
  tapAgain: 'Tap again to play',
  round: 'Round',
  nextRound: 'Deal next round',
  roundSummary: 'Round summary',
  cards: 'Cards',
  projects: 'Projects',
  baloot: 'Baloot',
  total: 'Total',
  kaboot: 'Kaboot!',
  khasara: 'Khasara — buyer failed',
  winner: 'wins the match!',
  backHome: 'Back to home',
  firstRound: 'First round',
  secondRound: 'Second round',
  buyerCard: 'Buyer card',
  dealer: 'Dealer',
  bot: 'Bot',
  disconnected: 'Offline',
  connecting: 'Connecting…',
  connectionClosed: 'Connection closed',
  relayServer: 'Relay server',
  sira: 'Sira',
  fifty: 'Fifty',
  hundred: 'Hundred',
  fourHundred: 'Four hundred',
  language: 'العربية',
  leave: 'Leave',
  scoreSheet: 'Score sheet',
  catchCheat: 'Catch cheat',
  whoCheated: 'Who broke the rules?',
  catchWarning: 'If you are wrong, their team wins this round.',
  cancel: 'Cancel',
  breaksRules: '⚠ Against the rules — tap again to play anyway (you can be caught)',
  caughtBy: 'caught cheating by',
  falseAccusation: 'False accusation by',
  roundGoesTo: 'round goes to',
  showResult: 'Show result',
  cheatingCard: 'Illegal card',
} as const;

export type StringKey = keyof typeof en;

const ar: Record<StringKey, string> = {
  appName: 'مجلس الورق',
  tagline: 'العب الكلاسيكيات مع ربعك — قريب أو بعيد',
  yourName: 'اسمك',
  games: 'الألعاب',
  comingSoon: 'قريباً',
  playBots: 'العب مع الكمبيوتر',
  hostOnline: 'استضف طاولة أونلاين',
  joinOnline: 'انضم بالرمز',
  nearby: 'قريب (واي فاي / بلوتوث)',
  nearbyNote: 'طاولات الواي فاي المحلي والبلوتوث تحتاج نسخة التطبيق المثبتة. قريباً في التحديثات القادمة.',
  roomCode: 'رمز الطاولة',
  join: 'انضم',
  start: 'ابدأ اللعب',
  waiting: 'بانتظار اللاعبين…',
  shareCode: 'شارك الرمز مع أصحابك',
  emptySeatsBots: 'المقاعد الفاضية يلعبها الكمبيوتر',
  us: 'لنا',
  them: 'لهم',
  pass: 'بس',
  hokum: 'حكم',
  sun: 'صن',
  ashkal: 'أشكل',
  double: 'دبل',
  doubleLocked: 'دبل (مقفول)',
  triple: 'ثري',
  four: 'فور',
  fourLocked: 'فور (مقفول)',
  gahwa: 'قهوة',
  declare: 'أعلن المشروع',
  yourTurn: 'دورك',
  tapAgain: 'اضغط مرة ثانية للعب',
  round: 'الجولة',
  nextRound: 'وزّع الجولة التالية',
  roundSummary: 'ملخص الجولة',
  cards: 'الأكلات',
  projects: 'المشاريع',
  baloot: 'بلوت',
  total: 'المجموع',
  kaboot: 'كبوت!',
  khasara: 'خسارة — المشتري ما جاب',
  winner: 'فاز بالصكة!',
  backHome: 'الرئيسية',
  firstRound: 'الدور الأول',
  secondRound: 'الدور الثاني',
  buyerCard: 'ورقة الشراء',
  dealer: 'الموزع',
  bot: 'كمبيوتر',
  disconnected: 'غير متصل',
  connecting: 'جاري الاتصال…',
  connectionClosed: 'انقطع الاتصال',
  relayServer: 'خادم الربط',
  sira: 'سرا',
  fifty: 'خمسين',
  hundred: 'مية',
  fourHundred: 'أربعمية',
  language: 'English',
  leave: 'خروج',
  scoreSheet: 'النشرة',
  catchCheat: 'اكشف الغش',
  whoCheated: 'مين غش؟',
  catchWarning: 'إذا طلعت غلطان، الجولة تروح لفريقهم.',
  cancel: 'إلغاء',
  breaksRules: '⚠ هذي الورقة مخالفة — اضغط مرة ثانية لو تبي تلعبها (ممكن ينكشف عليك)',
  caughtBy: 'انكشف غشه عن طريق',
  falseAccusation: 'اتهام غلط من',
  roundGoesTo: 'الجولة لـ',
  showResult: 'النتيجة',
  cheatingCard: 'ورقة مخالفة',
};

export type Lang = 'en' | 'ar';
let lang: Lang = getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
const subs = new Set<() => void>();

export function setLang(l: Lang) {
  lang = l;
  subs.forEach((f) => f());
}

export function getLang() {
  return lang;
}

export function t(key: StringKey): string {
  return lang === 'ar' ? ar[key] : en[key];
}

export function useLang() {
  const l = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => lang,
  );
  return { lang: l, t, isRTL: l === 'ar', setLang };
}
