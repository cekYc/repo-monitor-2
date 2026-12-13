# Repo Monitor 2 · Arayüz

İlk ziyaretçi arama alanını ve etkileşimli örneği aynı ekranda görür. Bir profil açıldığında üstteki çizim küçülür, telefonda yalnızca arama alanı kalır. Böylece her gün dönen kullanıcı daha fazla repo görebilir.

## Gezinme

| Adres | Yapılabilen işlemler |
| --- | --- |
| `/` ve `/?user=<login>` | Profil veya organizasyon arama, özet ve ayrıntılı analiz |
| `/repo/[owner]/[repo]` | Katkıcılar, commit temposu ve geçmişi, diller, sürümler, bakım kontrolleri |
| `/compare?a=...&b=...` | İki geliştiricinin verilerini karşılaştırma, bağlantıyı paylaşma ve PNG indirme |
| `/watch` | Bu tarayıcıda izlenen hesapların ve repoların kayıtlarını karşılaştırma |

`AppFrame` üst menüyü, tema ve dil seçimlerini, hesap menüsünü ve aramayı taşır. `/` ve `Ctrl/⌘ + K` aramayı açar. Kullanıcı adı, organizasyon, `sahip/repo` veya GitHub bağlantısı girilebilir. Repo listesindeki arama yalnızca açık listeyi filtreler.

Hesap menüsünde GitHub girişi, çıkış, kota, kişisel erişim anahtarı ve desteklenen cihazlarda uygulama kurulumu bulunur. İzleme listesi tarayıcıdaki IndexedDB verisini kullanır. Her kontrol bir kayıt oluşturur. Değişiklikler ikinci kontrolden itibaren görünür.

## Analiz

`AnalyzeScreen` önce URL'deki profili, ardından oturum sahibini, ardından son aramayı seçer. İlk ziyaret örneği `sample-analysis.ts` içinden gelir. Kullanıcı adı yanında örnek veri etiketi görünür. Kişisel veriler içerebilen hesap sahibi analizleri ortak tarayıcı önbelleğine yazılmaz. Kota aşımında kullanılabilen eski bir herkese açık analiz varsa tarihi ve yenileme seçeneğiyle gösterilir. Diğer durumda hata açıklaması ve örnek profil görünür.

`Report` sekmeleri ve özetten çıkarılan repoları yönetir. Profil değişince önceki profilin seçimleri sıfırlanır.

- **Genel bakış** toplam repo, commit, yıldız ve fork sayılarını gösterir. Günlük grafikte her reponun yakın geçmişinden en fazla 100 commit kullanılır. Tarih aralığı yalnızca grafiği değiştirir. Eski kayıtlarda gün başına commit adedi yoksa grafik o gün etkin olan repo sayısını gösterir. Dil grafiğini büyüterek tüm dillerin bayt ve yüzde değerleri görülebilir.
- **Repolar ve katkılar** onar satır halinde listelenir. Repo adını seçmek açıklamayı, dil ayrıntılarını, katkı tahminini ve diğer işlemleri açar. Göz düğmesi repoyu genel özetten çıkarır. Liste filtreleri ve sıralama özet hesaplarını etkilemez. PNG için farklı sayfalardaki satırlar birlikte seçilebilir.
- **Aktivite** günlük akışı ve repo bazlı dökümü, katkı haritasını ve zaman çizelgesini içerir. Satır verisi gelmeyen commit’lerde değişiklik tahmin edilmez. Eklenen ve silinen satırlar ayrı yönlerde çizilir.
- **Sağlık** herkese açık repolarda README, lisans, açıklama, CI, güncellik ve açık issue oranını gösterir. Proje sıralamasının efor, sunum, odak ve güncellik puanları ayrı bir tabloda yer alır.
- **İçgörüler** özete dahil edilen repoların ortalamalarını ve tüm projeler arasındaki öne çıkanları gösterir. Hesap sahibi görünürlük analizine de erişebilir.
- **Persona ve araçlar** gerçek profillerde çalışma alışkanlıkları, organizasyon analizi, rozet, uzantı taraması ve önerilere erişim sağlar.

## Görsel dil

Renkler ve ortak denetimler `src/app/globals.css` içinde, gezinme ve arama `shell.css` içinde, grafikler ve listeler `report.css` içinde tanımlanır. İlk açılışta açık tema kullanılır. Kaydedilmiş tema ve dil tercihleri önceliklidir. Başlıklar Plus Jakarta Sans, arayüz Inter kullanır. İki yazı tipi de yerel paketten yüklenir.

İçerik genişliği en çok 1180 pikseldir. 940 piksel ve altında üst menü ikinci satıra geçer. 800 piksel ve altında genel bakış grafikleri alt alta gelir. 600 piksel ve altında repo satırı iki satıra bölünür. Mobil sağlık görünümünde her proje için kontrol adları sonuçların yanında yazılır.

## Çizim

`public/sunset.webp` yerleşik Imagegen ile üretildi. Kedi simgesi ve örnek avatar projeye özgü SVG dosyalarıdır.

<details>
<summary>Görsel üretim istemi</summary>

Make a beautiful authentic 16-bit pixel art panoramic illustration for a developer tool's banner. Very wide landscape 3:1 aspect ratio, edge-to-edge artwork. A cozy charcoal black kitten with tiny peach blush, big luminous white glint eyes, a coral red collar and long curled-up tail, sitting on a grassy wildflower-covered bluff in front of an open lavender laptop, looking down to its left at the screen as if coding. A single little coral pixel heart floats above its head. The kitten is at 74% across from left, laptop just to its left angled three-quarter back view, with a tiny white pixel heart sticker. Kitten is the distinct focal point, ears at 26% from the top and paws at 85%, entirely visible within the middle 70% vertically. Behind it a spectacular peach apricot sky, sun low at 46% across, luminous pale cream pixel clouds streaked with pink, distant birds, layered coral-pink and lavender mountains, a winding river reflecting sunset, a distant tiny city in the valley. Rich clusters of pink cherry blossoms frame upper right, individual petals in the breeze, grasses and delicate pink and cream flowers at lower right. The leftmost quarter should be very light, airy pale peach sky and misty distant mountains. Strong depth by atmospheric perspective. Distinct, deliberately placed square pixels like a beautiful handmade retro video game, restrained clustered pixel shading, crisp silhouettes, high-end art direction. Pastel, bright, optimistic spring. No writing, text, border, logo or UI.

</details>
