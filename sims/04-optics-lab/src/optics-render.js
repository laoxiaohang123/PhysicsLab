/**
 * 高二物理 · 光学共享渲染组件
 * 提供高精度 Canvas 缩放、高对比胶囊标签、波前逐段推进绘制、无反相精确叠加示波器与白光分析视图
 */
window.OpticsRender = (function () {
  'use strict';

  const Physics = window.OpticsPhysics;

  function rgbStr(rgb, alpha = 1) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  }

  function syncCanvasSize(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawPanelBox(ctx, x, y, w, h, title, titleColor = '#cbd5e1') {
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 36, 0.74)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    if (title) {
      ctx.font = '700 15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = titleColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(title, x + 16, y + 12);
    }
    ctx.restore();
  }

  function drawPillLabel(ctx, text, x, y, opts = {}) {
    const {
      align = 'center',
      color = '#f1f5f9',
      bg = 'rgba(6, 9, 19, 0.86)',
      border = 'rgba(148, 163, 184, 0.28)',
      font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif',
      padX = 8,
      padY = 4,
    } = opts;

    ctx.save();
    ctx.font = font;
    const textW = ctx.measureText(text).width;
    const fontSizeMatch = font.match(/(\d+(?:\.\d+)?)px/);
    const fontSize = fontSizeMatch ? Number(fontSizeMatch[1]) : 13;
    const boxW = textW + padX * 2;
    const boxH = fontSize + padY * 2;

    let leftX = x - boxW * 0.5;
    if (align === 'left') leftX = x;
    else if (align === 'right') leftX = x - boxW;
    const topY = y - boxH * 0.5;

    roundRect(ctx, leftX, topY, boxW, boxH, 7);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, leftX + boxW * 0.5, y + 0.5);
    ctx.restore();
  }

  function segProgress(frontTime, startTime, duration) {
    if (duration <= 0.001) return frontTime >= startTime ? 1 : 0;
    return Math.max(0, Math.min(1, (frontTime - startTime) / duration));
  }

  function drawSineWave(ctx, x0, yCenter, width, amp, cycles, phase, color, lineWidth = 2.4, dashed = false, progress = 1.0) {
    const p = Math.max(0, Math.min(1, progress));
    if (p <= 0.002 || width < 4) return;
    ctx.save();
    ctx.beginPath();
    if (dashed) ctx.setLineDash([6, 5]);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    const totalSteps = Math.max(64, Math.floor(width / 2));
    const maxStep = Math.max(1, Math.round(totalSteps * p));
    let lastX = x0;
    let lastY = yCenter;
    for (let i = 0; i <= maxStep; i++) {
      const t = i / totalSteps;
      const px = x0 + t * width;
      const py = yCenter - Math.sin(t * cycles * Math.PI * 2 - phase) * amp;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      lastX = px;
      lastY = py;
    }
    ctx.stroke();

    if (p < 0.995) {
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 精确逐点绘制两列正弦波叠加结果：
   * yNorm = 0.5 * [sin(θ - phase1) + sin(θ - phase2)]，绝对不丢失相位正负号。
   */
  function drawSumSineWave(ctx, x0, yCenter, width, ampScale, cycles, phase1, phase2, color, lineWidth = 3.0, progress = 1.0) {
    const p = Math.max(0, Math.min(1, progress));
    if (p <= 0.002 || width < 4) return;
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    const totalSteps = Math.max(72, Math.floor(width / 2));
    const maxStep = Math.max(1, Math.round(totalSteps * p));
    let lastX = x0;
    let lastY = yCenter;
    for (let i = 0; i <= maxStep; i++) {
      const t = i / totalSteps;
      const theta = t * cycles * Math.PI * 2;
      const sup = Physics.superposeTwoWaves(theta, phase1, phase2);
      const px = x0 + t * width;
      const py = yCenter - 0.5 * sup.ySum * ampScale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      lastX = px;
      lastY = py;
    }
    ctx.stroke();

    if (p < 0.995) {
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 沿任意线段 (x1,y1)->(x2,y2) 绘制带波前推进的相位连续行波。
   * normalSign (+1 / -1) 用于保持折返射线在屏幕上的横波参考法向一致，防止视觉假反相。
   */
  function drawRayWaveByPhase(
    ctx,
    x1,
    y1,
    x2,
    y2,
    amp,
    phaseStart,
    deltaPhase,
    color,
    lineWidth = 2.4,
    dashed = false,
    glow = false,
    progress = 1.0,
    normalSign = 1
  ) {
    const phaseEnd = phaseStart + deltaPhase;
    const p = Math.max(0, Math.min(1, progress));
    if (p <= 0.002) return phaseEnd;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return phaseEnd;

    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy * normalSign;
    const ny = ux * normalSign;
    const cycles = Math.abs(deltaPhase) / (Math.PI * 2);
    const totalSteps = Math.max(28, Math.ceil(Math.max(len / 2, cycles * 24)));
    const maxStep = Math.max(1, Math.round(totalSteps * p));

    ctx.save();
    ctx.beginPath();
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
    }

    let tipX = x1;
    let tipY = y1;
    for (let i = 0; i <= maxStep; i++) {
      const t = i / totalSteps;
      const wave = Math.sin(phaseStart + t * deltaPhase) * amp;
      const px = x1 + dx * t + nx * wave;
      const py = y1 + dy * t + ny * wave;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      tipX = px;
      tipY = py;
    }
    ctx.stroke();

    if (p < 0.995) {
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    return phaseEnd;
  }

  function drawDirectionArrow(ctx, x1, y1, x2, y2, tPos, color, size = 6) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 12) return;
    const ux = dx / len;
    const uy = dy / len;
    const ax = x1 + dx * tPos;
    const ay = y1 + dy * tPos;

    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ax + ux * size, ay + uy * size);
    ctx.lineTo(ax - ux * size * 0.7 - uy * size * 0.65, ay - uy * size * 0.7 + ux * size * 0.65);
    ctx.lineTo(ax - ux * size * 0.7 + uy * size * 0.65, ay - uy * size * 0.7 - ux * size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawLightSource(ctx, x, y, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 共享双波叠加示波器：支持 three-row（肥皂膜/增反增透）和 compact-two-row（验平迷你示波器）
   * 严格约束在 [y, y+h] 内自适配行距与振幅，确保 1366x768 下绝不撞面板标题与边界。
   */
  function drawInterferenceScope(ctx, cfg) {
    const {
      x,
      y,
      w,
      h,
      mode = 'three-row',
      omegaT,
      phi1,
      phi2,
      p1,
      p2,
      wave1Label = '反射波 1',
      wave2Label = '反射波 2',
      sumLabel = '叠加合成波',
      wave1Color = '#38bdf8',
      wave2Color = '#f59e0b',
      sumColor = '#e2e8f0',
      cycles = 3,
      footerLeft = '',
      footerRight = '',
      footerRightColor = '#cbd5e1',
    } = cfg;

    if (w < 60 || h < 90) return;

    const pOverlap = Math.min(p1, p2);
    const phase1 = omegaT + phi1;
    const phase2 = omegaT + phi2;

    ctx.save();
    ctx.font = '600 13px "PingFang SC", "Microsoft YaHei", sans-serif';

    if (mode === 'compact-two-row') {
      const topPad = 20;
      const botPad = 24;
      const bodyH = Math.max(48, h - topPad - botPad);
      const amp = Math.max(7, Math.min(15, bodyH * 0.145));
      const row1Y = y + topPad + amp + 2;
      const row2Y = y + h - botPad - amp * 1.35 - 4;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, row1Y);
      ctx.lineTo(x + w, row1Y);
      ctx.moveTo(x, row2Y);
      ctx.lineTo(x + w, row2Y);
      ctx.stroke();

      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(sumLabel, x, row1Y - amp - 4);

      drawSineWave(ctx, x, row1Y, w, amp, cycles, phase1, wave1Color, 2.0, false, p1);
      drawSineWave(ctx, x, row1Y, w, amp, cycles, phase2, wave2Color, 2.0, true, p2);
      drawSumSineWave(ctx, x, row2Y, w, amp * 1.35, cycles, phase1, phase2, sumColor, 2.8, pOverlap);

      if (footerLeft) {
        ctx.font = '700 13px ui-monospace, Menlo, monospace';
        ctx.fillStyle = footerRightColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(footerLeft, x, row2Y + amp * 1.35 + 6);
      }
      ctx.restore();
      return;
    }

    // three-row 模式：顶留 40px（给面板标题）+ 底留 30px（给读数）
    const topSafe = 42;
    const botSafe = footerLeft || footerRight ? 34 : 14;
    const innerH = Math.max(108, h - topSafe - botSafe);
    const labelH = 16;
    const slotH = innerH / 3;
    const amp = Math.max(8, Math.min(24, (slotH - labelH - 8) * 0.36));
    const sumAmp = Math.min(slotH * 0.44, amp * 1.42);

    const row1Y = y + topSafe + slotH * 0.56;
    const row2Y = y + topSafe + slotH * 1.56;
    const row3Y = y + topSafe + slotH * 2.56;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    [row1Y, row2Y, row3Y].forEach((ry) => {
      ctx.beginPath();
      ctx.moveTo(x, ry);
      ctx.lineTo(x + w, ry);
      ctx.stroke();
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = wave1Color;
    ctx.fillText(wave1Label, x, row1Y - amp - 5);
    ctx.fillStyle = wave2Color;
    ctx.fillText(wave2Label, x, row2Y - amp - 5);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(sumLabel, x, row3Y - sumAmp - 5);

    drawSineWave(ctx, x, row1Y, w, amp, cycles, phase1, wave1Color, 2.4, false, p1);
    drawSineWave(ctx, x, row2Y, w, amp, cycles, phase2, wave2Color, 2.4, true, p2);
    drawSumSineWave(ctx, x, row3Y, w, sumAmp, cycles, phase1, phase2, sumColor, 3.2, pOverlap);

    if (footerLeft || footerRight) {
      const footerY = y + h - 22;
      ctx.textBaseline = 'middle';
      if (footerLeft) {
        ctx.font = '700 15px ui-monospace, Menlo, monospace';
        ctx.fillStyle = '#cbd5e1';
        ctx.textAlign = 'left';
        ctx.fillText(footerLeft, x, footerY);
      }
      if (footerRight) {
        ctx.font = '700 14px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = footerRightColor;
        ctx.textAlign = 'right';
        ctx.fillText(footerRight, x + w, footerY);
      }
    }
    ctx.restore();
  }

  /**
   * 肥皂膜白光拓展视图 1：400–700 nm 可见光反射光谱分布图
   */
  function drawWhiteSpectrumPanel(ctx, box, dNm, opdNm, halfWaveLoss) {
    const padX = 24;
    const gx = box.x + padX;
    const gw = box.w - padX * 2;
    const topSafe = box.y + 58;
    const botSafe = box.y + box.h - 76;
    const gh = Math.max(80, botSafe - topSafe);
    if (gw < 80) return;

    const samples = Physics.whiteSpectrumProfile(opdNm, halfWaveLoss);
    const mixedRgb = Physics.whiteThinFilmRGB(opdNm, halfWaveLoss);

    ctx.save();
    // 50% 与 100% 参考横线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    [0.5, 1.0].forEach((lvl) => {
      const ly = topSafe + gh * (1 - lvl);
      ctx.beginPath();
      ctx.moveTo(gx, ly);
      ctx.lineTo(gx + gw, ly);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // 底部坐标基线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.beginPath();
    ctx.moveTo(gx, topSafe + gh);
    ctx.lineTo(gx + gw, topSafe + gh);
    ctx.stroke();

    // 光谱柱状分布
    const barGap = 2;
    const barW = Math.max(3, (gw - barGap * (samples.length - 1)) / samples.length);
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const bx = gx + i * (barW + barGap);
      const bh = Math.max(2, s.intensity * gh);
      const by = topSafe + gh - bh;
      ctx.fillStyle = rgbStr(s.rgb, 0.22 + 0.78 * s.intensity);
      roundRect(ctx, bx, by, barW, bh, 2);
      ctx.fill();
    }

    // 波长刻度
    ctx.font = '600 12px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textBaseline = 'top';
    [400, 500, 600, 700].forEach((wl, idx) => {
      const tx = gx + ((wl - 400) / 300) * gw;
      ctx.textAlign = idx === 0 ? 'left' : idx === 3 ? 'right' : 'center';
      ctx.fillText(`${wl}nm`, tx, topSafe + gh + 6);
    });

    // 合成色彩与物理读数卡片
    const swatchY = box.y + box.h - 46;
    const swatchW = 54;
    const swatchH = 26;
    roundRect(ctx, gx, swatchY, swatchW, swatchH, 7);
    ctx.fillStyle = `rgb(${mixedRgb[0]}, ${mixedRgb[1]}, ${mixedRgb[2]})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '700 14px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('探针合成色', gx + swatchW + 10, swatchY + swatchH * 0.5);

    ctx.font = '700 14px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'right';
    ctx.fillText(`d=${Math.round(dNm)}nm · 2nd=${Math.round(opdNm)}nm`, gx + gw, swatchY + swatchH * 0.5);
    ctx.restore();
  }

  /**
   * 肥皂膜白光拓展视图 2：红 / 绿 / 蓝三色代表波叠加对比
   */
  function drawRgbComparisonPanel(ctx, box, dNm, opdNm, halfWaveLoss, omegaT, p1, p2) {
    const padX = 22;
    const gx = box.x + padX;
    const gw = box.w - padX * 2;
    const topSafe = box.y + 52;
    const botSafe = box.y + box.h - 48;
    const innerH = Math.max(108, botSafe - topSafe);
    const slotH = innerH / 3;
    const amp = Math.max(8, Math.min(20, (slotH - 22) * 0.42));
    const pOverlap = Math.min(p1, p2);
    const mixedRgb = Physics.whiteThinFilmRGB(opdNm, halfWaveLoss);

    ctx.save();
    Physics.RGB_CHANNELS.forEach((ch, idx) => {
      const cy = topSafe + slotH * (idx + 0.6);
      const phi1 = halfWaveLoss ? Math.PI : 0;
      const phi2 = (2 * Math.PI * opdNm) / ch.wl;
      const inten = Physics.monoIntensity(opdNm, ch.wl, halfWaveLoss);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, cy);
      ctx.lineTo(gx + gw, cy);
      ctx.stroke();

      ctx.font = '600 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = ch.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(ch.label, gx, cy - amp - 4);

      ctx.font = '700 13px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`反射强度 ${Math.round(inten * 100)}%`, gx + gw, cy - amp - 4);

      drawSineWave(ctx, gx, cy, gw, amp * 0.72, 2.6, omegaT + phi1, ch.color, 1.1, false, p1);
      drawSineWave(ctx, gx, cy, gw, amp * 0.72, 2.6, omegaT + phi2, ch.color, 1.1, true, p2);
      drawSumSineWave(ctx, gx, cy, gw, amp, 2.6, omegaT + phi1, omegaT + phi2, ch.color, 3.0, pOverlap);
    });

    const swatchY = box.y + box.h - 40;
    roundRect(ctx, gx, swatchY, 48, 22, 6);
    ctx.fillStyle = `rgb(${mixedRgb[0]}, ${mixedRgb[1]}, ${mixedRgb[2]})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('三色强度错开 → 混合彩色条纹', gx + 58, swatchY + 11);

    ctx.font = '700 13px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'right';
    ctx.fillText(`d=${Math.round(dNm)}nm`, gx + gw, swatchY + 11);
    ctx.restore();
  }

  return {
    rgbStr,
    syncCanvasSize,
    roundRect,
    drawPanelBox,
    drawPillLabel,
    segProgress,
    drawSineWave,
    drawSumSineWave,
    drawRayWaveByPhase,
    drawDirectionArrow,
    drawLightSource,
    drawInterferenceScope,
    drawWhiteSpectrumPanel,
    drawRgbComparisonPanel,
  };
})();
