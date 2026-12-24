/**
 * AquaGuard SCADA v2.0 — Hidrolik Şehir Su Şebekesi & Dijital İkiz Simülatörü
 *
 * - 5 DMA Bölgesi, 8 IoT Akıllı Sensör (S1..S8), 6 Motorlu Akıllı Vana (V1..V6 - V6 Ring Bypass)
 * - Her saniye hidrolik fizik (diurnal tüketim, sürtünme kaybı, patlak basınç çöküşü,
 *   vana izolasyonu ve ring bypass akış yönlendirmesi) hesaplar.
 * - Her sensörü gerçek 100 ağaçlı Random Forest (v2 + v1) ile sınıflandırır.
 * - Kayıp su (L/sn, m³), maddi zarar (TL), pompa enerjisi (kWh), CO₂ (kg) ve
 *   kurtarılan hane eşdeğerini anlık izler.
 */

(function (global) {
  'use strict';

  // Ekonomik ve çevresel sabitler (2026 Belediye Su + Terfi Enerjisi Ortalaması)
  const ECONOMICS = {
    waterCostPerM3: 42.5,        // TL / m³ (arıtma + terfi + şebeke işletme maliyeti)
    energyKwhPerM3: 0.62,        // kWh / m³ (pompa terfi enerjisi)
    co2KgPerKwh: 0.44,           // kg CO₂ / kWh (elektrik şebekesi emisyon faktörü)
    householdDailyM3: 0.45       // 1 hanenin günlük ortalama su tüketimi (~450 Litre)
  };

  // DMA Bölge Tanımları (SVG 920x520 koordinatları)
  const DMAS = [
    {
      id: 'DMA-1',
      name: 'Şehir Merkezi (Konut)',
      subscribers: 4200,
      critical: false,
      x: 345, y: 50, w: 210, h: 130,
      color: '#0ea5e9'
    },
    {
      id: 'DMA-2',
      name: 'Organize Sanayi (OSB)',
      subscribers: 380,
      critical: false,
      x: 345, y: 205, w: 360, h: 120,
      color: '#38bdf8'
    },
    {
      id: 'DMA-3',
      name: 'Devlet Hastanesi & Kampüs',
      subscribers: 1850,
      critical: true,
      x: 702, y: 50, w: 238, h: 155,
      color: '#10b981'
    },
    {
      id: 'DMA-4',
      name: 'Yeni Mahalle (Eski Hat)',
      subscribers: 2900,
      critical: false,
      x: 345, y: 348, w: 385, h: 132,
      color: '#f59e0b'
    },
    {
      id: 'DMA-5',
      name: 'Çamtepe (Yüksek Kot)',
      subscribers: 1450,
      critical: false,
      x: 745, y: 270, w: 195, h: 210,
      color: '#8b5cf6'
    }
  ];

  // 8 Akıllı IoT Sensör Düğümü
  const INITIAL_SENSORS = [
    {
      id: 'S1', name: 'Ana İsale Giriş', dma: 'ANA HAT', zoneLabel: 'Terfi Çıkışı',
      x: 215, y: 265, baseFlow: 54, elevationDrop: 0.0, pipeAge: 11, material: 'Çelik (DN600)'
    },
    {
      id: 'S2', name: 'Merkez Dağıtım', dma: 'DMA-1', zoneLabel: 'Şehir Merkezi',
      x: 450, y: 125, baseFlow: 52, elevationDrop: 0.15, pipeAge: 16, material: 'HDPE (DN300)'
    },
    {
      id: 'S3', name: 'OSB Ana Giriş', dma: 'DMA-2', zoneLabel: 'Organize Sanayi',
      x: 430, y: 265, baseFlow: 56, elevationDrop: 0.10, pipeAge: 28, material: 'Dökme Demir (DN400)'
    },
    {
      id: 'S4', name: 'Yeni Mah. Giriş', dma: 'DMA-4', zoneLabel: 'Yeni Mahalle',
      x: 430, y: 415, baseFlow: 46, elevationDrop: 0.20, pipeAge: 34, material: 'Dökme Demir (DN250)'
    },
    {
      id: 'S5', name: 'OSB–Hastane İsale', dma: 'DMA-2', zoneLabel: 'Ara İsale Hattı',
      x: 625, y: 265, baseFlow: 48, elevationDrop: 0.18, pipeAge: 25, material: 'Çelik (DN300)'
    },
    {
      id: 'S6', name: 'Hastane & Kampüs', dma: 'DMA-3', zoneLabel: 'Kritik Abone',
      x: 800, y: 125, baseFlow: 47, elevationDrop: 0.22, pipeAge: 12, material: 'HDPE (DN250)'
    },
    {
      id: 'S7', name: 'Eski Hat Alt Uç', dma: 'DMA-4', zoneLabel: 'Yeni Mahalle Alt',
      x: 645, y: 415, baseFlow: 44, elevationDrop: 0.28, pipeAge: 38, material: 'Asbestli/Dökme (DN200)'
    },
    {
      id: 'S8', name: 'Çamtepe Yüksek Kot', dma: 'DMA-5', zoneLabel: 'Yüksek Kot',
      x: 820, y: 375, baseFlow: 40, elevationDrop: 0.45, pipeAge: 24, material: 'PVC (DN200)'
    }
  ];

  // 6 Motorlu Akıllı Vana
  const INITIAL_VALVES = [
    { id: 'V1', name: 'Merkez Giriş Vanası', x: 315, y: 178, open: true, isRing: false, targetDma: 'DMA-1' },
    { id: 'V2', name: 'OSB Ana İzolasyon Vanası', x: 325, y: 265, open: true, isRing: false, targetDma: 'DMA-2' },
    { id: 'V3', name: 'Yeni Mahalle Vanası', x: 315, y: 352, open: true, isRing: false, targetDma: 'DMA-4' },
    { id: 'V4', name: 'OSB → Hastane Ara Vanası', x: 530, y: 265, open: true, isRing: false, targetDma: 'DMA-3' },
    { id: 'V5', name: 'Çamtepe Hat Vanası', x: 740, y: 395, open: true, isRing: false, targetDma: 'DMA-5' },
    { id: 'V6', name: 'Ring Yedek Bypass (Hastane)', x: 625, y: 125, open: false, isRing: true, targetDma: 'DMA-3' }
  ];

  // Boru Hatları (SVG yolları ve hangi vanaya/sensöre bağlı oldukları)
  const PIPES = [
    { id: 'P0', from: { x: 105, y: 265 }, to: { x: 215, y: 265 }, valve: null, sensor: 'S1', main: true },
    // Ana dağıtım ayrımı -> DMA-1
    { id: 'P1', path: 'M 215 265 L 270 265 L 315 178 L 365 125 L 450 125', valve: 'V1', sensor: 'S2' },
    // Ana dağıtım -> DMA-2 (S3)
    { id: 'P2', path: 'M 215 265 L 430 265', valve: 'V2', sensor: 'S3', main: true },
    // Ana dağıtım -> DMA-4 (S4)
    { id: 'P3', path: 'M 215 265 L 270 265 L 315 352 L 365 415 L 430 415', valve: 'V3', sensor: 'S4' },
    // DMA-2 içi S3 -> S5 (V4 kontrollü)
    { id: 'P4', path: 'M 430 265 L 625 265', valve: 'V4', sensor: 'S5' },
    // S5 -> S6 (Hastane normal besleme)
    { id: 'P5', path: 'M 625 265 L 700 265 L 750 175 L 800 125', valve: 'V4', sensor: 'S6', hospitalNormal: true },
    // RİNG YEDEK HATTI: S2 -> V6 -> S6 (Hastane Acil Yedek Besleme)
    { id: 'P6', path: 'M 450 125 L 800 125', valve: 'V6', sensor: 'S6', isRing: true },
    // DMA-4 içi S4 -> S7
    { id: 'P7', path: 'M 430 415 L 645 415', valve: 'V3', sensor: 'S7' },
    // S7 -> S8 (V5 kontrollü)
    { id: 'P8', path: 'M 645 415 L 740 395 L 820 375', valve: 'V5', sensor: 'S8' }
  ];

  // 5 Tek-Tık Ders Sunumu Demo Senaryosu
  const SCENARIOS = {
    normal: {
      id: 'normal',
      title: 'Normal Şehir Akışı',
      badge: '🟢 Normal',
      hour: 14,
      minute: 30,
      focusSensor: 'S2',
      description: 'Tüm şebekede basınç ve debi dengeli. Ring yedek hattı (V6) hazır beklemede.'
    },
    night_mnf: {
      id: 'night_mnf',
      title: 'Gece 03:15 Gizli Sızıntı (MNF)',
      badge: '🌙 Gizli Kaçak',
      hour: 3,
      minute: 15,
      focusSensor: 'S7',
      description: '38 yıllık eski dökme demir hatta (DMA-4 / S7) gece 03:15 minimum debi anomalisi! Eski v1 kaçırabilir, yeni v2 akustik + saat + ΔQ ile yakalar.'
    },
    burst_osb: {
      id: 'burst_osb',
      title: 'Bölge 2 Ana Hat Patlağı',
      badge: '💥 Kritik Patlak',
      hour: 11,
      minute: 20,
      focusSensor: 'S3',
      description: 'Organize Sanayi girişinde (S3) ana boru patlağı! Basınç çöküyor, saniyede ~44 L su kaybediliyor. V2 kapatılıp V6 Ring Hattı açılarak Hastane kurtarılabilir.'
    },
    evening_peak: {
      id: 'evening_peak',
      title: 'Akşam 19:30 Pik Kullanım',
      badge: '🚿 Yanlış Alarm Testi',
      hour: 19,
      minute: 30,
      focusSensor: 'S2',
      description: 'Akşam 19:30 yoğun konut kullanımı (S2: ~77 L/sn). Eski v1 yüksek debiden yanlış alarm üretirken, yeni v2 saat + akustik + ΔQ ile Normal der!'
    },
    sensor_fault: {
      id: 'sensor_fault',
      title: 'S4 Sensör Arızası (Çapraz Doğrulama)',
      badge: '🔧 Sensör Arızası',
      hour: 15,
      minute: 10,
      focusSensor: 'S4',
      description: 'Yeni Mahalle S4 basınç sensörü arızalanıp 0.2 Bar raporluyor; komşu sensör (S7) ve akustik normal. v2 bunun sensör arızası olduğunu anlayıp vana kapatmayı engeller!'
    }
  };

  class WaterNetworkSimulator {
    constructor(rfBundle) {
      this.rf = rfBundle;
      this.autoIsolate = false;
      this.paused = false;
      this.speed = 1;
      this.tickCount = 0;

      // Simülasyon saati
      this.simHour = 14;
      this.simMinute = 30;

      // Aktif senaryo ve arıza durumu
      this.activeScenario = 'normal';
      this.selectedSensorId = 'S2';
      this.faults = {}; // { S3: { type: 'burst'|'minor_leak'|'sensor_fault', leakLps: 44, repaired: false } }

      // Kümülatif ekonomi sayaçları
      this.totalLostLiters = 0;
      this.totalSavedLiters = 0;
      this.isolatedFaultIds = new Set();
      this.autoIsolateCountdown = 0;

      // Durumlar
      this.valves = {};
      this.sensors = {};
      this.history = {}; // Her sensör için son 60 örnek: { t, pressure, flow, acoustic }
      this.eventLog = [];

      this._initState();
      this.applyScenario('normal', true);
    }

    _initState() {
      this.valves = {};
      for (const v of INITIAL_VALVES) {
        this.valves[v.id] = Object.assign({}, v);
      }
      this.sensors = {};
      this.history = {};
      for (const s of INITIAL_SENSORS) {
        this.sensors[s.id] = Object.assign({}, s, {
          pressure: 4.6,
          flow: 50,
          acoustic: 30,
          deltaQ: 0,
          isolated: false,
          ringFed: false,
          v2Result: null,
          v1Result: null,
          explanation: [],
          leakLps: 0
        });
        this.history[s.id] = [];
      }
    }

    logEvent(level, message) {
      const hh = String(this.simHour).padStart(2, '0');
      const mm = String(Math.floor(this.simMinute)).padStart(2, '0');
      const ss = String((this.tickCount * 5) % 60).padStart(2, '0');
      this.eventLog.unshift({
        time: `${hh}:${mm}:${ss}`,
        level, // 'info' | 'warn' | 'danger' | 'purple' | 'success'
        message
      });
      if (this.eventLog.length > 50) {
        this.eventLog.pop();
      }
    }

    applyScenario(scenarioId, silent) {
      const sc = SCENARIOS[scenarioId] || SCENARIOS.normal;
      this.activeScenario = sc.id;
      this.simHour = sc.hour;
      this.simMinute = sc.minute;
      this.selectedSensorId = sc.focusSensor;
      this.faults = {};
      this.isolatedFaultIds.clear();
      this.autoIsolateCountdown = 0;

      // Vanaları standart başlangıç konumuna al
      for (const v of INITIAL_VALVES) {
        this.valves[v.id].open = v.open;
      }

      // Senaryoya göre arıza enjekte et ve demo sayaçlarını temiz başlat
      this.totalLostLiters = 0;
      this.totalSavedLiters = 0;
      if (sc.id === 'night_mnf') {
        this.faults.S7 = { type: 'minor_leak', leakLps: 16.5, severity: 'warn' };
      } else if (sc.id === 'burst_osb') {
        this.faults.S3 = { type: 'burst', leakLps: 45.0, severity: 'danger' };
        this.autoIsolateCountdown = 4; // Oto-izolasyon açıksa 4 tick sonra otomatik izole eder
      } else if (sc.id === 'sensor_fault') {
        this.faults.S4 = { type: 'sensor_fault', leakLps: 0, severity: 'purple' };
      }

      // Grafiğin anında dolu görünmesi için 18 geçmiş adım hızlıca doldur (maliyet sayacını şişirmeden)
      for (const sid of Object.keys(this.history)) {
        this.history[sid] = [];
      }
      for (let i = 0; i < 18; i++) {
        this.step(true);
      }
      this.totalLostLiters = 0;
      this.totalSavedLiters = 0;

      if (!silent) {
        const lvl = sc.id === 'burst_osb' ? 'danger'
          : sc.id === 'night_mnf' ? 'warn'
          : sc.id === 'sensor_fault' ? 'purple'
          : 'info';
        this.logEvent(lvl, `Senaryo başlatıldı: ${sc.title}`);
      } else {
        this.logEvent('success', 'AquaGuard SCADA v2.0 başlatıldı — 100 ağaçlı Random Forest aktif.');
      }
    }

    toggleValve(valveId, forceState) {
      const v = this.valves[valveId];
      if (!v) return;
      const next = typeof forceState === 'boolean' ? forceState : !v.open;
      if (v.open === next) return;
      v.open = next;

      if (v.isRing) {
        this.logEvent(
          next ? 'success' : 'info',
          next
            ? `V6 Ring Bypass Vanası AÇILDI → DMA-3 Devlet Hastanesi alternatif hattan kesintisiz besleniyor!`
            : `V6 Ring Bypass Vanası kapatıldı (yedek konuma alındı).`
        );
      } else {
        this.logEvent(
          next ? 'info' : 'warn',
          `${v.id} (${v.name}) ${next ? 'AÇILDI' : 'KAPATILDI (Hat İzole Edildi)'}.`
        );
      }

      this._evaluateIsolationSavings();
      this.step(true);
    }

    /**
     * Tek tıkla akıllı acil müdahale: patlak olan hattın vanasını kapatır,
     * Hastane (DMA-3) etkilendiyse V6 Ring Bypass'ı otomatik açar!
     */
    executeSmartIsolation() {
      let acted = false;
      if (this.faults.S3 && this.valves.V2.open) {
        this.valves.V2.open = false;
        this.valves.V4.open = false;
        this.valves.V6.open = true;
        this.logEvent('success', 'OTO-İZOLASYON: V2 & V4 kapatıldı (OSB patlağı kesildi), V6 Ring Hattı AÇILDI (Hastane kesintisiz!).');
        acted = true;
      } else if (this.faults.S7 && this.valves.V3.open) {
        this.valves.V3.open = false;
        this.logEvent('success', 'İZOLASYON: V3 kapatılarak DMA-4 Yeni Mahalle sızıntı hattı izole edildi.');
        acted = true;
      }
      if (acted) {
        this._evaluateIsolationSavings();
        this.step(true);
      }
      return acted;
    }

    /**
     * Saha ekibi onarım simülasyonu
     */
    repairActiveFaults() {
      const keys = Object.keys(this.faults);
      if (keys.length === 0) return false;
      for (const sid of keys) {
        const f = this.faults[sid];
        if (f.type === 'sensor_fault') {
          this.logEvent('success', `Saha kalibrasyon ekibi ${sid} sensörünü değiştirdi — veri akışı normale döndü.`);
        } else {
          this.logEvent('success', `Saha ekibi ${sid} hattındaki arızayı onardı, basınç testi başarılı.`);
        }
      }
      this.faults = {};
      this.isolatedFaultIds.clear();
      // Vanaları normale döndür
      for (const v of INITIAL_VALVES) {
        this.valves[v.id].open = v.open;
      }
      this.activeScenario = 'normal';
      this.step(true);
      return true;
    }

    _evaluateIsolationSavings() {
      // Bir kaçak/patlak ilk kez başarıyla izole edildiğinde, müdahale edilmeseydi
      // 24 saatte boşa akacak su miktarını "Önlenen Kayıp / Kurtarılan Su" olarak kaydet
      for (const sid of Object.keys(this.faults)) {
        const f = this.faults[sid];
        if (!f || f.leakLps <= 0) continue;
        if (this.isSensorIsolated(sid) && !this.isolatedFaultIds.has(sid)) {
          this.isolatedFaultIds.add(sid);
          const prevented24hLiters = f.leakLps * 3600 * 12; // 12 saatlik ortalama geç fark edilme süresi
          this.totalSavedLiters += prevented24hLiters;
          const savedM3 = (prevented24hLiters / 1000).toFixed(0);
          const savedTL = Math.round((prevented24hLiters / 1000) * ECONOMICS.waterCostPerM3).toLocaleString('tr-TR');
          this.logEvent('success', `Tasarruf Hesabı: ${sid} izolasyonuyla tahmini ${savedM3} m³ su (${savedTL} TL) israftan kurtarıldı!`);
        }
      }
    }

    isSensorIsolated(sensorId) {
      const v = this.valves;
      switch (sensorId) {
        case 'S1': return false;
        case 'S2': return !v.V1.open;
        case 'S3': return !v.V2.open;
        case 'S4': return !v.V3.open;
        case 'S5': return !v.V2.open || !v.V4.open;
        case 'S6': {
          // Hastane (S6) hem normal hat (V2 & V4) hem Ring Bypass (V1 & V6) üzerinden beslenebilir!
          const normalFeed = v.V2.open && v.V4.open;
          const ringFeed = v.V1.open && v.V6.open;
          return !normalFeed && !ringFeed;
        }
        case 'S7': return !v.V3.open;
        case 'S8': return !v.V3.open || !v.V5.open;
        default: return false;
      }
    }

    isHospitalOnRing() {
      const v = this.valves;
      const normalFeed = v.V2.open && v.V4.open;
      const ringFeed = v.V1.open && v.V6.open;
      return ringFeed && !normalFeed;
    }

    /**
     * Bir simülasyon adımı ilerletir (hidrolik hesaplama + 100 ağaçlı RF tahmini)
     */
    step(isWarmup) {
      this.tickCount++;
      if (!isWarmup && !this.paused) {
        // Zamanı nazikçe ilerlet (her adımda 1 dakika — gece/pik senaryoları sabit saat penceresinde kalsın diye çok hızlı kaymaz)
        this.simMinute += 0.25 * this.speed;
        if (this.simMinute >= 60) {
          this.simMinute -= 60;
          this.simHour = (this.simHour + 1) % 24;
        }
      }

      // Oto-izolasyon aktifse ve kritik patlak varsa otomatik müdahale
      if (!isWarmup && this.autoIsolate && this.faults.S3 && this.valves.V2.open) {
        if (this.autoIsolateCountdown > 0) {
          this.autoIsolateCountdown--;
        } else {
          this.executeSmartIsolation();
          return;
        }
      }

      const hour = this.simHour;
      const noise = (amp) => (Math.random() - 0.5) * 2 * amp;

      // Aktif patlağın (S3) komşu hatlardaki basınç düşüşü etkisi
      const s3BurstActive = this.faults.S3 && this.faults.S3.type === 'burst' && !this.isSensorIsolated('S3');
      const s7LeakActive = this.faults.S7 && this.faults.S7.type === 'minor_leak' && !this.isSensorIsolated('S7');

      let currentTotalLeakLps = 0;

      for (const cfg of INITIAL_SENSORS) {
        const s = this.sensors[cfg.id];
        const isolated = this.isSensorIsolated(cfg.id);
        const fault = this.faults[cfg.id];
        const base = global.AquaRF.getExpectedBaseline(hour, cfg.baseFlow);

        s.isolated = isolated;
        s.ringFed = (cfg.id === 'S6' && this.isHospitalOnRing());

        let pressure, flow, acoustic, deltaQ, leakLps = 0;

        if (isolated) {
          // Vana kapalı: akış 0, basınç statik düşük, akustik sessiz
          pressure = Number((0.15 + Math.abs(noise(0.05))).toFixed(2));
          flow = 0.0;
          acoustic = Number((18 + Math.abs(noise(1.5))).toFixed(1));
          deltaQ = 0.0;
          leakLps = 0;
        } else {
          // Normal hidrolik taban değerleri
          flow = base.flow + noise(2.0);
          pressure = base.pressure - cfg.elevationDrop + noise(0.07);
          acoustic = 24 + 0.14 * flow + noise(1.6);
          deltaQ = noise(1.1);

          // Akşam pik senaryosunda DMA-1 (S2) konut pik tüketimini belirginleştir
          if (this.activeScenario === 'evening_peak' && cfg.id === 'S2') {
            flow = 79.5 + noise(2.0);
            pressure = 3.82 + noise(0.06);
            acoustic = 34.0 + noise(1.3);
            deltaQ = 0.6 + noise(0.8);
          }

          // Ring hattı devredeyse S2'den biraz daha fazla su geçer, S6 dengeli beslenir
          if (this.valves.V6.open && cfg.id === 'S2') {
            flow += 12;
            pressure -= 0.12;
          }
          if (s.ringFed) {
            pressure = 4.35 + noise(0.07);
            flow = base.flow + noise(1.8);
            acoustic = 29 + noise(1.5);
            deltaQ = 0.3 + noise(0.8);
          }

          // Upstream S3 patlağının komşu S1 ve alt hat S5, S6 üzerindeki fiziksel etkisi
          if (s3BurstActive) {
            if (cfg.id === 'S1') {
              flow += 36;
              pressure -= 0.55;
            } else if (cfg.id === 'S5') {
              pressure -= 1.35;
              flow = Math.max(14, flow - 16);
              acoustic += 14;
            } else if (cfg.id === 'S6' && !this.valves.V6.open) {
              pressure -= 1.55;
              flow = Math.max(12, flow - 18);
            }
          }

          // S7 gizli sızıntısının üst sensör S4'teki hafif etkisi
          if (s7LeakActive && cfg.id === 'S4') {
            flow += 14.5;
            pressure -= 0.18;
          }

          // Sensörün kendi üzerindeki arıza / sızıntı / patlak
          if (fault) {
            if (fault.type === 'minor_leak') {
              leakLps = fault.leakLps + noise(0.8);
              flow = base.flow + leakLps + noise(1.2); // Gece 03:15'te ~14 + 16.5 ≈ 31 L/sn
              pressure = Math.max(3.6, base.pressure - 0.72 + noise(0.06)); // ~4.10 Bar
              acoustic = 58.5 + noise(2.0);
              deltaQ = leakLps - 0.8 + noise(0.7);
            } else if (fault.type === 'burst') {
              leakLps = fault.leakLps + noise(2.2);
              flow = base.flow + leakLps + noise(2.5);
              pressure = Math.max(1.2, 1.85 + noise(0.10));
              acoustic = 84.0 + noise(2.8);
              deltaQ = leakLps * 0.94 + noise(1.5);
            } else if (fault.type === 'sensor_fault') {
              // S4 basınç transdüseri kopuk (0.20 Bar raporluyor) ama akustik ve ΔQ normal!
              pressure = Math.max(0.05, 0.22 + noise(0.06));
              flow = base.flow + noise(1.8);
              acoustic = 26.5 + noise(1.5);
              deltaQ = -0.3 + noise(1.0);
              leakLps = 0;
            }
          }
        }

        s.pressure = Number(Math.max(0, Math.min(7, pressure)).toFixed(2));
        s.flow = Number(Math.max(0, Math.min(140, flow)).toFixed(1));
        s.acoustic = Number(Math.max(15, Math.min(95, acoustic)).toFixed(1));
        s.deltaQ = Number(Math.max(-25, Math.min(65, deltaQ)).toFixed(1));
        s.leakLps = Number(Math.max(0, leakLps).toFixed(1));

        currentTotalLeakLps += s.leakLps;

        // 100 Ağaçlı Random Forest Tahminleri (v2 ve kıyaslama v1)
        const sample = [s.pressure, s.flow, s.acoustic, hour, s.deltaQ, s.pipeAge];
        if (isolated) {
          s.v2Result = {
            prediction: 0,
            className: 'Hat İzole (Vana Kapalı)',
            classKey: 'isolated',
            confidence: 1.0,
            votes: [100, 0, 0, 0],
            probabilities: [1, 0, 0, 0]
          };
          s.v1Result = {
            prediction: 0,
            className: 'Hat İzole',
            classKey: 'isolated',
            confidence: 1.0,
            votes: [100, 0]
          };
          s.explanation = [
            'Bu hat motorlu akıllı vana ile kapatılarak izole edildi.',
            'Su kaybı 0.0 L/sn seviyesinde durduruldu; saha onarım ekibi güvenle müdahale edebilir.'
          ];
        } else {
          // Not: S1/S5/S6 gibi sadece komşu patlaktan etkilenen ama kendisinde kaçak olmayan hatları
          // temiz göstermek için kendi sensör verisi doğrudan RF'ye girer!
          s.v2Result = this.rf.modelV2.predictOne(sample);
          s.v1Result = this.rf.modelV1.predictOne(sample);
          s.explanation = global.AquaRF.explainPrediction(sample, s.v2Result);
        }

        // Zaman serisi geçmişine ekle (son 45 adım)
        const hArr = this.history[cfg.id];
        hArr.push({
          pressure: s.pressure,
          flow: s.flow,
          acoustic: s.acoustic
        });
        if (hArr.length > 45) hArr.shift();
      }

      // Akan kayıp suyu ekle (her gerçek tick = 1 saniye * hız)
      if (!isWarmup && !this.paused && currentTotalLeakLps > 0) {
        this.totalLostLiters += currentTotalLeakLps * this.speed;
      }

      this.currentLeakLps = Number(currentTotalLeakLps.toFixed(1));
    }

    getEconomicsSummary() {
      const lostM3 = this.totalLostLiters / 1000;
      const lostTL = lostM3 * ECONOMICS.waterCostPerM3;
      const lostKwh = lostM3 * ECONOMICS.energyKwhPerM3;

      const savedM3 = this.totalSavedLiters / 1000;
      const savedTL = savedM3 * ECONOMICS.waterCostPerM3;
      const savedHouseholds = Math.round(savedM3 / ECONOMICS.householdDailyM3);
      const savedCo2Kg = savedM3 * ECONOMICS.energyKwhPerM3 * ECONOMICS.co2KgPerKwh;

      // Eğer anlık aktif kaçak varsa 24 saatlik potansiyel zarar
      const projected24hM3 = (this.currentLeakLps * 86400) / 1000;
      const projected24hTL = projected24hM3 * ECONOMICS.waterCostPerM3;

      return {
        currentLeakLps: this.currentLeakLps || 0,
        lostLiters: Math.round(this.totalLostLiters),
        lostM3: Number(lostM3.toFixed(2)),
        lostTL: Math.round(lostTL),
        lostKwh: Number(lostKwh.toFixed(2)),
        savedM3: Number(savedM3.toFixed(1)),
        savedTL: Math.round(savedTL),
        savedHouseholds,
        savedCo2Kg: Number(savedCo2Kg.toFixed(1)),
        projected24hM3: Number(projected24hM3.toFixed(0)),
        projected24hTL: Math.round(projected24hTL)
      };
    }

    getOverallStatus() {
      let hasBurst = false;
      let hasLeak = false;
      let hasSensorFault = false;
      let affectedSubscribers = 0;

      for (const sid of Object.keys(this.sensors)) {
        const s = this.sensors[sid];
        if (!s.isolated && s.v2Result) {
          if (s.v2Result.prediction === 2) hasBurst = true;
          else if (s.v2Result.prediction === 1) hasLeak = true;
          else if (s.v2Result.prediction === 3) hasSensorFault = true;
        }
      }

      // İzole edilen DMA'ların abone sayısı (Hastane ring beslemedeyse etkilenmez!)
      if (!this.valves.V1.open) affectedSubscribers += 4200;
      if (!this.valves.V2.open) affectedSubscribers += 380;
      if (!this.valves.V3.open) affectedSubscribers += 2900 + (!this.valves.V5.open ? 0 : 1450);
      else if (!this.valves.V5.open) affectedSubscribers += 1450;
      if (this.isSensorIsolated('S6')) affectedSubscribers += 1850;

      if (hasBurst) {
        return { key: 'burst', label: 'KRİTİK BORU PATLAĞI — ACİL MÜDAHALE', affectedSubscribers };
      }
      if (hasLeak) {
        return { key: 'minor_leak', label: 'GİZLİ SIZINTI ALARMI (MNF / AKUSTİK)', affectedSubscribers };
      }
      if (hasSensorFault) {
        return { key: 'sensor_fault', label: 'SENSÖR ARIZASI (YANLIŞ ALARM ENGELLENDİ)', affectedSubscribers };
      }
      if (this.isHospitalOnRing()) {
        return { key: 'ring', label: 'ARIZA İZOLE — HASTANE RİNG HATTAN BESLENİYOR', affectedSubscribers };
      }
      return { key: 'normal', label: 'ŞEBEKE NORMAL & DENGELİ', affectedSubscribers };
    }

    exportLogCSV() {
      const header = 'Saat,Seviye,Mesaj\n';
      const rows = this.eventLog.map((e) =>
        `"${e.time}","${e.level}","${e.message.replace(/"/g, '""')}"`
      ).join('\n');
      return '\uFEFF' + header + rows;
    }
  }

  global.AquaNetwork = {
    ECONOMICS,
    DMAS,
    INITIAL_SENSORS,
    INITIAL_VALVES,
    PIPES,
    SCENARIOS,
    WaterNetworkSimulator
  };
})(window);
