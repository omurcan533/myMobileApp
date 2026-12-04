# Mağaza öncesi gerçek cihaz testi

4 Aralık 2026. Son imzalı aday üzerinde doldurulur. Web testlerinin geçmesi bu listeyi tamamlamaz. Gerçek oyuncu verilerini silme veya bildirme; iki ayrı geçici test hesabı kullan.

Sürüm / build: henüz yok · iPhone/iOS: bekliyor · ikinci cihaz/OS: bekliyor · test tarihi: bekliyor

| Test | Beklenen sonuç | Durum |
| --- | --- | --- |
| Temiz kurulum ve yeniden açma | Açılış görseli, fontlar ve profil sorunsuz; gereksiz izin isteği yok | Bekliyor |
| TR/EN dil tercihi | Arayüz değişir ve yeniden açılınca korunur; oyuncu metinleri çevrilmez | Bekliyor |
| Oda kur / kodla ve açık odadan katıl | İki cihaz aynı odayı ve oyuncuları görür | Bekliyor |
| Özel oyun seçimi | Kilitleyince alan kapanır, seçim onayı görünür | Bekliyor |
| Hazırlık ve 3–2–1 | Herkes hazır olmadan başlamaz; soru süresi geri sayım bitmeden azalmaz | Bekliyor |
| Tüm açık oyunlar | Pong, Halat, Survivor, Çizgi Birleştirme, Sayı Tahmin ve seçili soru türleri tamamlanabilir | Bekliyor |
| Sayı Tahmin | Klavye/tuşlar taşmaz; sonuç ayrıntısında gerçek cevap süreleri görünür | Bekliyor |
| Sonuçlar | Kazanan, beraberlik, tamamlayamama, süre ve isimler doğru; inceleme alanında aktif oyun kontrolü yok | Bekliyor |
| Arka plan ve internet kesintisi | Dönüşte odaya bağlanır; çift cevap/çift puan oluşmaz; devam bilgisi anlaşılır | Bekliyor |
| Ses ve sessize alma | Native oyun efektleri duyulur; uygulama sessize alma, iPhone sessiz anahtarı ve arka plana geçiş sesi durdurur | Bekliyor — native ses entegrasyonu eklendi; gerçek cihazda dinlenmeli |
| Güvenlik menüsü | Üç noktadan açılır; oyun kontrolünü sürekli örtmez | Bekliyor |
| Bildir / engelle / kaldır | Onay/hata doğru; engellenenle tekrar katılım engellenir; profil listesi çalışır | Bekliyor |
| Hesap silme ve web kodu | İptal veriyi korur; başarı sonrası oturum/profil temizlenir; kod yeniden kullanılamaz | Bekliyor |
| Tasarım, oylama ve rövanş | Parçalar, isim, oy, puan ve sonraki oyun doğru | Bekliyor |
| Küçük iPhone ve iPad | Güvenli alan, klavye, uzun isimler ve butonlar taşmaz; iPad desteği halen açık | Bekliyor |

Hata kaydı: cihaz + işletim sistemi + build + tekrar adımları + beklenen/gerçek sonuç. Ekran görüntülerindeki diğer kişilerin bilgilerini gizle. Parola, oturum veya silme kodu ekleme.

Mağaza ekran görüntüleri: bu testler geçince son native adaydan TR/EN ana ekran, lobi, gerçek oyun, yaratık tasarımı ve sonuçlar çekilir. Web QA veya yapay tasarım görselleri native mağaza ekranı olarak yüklenmez. iPad desteği açık olduğu için iPad görüntüleri de hazırlanır.
