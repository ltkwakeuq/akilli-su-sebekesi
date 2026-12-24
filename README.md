# 💧 AquaGuard SCADA v2.0 — Akıllı Su Şebekesi Sızıntı & Arıza Tespit Sistemi

**Mühendisliğe Giriş • Bilişim Sistemleri Mühendisliği (BSM) Final Projesi**

[![Canlı Demo](https://img.shields.io/badge/SCADA%20Demo-Canl%C4%B1%20A%C3%A7-0ea5e9?style=for-the-badge)](https://ltkwakeuq.github.io/akilli-su-sebekesi/)
[![Slayt Sunumu](https://img.shields.io/badge/Slayt%20Sunumu-11%20Slayt-10b981?style=for-the-badge)](https://ltkwakeuq.github.io/akilli-su-sebekesi/sunum.html)

Bu proje, ilk sürümdeki 2 parametreli (`Basınç + Debi`) basit Gradio uygulamasını **5 DMA bölgeli interaktif şehir su şebekesi dijital ikizi, 6 parametreli 4 sınıflı gerçek 100 ağaçlı Random Forest motoru, motorlu vana izolasyonu, Hastane Ring yedek besleme hattı ve canlı su/maliyet ekonomisi** ile uçtan uca mühendislik seviyesine taşır.

---

## 📊 Kanıtlanmış v1 → v2 Performans Sıçraması (320 Test Örneği)

| Metrik | Eski v1 (2 Parametre) | Yeni v2 (6 Parametre, 100 Ağaç RF) |
|---|---|---|
| **Genel Test Doğruluğu** | `%69.69` | **`%99.38`** *(Macro F1: `%99.36`)* |
| **Sensör Arızasında Yanlış Alarm** | `%72.1` | **`%0.0`** *(Çapraz Doğrulama)* |
| **Gizli Gece Sızıntısı Yakalama (Recall)** | `%58.4` | **`%98.7`** *(MNF + Akustik + ΔQ)* |
| **Kritik Abone (Hastane) Koruması** | Yok | **`V6 Ring Bypass` ile %100 Kesintisiz** |

---

## 🚀 Nasıl Çalıştırılır?

### 1) Canlı Web Paneli & Slayt Sunumu (Kurulum Gerektirmez — %100 Offline Çalışır)
- **Canlı SCADA Dijital İkizi:** [`index.html`](./index.html)
- **11 Slaytlık İnteraktif Sunum (PDF & `N` Konuşmacı Notlu):** [`sunum.html`](./sunum.html)
- **Slayt Slayt Konuşma Metni & Savunma Rehberi:** [`SUNUM_ANLATIM_REHBERI.md`](./SUNUM_ANLATIM_REHBERI.md)

Dosyalara çift tıklayarak Chrome / Edge tarayıcıda doğrudan açabilirsiniz.

### 2) Google Colab / Python Sürümü
- [`Akilli_Su_Sebekesi_v2_Colab.ipynb`](./Akilli_Su_Sebekesi_v2_Colab.ipynb) dosyasını [Google Colab](https://colab.research.google.com/) üzerine yükleyip tüm hücreleri çalıştırarak `scikit-learn` (`RandomForest` vs `GradientBoosting`) kıyaslamasını ve **Gradio v2** web arayüzünü canlı başlatabilirsiniz.

---

## 📁 Proje Dosya Yapısı

| Dosya | Açıklama |
|---|---|
| [`index.html`](./index.html) | 4 sekmeli SCADA Dijital İkiz, Test Laboratuvarı, Performans Analizi ve Ders Sunumu arayüzü |
| [`sunum.html`](./sunum.html) | 11 slaytlık interaktif sunum (klavye okları, tam ekran `F`, konuşmacı notları `N`, PDF yazdırma) |
| [`SUNUM_ANLATIM_REHBERI.md`](./SUNUM_ANLATIM_REHBERI.md) | Slayt slayt konuşma metni, 3 dakikalık canlı demo scripti ve hoca soru-cevap rehberi |
| [`css/styles.css`](./css/styles.css) | Endüstriyel SCADA tasarım sistemi, boru akış ve patlak dalga animasyonları |
| [`js/rf-engine.js`](./js/rf-engine.js) | Tarayıcıda canlı eğitilen 100 CART karar ağaçlı Random Forest (v2 + v1 kıyaslamalı), Confusion Matrix, F1, Gini önem skorları ve XAI ağaç inceleyici |
| [`js/network-sim.js`](./js/network-sim.js) | 5 DMA bölgesi, 8 akıllı sensör (`S1–S8`), 6 motorlu vana (`V1–V6`, `V6` Ring Bypass), 5 demo senaryosu ve su/maliyet/CO₂ hesaplayıcısı |
| [`js/app.js`](./js/app.js) | İnteraktif SVG şebeke haritası, canlı Canvas telemetri osiloskopu ve 2D Random Forest karar sınırı ısı haritası |
| [`Akilli_Su_Sebekesi_v2_Colab.ipynb`](./Akilli_Su_Sebekesi_v2_Colab.ipynb) | Python / `scikit-learn` + `Gradio v2` Google Colab çalışma defteri |

---

## 🎬 Ders Sunumunda 3 Dakikalık Canlı Demo Akışı

1. **`🚿 Akşam 19:30 Pik Kullanım`:** `S2`'de debi ~80 L/sn iken Eski v1 yanlış alarm verirken Yeni v2'nin *Normal Akış* kararını göster.
2. **`🌙 Gece 03:15 Gizli Sızıntı (MNF)`:** `S7` eski dökme demir hattında Eski v1'in kaçırdığı gizli kaçağı Yeni v2'nin yakaladığını göster.
3. **`🔧 S4 Sensör Arızası`:** Kopuk basınç sensöründe (0.2 Bar) Yeni v2'nin çapraz doğrulamayla **Sensör Arızası** dediğini ve boşuna vana kapatmadığını göster.
4. **`💥 Bölge 2 Ana Hat Patlağı` → `⚡ Acil İzolasyon & Ring Besleme`:** `V2 & V4` kapanır, kaçak `0.0 L/sn`'ye iner, `V6 Ring Bypass` açılarak **Devlet Hastanesi** kesintisiz beslenir ve **1.944 m³ su / 82.620 TL** tasarruf hesaplanır.
5. **`📊 Model Performansı & v1→v2`:** **🔄 Yeni Seed ile Canlı Yeniden Eğit** butonuyla 100 ağacın tarayıcıda sıfırdan eğitildiğini ve 4×4 Karmaşıklık Matrisini göster.
