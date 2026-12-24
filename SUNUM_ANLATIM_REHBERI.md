# 🎤 AquaGuard SCADA v2.0 — Slayt Slayt Sunum Anlatım & Savunma Rehberi

Bu rehber, [`sunum.html`](./sunum.html) (11 slayt) + [`index.html`](./index.html) (canlı SCADA demo) ile **toplam 7–8 dakikalık** (5 dk slayt + 3 dk canlı demo) akıcı ve yüksek not getiren bir final sunumu yapman için hazırlandı.

> 💡 **Pro İpucu:** `sunum.html` açıkken klavyeden **`N`** tuşuna basarsan altta **Konuşmacı Notları** açılır; prova yaparken her slaytın kendi notunu anında görebilirsin. Sunumdan önce **`🖨️ PDF Kaydet`** butonuna basıp **Hedef: PDF olarak kaydet (Yatay / Landscape)** seçerek slaytları tek tıkla PDF çıktısına da dönüştürebilirsin!

---

## 🎯 Altın Kural: Sunum Nasıl Akmalı?
1. **Slayttan okuma, hikâye anlat:** *"İlk sürümde şunu yapmıştık → gerçek hayatta şu 3 yerde tıkandığını gördük → v2'de şu mühendislik çözümleriyle %69'dan %99.38'e çıkardık → şimdi canlı gösteriyorum!"* akışı jürinin en sevdiği mühendislik anlatımıdır.
2. **Sayıları vurgula:** `%69.69 → %99.38`, `%72.1 → %0.0 sensör yanlış alarmı`, `1.944 m³ / 82.620 TL tasarruf` ve `Hastane %100 kesintisiz (Ring Hattı)`.

---

## 📑 Slayt Slayt Ne Söyleyeceksin? (~5 Dakika)

### Slayt 1 — Kapak (0:25)
> *"Merhaba hocam, merhaba arkadaşlar. Daha önce ilk prototipini geliştirdiğimiz Akıllı Su Şebekesi Sızıntı Tespiti projemizi, gerçek belediye mühendisliği problemlerini çözecek şekilde **AquaGuard SCADA v2.0 Dijital İkiz** sistemine dönüştürdük. Bugün önce eski sürümün hangi noktalarda yetersiz kaldığını, ardından 6 parametreli yapay zeka mimarimizi ve son olarak canlı şehir şebekesi simülasyonumuzu göstereceğim."*

### Slayt 2 — Problem Tanımı & Eski v1'in 3 Kör Noktası (0:40)
> *"Şehir su şebekelerinde yer altı kaçakları haftalarca fark edilmiyor ve temiz suyun %30 ila %40'ı boşa akıyor. İlk sürümümüzde sadece **Basınç ve Debi**'ye bakan bir model kurmuştuk; ancak gerçek şebeke verisi sabit değil. 3 büyük kör nokta fark ettik:
> 1. **Akşam 19:30'da** herkes evde su kullanınca debi fırlıyor, eski model bunu patlak sanıp yanlış alarm veriyor.
> 2. **Gece 03:15'te** küçük bir boru kaçağı toplam debiyi 31 L/sn'ye çıkarıyor; gündüz normaline benzediği için eski model bunu kaçırıyor.
> 3. Bir **basınç sensörü koparsa** 0.2 Bar raporluyor; sistem bunu patlak sanıp mahallenin suyunu boşuna kesebilir."*

### Slayt 3 — v1 → v2 Mühendislik Evrimi (0:40)
> *"Bu 3 sorunu çözmek için projeyi baştan sona v2'ye yükselttik. Sensör girdisini 2'den **6'ya**, tahmin sınıfını 2'den **4'e** çıkardık. Basit Gradio arayüzü yerine 5 bölgeli canlı bir SCADA dijital ikizi kurduk ve sadece uyarı vermekle kalmayıp **motorlu vana kapatma + Hastane Ring yedek hattı** ile aktif müdahale ekledik."*

### Slayt 4 — 5 Katmanlı Sistem Mimarisi (0:45)
> *"Sistemimiz gerçek belediye SCADA standartlarına uygun 5 katmandan oluşuyor: Sahada basınç, ultrasonik debi ve boru üstü akustik sensörler var. Yer altı rögarlarından LoRaWAN/NB-IoT ile düşük güçte veri geliyor. 3. katmanda üst ve alt sensör arasındaki kütle farkı (ΔQ) hesaplanıyor. 4. katmanda 100 karar ağaçlı Random Forest 1 milisaniyeden hızlı teşhis koyuyor. Son katmanda ise SCADA haritası üzerinden vana kontrolü yapılıyor."*

### Slayt 5 — 6 Fiziksel Özellik & 4 Sınıf (0:45)
> *"Modeli rastgele sayılarla değil, hidrolik fizikle eğittik. Özellikle 3 yeni parametre oyunu değiştirdi: **Akustik sensör** boru kaçağının tıslama sesini duyuyor, **Günün Saati** gece minimum debisiyle akşam pikini ayırıyor, **Kütle Farkı (ΔQ)** ise üst sensörden girip alt sensöre ulaşmayan kayıp suyu ölçüyor. Böylece Normal, Gizli Sızıntı, Boru Patlağı ve **Sensör Arızası** sınıflarını net ayırıyoruz."*

### Slayt 6 — Neden 100 Ağaçlı Random Forest? (XAI) (0:40)
> *"Burada 'Neden Derin Öğrenme değil de Random Forest?' sorusu önemli. 6 sayısal sensörlü tablosal veride Random Forest aşırı öğrenmeye çok dirençli, pahalı GPU istemeden ucuz bir saha cihazında bile 1 ms altında çalışıyor ve en önemlisi **Açıklanabilir Yapay Zeka (XAI)** sunuyor — yani operatöre '100 ağacın 96'sı şu sebeple bu kararı verdi' diyebiliyor."*

### Slayt 7 — Gerçek Test Sonuçları: v1 vs v2 (0:45)
> *"İki modeli aynı 320 bağımsız test örneğinde yarıştırdık. Eski 2 parametreli v1 modeli bu karma koşullarda **%69.69** doğrulukta kalıp sensör arızalarının **%72'sinde yanlış alarm** üretirken; yeni v2 modelimiz **%99.38** doğruluğa ulaştı, sensör yanlış alarmını **%0'a** indirdi ve gece gizli sızıntılarını **%98.7** oranında yakaladı."*

### Slayt 8 — Dijital İkiz & Hastane Ring Yedekleme (0:45)
> *"Arızayı yakalamak yetmez, müdahale ederken şehri susuz bırakmamak gerekir. Dijital ikizimizde 5 DMA bölgesi ve 10.780 abone var. **Devlet Hastanesi (DMA-3)** kritik abone olduğu için ona **V6 Ring Bypass** hattı tasarladık. Organize Sanayi'de patlak çıktığında V2 ve V4 kapanıp su kaybı sıfırlanır, aynı anda V6 açılarak Hastane Şehir Merkezi üzerinden kesintisiz beslenir."*

### Slayt 9 — Ekonomik Etki & Donanım Maliyeti (0:40)
> *"Rakamlarla bakarsak: saniyede 45 litre kaçıran tek bir ana hat patlağını 12 saat erken kesmek bile **1.944 m³ su** ve **82.620 TL** belediye maliyeti kurtarıyor — bu **4.320 hanenin** 1 günlük suyuna ve **530 kg önlenen CO₂** emisyonuna denk. Üniversitede ESP32'li masaüstü prototipi ~3.500 TL'ye kurulabiliyor; belediye ölçeğindeki sistem ise tek bir arızada kendini amorti ediyor."*

### Slayt 10 — Canlı Demoya Geçiş (0:15)
> *"Şimdi slayttaki mavi butona basıp tüm bunların canlı nasıl çalıştığını 3 dakikada birlikte görelim!"*

---

## 🎬 3 Dakikalık Canlı SCADA Demo Scripti (`index.html`)

Slayt 10'daki **`🚀 Canlı AquaGuard SCADA v2.0 Uygulamasını Aç`** butonuna tıkla ve sırayla şu 5 adımı yap:

1. **Adım 1 — Akşam Pik Yanlış Alarm Testi (0:30):**
   - Üstten **`🚿 Yanlış Alarm Testi • Akşam 19:30 Pik Kullanım`** butonuna bas.
   - Sağdaki **v1 vs v2 Kıyas Kutusu**'nu işaret et: *"Hocam bakın saat 19:30, debi 80 L/sn. Eski v1 burada %100 TEHLİKE diyip yanlış alarm çalıyor; yeni v2 ise akustik normal ve ΔQ sıfır olduğu için %96 güvenle Normal Akış diyor."*

2. **Adım 2 — Gece 03:15 Gizli Sızıntı (0:30):**
   - **`🌙 Gizli Kaçak • Gece 03:15 Gizli Sızıntı (MNF)`** butonuna bas.
   - Haritada `S7`'nin sarıya dönüp dalga yaydığını göster: *"Gece 3'te 38 yıllık eski hatta sızıntı var. Eski v1 bunu %85 Normal sanıp kaçırıyor; yeni v2 %100 Gizli Sızıntı yakalıyor."*

3. **Adım 3 — Sensör Arızasında Kesinti Engelleme (0:30):**
   - **`🔧 Sensör Arızası • S4 Sensör Arızası`** butonuna bas.
   - Haritada `S4`'ün mor rengini göster: *"S4 basınç sensörü koptu ve 0.2 Bar yolluyor. Eski v1 patlak alarmı verirken v2 çapraz doğrulamayla Sensör Arızası diyor ve boşuna vana kapatmıyor."*

4. **Adım 4 — Büyük Final: OSB Patlağı & Hastane Ring Kurtarma (0:50):**
   - **`💥 Kritik Patlak • Bölge 2 Ana Hat Patlağı`** butonuna bas.
   - 3–4 saniye bekle (üstteki **Anlık Kaçak Debisi ~45 L/sn** ve **Maddi Zarar TL** sayacının yükseldiğini herkes görsün!).
   - Sonra kırmızı **`⚡ Acil İzolasyon & Ring Besleme`** butonuna tıkla!
   - Göster: *"Bakın `V2` ve `V4` kapandı, kaçak **0.0 L/sn**'ye düştü; üstteki mavi **V6 Ring Hattı** devreye girdi, **Devlet Hastanesi kesintisiz besleniyor** ve üst KPI'da **1.944 m³ su / 82.620 TL tasarruf** hemen hesaplandı!"*

5. **Adım 5 — Gerçek Yapay Zeka Kanıtı (0:40):**
   - **`🧪 Yapay Zeka Test Lab (v2)`** sekmesine geç, alttaki **2D Karar Sınırı** haritasında bir slider'ı oynatıp beyaz artının canlı hareketini göster.
   - Son olarak **`📊 Model Performansı & v1→v2`** sekmesine geçip **`🔄 Yeni Seed ile Canlı Yeniden Eğit`** butonuna bas: *"Hocam bu rakamlar sabit yazılı değil; şu an tarayıcıda 100 ağaç sıfırdan yeniden eğitildi, 4×4 Karmaşıklık Matrisi ve ağaç kuralları canlı güncellendi."*

*(Sonra Slayt 11'e dönüp teşekkür ederek bitir!)*

---

## 🛡️ Hocanın En Muhtemel 5 Sorusu & Kısa Hazır Cevaplar

| Hoca Ne Sorar? | 15 Saniyelik Net Cevap |
|---|---|
| **Gerçek belediye verisi nereden geldi?** | Belediye SCADA verileri güvenlik nedeniyle halka açık değil; biz hidrolik mühendislik formülleriyle (24s tüketim eğrisi, Hazen-Williams sürtünme düşüşü, orifis kaçak fiziği, Gaussian sensör gürültüsü) 1.600 örneklik fizik-tabanlı veri ürettik. Gerçek CSV/SQL veri bağlandığında tek satır değişmeden yeniden eğitilir. |
| **Tarayıcıdaki yapay zeka gerçekten mi çalışıyor yoksa if-else mi?** | Gerçekten çalışıyor hocam — `js/rf-engine.js` içinde sıfırdan bootstrap örneklemeli 100 CART karar ağacı yazdık, %80/%20 eğitim-test ayrımı yapıyor; Performans sekmesinde "Yeniden Eğit"e basınca yeni seed ile canlı eğitilip 100 ağacın bölünme kurallarını tek tek gösteriyor. Ayrıca aynı modelin Python `scikit-learn` Colab defteri de repoda var. |
| **İnternet kesilirse sahadaki vanalar ne yapar?** | Saha RTU/ESP32 cihazı yerel tamponda (edge buffer) veriyi saklar; internet gelince MQTT ile aktarır. Kritik aşırı basınç çöküşünde ise yerel güvenlik eşiğiyle kendi koruma moduna geçer. |
| **Neden 100 ağaç seçtiniz, 10 veya 1000 değil?** | 10 ağaçta varyans yüksek olup gürültülü sensörlerde karar titrer; 100 ağaçta doğruluk doyuma (%99+) ulaşıyor ve tahmin süresi hâlâ 1 milisaniyenin altında kalıyor. |
| **Hastane dışında başka kritik abone eklenebilir mi?** | Evet, topoloji tamamen veri güdümlü (`INITIAL_SENSORS`, `INITIAL_VALVES`, `DMAS`); yeni bir itfaiye/okul bölgesi ve ring vanası yalnızca JSON yapılandırmasına eklenerek ölçeklenebilir. |
