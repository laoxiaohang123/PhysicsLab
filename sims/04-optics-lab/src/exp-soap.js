/**
 * 模块 01：竖直肥皂薄膜干涉
 * 单色光为主干展示（含半波损失切换）；白光模式下右侧支持「光谱分布」与「三色波形」双视图拓展。
 */
(function () {
  'use strict';

  const Physics = window.OpticsPhysics;
  const Render = window.OpticsRender;
  const App = window.OpticsApp;

  const state = {
    lightMode: 'mono',
    whiteView: 'spectrum', // 'spectrum' | 'rgb'
    wavelength: 589,
    halfWaveLoss: false,
    draining: false,
    drainFactor: 1.0,
    probeY: 0.42,
    draggingProbe: false,
    time: 0,
    frontTime: 0,
    layout: null,
    stripCache: null,
  };

  let canvas;
  let badgeEl;
  let wlInput;
  let wlVal;
  let wlGroup;
  let drainBtn;
  let resetBtn;
  let hwCheckbox;
  let whiteSwitchWrap;

  function init() {
    canvas = document.getElementById('canvas-soap');
    badgeEl = document.getElementById('soap-status-badge');
    wlInput = document.getElementById('soap-wl');
    wlVal = document.getElementById('soap-wl-val');
    wlGroup = document.getElementById('soap-wl-group');
    drainBtn = document.getElementById('soap-drain-btn');
    resetBtn = document.getElementById('soap-reset-btn');
    hwCheckbox = document.getElementById('soap-halfwave');
    whiteSwitchWrap = document.getElementById('soap-white-view-switch');

    document.querySelectorAll('#soap-light-mode .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#soap-light-mode .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.lightMode = btn.dataset.mode;
        wlGroup.classList.toggle('disabled', state.lightMode === 'white');
        whiteSwitchWrap.classList.toggle('hidden', state.lightMode !== 'white');
        updateBadge();
      });
    });

    document.querySelectorAll('#soap-white-view-switch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#soap-white-view-switch .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.whiteView = btn.dataset.view;
      });
    });

    wlInput.addEventListener('input', () => {
      state.wavelength = Number(wlInput.value);
      wlVal.textContent = `${state.wavelength} nm`;
      updateBadge();
    });

    drainBtn.addEventListener('click', () => {
      if (state.drainFactor <= 0.15) {
        state.drainFactor = 1.0;
      }
      state.draining = !state.draining;
      if (state.draining) {
        App.requestPlay();
      }
      drainBtn.textContent = state.draining ? '⏸ 暂停流淌' : '▶ 重力流淌';
      updateBadge();
    });

    resetBtn.addEventListener('click', () => {
      state.draining = false;
      state.drainFactor = 1.0;
      state.probeY = 0.42;
      state.frontTime = 0;
      drainBtn.textContent = '▶ 重力流淌';
      App.requestPlay();
      updateBadge();
    });

    hwCheckbox.addEventListener('change', () => {
      state.halfWaveLoss = hwCheckbox.checked;
      updateBadge();
    });

    const handlePointer = (clientX, clientY) => {
      if (!state.layout) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const { filmTop, filmH, leftPanel, midPanel } = state.layout;
      if (x >= leftPanel.x && x <= midPanel.x + midPanel.w) {
        state.probeY = Math.max(0.05, Math.min(0.94, (y - filmTop) / filmH));
      }
    };

    canvas.addEventListener('pointerdown', (e) => {
      state.draggingProbe = true;
      canvas.setPointerCapture(e.pointerId);
      handlePointer(e.clientX, e.clientY);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (state.draggingProbe) {
        handlePointer(e.clientX, e.clientY);
        return;
      }
      if (!state.layout) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const { leftPanel, midPanel } = state.layout;
      canvas.style.cursor = x >= leftPanel.x && x <= midPanel.x + midPanel.w ? 'ns-resize' : 'default';
    });

    const stopDrag = () => {
      state.draggingProbe = false;
    };
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);

    updateBadge();
  }

  function onLeave() {
    state.draining = false;
    state.draggingProbe = false;
    if (drainBtn) drainBtn.textContent = '▶ 重力流淌';
    updateBadge();
  }

  function replay() {
    state.frontTime = 0;
  }

  function updateBadge() {
    if (state.draining) {
      badgeEl.textContent = '重力流淌中 · 薄膜变薄，条纹持续下移';
    } else if (state.drainFactor <= 0.16 && state.halfWaveLoss) {
      badgeEl.textContent = '顶部极薄呈暗纹 · 即将破裂（点击重置复原）';
    } else if (state.lightMode === 'white') {
      badgeEl.textContent = '白光照射 · 各色光条纹错开形成彩色干涉（右侧可切光谱/三色波）';
    } else {
      badgeEl.textContent = state.halfWaveLoss
        ? '真实物理（前表面半波损失）· 上下拖动红线，空格可暂停观察波前'
        : '高中简化模型 · 上下拖动红线，空格可随时暂停观察波前';
    }
  }

  function step(dt) {
    state.time += dt;
    state.frontTime += dt;
    if (state.draining) {
      state.drainFactor -= dt * 0.085;
      if (state.drainFactor <= 0.14) {
        state.drainFactor = 0.14;
        state.draining = false;
        drainBtn.textContent = '▶ 重力流淌';
        updateBadge();
      }
    }
  }

  function getCachedStripCanvas(filmH, monoRGB) {
    const hInt = Math.max(20, Math.floor(filmH));
    const key = `${state.lightMode}|${state.wavelength}|${state.drainFactor.toFixed(4)}|${state.halfWaveLoss}|${hInt}`;
    if (state.stripCache && state.stripCache.key === key) {
      return state.stripCache.canvas;
    }

    const off = (state.stripCache && state.stripCache.canvas) || document.createElement('canvas');
    off.width = 1;
    off.height = hInt;
    const octx = off.getContext('2d');
    const img = octx.createImageData(1, hInt);
    const data = img.data;

    for (let dy = 0; dy < hInt; dy++) {
      const yn = dy / Math.max(1, hInt - 1);
      const dNm = Physics.soapThicknessNm(yn, state.drainFactor);
      const opdNm = 2 * Physics.N_SOAP * dNm;
      let r = 0;
      let g = 0;
      let b = 0;
      if (state.lightMode === 'white') {
        const rgb = Physics.whiteThinFilmRGB(opdNm, state.halfWaveLoss);
        r = rgb[0];
        g = rgb[1];
        b = rgb[2];
      } else {
        const inten = Physics.monoIntensity(opdNm, state.wavelength, state.halfWaveLoss);
        r = Math.round(monoRGB[0] * inten);
        g = Math.round(monoRGB[1] * inten);
        b = Math.round(monoRGB[2] * inten);
      }
      const idx = dy * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    state.stripCache = { key, canvas: off };
    return off;
  }

  function render() {
    const { ctx, w, h } = Render.syncCanvasSize(canvas);
    ctx.clearRect(0, 0, w, h);

    const pad = 20;
    const topOffset = 54;
    const usableH = Math.max(240, h - topOffset - pad);
    const usableW = Math.max(480, w - pad * 2);
    const gap = 16;

    const leftW = Math.floor(usableW * 0.36);
    const midW = Math.floor(usableW * 0.26);
    const rightW = usableW - leftW - midW - gap * 2;

    const leftPanel = { x: pad, y: topOffset, w: leftW, h: usableH };
    const midPanel = { x: pad + leftW + gap, y: topOffset, w: midW, h: usableH };
    const rightPanel = { x: midPanel.x + midW + gap, y: topOffset, w: rightW, h: usableH };

    const filmTop = topOffset + 64;
    const filmH = Math.max(120, usableH - 112);
    state.layout = { filmTop, filmH, leftPanel, midPanel, rightPanel };

    Render.drawPanelBox(ctx, leftPanel.x, leftPanel.y, leftPanel.w, leftPanel.h, '纵剖面 · 光程差 2d 与行波演示');
    Render.drawPanelBox(ctx, midPanel.x, midPanel.y, midPanel.w, midPanel.h, '正面观测 · 水平干涉条纹');

    const rightTitle = state.lightMode === 'white'
      ? (state.whiteView === 'spectrum' ? '探针处 · 可见光反射光谱' : '探针处 · 红绿蓝三色波对比')
      : '探针处 · 双反射波叠加';
    Render.drawPanelBox(ctx, rightPanel.x, rightPanel.y, rightPanel.w, rightPanel.h, rightTitle);

    const monoRGB = Physics.wavelengthToRGB(state.wavelength);
    const incColor = state.lightMode === 'white' ? 'rgba(241, 245, 249, 0.94)' : Render.rgbStr(monoRGB, 0.95);
    const ref1Color = state.lightMode === 'white' ? '#bae6fd' : '#38bdf8';
    const ref2Color = state.lightMode === 'white' ? '#fde68a' : '#f59e0b';

    // ==================== 1. 左侧：竖直楔形肥皂膜 + 波前逐段推进 ====================
    const cx = leftPanel.x + leftPanel.w * 0.70;
    const topHalfW = 7 + 7 * state.drainFactor;
    const botHalfW = 22 + 44 * state.drainFactor;

    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(cx, filmTop - 7, 5.5, 0, Math.PI * 2);
    ctx.arc(cx, filmTop + filmH + 7, 5.5, 0, Math.PI * 2);
    ctx.fill();

    const filmGrad = ctx.createLinearGradient(cx - botHalfW, filmTop, cx + botHalfW, filmTop + filmH);
    filmGrad.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
    filmGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.28)');
    filmGrad.addColorStop(1, 'rgba(56, 189, 248, 0.38)');

    ctx.beginPath();
    ctx.moveTo(cx - topHalfW, filmTop);
    ctx.lineTo(cx + topHalfW, filmTop);
    ctx.lineTo(cx + botHalfW, filmTop + filmH);
    ctx.lineTo(cx - botHalfW, filmTop + filmH);
    ctx.closePath();
    ctx.fillStyle = filmGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', cx - topHalfW - 13, filmTop + 6);
    ctx.fillText('B', cx + topHalfW + 13, filmTop + 6);
    ctx.fillText("A'", cx - botHalfW - 15, filmTop + filmH - 2);
    ctx.fillText("B'", cx + botHalfW + 15, filmTop + filmH - 2);

    const py = filmTop + state.probeY * filmH;
    const localHalfW = topHalfW + (botHalfW - topHalfW) * state.probeY;
    const xFront = cx - localHalfW;
    const xBack = cx + localHalfW;
    const rayStartX = leftPanel.x + 22;

    const soapEval = Physics.evaluateSoapAt(state.probeY, state.drainFactor, state.wavelength, state.halfWaveLoss);
    const omegaT = state.time * 4.2;
    const airLen = Math.max(60, xFront - rayStartX);
    const airCycles = Math.max(2.0, airLen / 42);
    const airDeltaPhase = airCycles * Math.PI * 2;
    const waveAmp = 7.2;

    const yInc = py - 24;
    const yHit = py - 8;
    const yBack = py + 1;
    const yExit = py + 10;
    const yRef1End = yHit + 8;
    const yRef2End = yExit + 8;

    const incDur = 1.1;
    const halfFilmDur = 0.25 + Math.min(0.65, soapEval.ratio2d * 0.10);
    const refDur = 1.1;

    const pInc = Render.segProgress(state.frontTime, 0, incDur);
    const pRef1 = Render.segProgress(state.frontTime, incDur, refDur);
    const pFilmGo = Render.segProgress(state.frontTime, incDur, halfFilmDur);
    const pFilmBack = Render.segProgress(state.frontTime, incDur + halfFilmDur, halfFilmDur);
    const pRef2 = Render.segProgress(state.frontTime, incDur + 2 * halfFilmDur, refDur);

    // 淡色光路骨架参考线（前表面反射波 1 直接从 yHit 发出，与 yHit 反射点零断开）
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rayStartX, yInc);
    ctx.lineTo(xFront, yHit);
    ctx.lineTo(rayStartX, yRef1End);
    ctx.moveTo(xFront, yHit);
    ctx.lineTo(xBack, yBack);
    ctx.lineTo(xFront, yExit);
    ctx.lineTo(rayStartX, yRef2End);
    ctx.stroke();

    Render.drawLightSource(ctx, rayStartX, yInc, incColor);

    const phiAtFront = Render.drawRayWaveByPhase(
      ctx, rayStartX, yInc, xFront, yHit,
      waveAmp, -omegaT, airDeltaPhase, incColor, 2.3, false, false, pInc, 1
    );
    if (pInc > 0.35) Render.drawDirectionArrow(ctx, rayStartX, yInc, xFront, yHit, 0.32, incColor, 5.5);

    const phiAtBack = Render.drawRayWaveByPhase(
      ctx, xFront, yHit, xBack, yBack,
      5.2, phiAtFront, soapEval.opdPhase * 0.5, '#fbbf24', 2.2, false, true, pFilmGo, 1
    );
    const phiAfterRoundTrip = Render.drawRayWaveByPhase(
      ctx, xBack, yBack, xFront, yExit,
      5.2, phiAtBack, soapEval.opdPhase * 0.5, '#f59e0b', 2.2, false, true, pFilmBack, -1
    );

    if (pInc >= 1) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(xFront, yHit, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    if (pFilmGo >= 1) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(xBack, yBack, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    Render.drawRayWaveByPhase(
      ctx, xFront, yHit, rayStartX, yRef1End,
      waveAmp, phiAtFront + soapEval.phi1, airDeltaPhase, ref1Color, 2.3, false, false, pRef1, -1
    );
    Render.drawRayWaveByPhase(
      ctx, xFront, yExit, rayStartX, yRef2End,
      waveAmp, phiAfterRoundTrip, airDeltaPhase, ref2Color, 2.3, true, false, pRef2, -1
    );
    if (pRef1 > 0.55) Render.drawDirectionArrow(ctx, xFront, yHit, rayStartX, yRef1End, 0.55, ref1Color, 5.5);

    // 边界钳位的高对比胶囊标签（拖拽探针至顶端/底端绝不重叠）
    const minLabelY = leftPanel.y + 46;
    const maxLabelY = leftPanel.y + leftPanel.h - 20;
    const srcLabelY = Math.max(minLabelY, yInc - 17);
    const refLabelY = Math.min(maxLabelY, yRef2End + 21);

    Render.drawPillLabel(ctx, '光源 →', rayStartX + 10, srcLabelY, {
      align: 'left',
      color: '#e2e8f0',
      font: '700 12px "PingFang SC", sans-serif',
      padX: 6,
      padY: 3,
    });
    Render.drawPillLabel(ctx, '双反射波叠加', rayStartX, refLabelY, {
      align: 'left',
      color: '#7dd3fc',
      font: '700 12px "PingFang SC", sans-serif',
      padX: 7,
      padY: 3,
    });

    const metricText = state.lightMode === 'white'
      ? `d=${Math.round(soapEval.dNm)}nm`
      : `2d=${soapEval.ratio2d.toFixed(1)}λ介`;
    const metricY = state.probeY > 0.82 ? Math.max(minLabelY, yInc - 14) : Math.min(maxLabelY, yExit + 22);
    Render.drawPillLabel(ctx, metricText, cx, metricY, {
      align: 'center',
      color: '#fde68a',
      font: '700 12px ui-monospace, Menlo, monospace',
      padX: 7,
      padY: 3,
    });
    ctx.restore();

    // ==================== 2. 中间：正面观察干涉条纹（脏标记缓存） ====================
    const winW = Math.min(midPanel.w - 52, 220);
    const winX = midPanel.x + (midPanel.w - winW) * 0.5;

    ctx.save();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 5;
    Render.roundRect(ctx, winX - 4, filmTop - 4, winW + 8, filmH + 8, 12);
    ctx.stroke();

    ctx.beginPath();
    Render.roundRect(ctx, winX, filmTop, winW, filmH, 8);
    ctx.clip();

    const stripCanvas = getCachedStripCanvas(filmH, monoRGB);
    ctx.drawImage(stripCanvas, winX, filmTop, winW, filmH);

    const sheen = ctx.createLinearGradient(winX, filmTop, winX + winW, filmTop);
    sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
    sheen.addColorStop(0.18, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(0.85, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.1)');
    ctx.fillStyle = sheen;
    ctx.fillRect(winX, filmTop, winW, filmH);
    ctx.restore();

    // 探针连线与拖拽把手
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.88)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(xBack + 10, py);
    ctx.lineTo(winX + winW + 14, py);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(winX + winW + 16, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // ==================== 3. 右侧：单色双波示波器 / 白光拓展分析 ====================
    if (state.lightMode === 'white') {
      if (state.whiteView === 'spectrum') {
        Render.drawWhiteSpectrumPanel(ctx, rightPanel, soapEval.dNm, soapEval.opdNm, state.halfWaveLoss);
      } else {
        Render.drawRgbComparisonPanel(ctx, rightPanel, soapEval.dNm, soapEval.opdNm, state.halfWaveLoss, omegaT, pRef1, pRef2);
      }
      return;
    }

    const pOverlap = Math.min(pRef1, pRef2);
    const resColor = soapEval.intensity > 0.6 ? '#10b981' : soapEval.intensity < 0.25 ? '#f43f5e' : '#e2e8f0';
    const statusText = pOverlap < 0.1
      ? '波前传播中…'
      : (soapEval.intensity > 0.72 ? '亮纹 · 加强' : soapEval.intensity < 0.28 ? '暗纹 · 减弱' : '过渡区');

    Render.drawInterferenceScope(ctx, {
      x: rightPanel.x + 22,
      y: rightPanel.y,
      w: rightPanel.w - 44,
      h: rightPanel.h,
      mode: 'three-row',
      omegaT,
      phi1: soapEval.phi1,
      phi2: soapEval.phi2,
      p1: pRef1,
      p2: pRef2,
      wave1Label: state.halfWaveLoss ? "前表面 AA' 反射波（含半波损失 +π）" : "前表面 AA' 反射波",
      wave2Label: "后表面 BB' 反射波（多走 2d）",
      sumLabel: '叠加合成波',
      wave1Color: '#38bdf8',
      wave2Color: '#f59e0b',
      sumColor: resColor,
      cycles: 3,
      footerLeft: `2d = ${soapEval.ratio2d.toFixed(2)} λ介`,
      footerRight: statusText,
      footerRightColor: pOverlap < 0.1 ? '#94a3b8' : resColor,
    });
  }

  function getFormulaHtml() {
    return {
      title: '肥皂薄膜干涉 · 核心要点',
      html: `
        <div class="formula-card">
          <h4>形成原因</h4>
          <div>竖直肥皂膜受重力呈<strong>上薄下厚楔形</strong>，前表面 AA' 与后表面 BB' 的两列同频反射光叠加干涉。</div>
        </div>
        <div class="formula-card">
          <h4>明暗条件（高中简化模型）</h4>
          <div class="formula-math">亮纹：2d = kλ介 &nbsp;|&nbsp; 暗纹：2d = (k + ½)λ介</div>
        </div>
        <div class="formula-card">
          <h4>真实物理（开启半波损失）</h4>
          <div>前表面（空气→肥皂）发生半波损失（+π），极薄顶端 (d→0) 呈<strong>暗纹</strong>，随重力变薄条纹持续下移。</div>
        </div>
      `,
    };
  }

  App.register({
    id: 'soap',
    order: 1,
    num: '01',
    category: '光的干涉',
    title: '肥皂薄膜',
    panelId: 'panel-soap',
    init,
    onLeave,
    step,
    render,
    replay,
    getFormulaHtml,
  });
})();
