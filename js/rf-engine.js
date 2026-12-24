/**
 * AquaGuard SCADA v2.0 — Gerçek Zamanlı 100 Ağaçlı Random Forest Motoru
 *
 * - Fizik tabanlı (diurnal tüketim eğrisi + Torricelli orifis kaçak + akustik + kütle dengesi ΔQ)
 *   1.600 örneklik sentetik eğitim/test veri seti üretir.
 * - Hem v2 (6 özellik, 4 sınıf, 100 CART karar ağacı) hem de karşılaştırma için
 *   eski v1 (2 özellik: sadece Basınç + Debi, 2 sınıf) modellerini tarayıcıda gerçek olarak eğitir.
 * - %80 Eğitim / %20 Test ayrımıyla gerçek Accuracy, Precision, Recall, F1,
 *   4x4 Confusion Matrix ve Gini Özellik Önem Skorlarını hesaplar.
 */

(function (global) {
  'use strict';

  const CLASS_NAMES = [
    'Normal Akış',
    'Gizli Sızıntı',
    'Boru Patlağı',
    'Sensör Arızası'
  ];

  const CLASS_SHORT = ['Normal', 'Sızıntı', 'Patlak', 'Sensör Arızası'];

  const CLASS_KEYS = ['normal', 'minor_leak', 'burst', 'sensor_fault'];

  const FEATURE_NAMES_V2 = [
    'Hat Basıncı (Bar)',
    'Su Debisi (L/sn)',
    'Akustik Ses (dB)',
    'Günün Saati (0-23)',
    'Kütle Farkı ΔQ (L/sn)',
    'Boru Yaşı (Yıl)'
  ];

  const FEATURE_NAMES_V1 = [
    'Hat Basıncı (Bar)',
    'Su Debisi (L/sn)'
  ];

  // Deterministik PRNG (Mulberry32) — tekrarlanabilir sonuçlar için
  function createRNG(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Box-Muller Gaussian gürültü
  function randNormal(rng, mean, std) {
    let u = 0;
    let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    return mean + z * std;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /**
   * 24 saatlik gerçekçi belediye su tüketim çarpanı (Diurnal Demand Curve)
   * - Gece 01:00–05:00 arası Minimum Gece Debisi (MNF): ~0.32x–0.40x
   * - Sabah 07:00–09:00 pik: ~1.22x
   * - Öğlen 12:00–15:00 orta: ~0.95x
   * - Akşam 18:00–21:00 ana pik: ~1.42x
   */
  function getDiurnalFactor(hour) {
    const h = ((hour % 24) + 24) % 24;
    const hourly = [
      0.48, 0.36, 0.32, 0.30, 0.33, 0.45,
      0.78, 1.15, 1.26, 1.12, 1.02, 0.96,
      0.95, 0.94, 0.92, 0.96, 1.08, 1.24,
      1.38, 1.44, 1.36, 1.18, 0.92, 0.68
    ];
    const h0 = Math.floor(h);
    const h1 = (h0 + 1) % 24;
    const frac = h - h0;
    return hourly[h0] * (1 - frac) + hourly[h1] * frac;
  }

  /**
   * Verilen saat için beklenen baz debi (L/sn) ve baz basınç (Bar)
   */
  function getExpectedBaseline(hour, baseFlow) {
    const f = getDiurnalFactor(hour);
    const expectedFlow = (baseFlow || 50) * f;
    // Talep arttıkça sürtünme kaybından dolayı hat basıncı hafifçe düşer (Hazen-Williams etkisi)
    const expectedPressure = 5.05 - 0.45 * f;
    return {
      flow: expectedFlow,
      pressure: expectedPressure,
      factor: f
    };
  }

  /**
   * Fizik tabanlı 4 sınıflı veri seti üretimi
   * Özellik vektörü (6 boyut):
   *   [0] pressure   (Bar, 0.0 - 7.0)
   *   [1] flow       (L/sn, 0 - 140)
   *   [2] acoustic   (dB, 15 - 95)
   *   [3] hour       (0 - 23)
   *   [4] deltaQ     (L/sn, üst-alt sensör kütle dengesi farkı)
   *   [5] pipeAge    (Yıl, 1 - 50)
   */
  function generateDataset(seed, samplesPerClass) {
    const rng = createRNG(seed);
    const perClass = samplesPerClass || 400; // 400 x 4 = 1600 örnek
    const X = [];
    const y = [];

    for (let c = 0; c < 4; c++) {
      for (let i = 0; i < perClass; i++) {
        let hour = Math.floor(rng() * 24);
        let pipeAge = Math.round(clamp(randNormal(rng, 18, 11), 1, 50));
        const base = getExpectedBaseline(hour, 50);

        let pressure, flow, acoustic, deltaQ;

        if (c === 0) {
          // SINIF 0: NORMAL AKIŞ (Akşam 18-21 pikleri ve gece düşük akış dahil!)
          if (rng() < 0.35) {
            hour = 18 + Math.floor(rng() * 4); // 18-21 arası yoğun akşam piki
          }
          const b = getExpectedBaseline(hour, 50);
          // Akşam pikinde debi 70-88 L/sn, basınç sürtünmeyle 3.55-4.35 Bar'a inebilir (v1 bunu sızıntı sanır!)
          const peakBoost = (hour >= 18 && hour <= 21) ? randNormal(rng, 6.5, 4.0) : 0;
          flow = clamp(randNormal(rng, b.flow + peakBoost, 5.0), 12, 94);
          const peakPDrop = (hour >= 18 && hour <= 21) ? 0.35 : 0;
          pressure = clamp(randNormal(rng, b.pressure - peakPDrop, 0.22), 3.45, 5.45);
          acoustic = clamp(randNormal(rng, 24 + 0.13 * flow, 3.0), 18, 41);
          deltaQ = clamp(randNormal(rng, 0.2, 1.7), -4.5, 4.8);
          pipeAge = Math.round(clamp(randNormal(rng, 15, 9), 1, 46));
        } else if (c === 1) {
          // SINIF 1: GİZLİ / KÜÇÜK SIZINTI (Gece MNF kaçakları + eski borular)
          // Gece 00-05 saatlerinde debi 30-46 L/sn ve basınç 3.7-4.35 Bar olur — gündüz normaliyle 2B'de çakışır!
          if (rng() < 0.55) {
            hour = Math.floor(rng() * 6); // 00:00 - 05:00 MNF penceresi
          }
          const b = getExpectedBaseline(hour, 50);
          const leakFlow = clamp(randNormal(rng, 16.0, 3.8), 8.5, 25.0);
          flow = clamp(b.flow + leakFlow + randNormal(rng, 0, 2.2), 25, 102);
          const pDrop = 0.45 + 0.025 * leakFlow + randNormal(rng, 0, 0.12);
          pressure = clamp(b.pressure - pDrop, 2.85, 4.40);
          // Akustik tıslama belirgin artar (48 - 66 dB)
          acoustic = clamp(randNormal(rng, 55 + 0.30 * leakFlow, 3.5), 46, 67);
          // Kütle dengesi sapması pozitif (üst sensör fazla ölçer, alt sensöre ulaşmaz)
          deltaQ = clamp(leakFlow + randNormal(rng, 0, 1.8), 7.5, 26.0);
          pipeAge = Math.round(clamp(randNormal(rng, 30, 8), 12, 50));
        } else if (c === 2) {
          // SINIF 2: KRİTİK BORU PATLAĞI (Ani basınç çöküşü + yüksek debi + akustik pik + büyük ΔQ)
          const b = getExpectedBaseline(hour, 50);
          const burstFlow = clamp(randNormal(rng, 44, 10), 26, 72);
          flow = clamp(b.flow + burstFlow + randNormal(rng, 0, 4.0), 65, 140);
          const pDrop = 1.85 + 0.036 * burstFlow + randNormal(rng, 0, 0.25);
          pressure = clamp(b.pressure - pDrop, 0.45, 2.95);
          acoustic = clamp(randNormal(rng, 79 + 0.14 * burstFlow, 4.5), 68, 95);
          deltaQ = clamp(burstFlow * 0.92 + randNormal(rng, 0, 2.8), 24, 65);
          pipeAge = Math.round(clamp(randNormal(rng, 34, 8), 14, 50));
        } else {
          // SINIF 3: SENSÖR ARIZASI / YANLIŞ ALARM (Çapraz Doğrulama Yakalar!)
          const faultType = rng();
          const b = getExpectedBaseline(hour, 50);
          if (faultType < 0.50) {
            // Basınç sensörü kopuk / 0-1.2 Bar raporluyor ama akustik sessiz ve kütle kaybı yok!
            pressure = clamp(randNormal(rng, 0.45, 0.35), 0.0, 1.5);
            flow = clamp(randNormal(rng, b.flow, 6.0), 16, 82);
            acoustic = clamp(randNormal(rng, 26, 3.5), 18, 38);
            deltaQ = clamp(randNormal(rng, 0.0, 2.0), -4.5, 4.5);
          } else if (faultType < 0.85) {
            // Debimetre kalibrasyon kayması (aşırı yüksek 92-135 L/sn veya negatif ΔQ) ama basınç & akustik normal
            pressure = clamp(randNormal(rng, b.pressure - 0.5, 0.35), 2.9, 4.9);
            flow = clamp(randNormal(rng, 108, 12), 86, 138);
            acoustic = clamp(randNormal(rng, 27, 3.5), 18, 39);
            deltaQ = clamp(randNormal(rng, -11, 4.5), -24, 3.5);
          } else {
            // Aşırı basınç spike (5.9-7.0 Bar sensör kısa devre)
            pressure = clamp(randNormal(rng, 6.45, 0.35), 5.85, 7.0);
            flow = clamp(randNormal(rng, b.flow, 5.5), 18, 78);
            acoustic = clamp(randNormal(rng, 26, 3.5), 18, 39);
            deltaQ = clamp(randNormal(rng, -1.0, 2.5), -9, 4.0);
          }
        }

        X.push([
          Number(pressure.toFixed(2)),
          Number(flow.toFixed(1)),
          Number(acoustic.toFixed(1)),
          hour,
          Number(deltaQ.toFixed(1)),
          pipeAge
        ]);
        y.push(c);
      }
    }

    // Fisher-Yates karıştırma (shuffle)
    const idx = Array.from({ length: X.length }, (_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = idx[i];
      idx[i] = idx[j];
      idx[j] = tmp;
    }

    const sX = idx.map((i) => X[i]);
    const sy = idx.map((i) => y[i]);
    return { X: sX, y: sy };
  }

  // Gini safsızlık hesabı
  function giniFromCounts(counts, total) {
    if (total === 0) return 0;
    let sumSq = 0;
    for (let c = 0; c < counts.length; c++) {
      const p = counts[c] / total;
      sumSq += p * p;
    }
    return 1.0 - sumSq;
  }

  /**
   * Tek bir CART Karar Ağacı eğitimi (Random Forest bileşeni)
   */
  function buildDecisionTree(X, y, indices, numClasses, featureSubsetIndices, maxDepth, minSamplesSplit, rng, importancesAccum) {
    const n = indices.length;
    const counts = new Array(numClasses).fill(0);
    for (let i = 0; i < n; i++) {
      counts[y[indices[i]]]++;
    }

    // Çoğunluk sınıfı
    let bestClass = 0;
    let maxCount = -1;
    for (let c = 0; c < numClasses; c++) {
      if (counts[c] > maxCount) {
        maxCount = counts[c];
        bestClass = c;
      }
    }

    const parentGini = giniFromCounts(counts, n);
    if (maxDepth <= 0 || n < minSamplesSplit || parentGini < 1e-6) {
      return { leaf: true, prediction: bestClass, counts: counts };
    }

    // Rastgele özellik alt kümesi seçimi (m_try)
    const totalFeats = featureSubsetIndices.length;
    const mTry = Math.max(1, Math.round(Math.sqrt(totalFeats)));
    const shuffledFeats = featureSubsetIndices.slice();
    for (let i = shuffledFeats.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffledFeats[i];
      shuffledFeats[i] = shuffledFeats[j];
      shuffledFeats[j] = tmp;
    }
    const candidateFeats = shuffledFeats.slice(0, mTry);

    let bestGain = 0;
    let bestFeat = -1;
    let bestThresh = 0;

    // Her aday özellik için en iyi bölme eşiğini bul (hızlı quantile/aday örneklemeli)
    for (let fIdx = 0; fIdx < candidateFeats.length; fIdx++) {
      const f = candidateFeats[fIdx];
      // Özellik değerlerini sırala (indeks bazlı)
      const pairs = new Array(n);
      for (let i = 0; i < n; i++) {
        const row = indices[i];
        pairs[i] = { val: X[row][f], cls: y[row] };
      }
      pairs.sort((a, b) => a.val - b.val);

      const leftCounts = new Array(numClasses).fill(0);
      const rightCounts = counts.slice();

      // Maksimum ~28 aday bölme noktası kontrol ederek hem kesin hem <1ms hız
      const step = Math.max(1, Math.floor(n / 28));
      let ptr = 0;
      for (let i = 0; i < n - 1; i++) {
        const cls = pairs[i].cls;
        leftCounts[cls]++;
        rightCounts[cls]--;

        if (pairs[i].val === pairs[i + 1].val) continue;
        ptr++;
        if (step > 1 && ptr % step !== 0) continue;

        const leftN = i + 1;
        const rightN = n - leftN;
        if (leftN < 2 || rightN < 2) continue;

        const gLeft = giniFromCounts(leftCounts, leftN);
        const gRight = giniFromCounts(rightCounts, rightN);
        const weightedGini = (leftN * gLeft + rightN * gRight) / n;
        const gain = parentGini - weightedGini;

        if (gain > bestGain) {
          bestGain = gain;
          bestFeat = f;
          bestThresh = (pairs[i].val + pairs[i + 1].val) * 0.5;
        }
      }
    }

    if (bestFeat === -1 || bestGain <= 1e-6) {
      return { leaf: true, prediction: bestClass, counts: counts };
    }

    // Ağırlıklı Gini azalmasını özellik önem skoruna ekle
    if (importancesAccum) {
      importancesAccum[bestFeat] += bestGain * n;
    }

    const leftIdx = [];
    const rightIdx = [];
    for (let i = 0; i < n; i++) {
      const row = indices[i];
      if (X[row][bestFeat] <= bestThresh) {
        leftIdx.push(row);
      } else {
        rightIdx.push(row);
      }
    }

    if (leftIdx.length === 0 || rightIdx.length === 0) {
      return { leaf: true, prediction: bestClass, counts: counts };
    }

    return {
      leaf: false,
      feature: bestFeat,
      threshold: Number(bestThresh.toFixed(2)),
      gain: Number(bestGain.toFixed(4)),
      samples: n,
      left: buildDecisionTree(X, y, leftIdx, numClasses, featureSubsetIndices, maxDepth - 1, minSamplesSplit, rng, importancesAccum),
      right: buildDecisionTree(X, y, rightIdx, numClasses, featureSubsetIndices, maxDepth - 1, minSamplesSplit, rng, importancesAccum)
    };
  }

  function predictTree(node, sample) {
    let cur = node;
    while (!cur.leaf) {
      cur = sample[cur.feature] <= cur.threshold ? cur.left : cur.right;
    }
    return cur.prediction;
  }

  /**
   * 100 Ağaçlı Random Forest Modeli Sınıfı
   */
  class RandomForestModel {
    constructor(options) {
      this.nEstimators = (options && options.nEstimators) || 100;
      this.maxDepth = (options && options.maxDepth) || 6;
      this.minSamplesSplit = (options && options.minSamplesSplit) || 5;
      this.numClasses = (options && options.numClasses) || 4;
      this.featureIndices = (options && options.featureIndices) || [0, 1, 2, 3, 4, 5];
      this.featureNames = (options && options.featureNames) || FEATURE_NAMES_V2;
      this.classNames = (options && options.classNames) || CLASS_NAMES;
      this.trees = [];
      this.featureImportances = [];
    }

    fit(X, y, seed) {
      const rng = createRNG(seed || 2026);
      const n = X.length;
      const maxFeatIdx = Math.max(...this.featureIndices) + 1;
      const rawImp = new Array(maxFeatIdx).fill(0);
      this.trees = [];

      for (let t = 0; t < this.nEstimators; t++) {
        // Bootstrap örnekleme (yerine koyarak N örnek seç)
        const bootIdx = new Array(n);
        for (let i = 0; i < n; i++) {
          bootIdx[i] = Math.floor(rng() * n);
        }
        const tree = buildDecisionTree(
          X, y, bootIdx, this.numClasses,
          this.featureIndices, this.maxDepth, this.minSamplesSplit,
          rng, rawImp
        );
        this.trees.push(tree);
      }

      // Özellik önem skorlarını normalize et
      let totalImp = 0;
      for (const f of this.featureIndices) totalImp += rawImp[f];
      this.featureImportances = this.featureIndices.map((f, idx) => ({
        featureIndex: f,
        name: this.featureNames[idx],
        importance: totalImp > 0 ? rawImp[f] / totalImp : 1 / this.featureIndices.length
      }));
    }

    predictOne(sample) {
      const votes = new Array(this.numClasses).fill(0);
      for (let t = 0; t < this.trees.length; t++) {
        const cls = predictTree(this.trees[t], sample);
        votes[cls]++;
      }
      let bestClass = 0;
      let maxVotes = -1;
      for (let c = 0; c < this.numClasses; c++) {
        if (votes[c] > maxVotes) {
          maxVotes = votes[c];
          bestClass = c;
        }
      }
      const probs = votes.map((v) => v / this.trees.length);
      return {
        prediction: bestClass,
        className: this.classNames[bestClass],
        classKey: this.numClasses === 4 ? CLASS_KEYS[bestClass] : (bestClass === 0 ? 'normal' : 'burst'),
        confidence: probs[bestClass],
        votes: votes,
        probabilities: probs
      };
    }

    evaluate(XTest, yTest) {
      const K = this.numClasses;
      const cm = Array.from({ length: K }, () => new Array(K).fill(0));
      let correct = 0;

      for (let i = 0; i < XTest.length; i++) {
        const pred = this.predictOne(XTest[i]).prediction;
        const truth = yTest[i];
        cm[truth][pred]++;
        if (pred === truth) correct++;
      }

      const accuracy = XTest.length > 0 ? correct / XTest.length : 0;
      const perClass = [];
      let f1Sum = 0;
      for (let c = 0; c < K; c++) {
        const tp = cm[c][c];
        let fp = 0;
        let fn = 0;
        for (let j = 0; j < K; j++) {
          if (j !== c) {
            fp += cm[j][c];
            fn += cm[c][j];
          }
        }
        const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
        const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
        const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
        f1Sum += f1;
        perClass.push({
          classIndex: c,
          name: this.classNames[c],
          tp, fp, fn,
          precision, recall, f1
        });
      }

      return {
        accuracy,
        macroF1: f1Sum / K,
        totalSamples: XTest.length,
        correctSamples: correct,
        confusionMatrix: cm,
        perClass
      };
    }

    /**
     * Bir karar ağacını okunabilir Türkçe kural dizisine çevirir (XAI Ağaç İnceleyici)
     */
    describeTree(treeIndex, maxLines) {
      const tree = this.trees[clamp(treeIndex, 0, this.trees.length - 1)];
      const lines = [];
      const limit = maxLines || 22;

      const walk = (node, depth, branchLabel) => {
        if (lines.length >= limit) return;
        const indent = '  '.repeat(depth);
        if (node.leaf) {
          lines.push({
            depth,
            isLeaf: true,
            branch: branchLabel,
            text: `${indent}${branchLabel ? branchLabel + ' → ' : ''}KARAR: ${this.classNames[node.prediction]} (oy: ${node.counts[node.prediction]}/${node.counts.reduce((a, b) => a + b, 0)})`,
            classIndex: node.prediction
          });
          return;
        }
        const featName = this.featureNames[this.featureIndices.indexOf(node.feature)] || `F${node.feature}`;
        lines.push({
          depth,
          isLeaf: false,
          branch: branchLabel,
          text: `${indent}${branchLabel ? branchLabel + ' → ' : ''}EĞER ${featName} ≤ ${node.threshold} ?  [örnek: ${node.samples}, gini kazancı: ${node.gain}]`
        });
        walk(node.left, depth + 1, 'EVET (≤)');
        walk(node.right, depth + 1, 'HAYIR (>)');
      };

      walk(tree, 0, '');
      return lines;
    }
  }

  /**
   * Mühendislik XAI (Explainable AI) Açıklama Üretici
   * Kullanıcının ve hocanın "Model neden bu kararı verdi?" sorusunu anında yanıtlar.
   */
  function explainPrediction(sample, result) {
    const [pressure, flow, acoustic, hour, deltaQ, pipeAge] = sample;
    const base = getExpectedBaseline(hour, 50);
    const reasons = [];

    const pDiff = pressure - base.pressure;
    const qDiff = flow - base.flow;

    if (result.prediction === 0) {
      reasons.push(`Hat basıncı (${pressure.toFixed(2)} Bar), saat ${String(hour).padStart(2, '0')}:00 için beklenen ~${base.pressure.toFixed(2)} Bar seviyesinde dengeli.`);
      if (hour >= 18 && hour <= 21 && flow > 62) {
        reasons.push(`Akşam pik tüketim saati (${hour}:00) olduğundan ${flow.toFixed(1)} L/sn debi normal şehir tüketimi olarak sınıflandırıldı — yanlış alarm engellendi.`);
      } else {
        reasons.push(`Debi (${flow.toFixed(1)} L/sn) ve üst-alt kütle dengesi (ΔQ = ${deltaQ >= 0 ? '+' : ''}${deltaQ.toFixed(1)} L/sn) olağan sınırda.`);
      }
      reasons.push(`Akustik sensör (${acoustic.toFixed(0)} dB) boru kaçak titreşimi bildirmiyor.`);
    } else if (result.prediction === 1) {
      if (hour <= 5) {
        reasons.push(`Gece MNF Anomalisi (${String(hour).padStart(2, '0')}:00): Minimum gece debisi ~${base.flow.toFixed(0)} L/sn olmalıyken ${flow.toFixed(1)} L/sn ölçüldü (+${Math.max(0, qDiff).toFixed(1)} L/sn fazlalık).`);
      } else {
        reasons.push(`Üst ve alt sensör arasında ΔQ = +${deltaQ.toFixed(1)} L/sn net su kaybı tespit edildi.`);
      }
      reasons.push(`Akustik boru sensörü ${acoustic.toFixed(0)} dB seviyesinde sürekli tıslama/sızıntı frekansı yakaladı.`);
      reasons.push(`Hat basıncında ${Math.abs(pDiff).toFixed(2)} Bar düşüş ve boru yaşı (${pipeAge} yıl) mikro çatlak riskini doğruluyor.`);
    } else if (result.prediction === 2) {
      reasons.push(`KRİTİK BASINÇ ÇÖKÜŞÜ: Hat basıncı ${pressure.toFixed(2)} Bar seviyesine geriledi (beklenen ~${base.pressure.toFixed(2)} Bar).`);
      reasons.push(`ANİ DEBİ VE KÜTLE KAYBI: Akış ${flow.toFixed(1)} L/sn'ye fırladı; komşu hatla fark ΔQ = +${deltaQ.toFixed(1)} L/sn.`);
      reasons.push(`AKUSTİK PATLAK İMZASI: ${acoustic.toFixed(0)} dB yüksek enerjili fışkırma/titreşim sinyali — acil vana izolasyonu önerilir.`);
    } else {
      if (pressure < 1.3 && acoustic < 42) {
        reasons.push(`ÇAPRAZ DOĞRULAMA UYARISI: Basınç sensörü ${pressure.toFixed(2)} Bar (kopuk/sıfır) bildiriyor ancak akustik ses (${acoustic.toFixed(0)} dB) sessiz ve kütle kaybı (ΔQ=${deltaQ.toFixed(1)}) yok!`);
      } else if (pressure > 5.7) {
        reasons.push(`ÇAPRAZ DOĞRULAMA UYARISI: Basınç değeri (${pressure.toFixed(2)} Bar) fiziksel pompa üst sınırını aşıyor — sensör kısa devre / kalibrasyon hatası.`);
      } else {
        reasons.push(`ÇAPRAZ DOĞRULAMA UYARISI: Debi (${flow.toFixed(1)} L/sn) ile hat basıncı (${pressure.toFixed(2)} Bar) ve akustik (${acoustic.toFixed(0)} dB) fiziksel olarak çelişiyor.`);
      }
      reasons.push(`Otomatik vana kapatma BLOKLANDI: Sensör arızası nedeniyle gereksiz su kesintisi önlendi, kalibrasyon ekibi önerildi.`);
    }

    return reasons;
  }

  /**
   * Hem v2 (6 özellik / 4 sınıf) hem v1 (2 özellik / 2 sınıf) modellerini eğitip döndürür
   */
  function trainBothModels(seed) {
    const t0 = performance.now();
    const s = seed || 2026;
    const dataset = generateDataset(s, 400); // 1600 örnek
    const splitIdx = Math.floor(dataset.X.length * 0.8); // 1280 train, 320 test

    const XTrain = dataset.X.slice(0, splitIdx);
    const yTrain = dataset.y.slice(0, splitIdx);
    const XTest = dataset.X.slice(splitIdx);
    const yTest = dataset.y.slice(splitIdx);

    // 1) Yeni v2 Modeli: 6 Özellik, 4 Sınıf, 100 Ağaç
    const modelV2 = new RandomForestModel({
      nEstimators: 100,
      maxDepth: 6,
      minSamplesSplit: 5,
      numClasses: 4,
      featureIndices: [0, 1, 2, 3, 4, 5],
      featureNames: FEATURE_NAMES_V2,
      classNames: CLASS_NAMES
    });
    modelV2.fit(XTrain, yTrain, s + 11);
    const metricsV2 = modelV2.evaluate(XTest, yTest);

    // 2) Eski v1 Modeli: Sadece Basınç + Debi (2 Özellik), İkili Sınıf (0=Normal, 1=Tehlike)
    // Gerçekçi kıyas: v1 ilk sürümde yalnızca standart gündüz Normal (akşam piksiz) vs Kaçak/Patlak
    // verisiyle eğitilmişti; ne "Sensör Arızası" sınıfını biliyordu ne de gece MNF/akşam pik ayrımını!
    const XTrainV1 = [];
    const yTrainV1 = [];
    for (let i = 0; i < XTrain.length; i++) {
      const cls = yTrain[i];
      const hr = XTrain[i][3];
      if (cls === 3) continue; // v1 sensör arızası sınıfını hiç görmedi
      if (cls === 0 && hr >= 18 && hr <= 21) continue; // v1 akşam pikini normal diye öğrenmedi
      if (cls === 1 && hr <= 5) continue; // v1 gece düşük debili MNF kaçağını öğrenmedi
      XTrainV1.push(XTrain[i]);
      yTrainV1.push(cls === 0 ? 0 : 1);
    }

    const yTestBin = yTest.map((c) => (c === 1 || c === 2 ? 1 : 0));

    const modelV1 = new RandomForestModel({
      nEstimators: 100,
      maxDepth: 5,
      minSamplesSplit: 6,
      numClasses: 2,
      featureIndices: [0, 1],
      featureNames: FEATURE_NAMES_V1,
      classNames: ['NORMAL (Sızıntı Yok)', 'TEHLİKE (Sızıntı / Arıza)']
    });
    modelV1.fit(XTrainV1, yTrainV1, s + 77);
    const metricsV1 = modelV1.evaluate(XTest, yTestBin);

    // Ek karşılaştırma: v1'in özellikle "Akşam Pik", "Gece MNF Sızıntı" ve "Sensör Arızası" üzerindeki hata oranı
    let sensorFaultFalseAlarmsV1 = 0;
    let sensorFaultTotal = 0;
    let sensorFaultFalseAlarmsV2 = 0;
    let minorLeakCaughtV1 = 0;
    let minorLeakCaughtV2 = 0;
    let minorLeakTotal = 0;

    for (let i = 0; i < XTest.length; i++) {
      const truth = yTest[i];
      const p1 = modelV1.predictOne(XTest[i]).prediction;
      const p2 = modelV2.predictOne(XTest[i]).prediction;

      if (truth === 3) {
        sensorFaultTotal++;
        if (p1 === 1) sensorFaultFalseAlarmsV1++;
        if (p2 === 1 || p2 === 2) sensorFaultFalseAlarmsV2++;
      }
      if (truth === 1) {
        minorLeakTotal++;
        if (p1 === 1) minorLeakCaughtV1++;
        if (p2 === 1 || p2 === 2) minorLeakCaughtV2++;
      }
    }

    const trainMs = Math.round(performance.now() - t0);

    return {
      seed: s,
      trainMs,
      datasetSize: dataset.X.length,
      trainSize: XTrain.length,
      testSize: XTest.length,
      modelV2,
      metricsV2,
      modelV1,
      metricsV1,
      comparison: {
        v1Accuracy: metricsV1.accuracy,
        v2Accuracy: metricsV2.accuracy,
        v1FalseAlarmOnFault: sensorFaultTotal > 0 ? sensorFaultFalseAlarmsV1 / sensorFaultTotal : 0,
        v2FalseAlarmOnFault: sensorFaultTotal > 0 ? sensorFaultFalseAlarmsV2 / sensorFaultTotal : 0,
        v1MinorLeakRecall: minorLeakTotal > 0 ? minorLeakCaughtV1 / minorLeakTotal : 0,
        v2MinorLeakRecall: minorLeakTotal > 0 ? minorLeakCaughtV2 / minorLeakTotal : 0
      }
    };
  }

  global.AquaRF = {
    CLASS_NAMES,
    CLASS_SHORT,
    CLASS_KEYS,
    FEATURE_NAMES_V2,
    FEATURE_NAMES_V1,
    getDiurnalFactor,
    getExpectedBaseline,
    explainPrediction,
    trainBothModels
  };
})(window);
