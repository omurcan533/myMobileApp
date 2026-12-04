# Hesap beklerken tamamlanan mağaza hazırlıkları

4 Aralık 2026. Bu belge güncel durumu gösterir; eski kontrol listesindeki tarihli kayıtlar geçmiş testlerdir.

## Hazır

- Türkçe/İngilizce mağaza metinleri `store-metadata.json` içinde; karakter sınırları otomatik kontrol ediliyor.
- Opak 1024×1024 iOS ikonu ve Android ikon varlıkları boyut/PNG/şeffaflık kontrolünden geçiyor.
- Destek, gizlilik ve web hesap silme sayfalarının erişilebilirliği kontrol edildi. Kullanıcının onayladığı yeni destek adresi `yilmazomurcan4125@gmail.com` uygulama, public sayfalar ve mağaza metinlerine işlendi. Posta kutusuna test mesajı gönderilmedi.
- Geliştirme, dahili önizleme, iOS simülatör ve mağaza derlemeleri ayrı profiller. Production mağaza dağıtımı, production ortamı ve otomatik build numarası kullanıyor.
- Bulut derlemesi sonrasında backend adresi/istemci anahtarı denetleniyor; eksik/örnek değerlerle veya sunucu anahtarıyla uygulama paketlenmesi engelleniyor. Anahtar değerleri kontrol çıktısına yazılmıyor.
- Web ses motoru korunarak iOS/Android için 28 yerel efekt eklendi. Efektler mevcut sentezleyiciden üretildi; harici lisanslı ses veya indirme yok. Mikrofon/kayıt ve arka plan sesi kapalı. Sessize alma bekleyen sesi iptal eder; arka planda oynatıcılar serbest bırakılır.
- `device-qa.tr.md` fiziksel cihaz test planı ve aşağıdaki inceleme yönergesi hazır.

## Hesap gelince uygulanacak sıra

1. Yayıncı hesabı ve yetkileri belli olsun. Mevcut bundle ID `com.omurcan533.ucubeatolyesi`; bu kimliğin yayıncı hesabında kullanılabilirliğini doğrula.
2. Kendi/kararlaştırılan Expo hesabında projeyi bağla. `owner`, `extra.eas.projectId`, Apple Team ID veya App Store ID uydurulmadı.
3. Expo projesinin preview ve production ortamlarına gerçek istemci backend adresi ve publishable/anon anahtarı ekle. Sunucu anahtarı kullanma. Pong servisi kullanılacaksa `wss://…/pong` adresini ekle.
4. `npm run store:check -- --online`; ardından ilgili ortamda `npm run store:check -- --native` çalıştır.
5. TestFlight için `npx eas-cli@latest build --platform ios --profile production`; sonra doğru App Store kaydına `npx eas-cli@latest submit --platform ios --profile production`. Hesaba giriş/imzalama ve yükleme bu çalışma sırasında yapılmadı.
6. TestFlight üzerinde iki gerçek cihazla `device-qa.tr.md` listesini tamamla; native ekran görüntülerini çek. Simulator derlemesi mağazaya gönderilmez.

## Karar / doğrulama bekleyenler

- **Hedef kitle kararı:** kullanıcı 4 Aralık'ta ilk sürüm için **13 yaş ve üzerini** seçti. Bu ürün hedefidir; mağazanın içerik/yaş anketinden çıkacak sonuç değildir. Uygulamada yaş doğrulama veya 13 yaş altı erişim engeli eklendiği iddia edilmez.
- Açık odalar, serbest mesajlar ve isteğe bağlı kişisel sorular içerik/veri beyanlarında açıkça belirtilmeli. Kids kategorisi seçilmedi. Ülkeye göre çocuk tanımı ve hizmet yükümlülükleri ayrıca değerlendirilir; tek başına 13+ hedef beyanı bütün çocuk politikalarını ortadan kaldırmaz.
- Yayıncının hukuki bilgileri ve yeni destek posta kutusunun erişilebilirliğinin sahibi tarafından doğrulanması.
- Moderasyonun sorumlusu, düzenli kuyruk incelemesi ve sağlayıcı log/yedek saklama ayarları.
- App Privacy, içerik/yaş anketi, şifreleme beyanı, yayın ülkeleri ve varsa ticari durum. Formlar doldurulmadı; gerçek native SDK/paket ve hizmetlerle eşleştirilecek.
- Son native binary, fiziksel iPhone/Android/iPad QA, ekran görüntüleri. Windows üzerinde yapılan iOS JS/asset exportu imzalı IPA veya Xcode derlemesi değildir; yalnızca paketleme kontrolüdür. Kontrolde örnek backend değerleri kullanılmıştır; bu paket dağıtılmaz.

## İnceleme ekibine İngilizce yönerge taslağı

Ucube Atölyesi is an online team party game. It uses anonymous authentication; no email/password sign-up or paid account is required. An internet connection and two devices/players are needed to review a complete normal match.

1. On the first device, choose a nickname/avatar, accept the community rules and create a room.
2. On a second device, join the same room with its code. Choose a different nickname.
3. The host can select Custom mode and choose a short set of games. Both players complete readiness on the preparation screens. Play through the games, creature-building and results stages.
4. Interface language is selectable in Profile. The host chooses the shared room/question language. Player-authored text is not translated. Optional personal questions may remain disabled; use invented sample answers if testing them.
5. Safety/report/block controls are in the room/game overflow menu. Blocked-player management, support and privacy are in Profile. Profile → Privacy and data includes account deletion and a private code for deletion from the public deletion webpage. Deletion is irreversible; use a temporary review account.
6. Lobby test bots are not human players and do not automatically play live controls such as Pong. They are not a substitute for the second device when reviewing the complete game.

This note must be verified against the final TestFlight candidate and the final audience-specific feature set before submission. A review contact person and reachable contact details are still required in App Store Connect.

## Resmi kaynaklar

- Expo derleme profilleri: https://docs.expo.dev/build/eas-json/
- Expo ortamlar: https://docs.expo.dev/eas/environment-variables/
- Apple inceleme / çocuk kategorisi: https://developer.apple.com/app-store/review/guidelines/
- Google Families: https://support.google.com/googleplay/android-developer/answer/9893335
- Apple ekran görüntüleri: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/
