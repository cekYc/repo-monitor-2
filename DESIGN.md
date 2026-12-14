# Repo Monitor 2 · Arayüz

İlk ziyaretçi arama alanını ve etkileşimli örneği aynı ekranda görür. Bir profil açıldığında üstteki çizim küçülür, telefonda yalnızca arama alanı kalır. Böylece her gün dönen kullanıcı daha fazla repo görebilir.

## Gezinme

| Adres | Yapılabilen işlemler |
| --- | --- |
| `/` ve `/?user=<login>` | Profil veya organizasyon arama, özet ve ayrıntılı analiz |
| `/repo/[owner]/[repo]` | Katkıcılar, commit temposu ve geçmişi, diller, sürümler, bakım kontrolleri |
| `/compare?a=...&b=...` | İki geliştiricinin verilerini karşılaştırma, bağlantıyı paylaşma ve PNG indirme |
| `/watch` | Bu tarayıcıda izlenen hesapların ve repoların kayıtlarını karşılaştırma |
| `/p`, `/p/<kullanıcı>` | Örnek vitrin ve bağlantıya özel proje seçimiyle herkese açık geliştirici vitrini |

`AppFrame` üst menüyü, tema ve dil seçimlerini, hesap menüsünü ve aramayı taşır. `/` ve `Ctrl/⌘ + K` aramayı açar. Kullanıcı adı, organizasyon, `sahip/repo` veya GitHub bağlantısı girilebilir. Repo listesindeki arama yalnızca açık listeyi filtreler.

Hesap menüsünde GitHub girişi, çıkış, kota, kişisel erişim anahtarı ve desteklenen cihazlarda uygulama kurulumu bulunur. İzleme listesi tarayıcıdaki IndexedDB verisini kullanır. Her kontrol bir kayıt oluşturur. Değişiklikler ikinci kontrolden itibaren görünür.

## Analiz

`AnalyzeScreen` önce URL'deki profili, ardından oturum sahibini, ardından son aramayı seçer. İlk ziyaret örneği `sample-analysis.ts` içinden gelir. Kullanıcı adı yanında örnek veri etiketi görünür. Kişisel veriler içerebilen hesap sahibi analizleri ortak tarayıcı önbelleğine yazılmaz. Kota aşımında kullanılabilen eski bir herkese açık analiz varsa tarihi ve yenileme seçeneğiyle gösterilir. Diğer durumda hata açıklaması ve örnek profil görünür.

`Report` sekmeleri ve özetten çıkarılan repoları yönetir. Profil değişince önceki profilin seçimleri sıfırlanır.

- **Genel bakış** toplam repo, commit, yıldız ve fork sayılarını gösterir. Günlük grafikte her reponun yakın geçmişinden en fazla 100 commit kullanılır. Tarih aralığı yalnızca grafiği değiştirir. Eski kayıtlarda gün başına commit adedi yoksa grafik o gün etkin olan repo sayısını gösterir. Dil grafiğini büyüterek tüm dillerin bayt ve yüzde değerleri görülebilir.
- **Repolar ve katkılar** onar satır halinde listelenir. Repo adını seçmek açıklamayı, dil ayrıntılarını, katkı tahminini ve diğer işlemleri açar. Göz düğmesi repoyu genel özetten çıkarır. Liste filtreleri ve sıralama özet hesaplarını etkilemez. PNG için farklı sayfalardaki satırlar birlikte seçilebilir.
- **Proje koleksiyonları** Repolar tablosunda yer alır. Yeni koleksiyon tüm sayfalardaki repoları arar. Satırdaki klasör simgesi tek bir repoyu birden fazla koleksiyona ekler. Seçili koleksiyonun kalem düğmesi ad, renk ve üyelikleri düzenler. Silme onayı yalnızca koleksiyonu kaldırır. Koleksiyonlar ve üyelikler bağlantıya veya PNG'ye eklenmez. Ayrı IndexedDB veritabanı örnek, herkese açık ve hesap sahibi görünümlerini profil bazında ayırır. Her düzenlemede kayıt sürümü denetlenir.
- **Aktivite** tarihli kayıtları son commit’ten geriye doğru 30, 60 veya 365 gün için ya da tüm geçmişte gösterir. Aralık yalnızca grafiği değiştirir. Commit eğrisi ile eklenen ve silinen satırların sütunları aynı alanı paylaşır. Satır verisi olmayan kayıtlarda sayı tahmin edilmez. Günlük akışta aynı repo ve tarihe ait açılış ve commit bilgileri tek satırdadır. Repo özetinden veya zaman çizelgesinden bir proje seçilince akış süzülür. Takvim sekmesi gerçek profillerde katkı haritasını da açar.
- **Sağlık** altı bakım kontrolünü geçen repo sayılarını özetler. Eylem merkezi ve kontrol tablosu aynı raporu kullanır. Bir kontrol çubuğuna tıklamak her iki görünümü süzer. Efor, sunum, odak ve güncellik puanları ayrı bir proje sıralamasında kalır.
- **İçgörüler** son 30 gündeki etkinliği, ortalamaları ve proje sıralamalarını bir araya getirir. Özetten çıkarılan repolar varsa tüm projelere geçilebilir. Hesap sahibinin profil görünürlüğü raporu her zaman tam profili kullanır.
- **Persona** saat ve haftanın günü dağılımlarını UTC üzerinden gösterir. **Araçlar** içinde rozet, organizasyon, uzantı taraması ve öneriler seçildikçe yüklenir.
- **Karşılaştır** iki profilin değerlerini aynı satırlarda gösterir. Ayrıntı satırları açılabilir. PNG tüm ayrıntıları içerir.
- **İzleme listesi** satırlarında son iki kontrolün farkı görünür. Zaman makinesi satırın altına açılır. Silme işlemi ikinci bir seçim gerektirir.

## Geliştirici vitrini

`?user=` etkileşimli analiz ekranını paylaşır. PNG raporun o andaki görüntüsüdür. Vitrin, farklı kitlelere farklı proje sıraları sunmak ve bağlantı açıldığında güncel verileri göstermek için tasarlandı. Her ziyaretçi kendi bağlantısını oluşturabilir. GitHub profili ve diğer bağlantılar değişmez. Varsayılan sıralama yıldız sayısına, eşitlikte son push tarihine dayanır. Seçilen en fazla altı proje `pick` parametresinde repo kimliklerinden türetilen anahtarlarla taşınır. Repo isimleri ve istatistikler bağlantıya yazılmaz.

Vitrin oturum, arama geçmişi, koleksiyon ve izleme listesi bileşenlerini yüklemez. Sunucu GitHub’a kimlik bilgisi göndermeden erişir. Sahip kimliği ve kullanıcı adı eşleşmeyen, görünürlüğü doğrulanamayan, özel veya fork olan repolar hem liste hem hesaplamalar dışında kalır. İstatistikler doğrulanan açık repo kümesinden hesaplanır. Dil sayıları her reponun ana dilini, son 30 gün sayısı bu dönemde push alan repo sayısını gösterir.

GitHub sayfaları sırayla, en fazla beş sayfa ve sayfa başına yüz repo olacak şekilde okunur. Sınır veya düşük kota nedeniyle kesilen sonuçlar işaretlenir. Önbellekte yalnızca izin verilen alanlar bulunur ve her açılışta GitHub’ın güncel yanıtı veya ETag doğrulaması gerekir. Kontrol başarısızsa eski sonuç gösterilmez. Artık erişilemeyen projeler seçime geri eklenmez. Örnek vitrin sabit örnek verilerle çalışır.

## Haftalık özet

Özet, profildeki günlük commit sayılarını ve repo oluşturma tarihlerini kullanır. Bugün dahil son yedi UTC günü, önceki yedi günle karşılaştırılır. Günlük sütun ve proje hücresi aynı gün filtresini açar. Filtre proje listesini etkiler, haftalık toplamı korur. Aktif gün için en az bir commit gerekir. Aktif projelere yeni açılan repolar da dahildir. Genel bakışta hariç tutulan repolar özete girmez.

Her repoda varsayılan daldaki en son 100 commit’in tüm yazarları kapsanır. Örneklem sınırından, eski analizden veya sayı bilgisinin eksikliğinden etkilenen dönemlerde doğrulanmış alt sınır ≥ ile, bilinmeyen sayı — ile gösterilir. Dönemlerden biri eksikse fark hesaplanmaz. İzleme verisi yalnızca profildeki görünür repolar için IndexedDB’den okunur. Son yedi gün içindeki ilk ve son kayıtların zamanları ayrıca gösterilir. Haftalık ekranın stilleri `src/app/weekly.css` dosyasındadır.

## Nerede kalmıştım?

Son commit tarihi profil analizinden gelir. Push tarihi commit yerine kullanılmaz. Tarama kullanıcı isteğiyle tek repo veya en fazla beş repo için sıralı çalışır. İlk 50 açık iş güncellenme sırasıyla alınır. PR’lar issue sayısına dahil edilmez. İlk 100 dal içinde varsayılan dal ve aynı commit’teki dallar atlanır. Kısmi veriler işaretlenir. Kota azalınca yeni istek başlatılmaz.

Her repoda önce en son güncellenen açık PR, sonra açık issue, son olarak dal karşılaştırması önerilir. Dal karşılaştırması bir inceleme önerisidir. Dalın birleşme durumu hakkında varsayım yapılmaz. Örnek veriler dış bağlantı açmaz. Tarama sonuçları tarayıcı depolamasına yazılmaz. Sunucu belleğindeki önbellek erişim anahtarına göre ayrılır ve normal sonuçlarda 10 dakika geçerlidir.

## Eylem merkezi

Sağlık sekmesinde kullanıcı kontrolleri başlattığında yalnızca herkese açık, fork olmayan repolar taranır. Örnek profilde yerel veriler kullanılır. Doğrulanmış eksikler, repo sağlık puanına katkılarına göre sıralanır. README 25, lisans ve CI 20’şer, açıklama 15, güncellik ve açık issue oranı 10’ar puandır. Aynı işi gerektiren repolar tek başlık altında listelenir. Bir görev, sonraki kontrolde ilgili ölçütü geçince listeden kalkar.

GitHub istekleri sırayla yapılır. Kota dolarsa kalan uzaktan kontroller durur. Doğrulanamayan sonuçlar kontrol tablosunda soru işaretiyle gösterilir ve görev oluşturmaz. Kısmi puan, doğrulanmış kontrollerden kazanılan puanı gösterir. Tam sonuçlar 30 dakika, kısmi sonuçlar 1 dakika güncel kabul edilir. Filtreleme ve görünüm değiştirme GitHub isteği başlatmaz.

## Zaman makinesi

İzlenen her profil ve repo için karşılaştırma, tarayıcıdaki en eski kullanılabilir kayıt ve son kontrolle başlar. Tarih menüsü yalnızca kayıtlı saatleri listeler. Yıldız grafiğindeki her sütun tek bir kontrolü temsil eder. Geçmiş bir sütunu seçmek karşılaştırma tarihini değiştirir. Kontrol geçmişi tablosu ayrıca açılabilir.

Takibe başlama tarihi ve saklanan en eski kaydın tarihi ayrı gösterilir. Her öğenin en yeni 60 kontrolü tutulur. Kullanıcı yeni bir kontrol yaptığında seçimi korunur. Seçili kayıt artık saklanmıyorsa ekran bunu açıklar. Sonuçlar ilk altı dili kapsar, listede bulunmayan dilin payı bilinmiyor olarak gösterilir. Özel repo kapsamları farklı olan iki profil kaydı arasında fark hesaplanmaz.

Geçmişi açmak, tarih seçmek ve grafikle etkileşmek GitHub isteği oluşturmaz. Elle başlatılan kontroller mevcut önbelleği kullanır. Yenilenmekte olan eski yanıtlar yeni kayıt oluşturmaz. Kota veya kimlik hatasında toplu kontrol durur.

Yerel üretim derlemesiyle Playwright senaryolarını çalıştırmak için önce `npx playwright install chromium`, ardından `npm run test:e2e` kullanılabilir. Kurulu Edge ile çalıştırmak için PowerShell’de `$env:PLAYWRIGHT_CHANNEL = 'msedge'` seçilebilir. Testler ayrı tarayıcı oturumlarında kontrollü API yanıtlarıyla çalışır.

## Görsel dil

Renkler ve ortak denetimler `src/app/globals.css` içinde, gezinme ve arama `shell.css` içinde, genel bakış ve repo listeleri `report.css` içinde tanımlanır. Diğer ekranlar `views.css` ile `ui/ReportParts.tsx` içindeki ortak sayaç, çubuk ve seçim bileşenlerini kullanır. İlk açılışta açık tema kullanılır. Kaydedilmiş tema ve dil tercihleri önceliklidir. Başlıklar Plus Jakarta Sans, arayüz Inter kullanır. İki yazı tipi de yerel paketten yüklenir.

İçerik genişliği en çok 1180 pikseldir. 940 piksel ve altında üst menü ikinci satıra geçer. 800 piksel ve altında genel bakış grafikleri alt alta gelir. 600 piksel ve altında repo satırı iki satıra bölünür. Mobil sağlık görünümünde her proje için kontrol adları sonuçların yanında yazılır.

## Çizim

`public/sunset.webp` yerleşik Imagegen ile üretildi. Kedi simgesi ve örnek avatar projeye özgü SVG dosyalarıdır.

<details>
<summary>Görsel üretim istemi</summary>

Make a beautiful authentic 16-bit pixel art panoramic illustration for a developer tool's banner. Very wide landscape 3:1 aspect ratio, edge-to-edge artwork. A cozy charcoal black kitten with tiny peach blush, big luminous white glint eyes, a coral red collar and long curled-up tail, sitting on a grassy wildflower-covered bluff in front of an open lavender laptop, looking down to its left at the screen as if coding. A single little coral pixel heart floats above its head. The kitten is at 74% across from left, laptop just to its left angled three-quarter back view, with a tiny white pixel heart sticker. Kitten is the distinct focal point, ears at 26% from the top and paws at 85%, entirely visible within the middle 70% vertically. Behind it a spectacular peach apricot sky, sun low at 46% across, luminous pale cream pixel clouds streaked with pink, distant birds, layered coral-pink and lavender mountains, a winding river reflecting sunset, a distant tiny city in the valley. Rich clusters of pink cherry blossoms frame upper right, individual petals in the breeze, grasses and delicate pink and cream flowers at lower right. The leftmost quarter should be very light, airy pale peach sky and misty distant mountains. Strong depth by atmospheric perspective. Distinct, deliberately placed square pixels like a beautiful handmade retro video game, restrained clustered pixel shading, crisp silhouettes, high-end art direction. Pastel, bright, optimistic spring. No writing, text, border, logo or UI.

</details>
