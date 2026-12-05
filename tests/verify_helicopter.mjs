import fs from "node:fs";
import assert from "node:assert/strict";

const htmlPath = new URL("../sims/02-helicopter-hoop/index.html", import.meta.url);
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

// 4. 提取解析核心 ProjectilePhysics 与关卡表 CAMPAIGN_LEVELS
const engineMatch = fullScript.match(
  /\/\/ === PHYSICS_ENGINE_START ===([\s\S]*?)\/\/ === PHYSICS_ENGINE_END ===/
);
assert.ok(engineMatch, "未能提取到 PhysicsEngine 代码段");
const { ProjectilePhysics, CAMPAIGN_LEVELS } = new Function(
  `${engineMatch[1]}; return { ProjectilePhysics, CAMPAIGN_LEVELS };`
)();

function approxEqual(actual, expected, msg, tol = 1e-6) {
  const diff = Math.abs(actual - expected);
  assert.ok(diff <= tol, `${msg}: 期望 ${expected}，实际 ${actual} (误差 ${diff} > ${tol})`);
}

// 用例 1：核心解析公式校验（g = 10 m/s²）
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
  // h=5m -> t=1s, v0=10m/s -> landingX = 10.0m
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

console.log("\nALL_HELICOPTER_TESTS_PASSED (4/4)");
