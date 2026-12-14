<div align="center">

# Repo Monitor

> 🇹🇷 Bu dosya Türkçe dokümantasyondur. English version → [README.md](README.md)

GitHub kullanıcılarının **kendi yazdığı** repolarını analiz eden, her projede hangi dili ne kadar kullandığını gösteren ve tüm repoların genel dil dağılımını grafiklerle sunan bir web uygulaması. GitHub ile giriş yaparak **private repolarınızı** da analiz edebilirsiniz.

[![Canlı Demo](https://img.shields.io/badge/▶_Canlı_Demo-repom.eraycicek.dev-black?style=for-the-badge&logo=vercel)](https://repom.eraycicek.dev)

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss)
![Recharts](https://img.shields.io/badge/Recharts-2-8884d8)
![License](https://img.shields.io/badge/Lisans-MIT-green)

### Dil Badge'i (Repo Monitor ile oluşturuldu)

![cekYc Languages](https://repom.eraycicek.dev/api/badge/cekYc)

> Kendi badge'inizi ekleyin: `![Languages](https://repom.eraycicek.dev/api/badge/KULLANICI_ADINIZ)`

</div>

---

## Özellikler

### 📌 Takip & İzleme _(yeni)_
- **Zaman makinesi** — İzleme listesinde bir profilin veya reponun kayıtlı tarihini seçerek son kontrolle karşılaştır. Geçmiş takibe başladığın gün başlar ve bu tarayıcıdaki son 60 kontrolle sınırlıdır. Bugün kayıt yoksa “Şimdi kontrol et” ile yenileyebilirsin.
- **İzleme Listesi** — Herhangi bir kullanıcıyı veya repoyu "izle"; liste tarayıcında (IndexedDB) tutulur, hesap gerekmez
- **Değişim Diff'i** — Her kontrol bir snapshot olarak kaydedilir ve bir öncekiyle karşılaştırılır: yeni repolar, yıldız/fork artışı, yeni sürümler, açık issue/PR değişimleri ve dil oranı kaymaları kompakt değişim rozetleri olarak görünür
- **Başlangıç → Değişim** — İlk kontrol başlangıç noktasını kaydeder; sonraki kontroller tam olarak neyin değiştiğini gösterir
- **Sparkline & Geçmiş** — Her öğe için son snapshot'lara dayalı trend çizgisi (öğe başına 60 kayıt saklanır)
- **Tümünü / Tek Tek Kontrol** — Tüm listeyi veya tek bir öğeyi talep üzerine yenile (rate-limit dostu, sıralı)

### 🔬 Derin Repo Analizi _(yeni)_
- **Özel repo sayfası** — `/repo/{owner}/{repo}`, GitHub'ın tek ekranda göstermediği her şeyle
- **Bus Factor** — Tüm commitlerin %50'sinden fazlasını kaç kişinin üstlendiği, düşük/sağlıklı değerlendirmesiyle
- **Katkıcı Dağılımı** — En çok katkı yapanlar, avatar ve katkı barlarıyla
- **Commit Temposu** — Son günlük aktivite + güne göre + saate göre (UTC) commit dağılımı
- **Sürüm Zaman Çizelgesi** — Tarihleriyle son sürümler ve toplam sürüm sayısı
- **Issue / PR Ayrımı** — Gerçek açık-issue ve açık-PR sayıları (PR'lar pagination header'larından sayılır)
- **Proje Sağlığı** — README / CI / Lisans varlığı, arşiv durumu, oluşturma & son commit tarihleri

### Kimlik Doğrulama
- **GitHub OAuth ile Giriş** — GitHub hesabınızla OAuth 2.0 üzerinden oturum açın
- **Özel repolar** — GitHub App ile seçtiğiniz gizli repoların istatistikleri yalnızca `/private` ekranında görünür.
- **Güvenli oturum** — Şifreli HttpOnly çerez, PKCE ve en fazla 8 saatlik oturum. Kişisel erişim anahtarı kabul edilmez.
- **CSRF Koruması** — Her giriş akışında OAuth state parametresi doğrulaması

### Temel Analiz
- **Kullanıcı Profil Kartı** — Avatar, bio, repo sayısı, takipçi, toplam kod boyutu
- **Genel Dil Dağılımı** — Tüm repoların ortalaması (Pie Chart + Bar Chart + Tablo)
- **Repo Bazlı Analiz** — Her repo için dil barı, yüzdelik, boyut, tarih bilgileri
- **Proje koleksiyonları** — Genel bakış → Repolar → Yeni koleksiyon ile birden çok repoyu seç. Satırdaki klasör simgesiyle aynı repoyu farklı koleksiyonlara ekleyebilirsin. Koleksiyonlar yalnızca tabloyu filtreler. Bu tarayıcıda IndexedDB içinde profil bazında saklanır. Örnek veri, herkese açık analiz ve hesap sahibinin görünümü ayrıdır.
- **Private Repo Rozeti** — 🔒 rozeti private repoları listede açıkça işaretler
- **Genişletilebilir Detay** — Repo kartına tıklayınca mini pie chart + tam dil listesi
- **Commit Geçmişi Zaman Çizelgesi** — Repo bazlı dil kullanımı stacked area chart
- **12 İçgörü Metriği** — Baskın dil, ortalama repo boyutu, en aktif repo ve daha fazlası

### Arama & Navigasyon
- **URL ile Paylaşım** — `repom.eraycicek.dev/?user=cekYc` → otomatik analiz
- **Son Aramalar** — Son 8 arama tıklanabilir chip olarak saklanır
- **Sıralama & Filtreleme** — Dile göre filtrele, güncelleme/yıldız/boyut/dil sayısı/isme göre sırala
- **Fork Filtreleme** — Sadece kullanıcının kendisinin yazdığı repolar

### Karşılaştırma & Dışa Aktarma
- **Kullanıcı Karşılaştırması** — İki kullanıcıyı head-to-head metrik barları ve grouped bar chart ile karşılaştırma
- **Profil Kartını PNG İndir** — Profil kartı + grafikler yüksek çözünürlüklü PNG olarak indirilir
- **Repo Kartlarını PNG İndir** — Bir veya birden fazla repo seçip tek görsel olarak dışa aktarma
- **Karşılaştırmayı PNG İndir** — Tam karşılaştırma görünümünü indirme

### Görselleştirme
- **Katkı Haritası** — GitHub tarzı 365 günlük katkı takvimi (token ile GraphQL API'den tam veri, tokensiz ~90 gün)
- **Gömülebilir Badge Oluşturucu** — GitHub README'niz için SVG dil badge'i + Markdown/HTML kopyalama
- **Dil Bazlı Repo Önerileri** — "TypeScript seviyorsun — şu trending repo'lara bak" GitHub Search ile

### Gelişmiş Analitik
- **Repo Sağlık & Güvenlik Skoru** — README, LICENSE, CI/CD, açıklama, güncellik, issue oranı → 0-100 skor, gauge chart
- **Eylem merkezi** — Sağlık sekmesinde kontrolleri çalıştırarak herkese açık, fork olmayan repolardaki eksikleri mevcut puan ağırlıklarına göre sırala. Repo adına veya kontrol türüne göre filtrele ve ilgili GitHub sayfasını aç. Doğrulanamayan sonuçlar ayrı gösterilir.
- **Nerede kalmıştım?** — Son commit’e göre sıralanan projeleri tek tek veya beşerli kontrol et. Her proje için önce açık PR, ardından açık issue, son olarak dal karşılaştırması önerilir. Kurallar doğrudan GitHub verilerini kullanır. Kısmi sonuçlar işaretlenir.
- **Haftalık özet** — Bugün ve önceki altı UTC gününü bir önceki yedi günle karşılaştır. Grafikten bir gün seçerek o gün değişen projeleri gör. Profilin kendi repolarında varsayılan daldaki en yeni 100 commit ve tüm yazarlar kapsanır. İzlenen repolardaki farklar bu dönemin ilk ve son yerel kontrolünden hesaplanır. Özet tarayıcıda çalışır, ek GitHub isteği, e-posta veya zamanlanmış iş gerektirmez.
- **Geliştirici vitrini** — Genel bakış → Vitrin üzerinden en fazla altı proje seç, sırala ve bağlantıyı kopyala. `/p/<kullanıcı>` varsayılan olarak en çok yıldız alan üç projeyi gösterir. Her bağlantı kendi seçimini taşır. GitHub hesabında değişiklik yapılmaz. İstatistikler profilin doğrulanan tüm açık, fork olmayan repolarını kapsar. Görünürlük her açılışta oturumsuz doğrulanır. Örneği `/p` adresinde deneyebilirsin.
- **Geliştirici Personası & Oyunlaştırma** — 6 rozet: 🦉 Gece Kuşu, 🐦 Erken Kalkan, ⚔️ Hafta Sonu Savaşçısı, 🌍 Poliglot, 🔥 Seri Yapıcı, ♻️ Refactor Ustası
- **Özel Uzantı Tarayıcı** — Özel dosya uzantıları tanımlayın ve repoları GitHub Trees API ile tarayın
- **Akıllı Sunucu Cache** — Stale-while-revalidate caching, `X-Cache` header (HIT/STALE/MISS)

### Organizasyon & PWA
- **Organizasyon Analizi** — Herhangi bir GitHub org'un public repolarını analiz
- **PWA Desteği** — Yerel uygulama olarak yükle, service worker ile offline destek
- **Rate Limit Göstergesi** — Canlı API limit geri sayımı, renk kodlu uyarılar

### Kullanıcı Deneyimi
- **Dark / Light Mode** — Tema değiştirme
- **İngilizce / Türkçe (i18n)** — 250+ çeviri anahtarı
- **Gerçek Zamanlı İlerleme** — SSE streaming ile hangi repo analiz ediliyor göstergesi
- **İstemci Tarafı Cache** — Sonuçlar 30 dakika cache'lenir
- **Girişsiz kullanım** — Herkese açık profil analizleri hesap gerektirmez.

## Kurulum

### Gereksinimler

- Node.js 18+
- npm, yarn veya pnpm

### Adımlar

```bash
git clone https://github.com/cekYc/repo-monitor-2.git
cd repo-monitor-2
npm install
```

### Ortam Değişkenleri

Proje kökünde `.env.local` dosyası oluşturun:

```env
# İsteğe bağlı OAuth App. Genel analizlerde yalnızca read:user kabul edilir.
GITHUB_CLIENT_ID=client_id_buraya
GITHUB_CLIENT_SECRET=client_secret_buraya

# Oturum şifreleme anahtarı için en az 32 rastgele bayt kullanın.
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
APP_SESSION_KEY=
GITHUB_APP_ID=
GITHUB_APP_SLUG=
GITHUB_APP_CLIENT_ID=
GITHUB_APP_CLIENT_SECRET=

# Uygulama URL'i
NEXTAUTH_URL=http://localhost:3000
```

[GitHub App](https://github.com/settings/apps) için yalnızca **Metadata → Read-only** iznini seçin. Contents ve tüm yazma izinleri kapalı kalmalı. Webhook gerekmez. Geri dönüş adresi uygulama adresinize `/api/auth/callback` eklenerek oluşturulur. Kurulum sonrası adresi `/private` olarak ayarlayın. Uygulamanın özel anahtarı kullanılmaz.

Yeni sürüm eski oturumları reddeder. Önceki OAuth iznini [GitHub ayarlarından](https://github.com/settings/applications) iptal edebilirsiniz. Eski ortam değişkenlerini güncellerken yeni sürümü tekrar dağıtın.

Herkese açık profil analizi için isteğe bağlı OAuth App kurulumu
1. [github.com/settings/developers](https://github.com/settings/developers) → **New OAuth App**
2. **Authorization callback URL**: `http://localhost:3000/api/auth/callback` (lokal için)
3. **Client ID**'yi kopyalayın, **Client Secret** oluşturun

### Çalıştır

```bash
npm run dev
```

Tarayıcıda [http://localhost:3000](http://localhost:3000) adresine gidin.

## Kullanım

1. Herkese açık analiz için bir GitHub kullanıcı adı girin.
2. Özel repolar için **Özel** sekmesini açın ve GitHub’da repo seçin. Kod boyutu dil baytlarının toplamıdır. Geçmiş commit, dosya ağacı ve README taraması bu ekranda kapalıdır.

## API Endpoint'leri

| Endpoint | Açıklama |
|---|---|
| `GET /api/analyze?username=` | Herkese açık profil analizi |
| `GET /api/private?offset=0` | GitHub App oturumuna ait 20 özel repo ve dil dağılımı. İzinler her istekte kontrol edilir. |
| `GET /api/analyze-stream?username=` | SSE streaming analiz + ilerleme |
| `GET /api/analyze-org?org=` | Organizasyon analizi |
| `GET /api/repo-analysis?owner=&repo=` | Derin tek-repo analizi (katkıcılar, bus factor, commit temposu, sürümler, sağlık) |
| `GET /api/badge/{username}` | SVG dil badge'i (1 saat cache) |
| `GET /api/contributions?username=` | 365 günlük katkı verisi |
| `GET /api/suggestions?languages=` | Trending repo önerileri |
| `GET /api/commit-history?owner=&repo=` | Dil bazlı commit geçmişi |
| `GET /api/health-score?username=` | Repo sağlık & güvenlik skoru |
| `POST /api/resume` | Bir reponun açık PR, issue ve dallarını kontrol eder. JSON gövdesi `owner`, `repo` ve isteğe bağlı `defaultBranch` alanlarını içerir. |
| `GET /api/public-profile?user=` | Herkese açık vitrin verileri. OAuth, kişisel erişim anahtarı ve kayıtlı sahip analizi kullanılmaz. |
| `GET /api/persona?username=` | Geliştirici personası & rozetler |
| `GET /api/scan-extensions?username=&extensions=` | Özel uzantı taraması |
| `GET /api/rate-limit` | GitHub API rate limit durumu |
| `GET /api/auth/signin` | GitHub OAuth'a yönlendir |
| `GET /api/auth/callback` | OAuth callback — session cookie oluşturur |
| `POST /api/auth/signout` | Oturumu kapat |
| `GET /api/auth/session` | Mevcut kullanıcı bilgisi (token gönderilmez) |

## Tech Stack

| Teknoloji | Kullanım |
|---|---|
| [**Next.js 15**](https://nextjs.org/) (App Router) | Framework, SSE streaming, API routes |
| [**TypeScript 5**](https://www.typescriptlang.org/) | Tip güvenliği |
| [**Tailwind CSS 4**](https://tailwindcss.com/) | Utility-first styling |
| [**Recharts**](https://recharts.org/) | Pie chart, bar chart, area chart |
| [**Octokit**](https://github.com/octokit/rest.js) | GitHub REST API |
| [**jose**](https://github.com/panva/jose) | JWT imzalama & doğrulama (edge-runtime uyumlu) |
| [**html-to-image**](https://github.com/bubkoo/html-to-image) | PNG dışa aktarma |

## Geliştirici

[**@cekYc**](https://github.com/cekYc) tarafından geliştirilmiştir.

## Lisans

MIT
