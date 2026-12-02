/**
 * AI & Raqamli obunalar uchun tushunarli o'zbekcha nomlar va qisqa tavsiflar bazasi.
 * Yangi mahsulotlar qo'shilsa, avtomatik tarjima/formatlash fallback ishlaydi.
 */
const PRODUCT_TRANSLATIONS = {
  'adobe express 12m': {
    displayName: 'Adobe Express — 12 oy',
    shortDescription:
      '📅 Muddat: 12 oy (1 yil)\n' +
      '🔑 Kirish: O\'z akkauntingizga (rasmiy promo havola)\n' +
      '🛡 Kafolat: Faollashtirishgacha\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Adobe Express — rasm, poster, Instagram stories, reklama bannerlari va qisqa videolarni dizaynersiz ham tez tayyorlash uchun professional onlayn dastur (Canva’ning Adobe muqobili).'
  },
  'adobe express 6m': {
    displayName: 'Adobe Express — 6 oy',
    shortDescription:
      '📅 Muddat: 6 oy\n' +
      '🔑 Kirish: O\'z akkauntingizga (rasmiy promo havola)\n' +
      '🛡 Kafolat: Faollashtirishgacha\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Adobe Express — rasm, poster, Instagram stories, reklama bannerlari va qisqa videolarni dizaynersiz ham tez tayyorlash uchun professional onlayn dastur (Canva’ning Adobe muqobili).'
  },
  'apple music 5m': {
    displayName: 'Apple Music — 5 oy',
    shortDescription:
      '📅 Muddat: 5 oy (Individual tarif)\n' +
      '🔑 Kirish: O\'z akkauntingizga (rasmiy aktivatsiya havolasi)\n' +
      '🛡 Kafolat: Faollashtirishgacha\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Apple Music — 100 milliondan ortiq qo\'shiqlarni reklamasiz, yuqori sifatda tinglash va internetsiz (oflayn) saqlab eshitish imkonini beruvchi rasmiy musiqa ilovasi.'
  },
  'notion education plus 12m': {
    displayName: 'Notion Education Plus — 12 oy',
    shortDescription:
      '📅 Muddat: 12 oy (1 yil)\n' +
      '🔑 Kirish: Alohida .edu email + pochta havolasi\n' +
      '✨ Qulaylik: To\'liq Plus funksiyalari ochiq\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Notion — qaydnoma (zametka), kundalik reja, loyiha va jamoaviy ishlarni bitta joyda tartibga soladigan mashhur dastur. Plus tarifida cheksiz fayl yuklash va keng imkoniyatlar ochiladi.'
  },
  'gemini plus 6 months': {
    displayName: 'Gemini Plus — 6 oy (+400 GB)',
    shortDescription:
      '📅 Muddat: 6 oy\n' +
      '☁️ Xotira: 400 GB Google Drive, Photos va Gmail\n' +
      '🔑 Kirish: O\'z Google akkauntingizga (redeem havola)\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Google’ning kuchli sun\'iy intellekti (matn, kod, tarjima, tahlil) hamda Google Drive, Google Photos va Gmail uchun qo\'shimcha 400 GB bulutli xotira beradi.'
  },
  'gemini plus 12m': {
    displayName: 'Gemini Plus — 12 oy (+400 GB)',
    shortDescription:
      '📅 Muddat: 12 oy (1 yil)\n' +
      '☁️ Xotira: 400 GB Google Cloud xotira\n' +
      '🔑 Kirish: O\'z Google akkauntingizga (rasmiy havola)\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Google’ning kuchli sun\'iy intellekti (matn, kod, tarjima, tahlil) hamda Google Drive, Google Photos va Gmail uchun qo\'shimcha 400 GB bulutli xotira beradi.'
  },
  'udemy personal plan – 1 month': {
    displayName: 'Udemy Personal Plan — 1 oy',
    shortDescription:
      '📅 Muddat: 1 oy\n' +
      '🎓 Kurslar: 26 000+ saralangan kurslar bepul\n' +
      '🔑 Kirish: Shaxsiy email + pochta havolasi\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Udemy — dasturlash, dizayn, marketing, ingliz tili va biznes bo\'yicha 26 000 dan ortiq pullik video kurslarni 1 oy davomida cheksiz ko\'rish imkonini beruvchi ta\'lim platformasi.'
  },
  'chatgpt plus 1 month (apple pay)': {
    displayName: 'ChatGPT Plus — 1 oy',
    shortDescription:
      '📅 Muddat: 1 oy (to\'liq 30 kun)\n' +
      '🔐 Turi: 100% shaxsiy (private) akkaunt\n' +
      '💳 To\'lov: Rasmiy Apple Pay orqali ulangan\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'ChatGPT Plus — OpenAI’ning eng aqlli pullik versiyasi: tezkor javoblar, rasm chizish, fayl/PDF tahlili, dasturlash va ovozli suhbat funksiyalarini cheklovsizroq ishlatish imkonini beradi.'
  },
  'chatgpt plus 1m fw': {
    displayName: 'ChatGPT Plus — 1 oy (Kafolatli)',
    shortDescription:
      '📅 Muddat: 1 oy (to\'liq 30 kun)\n' +
      '🔐 Turi: 100% shaxsiy (private) akkaunt\n' +
      '🛡 Kafolat: To\'liq 30 kunlik kafolat (FW)\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'ChatGPT Plus — OpenAI’ning eng aqlli pullik versiyasi: tezkor javoblar, rasm chizish, fayl/PDF tahlili, dasturlash va ovozli suhbat funksiyalarini beradi. 30 kunlik to\'liq kafolat bilan.'
  },
  'gpt codex 2500 credits ($100 value)': {
    displayName: 'GPT Codex 2500 Kredit ($100)',
    shortDescription:
      '📅 Muddat: Kreditlar 12 oy amal qiladi\n' +
      '💎 Qiymati: 2 500 ta Codex krediti ($100)\n' +
      '🔐 Turi: 100% shaxsiy akkaunt\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Dasturchilar uchun OpenAI Codex agenti — kod yozish, xatolarni tuzatish va loyihalarni avtomatik tahlil qilish uchun $100 qiymatidagi 2 500 ta kredit.'
  },
  'proton vpn plus (14–28 days)': {
    displayName: 'Proton VPN Plus — 14–28 kun',
    shortDescription:
      '📅 Muddat: 14–28 kun\n' +
      '🛡 Kafolat: 10 kun almashtirish kafolati\n' +
      '🔑 Kirish: Tayyor shaxsiy login-parol\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Proton VPN — Shveytsariyaning eng ishonchli va tezkor VPN xizmati. Bloklangan sayt va ilovalarni ochish, internetda maxfiylikni saqlash uchun ishlatiladi.'
  },
  'proton vpn plus 1m (full warranty)': {
    displayName: 'Proton VPN Plus — 1 oy (Kafolatli)',
    shortDescription:
      '📅 Muddat: 1 oy (30 kun)\n' +
      '🛡 Kafolat: To\'liq 30 kun almashtirish kafolati\n' +
      '🔑 Kirish: Tayyor shaxsiy login-parol\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Proton VPN — Shveytsariyaning eng ishonchli va tezkor VPN xizmati. Bloklangan sayt va ilovalarni ochish, internetda xavfsiz va tez ishlash uchun.'
  },
  'proton vpn plus (1 year)': {
    displayName: 'Proton VPN Plus — 1 yil',
    shortDescription:
      '📅 Muddat: 12 oy (1 to\'liq yil)\n' +
      '🛡 Kafolat: 3 oy almashtirish kafolati\n' +
      '🔑 Kirish: Tayyor shaxsiy login-parol\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Proton VPN — 1 yillik tezkor va xavfsiz VPN obunasi. 100+ davlat serverlari orqali tez va barqaror ulanish beradi.'
  },
  'ilovepdf premium (1 year)': {
    displayName: 'iLovePDF Premium — 1 yil',
    shortDescription:
      '📅 Muddat: 1 yil (365 kun)\n' +
      '🛡 Kafolat: 1 oy (30 kun almashtirish kafolati)\n' +
      '🔑 Kirish: Shaxsiy akkaunt ma\'lumotlari\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'iLovePDF — PDF fayllarni Word/Excel’ga aylantirish, siqish, birlashtirish, tahrirlash va skanerlangan matnni tanish (OCR) uchun eng qulay xizmat.'
  },
  'ilovepdf nw': {
    displayName: 'iLovePDF Premium — 1 yil (Kafolatsiz)',
    shortDescription:
      '📅 Muddat: 1 yil (365 kun)\n' +
      '🛡 Kafolat: Faqat birinchi kirishda tekshiriladi (NW)\n' +
      '🔑 Kirish: Shaxsiy akkaunt ma\'lumotlari\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'iLovePDF — PDF fayllarni Word/Excel’ga aylantirish, siqish, birlashtirish va tahrirlash uchun xizmat. Arzonroq narxda (kafolat faqat birinchi kirishda).'
  },
  'capcut pro private (1 month)': {
    displayName: 'CapCut Pro (Shaxsiy) — 1 oy',
    shortDescription:
      '📅 Muddat: 1 oy (28–30 kun)\n' +
      '🛡 Kafolat: To\'liq 30 kun kafolat\n' +
      '🔐 Turi: Shaxsiy (private) Pro akkaunt\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'CapCut Pro — Reels, TikTok va YouTube uchun professional video montaj dasturi. Barcha pullik effektlar, AI subtitrlar va eksport funksiyalari ochiq bo\'ladi.'
  },
  'duolingo super 12m': {
    displayName: 'Duolingo Super — 12 oy',
    shortDescription:
      '📅 Muddat: 12 oy (1 yil)\n' +
      '🔑 Kirish: O\'z akkauntingizga (rasmiy redeem havola)\n' +
      '✨ Qulaylik: Reklamasiz va cheksiz yuraklar\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Duolingo Super — ingliz tili va boshqa tillarni o\'yin tarzida o\'rganish ilovasining pullik versiyasi: reklamasiz, cheksiz jon (yurak) va xatolarni tahlil qilish bilan.'
  },
  'uned student email': {
    displayName: 'UNED Talaba Emaili (.edu)',
    shortDescription:
      '🏛 Universitet: UNED (Ispaniya)\n' +
      '🛡 Kafolat: 48 soat kirish kafolati\n' +
      '🎓 Qulaylik: Talaba chegirmalari uchun mos\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'Haqiqiy universitet talaba emaili (.edu) — GitHub Student Pack, Notion, Spotify, Apple va boshqa xizmatlarda talabalar uchun beriladigan chegirmalarni olish uchun ishlatiladi.'
  },
  'expressvpn (1 month)': {
    displayName: 'ExpressVPN — 1 oy',
    shortDescription:
      '📅 Muddat: 1 oy (30 kun)\n' +
      '🛡 Kafolat: To\'liq 30 kun almashtirish kafolati\n' +
      '🔑 Kirish: Tayyor kirish ma\'lumotlari\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'ExpressVPN — dunyodagi eng tez va barqaror premium VPN xizmatlaridan biri. Telefon va kompyuterda cheklovsiz internet uchun.'
  },
  'elevenlabs creator 3 months': {
    displayName: 'ElevenLabs Creator — 3 oy',
    shortDescription:
      '📅 Muddat: 3 oy\n' +
      '🎙 Tarif: Creator (ovoz generatsiyasi va klonlash)\n' +
      '🛡 Kafolat: 3 kun almashtirish kafolati (barqaror)\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'ElevenLabs — matnni haqiqiy inson ovoziga o\'girish (dublyaj, Reels, YouTube) va ovozni klonlash bo\'yicha dunyodagi eng mashhur sun\'iy intellekt platformasi.'
  },
  'nordvpn (1 month)': {
    displayName: 'NordVPN — 1 oy',
    shortDescription:
      '📅 Muddat: 1 oy (30 kun)\n' +
      '🛡 Kafolat: To\'liq 30 kun almashtirish kafolati\n' +
      '🔑 Kirish: Tayyor shaxsiy login-parol\n' +
      '⚡ Yetkazish: Xarid zahoti avtomatik',
    whatIsIt: 'NordVPN — yuqori tezlikdagi va xavfsiz VPN xizmati. Internetda anonimlik, tez ulanish va bloklangan xizmatlarni ochish uchun.'
  }
};

function stripHtmlTags(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatEnglishNameFallback(rawName) {
  let s = String(rawName || '').trim();
  s = s.replace(/\(([^)]+)\)/g, (_, inner) => {
    const t = inner
      .replace(/\bMonths?\b/gi, 'oy')
      .replace(/\bYears?\b/gi, 'yil')
      .replace(/\bDays?\b/gi, 'kun')
      .replace(/\bFull Warranty\b/gi, 'Kafolatli')
      .replace(/\bPrivate\b/gi, 'Shaxsiy');
    return `(${t})`;
  });
  s = s.replace(/\b(\d+)\s*M\b/g, '$1 oy');
  s = s.replace(/\b(\d+)\s*Months?\b/gi, '$1 oy');
  s = s.replace(/\b(\d+)\s*Years?\b/gi, '$1 yil');
  s = s.replace(/\b(\d+)\s*Days?\b/gi, '$1 kun');
  s = s.replace(/\bFW\b/g, '(Kafolatli)');
  s = s.replace(/\bNW\b/g, '(Kafolatsiz)');
  return s.replace(/\s+/g, ' ').trim();
}

function formatShortDescFallback(rawDesc) {
  const clean = stripHtmlTags(rawDesc);
  if (!clean) {
    return '📅 Rasmiy obuna\n⚡ Xarid qilingan zahoti avtomatik yetkaziladi';
  }
  const truncated = clean.length > 180 ? clean.slice(0, 177) + '...' : clean;
  return `${truncated}\n⚡ Xarid zahoti avtomatik yetkaziladi`;
}

function localizeAiProduct(rawName, rawDescription) {
  const key = String(rawName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const hit = PRODUCT_TRANSLATIONS[key];
  if (hit) {
    return {
      displayName: hit.displayName,
      shortDescription: hit.shortDescription,
      whatIsIt: hit.whatIsIt || '',
      rawName: String(rawName || '').trim()
    };
  }
  return {
    displayName: formatEnglishNameFallback(rawName),
    shortDescription: formatShortDescFallback(rawDescription),
    whatIsIt: 'Ushbu xizmatning rasmiy pullik obunasi — barcha premium funksiyalarni ochadi. Xarid qilingandan so\'ng kirish ma\'lumotlari yoki faollashtirish havolasi darhol beriladi.',
    rawName: String(rawName || '').trim()
  };
}

module.exports = {
  PRODUCT_TRANSLATIONS,
  localizeAiProduct
};
