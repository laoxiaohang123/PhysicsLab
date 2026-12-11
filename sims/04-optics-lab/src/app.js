/**
 * 高二物理 · 光学实验室主控框架
 * 支持插件化实验注册（OpticsApp.register）、专题下拉目录、左右翻页、全局暂停/重发与焦点防误触
 */
window.OpticsApp = (function () {
  'use strict';

  const registry = [];
  const moduleMap = Object.create(null);

  let activeId = null;
  let paused = false;
  let lastTime = performance.now();

  let btnPlayPause;
  let btnReplay;
  let btnFormula;
  let btnPrevExp;
  let btnNextExp;
  let btnChapterMenu;
  let chapterDropdown;
  let activeCatEl;
  let activeNumEl;
  let activeTitleEl;
  let drawerEl;
  let drawerTitleEl;
  let drawerBodyEl;

  function register(mod) {
    if (!mod || !mod.id) return;
    moduleMap[mod.id] = mod;
    registry.push(mod);
  }

  function blurControl(el) {
    if (el && typeof el.blur === 'function') {
      el.blur();
    }
  }

  function setPaused(nextPaused) {
    paused = Boolean(nextPaused);
    if (btnPlayPause) {
      btnPlayPause.textContent = paused ? '▶ 继续' : '⏸ 暂停';
      btnPlayPause.classList.toggle('paused', paused);
    }
  }

  function requestPlay() {
    if (paused) setPaused(false);
  }

  function isPaused() {
    return paused;
  }

  function triggerReplay() {
    setPaused(false);
    const mod = moduleMap[activeId];
    if (mod && typeof mod.replay === 'function') {
      mod.replay();
    }
  }

  function renderFormulaDrawer() {
    const mod = moduleMap[activeId];
    if (!mod || !drawerTitleEl || !drawerBodyEl) return;
    const info = typeof mod.getFormulaHtml === 'function' ? mod.getFormulaHtml() : null;
    if (info) {
      drawerTitleEl.textContent = info.title;
      drawerBodyEl.innerHTML = info.html;
    }
  }

  function refreshFormulaDrawerIfOpen() {
    if (drawerEl && !drawerEl.classList.contains('hidden')) {
      renderFormulaDrawer();
    }
  }

  function closeChapterDropdown() {
    if (!chapterDropdown || !btnChapterMenu) return;
    chapterDropdown.classList.add('hidden');
    btnChapterMenu.setAttribute('aria-expanded', 'false');
  }

  function toggleChapterDropdown() {
    if (!chapterDropdown || !btnChapterMenu) return;
    const willOpen = chapterDropdown.classList.contains('hidden');
    chapterDropdown.classList.toggle('hidden', !willOpen);
    btnChapterMenu.setAttribute('aria-expanded', String(willOpen));
  }

  function buildChapterDropdown() {
    if (!chapterDropdown) return;
    const groups = new Map();
    registry.forEach((mod) => {
      const cat = mod.category || '光学专题';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(mod);
    });

    let html = '';
    groups.forEach((items, cat) => {
      html += `<div class="dropdown-group">`;
      html += `<div class="dropdown-group-title">${cat}</div>`;
      items.forEach((m) => {
        html += `<button class="dropdown-item" type="button" data-exp-id="${m.id}">`;
        html += `<span class="dropdown-num">${m.num}</span>`;
        html += `<span class="dropdown-name">${m.title}</span>`;
        html += `</button>`;
      });
      html += `</div>`;
    });
    html += `<div class="dropdown-footer-hint">后续可扩展：双缝干涉 · 单缝衍射 · 全反射 · 偏振</div>`;
    chapterDropdown.innerHTML = html;

    chapterDropdown.querySelectorAll('.dropdown-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectModule(btn.dataset.expId);
        closeChapterDropdown();
        blurControl(btn);
      });
    });
  }

  function selectModule(id, shouldReplay = true) {
    if (!moduleMap[id]) return;
    if (activeId && activeId !== id && moduleMap[activeId] && typeof moduleMap[activeId].onLeave === 'function') {
      moduleMap[activeId].onLeave();
    }

    activeId = id;
    const mod = moduleMap[id];

    registry.forEach((m) => {
      const panel = document.getElementById(m.panelId);
      if (panel) panel.classList.toggle('active', m.id === id);
    });

    if (activeCatEl) activeCatEl.textContent = mod.category;
    if (activeNumEl) activeNumEl.textContent = mod.num;
    if (activeTitleEl) activeTitleEl.textContent = mod.title;

    if (chapterDropdown) {
      chapterDropdown.querySelectorAll('.dropdown-item').forEach((item) => {
        item.classList.toggle('active', item.dataset.expId === id);
      });
    }

    if (typeof mod.onEnter === 'function') {
      mod.onEnter();
    }

    renderFormulaDrawer();
    if (shouldReplay) {
      triggerReplay();
    }
  }

  function stepRelativeModule(delta) {
    if (registry.length <= 1) return;
    const idx = registry.findIndex((m) => m.id === activeId);
    const nextIdx = (idx + delta + registry.length) % registry.length;
    selectModule(registry[nextIdx].id);
  }

  function toggleFormulaDrawer(forceClose = false) {
    if (!drawerEl || !btnFormula) return;
    const shouldOpen = forceClose ? false : drawerEl.classList.contains('hidden');
    drawerEl.classList.toggle('hidden', !shouldOpen);
    drawerEl.setAttribute('aria-hidden', String(!shouldOpen));
    btnFormula.classList.toggle('open', shouldOpen);
    if (shouldOpen) renderFormulaDrawer();
  }

  function attachFocusHygiene() {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (btn) blurControl(btn);

      if (chapterDropdown && !chapterDropdown.classList.contains('hidden')) {
        if (!e.target.closest('.chapter-switcher')) {
          closeChapterDropdown();
        }
      }
    });

    document.addEventListener('change', (e) => {
      const input = e.target.closest('input[type="range"], input[type="checkbox"]');
      if (input) blurControl(input);
    });

    document.addEventListener('pointerup', (e) => {
      const range = e.target.closest('input[type="range"]');
      if (range) blurControl(range);
    });
  }

  function init() {
    registry.sort((a, b) => (a.order || 0) - (b.order || 0));

    btnPlayPause = document.getElementById('btn-play-pause');
    btnReplay = document.getElementById('btn-replay');
    btnFormula = document.getElementById('btn-formula');
    btnPrevExp = document.getElementById('btn-prev-exp');
    btnNextExp = document.getElementById('btn-next-exp');
    btnChapterMenu = document.getElementById('btn-chapter-menu');
    chapterDropdown = document.getElementById('chapter-dropdown');
    activeCatEl = document.getElementById('active-exp-cat');
    activeNumEl = document.getElementById('active-exp-num');
    activeTitleEl = document.getElementById('active-exp-title');
    drawerEl = document.getElementById('formula-drawer');
    drawerTitleEl = document.getElementById('drawer-title');
    drawerBodyEl = document.getElementById('drawer-body');
    const btnCloseDrawer = document.getElementById('drawer-close');

    buildChapterDropdown();
    registry.forEach((m) => m.init());

    btnPrevExp.addEventListener('click', () => stepRelativeModule(-1));
    btnNextExp.addEventListener('click', () => stepRelativeModule(1));
    btnChapterMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleChapterDropdown();
    });

    btnPlayPause.addEventListener('click', () => setPaused(!paused));
    btnReplay.addEventListener('click', triggerReplay);
    btnFormula.addEventListener('click', () => toggleFormulaDrawer(false));
    btnCloseDrawer.addEventListener('click', () => toggleFormulaDrawer(true));

    attachFocusHygiene();

    window.addEventListener('keydown', (e) => {
      const tag = e.target ? e.target.tagName : '';
      const type = e.target && e.target.type ? e.target.type.toLowerCase() : '';
      const isTextEntry =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && ['text', 'search', 'number', 'email', 'password', 'url', 'tel'].includes(type));
      if (isTextEntry) return;

      if (e.code === 'Space') {
        e.preventDefault();
        blurControl(document.activeElement);
        setPaused(!paused);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        blurControl(document.activeElement);
        triggerReplay();
      } else if (e.key === 'Escape') {
        closeChapterDropdown();
        toggleFormulaDrawer(true);
      }
    });

    if (registry.length > 0) {
      selectModule(registry[0].id, false);
    }
    requestAnimationFrame(loop);
  }

  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    const mod = moduleMap[activeId];
    if (mod) {
      if (!paused) {
        mod.step(dt);
      }
      mod.render();
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('DOMContentLoaded', init);

  return {
    register,
    requestPlay,
    isPaused,
    refreshFormulaDrawerIfOpen,
    blurControl,
  };
})();
