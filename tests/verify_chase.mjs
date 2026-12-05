import fs from "node:fs";
import assert from "node:assert/strict";

const htmlPath = new URL("../sims/01-chase-avoidance/index.html", import.meta.url);
const html = fs.readFileSync(htmlPath, "utf-8");

// 1. 离线单文件校验：禁止任何外部网络依赖
assert.ok(!/https?:\/\//i.test(html), "HTML 中不应包含任何外部 http/https 链接或依赖");

// 2. DOM ID 一致性校验：JS 引用的每个 ID 必须在 HTML 中存在
const domIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const domRefs = [...html.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
const missingIds = domRefs.filter((id) => !domIds.has(id));
assert.equal(
  missingIds.length,
  0,
  `HTML 中缺少 JS 引用的 DOM ID: ${missingIds.join(", ")}`
);

// 3. 提取完整 <script> 并做 JS 语法校验
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, "未能提取到 <script> 标签内容");
const fullScript = scriptMatch[1];
new Function(fullScript); // 若有语法错误会在此直接抛异常
console.log(
  `[PASS] 0. 单文件零外部依赖 + JS 完整语法 + DOM ID 一致性校验通过 (${domRefs.length} refs)`
);

// 4. 精确提取 PhysicsEngine 类源码并实例化
const engineMatch = fullScript.match(
  /\/\/ === PHYSICS_ENGINE_START ===([\s\S]*?)\/\/ === PHYSICS_ENGINE_END ===/
);
assert.ok(engineMatch, "未能提取到 PhysicsEngine 代码段");
const PhysicsEngine = new Function(`${engineMatch[1]}; return PhysicsEngine;`)();

function approxEqual(actual, expected, msg, tol = 1e-6) {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= tol,
    `${msg}: 期望 ${expected}，实际 ${actual} (误差 ${diff} > ${tol})`
  );
}

// 用例 1：高速后车追低速前车（匀速追尾）
{
  const sim = new PhysicsEngine({ d0: 40, vA0: 10, vB0: 20, aA: 0, aB: 0 });
  sim.status = "running";
  let t = 0;
  while (t < 10 && sim.status !== "collided") {
    t += 0.017; // 故意选用非整除步长测试子帧碰撞捕捉精度
    sim.advanceTo(t);
  }
  assert.equal(sim.status, "collided", "情景1 必须发生追尾");
  approxEqual(sim.t, 4.0, "情景1 碰撞时刻 t");
  approxEqual(sim.carA.x, 40.0, "情景1 甲车位移 xA");
  approxEqual(sim.carB.x, 80.0, "情景1 乙车位移 xB");
  approxEqual(sim.carA.v, 10.0, "情景1 甲车速度 vA");
  approxEqual(sim.carB.v, 20.0, "情景1 乙车速度 vB");
  approxEqual(sim.getGap(), 0.0, "情景1 碰撞车距 d");
  console.log("[PASS] 1. 高速追低速（匀速追尾）精确校验通过");
}

// 用例 2：刹车避险 + 刹车到零防倒车（刹车陷阱）
{
  const sim = new PhysicsEngine({ d0: 30, vA0: 10, vB0: 20, aA: 0, aB: -2 });
  sim.status = "running";
  for (let t = 0.016; t <= 15.0 + 1e-9; t += 0.016) {
    sim.advanceTo(Math.min(t, 15.0));
  }
  sim.advanceTo(15.0);

  assert.notEqual(sim.status, "collided", "情景2 刹车避险不应碰撞");
  assert.equal(sim.equalSpeedEvents.length, 1, "情景2 应记录 1 次共速临界点");
  approxEqual(sim.equalSpeedEvents[0].t, 5.0, "情景2 共速时刻 t");
  approxEqual(sim.equalSpeedEvents[0].v, 10.0, "情景2 共速速度 v");
  approxEqual(sim.equalSpeedEvents[0].gap, 5.0, "情景2 共速间距");
  approxEqual(sim.minGap, 5.0, "情景2 历史最小间距 d_min");

  // 乙车在 t=10s 应已精确刹停在 xB = 100m，到 t=15s 绝对不能倒车
  approxEqual(sim.t, 15.0, "情景2 终态时刻 t");
  approxEqual(sim.carB.v, 0.0, "情景2 乙车刹停后速度必须保持为 0");
  approxEqual(sim.carB.a, 0.0, "情景2 乙车刹停后加速度必须自动归零");
  approxEqual(sim.carB.x, 100.0, "情景2 乙车刹停后位移严格停在 100m 不倒退");
  approxEqual(sim.carA.x, 150.0, "情景2 甲车 15s 匀速位移");
  approxEqual(sim.getGap(), 80.0, "情景2 15s 时车距 d = 30 + 150 - 100");
  console.log("[PASS] 2. 刹车避险（共速最小间距5m + 刹停绝不倒车）精确校验通过");
}

// 用例 3：持续加速追尾
{
  const sim = new PhysicsEngine({ d0: 50, vA0: 10, vB0: 10, aA: 0, aB: 4 });
  sim.status = "running";
  let t = 0;
  while (t < 10 && sim.status !== "collided") {
    t += 0.023;
    sim.advanceTo(t);
  }
  assert.equal(sim.status, "collided", "情景3 持续加速必须追尾");
  approxEqual(sim.t, 5.0, "情景3 碰撞时刻 t = sqrt(2*50/4) = 5.0");
  approxEqual(sim.carA.x, 50.0, "情景3 甲车位移");
  approxEqual(sim.carB.x, 100.0, "情景3 乙车位移");
  approxEqual(sim.carB.v, 30.0, "情景3 乙车撞击瞬时速度 vB = 10 + 4*5");
  approxEqual(sim.getGap(), 0.0, "情景3 碰撞间距");
  console.log("[PASS] 3. 持续加速追尾精确校验通过");
}

// 用例 4：临界相撞（Δ = 0 相切擦碰容错验证）
{
  const sim = new PhysicsEngine({ d0: 25, vA0: 10, vB0: 20, aA: 0, aB: -2 });
  sim.status = "running";
  for (let i = 1; i <= 600 && sim.status !== "collided"; i++) {
    sim.advanceTo(i / 60);
  }
  assert.equal(sim.status, "collided", "情景4 临界相撞 (Δ=0) 必须被准确捕获");
  approxEqual(sim.t, 5.0, "情景4 临界碰撞时刻 t", 1e-4);
  approxEqual(sim.carA.v, 10.0, "情景4 甲车临界速度", 1e-4);
  approxEqual(sim.carB.v, 10.0, "情景4 乙车临界速度", 1e-4);
  approxEqual(sim.carA.x, 50.0, "情景4 甲车临界位移", 1e-3);
  approxEqual(sim.carB.x, 75.0, "情景4 乙车临界位移", 1e-3);
  approxEqual(sim.getGap(), 0.0, "情景4 临界碰撞车距");
  console.log("[PASS] 4. 临界相撞（Δ=0 相切擦碰）精确校验通过");
}

// 用例 5：运行中多段键盘实时切换加速度
{
  const sim = new PhysicsEngine({ d0: 60, vA0: 12, vB0: 24, aA: 0, aB: 0 });
  sim.status = "running";
  // 0 ~ 1.5s 匀速
  for (let i = 1; i <= 90; i++) {
    sim.advanceTo((1.5 * i) / 90);
  }
  sim.setAcceleration("B", -4); // t = 1.5s 乙车刹车 -4
  // 1.5 ~ 3.5s
  for (let i = 1; i <= 120; i++) {
    sim.advanceTo(1.5 + (2.0 * i) / 120);
  }
  sim.setAcceleration("A", 2); // t = 3.5s 甲车加速 +2
  // 3.5 ~ 5.0s
  for (let i = 1; i <= 90; i++) {
    sim.advanceTo(3.5 + (1.5 * i) / 90);
  }

  assert.notEqual(sim.status, "collided", "情景5 多段变加速不应碰撞");
  // 解析手算验证：
  // xA = 12*3.5 + (12*1.5 + 0.5*2*1.5^2) = 42 + 20.25 = 62.25, vA = 12 + 2*1.5 = 15.0
  // xB = 24*1.5 + (24*3.5 - 0.5*4*3.5^2) = 36 + 84 - 24.5 = 95.5, vB = 24 - 4*3.5 = 10.0
  // gap = 60 + 62.25 - 95.5 = 26.75
  approxEqual(sim.t, 5.0, "情景5 时刻");
  approxEqual(sim.carA.x, 62.25, "情景5 甲车多段位移");
  approxEqual(sim.carA.v, 15.0, "情景5 甲车多段速度");
  approxEqual(sim.carB.x, 95.5, "情景5 乙车多段位移");
  approxEqual(sim.carB.v, 10.0, "情景5 乙车多段速度");
  approxEqual(sim.getGap(), 26.75, "情景5 多段实时间距");
  console.log("[PASS] 5. 运行中多段实时变加速度分段解析解校验通过");
}

// 用例 6：静止状态下施加负加速度（绝不产生负速度倒车）
{
  const sim = new PhysicsEngine({ d0: 20, vA0: 0, vB0: 0, aA: -4, aB: -4 });
  sim.status = "running";
  sim.advanceTo(3.0);
  approxEqual(sim.carA.a, 0.0, "情景6 甲车静止刹车加速度应保持 0");
  approxEqual(sim.carB.a, 0.0, "情景6 乙车静止刹车加速度应保持 0");
  approxEqual(sim.carA.v, 0.0, "情景6 甲车速度保持 0");
  approxEqual(sim.carB.v, 0.0, "情景6 乙车速度保持 0");
  approxEqual(sim.carA.x, 0.0, "情景6 甲车位移保持 0");
  approxEqual(sim.carB.x, 0.0, "情景6 乙车位移保持 0");

  // 运行中静止后再按刹车也应强制为 0
  const effA = sim.setAcceleration("A", -5);
  approxEqual(effA, 0.0, "情景6 运行中静止刹车返回值应为 0");
  sim.advanceTo(5.0);
  approxEqual(sim.carA.v, 0.0, "情景6 静止刹车后续速度仍为 0");
  console.log("[PASS] 6. 静止状态刹车防倒车约束校验通过");
}

console.log("\nALL_PHYSICS_TESTS_PASSED (6/6)");
