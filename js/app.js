/**
 * AquaGuard SCADA v2.0 — İnteraktif Arayüz, SVG Harita, Canlı Grafik & Test Lab Kontrolcüsü
 */

(function () {
  'use strict';

  const CLASS_COLORS = ['#10b981', '#f59e0b', '#ef4444', '#a855f7'];
  const CLASS_ICONS = ['🟢', '🟡', '🔴', '🟣'];

  // 1) Gerçek 100 Ağaçlı Random Forest (v2 + v1) Eğitimi
  let rfBundle = window.AquaRF.trainBothModels(2026);
  let sim = new window.AquaNetwork.WaterNetworkSimulator(rfBundle);
  let simTimer = null;

  // ==================== YARDIMCI DOM ERİŞİM ====================
  const $ = (id) => document.getElementById(id);

  function fmtTL(val) {
    return Math.round(val).toLocaleString('tr-TR');
  }

  // ==================== SEKME YÖNETİMİ ====================
  function initTabs() {
    const btns = document.querySelectorAll('.tab-btn');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const target = $(btn.dataset.tab);
        if (target) target.classList.add('active');

        if (btn.dataset.tab === 'tab-lab') {
          updateLabPrediction();
        } else if (btn.dataset.tab === 'tab-scada') {
          drawTelemetryChart();
        }
      });
    });
  }

  // ==================== SENARYO BUTONLARI ====================
  function initScenarios() {
    const container = $('scenarioButtons');
    container.innerHTML = '';
    Object.values(window.AquaNetwork.SCENARIOS).forEach((sc) => {
      const b = document.createElement('button');
      b.className = 'scenario-btn' + (sc.id === sim.activeScenario ? ' active' : '');
      b.dataset.scenario = sc.id;
      b.textContent = `${sc.badge} • ${sc.title}`;
      b.addEventListener('click', () => {
        sim.applyScenario(sc.id, false);
        updateScenarioButtonsUI();
        renderAllScada();
      });
      container.appendChild(b);
    });
    updateScenarioButtonsUI();
  }

  function updateScenarioButtonsUI() {
    document.querySelectorAll('.scenario-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.scenario === sim.activeScenario);
    });
    const sc = window.AquaNetwork.SCENARIOS[sim.activeScenario] || window.AquaNetwork.SCENARIOS.normal;
    $('scenarioDesc').textContent = sc.description;
  }

  // ==================== SVG DİJİTAL İKİZ HARİTA OLUŞTURMA ====================
  function createSvgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
    }
    return el;
  }

  function buildNetworkSvg() {
    const svg = $('networkSvg');
    svg.innerHTML = '';

    // Defs (glow filtreleri)
    const defs = createSvgEl('defs');
    defs.innerHTML = `
      <filter id="glowCyan" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3.5" result="blur" />
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <linearGradient id="reservoirGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0284c7" />
        <stop offset="100%" stop-color="#0369a1" />
      </linearGradient>
    `;
    svg.appendChild(defs);

    // 1) DMA Bölge Arka Plan Kutuları
    const dmaGroup = createSvgEl('g', { id: 'layer-dmas' });
    window.AquaNetwork.DMAS.forEach((d) => {
      const g = createSvgEl('g');
      g.appendChild(createSvgEl('rect', {
        x: d.x, y: d.y, width: d.w, height: d.h, rx: 12,
        fill: d.critical ? 'rgba(16, 185, 129, 0.07)' : 'rgba(14, 165, 233, 0.05)',
        stroke: d.critical ? 'rgba(16, 185, 129, 0.42)' : 'rgba(56, 189, 248, 0.22)',
        'stroke-width': d.critical ? 1.6 : 1.1,
        'stroke-dasharray': d.critical ? '6 4' : 'none'
      }));

      const t1 = createSvgEl('text', {
        x: d.x + 11, y: d.y + 19,
        fill: d.critical ? '#34d399' : '#7dd3fc',
        'font-size': 11.5, 'font-weight': 700
      });
      t1.textContent = `${d.id} • ${d.name}`;
      g.appendChild(t1);

      const t2 = createSvgEl('text', {
        x: d.x + 11, y: d.y + 34,
        fill: '#94a3b8', 'font-size': 10
      });
      t2.textContent = d.critical
        ? `🏥 KRİTİK ABONE • ${d.subscribers.toLocaleString('tr-TR')} Kişi`
        : `${d.subscribers.toLocaleString('tr-TR')} Abone`;
      g.appendChild(t2);

      dmaGroup.appendChild(g);
    });
    svg.appendChild(dmaGroup);

    // 2) Boru Hatları Katmanı (Statik dış boru + canlı akan iç çizgi)
    const pipeGroup = createSvgEl('g', { id: 'layer-pipes' });
    window.AquaNetwork.PIPES.forEach((p) => {
      const dAttr = p.path || `M ${p.from.x} ${p.from.y} L ${p.to.x} ${p.to.y}`;
      // Dış gövde
      pipeGroup.appendChild(createSvgEl('path', {
        id: `pipe-bg-${p.id}`,
        d: dAttr,
        fill: 'none',
        stroke: p.isRing ? 'rgba(56, 189, 248, 0.22)' : 'rgba(30, 58, 95, 0.95)',
        'stroke-width': p.main ? 12 : 9,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }));
      // İç akış animasyon çizgisi
      pipeGroup.appendChild(createSvgEl('path', {
        id: `pipe-flow-${p.id}`,
        d: dAttr,
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': p.main ? 4.2 : 3.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        class: 'pipe-flow-anim'
      }));
    });

    // Ring Hattı Etiketi
    const ringLabel = createSvgEl('text', {
      x: 625, y: 101, 'text-anchor': 'middle',
      fill: '#38bdf8', 'font-size': 10.5, 'font-weight': 700
    });
    ringLabel.textContent = 'RİNG YEDEK HATTI (HASTANE BYPASS)';
    pipeGroup.appendChild(ringLabel);
    svg.appendChild(pipeGroup);

    // 3) Ana Baraj / Pompa İstasyonu
    const resG = createSvgEl('g');
    resG.appendChild(createSvgEl('rect', {
      x: 20, y: 215, width: 105, height: 100, rx: 12,
      fill: 'url(#reservoirGrad)', stroke: '#7dd3fc', 'stroke-width': 2
    }));
    const rt1 = createSvgEl('text', { x: 72, y: 245, 'text-anchor': 'middle', fill: '#fff', 'font-size': 19 });
    rt1.textContent = '🏭';
    const rt2 = createSvgEl('text', { x: 72, y: 268, 'text-anchor': 'middle', fill: '#fff', 'font-size': 11, 'font-weight': 800 });
    rt2.textContent = 'ANA DEPO';
    const rt3 = createSvgEl('text', { x: 72, y: 284, 'text-anchor': 'middle', fill: '#bae6fd', 'font-size': 9.5, 'font-weight': 600 });
    rt3.textContent = 'Terfi İstasyonu';
    const rt4 = createSvgEl('text', { x: 72, y: 301, 'text-anchor': 'middle', fill: '#e0f2fe', 'font-size': 10, 'font-weight': 700, class: 'mono' });
    rt4.textContent = '5.2 Bar • Aktif';
    resG.append(rt1, rt2, rt3, rt4);
    svg.appendChild(resG);

    // 4) Kaçak / Patlak Dalga (Ripple) Katmanı
    const fxGroup = createSvgEl('g', { id: 'layer-fx' });
    window.AquaNetwork.INITIAL_SENSORS.forEach((s) => {
      const r1 = createSvgEl('circle', {
        id: `fx-ripple-${s.id}`,
        cx: s.x, cy: s.y, r: 16,
        fill: 'none', stroke: '#ef4444', 'stroke-width': 3,
        class: 'leak-ripple',
        style: 'display:none;'
      });
      fxGroup.appendChild(r1);
    });
    svg.appendChild(fxGroup);

    // 5) 6 Motorlu Akıllı Vana Katmanı
    const valveGroup = createSvgEl('g', { id: 'layer-valves' });
    window.AquaNetwork.INITIAL_VALVES.forEach((v) => {
      const g = createSvgEl('g', {
        id: `svg-valve-${v.id}`,
        class: 'svg-valve',
        transform: `translate(${v.x}, ${v.y})`
      });
      g.appendChild(createSvgEl('rect', {
        id: `valve-rect-${v.id}`,
        x: -22, y: -13, width: 44, height: 26, rx: 6,
        fill: '#0f2942', stroke: '#38bdf8', 'stroke-width': 1.6
      }));
      const vt = createSvgEl('text', {
        id: `valve-txt-${v.id}`,
        x: 0, y: -1, 'text-anchor': 'middle',
        fill: '#f8fafc', 'font-size': 10, 'font-weight': 800
      });
      vt.textContent = v.id;
      const vs = createSvgEl('text', {
        id: `valve-state-${v.id}`,
        x: 0, y: 10, 'text-anchor': 'middle',
        fill: '#34d399', 'font-size': 8.2, 'font-weight': 700
      });
      vs.textContent = v.open ? 'AÇIK' : 'YEDEK';
      g.append(vt, vs);

      const title = createSvgEl('title');
      title.textContent = `${v.id} — ${v.name} (Açmak/Kapatmak için tıklayın)`;
      g.appendChild(title);

      g.addEventListener('click', () => {
        sim.toggleValve(v.id);
        renderAllScada();
      });

      valveGroup.appendChild(g);
    });
    svg.appendChild(valveGroup);

    // 6) 8 Akıllı IoT Sensör Düğümü
    const sensorGroup = createSvgEl('g', { id: 'layer-sensors' });
    window.AquaNetwork.INITIAL_SENSORS.forEach((s) => {
      const g = createSvgEl('g', {
        id: `svg-sensor-${s.id}`,
        class: 'svg-sensor',
        transform: `translate(${s.x}, ${s.y})`
      });

      // Seçim halkası
      g.appendChild(createSvgEl('circle', {
        id: `sensor-sel-${s.id}`,
        cx: 0, cy: 0, r: 23,
        fill: 'none', stroke: '#ffffff', 'stroke-width': 2.2,
        'stroke-dasharray': '4 3',
        style: 'display:none;'
      }));

      // Ana düğüm dairesi
      g.appendChild(createSvgEl('circle', {
        id: `sensor-core-${s.id}`,
        class: 'sensor-core',
        cx: 0, cy: 0, r: 17,
        fill: '#0f2c3f', stroke: '#10b981', 'stroke-width': 2.6
      }));

      const sidTxt = createSvgEl('text', {
        x: 0, y: 4, 'text-anchor': 'middle',
        fill: '#ffffff', 'font-size': 11, 'font-weight': 800
      });
      sidTxt.textContent = s.id;
      g.appendChild(sidTxt);

      // Canlı Telemetri Kutusu (Düğümün altında)
      g.appendChild(createSvgEl('rect', {
        x: -44, y: 21, width: 88, height: 22, rx: 5,
        fill: 'rgba(7, 17, 30, 0.92)',
        stroke: 'rgba(56, 189, 248, 0.28)',
        'stroke-width': 1
      }));

      const readTxt = createSvgEl('text', {
        id: `sensor-read-${s.id}`,
        x: 0, y: 35.5, 'text-anchor': 'middle',
        fill: '#e2e8f0', 'font-size': 9.6, 'font-weight': 700, class: 'mono'
      });
      readTxt.textContent = '4.6B • 50L';
      g.appendChild(readTxt);

      const title = createSvgEl('title');
      title.textContent = `${s.id} (${s.name}) — Detaylı yapay zeka analizini görmek için tıklayın`;
      g.appendChild(title);

      g.addEventListener('click', () => {
        sim.selectedSensorId = s.id;
        renderAllScada();
      });

      sensorGroup.appendChild(g);
    });
    svg.appendChild(sensorGroup);
  }

  function updateNetworkSvg() {
    // Boru akış renk ve animasyonlarını güncelle
    window.AquaNetwork.PIPES.forEach((p) => {
      const flowEl = $(`pipe-flow-${p.id}`);
      const bgEl = $(`pipe-bg-${p.id}`);
      if (!flowEl || !bgEl) return;

      const targetSensor = sim.sensors[p.sensor];
      const valve = p.valve ? sim.valves[p.valve] : null;
      let isFlowing = true;

      if (p.isRing) {
        isFlowing = sim.valves.V1.open && sim.valves.V6.open;
      } else if (p.hospitalNormal) {
        isFlowing = sim.valves.V2.open && sim.valves.V4.open;
      } else if (valve && !valve.open) {
        isFlowing = false;
      } else if (targetSensor && targetSensor.isolated) {
        isFlowing = false;
      }

      if (!isFlowing) {
        flowEl.style.opacity = '0.08';
        flowEl.setAttribute('class', '');
        flowEl.setAttribute('stroke', '#64748b');
        bgEl.setAttribute('stroke', p.isRing ? 'rgba(56, 189, 248, 0.14)' : 'rgba(51, 65, 85, 0.5)');
        return;
      }

      flowEl.style.opacity = '0.95';
      const pred = targetSensor && targetSensor.v2Result ? targetSensor.v2Result.prediction : 0;

      if (p.isRing) {
        flowEl.setAttribute('stroke', '#22d3ee');
        flowEl.setAttribute('class', 'pipe-flow-fast');
        bgEl.setAttribute('stroke', 'rgba(6, 182, 212, 0.45)');
      } else if (pred === 2) {
        flowEl.setAttribute('stroke', '#ef4444');
        flowEl.setAttribute('class', 'pipe-flow-fast');
        bgEl.setAttribute('stroke', 'rgba(127, 29, 29, 0.85)');
      } else if (pred === 1) {
        flowEl.setAttribute('stroke', '#f59e0b');
        flowEl.setAttribute('class', 'pipe-flow-anim');
        bgEl.setAttribute('stroke', 'rgba(120, 53, 15, 0.75)');
      } else {
        flowEl.setAttribute('stroke', '#38bdf8');
        flowEl.setAttribute('class', 'pipe-flow-anim');
        bgEl.setAttribute('stroke', 'rgba(30, 58, 95, 0.95)');
      }
    });

    // Vanaları güncelle
    Object.values(sim.valves).forEach((v) => {
      const rect = $(`valve-rect-${v.id}`);
      const st = $(`valve-state-${v.id}`);
      if (!rect || !st) return;

      if (v.isRing) {
        if (v.open) {
          rect.setAttribute('fill', '#0e4f66');
          rect.setAttribute('stroke', '#22d3ee');
          st.setAttribute('fill', '#67e8f9');
          st.textContent = 'AKTİF';
        } else {
          rect.setAttribute('fill', '#1e293b');
          rect.setAttribute('stroke', '#475569');
          st.setAttribute('fill', '#94a3b8');
          st.textContent = 'YEDEK';
        }
      } else {
        if (v.open) {
          rect.setAttribute('fill', '#0d2b3e');
          rect.setAttribute('stroke', '#10b981');
          st.setAttribute('fill', '#34d399');
          st.textContent = 'AÇIK';
        } else {
          rect.setAttribute('fill', '#3b111a');
          rect.setAttribute('stroke', '#ef4444');
          st.setAttribute('fill', '#fca5a5');
          st.textContent = 'KAPALI';
        }
      }
    });

    // Sensör düğümlerini ve kaçak dalgalarını güncelle
    Object.values(sim.sensors).forEach((s) => {
      const core = $(`sensor-core-${s.id}`);
      const sel = $(`sensor-sel-${s.id}`);
      const read = $(`sensor-read-${s.id}`);
      const ripple = $(`fx-ripple-${s.id}`);
      if (!core || !read) return;

      sel.style.display = s.id === sim.selectedSensorId ? 'block' : 'none';

      let strokeColor = '#10b981';
      let fillColor = '#0c2d2e';

      if (s.isolated) {
        strokeColor = '#64748b';
        fillColor = '#1e293b';
        ripple.style.display = 'none';
      } else if (s.ringFed) {
        strokeColor = '#22d3ee';
        fillColor = '#0b3547';
        ripple.style.display = 'none';
      } else if (s.v2Result) {
        const p = s.v2Result.prediction;
        strokeColor = CLASS_COLORS[p];
        fillColor = p === 2 ? '#450a0a' : p === 1 ? '#451a03' : p === 3 ? '#3b0764' : '#0c2d2e';

        if (p === 2 || p === 1) {
          ripple.style.display = 'block';
          ripple.setAttribute('stroke', strokeColor);
        } else {
          ripple.style.display = 'none';
        }
      }

      core.setAttribute('stroke', strokeColor);
      core.setAttribute('fill', fillColor);
      read.textContent = s.isolated
        ? 'İZOLE • 0 L'
        : `${s.pressure.toFixed(1)}B • ${Math.round(s.flow)}L`;
    });
  }

  // ==================== CANLI OSİLOSKOP GRAFİĞİ (CANVAS) ====================
  function drawTelemetryChart() {
    const canvas = $('telemetryCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 20) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const pad = { l: 42, r: 42, t: 18, b: 26 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;

    ctx.clearRect(0, 0, W, H);

    // Yatay kılavuz çizgileri
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.font = '10px Consolas, monospace';
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(W - pad.r, y);
      ctx.stroke();

      // Sol eksen: Basınç (0 - 6 Bar)
      const pLbl = (6 - i * 1.5).toFixed(1);
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'right';
      ctx.fillText(`${pLbl}B`, pad.l - 6, y + 3);

      // Sağ eksen: Debi (0 - 120 L/sn)
      const qLbl = Math.round(120 - i * 30);
      ctx.fillStyle = '#10b981';
      ctx.textAlign = 'left';
      ctx.fillText(`${qLbl}`, W - pad.r + 6, y + 3);
    }

    // Normal basınç bant vurgusu (3.8 - 5.2 Bar)
    const yHigh = pad.t + plotH * (1 - 5.2 / 6);
    const yLow = pad.t + plotH * (1 - 3.8 / 6);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
    ctx.fillRect(pad.l, yHigh, plotW, yLow - yHigh);

    const s = sim.sensors[sim.selectedSensorId];
    const hist = sim.history[sim.selectedSensorId] || [];
    if (hist.length < 2) return;

    const plotSeries = (getter, maxVal, color, lineW) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      for (let i = 0; i < hist.length; i++) {
        const x = pad.l + (plotW * i) / (Math.max(hist.length - 1, 1));
        const val = Math.max(0, Math.min(maxVal, getter(hist[i])));
        const y = pad.t + plotH * (1 - val / maxVal);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    plotSeries((d) => d.acoustic, 100, '#f59e0b', 1.7);
    plotSeries((d) => d.flow, 120, '#10b981', 2.2);
    plotSeries((d) => d.pressure, 6, '#38bdf8', 2.4);

    // Alt eksen etiketi
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText(`Son ${hist.length} ölçüm penceresi (Canlı SCADA Akışı — ${s.id})`, pad.l + plotW / 2, H - 7);
  }

  // ==================== OYLAMA ÇUBUKLARI YARDIMCISI ====================
  function renderVoteBars(containerId, votes) {
    const el = $(containerId);
    if (!el) return;
    el.innerHTML = votes.map((v, idx) => `
      <div class="vote-row">
        <span style="color:var(--text-secondary);">${window.AquaRF.CLASS_SHORT[idx]}</span>
        <div class="vote-track">
          <div class="vote-fill" style="width:${v}%; background:${CLASS_COLORS[idx]};"></div>
        </div>
        <span class="mono" style="text-align:right; font-weight:700; color:${v > 30 ? CLASS_COLORS[idx] : 'var(--text-secondary)'};">${v}/100</span>
      </div>
    `).join('');
  }

  // ==================== SAĞ İNCELEYİCİ & KPI GÜNCELLEME ====================
  function renderAllScada() {
    // Saat ve genel sistem durumu
    const hh = String(sim.simHour).padStart(2, '0');
    const mm = String(Math.floor(sim.simMinute)).padStart(2, '0');
    $('simClock').textContent = `${hh}:${mm}`;

    const overall = sim.getOverallStatus();
    const pill = $('overallStatusPill');
    pill.className = `system-status-pill ${overall.key}`;
    $('overallStatusText').textContent = overall.label;

    // Ekonomik KPI'lar
    const econ = sim.getEconomicsSummary();
    $('kpiLeakLps').textContent = econ.currentLeakLps.toFixed(1);
    $('kpiLostM3').textContent = `${econ.lostM3.toFixed(2)} m³`;
    $('kpiLostLiters').textContent = econ.lostLiters.toLocaleString('tr-TR');
    $('kpiLostTL').textContent = fmtTL(econ.lostTL);
    $('kpiProj24h').textContent = `${fmtTL(econ.projected24hTL)} TL`;
    $('kpiLostKwh').textContent = econ.lostKwh.toFixed(2);
    $('kpiSavedM3').textContent = econ.savedM3.toFixed(1);
    $('kpiSavedTL').textContent = `${fmtTL(econ.savedTL)} TL`;
    $('kpiHouseholds').textContent = econ.savedHouseholds.toLocaleString('tr-TR');
    $('kpiCo2').textContent = econ.savedCo2Kg.toFixed(1);

    // Hastane kritik abone durumu
    const hospIsolated = sim.isSensorIsolated('S6');
    const hospRing = sim.isHospitalOnRing();
    const hospEl = $('kpiHospitalStatus');
    if (hospIsolated) {
      hospEl.textContent = '⚠️ KESİNTİ! (V6 Ring Açın)';
      hospEl.style.color = '#f87171';
    } else if (hospRing) {
      hospEl.textContent = '🛡️ RİNG HATTAN BESLENİYOR';
      hospEl.style.color = '#22d3ee';
    } else {
      hospEl.textContent = '🏥 Kesintisiz (Ana Hat)';
      hospEl.style.color = '#34d399';
    }
    $('kpiAffectedSubs').textContent = overall.affectedSubscribers.toLocaleString('tr-TR');

    // Seçili Sensör Detayları
    const s = sim.sensors[sim.selectedSensorId];
    $('inspectorSensorId').textContent = s.id;
    $('inspectorName').textContent = s.name;
    $('inspectorMeta').textContent = `${s.dma} • ${s.material} • ${s.pipeAge} Yıl`;
    $('chartSensorLabel').textContent = `${s.id} (${s.name})`;

    $('mPressure').textContent = `${s.pressure.toFixed(2)} Bar`;
    $('mFlow').textContent = `${s.flow.toFixed(1)} L/sn`;
    $('mAcoustic').textContent = `${s.acoustic.toFixed(1)} dB`;
    $('mDeltaQ').textContent = `${s.deltaQ >= 0 ? '+' : ''}${s.deltaQ.toFixed(1)} L/sn`;
    $('mHour').textContent = `${hh}:${mm}`;
    $('mAge').textContent = `${s.pipeAge} Yıl`;

    // RF v2 Kararı
    const res = s.v2Result;
    const badge = $('rfPredBadge');
    badge.className = `pred-badge ${res.classKey}`;
    const icon = s.isolated ? '🔒' : CLASS_ICONS[res.prediction];
    badge.textContent = `${icon} ${res.className}`;
    $('rfConfidence').textContent = `Güven: %${(res.confidence * 100).toFixed(0)}`;

    renderVoteBars('rfVoteBars', res.votes);
    $('rfXaiList').innerHTML = s.explanation.map((line) => `<li>${line}</li>`).join('');

    // Eski v1 vs Yeni v2 Canlı Kıyas
    const v1 = s.v1Result;
    $('cmpV1Text').textContent = s.isolated
      ? 'Hat İzole'
      : `${v1.prediction === 1 ? '🔴 TEHLİKE' : '🟢 NORMAL'} (%${(v1.confidence * 100).toFixed(0)})`;
    $('cmpV2Text').textContent = `${icon} ${res.className} (%${(res.confidence * 100).toFixed(0)})`;

    const verdictEl = $('cmpVerdict');
    if (s.isolated) {
      verdictEl.textContent = '🔒 Motorlu vana kapalı — hat güvenli izolasyonda.';
    } else if (res.prediction === 3 && v1.prediction === 1) {
      verdictEl.textContent = '✅ v2 FARKI: Eski v1 düşük basınçtan bunu patlak sanıp yanlış alarm verdi; v2 Sensör Arızasını yakalayıp gereksiz kesintiyi önledi!';
    } else if (res.prediction === 3) {
      verdictEl.textContent = '🟣 v2 FARKI: Eski v1 sensör bozukluğunu ayırt edemezken v2 çapraz doğrulamayla Sensör Arızası teşhisi koydu ve bakım ekibi önerdi!';
    } else if (res.prediction === 0 && v1.prediction === 1) {
      verdictEl.textContent = '✅ v2 FARKI: Akşam pik saatinde yüksek debiden eski v1 yanlış alarm üretti; v2 saat + akustik + ΔQ ile Normal dedi!';
    } else if (res.prediction === 1 && v1.prediction === 0) {
      verdictEl.textContent = '✅ v2 FARKI: Gece 03:15 gizli sızıntısını eski v1 normal sanıp kaçırdı; v2 MNF + akustik + ΔQ ile erken aşamada yakaladı!';
    } else if (res.prediction === 1) {
      verdictEl.textContent = '🟡 v2 hem kaçağı yakaladı hem de "Boru Patlağı" yerine "Gizli Sızıntı" seviyesini ayırarak doğru ekip planlaması sağladı.';
    } else if (res.prediction === 2) {
      verdictEl.textContent = '🚨 Her iki model de kritik patlağı yakaladı; v2 ayrıca akustik + ΔQ ile kesinleştirip otomatik vana ve Ring besleme sunuyor.';
    } else {
      verdictEl.textContent = '🟢 Her iki model de şebekenin normal ve dengeli olduğunu onaylıyor.';
    }

    // Olay Günlüğü
    $('logCount').textContent = `${sim.eventLog.length} kayıt`;
    $('eventLogList').innerHTML = sim.eventLog.slice(0, 14).map((item) => `
      <div class="log-item ${item.level}">
        <span class="log-time mono">${item.time}</span>
        <span>${item.message}</span>
      </div>
    `).join('');

    updateNetworkSvg();
    drawTelemetryChart();
  }

  // ==================== SEKME 2: YAPAY ZEKA TEST LABORATUVARI ====================
  function getLabSample() {
    return [
      parseFloat($('slPressure').value),
      parseFloat($('slFlow').value),
      parseFloat($('slAcoustic').value),
      parseInt($('slHour').value, 10),
      parseFloat($('slDeltaQ').value),
      parseInt($('slAge').value, 10)
    ];
  }

  function updateLabPrediction() {
    const sample = getLabSample();
    const [p, q, a, h, dq, age] = sample;

    $('valPressure').textContent = `${p.toFixed(2)} Bar`;
    $('valFlow').textContent = `${q.toFixed(1)} L/sn`;
    $('valAcoustic').textContent = `${a.toFixed(1)} dB`;
    $('valHour').textContent = `${String(h).padStart(2, '0')}:00`;
    $('valDeltaQ').textContent = `${dq >= 0 ? '+' : ''}${dq.toFixed(1)} L/sn`;
    $('valAge').textContent = `${age} Yıl`;

    const base = window.AquaRF.getExpectedBaseline(h, 50);
    $('labExpectedFlowHint').textContent = `Saat ${String(h).padStart(2, '0')}:00 için beklenen normal debi: ~${base.flow.toFixed(0)} L/sn (normal basınç ~${base.pressure.toFixed(2)} Bar)`;

    const t0 = performance.now();
    const resV2 = rfBundle.modelV2.predictOne(sample);
    const resV1 = rfBundle.modelV1.predictOne(sample);
    const elapsed = Math.max(0.1, performance.now() - t0);
    $('labLatency').textContent = `${elapsed.toFixed(1)} ms`;

    const badge = $('labV2Badge');
    badge.className = `pred-badge ${resV2.classKey}`;
    badge.textContent = `${CLASS_ICONS[resV2.prediction]} ${resV2.className}`;
    $('labV2Conf').textContent = `Güven: %${(resV2.confidence * 100).toFixed(0)}`;

    renderVoteBars('labVoteBars', resV2.votes);
    const reasons = window.AquaRF.explainPrediction(sample, resV2);
    $('labXaiList').innerHTML = reasons.map((r) => `<li>${r}</li>`).join('');

    // Eski v1 kıyaslaması
    $('labV1Text').textContent = `${resV1.prediction === 1 ? '🔴 TEHLİKE (Sızıntı)' : '🟢 NORMAL'} • Güven %${(resV1.confidence * 100).toFixed(0)}`;

    // Maliyet etkisi & aksiyon önerisi
    let estLeakLps = 0;
    if (resV2.prediction === 1) estLeakLps = Math.max(6, dq > 4 ? dq : q - base.flow);
    else if (resV2.prediction === 2) estLeakLps = Math.max(22, dq > 10 ? dq : q - base.flow);

    const dailyM3 = (estLeakLps * 86400) / 1000;
    const dailyTL = dailyM3 * window.AquaNetwork.ECONOMICS.waterCostPerM3;
    $('labCostImpact').textContent = estLeakLps > 0
      ? `${Math.round(dailyM3).toLocaleString('tr-TR')} m³/gün • ${fmtTL(dailyTL)} TL/gün`
      : '0 m³/gün • 0 TL';

    const adviceEl = $('labActionAdvice');
    if (resV2.prediction === 0) {
      adviceEl.textContent = resV1.prediction === 1
        ? '✅ ÖNERİ: Müdahale gerekmez. Eski v1 yanlış alarm üretirken v2 bunun olağan akış olduğunu doğruladı.'
        : '✅ ÖNERİ: Şebeke stabil. Rutin izlemeye devam edin.';
    } else if (resV2.prediction === 1) {
      adviceEl.textContent = '🟡 ÖNERİ: Acil su kesintisi yapmadan gece akustik dinleme ve noktasal kaçak tespit ekibini bölgeye planlayın.';
    } else if (resV2.prediction === 2) {
      adviceEl.textContent = '🚨 ACİL ÖNERİ: Bölge izolasyon vanasını hemen kapatın, kritik aboneleri Ring Bypass hattına alın ve acil onarım ekibi sevk edin!';
    } else {
      adviceEl.textContent = '🔧 ÖNERİ: Vana kapatma İPTAL! Saha teknisyenini ilgili sensörün kalibrasyon / kablo kontrolüne yönlendirin.';
    }

    drawDecisionBoundary(sample);
  }

  function drawDecisionBoundary(currentSample) {
    const canvas = $('decisionBoundaryCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 20) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const pad = { l: 48, r: 18, t: 18, b: 36 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;

    const cols = 34;
    const rows = 24;
    const cellW = plotW / cols;
    const cellH = plotH / rows;

    const [, , acoustic, hour, deltaQ, pipeAge] = currentSample;
    const fillAlpha = ['rgba(16,185,129,0.42)', 'rgba(245,158,11,0.46)', 'rgba(239,68,68,0.48)', 'rgba(168,85,247,0.48)'];

    ctx.clearRect(0, 0, W, H);

    for (let r = 0; r < rows; r++) {
      const flowVal = 140 * (1 - (r + 0.5) / rows);
      for (let c = 0; c < cols; c++) {
        const pressVal = 7.0 * ((c + 0.5) / cols);
        const pred = rfBundle.modelV2.predictOne([pressVal, flowVal, acoustic, hour, deltaQ, pipeAge]).prediction;
        ctx.fillStyle = fillAlpha[pred];
        ctx.fillRect(pad.l + c * cellW, pad.t + r * cellH, cellW + 0.6, cellH + 0.6);
      }
    }

    // Eksen çizgileri ve etiketleri
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad.l, pad.t, plotW, plotH);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px Consolas, monospace';
    for (let p = 0; p <= 7; p++) {
      const x = pad.l + (plotW * p) / 7;
      ctx.textAlign = 'center';
      ctx.fillText(`${p} Bar`, x, H - 18);
    }
    for (let q = 0; q <= 140; q += 35) {
      const y = pad.t + plotH * (1 - q / 140);
      ctx.textAlign = 'right';
      ctx.fillText(`${q}`, pad.l - 7, y + 3);
    }

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Hat Basıncı (Bar)  —  Dikey Eksen: Su Debisi (L/sn)', pad.l + plotW / 2, H - 3);

    // Kullanıcının mevcut slider noktasını (Crosshair) çiz
    const cx = pad.l + (plotW * currentSample[0]) / 7;
    const cy = pad.t + plotH * (1 - currentSample[1] / 140);

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, pad.t);
    ctx.lineTo(cx, pad.t + plotH);
    ctx.moveTo(pad.l, cy);
    ctx.lineTo(pad.l + plotW, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#07111e';
    ctx.stroke();
  }

  function initLab() {
    ['slPressure', 'slFlow', 'slAcoustic', 'slHour', 'slDeltaQ', 'slAge'].forEach((id) => {
      $(id).addEventListener('input', updateLabPrediction);
    });

    const presets = {
      normal: [4.6, 48, 30, 14, 0.5, 15],
      mnf: [4.10, 32, 58, 3, 15.5, 36],
      burst: [1.85, 96, 84, 11, 44, 30],
      peak: [3.82, 80, 34, 19, 0.8, 16],
      fault: [0.20, 47, 26, 15, -0.4, 22]
    };

    document.querySelectorAll('#labPresets button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vals = presets[btn.dataset.preset];
        if (!vals) return;
        $('slPressure').value = vals[0];
        $('slFlow').value = vals[1];
        $('slAcoustic').value = vals[2];
        $('slHour').value = vals[3];
        $('slDeltaQ').value = vals[4];
        $('slAge').value = vals[5];
        updateLabPrediction();
      });
    });

    updateLabPrediction();
  }

  // ==================== SEKME 3: MODEL PERFORMANSI & AĞAÇ İNCELEYİCİ ====================
  function renderPerformanceTab() {
    const m2 = rfBundle.metricsV2;
    const m1 = rfBundle.metricsV1;
    const cmp = rfBundle.comparison;

    $('perfTrainBanner').textContent =
      `Seed #${rfBundle.seed} • ${rfBundle.datasetSize.toLocaleString('tr-TR')} fizik-tabanlı örnek (${rfBundle.trainSize} Eğitim / ${rfBundle.testSize} Test) • 100 CART Karar Ağacı tarayıcıda ${rfBundle.trainMs} ms içinde gerçek olarak eğitildi.`;

    $('perfV2Acc').textContent = `%${(m2.accuracy * 100).toFixed(2)}`;
    $('perfV2F1').textContent = `%${(m2.macroF1 * 100).toFixed(2)}`;
    $('perfV1Acc').textContent = `%${(m1.accuracy * 100).toFixed(2)}`;

    $('perfFaultFp').textContent = `%${(cmp.v2FalseAlarmOnFault * 100).toFixed(1)}`;
    $('perfFaultFpSub').textContent = `Eski v1'de sensör arızasında yanlış alarm oranı: %${(cmp.v1FalseAlarmOnFault * 100).toFixed(1)}`;

    $('perfMinorRecall').textContent = `%${(cmp.v2MinorLeakRecall * 100).toFixed(1)}`;
    $('perfMinorRecallSub').textContent = `Eski v1 gizli sızıntı yakalama oranı: %${(cmp.v1MinorLeakRecall * 100).toFixed(1)}`;

    // 4x4 Confusion Matrix
    const names = window.AquaRF.CLASS_SHORT;
    let cmHtml = `
      <thead>
        <tr>
          <th>Gerçek \\ Tahmin</th>
          ${names.map((n) => `<th style="text-align:center;">${n}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
    `;
    m2.confusionMatrix.forEach((row, rIdx) => {
      cmHtml += `<tr><td><strong>${names[rIdx]}</strong></td>`;
      row.forEach((val, cIdx) => {
        const cls = rIdx === cIdx ? 'cm-cell cm-diag' : (val > 0 ? 'cm-cell cm-err' : 'cm-cell');
        cmHtml += `<td class="${cls} mono">${val}</td>`;
      });
      cmHtml += '</tr>';
    });
    cmHtml += '</tbody>';
    $('cmTable').innerHTML = cmHtml;

    // Sınıf bazlı Precision / Recall / F1
    let clsHtml = `
      <thead>
        <tr>
          <th>Sınıf</th>
          <th>Precision</th>
          <th>Recall</th>
          <th>F1-Skoru</th>
        </tr>
      </thead>
      <tbody>
        ${m2.perClass.map((c) => `
          <tr>
            <td><strong>${CLASS_ICONS[c.classIndex]} ${c.name}</strong></td>
            <td class="mono">%${(c.precision * 100).toFixed(1)}</td>
            <td class="mono">%${(c.recall * 100).toFixed(1)}</td>
            <td class="mono" style="color:#34d399; font-weight:700;">%${(c.f1 * 100).toFixed(1)}</td>
          </tr>
        `).join('')}
      </tbody>
    `;
    $('classMetricsTable').innerHTML = clsHtml;

    // Özellik Önem Skorları (sıralı)
    const imps = rfBundle.modelV2.featureImportances.slice().sort((a, b) => b.importance - a.importance);
    const maxImp = Math.max(...imps.map((x) => x.importance), 0.01);
    $('featureImportanceBars').innerHTML = imps.map((item) => `
      <div class="vote-row" style="grid-template-columns: 155px 1fr 54px;">
        <span style="color:var(--text-primary); font-weight:600;">${item.name}</span>
        <div class="vote-track" style="height:10px;">
          <div class="vote-fill" style="width:${(item.importance / maxImp) * 100}%; background:linear-gradient(90deg, #0284c7, #22d3ee);"></div>
        </div>
        <span class="mono" style="text-align:right; color:#38bdf8; font-weight:700;">%${(item.importance * 100).toFixed(1)}</span>
      </div>
    `).join('');

    renderTreeInspector();
  }

  function renderTreeInspector() {
    const idx = Math.max(1, Math.min(100, parseInt($('treeSelect').value, 10) || 1)) - 1;
    const lines = rfBundle.modelV2.describeTree(idx, 24);
    $('treeViewer').innerHTML = lines.map((l) => {
      const cls = l.isLeaf ? `tree-leaf-${l.classIndex}` : 'tree-split';
      return `<div class="${cls}">${l.text}</div>`;
    }).join('');
  }

  // ==================== ÜST KONTROLLER & OLAYLAR ====================
  function initControls() {
    $('autoIsolateToggle').addEventListener('change', (e) => {
      sim.autoIsolate = e.target.checked;
      sim.logEvent('info', sim.autoIsolate
        ? 'Otomatik İzolasyon MODU AÇIK: Kritik patlaklarda vana ve Ring hattı otomatik yönetilecek.'
        : 'Otomatik İzolasyon MODU KAPALI: Vanalar operatör onayına bırakıldı.');
      renderAllScada();
    });

    $('btnPausePlay').addEventListener('click', () => {
      sim.paused = !sim.paused;
      $('btnPausePlay').textContent = sim.paused ? '▶ Devam Et' : '⏸ Duraklat';
    });

    $('btnSmartIsolate').addEventListener('click', () => {
      const acted = sim.executeSmartIsolation();
      if (!acted) {
        sim.logEvent('info', 'Şu an izole edilecek aktif boru patlağı veya sızıntısı yok.');
      }
      renderAllScada();
    });

    $('btnRepairAll').addEventListener('click', () => {
      const repaired = sim.repairActiveFaults();
      if (!repaired) {
        sim.logEvent('info', 'Onarılacak aktif arıza kaydı bulunmuyor.');
      }
      updateScenarioButtonsUI();
      renderAllScada();
    });

    $('btnExportCsv').addEventListener('click', () => {
      const csv = sim.exportLogCSV();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aquaguard_scada_log_${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

    $('btnFullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
      } else {
        document.exitFullscreen && document.exitFullscreen();
      }
    });

    $('btnRetrain').addEventListener('click', () => {
      const newSeed = Math.floor(1000 + Math.random() * 9000);
      rfBundle = window.AquaRF.trainBothModels(newSeed);
      sim.rf = rfBundle;
      sim.step(true);
      renderPerformanceTab();
      renderAllScada();
      updateLabPrediction();
    });

    $('treeSelect').addEventListener('input', renderTreeInspector);

    window.addEventListener('resize', () => {
      drawTelemetryChart();
      if ($('tab-lab').classList.contains('active')) {
        drawDecisionBoundary(getLabSample());
      }
    });
  }

  // ==================== BAŞLATMA ====================
  function bootstrap() {
    initTabs();
    buildNetworkSvg();
    initScenarios();
    initControls();
    initLab();
    renderPerformanceTab();
    renderAllScada();

    // Canlı 1 Hz SCADA simülasyon döngüsü
    simTimer = setInterval(() => {
      if (!sim.paused) {
        sim.step(false);
        renderAllScada();
      }
    }, 1000);
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
