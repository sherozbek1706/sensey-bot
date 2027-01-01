# 🚀 Sensey Store — Telegram SMM Nakrutka & AI Raqamli Obunalar Boti

Ushbu loyiha **Node.js**, **Express.js**, **Telegraf** va **SQLite (better-sqlite3)** texnologiyalari asosida qurilgan bo'lib, quyidagi 2 ta kuchli provayder bilan to'liq integratsiya qilingan:
1. **SeenSMS API (`seensms.uz`):** 1 600+ ta SMM xizmatlari (Telegram obunachi, reaksiya, ko'rish; Instagram followers, like; YouTube views; TikTok va h.k.).
2. **AIVault Hub API (`aivaulthub.store`):** AI obunalar (Gemini Plus, Duolingo Super, Adobe Express, CapCut Pro va b.).

---

## 📁 Loyiha Strukturasi

```
Sensey Bot/
├── .env                       # Asosiy sozlamalar, kartalar va API kalitlar
├── .env.example               # Namunaviy env fayli
├── package.json               # Bog'liqliklar va skriptlar
├── data/                      # SQLite ma'lumotlar bazasi saqlanadigan papka
│   └── sensey_bot.sqlite
├── src/
│   ├── config.js              # Markaziy konfiguratsiya
│   ├── index.js               # Asosiy kirish nuqtasi (Express + Bot bootstrap)
│   ├── db/
│   │   ├── index.js           # SQLite bazani ishga tushirish (WAL rejimida)
│   │   └── repository.js      # Foydalanuvchilar, buyurtmalar, SMM buyurtmalar
│   ├── services/
│   │   ├── seenSmsApi.js      # SeenSMS SMM Panel API mijozi (1600+ xizmatlar)
│   │   ├── smmService.js      # SMM kategoriyalar, hisob-kitob va saralash
│   │   ├── resellerApi.js     # AIVault Hub API mijozi (quote, order, products)
│   │   └── catalogService.js  # AI obunalar keshi va narxlari
│   ├── bot/
│   │   ├── index.js           # Telegraf bot boshqaruvi
│   │   ├── keyboards.js       # SMM va Katalog inline tugmalari
│   │   └── handlers/
│   │       ├── start.js       # /start va asosiy menyu
│   │       ├── smm.js         # SMM platformalar, kategoriyalar, buyurtma oqimi
│   │       ├── catalog.js     # AI mahsulotlar ro'yxati va xaridi
│   │       ├── profile.js     # Profil, balans, chek yuborish, buyurtmalar
│   │       └── admin.js       # Admin statistikasi, balans berish (/addbalance)
│   └── server/
│       ├── app.js             # Express.js server
│       └── routes/
│           ├── health.js      # Tizim va API holati (/health)
│           ├── payments.js    # Click va Payme to'lov webhooklari
│           └── webhooks.js    # Reseller API webhook hodisalari
```

---

## ⚙️ Sozlash va Ishga Tushirish

### 1. Bot tokenini o'rnatish
1. Telegramda [@BotFather](https://t.me/BotFather) ga kiring va `/newbot` buyrug'i orqali yangi bot yarating.
2. BotFather bergan tokenni loyihadagi `.env` fayliga kiriting:
```ini
BOT_TOKEN=1234567890:ABCdefGHIjklMNOpqrsTUVwxyz
```

### 2. Admin Telegram ID
O'zingizning Telegram ID raqamingizni aniqlang (masalan [@userinfobot](https://t.me/userinfobot) orqali) va `.env` faylida `ADMIN_ID` ga yozing:
```ini
ADMIN_ID=1118457274
```

### 3. Karta raqamini ko'rsatish (P2P to'lovlar uchun)
Mijozlar hisobni to'ldirish uchun foydalanadigan karta ma'lumotlarini kiriting:
```ini
PAYMENT_CARD_NUMBER=8600 1234 5678 9012
PAYMENT_CARD_HOLDER=FALONCHI PISTONCHIYEV
```

### 4. Ishga tushirish
Ishga tushirish uchun quyidagi komandalardan birini bajaring:

```bash
# Oddiy rejimda ishga tushirish
npm start

# O'zgarishlarni avtomat kuzatuvchi dev rejimida ishga tushirish
npm run dev
```

Server ishga tushgach:
* Express server: `http://localhost:3000`
* Tizim holati (Health check): `http://localhost:3000/health`
* Telegram bot esa avtomatik xabarlarni qabul qilishni boshlaydi.

---

## 💰 Admin Buyruqlari va Boshqaruv

Botda admin hisoblangan foydalanuvchiga (`ADMIN_ID`) maxsus imkoniyatlar ochiladi:

* `👑 Admin Boshqaruv` tugmasi — statistikani ko'rish, reseller hisobini tekshirish va omborni yangilash.
* `/addbalance <user_id> <summa>` — Istalgan foydalanuvchiga to'g'ridan-to'g'ri balans qo'shish.
  * Misol: `/addbalance 1118457274 50000`
* `/broadcast <xabar matni>` — Botdagi barcha ro'yxatdan o'tgan foydalanuvchilarga e'lon xabarini tarqatish.

---

## ⚡️ Xarid Qilish Jarayoni (Workflow)

```mermaid
flowchart TD
    User([Mijoz]) -->|/start yoki Katalog| Catalog[🛍 Katalog & Mahsulotlar]
    Catalog -->|Mahsulot tanlandi| Details[📦 Mahsulot sahifasi va narxi]
    Details -->|Sotib olish| CheckBalance{Balans yetarlimi?}
    CheckBalance -->|Yo'q| TopUp[💳 Balansni to'ldirish]
    TopUp -->|Karta / Click / Payme| AdminReview[Admin tekshiruvi / Tasdiqlash]
    AdminReview -->|/addbalance| CheckBalance
    CheckBalance -->|Ha| Confirm[✅ Xaridni tasdiqlash]
    Confirm --> Deduct[Balansdan yechish]
    Deduct --> CallAPI[Reseller API: POST /api/v1/order]
    CallAPI --> Deliver[🎉 1 soniyada litsenziya/link beriladi]
```

## Kunlik savdo

**Admin paneli → Daromadlar** sahifasida grafik avval bugun va undan oldingi 9 kunni ko‘rsatadi. «Jami tushum» yoki «Sotilgan Stars» kartasini bosib grafik ko‘rsatkichini almashtiring. Kalendar orqali bir kun yoki ikkala chegara sanasi ham kiradigan oraliqni tanlash mumkin. «Jami» birinchi savdodan bugungacha bo‘lgan davrni qamrab oladi. O‘n kundan uzun oraliqni varaqlaganda jami ko‘rsatkichlar butun tanlangan davrga tegishli bo‘lib qoladi.

Kun chegaralari Toshkent vaqti bilan olinadi. Tushum xarajatlarni ayirishdan oldingi savdo summasi bo‘lib, Stars, Premium, AI, SMM va so‘mda to‘langan, yuborilgan sovg‘alarni qamrab oladi. Balans to‘ldirish, bekor qilingan va qaytarilgan buyurtmalar hisobga olinmaydi. Sotilgan Stars soni faqat `88888` xizmatidagi savdolarning `quantity` maydonidan olinadi.

`SALES_TEST_DATABASE_URL` orqali alohida PostgreSQL sinov bazasini ko‘rsatib, `npm run test:sales` bilan hisobotni tekshirish mumkin.

## Meni qanchalik taniysan?

Mini App ichidagi «O‘yinlar» bo‘limida yangi test va «Millionga yetkaz» alohida ochiladi. Test uchun `/app?tab=quiz`, eski o‘yin uchun `/app?tab=game` ishlaydi.

Testlar va natijalar PostgreSQL bazasida saqlanadi. Server ishga tushganda jadvallar yaratiladi. BotFather’da Main Mini App uchun ilovaning HTTPS manzilini belgilang. Yangi takliflar va «Natijalarni ko‘rish» tugmasi `https://t.me/<bot>?startapp=quiz_<id>` orqali Mini App’ni bevosita ochadi. Do‘st testni boshlash sahifasini, muallif natijalarni ko‘radi.

Eski `?start=quiz_…` havolalari ham ishlaydi. Ular bot chatini ochadi va obunani tasdiqlashda test identifikatorini saqlaydi. Botdagi «Testni ochish» tugmasi uchun `WEBAPP_URL` Mini App’ning HTTPS manziliga yo‘naltirilishi kerak.

Telegram Mini Apps 8.0 va undan yangi versiyalarda «Telegramda ulashish» orqali muallif «🎮 Testni ochish» tugmali taklifni yuborishi mumkin. Server `savePreparedInlineMessage` orqali taklifni faqat muallif uchun tayyorlaydi. Muallif `shareMessage` oynasida chatni tanlab, yuborishni tasdiqlaydi. Eski versiyalarda «Havolani ulashish» ishlaydi.

Har bir testda 10 ta savol bor. Ishtirokchining birinchi yakunlangan urinishi hisoblanadi. Testni tugatgan har bir kishi muallifning javoblari va matnli xabarini ko‘radi. Barcha ishtirokchilar natijalarini faqat muallif ko‘ra oladi. Muallif «Testlarim» orqali test va natijalarni o‘chirishi mumkin.

**Admin paneli → O‘yinlar → Meni taniysanmi?** bo‘limida testlar, mualliflar va test orqali kelgan yangi foydalanuvchilar soni ko‘rinadi. Bugun, oxirgi 7 va 30 kun Toshkent vaqti bo‘yicha hisoblanadi. Har bir davrda bir muallif bir marta sanaladi.

Birinchi ishga tushishda bazadagi mavjud testlar statistikaga qo‘shiladi. Keyin test o‘chirilsa ham uning yaratilgan vaqti, test va muallif identifikatorlari hisob uchun saqlanadi. Yangi foydalanuvchilar hisobi panelda ko‘rsatilgan sanadan boshlanadi. Faqat birinchi ro‘yxatdan o‘tishda Telegram tasdiqlagan, boshqa foydalanuvchining mavjud testiga olib boradigan taklif hisobga olinadi. Buning uchun testni yakunlash shart emas. Test havolasi referal bonusi bermaydi.

`public/quiz-questions.json` ichidagi savol identifikatorlari saqlangan testlarda ishlatiladi. Mavjud identifikatorlarning ma’nosi va javob tartibini saqlang. Shaxsiy savollar va xabarlar muallif yozgan tilda qoladi.

`npm run test:quiz` uch tildagi savollarni tekshiradi. Alohida PostgreSQL sinov bazasini `QUIZ_TEST_DATABASE_URL` orqali ko‘rsatsangiz, vaqtinchalik sxemada API, bot havolalari va natijalarni saqlash ham tekshiriladi. Sinov haqiqiy Telegram xabarlarini yubormaydi.

## Telegram Gifts

Doimiy sotuvdagi sovg‘alar va animatsiyalar [Telegram katalogidan](https://core.telegram.org/bots/api#getavailablegifts) olinadi. Oluvchining username qiymatini @ belgisi bilan yoki usiz kiritish mumkin.

### Ichki balans orqali xarid

`GIFT_PAYMENT_MODE` ko‘rsatilmasa, ichki balans ishlatiladi. Telegram Stars bilan to‘lovni yoqish uchun `GIFT_PAYMENT_MODE=stars` ni aniq belgilang.

1. `GIFT_PAYMENT_MODE=balance` Mini App va brauzerda ichki so‘m balansini ishlatadi. Mini App’da Telegram imzolagan `initData` bilan xaridor aniqlanadi va pul Stars xaridlaridagi `users.balance_uzs` hisobidan yechiladi. Qo‘shimcha login talab qilinmaydi. [Telegram qoidalari](https://core.telegram.org/bots/payments-stars) platforma ichidagi raqamli savdo uchun XTR talab qiladi. Boshqa valyuta ishlatilsa, mobil qurilmalarda bot yoki Mini App ko‘rinishi cheklanishi mumkin.
2. Alohida Telegram akkauntiga username belgilang. [Telegram API](https://my.telegram.org/apps) orqali olingan qiymatlarni mahalliy `.env` faylidagi `GIFT_API_ID` va `GIFT_API_HASH` ga kiriting.
3. O‘z terminalingizda `npm run gift:login` buyrug‘ini bajaring. Tasdiqlash kodi va 2FA parolini faqat shu terminalga kiriting. Buyruq `GIFT_SENDER_ID` va `GIFT_SENDER_SESSION` ni `.env` ga saqlaydi. Sessiya akkauntni boshqarishga imkon beradi. Uni repoga qo‘shmang, log yoki chatga yubormang. Serverda barcha to‘rtta qiymatni maxfiy sozlama sifatida saqlang. Bir sessiyani bir vaqtning o‘zida bir nechta serverda ishlatmang.
4. `FRAGMENT_MODE=direct` va mavjud Fragment hamyon sozlamalari kerak. Quyidagi qiymatlarni kiriting va serverni qayta ishga tushiring.

```dotenv
GIFT_PAYMENT_MODE=balance
GIFT_BASE_50_UZS=10000
GIFT_EXTRA_FEE_UZS=400
```

Narx sovg‘adagi Stars soni × 50 Stars narxi ÷ 50 hisobidan butun so‘mga yaxlitlanadi. Ustama har bir sovg‘aga bir marta qo‘shiladi. Misolda 15 Stars 3 400 so‘m, 50 Stars 10 400 so‘m, 100 Stars 20 400 so‘m. `GIFT_BASE_50_UZS=0` bo‘lsa, mavjud `STARS_SELL_50_UZS` yoki avtomatik sotuv narxi ishlatiladi.

Xarid puli va tranzaksiya bitta PostgreSQL operatsiyasida saqlanadi. Xizmat akkauntida Stars yetishmasa, Fragment TON hamyonidan yetishmagan miqdorni, kamida 50 Stars sotib oladi. Ortiqcha Stars keyingi buyurtmalarga qoladi. Telegram yuborishni rad etsa, pul xaridorning ichki balansiga qaytadi. Xizmat akkaunti uchun xarid qilingan Stars zaxirada qoladi. Tasdiqlanmagan TON to‘lovini qayta jo‘natmaslik uchun `gift_topups` da ochiq yozuv saqlanadi. Admin bunday holatda Fragment tarixi va akkauntning Stars balansini tekshirishi kerak.

[Telegram maxfiylik sozlamasi](https://core.telegram.org/api/gifts) orqali jo‘natuvchi nomi sovg‘a profilda ko‘rsatilganda yashiriladi. Oluvchining o‘zi xizmat akkauntini ko‘radi. Xaridorning ismi va xabari jo‘natilmaydi.

### Boshqa rejimlar

Mustaqil brauzerda xarid qilish uchun [Telegram Login](https://core.telegram.org/bots/telegram-login) sozlamalarida BotFather → Login Widget → Allowed URLs ro‘yxatiga do‘konning HTTPS manzilini kiriting. Manzil `/app?tab=gifts`.

`GIFT_PAYMENT_MODE=stars` rejimida Mini App XTR to‘lov oynasini ochadi. Bot o‘z Stars zaxirasidan [sendGift](https://core.telegram.org/bots/api#sendgift) orqali yuboradi. Oluvchi avval botga /start yuborgan bo‘lishi lozim. Bunday sovg‘a Starsga almashtirilmaydi. `GIFT_EXTRA_STARS` faqat XTR ustamasini belgilaydi. `GIFT_PAYMENT_MODE=stars` mustaqil veb-do‘konning balans to‘lovini o‘chiradi.

### Sinov

`npm run test:gifts` katalogni tekshiradi. `GIFT_TEST_DATABASE_URL` alohida PostgreSQL test bazasiga yo‘naltirilsa, vaqtinchalik sxemada to‘lov, balans, avtomatik zaxira xaridi, sovg‘a yetkazish, qaytarish va qayta ishga tushish ham tekshiriladi. Telegram va Fragment o‘rnida sinov javoblari ishlatiladi. Natijasi noaniq yuborishlar `review` holatiga o‘tadi. Admin `gift_payments` va Telegram tranzaksiyasini tekshirmaguncha sovg‘ani qayta yubormasligi lozim.
