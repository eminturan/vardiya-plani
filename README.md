# Hemşire Vardiya Planı

Tek sayfalık, GitHub Pages üzerinde çalışan aylık vardiya planlayıcı. Veriler depodaki `data.json` dosyasında saklanır.

## Kurulum (bir kez)
1. GitHub'da yeni bir depo açın (ör. `vardiya`) ve bu klasördeki dosyaları yükleyin: `index.html`, `scheduler.js`, `data.json`.
2. Depo → **Settings → Pages** → Source: `Deploy from a branch`, Branch: `main` / `(root)` → Save.
   Birkaç dakika sonra sayfa `https://KULLANICI.github.io/vardiya/` adresinde açılır.
3. Düzenleyecek kişi için token: GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate**.
   *Repository access:* yalnızca bu depo · *Permissions → Contents:* **Read and write**.
4. Sayfada **Ayarlar → GitHub kayıt ayarları** bölümüne token'ı yapıştırıp **Ayarları kaydet**'e basın (kullanıcı/depo adı otomatik dolar).

## Kullanım
1. **Ekip**: hemşireleri ve aylık hedef saatlerini ekleyin.
2. **Ayarlar**: vardiya türlerini (yarım/tam/12/16/24 saat…) ve her gün kaç kişi gerektiğini ayarlayın.
3. **Çizelge**: ayı seçin → izinli günlere tıklayıp **İzin** seçin → **Otomatik Dağıt** → gerekirse hücreye tıklayıp elle düzeltin → **Kaydet**.

## Dağıtım kuralları
- İzinli günlere vardiya yazılmaz; yeniden dağıtımda izinler korunur.
- Ayarlardaki saat ve üzeri vardiyadan (varsayılan 16) sonraki gün dinlenme.
- Art arda en fazla N gün çalışma (varsayılan 5).
- Uzun vardiyalar önce yerleşir; her vardiya, hedef saatine göre en az yüklü hemşireye verilir, eşitlikte rastgele seçilir.
- Karşılanamayan günler ve kural ihlalleri kırmızıyla gösterilir.

Not: Planı herkes linkten görebilir; değiştirip kaydetmek için token gerekir. Token yalnızca o tarayıcıda saklanır.

Test: `node test.js`
