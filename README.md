# Hemşire Vardiya Planı

Tek sayfalık, GitHub Pages üzerinde çalışan aylık vardiya planlayıcı. Veriler depodaki `data.json` dosyasında saklanır.

## Kurulum (bir kez)
1. GitHub'da yeni bir depo açın (ör. `vardiya`) ve bu klasördeki dosyaları yükleyin: `index.html`, `scheduler.js`, `excel.js`, `data.json`.
2. Depo → **Settings → Pages** → Source: `Deploy from a branch`, Branch: `main` / `(root)` → Save.
   Birkaç dakika sonra sayfa `https://KULLANICI.github.io/vardiya/` adresinde açılır.
3. Düzenleyecek kişi için token: GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate**.
   *Repository access:* yalnızca bu depo · *Permissions → Contents:* **Read and write**.
4. Sayfada **Ayarlar → GitHub kayıt ayarları** bölümüne token'ı yapıştırıp **Bağlantıyı bu tarayıcıya kaydet**'e basın (kullanıcı/depo adı otomatik dolar).

## Kullanım
1. **Ekip**: hemşireleri ve aylık hedef saatlerini ekleyin.
2. **Ayarlar**: vardiya türlerini (varsayılan 8/16/24 saat) ve her gün kaç kişi gerektiğini ayarlayın.
3. **Çizelge**: ayı seçin → günlere tıklayıp **İzin**, **Yol izni** veya **Çalışmak istemiyor** seçin (hafta sonları **Ekip**'ten de gün gün kapatılabilir) → **Otomatik Dağıt** → gerekirse hücreye tıklayıp elle düzeltin → **Kaydet**. **Vardiyaları temizle** yalnız vardiyaları (elle yazılanlar dahil), **Hepsini temizle** izinleri ve istenmeyen günleri de siler.

Üstteki **Geri al** (telefonda geri dönen ok) son değişikliği geri alır (dağıtım, temizleme, Ekip ve Ayarlar dahil, en çok 50 adım); bastıkça geriye gider. Sayfa yenilenince adımlar silinir. Kaydedilmiş bir değişiklik geri alındıysa yeniden **Kaydet**'e basın.

**⬇ Excel** ekrandaki ayı renkli `.xlsx` dosyası olarak indirir; en altta her günün gündüz ve gece kişi sayısı yazar, ihtiyaçtan farklı olan gün kırmızıdır. **⬇ CSV** aynı tabloyu renksiz verir.

Telefonda sekmeler ekranın altındadır; temizleme, Excel ve yazdırma **⋯** düğmesindedir. Çizelge'de isme dokununca o kişinin aylık takvimi açılır, oradan da giriş yapılabilir.

## Dağıtım kuralları
- İzinli günlere vardiya yazılmaz; yeniden dağıtımda izinler korunur.
- Elle yazılan vardiyalar (çizelgede koyu çerçeveli) yeniden dağıtımda yerinde kalır, kalan günler onlara göre dolar. **Boş bırak** serbest bırakır; dağıtılmış bir vardiyayı korumak için aynı vardiya yeniden seçilir.
- İki izin gününün arasında kalan hafta sonu (ör. cuma ve pazartesi izinli) kendiliğinden izin sayılır.
- Pazartesi–cuma izinli kişinin iki yanındaki hafta sonları da otomatik izin olur (ayardan kapatılabilir).
- İzne nöbetle çıkılır: izinden önce 3 gün boş kalır, ondan önceki gün 16 ya da 24 yazılır (gün sayısı ayarlanabilir, 0 kapatır).
- İzinden sonraki ilk gün 16 ya da 24 yazılır (ayardan kapatılabilir). O gün istenmeyen günse en yakın uygun gün alınır.
- Çalışılmak istenmeyen günlere vardiya yazılmaz (aşağıdaki pay dışında); hafta sonu dahil art arda en fazla 4 gün girilebilir (ayarlanabilir).
- İstenmeyen günlerde pay (varsayılan 1, 0 kapatır): önce hiç esnetmeden dağıtılır; boş yer kalıyorsa üst üste istenmeyen günlerin yalnız başından ya da sonundan en fazla bu kadarına vardiya yazılır. Serinin en az bir günü ve tek başına duran istenmeyen gün boş kalır. Yazılan günler sarı çerçeveyle gösterilir.
- Yol izni, iznin hemen öncesindeki en fazla 3 gün olabilir (ayarlanabilir).
- Ayarlardaki saat ve üzeri vardiyadan (varsayılan 16) sonraki gün dinlenme.
- Art arda en fazla N gün çalışma (varsayılan 5).
- Herkes aylık hedef saatine (varsayılan 208) yaklaştırılır; boş vardiyaların dolması için gerekirse en fazla 8 saat aşar (ayarlanabilir). Günlük kişi sınırı hedefe yetmiyorsa eksik saat ekibe eşit dağıtılır.
- Her dağıtım rastgele farklı çıkar; kurallar korunur, eksikler aya yayılır.
- Günlük ihtiyaç gündüz ve gece kişi sayısıdır (varsayılan 5 + 5): 8 saat gündüze, 16 saat geceye, 24 saat ikisine de sayılır. Bu sayı aynı zamanda üst sınırdır, dağıtım aşmaz.
- İki vardiya arasında en fazla 4 gün boşluk kalır (ayarlanabilir); izin günleri boşluk sayılmaz.
- Dinlenme, art arda çalışma ve boşluk kuralları ay geçişinde de işler; bunun için ayları sırayla dağıtın.
- Ekip'te her vardiya türü kişiye göre ✓ (çalışır), gerekirse (yalnızca saatini tamamlamak ya da boşluk doldurmak için) veya ✕ (yazılmaz) seçilir.
- Ayarlar'da her ay için 24 çalışanların (Ekip'te 24'ü ✓ olanlar) kaç kere 16, kaç kere 8 tutacağı girilebilir; boş bırakılan tür yalnızca gerektiği kadar yazılır. Herkesin saati eşitlensin diye bu sayılar kişiden kişiye en fazla 1 oynayabilir (ayarlanabilir, 0 tam tutar). Payı aşan sayı uyarı verir.
- Karşılanamayan günler ve kural ihlalleri kırmızıyla gösterilir. Çizelgenin üstünde ayın durumu tek satırda yazar; altında hangi kişide, hangi günde, neden olduğu ve ne yapılabileceği listelenir.

Not: Planı herkes linkten görebilir; değiştirip kaydetmek için token gerekir. Token yalnızca o tarayıcıda saklanır.

Test: `node test.js`
