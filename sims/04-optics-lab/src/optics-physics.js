/**
 * 高二物理 · 纯物理光学核心引擎（零 DOM 耦合）
 * 包含光谱 RGB 映射、精确双波叠加、白光光谱积分、肥皂膜、劈尖验平与增反增透膜解析模型。
 */
// === PHYSICS_ENGINE_START ===
const OpticsPhysics = (function () {
  'use strict';

  const N_AIR = 1.0;
  const N_SOAP = 1.33;
  const N_COATING_FILM = 1.38;
  const N_COATING_GLASS = 1.52;

  const RGB_CHANNELS = [
    { id: 'R', label: '红光 650 nm', wl: 650, color: '#ef4444' },
    { id: 'G', label: '绿光 530 nm', wl: 530, color: '#22c55e' },
    { id: 'B', label: '蓝光 460 nm', wl: 460, color: '#3b82f6' },
  ];

  function wavelengthToRGB(wlNm) {
    let r = 0;
    let g = 0;
    let b = 0;
    if (wlNm >= 380 && wlNm < 440) {
      r = -(wlNm - 440) / (440 - 380);
      b = 1;
    } else if (wlNm >= 440 && wlNm < 490) {
      g = (wlNm - 440) / (490 - 440);
      b = 1;
    } else if (wlNm >= 490 && wlNm < 510) {
      g = 1;
      b = -(wlNm - 510) / (510 - 490);
    } else if (wlNm >= 510 && wlNm < 580) {
      r = (wlNm - 510) / (580 - 510);
      g = 1;
    } else if (wlNm >= 580 && wlNm < 645) {
      r = 1;
      g = -(wlNm - 645) / (645 - 580);
    } else if (wlNm >= 645 && wlNm <= 750) {
      r = 1;
    }

    let factor = 1.0;
    if (wlNm >= 380 && wlNm < 420) {
      factor = 0.3 + (0.7 * (wlNm - 380)) / (420 - 380);
    } else if (wlNm > 700 && wlNm <= 750) {
      factor = 0.3 + (0.7 * (750 - wlNm)) / (750 - 700);
    }

    const gamma = 0.8;
    const conv = (c) => (c <= 0 ? 0 : Math.round(255 * Math.pow(c * factor, gamma)));
    return [conv(r), conv(g), conv(b)];
  }

  function monoIntensity(opdNm, lambdaNm, halfWaveLoss) {
    const phase = (2 * Math.PI * opdNm) / lambdaNm + (halfWaveLoss ? Math.PI : 0);
    const c = Math.cos(phase * 0.5);
    return c * c;
  }

  /**
   * 精确双波逐点叠加：保留 cos(Δφ/2) 的正负号，避免 [π, 3π] 等区间合成波倒相 180°。
   */
  function superposeTwoWaves(theta, phi1, phi2) {
    const y1 = Math.sin(theta - phi1);
    const y2 = Math.sin(theta - phi2);
    const ySum = y1 + y2;
    const signedFactor = 2 * Math.cos((phi2 - phi1) * 0.5);
    return { y1, y2, ySum, signedFactor };
  }

  const WHITE_SAMPLES = [];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let wl = 400; wl <= 700; wl += 10) {
    const rgb = wavelengthToRGB(wl);
    WHITE_SAMPLES.push({ wl, r: rgb[0], g: rgb[1], b: rgb[2] });
    sumR += rgb[0];
    sumG += rgb[1];
    sumB += rgb[2];
  }

  function whiteThinFilmRGB(opdNm, halfWaveLoss) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < WHITE_SAMPLES.length; i++) {
      const s = WHITE_SAMPLES[i];
      const inten = monoIntensity(opdNm, s.wl, halfWaveLoss);
      r += s.r * inten;
      g += s.g * inten;
      b += s.b * inten;
    }
    const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return [
      clampByte((r / sumR) * 255 * 1.15),
      clampByte((g / sumG) * 255 * 1.15),
      clampByte((b / sumB) * 255 * 1.15),
    ];
  }

  function whiteSpectrumProfile(opdNm, halfWaveLoss) {
    return WHITE_SAMPLES.map((s) => ({
      wl: s.wl,
      rgb: [s.r, s.g, s.b],
      intensity: monoIntensity(opdNm, s.wl, halfWaveLoss),
    }));
  }

  // ==================== 模块 01：肥皂薄膜 ====================
  function soapThicknessNm(yNorm, drainFactor) {
    const y = Math.max(0, Math.min(1, yNorm));
    const f = Math.max(0.05, Math.min(1, drainFactor));
    const minD = 6 * f;
    const maxD = 1550 * f;
    const profile = 0.25 * y + 0.75 * y * y;
    return minD + (maxD - minD) * (0.55 * y + 0.45 * profile);
  }

  function evaluateSoapAt(yNorm, drainFactor, lambdaNm, halfWaveLoss) {
    const dNm = soapThicknessNm(yNorm, drainFactor);
    const opdNm = 2 * N_SOAP * dNm;
    const lambdaMed = lambdaNm / N_SOAP;
    const ratio2d = (2 * dNm) / lambdaMed;
    const opdPhase = 2 * Math.PI * ratio2d;
    // 真实物理中半波损失发生在前表面 AA'（波 1：空气 -> 肥皂膜）
    const phi1 = halfWaveLoss ? Math.PI : 0;
    const phi2 = opdPhase;
    const deltaPhi = phi2 - phi1;
    const c = Math.cos(deltaPhi * 0.5);
    const intensity = c * c;
    return {
      dNm,
      opdNm,
      lambdaMed,
      ratio2d,
      opdPhase,
      phi1,
      phi2,
      deltaPhi,
      intensity,
    };
  }

  // ==================== 模块 02：光学验平（劈尖空气膜） ====================
  function clampFlatnessDefectNm(u, shimUm, rawDefectNm) {
    const uClamped = Math.max(0, Math.min(1, u));
    const baseGapNm = shimUm * 1000 * uClamped;
    const maxConvexNm = baseGapNm * 0.88;
    const minConcaveNm = -750;
    return Math.max(minConcaveNm, Math.min(maxConvexNm, rawDefectNm));
  }

  function evaluateFlatnessAt(u, shimUm, rawDefectNm, lambdaNm) {
    const uClamped = Math.max(0, Math.min(1, u));
    const baseGapNm = shimUm * 1000 * uClamped;
    const effectiveDefectNm = clampFlatnessDefectNm(uClamped, shimUm, rawDefectNm);
    const airGapNm = baseGapNm - effectiveDefectNm;
    const opdNm = 2 * airGapNm;
    const ratio2d = opdNm / lambdaNm;
    const opdPhase = 2 * Math.PI * ratio2d;
    const phi1 = 0;
    const phi2 = opdPhase + Math.PI;
    const deltaPhi = phi2 - phi1;
    const c = Math.cos(deltaPhi * 0.5);
    const intensity = c * c;
    const shimHalfWaves = (shimUm * 1000) / (lambdaNm * 0.5);
    return {
      baseGapNm,
      effectiveDefectNm,
      airGapNm,
      opdNm,
      ratio2d,
      opdPhase,
      phi1,
      phi2,
      deltaPhi,
      intensity,
      shimHalfWaves,
    };
  }

  // ==================== 模块 03：增反与增透膜 ====================
  function evaluateCoating(dNm, lambda0Nm, n0 = N_AIR, n1 = N_COATING_FILM, n2 = N_COATING_GLASS) {
    const lambdaMed = lambda0Nm / n1;
    const ratio = dNm / lambdaMed;
    const opdNm = 2 * n1 * dNm;
    const opdPhase = 2 * Math.PI * (2 * ratio);
    const hw1 = n1 > n0 ? Math.PI : 0;
    const hw2 = n2 > n1 ? Math.PI : 0;
    const phi1 = hw1;
    const phi2 = opdPhase + hw2;
    const deltaPhi = phi2 - phi1;
    const c = Math.cos(deltaPhi * 0.5);
    const refFactor = c * c;
    const schematicReflectPct = Math.round(refFactor * 85);
    const schematicTransmitPct = 100 - schematicReflectPct;

    // 真实正入射单层膜 Airy / Fresnel 反射率与透射率
    const r1 = (n0 - n1) / (n0 + n1);
    const r2 = (n1 - n2) / (n1 + n2);
    const cosDelta = Math.cos(opdPhase);
    const num = r1 * r1 + r2 * r2 + 2 * r1 * r2 * cosDelta;
    const den = 1 + r1 * r1 * r2 * r2 + 2 * r1 * r2 * cosDelta;
    const fresnelReflectance = num / den;
    const fresnelTransmittance = 1 - fresnelReflectance;

    return {
      lambdaMed,
      ratio,
      opdNm,
      opdPhase,
      phi1,
      phi2,
      deltaPhi,
      refFactor,
      schematicReflectPct,
      schematicTransmitPct,
      fresnelReflectance,
      fresnelTransmittance,
    };
  }

  function classifyCoatingSubmission(dNm, lambda0Nm, missionType, n1 = N_COATING_FILM, tolNm = 9) {
    const lambdaMed = lambda0Nm / n1;
    const targetRatio = missionType === 'ar' ? 0.25 : 0.5;
    const targetD = lambdaMed * targetRatio;
    const errNm = Math.abs(dNm - targetD);
    const ratio = dNm / lambdaMed;

    if (errNm <= tolNm) {
      return { status: 'pass', targetD, errNm, ratio };
    }

    const k = missionType === 'ar'
      ? Math.max(1, Math.round(2 * ratio - 0.5))
      : Math.max(1, Math.round(2 * ratio - 1));
    const higherRatio = (missionType === 'ar' ? 0.25 : 0.5) + 0.5 * k;
    if (Math.abs(ratio - higherRatio) <= 0.065) {
      return {
        status: 'higher_order',
        order: k + 1,
        matchedRatio: higherRatio,
        targetD,
        errNm,
        ratio,
      };
    }

    return { status: 'fail', targetD, errNm, ratio };
  }

  function pickCoatingChallengeStartD(lambda0Nm, missionType, n1 = N_COATING_FILM, rng = Math.random) {
    const lambdaMed = lambda0Nm / n1;
    const targetRatio = missionType === 'ar' ? 0.25 : 0.5;
    const targetD = lambdaMed * targetRatio;

    for (let i = 0; i < 40; i++) {
      const candidate = 40 + Math.floor(rng() * 281);
      if (Math.abs(candidate - targetD) >= 32) {
        const cls = classifyCoatingSubmission(candidate, lambda0Nm, missionType, n1, 9);
        if (cls.status === 'fail') {
          return candidate;
        }
      }
    }
    return Math.max(40, Math.min(320, Math.round(targetD + 55)));
  }

  return {
    N_AIR,
    N_SOAP,
    N_COATING_FILM,
    N_COATING_GLASS,
    RGB_CHANNELS,
    wavelengthToRGB,
    monoIntensity,
    superposeTwoWaves,
    whiteThinFilmRGB,
    whiteSpectrumProfile,
    soapThicknessNm,
    evaluateSoapAt,
    clampFlatnessDefectNm,
    evaluateFlatnessAt,
    evaluateCoating,
    classifyCoatingSubmission,
    pickCoatingChallengeStartD,
  };
})();
// === PHYSICS_ENGINE_END ===

if (typeof window !== 'undefined') {
  window.OpticsPhysics = OpticsPhysics;
}
