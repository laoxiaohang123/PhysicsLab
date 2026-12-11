/**
 * 模块 03：增反膜与增透膜
 * 保持高中标准折射率条件 n₀(1.00) < n₁(1.38) < n₂(1.52)；
 * 主画布显示清晰教学放大能量示意，真实单层菲涅耳反射率收进默认折叠的 fx 公式抽屉。
 */
(function () {
  'use strict';

  const Physics = window.OpticsPhysics;
  const Render = window.OpticsRender;
  const App = window.OpticsApp;

  const state = {
    wavelength0: 550,
    dNm: 100,
    time: 0,
    frontTime: 0,
    challengeMode: false,
    mission: null,
    missionDone: false,
    streak: 0,
  };

  let canvas;
  let badgeEl;
  let dInput;
  let dVal;
  let wlInput;
  let wlVal;
  let wlGroup;
  let presetsGroup;
  let btnAR;
  let btnHR;
  let challengeBtn;
  let challengeBar;
  let promptEl;
  let submitBtn;
  let nextBtn;
  let feedbackEl;
  let feedbackText;
  let streakEl;

  function init() {
    canvas = document.getElementById('canvas-coating');
    badgeEl = document.getElementById('coating-status-badge');
    dInput = document.getElementById('coating-d');
    dVal = document.getElementById('coating-d-val');
    wlInput = document.getElementById('coating-wl');
    wlVal = document.getElementById('coating-wl-val');
    wlGroup = document.getElementById('coating-wl-group');
    presetsGroup = document.getElementById('coating-presets-group');

    btnAR = document.getElementById('coating-preset-ar');
    btnHR = document.getElementById('coating-preset-hr');
    challengeBtn = document.getElementById('coating-challenge-btn');
    challengeBar = document.getElementById('coating-challenge-bar');
    promptEl = document.getElementById('coating-challenge-prompt');
    submitBtn = document.getElementById('coating-submit-btn');
    nextBtn = document.getElementById('coating-next-btn');
    feedbackEl = document.getElementById('coating-feedback');
    feedbackText = document.getElementById('coating-feedback-text');
    streakEl = document.getElementById('coating-streak');

    setToExactRatio(0.25);

    dInput.addEventListener('input', () => {
      let val = Number(dInput.value);
      if (!state.challengeMode) {
        const lMed = getLambdaMed();
        const snapAR = Math.round(lMed * 0.25);
        const snapHR = Math.round(lMed * 0.50);
        if (Math.abs(val - snapAR) <= 4) val = snapAR;
        else if (Math.abs(val - snapHR) <= 4) val = snapHR;
        dInput.value = String(val);
      }
      state.dNm = val;
      updateLabels();
    });

    wlInput.addEventListener('input', () => {
      state.wavelength0 = Number(wlInput.value);
      wlVal.textContent = `${state.wavelength0} nm`;
      updateLabels();
    });

    btnAR.addEventListener('click', () => setToExactRatio(0.25));
    btnHR.addEventListener('click', () => setToExactRatio(0.50));
    challengeBtn.addEventListener('click', toggleChallenge);
    submitBtn.addEventListener('click', submitChallenge);
    nextBtn.addEventListener('click', nextMission);
  }

  function replay() {
    state.frontTime = 0;
  }

  function getLambdaMed() {
    return state.wavelength0 / Physics.N_COATING_FILM;
  }

  function setToExactRatio(ratio) {
    state.dNm = Math.round(getLambdaMed() * ratio);
    dInput.value = String(state.dNm);
    updateLabels();
  }

  function updateLabels() {
    const lMed = getLambdaMed();
    const ratio = state.dNm / lMed;
    if (state.challengeMode) {
      dVal.textContent = `${state.dNm} nm`;
    } else {
      dVal.textContent = `${state.dNm} nm (${ratio.toFixed(2)} λ介)`;
      if (Math.abs(ratio - 0.25) < 0.025) {
        badgeEl.textContent = '✨ 最小厚度增透膜 · 2d = λ介/2，反射波反相抵消，折射光最强';
      } else if (Math.abs(ratio - 0.50) < 0.025) {
        badgeEl.textContent = '✨ 最小厚度增反膜 · 2d = λ介，反射波同相增强，反射光最强';
      } else {
        badgeEl.textContent = '拖动膜厚 d，观察双波叠加与能量分配';
      }
    }
    App.refreshFormulaDrawerIfOpen();
  }

  function toggleChallenge() {
    state.challengeMode = !state.challengeMode;
    challengeBtn.classList.toggle('active', state.challengeMode);
    challengeBtn.textContent = state.challengeMode ? '✕ 退出挑战' : '🎯 镀膜挑战';
    challengeBar.classList.toggle('hidden', !state.challengeMode);
    presetsGroup.classList.toggle('hidden', state.challengeMode);
    wlGroup.classList.toggle('disabled', state.challengeMode);

    if (state.challengeMode) {
      state.streak = 0;
      streakEl.textContent = '0';
      nextMission();
    } else {
      updateLabels();
    }
  }

  function nextMission() {
    const type = Math.random() < 0.5 ? 'ar' : 'hr';
    const wls = [460, 500, 550, 600, 650];
    const wl = wls[Math.floor(Math.random() * wls.length)];
    state.mission = { type, wl };
    state.missionDone = false;
    state.wavelength0 = wl;
    wlInput.value = String(wl);
    wlVal.textContent = `${wl} nm`;

    state.dNm = Physics.pickCoatingChallengeStartD(wl, type);
    dInput.value = String(state.dNm);

    const targetName = type === 'ar' ? '最小厚度增透膜' : '最小厚度增反膜';
    promptEl.innerHTML = `任务：为 <strong>${wl} nm</strong> 入射光（n₁=1.38）调出 <strong>${targetName}</strong>`;
    badgeEl.textContent = '镀膜挑战中 · 观察波形叠加或心算最小厚度 d';
    submitBtn.classList.remove('hidden');
    nextBtn.classList.add('hidden');
    feedbackEl.classList.add('hidden');
    feedbackEl.classList.remove('ok', 'err');
    state.frontTime = 0;
    App.requestPlay();
    updateLabels();
  }

  function submitChallenge() {
    if (!state.mission || state.missionDone) return;
    const res = Physics.classifyCoatingSubmission(state.dNm, state.wavelength0, state.mission.type);

    state.missionDone = true;
    submitBtn.classList.add('hidden');
    nextBtn.classList.remove('hidden');
    feedbackEl.classList.remove('hidden');

    if (res.status === 'pass') {
      state.streak += 1;
      feedbackText.textContent = `✓ 质检通过！最佳最小厚度 d ≈ ${Math.round(res.targetD)} nm`;
      feedbackEl.classList.add('ok');
    } else if (res.status === 'higher_order') {
      state.streak = 0;
      feedbackText.textContent = `✕ 偏厚了！你调到了第 ${res.order} 阶（${res.matchedRatio.toFixed(2)} λ介），最小厚度应为 ${Math.round(res.targetD)} nm`;
      feedbackEl.classList.add('err');
    } else {
      state.streak = 0;
      feedbackText.textContent = `✕ 未达标！目标最小厚度应为 ${Math.round(res.targetD)} nm`;
      feedbackEl.classList.add('err');
    }
    streakEl.textContent = String(state.streak);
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
    const gap = 16;

    const leftW = Math.floor(usableW * 0.54);
    const rightW = usableW - leftW - gap;
    const leftBox = { x: pad, y: topOffset, w: leftW, h: usableH };
    const rightTopH = Math.floor(usableH * 0.62);
    const rightBotH = usableH - rightTopH - gap;
    const rightTopBox = { x: pad + leftW + gap, y: topOffset, w: rightW, h: rightTopH };
    const rightBotBox = { x: pad + leftW + gap, y: topOffset + rightTopH + gap, w: rightW, h: rightBotH };

    Render.drawPanelBox(ctx, leftBox.x, leftBox.y, leftBox.w, leftBox.h, '三层光学介质 · 反射与折射光波传播');
    Render.drawPanelBox(ctx, rightTopBox.x, rightTopBox.y, rightTopBox.w, rightTopBox.h, '双反射波实时叠加');
    Render.drawPanelBox(ctx, rightBotBox.x, rightBotBox.y, rightBotBox.w, rightBotBox.h, '干涉强度示意分配（能量守恒）');

    const ev = Physics.evaluateCoating(state.dNm, state.wavelength0);
    const monoRGB = Physics.wavelengthToRGB(state.wavelength0);
    const omegaT = state.time * 4.5;

    // ==================== 1. 左侧：三层介质 + 逐段推进的真实行波 ====================
    const mx = leftBox.x + 22;
    const mw = leftBox.w - 44;
    const airTop = leftBox.y + 46;
    const airH = usableH * 0.35;
    const filmY = airTop + airH;
    const filmH = Math.max(34, Math.min(usableH * 0.28, 26 + state.dNm * 0.24));
    const subY = filmY + filmH;
    const subH = Math.max(46, leftBox.y + leftBox.h - subY - 16);

    ctx.save();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(mx, filmY, mw, filmH);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mx, filmY);
    ctx.lineTo(mx + mw, filmY);
    ctx.moveTo(mx, subY);
    ctx.lineTo(mx + mw, subY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(mx, subY, mw, subH);

    ctx.font = '600 14px "PingFang SC", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`空气  n₀ = ${Physics.N_AIR.toFixed(2)}`, mx + 10, airTop + 14);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(`薄膜  n₁ = ${Physics.N_COATING_FILM.toFixed(2)}`, mx + 10, filmY + filmH * 0.5);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(`基底  n₂ = ${Physics.N_COATING_GLASS.toFixed(2)}`, mx + 10, subY + 20);

    const dimX = mx + mw - 32;
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(dimX, filmY);
    ctx.lineTo(dimX, subY);
    ctx.moveTo(dimX - 5, filmY + 1);
    ctx.lineTo(dimX + 5, filmY + 1);
    ctx.moveTo(dimX - 5, subY - 1);
    ctx.lineTo(dimX + 5, subY - 1);
    ctx.stroke();
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'right';
    ctx.fillText('d', dimX - 9, filmY + filmH * 0.5);

    // 窄屏安全约束：确保反射光束 2 绝不与右侧膜厚标尺 d 重叠
    const airDx = Math.min(airH * 0.52, mw * 0.19);
    const dxInFilm = Math.min(filmH * 0.38, mw * 0.10);
    const hit1X = mx + mw * 0.42;
    const hit1Y = filmY;
    const incStartX = Math.max(mx + 18, hit1X - airDx);
    const incStartY = airTop + 10;
    const ref1EndX = hit1X + airDx;
    const ref1EndY = airTop + 10;

    const hit2X = hit1X + dxInFilm;
    const hit2Y = subY;
    const exitX = hit2X + dxInFilm;
    const exitY = filmY;
    const ref2EndX = Math.min(dimX - 30, exitX + airDx);
    const ref2EndY = airTop + 10;

    const transEndX = Math.min(mx + mw - 40, hit2X + subH * 0.44);
    const transEndY = subY + subH - 8;

    const incDur = 0.92;
    const halfFilmDur = 0.34 + Math.min(0.45, ev.ratio * 0.35);
    const refDur = 0.92;
    const transDur = 0.72;

    const pInc = Render.segProgress(state.frontTime, 0, incDur);
    const pRef1 = Render.segProgress(state.frontTime, incDur, refDur);
    const pFilmGo = Render.segProgress(state.frontTime, incDur, halfFilmDur);
    const pFilmBack = Render.segProgress(state.frontTime, incDur + halfFilmDur, halfFilmDur);
    const pTrans = Render.segProgress(state.frontTime, incDur + halfFilmDur, transDur);
    const pRef2 = Render.segProgress(state.frontTime, incDur + 2 * halfFilmDur, refDur);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(incStartX, incStartY);
    ctx.lineTo(hit1X, hit1Y);
    ctx.lineTo(ref1EndX, ref1EndY);
    ctx.moveTo(hit1X, hit1Y);
    ctx.lineTo(hit2X, hit2Y);
    ctx.lineTo(exitX, exitY);
    ctx.lineTo(ref2EndX, ref2EndY);
    ctx.moveTo(hit2X, hit2Y);
    ctx.lineTo(transEndX, transEndY);
    ctx.stroke();

    Render.drawLightSource(ctx, incStartX, incStartY, Render.rgbStr(monoRGB, 0.95));

    const airDelta = Math.PI * 6;
    const phiHit1 = Render.drawRayWaveByPhase(
      ctx, incStartX, incStartY, hit1X, hit1Y,
      5.8, -omegaT, airDelta, Render.rgbStr(monoRGB, 0.95), 2.5, false, false, pInc, 1
    );
    if (pInc > 0.4) Render.drawDirectionArrow(ctx, incStartX, incStartY, hit1X, hit1Y, 0.4, Render.rgbStr(monoRGB, 0.95), 5.5);

    const phiHit2 = Render.drawRayWaveByPhase(
      ctx, hit1X, hit1Y, hit2X, hit2Y,
      4.4, phiHit1, ev.opdPhase * 0.5, '#fbbf24', 2.2, false, true, pFilmGo, 1
    );
    const phiExit = Render.drawRayWaveByPhase(
      ctx, hit2X, hit2Y, exitX, exitY,
      4.4, phiHit2 + Math.PI, ev.opdPhase * 0.5, '#f59e0b', 2.2, false, true, pFilmBack, 1
    );

    const refAlpha = 0.28 + 0.72 * ev.refFactor;
    Render.drawRayWaveByPhase(
      ctx, hit1X, hit1Y, ref1EndX, ref1EndY,
      5.4, phiHit1 + ev.phi1, airDelta, `rgba(56, 189, 248, ${refAlpha})`, 2.4, false, false, pRef1, 1
    );
    Render.drawRayWaveByPhase(
      ctx, exitX, exitY, ref2EndX, ref2EndY,
      5.4, phiExit, airDelta, `rgba(245, 158, 11, ${refAlpha})`, 2.4, true, false, pRef2, 1
    );

    const transAmp = 3.0 + 4.5 * (ev.schematicTransmitPct / 100);
    const transAlpha = 0.35 + 0.65 * (ev.schematicTransmitPct / 100);
    Render.drawRayWaveByPhase(
      ctx, hit2X, hit2Y, transEndX, transEndY,
      transAmp, phiHit2, Math.PI * 5, Render.rgbStr(monoRGB, transAlpha), 2.5, false, false, pTrans, 1
    );

    Render.drawPillLabel(ctx, '入射光', incStartX + 26, incStartY + 22, {
      color: '#e2e8f0',
      font: '700 13px "PingFang SC", sans-serif',
    });
    Render.drawPillLabel(ctx, `反射光 ${ev.schematicReflectPct}%`, (ref1EndX + ref2EndX) * 0.5, ref1EndY + 20, {
      color: ev.refFactor < 0.15 ? '#94a3b8' : '#fde68a',
      font: '700 13px "PingFang SC", sans-serif',
    });
    Render.drawPillLabel(ctx, `折射光 ${ev.schematicTransmitPct}%`, Math.min(mx + mw - 56, transEndX + 46), transEndY - 12, {
      color: '#7dd3fc',
      font: '700 13px "PingFang SC", sans-serif',
    });
    ctx.restore();

    // ==================== 2. 右上：双反射波实时叠加（精确不倒相） ====================
    const pOverlap = Math.min(pRef1, pRef2);
    const resColor = ev.refFactor < 0.08 ? '#10b981' : ev.refFactor > 0.92 ? '#f59e0b' : '#e2e8f0';

    Render.drawInterferenceScope(ctx, {
      x: rightTopBox.x + 22,
      y: rightTopBox.y,
      w: rightTopBox.w - 44,
      h: rightTopBox.h,
      mode: 'three-row',
      omegaT,
      phi1: ev.phi1,
      phi2: ev.phi2,
      p1: pRef1,
      p2: pRef2,
      wave1Label: '反射波 1（前表面 · 半波损失 +π）',
      wave2Label: '反射波 2（后表面 · +π 与 2d）',
      sumLabel: '合成反射波',
      wave1Color: '#38bdf8',
      wave2Color: '#f59e0b',
      sumColor: resColor,
      cycles: 3,
    });

    // ==================== 3. 右下：实时能量守恒示意分配条 ====================
    const bx = rightBotBox.x + 22;
    const bw = rightBotBox.w - 44;
    const barY = rightBotBox.y + rightBotBox.h * 0.48;
    const barH = 26;

    ctx.save();
    const refW = (bw * ev.schematicReflectPct) / 100;
    const transW = bw - refW;

    ctx.beginPath();
    Render.roundRect(ctx, bx, barY, bw, barH, 8);
    ctx.save();
    ctx.clip();

    if (pOverlap < 0.08) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(bx, barY, bw, barH);
    } else {
      if (refW > 0.5) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(bx, barY, refW, barH);
      }
      if (transW > 0.5) {
        ctx.fillStyle = '#10b981';
        ctx.fillRect(bx + refW, barY, transW, barH);
      }
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.2;
    Render.roundRect(ctx, bx, barY, bw, barH, 8);
    ctx.stroke();

    ctx.font = '700 14px "PingFang SC", sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'left';
    ctx.fillText(`反射光 ${ev.schematicReflectPct}%`, bx, barY - 8);

    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'right';
    ctx.fillText(`折射光 ${ev.schematicTransmitPct}%`, bx + bw, barY - 8);

    let tag = '过渡态';
    let tagColor = '#94a3b8';
    if (pOverlap < 0.08) {
      tag = '光波传播中…';
    } else if (ev.refFactor < 0.05) {
      tag = '增透最佳 · 反射抵消，透射最强';
      tagColor = '#34d399';
    } else if (ev.refFactor > 0.95) {
      tag = '增反最佳 · 反射加强，透射减弱';
      tagColor = '#fbbf24';
    }
    ctx.font = '700 14px "PingFang SC", sans-serif';
    ctx.fillStyle = tagColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(tag, bx + bw * 0.5, barY + barH + 12);
    ctx.restore();
  }

  function getFormulaHtml() {
    const ev = Physics.evaluateCoating(state.dNm, state.wavelength0);
    return {
      title: '增反膜与增透膜 · 核心公式',
      html: `
        <div class="formula-card">
          <h4>能量守恒</h4>
          <div class="formula-math">入射光能量 = 反射光能量 + 折射光能量</div>
        </div>
        <div class="formula-card">
          <h4>增透膜（减弱反射，增强折射）</h4>
          <div class="formula-math">最小厚度：2d = λ介 / 2 &nbsp;⇒&nbsp; d = λ介 / 4</div>
        </div>
        <div class="formula-card">
          <h4>增反膜（增强反射，减弱折射）</h4>
          <div class="formula-math">最小厚度：2d = λ介 &nbsp;⇒&nbsp; d = λ介 / 2</div>
        </div>
        <div class="formula-card">
          <h4>真实物理参考（n₀=1.00 / n₁=1.38 / n₂=1.52）</h4>
          <div style="font-size:13.5px; color:#94a3b8;">
            当前膜厚 d=${state.dNm} nm 下单层菲涅耳反射率
            <strong style="color:#fde68a;">R = ${(ev.fresnelReflectance * 100).toFixed(2)}%</strong>，透射率
            <strong style="color:#34d399;">T = ${(ev.fresnelTransmittance * 100).toFixed(2)}%</strong>（主画布能量条为教学放大示意）。
          </div>
        </div>
      `,
    };
  }

  App.register({
    id: 'coating',
    order: 3,
    num: '03',
    category: '光的干涉',
    title: '增反与增透膜',
    panelId: 'panel-coating',
    init,
    step,
    render,
    replay,
    getFormulaHtml,
  });
})();
