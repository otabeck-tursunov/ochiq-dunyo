# Ochiq Dunyo

Brauzerda ishlaydigan 3D ochiq dunyo otishmasi (Three.js).

## Kompyuterda ishga tushirish

```bash
npm install
npm run build                      # askar modelini ham yuklab oladi
npm start                          # http://localhost:8080
```

Kod ustida ishlaganda ikkita terminal: `npm run server` va `npm run dev` (http://localhost:5173).

Sinovlar: `npm test`

## Multiplayer

Ismingizni va xona kodini yozing, rejimni tanlang va **MULTIPLAYER** tugmasini bosing. Do'stlar bir xil
xona kodini yozadi (yoki `?room=KOD` bilan tugaydigan havolani ochadi). Xona rejimini birinchi kirgan
o'yinchi belgilaydi. Bir xonada 8 kishigacha.

- **Birgalikda:** jamoa 7 ta missiyani bajaradi, o'z sheriklariga o'q tegmaydi, halok bo'lgan sherik
  yonida 5 soniyada tiriladi. Dushmanlarni birinchi kirgan o'yinchining (host) kompyuteri hisoblaydi;
  u chiqsa, boshqa o'yinchi host bo'ladi.
- **Bir-biriga qarshi:** birinchi bo'lib 15 ta raqibni yo'q qilgan g'olib.
- **Arena:** devor bilan o'ralgan maydonda ikki jamoa (Qizil va Ko'k) jangi, jamoa hisobi 20 gacha. Jip yo'q, qurollar 20 soniyada qaytadi.

Bitta Wi-Fi tarmog'ida: sizda `npm start` ishlab tursin, boshqalar `http://SIZNING-IP:8080` ni ochadi.

## Internetga qo'yish (masalan, Render.com)

1. Loyihani GitHub'ga yuklang.
2. Render'da **New → Web Service** yarating va repozitoriyni tanlang.
3. Build Command: `npm install && npm run build`
4. Start Command: `npm start`

Boshqa Node.js hostinglari ham ishlaydi: server `PORT` o'zgaruvchisidagi portni tinglaydi va WebSocket kerak.

## Eslatmalar

- Server sog'liq, hisob va tirilishni boshqaradi, lekin joylashuv va "o'q tegdi" xabarlariga ishonadi.
  Tanishlar bilan o'ynash uchun yetarli, begonalarga ochiq o'yinda aldash mumkin.
- Poly Haven resurslari CC0. `Soldier.glb` (three.js misollari) Mixamo personajiga asoslangan, shuning
  uchun repozitoriyga qo'shilmagan va yig'ish paytida yuklab olinadi. Tijorat maqsadida ishlatishdan
  oldin litsenziyasini tekshiring.
