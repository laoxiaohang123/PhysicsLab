import fs from "node:fs";
import assert from "node:assert/strict";

const htmlPath = new URL("../sims/02-helicopter-hoop/24号某明星投篮v2.html", import.meta.url);
const html = fs.readFileSync(htmlPath, "utf-8");

// 1. 零外部依赖校验（已彻底移除 Tailwind CDN 与远程字体）
assert.ok(!/https?:\/\//i.test(html), "HTML 中不应包含任何外部 http/https 链接或依赖");

// 2. DOM ID 一致性校验
const domIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const domRefs = [...html.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
const missingIds = domRefs.filter((id) => !domIds.has(id));
assert.equal(missingIds.length, 0, `HTML 中缺少 JS 引用的 DOM ID: ${missingIds.join(", ")}`);

// 3. 完整脚本语法校验
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, "未能提取到 <script> 标签内容");
const fullScript = scriptMatch[1];
new Function(fullScript);
console.log(
  `[PASS] 0. 单文件零外部依赖 + JS 完整语法 + DOM ID 一致性校验通过 (${domRefs.length} refs)`
);

// 4. 提取解析核心 ProjectilePhysics、BgmTiming4A 与关卡表 CAMPAIGN_LEVELS
const engineMatch = fullScript.match(
  /\/\/ === PHYSICS_ENGINE_START ===([\s\S]*?)\/\/ === PHYSICS_ENGINE_END ===/
);
assert.ok(engineMatch, "未能提取到 PhysicsEngine 代码段");
const { ProjectilePhysics, BgmTiming4A, CAMPAIGN_LEVELS } = new Function(
  `${engineMatch[1]}; return { ProjectilePhysics, BgmTiming4A, CAMPAIGN_LEVELS };`
)();

function approxEqual(actual, expected, msg, tol = 1e-6) {
  const diff = Math.abs(actual - expected);
  assert.ok(diff <= tol, `${msg}: 期望 ${expected}，实际 ${actual} (误差 ${diff} > ${tol})`);
}

// 用例 1：核心平抛解析公式校验（g = 10 m/s²）
{
  approxEqual(ProjectilePhysics.flightTime(20), 2.0, "h=20m 下落时间");
  approxEqual(ProjectilePhysics.range(20, 12), 24.0, "h=20m, v0=12m/s 射程");
  approxEqual(ProjectilePhysics.requiredV0(45, 36), 12.0, "h=45m, x=36m 所需初速度");
  approxEqual(ProjectilePhysics.requiredHeight(12, 18), 11.25, "v0=12m/s, x=18m 所需高度");
  console.log("[PASS] 1. 平抛基本解析公式校验通过");
}

// 用例 2：全部 9 关闯关目标解（含小数关与 √2/√3/√6 无理数关）严格零误差命中
{
  assert.equal(CAMPAIGN_LEVELS.length, 9, "应包含 9 个闯关关卡");
  for (const lv of CAMPAIGN_LEVELS) {
    const h = lv.adjust === "height" ? lv.targetH : lv.h;
    const v0 = lv.adjust === "vel" ? lv.targetV0 : lv.v0;
    const x = lv.adjust === "hoop" ? lv.targetX : lv.hoopX;
    const res = ProjectilePhysics.evaluateShot(h, v0, x);
    assert.ok(res.scored && res.bullseye, `第 ${lv.id} 关目标解必须精确空心命中`);
    approxEqual(res.absErr, 0, `第 ${lv.id} 关目标解理论误差`, 1e-9);
  }
  console.log("[PASS] 2. 全部 9 关目标解析解精确命中校验通过 (含小数/无理数关卡)");
}

// 用例 3：进框容错（±0.50 m）与空心奖励（±0.15 m）边界判定
{
  const bull = ProjectilePhysics.evaluateShot(5, 10, 10.14);
  assert.equal(bull.scored, true, "误差 0.14m 应判进框");
  assert.equal(bull.bullseye, true, "误差 0.14m 应判空心");

  const rimIn = ProjectilePhysics.evaluateShot(5, 10, 10.49);
  assert.equal(rimIn.scored, true, "误差 0.49m 应判进框");
  assert.equal(rimIn.bullseye, false, "误差 0.49m 不应判空心");

  const missOut = ProjectilePhysics.evaluateShot(5, 10, 10.51);
  assert.equal(missOut.scored, false, "误差 0.51m 应判打铁");
  assert.equal(missOut.bullseye, false, "误差 0.51m 不应判空心");
  console.log("[PASS] 3. ±0.50 m 进框与 ±0.15 m 空心边界判定校验通过");
}

// 用例 4：瞬时状态解析评估与落地精确截断（绝不穿出地面 y < 0）
{
  const s0 = ProjectilePhysics.evalAt(20, 12, 0);
  approxEqual(s0.x, 0, "t=0 水平位移");
  approxEqual(s0.y, 20, "t=0 高度");
  assert.equal(s0.landed, false, "t=0 未落地");

  const sMid = ProjectilePhysics.evalAt(20, 12, 1.0);
  approxEqual(sMid.x, 12, "t=1s 水平位移");
  approxEqual(sMid.y, 15, "t=1s 高度 (20 - 0.5*10*1^2)");
  approxEqual(sMid.vx, 12, "t=1s 水平分速度");
  approxEqual(sMid.vy, -10, "t=1s 竖直分速度");
  assert.equal(sMid.landed, false, "t=1s 未落地");

  const sOver = ProjectilePhysics.evalAt(20, 12, 2.5);
  approxEqual(sOver.t, 2.0, "超时应截断至落地时刻 2.0s");
  approxEqual(sOver.x, 24.0, "超时截断水平落点");
  approxEqual(sOver.y, 0.0, "超时截断高度必须为 0（不穿地）");
  assert.equal(sOver.landed, true, "超时应标记已落地");
  console.log("[PASS] 4. 任意时刻解析轨迹与落地防穿地截断校验通过");
}

// 用例 5：斜抛严格解析解校验（45°最远射程、互补角、高空斜上抛、俯角斜下抛防有效数字抵消与平地边界）
{
  // 平地 45° 最远射程：h=0, v0=20, θ=45°
  const t45 = ProjectilePhysics.flightTime(0, 20, 45);
  approxEqual(t45, 2 * Math.SQRT2, "平地 45° 飞行时间 2√2 s");
  approxEqual(ProjectilePhysics.range(0, 20, 45), 40.0, "平地 45° 最远射程 40m");
  approxEqual(ProjectilePhysics.apex(0, 20, 45).y, 10.0, "平地 45° 最大高度 10m");

  // 互补角同落点：h=0, v0=20, θ=30° 与 θ=60°
  const r30 = ProjectilePhysics.range(0, 20, 30);
  const r60 = ProjectilePhysics.range(0, 20, 60);
  approxEqual(r30, 20 * Math.sqrt(3), "h=0, v0=20, 30° 射程 20√3");
  approxEqual(r60, 20 * Math.sqrt(3), "h=0, v0=20, 60° 射程 20√3");
  approxEqual(r30 - r60, 0, "30° 与 60° 互补角应同落点", 1e-9);

  // 高空斜上抛：h=15, v0=20, θ=30° (vy0 = 10)
  const tUp = ProjectilePhysics.flightTime(15, 20, 30);
  approxEqual(tUp, 3.0, "h=15, v0=20, θ=30° 飞行时间 3.0s");
  const apexUp = ProjectilePhysics.apex(15, 20, 30);
  approxEqual(apexUp.t, 1.0, "h=15, v0=20, θ=30° 顶点时刻 1.0s");
  approxEqual(apexUp.y, 20.0, "h=15, v0=20, θ=30° 最高点 20m");
  approxEqual(ProjectilePhysics.range(15, 20, 30), 30 * Math.sqrt(3), "h=15, v0=20, θ=30° 射程 30√3");
  const atApex = ProjectilePhysics.evalAt(15, 20, 1.0, 30);
  approxEqual(atApex.vy, 0.0, "顶点时刻 vy 必须为 0");
  const atLand = ProjectilePhysics.evalAt(15, 20, 3.0, 30);
  approxEqual(atLand.y, 0.0, "落地时刻高度为 0");
  assert.equal(atLand.landed, true, "t=3.0s 应判定落地");

  // 俯角斜下抛：h=20, v0=10, θ=-30° (vy0 = -5)
  const tDown = ProjectilePhysics.flightTime(20, 10, -30);
  const expectedDown = (-5 + Math.sqrt(425)) / 10;
  approxEqual(tDown, expectedDown, "俯角 -30° 解析落地时间");
  const yCheck = 20 + (-5) * tDown - 0.5 * 10 * tDown * tDown;
  approxEqual(yCheck, 0.0, "俯角解析根代入高度方程必归零", 1e-9);
  const clampDown = ProjectilePhysics.evalAt(20, 10, 99, -30);
  approxEqual(clampDown.y, 0.0, "俯角超时截断不穿地");
  assert.equal(clampDown.landed, true, "俯角超时应标记已落地");

  // h=0 平地 θ<=0 边界
  assert.equal(ProjectilePhysics.flightTime(0, 15, 0), 0, "h=0 平抛时间应为 0");
  assert.equal(ProjectilePhysics.flightTime(0, 15, -20), 0, "h=0 俯抛时间应为 0");
  assert.equal(ProjectilePhysics.range(0, 15, -20), 0, "h=0 俯抛射程应为 0");
  console.log("[PASS] 5. 斜抛解析解（45°最远/互补角/高空斜上抛/俯角斜下抛/平地边界）校验通过");
}

// 用例 6：方案 4A 90s 对轴积分、告警压低与尾音淡出包络校验
{
  const tw = BgmTiming4A.WARN_WALL_T;
  approxEqual(BgmTiming4A.evalAudioPos(tw), 46.35, "66.21s 告警点精确踩中原曲 46.35s");
  approxEqual(BgmTiming4A.evalRate(0), 0.70, "0s 初始速率 0.70×");
  approxEqual(BgmTiming4A.evalRate(BgmTiming4A.RAMP_T0), 0.70, "ramp 起点速率 0.70×");
  approxEqual(
    BgmTiming4A.evalRate((BgmTiming4A.RAMP_T0 + BgmTiming4A.RAMP_T1) / 2),
    1.10,
    "3.5s 余弦加速中点速率 1.10×"
  );
  approxEqual(BgmTiming4A.evalRate(BgmTiming4A.RAMP_T1), 1.50, "ramp 终点速率 1.50×");
  approxEqual(BgmTiming4A.evalRate(90.0), 1.50, "90s 末尾速率 1.50×");

  const endPos = BgmTiming4A.evalAudioPos(90.0);
  approxEqual(endPos, 80.34857142857143, "90.0s 累计原曲播放终点");
  assert.ok(endPos < 82.0, `BGM 终点 ${endPos.toFixed(3)}s 必须严格小于裁剪 MP3 总长 82.0s`);

  approxEqual(BgmTiming4A.evalWarnDuck(tw - 0.01), 1.0, "告警前不压低");
  approxEqual(BgmTiming4A.evalWarnDuck(tw + 0.08), 0.24, "0.08s 平滑压低至 24%");
  approxEqual(BgmTiming4A.evalWarnDuck(tw + 0.76), 0.24, "0.76s 告警末尾维持 24%");
  approxEqual(BgmTiming4A.evalWarnDuck(tw + 0.76 + 0.38), 1.0, "0.38s 回升结束恢复 1.0");

  approxEqual(BgmTiming4A.evalFadeOut(89.0), 1.0, "89.0s 未进入淡出");
  approxEqual(BgmTiming4A.evalFadeOut(89.5), 0.5, "89.5s 余弦淡出中点 0.5");
  approxEqual(BgmTiming4A.evalFadeOut(90.0), 0.0, "90.0s 淡出归零防爆音");
  console.log("[PASS] 6. 方案 4A 90s 对轴曲线、告警压低回升与尾音淡出校验通过");
}

// 用例 7：单文件内联 MP3 Base64 完整性校验
{
  const audioMatch = fullScript.match(
    /\/\/ === AUDIO_ASSETS_START ===([\s\S]*?)\/\/ === AUDIO_ASSETS_END ===/
  );
  assert.ok(audioMatch, "未能提取到 AUDIO_ASSETS 代码段");
  const { BGM_MP3_B64, SFX_GOAL_MP3_B64 } = new Function(
    `${audioMatch[1]}; return { BGM_MP3_B64, SFX_GOAL_MP3_B64 };`
  )();

  assert.ok(typeof BGM_MP3_B64 === "string" && BGM_MP3_B64.length > 1000, "BGM_MP3_B64 不应为空或占位符");
  assert.ok(typeof SFX_GOAL_MP3_B64 === "string" && SFX_GOAL_MP3_B64.length > 1000, "SFX_GOAL_MP3_B64 不应为空或占位符");

  const bgmBuf = Buffer.from(BGM_MP3_B64, "base64");
  const sfxBuf = Buffer.from(SFX_GOAL_MP3_B64, "base64");
  assert.ok(bgmBuf.length > 200 * 1024, `BGM MP3 解码体积过小: ${bgmBuf.length} bytes`);
  assert.ok(sfxBuf.length > 10 * 1024, `SFX MP3 解码体积过小: ${sfxBuf.length} bytes`);

  function isValidMp3Header(buf) {
    const hasId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
    const hasFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    return hasId3 || hasFrameSync;
  }

  assert.ok(isValidMp3Header(bgmBuf), "BGM_MP3_B64 必须具备合法 MP3 (ID3/MPEG) 文件头");
  assert.ok(isValidMp3Header(sfxBuf), "SFX_GOAL_MP3_B64 必须具备合法 MP3 (ID3/MPEG) 文件头");
  console.log(
    `[PASS] 7. 单文件内联 MP3 Base64 完整性校验通过 (BGM=${(bgmBuf.length / 1024).toFixed(1)}KB, SFX=${(sfxBuf.length / 1024).toFixed(1)}KB)`
  );
}

console.log("\nALL_HELICOPTER_TESTS_PASSED (7/7)");
