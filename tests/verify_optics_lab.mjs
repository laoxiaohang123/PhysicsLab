import fs from "node:fs";
import assert from "node:assert/strict";

const htmlPath = new URL("../sims/04-optics-lab/index.html", import.meta.url);
const html = fs.readFileSync(htmlPath, "utf-8");

function approxEqual(actual, expected, msg, tol = 1e-6) {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= tol,
    `${msg}: 期望 ${expected}，实际 ${actual} (误差 ${diff} > ${tol})`
  );
}

// 1. 零外链校验 + 单 <script> 标签 + DOM ID 一致性 + JS 完整语法校验
{
  const foundUrls = [...html.matchAll(/https?:\/\/[^\s"'<>]+/gi)].map((m) => m[0]);
  assert.equal(
    foundUrls.length,
    0,
    `发现未允许的外部链接: ${foundUrls.join(", ")}`
  );

  const scriptMatches = [...html.matchAll(/<script>\s*([\s\S]*?)<\/script>/g)];
  assert.equal(
    scriptMatches.length,
    1,
    `期望恰好 1 个内联 <script> 标签，实际为 ${scriptMatches.length}`
  );
  const fullScript = scriptMatches[0][1];

  const domIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const domRefs = [...fullScript.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  const missingIds = domRefs.filter((id) => !domIds.has(id));
  assert.equal(
    missingIds.length,
    0,
    `HTML 中缺少 JS 引用的 DOM ID: ${missingIds.join(", ")}`
  );

  new Function(fullScript);
  console.log(`[PASS] 1. 零外链 + 单脚本语法 + DOM ID 一致性校验通过 (${domRefs.length} refs)`);
}

// 2. 精确提取纯物理核心 OpticsPhysics
const engineMatch = html.match(
  /\/\/ === PHYSICS_ENGINE_START ===([\s\S]*?)\/\/ === PHYSICS_ENGINE_END ===/
);
assert.ok(engineMatch, "未能提取到 OpticsPhysics 纯物理核心代码段");
const OpticsPhysics = new Function(`${engineMatch[1]}; return OpticsPhysics;`)();

// 3. 双波精确叠加回归校验（严防 180° 相位倒置）
{
  const deltaPhis = [0, 0.5 * Math.PI, Math.PI, 1.5 * Math.PI, 2 * Math.PI, 2.5 * Math.PI, 3 * Math.PI, 4 * Math.PI, 5.2 * Math.PI];
  let count = 0;
  for (const dPhi of deltaPhis) {
    for (let k = 0; k <= 24; k++) {
      const theta = (k / 24) * 2 * Math.PI;
      const phi1 = 0.37;
      const phi2 = phi1 + dPhi;
      const res = OpticsPhysics.superposeTwoWaves(theta, phi1, phi2);
      approxEqual(res.ySum, res.y1 + res.y2, `dPhi=${dPhi}, theta=${theta} ySum == y1 + y2`, 1e-12);
      const analytic = res.signedFactor * Math.sin(theta - 0.5 * (phi1 + phi2));
      approxEqual(res.ySum, analytic, `dPhi=${dPhi} 带符号合成振幅恒等式`, 1e-12);
      count++;
    }
  }

  // Δφ = 2π（如增反膜最小厚度）：波1与波2完全同相，signedFactor = -2，ySum = 2*y1（绝不反相）
  for (let k = 0; k <= 16; k++) {
    const theta = (k / 16) * 2 * Math.PI;
    const res = OpticsPhysics.superposeTwoWaves(theta, Math.PI, 3 * Math.PI);
    approxEqual(res.signedFactor, -2, "Δφ=2π 时 signedFactor == -2", 1e-12);
    approxEqual(res.ySum, 2 * res.y1, "Δφ=2π 时波峰叠加波峰必须为 2*y1", 1e-12);
  }
  console.log(`[PASS] 2. 双波精确叠加与防 180° 倒相校验通过 (${count} points)`);
}

// 4. 模块 01 肥皂薄膜物理校验
{
  // d -> 0 极薄边缘：开启半波损失为暗纹(0)，关闭为亮纹(1)
  approxEqual(OpticsPhysics.monoIntensity(0, 589, true), 0, "d=0 开启半波损失强度为 0", 1e-12);
  approxEqual(OpticsPhysics.monoIntensity(0, 589, false), 1, "d=0 关闭半波损失强度为 1", 1e-12);
  const topThinNoHw = OpticsPhysics.evaluateSoapAt(0, 0.05, 589, false);
  const topThinHw = OpticsPhysics.evaluateSoapAt(0, 0.05, 589, true);
  assert.ok(topThinNoHw.intensity > 0.99, `极薄顶端无半波损失应接近亮纹 (got ${topThinNoHw.intensity})`);
  assert.ok(topThinHw.intensity < 0.01, `极薄顶端有半波损失应接近暗纹 (got ${topThinHw.intensity})`);

  // 半波损失作用在波 1（phi1），波 2 仅携带 2d 光程相位
  const sNoHw = OpticsPhysics.evaluateSoapAt(0.5, 1.0, 589, false);
  const sHw = OpticsPhysics.evaluateSoapAt(0.5, 1.0, 589, true);
  approxEqual(sNoHw.phi1, 0, "无半波损失 phi1 == 0", 1e-12);
  approxEqual(sHw.phi1, Math.PI, "开启半波损失 phi1 == π", 1e-12);
  approxEqual(sNoHw.phi2, sNoHw.opdPhase, "无半波损失 phi2 == opdPhase", 1e-12);
  approxEqual(sHw.phi2, sHw.opdPhase, "开启半波损失 phi2 仍 == opdPhase", 1e-12);

  // 通过单调二分定位精确满足 2d = k*λ介 与 (k+0.5)*λ介 的竖直位置
  const findYForRatio2d = (targetRatio, lambdaNm) => {
    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 60; iter++) {
      const mid = 0.5 * (lo + hi);
      const ev = OpticsPhysics.evaluateSoapAt(mid, 1.0, lambdaNm, false);
      if (ev.ratio2d < targetRatio) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };

  for (const k of [1, 2, 3, 4, 5]) {
    const yBright = findYForRatio2d(k, 589);
    const evBNoHw = OpticsPhysics.evaluateSoapAt(yBright, 1.0, 589, false);
    const evBHw = OpticsPhysics.evaluateSoapAt(yBright, 1.0, 589, true);
    approxEqual(evBNoHw.intensity, 1, `肥皂膜 2d=${k}λ介 简化模型亮纹`, 1e-8);
    approxEqual(evBHw.intensity, 0, `肥皂膜 2d=${k}λ介 半波损失暗纹`, 1e-8);

    const yDark = findYForRatio2d(k + 0.5, 589);
    const evDNoHw = OpticsPhysics.evaluateSoapAt(yDark, 1.0, 589, false);
    const evDHw = OpticsPhysics.evaluateSoapAt(yDark, 1.0, 589, true);
    approxEqual(evDNoHw.intensity, 0, `肥皂膜 2d=${k + 0.5}λ介 简化模型暗纹`, 1e-8);
    approxEqual(evDHw.intensity, 1, `肥皂膜 2d=${k + 0.5}λ介 半波损失亮纹`, 1e-8);
  }

  // 白光光谱与合成 RGB 校验
  const profile = OpticsPhysics.whiteSpectrumProfile(800, true);
  assert.equal(profile.length, 31, "白光光谱应含 31 个采样点 (400-700nm 步长 10nm)");
  for (const pt of profile) {
    assert.ok(pt.intensity >= 0 && pt.intensity <= 1, "光谱强度应在 [0,1]");
    approxEqual(pt.intensity, OpticsPhysics.monoIntensity(800, pt.wl, true), `白光采样点 ${pt.wl}nm 一致性`, 1e-12);
  }
  const mixed = OpticsPhysics.whiteThinFilmRGB(800, true);
  assert.ok(mixed.every((c) => Number.isInteger(c) && c >= 0 && c <= 255), "白光合成 RGB 须为 [0,255] 整数");
  console.log("[PASS] 3. 模块 01 肥皂薄膜（明暗条件 + 半波损失归属 + 白光光谱）校验通过");
}

// 5. 模块 02 光学验平物理校验（2d 倍率 + 波长耦合 + 头凹屁股凸 + 防穿模）
{
  const shimUm = 1.83;
  const lambda = 610;
  const edge = OpticsPhysics.evaluateFlatnessAt(1.0, shimUm, 0, lambda);
  approxEqual(edge.shimHalfWaves, 6.0, "1.83 μm 对 610 nm 应恰好为 6.0 λ/2", 1e-12);
  approxEqual(edge.ratio2d, 6.0, "右端空气膜往返光程差 2d 应为 6.0 λ（而非 3.0 λ）", 1e-12);

  for (let k = 0; k <= 6; k++) {
    const evDark = OpticsPhysics.evaluateFlatnessAt(k / 6, shimUm, 0, lambda);
    assert.ok(evDark.intensity <= 1e-12, `u=${k}/6 应为暗纹 (intensity=${evDark.intensity})`);
    if (k < 6) {
      const evBright = OpticsPhysics.evaluateFlatnessAt((k + 0.5) / 6, shimUm, 0, lambda);
      assert.ok(evBright.intensity >= 1 - 1e-12, `u=${k + 0.5}/6 应为亮纹 (intensity=${evBright.intensity})`);
    }
  }

  // 波长耦合：红光 650nm -> 蓝紫光 430nm，条纹密度按 650/430 倍增加
  const evRed = OpticsPhysics.evaluateFlatnessAt(1.0, shimUm, 0, 650);
  const evViolet = OpticsPhysics.evaluateFlatnessAt(1.0, shimUm, 0, 430);
  approxEqual(evViolet.shimHalfWaves / evRed.shimHalfWaves, 650 / 430, "条纹总根数与波长严格成反比", 1e-12);

  // 头凹屁股凸定量检验：同一等厚值 airGapNm = H，凹陷对应位置 < 平面对应位置 < 凸起对应位置
  const targetGapNm = 915; // 1.83 μm 劈尖中点 u=0.5 处的空气膜厚度
  const uFlat = targetGapNm / (shimUm * 1000);
  const uConcave = (targetGapNm + (-200)) / (shimUm * 1000); // airGap = shim*u - (-200) = targetGap
  const uConvex = (targetGapNm + 200) / (shimUm * 1000);    // airGap = shim*u - (+200) = targetGap
  assert.ok(uConcave < uFlat && uFlat < uConvex, "口诀验证：凹陷等厚线偏头(左)，凸起偏屁股(右)");
  approxEqual(
    OpticsPhysics.evaluateFlatnessAt(uConcave, shimUm, -200, lambda).airGapNm,
    targetGapNm,
    "凹陷偏移点空气隙严格等于目标等厚值",
    1e-9
  );
  approxEqual(
    OpticsPhysics.evaluateFlatnessAt(uConvex, shimUm, 200, lambda).airGapNm,
    targetGapNm,
    "凸起偏移点空气隙严格等于目标等厚值",
    1e-9
  );

  // 全域网格防穿模校验
  let gridCases = 0;
  for (let u = 0; u <= 1.0001; u += 0.1) {
    for (let s = 0.9; s <= 4.201; s += 0.55) {
      for (const rawD of [-2000, -500, 0, 300, 1500, 5000]) {
        const ev = OpticsPhysics.evaluateFlatnessAt(u, s, rawD, 550);
        assert.ok(ev.airGapNm >= 0, `禁止穿模：u=${u}, s=${s}, raw=${rawD} -> airGap=${ev.airGapNm}`);
        assert.ok(
          ev.effectiveDefectNm <= 0.88 * ev.baseGapNm + 1e-9,
          `有效凸起不能超过基地间隙 88%：effective=${ev.effectiveDefectNm}, base=${ev.baseGapNm}`
        );
        gridCases++;
      }
    }
  }
  console.log(`[PASS] 4. 模块 02 光学验平（6 级暗纹 + 波长耦合 + 头凹屁股凸 + ${gridCases} 网格防穿模）校验通过`);
}

// 6. 模块 03 增反膜与增透膜物理校验
{
  const wl0 = 550;
  const n0 = OpticsPhysics.N_AIR;
  const n1 = OpticsPhysics.N_COATING_FILM;
  const n2 = OpticsPhysics.N_COATING_GLASS;
  const lMed = wl0 / n1;

  // d = λ介/4 最小增透
  const evAR = OpticsPhysics.evaluateCoating(lMed * 0.25, wl0);
  assert.ok(evAR.refFactor <= 1e-12, `λ介/4 处反射干涉因子应为 0 (got ${evAR.refFactor})`);
  assert.equal(evAR.schematicReflectPct, 0, "λ介/4 示意反射率应为 0%");
  const expectedMinR = Math.pow((n1 * n1 - n0 * n2) / (n1 * n1 + n0 * n2), 2);
  approxEqual(evAR.fresnelReflectance, expectedMinR, "λ介/4 单层菲涅耳精确极小反射率", 1e-12);

  // d = λ介/2 最小增反
  const evHR = OpticsPhysics.evaluateCoating(lMed * 0.5, wl0);
  assert.ok(evHR.refFactor >= 1 - 1e-12, `λ介/2 处反射干涉因子应为 1 (got ${evHR.refFactor})`);
  assert.equal(evHR.schematicReflectPct, 85, "λ介/2 示意反射率应为 85%");
  const expectedMaxR = Math.pow((n0 - n2) / (n0 + n2), 2);
  approxEqual(evHR.fresnelReflectance, expectedMaxR, "λ介/2 半波层等效裸玻璃菲涅耳反射率", 1e-12);

  // 能量守恒 R + T == 1 全扫描
  for (let d = 20; d <= 500; d += 10) {
    const ev = OpticsPhysics.evaluateCoating(d, wl0);
    approxEqual(ev.fresnelReflectance + ev.fresnelTransmittance, 1.0, `d=${d}nm 菲涅耳 R+T=1`, 1e-12);
    assert.equal(ev.schematicReflectPct + ev.schematicTransmitPct, 100, `d=${d}nm 示意能量守恒`);
  }

  // 质检挑战全高阶识别（含短波 460nm 的 1.25 / 1.50 阶）
  const wlShort = 460;
  const lMedShort = wlShort / n1;
  assert.equal(
    OpticsPhysics.classifyCoatingSubmission(Math.round(lMedShort * 0.25), wlShort, 'ar').status,
    'pass',
    "460nm 最小增透 λ介/4 应通过"
  );
  for (const rAr of [0.75, 1.25]) {
    const cls = OpticsPhysics.classifyCoatingSubmission(Math.round(lMedShort * rAr), wlShort, 'ar');
    assert.equal(cls.status, 'higher_order', `460nm 增透 ${rAr}λ介 应识别为高阶厚度`);
  }
  for (const rHr of [1.0, 1.5]) {
    const cls = OpticsPhysics.classifyCoatingSubmission(Math.round(lMedShort * rHr), wlShort, 'hr');
    assert.equal(cls.status, 'higher_order', `460nm 增反 ${rHr}λ介 应识别为高阶厚度`);
  }

  // 随机初始膜厚 100 次均不应直接中靶或落入高阶
  for (let i = 0; i < 100; i++) {
    for (const mType of ['ar', 'hr']) {
      for (const w of [460, 500, 550, 600, 650]) {
        const startD = OpticsPhysics.pickCoatingChallengeStartD(w, mType);
        const cls = OpticsPhysics.classifyCoatingSubmission(startD, w, mType);
        assert.equal(cls.status, 'fail', `初始膜厚 ${startD}nm (${w}nm, ${mType}) 不应直接通过或落入高阶`);
      }
    }
  }
  console.log("[PASS] 5. 模块 03 增反增透膜（Airy/Fresnel 精确解 + 全高阶质检 + 挑战初始避让）校验通过");
}

console.log("\nALL_OPTICS_TESTS_PASSED (5/5)");
