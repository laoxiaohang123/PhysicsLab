/**
 * 模块 02：光学验平（劈尖空气膜干涉 · 头凹屁股凸）
 * 薄片厚度采用真实物理微米单位（0.90–4.20 μm），严格保证 2d 光程差、波长耦合与防穿模。
 */
(function () {
  'use strict';

  const Physics = window.OpticsPhysics;
  const Render = window.OpticsRender;
  const App = window.OpticsApp;

  const GRID_N = 120;

  const state = {
    brush: 'concave',
    shimUm: 1.83,
    wavelength: 610,
    profileNm: new Float32Array(GRID_N),
    painting: false,
    draggingProbe: false,
    probeU: 0.35,
    time: 0,
    frontTime: 0,
    challengeMode: false,
    challengeAnswer: null,
    challengeSpotX: 0.5,
    challengeRevealed: false,
    streak: 0,
    layout: null,
    dirty: true,
    fringeCache: null,
  };

  let canvas;
  let badgeEl;
  let shimInput;
  let shimVal;
  let wlInput;
  let wlVal;
  let challengeBtn;
  let challengeBar;
  let guessBtnsWrap;
  let feedbackEl;
  let feedbackText;
  let nextBtn;
  let streakEl;
  let toolsGroup;
  let presetsGroup;

  function updateShimReadout() {
    const halfWaves = (state.shimUm * 1000) / (state.wavelength * 0.5);
    shimVal.textContent = `${state.shimUm.toFixed(2)} μm (${halfWaves.toFixed(1)} λ/2)`;
  }

  function init() {
    canvas = document.getElementById('canvas-flatness');
    badgeEl = document.getElementById('flatness-status-badge');
    shimInput = document.getElementById('flatness-shim');
    shimVal = document.getElementById('flatness-shim-val');
    wlInput = document.getElementById('flatness-wl');
    wlVal = document.getElementById('flatness-wl-val');

    challengeBtn = document.getElementById('flatness-challenge-btn');
    challengeBar = document.getElementById('flatness-challenge-bar');
    guessBtnsWrap = document.getElementById('flatness-guess-btns');
    feedbackEl = document.getElementById('flatness-feedback');
    feedbackText = document.getElementById('flatness-feedback-text');
    nextBtn = document.getElementById('flatness-next-btn');
    streakEl = document.getElementById('flatness-streak');
    toolsGroup = document.getElementById('flatness-tools-group');
    presetsGroup = document.getElementById('flatness-presets-group');

    applyPreset('classic');
    updateShimReadout();

    document.querySelectorAll('#flatness-brush-mode .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#flatness-brush-mode .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.brush = btn.dataset.brush;
      });
    });

    document.querySelectorAll('#panel-flatness [data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    shimInput.addEventListener('input', () => {
      state.shimUm = Number(shimInput.value);
      state.dirty = true;
      updateShimReadout();
    });

    wlInput.addEventListener('input', () => {
      state.wavelength = Number(wlInput.value);
      wlVal.textContent = `${state.wavelength} nm`;
      state.dirty = true;
      updateShimReadout();
    });

    challengeBtn.addEventListener('click', toggleChallenge);

    document.querySelectorAll('#flatness-guess-btns .guess-btn').forEach((btn) => {
      btn.addEventListener('click', () => handleGuess(btn.dataset.guess));
    });

    nextBtn.addEventListener('click', nextChallengeRound);

    const sculptAt = (x, y) => {
      if (state.challengeMode || !state.layout) return;
      const { plateX, plateW, plateBY } = state.layout;
      if (x >= plateX && x <= plateX + plateW && Math.abs(y - plateBY) <= 64) {
        const u = (x - plateX) / plateW;
        const centerIdx = u * (GRID_N - 1);
        const radius = 8.5;
        for (let i = 2; i < GRID_N - 2; i++) {
          const dist = Math.abs(i - centerIdx);
          if (dist < radius * 2.4) {
            const wgt = Math.exp(-(dist * dist) / (2 * (radius * 0.55) * (radius * 0.55)));
            const uNode = i / (GRID_N - 1);
            if (state.brush === 'concave') {
              state.profileNm[i] = Math.max(-680, state.profileNm[i] - 46 * wgt);
            } else if (state.brush === 'convex') {
              const rawNext = state.profileNm[i] + 46 * wgt;
              state.profileNm[i] = Physics.clampFlatnessDefectNm(uNode, state.shimUm, rawNext);
            } else {
              state.profileNm[i] *= 1 - 0.35 * wgt;
            }
          }
        }
        state.dirty = true;
      }
    };

    const moveProbeTo = (x) => {
      if (!state.layout) return;
      const { plateX, plateW } = state.layout;
      state.probeU = Math.max(0.06, Math.min(0.94, (x - plateX) / plateW));
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!state.layout) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const { topBox } = state.layout;

      if (!state.challengeMode && y >= topBox.y && y <= topBox.y + topBox.h) {
        state.draggingProbe = true;
        canvas.setPointerCapture(e.pointerId);
        moveProbeTo(x);
      } else if (!state.challengeMode) {
        state.painting = true;
        canvas.setPointerCapture(e.pointerId);
        sculptAt(x, y);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!state.layout) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (state.draggingProbe) {
        moveProbeTo(x);
      } else if (state.painting) {
        sculptAt(x, y);
      } else if (!state.challengeMode) {
        const { topBox, plateX, plateW, plateBY } = state.layout;
        if (y >= topBox.y && y <= topBox.y + topBox.h && x >= plateX && x <= plateX + plateW) {
          canvas.style.cursor = 'ew-resize';
        } else if (x >= plateX && x <= plateX + plateW && Math.abs(y - plateBY) <= 64) {
          canvas.style.cursor = 'crosshair';
        } else {
          canvas.style.cursor = 'default';
        }
      } else {
        canvas.style.cursor = 'default';
      }
    });

    const stopPointer = () => {
      state.painting = false;
      state.draggingProbe = false;
    };
    canvas.addEventListener('pointerup', stopPointer);
    canvas.addEventListener('pointercancel', stopPointer);

    badgeEl.textContent = '拖动上方红线探针看空气膜光程差 · 拖动下方待测板 B 雕出凹坑或凸起';
  }

  function onLeave() {
    state.painting = false;
    state.draggingProbe = false;
  }

  function replay() {
    state.frontTime = 0;
  }

  function applyPreset(name) {
    state.profileNm.fill(0);
    if (name === 'classic') {
      addGaussianDefect(0.35, -360, 0.065);
      addGaussianDefect(0.68, +360, 0.065);
    }
    state.dirty = true;
  }

  function addGaussianDefect(centerU, ampNm, sigmaU) {
    for (let i = 0; i < GRID_N; i++) {
      const u = i / (GRID_N - 1);
      const du = u - centerU;
      state.profileNm[i] += ampNm * Math.exp(-(du * du) / (2 * sigmaU * sigmaU));
    }
    state.dirty = true;
  }

  function toggleChallenge() {
    state.challengeMode = !state.challengeMode;
    challengeBtn.classList.toggle('active', state.challengeMode);
    challengeBtn.textContent = state.challengeMode ? '✕ 退出挑战' : '🎯 盲盒验平';
    challengeBar.classList.toggle('hidden', !state.challengeMode);
    toolsGroup.classList.toggle('hidden', state.challengeMode);
    presetsGroup.classList.toggle('hidden', state.challengeMode);

    if (state.challengeMode) {
      state.streak = 0;
      streakEl.textContent = '0';
      badgeEl.textContent = '盲盒验平模式 · 剖面已遮挡，凭条纹弯曲判断凹凸';
      nextChallengeRound();
    } else {
      badgeEl.textContent = '拖动上方红线探针看空气膜光程差 · 拖动下方待测板 B 雕出凹坑或凸起';
      applyPreset('classic');
      state.frontTime = 0;
      App.requestPlay();
    }
  }

  function nextChallengeRound() {
    state.profileNm.fill(0);
    state.challengeRevealed = false;
    state.challengeAnswer = Math.random() < 0.5 ? 'concave' : 'convex';
    state.challengeSpotX = 0.38 + Math.random() * 0.32;
    state.probeU = state.challengeSpotX;

    const maxSafeConvex = 0.65 * state.shimUm * 1000 * state.challengeSpotX;
    const rawAmp = (1.0 + Math.random() * 0.45) * (state.wavelength * 0.5);
    const ampNm = state.challengeAnswer === 'concave'
      ? -Math.min(520, rawAmp)
      : Math.min(maxSafeConvex, rawAmp);
    addGaussianDefect(state.challengeSpotX, ampNm, 0.068);

    guessBtnsWrap.classList.remove('hidden');
    feedbackEl.classList.add('hidden');
    feedbackEl.classList.remove('ok', 'err');
  }

  function handleGuess(guess) {
    if (state.challengeRevealed) return;
    state.challengeRevealed = true;
    state.frontTime = 0;
    App.requestPlay();
    const correct = guess === state.challengeAnswer;
    if (correct) {
      state.streak += 1;
      feedbackText.textContent =
        state.challengeAnswer === 'concave'
          ? '✓ 正确！条纹偏向“头”→ 此处凹陷'
          : '✓ 正确！条纹偏向“屁股”→ 此处凸起';
      feedbackEl.classList.add('ok');
    } else {
      state.streak = 0;
      feedbackText.textContent =
        state.challengeAnswer === 'concave'
          ? '✕ 错了！条纹偏向“头”→ 实际为凹陷'
          : '✕ 错了！条纹偏向“屁股”→ 实际为凸起';
      feedbackEl.classList.add('err');
    }
    streakEl.textContent = String(state.streak);
    guessBtnsWrap.classList.add('hidden');
    feedbackEl.classList.remove('hidden');
  }

  function sampleProfileNm(u) {
    const f = Math.max(0, Math.min(GRID_N - 1, u * (GRID_N - 1)));
    const i0 = Math.floor(f);
    const i1 = Math.min(GRID_N - 1, i0 + 1);
    const t = f - i0;
    return state.profileNm[i0] * (1 - t) + state.profileNm[i1] * t;
  }

  function getCachedTopFringeCanvas(plateW, viewH, monoRGB) {
    const imgW = Math.max(140, Math.floor(plateW / 2));
    const imgH = Math.max(56, Math.floor(viewH / 2));
    const metaKey = `${imgW}|${imgH}|${state.shimUm.toFixed(3)}|${state.wavelength}`;

    if (!state.dirty && state.fringeCache && state.fringeCache.metaKey === metaKey) {
      return state.fringeCache.canvas;
    }

    const off = (state.fringeCache && state.fringeCache.canvas) || document.createElement('canvas');
    off.width = imgW;
    off.height = imgH;
    const octx = off.getContext('2d');
    const imgData = octx.createImageData(imgW, imgH);
    const data = imgData.data;

    for (let px = 0; px < imgW; px++) {
      const u = px / Math.max(1, imgW - 1);
      const rawDefectCenter = sampleProfileNm(u);
      for (let py = 0; py < imgH; py++) {
        const vNorm = (py / Math.max(1, imgH - 1) - 0.5) * 2;
        const yWeight = Math.exp(-(vNorm * vNorm) / (2 * 0.34 * 0.34));
        const ev = Physics.evaluateFlatnessAt(u, state.shimUm, rawDefectCenter * yWeight, state.wavelength);

        const idx = (py * imgW + px) * 4;
        data[idx] = Math.round(monoRGB[0] * ev.intensity);
        data[idx + 1] = Math.round(monoRGB[1] * ev.intensity);
        data[idx + 2] = Math.round(monoRGB[2] * ev.intensity);
        data[idx + 3] = 255;
      }
    }
    octx.putImageData(imgData, 0, 0);
    state.dirty = false;
    state.fringeCache = { metaKey, canvas: off };
    return off;
  }

  function step(dt) {
    state.time += dt;
    state.frontTime += dt;
  }

  function render() {
    const { ctx, w, h } = Render.syncCanvasSize(canvas);
    ctx.clearRect(0, 0, w, h);

    const pad = 20;
    const topOffset = 52;
    const bottomReserve = state.challengeMode ? 76 : 16;
    const usableH = Math.max(240, h - topOffset - bottomReserve);
    const usableW = Math.max(480, w - pad * 2);

    const topBoxH = Math.floor(usableH * 0.45);
    const botBoxH = usableH - topBoxH - 14;
    const topBox = { x: pad, y: topOffset, w: usableW, h: topBoxH };
    const botBox = { x: pad, y: topOffset + topBoxH + 14, w: usableW, h: botBoxH };

    Render.drawPanelBox(ctx, topBox.x, topBox.y, topBox.w, topBox.h, '俯视观测 · 干涉条纹（拖动红线探针同步看下方光波）');
    Render.drawPanelBox(ctx, botBox.x, botBox.y, botBox.w, botBox.h, '侧视剖面 · 空气膜 2d 光程差与双波反射');

    const plateX = pad + Math.max(94, Math.floor(usableW * 0.10));
    const plateW = Math.min(600, Math.max(260, Math.floor(usableW * 0.50)));
    const monoRGB = Physics.wavelengthToRGB(state.wavelength);

    // ==================== 1. 上半区：俯视干涉条纹 ====================
    const viewY = topBox.y + 40;
    const viewH = Math.max(60, topBox.h - 54);
    const viewCy = viewY + viewH * 0.5;

    ctx.save();
    ctx.beginPath();
    Render.roundRect(ctx, plateX, viewY, plateW, viewH, 14);
    ctx.save();
    ctx.clip();

    const fringeCanvas = getCachedTopFringeCanvas(plateW, viewH, monoRGB);
    ctx.drawImage(fringeCanvas, plateX, viewY, plateW, viewH);
    ctx.restore();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2;
    Render.roundRect(ctx, plateX, viewY, plateW, viewH, 14);
    ctx.stroke();

    ctx.font = '800 17px "PingFang SC", sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('头 (薄)', plateX - 14, viewCy);

    ctx.fillStyle = '#f59e0b';
    ctx.textAlign = 'left';
    ctx.fillText('屁股 (厚)', plateX + plateW + 14, viewCy);

    const probeX = plateX + state.probeU * plateW;

    if (state.challengeMode) {
      const targetPx = plateX + state.challengeSpotX * plateW;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(targetPx, viewCy, 25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#facc15';
      ctx.font = '800 16px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('P', targetPx, viewCy - 34);
    } else {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(probeX, viewY - 4);
      ctx.lineTo(probeX, viewY + viewH + 14);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(probeX, viewY - 4, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    // ==================== 2. 下半区：侧视剖面 + 防穿模空气隙 + 波前逐段推进 ====================
    const plateBY = botBox.y + botBox.h * 0.74;
    const plateThick = 24;
    const shimVisualH = 20 + ((state.shimUm - 0.9) / (4.2 - 0.9)) * 42;
    const nmToPx = shimVisualH / (state.shimUm * 1000);
    state.layout = { topBox, plateX, plateW, plateBY };

    const getPlateBY = (u, rawNm) => {
      const effNm = Physics.clampFlatnessDefectNm(u, state.shimUm, rawNm);
      const yA = plateBY - shimVisualH * u;
      const rawY = plateBY - effNm * nmToPx;
      // 严禁板 B 视觉穿透标准板 A
      return Math.max(yA + 2, rawY);
    };

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(plateX, plateBY);
    ctx.lineTo(plateX + plateW, plateBY - shimVisualH);
    for (let i = GRID_N - 1; i >= 0; i--) {
      const u = i / (GRID_N - 1);
      ctx.lineTo(plateX + u * plateW, getPlateBY(u, state.profileNm[i]));
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(plateX, plateBY + plateThick);
    for (let i = 0; i < GRID_N; i++) {
      const u = i / (GRID_N - 1);
      ctx.lineTo(plateX + u * plateW, getPlateBY(u, state.profileNm[i]));
    }
    ctx.lineTo(plateX + plateW, plateBY + plateThick);
    ctx.closePath();
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    const angle = Math.atan2(-shimVisualH, plateW);
    ctx.save();
    ctx.translate(plateX, plateBY);
    ctx.rotate(angle);
    const lenA = Math.hypot(plateW, shimVisualH);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(0, -16, lenA, 16);
    ctx.strokeRect(0, -16, lenA, 16);
    ctx.restore();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(plateX + plateW - 12, plateBY - shimVisualH, 12, shimVisualH);

    // 淡色背景入射波纹
    const omegaT = state.time * 4.4;
    const incDur = 1.0;
    const pBgInc = Render.segProgress(state.frontTime, 0, incDur);
    [0.16, 0.50, 0.82].forEach((ru) => {
      if (Math.abs(ru - state.probeU) < 0.08) return;
      const rx = plateX + ru * plateW;
      const topY = botBox.y + 42;
      const yA = plateBY - shimVisualH * ru - 16;
      Render.drawRayWaveByPhase(ctx, rx, topY, rx, yA, 3.0, -omegaT, Math.PI * 4, Render.rgbStr(monoRGB, 0.28), 1.4, false, false, pBgInc, 1);
    });

    const showWave = !state.challengeMode || state.challengeRevealed;
    if (showWave) {
      const rawDefectAtProbe = sampleProfileNm(state.probeU);
      const ev = Physics.evaluateFlatnessAt(state.probeU, state.shimUm, rawDefectAtProbe, state.wavelength);

      const yTop = botBox.y + 42;
      const yA = plateBY - shimVisualH * state.probeU;
      const yB = getPlateBY(state.probeU, rawDefectAtProbe);

      const gapPx = yB - yA;
      const spreadX = Math.min(12, Math.max(3, gapPx * 0.45));
      const xInc = probeX - spreadX;
      const xRef1 = probeX + Math.max(3, spreadX * 0.35);
      const xRef2 = probeX + spreadX;

      const halfGapDur = 0.22 + Math.min(0.65, ev.ratio2d * 0.08);
      const refDur = 1.0;
      const pInc = Render.segProgress(state.frontTime, 0, incDur);
      const pRef1 = Render.segProgress(state.frontTime, incDur, refDur);
      const pGapDown = Render.segProgress(state.frontTime, incDur, halfGapDur);
      const pGapUp = Render.segProgress(state.frontTime, incDur + halfGapDur, halfGapDur);
      const pRef2 = Render.segProgress(state.frontTime, incDur + 2 * halfGapDur, refDur);

      Render.drawLightSource(ctx, xInc, yTop, Render.rgbStr(monoRGB, 0.95));

      const incPhaseLen = Math.PI * 5.0;
      const phiAtA = Render.drawRayWaveByPhase(
        ctx, xInc, yTop, xInc, yA,
        5.2, -omegaT, incPhaseLen, Render.rgbStr(monoRGB, 0.92), 2.2, false, false, pInc, 1
      );
      if (pInc > 0.38) Render.drawDirectionArrow(ctx, xInc, yTop, xInc, yA, 0.38, Render.rgbStr(monoRGB, 0.95), 5);

      // A 下表面反射波 1（无半波损失）
      Render.drawRayWaveByPhase(
        ctx, xRef1, yA, xRef1, yTop,
        5.2, phiAtA + ev.phi1, incPhaseLen, '#38bdf8', 2.2, false, false, pRef1, -1
      );

      // 空气膜内 2d 往返行波
      const phiAtB = Render.drawRayWaveByPhase(
        ctx, xInc, yA, probeX, yB,
        4.2, phiAtA, ev.opdPhase * 0.5, '#fbbf24', 2.2, false, true, pGapDown, 1
      );
      const phiBackA = Render.drawRayWaveByPhase(
        ctx, probeX, yB, xRef2, yA,
        4.2, phiAtB + Math.PI, ev.opdPhase * 0.5, '#f59e0b', 2.2, false, true, pGapUp, -1
      );

      // B 上表面反射波 2（含半波损失 +π 与 2d）
      Render.drawRayWaveByPhase(
        ctx, xRef2, yA, xRef2, yTop,
        5.2, phiBackA, incPhaseLen, '#f59e0b', 2.2, true, false, pRef2, -1
      );
      if (pRef1 > 0.45) Render.drawDirectionArrow(ctx, xRef1, yA, xRef1, yTop, 0.45, '#38bdf8', 5);

      if (pInc >= 1) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(xInc, yA, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (pGapDown >= 1) {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(probeX, yB, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 右侧紧凑迷你示波器（严格防溢出截断）
      const scopeX = plateX + plateW + 64;
      const availScopeW = botBox.x + botBox.w - scopeX - 18;
      if (availScopeW >= 150) {
        const pOverlap = Math.min(pRef1, pRef2);
        const resColor = ev.intensity > 0.65 ? '#10b981' : ev.intensity < 0.25 ? '#f43f5e' : '#e2e8f0';
        const stateTxt = pOverlap < 0.1 ? '传播中…' : (ev.intensity > 0.7 ? '亮纹' : ev.intensity < 0.28 ? '暗纹' : '过渡');

        Render.drawInterferenceScope(ctx, {
          x: scopeX,
          y: botBox.y + 32,
          w: availScopeW,
          h: botBox.h - 38,
          mode: 'compact-two-row',
          omegaT,
          phi1: ev.phi1,
          phi2: ev.phi2,
          p1: pRef1,
          p2: pRef2,
          sumLabel: '探针双波叠加',
          sumColor: resColor,
          cycles: 2.2,
          footerLeft: `2d=${ev.ratio2d.toFixed(2)}λ · ${stateTxt}`,
          footerRightColor: pOverlap < 0.1 ? '#94a3b8' : resColor,
        });
      }
    }

    ctx.font = '700 14px "PingFang SC", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'right';
    ctx.fillText('标准板 A', plateX - 14, plateBY - 12);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('待测板 B', plateX - 14, plateBY + 14);
    ctx.fillStyle = '#f59e0b';
    ctx.textAlign = 'left';
    ctx.fillText('薄片', plateX + plateW + 10, plateBY - shimVisualH * 0.5);

    if (state.challengeMode && !state.challengeRevealed) {
      ctx.fillStyle = 'rgba(10, 15, 30, 0.95)';
      Render.roundRect(ctx, plateX - 4, botBox.y + 38, plateW + 8, botBox.h - 48, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '700 18px "PingFang SC", sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.fillText('🔒 剖面已隐藏 · 做出选择后自动揭晓', plateX + plateW * 0.5, botBox.y + botBox.h * 0.55);
    }
    ctx.restore();
  }

  function getFormulaHtml() {
    return {
      title: '光学验平 · 核心口诀',
      html: `
        <div class="formula-card">
          <h4>干涉来源</h4>
          <div>薄膜为<strong>空气膜</strong>，由标准板 A 下表面与待测板 B 上表面的反射光叠加而成（下表面反射含半波损失）。</div>
        </div>
        <div class="formula-card">
          <h4>凹凸秒判口诀</h4>
          <div style="margin-top:6px;"><span class="mnemonic-pill">头凹 · 屁股凸</span></div>
          <div style="margin-top:6px; color:#94a3b8; font-size:14px;">条纹向薄端（头）弯曲 → 凹陷；向厚端（屁股）弯曲 → 凸起。</div>
        </div>
        <div class="formula-card">
          <h4>条纹间距规律</h4>
          <div class="formula-math">Δx = λ / (2θ)</div>
          <div style="margin-top:4px; color:#94a3b8; font-size:13.5px;">薄片越厚（倾角 θ 越大）或波长 λ 越短（红→紫），等厚条纹<strong>越密</strong>。</div>
        </div>
      `,
    };
  }

  App.register({
    id: 'flatness',
    order: 2,
    num: '02',
    category: '光的干涉',
    title: '光学验平',
    panelId: 'panel-flatness',
    init,
    onLeave,
    step,
    render,
    replay,
    getFormulaHtml,
  });
})();
