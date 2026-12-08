import fs from "node:fs";
import assert from "node:assert/strict";

const htmlPath = new URL("../sims/03-rope-knots/index.html", import.meta.url);
const html = fs.readFileSync(htmlPath, "utf-8");

// 1. 白名单外链校验：仅允许显式批准的 Three.js CDN
const ALLOWED_URLS = new Set([
  "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js",
]);
const foundUrls = [...html.matchAll(/https?:\/\/[^\s"'<>]+/gi)].map((m) => m[0]);
const unexpectedUrls = foundUrls.filter((u) => !ALLOWED_URLS.has(u));
assert.equal(
  unexpectedUrls.length,
  0,
  `发现未在白名单中的外部依赖链接: ${unexpectedUrls.join(", ")}`
);
assert.ok(
  foundUrls.includes("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"),
  "应包含白名单内的 Three.js r128 CDN 脚本"
);

// 2. DOM ID 一致性校验：JS 引用的每个 ID 必须在 HTML 中存在
const domIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const scriptMatch = html.match(/<script>\s*([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, "未能提取到内联 <script> 标签内容");
const fullScript = scriptMatch[1];

const domRefs = [...fullScript.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
const missingIds = domRefs.filter((id) => !domIds.has(id));
assert.equal(
  missingIds.length,
  0,
  `HTML 中缺少 JS 引用的 DOM ID: ${missingIds.join(", ")}`
);

// 3. 完整脚本语法校验
new Function(fullScript);
console.log(
  `[PASS] 0. 白名单外链 + JS 完整语法 + DOM ID 一致性校验通过 (${domRefs.length} refs)`
);

// 4. 精确提取 KnotPhysics 纯物理核心
const engineMatch = fullScript.match(
  /\/\/ === PHYSICS_ENGINE_START ===([\s\S]*?)\/\/ === PHYSICS_ENGINE_END ===/
);
assert.ok(engineMatch, "未能提取到 KnotPhysics 代码段");
const KnotPhysics = new Function(`${engineMatch[1]}; return KnotPhysics;`)();

function approxEqual(actual, expected, msg, tol = 1e-6) {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= tol,
    `${msg}: 期望 ${expected}，实际 ${actual} (误差 ${diff} > ${tol})`
  );
}

// 用例 1：对称 3-4-5 基准态（活结与死结严格重合）
{
  const huo = KnotPhysics.solveHuo(3.0, 0.0, 20.0, 5.0);
  const si = KnotPhysics.solveSi(3.0, 0.0, 20.0, 0.5, 5.0);
  const expectedTheta = (Math.asin(0.6) * 180) / Math.PI;

  for (const [name, sol] of [
    ["活结", huo],
    ["死结", si],
  ]) {
    assert.equal(sol.slack, null, `${name}对称态不应松弛`);
    approxEqual(sol.O.x, 1.5, `${name} O.x`);
    approxEqual(sol.O.y, 2.0, `${name} O.y`);
    approxEqual(sol.l1, 2.5, `${name} l1`);
    approxEqual(sol.l2, 2.5, `${name} l2`);
    approxEqual(sol.T1, 12.5, `${name} T1`);
    approxEqual(sol.T2, 12.5, `${name} T2`);
    approxEqual(sol.theta1, expectedTheta, `${name} theta1`);
    approxEqual(sol.theta2, expectedTheta, `${name} theta2`);
  }
  console.log("[PASS] 1. 对称 3-4-5 基准态（活结与死结完全重合）精确校验通过");
}

// 用例 2：活结晾衣绳定律与等腰/直角三角形几何证明不变量
{
  const d = 3.0;
  const G = 20.0;
  const L = 5.0;
  const expectedTheta = (Math.asin(0.6) * 180) / Math.PI;

  for (const dh of [-1.8, -1.2, -0.5, 0.0, 0.7, 1.4, 1.8]) {
    const sol = KnotPhysics.solveHuo(d, dh, G, L);
    assert.equal(sol.slack, null, `活结 dh=${dh} 不应松弛`);
    approxEqual(sol.T1, 12.5, `活结 dh=${dh} T1 恒定`);
    approxEqual(sol.T2, 12.5, `活结 dh=${dh} T2 恒定`);
    approxEqual(sol.theta1, expectedTheta, `活结 dh=${dh} theta1 恒定`);
    approxEqual(sol.theta2, expectedTheta, `活结 dh=${dh} theta2 恒定`);
    approxEqual(sol.l1 + sol.l2, L, `活结 dh=${dh} 总绳长守恒`);

    const lenAO = Math.hypot(sol.O.x - sol.A.x, sol.O.y - sol.A.y);
    const lenOB = Math.hypot(sol.B.x - sol.O.x, sol.B.y - sol.O.y);
    approxEqual(lenAO, sol.l1, `活结 dh=${dh} |AO| == l1`);
    approxEqual(lenOB, sol.l2, `活结 dh=${dh} |OB| == l2`);

    // 力平衡校验
    const u1x = (sol.A.x - sol.O.x) / lenAO;
    const u1y = (sol.A.y - sol.O.y) / lenAO;
    const u2x = (sol.B.x - sol.O.x) / lenOB;
    const u2y = (sol.B.y - sol.O.y) / lenOB;
    approxEqual(sol.T1 * u1x + sol.T2 * u2x, 0, `活结 dh=${dh} 水平力平衡`);
    approxEqual(sol.T1 * u1y + sol.T2 * u2y + G, 0, `活结 dh=${dh} 竖直力平衡`);

    // 几何证明定点 C(3, 4)、A-O-C 共线及等腰 OC == OB
    approxEqual(sol.C.x, 3.0, `活结 dh=${dh} 定点 C.x`);
    approxEqual(sol.C.y, 4.0, `活结 dh=${dh} 定点 C.y`);
    const crossAOC =
      (sol.O.x - sol.A.x) * (sol.C.y - sol.A.y) -
      (sol.O.y - sol.A.y) * (sol.C.x - sol.A.x);
    approxEqual(crossAOC, 0, `活结 dh=${dh} A-O-C 共线`);
    const lenOC = Math.hypot(sol.C.x - sol.O.x, sol.C.y - sol.O.y);
    approxEqual(lenOC, sol.l2, `活结 dh=${dh} 等腰 OC == OB == l2`);
  }
  console.log("[PASS] 2. 活结晾衣绳竖直不变量与证明几何关系精确校验通过");
}

// 用例 3：死结非对称与钝角（右绳下拽）紧绷平衡态
{
  // 情景 A：一般非对称紧绷态（dh=0, ratio=0.4 -> 短绳一侧更竖直、拉力更大）
  const solA = KnotPhysics.solveSi(3.0, 0.0, 20.0, 0.4, 5.0);
  assert.equal(solA.slack, null, "情景A 应两绳紧绷");
  const lenA1 = Math.hypot(solA.O.x - solA.A.x, solA.O.y - solA.A.y);
  const lenA2 = Math.hypot(solA.B.x - solA.O.x, solA.B.y - solA.O.y);
  approxEqual(lenA1, 2.0, "情景A |AO| == 2.0");
  approxEqual(lenA2, 3.0, "情景A |OB| == 3.0");
  assert.ok(solA.T1 > 0 && solA.T2 > 0, "情景A 拉力均应为正");

  const t1RadA = (solA.theta1 * Math.PI) / 180;
  const t2RadA = (solA.theta2 * Math.PI) / 180;
  approxEqual(
    solA.T1 * Math.sin(t1RadA) - solA.T2 * Math.sin(t2RadA),
    0,
    "情景A 水平平衡 T1*sinθ1 = T2*sinθ2"
  );
  approxEqual(
    solA.T1 * Math.cos(t1RadA) + solA.T2 * Math.cos(t2RadA),
    20.0,
    "情景A 竖直平衡 T1*cosθ1 + T2*cosθ2 = G"
  );
  assert.ok(
    solA.theta1 < solA.theta2 && solA.T1 > solA.T2,
    "情景A 越竖直（夹角越小）的绳拉力越大"
  );

  // 情景 B：B 点极低导致右绳夹角 > 90°（钝角下拽）
  const solB = KnotPhysics.solveSi(3.5, -1.8, 20.0, 0.3, 5.0);
  assert.equal(solB.slack, null, "情景B 两绳仍应紧绷");
  const lenB1 = Math.hypot(solB.O.x - solB.A.x, solB.O.y - solB.A.y);
  const lenB2 = Math.hypot(solB.B.x - solB.O.x, solB.B.y - solB.O.y);
  approxEqual(lenB1, 1.5, "情景B |AO| == 1.5");
  approxEqual(lenB2, 3.5, "情景B |OB| == 3.5");
  assert.ok(solB.theta2 > 90, `情景B 右绳应呈钝角 (>90°)，实际 ${solB.theta2}`);
  assert.ok(solB.T1 > 20.0, "情景B 左绳需同时克服重力与右绳下拉分力，T1 > G");

  const u1x = (solB.A.x - solB.O.x) / lenB1;
  const u1y = (solB.A.y - solB.O.y) / lenB1;
  const u2x = (solB.B.x - solB.O.x) / lenB2;
  const u2y = (solB.B.y - solB.O.y) / lenB2;
  approxEqual(solB.T1 * u1x + solB.T2 * u2x, 0, "情景B 钝角矢量水平平衡");
  approxEqual(solB.T1 * u1y + solB.T2 * u2y + 20.0, 0, "情景B 钝角矢量竖直平衡");
  console.log("[PASS] 3. 死结非对称与钝角下拽紧绷矢量平衡校验通过");
}

// 用例 4：回归校验——包含圆松弛态（D <= |L1 - L2|）
{
  // d=1.2, dh=0, ratio=0.7 -> L1=3.5, L2=1.5, D=1.2 <= 2.0，应竖直悬于较短右绳 B 下方
  const s1 = KnotPhysics.solveSi(1.2, 0.0, 20.0, 0.7, 5.0);
  assert.equal(s1.slack, "left", "s1 应为左绳松弛");
  approxEqual(s1.O.x, 1.2, "s1 O.x 应在 B 正下方");
  approxEqual(s1.O.y, 1.5, "s1 O.y == 1.5");
  approxEqual(s1.T1, 0.0, "s1 左绳松弛 T1 == 0");
  approxEqual(s1.T2, 20.0, "s1 右绳竖直承重 T2 == G");
  assert.ok(
    Math.hypot(s1.O.x - s1.A.x, s1.O.y - s1.A.y) <= s1.l1 + 1e-9,
    "s1 松弛左绳 |OA| <= L1（绝不可超长拉断）"
  );
  approxEqual(
    Math.hypot(s1.O.x - s1.B.x, s1.O.y - s1.B.y),
    s1.l2,
    "s1 紧绷右绳 |OB| == L2"
  );

  // d=1.2, dh=-0.2, ratio=0.7 -> B=(1.2, 0.2), O=(1.2, 1.7)
  const s2 = KnotPhysics.solveSi(1.2, -0.2, 20.0, 0.7, 5.0);
  assert.equal(s2.slack, "left", "s2 应为左绳松弛");
  approxEqual(s2.O.x, 1.2, "s2 O.x");
  approxEqual(s2.O.y, 1.7, "s2 O.y");
  approxEqual(s2.T1, 0.0, "s2 T1 == 0");
  approxEqual(s2.T2, 20.0, "s2 T2 == G");
  assert.ok(
    Math.hypot(s2.O.x - s2.A.x, s2.O.y - s2.A.y) <= s2.l1 + 1e-9,
    "s2 松弛左绳 |OA| <= L1"
  );
  approxEqual(
    Math.hypot(s2.O.x - s2.B.x, s2.O.y - s2.B.y),
    s2.l2,
    "s2 紧绷右绳 |OB| == L2"
  );

  // d=1.2, dh=0, ratio=0.3 -> L1=1.5, L2=3.5，应竖直悬于较短左绳 A 下方
  const s3 = KnotPhysics.solveSi(1.2, 0.0, 20.0, 0.3, 5.0);
  assert.equal(s3.slack, "right", "s3 应为右绳松弛");
  approxEqual(s3.O.x, 0.0, "s3 O.x 应在 A 正下方");
  approxEqual(s3.O.y, 1.5, "s3 O.y == 1.5");
  approxEqual(s3.T1, 20.0, "s3 左绳竖直承重 T1 == G");
  approxEqual(s3.T2, 0.0, "s3 右绳松弛 T2 == 0");
  approxEqual(
    Math.hypot(s3.O.x - s3.A.x, s3.O.y - s3.A.y),
    s3.l1,
    "s3 紧绷左绳 |OA| == L1"
  );
  assert.ok(
    Math.hypot(s3.O.x - s3.B.x, s3.O.y - s3.B.y) <= s3.l2 + 1e-9,
    "s3 松弛右绳 |OB| <= L2"
  );
  console.log("[PASS] 4. 死结包含圆松弛边界（D <= |L1 - L2|）回归校验通过");
}

// 用例 5：跨外悬松弛过渡（D > |L1 - L2|）
{
  const sRight = KnotPhysics.solveSi(1.2, -1.8, 20.0, 0.5, 5.0);
  assert.equal(sRight.slack, "right", "B 极低时应右绳松弛");
  approxEqual(sRight.O.x, 0.0, "sRight O.x");
  approxEqual(sRight.O.y, 2.5, "sRight O.y");
  approxEqual(sRight.T1, 20.0, "sRight T1");
  approxEqual(sRight.T2, 0.0, "sRight T2");
  assert.ok(
    Math.hypot(sRight.O.x - sRight.B.x, sRight.O.y - sRight.B.y) <= 2.5 + 1e-9,
    "sRight |OB| <= 2.5"
  );

  const sLeft = KnotPhysics.solveSi(1.2, 1.8, 20.0, 0.5, 5.0);
  assert.equal(sLeft.slack, "left", "B 极高时应左绳松弛");
  approxEqual(sLeft.O.x, 1.2, "sLeft O.x");
  approxEqual(sLeft.O.y, 0.7, "sLeft O.y");
  approxEqual(sLeft.T1, 0.0, "sLeft T1");
  approxEqual(sLeft.T2, 20.0, "sLeft T2");
  assert.ok(
    Math.hypot(sLeft.O.x - sLeft.A.x, sLeft.O.y - sLeft.A.y) <= 2.5 + 1e-9,
    "sLeft |OA| <= 2.5"
  );
  console.log("[PASS] 5. 死结外悬松弛过渡态精确校验通过");
}

// 用例 6：全域网格扫描——几何限幅与 3D 离地不穿模不变量
{
  let count = 0;
  for (let dRaw = 1.2; dRaw <= 4.401; dRaw += 0.2) {
    for (let dhRaw = -1.8; dhRaw <= 1.801; dhRaw += 0.2) {
      const c = KnotPhysics.clampGeometry(dRaw, dhRaw, KnotPhysics.L_TOTAL);
      assert.ok(
        Math.hypot(c.d, c.dh) <= 0.94 * KnotPhysics.L_TOTAL + 1e-9,
        `限幅后直线距离超限: (${c.d}, ${c.dh})`
      );
      const huo = KnotPhysics.solveHuo(c.d, c.dh, 40.0, KnotPhysics.L_TOTAL);
      assert.ok(
        huo.l1 > 0 && huo.l1 < KnotPhysics.L_TOTAL && huo.l2 > 0 && huo.l2 < KnotPhysics.L_TOTAL,
        `活结绳长越界: l1=${huo.l1}, l2=${huo.l2}`
      );
      assert.ok(
        KnotPhysics.ANCHOR_A_Y_3D - huo.C.y > 0.2,
        `3D 定点 C 必须明显高于地面: yC=${KnotPhysics.ANCHOR_A_Y_3D - huo.C.y}`
      );
      assert.ok(
        KnotPhysics.ANCHOR_A_Y_3D - huo.O.y - 0.72 > 0.5,
        `3D 活结重物必须高于地面: yW=${KnotPhysics.ANCHOR_A_Y_3D - huo.O.y - 0.72}`
      );

      for (const ratio of [0.3, 0.5, 0.7]) {
        const si = KnotPhysics.solveSi(c.d, c.dh, 40.0, ratio, KnotPhysics.L_TOTAL);
        assert.ok(
          KnotPhysics.ANCHOR_A_Y_3D - si.O.y - 0.72 > 0.5,
          `3D 死结重物必须高于地面: ratio=${ratio}, yW=${KnotPhysics.ANCHOR_A_Y_3D - si.O.y - 0.72}`
        );
        count++;
      }
    }
  }
  console.log(`[PASS] 6. 全参数网格限幅与 3D 离地不穿模不变量校验通过 (${count} cases)`);
}

console.log("\nALL_PHYSICS_TESTS_PASSED (6/6)");
