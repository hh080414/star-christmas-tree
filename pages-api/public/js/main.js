import { StarScene } from './scene.js';
import { FX } from './fx.js';
import { StarSfx } from './sfx.js';
import {
  listLetters,
  submitLetter,
  formatTime,
  getNickname,
  setNickname,
  getMode,
} from './api.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mode = getMode();
const cleanView = params.get('tree') === '1' && params.get('clean') === '1';
const autoTree = params.get('tree') === '1';
const autoPull = params.get('autopull') === '1';

const ui = {
  loader: $('loader'),
  fatal: $('fatal'),
  scene: $('scene'),
  fx: $('fx'),
  pullHint: $('pullHint'),
  pullSub: $('pullSub'),
  intro: $('intro'),
  writeBtn: $('writeBtn'),
  bookBtn: $('bookBtn'),
  bookCount: $('bookCount'),
  modeBadge: $('modeBadge'),
  modeTag: $('modeTag'),
  envelopeStage: $('envelopeStage'),
  envelopeBtn: $('envelopeBtn'),
  skipEnvelope: $('skipEnvelope'),
  skipPull: $('skipPull'),
  treeHud: $('treeHud'),
  statLetters: $('statLetters'),
  statDetail: $('statDetail'),
  hudWrite: $('hudWrite'),
  toast: $('toast'),
  tooltip: $('tooltip'),
  flash: $('flash'),
  composeModal: $('composeModal'),
  composeForm: $('composeForm'),
  nicknameInput: $('nicknameInput'),
  contentInput: $('contentInput'),
  nameCount: $('nameCount'),
  contentCount: $('contentCount'),
  publicToggle: $('publicToggle'),
  privacyHint: $('privacyHint'),
  formError: $('formError'),
  submitLetter: $('submitLetter'),
  submitLabel: document.querySelector('#submitLetter .submit-label'),
  readerModal: $('readerModal'),
  readerName: $('readerName'),
  readerMeta: $('readerMeta'),
  readerBody: $('readerBody'),
  readerLock: $('readerLock'),
  readerVis: $('readerVis'),
  bookDrawer: $('bookDrawer'),
  bookList: $('bookList'),
  bookSummary: $('bookSummary'),
  bookWrite: $('bookWrite'),
  closeBook: document.querySelector('#bookDrawer .modal-close'),
  bgm: $('bgm'),
  musicBtn: $('musicBtn'),
  merry: $('merry'),
};

const state = {
  scene: null,
  fx: null,
  letters: [],
  dataVersion: 0,
  pollBusy: false,
  initialLoaded: false,
  lastSignature: '',
  revealed: false,
  hasWritten: readSession('xmas-star-written') === '1',
  envelopeDismissed: readSession('xmas-envelope-dismissed') === '1',
  submitting: false,
  activeOverlay: null,
  lastFocus: null,
  firstFrame: false,
  pendingInitialError: false,
  revealBurstTimer: null,
  lastPollAt: 0,
  toastTimer: null,
  sfx: null,
  music: {
    pref: true,
    playing: false,
    armed: false,
    fadeTimer: null,
    started: false,
    token: 0,
  },
};

function readSession(key) {
  try {
    return sessionStorage.getItem(key);
  } catch (_) {
    return null;
  }
}

function writeSession(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch (_) {
    /* ignore */
  }
}

function readPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch (_) {
    return fallback;
  }
}

function writePref(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (_) {
    /* ignore */
  }
}

function initMode() {
  ui.modeBadge.hidden = !mode.demo;
  ui.modeBadge.textContent = '本地演示';
  ui.modeTag.textContent = mode.demo ? '本地演示' : '星河共享';
  if (cleanView) document.body.classList.add('clean-view');
}

function initMusic() {
  if (cleanView || !ui.bgm || !ui.musicBtn) return;
  ui.bgm.loop = true;
  ui.bgm.volume = 0;
  state.music.pref = readPref('xmas-music', 'on') !== 'off';
  state.music.playing = false;
  updateMusicUi();
  ui.musicBtn.addEventListener('click', toggleMusic);
  ui.bgm.addEventListener('error', () => {
    state.music.pref = false;
    state.music.playing = false;
    state.sfx?.setEnabled(false);
    updateMusicUi();
  });
  if (state.music.pref) armMusicAutoStart();
}

function armMusicAutoStart() {
  if (state.music.armed) return;
  state.music.armed = true;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.removeEventListener('pointerdown', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
    document.removeEventListener('touchstart', onGesture, true);
  };
  function onGesture(e) {
    if (e.target?.closest?.('#musicBtn')) return;
    cleanup();
    if (state.music.pref && !state.music.playing) startMusic(true);
  }
  document.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
  document.addEventListener('touchstart', onGesture, { capture: true, passive: true });
  document.addEventListener('keydown', onGesture, true);
}

function fadeMusic(target, durationMs, done) {
  if (!ui.bgm) return;
  clearInterval(state.music.fadeTimer);
  const from = ui.bgm.volume;
  const start = performance.now();
  state.music.fadeTimer = setInterval(() => {
    const k = Math.min(1, (performance.now() - start) / Math.max(1, durationMs));
    try {
      ui.bgm.volume = Math.max(0, Math.min(1, from + (target - from) * k));
    } catch (_) {
      /* iOS can make media volume read-only; playback still works */
    }
    if (k >= 1) {
      clearInterval(state.music.fadeTimer);
      state.music.fadeTimer = null;
      done?.();
    }
  }, 60);
}

function updateMusicUi() {
  if (!ui.musicBtn) return;
  const playing = state.music.playing;
  ui.musicBtn.classList.toggle('is-playing', playing);
  ui.musicBtn.classList.toggle('is-on', state.music.pref);
  ui.musicBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
  ui.musicBtn.setAttribute('aria-label', playing ? '关闭背景音乐' : '播放背景音乐');
  ui.musicBtn.title = playing
    ? '正在播放：Silent Night · 星河八音盒（点击关闭）'
    : '播放背景音乐：Silent Night · 星河八音盒';
}

function startMusic(auto) {
  if (!ui.bgm || state.music.playing) return;
  const token = ++state.music.token;
  state.music.pref = true;
  writePref('xmas-music', 'on');
  state.sfx?.setEnabled(true);
  try {
    if (!state.music.started) {
      ui.bgm.currentTime = 0;
      state.music.started = true;
    }
    ui.bgm.volume = 0;
  } catch (_) {
    /* ignore */
  }
  clearInterval(state.music.fadeTimer);
  let promise = null;
  try {
    promise = ui.bgm.play();
  } catch (_) {
    promise = null;
  }
  state.music.playing = true;
  updateMusicUi();
  fadeMusic(0.62, 1700);
  const failed = () => {
    if (token !== state.music.token) return;
    state.music.playing = false;
    state.music.pref = false;
    writePref('xmas-music', 'off');
    state.sfx?.setEnabled(false);
    clearInterval(state.music.fadeTimer);
    updateMusicUi();
    if (!auto) showToast('音乐暂时无法播放，请稍后再点一次');
  };
  if (promise && typeof promise.catch === 'function') {
    promise.catch(failed);
  } else if (!ui.bgm.paused) {
    // legacy browsers without play() Promise: assume it worked
  } else if (!promise) {
    failed();
  }
}

function toggleMusic() {
  if (state.music.playing) {
    state.music.token += 1;
    state.music.pref = false;
    state.music.playing = false;
    writePref('xmas-music', 'off');
    state.sfx?.setEnabled(false);
    updateMusicUi();
    fadeMusic(0, 420, () => {
      try {
        ui.bgm.pause();
      } catch (_) {
        /* ignore */
      }
    });
  } else {
    startMusic(false);
  }
  try {
    navigator.vibrate?.(4);
  } catch (_) {
    /* ignore */
  }
}

function start() {
  initMode();
  bindStaticEvents();
  try {
    state.sfx = new StarSfx();
  } catch (err) {
    console.warn('[star] sound effects unavailable', err);
  }
  initMusic();
  try {
    state.fx = new FX(ui.fx);
  } catch (err) {
    console.error(err);
  }
  try {
    state.scene = new StarScene(ui.scene, {
      onPull: handlePull,
      onStarGrab: handleStarGrab,
      onStarRelease: handleStarRelease,
      onRevealStart: handleRevealStart,
      onTreeReady: handleTreeReady,
      onLetterClick: (letter) => {
        hideTooltip();
        openReader(letter);
      },
      onLetterHover: handleLetterHover,
      onFrame: handleFrame,
    });
    state.scene.resize(true);
  } catch (err) {
    console.error(err);
    showFatal();
    return;
  }
  if (state.fx) state.fx.resize();
  state.scene.start();
  bindSceneEvents();
  loadLetters(true);

  if (autoTree) {
    setTimeout(() => {
      if (state.scene && state.scene.state === 'sky') state.scene.instantTree(cleanView);
    }, 120);
  } else if (autoPull) {
    setTimeout(() => {
      if (state.scene && state.scene.state === 'sky') state.scene.skipToTree();
    }, 1400);
  }
}

function showFatal() {
  if (ui.loader) ui.loader.classList.add('is-done');
  if (ui.fatal) ui.fatal.hidden = false;
}

function bindSceneEvents() {
  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.scene) state.scene.resize(false);
      if (state.fx) state.fx.resize();
      hideTooltip();
    }, 150);
  };
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      refreshIfStale();
    }
  });
  window.addEventListener('focus', () => refreshIfStale(true));
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.startsWith('xmas-star-')) refreshIfStale(true);
  });

  setInterval(() => {
    if (!document.hidden) refreshIfStale();
  }, 10000);
}

function bindStaticEvents() {
  ui.skipPull.addEventListener('click', () => {
    if (state.scene && state.scene.state === 'sky') state.scene.skipToTree();
  });
  ui.writeBtn.addEventListener('click', () => openCompose());
  ui.hudWrite.addEventListener('click', () => openCompose());
  ui.bookWrite.addEventListener('click', () => {
    closeOverlay('bookDrawer');
    openCompose();
  });
  ui.bookBtn.addEventListener('click', openBook);
  ui.envelopeBtn.addEventListener('click', () => openCompose());
  ui.skipEnvelope.addEventListener('click', () => dismissEnvelope(true));

  document.addEventListener('click', (e) => {
    const closer = e.target.closest?.('[data-close]');
    if (!closer) return;
    const id = closer.getAttribute('data-close');
    if (id === 'composeModal') {
      if (state.submitting) return;
      requestComposeClose();
      return;
    }
    closeOverlay(id);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.activeOverlay === 'composeModal') {
        if (state.submitting) return;
        requestComposeClose();
        return;
      }
      if (state.activeOverlay) closeOverlay(state.activeOverlay);
    }
  });

  ui.composeForm.addEventListener('submit', onSubmit);
  ui.nicknameInput.addEventListener('input', updateComposeCounts);
  ui.contentInput.addEventListener('input', updateComposeCounts);
  ui.publicToggle.addEventListener('change', updatePrivacyHint);
}

/* ------------------------------------------------------------------ */
/*  Loader / frames                                                    */
/* ------------------------------------------------------------------ */

function handleFrame(dt, time) {
  if (!state.firstFrame) {
    state.firstFrame = true;
    ui.loader.classList.add('is-done');
    document.body.classList.add('is-ready');
    setTimeout(() => {
      ui.loader.setAttribute('aria-hidden', 'true');
      ui.loader.hidden = true;
    }, 1000);
    if (state.pendingInitialError) {
      state.pendingInitialError = false;
      setTimeout(() => showToast('共享星河暂时连不上，稍后会自动重试'), 1800);
    }
  }
  if (state.fx) {
    const sc = state.scene;
    const star = sc.state === 'sky' ? sc.getStarScreen() : null;
    state.fx.setStarScreen(star, sc.pull, sc.dragging, sc.state);
    state.fx.update(dt, time);
  }
}

/* ------------------------------------------------------------------ */
/*  Pull interaction callbacks                                         */
/* ------------------------------------------------------------------ */

function setPullCopy(progress, dragging) {
  const strong = ui.pullHint.querySelector('.pull-text strong');
  if (!dragging || progress <= 0.005) {
    strong.textContent = '按住星星，向下拉';
    ui.pullSub.textContent = '拉到心口的位置，星光就会醒过来';
    return;
  }
  if (progress < 0.32) {
    strong.textContent = '星光轻轻颤了一下';
    ui.pullSub.textContent = '继续向下，银河正在靠近';
  } else if (progress < 0.64) {
    strong.textContent = '银河回应了你';
    ui.pullSub.textContent = '再往下一点点';
  } else if (progress < 0.9) {
    strong.textContent = '快了，别松手';
    ui.pullSub.textContent = '星光就要醒过来了';
  } else {
    strong.textContent = '星光醒过来了';
    ui.pullSub.textContent = '圣诞树正在赶来';
  }
}

function handlePull(progress, dragging) {
  if (dragging) document.body.classList.add('dragging');
  else if (state.scene && state.scene.state === 'sky') document.body.classList.remove('dragging');
  if (dragging) state.sfx?.pull(progress);
  else state.sfx?.resetPull();
  setPullCopy(progress, dragging);
}

function handleStarGrab() {
  document.body.classList.add('dragging');
  hideTooltip();
  state.sfx?.grab();
  try {
    navigator.vibrate?.(8);
  } catch (_) {
    /* ignore */
  }
}

function handleStarRelease() {
  state.sfx?.resetPull();
  if (state.scene && state.scene.state === 'sky') {
    document.body.classList.remove('dragging');
    setPullCopy(0, false);
  }
}

function handleRevealStart() {
  document.body.classList.remove('dragging');
  document.body.dataset.state = 'forming';
  state.revealed = false;
  ui.pullHint.classList.add('is-hidden');
  ui.envelopeStage.hidden = true;
  ui.treeHud.hidden = true;
  ui.writeBtn.hidden = true;
  ui.bookBtn.hidden = true;
  hideTooltip();
  setPullCopy(0, false);
  state.sfx?.resetPull();
  state.sfx?.reveal();
  syncMerry();
  playFlash();
  if (state.scene && state.fx) {
    const star = state.scene.getStarScreen();
    if (star) {
      state.fx.burst(star.x, star.y, {
        count: 170,
        power: 520,
        lifetime: 1.6,
        colors: ['gold', 'white', 'cyan', 'pink', 'violet'],
        size: 1.15,
        gravity: 50,
      });
      state.fx.burst(star.x, star.y, {
        count: 40,
        power: 170,
        lifetime: 2.1,
        colors: ['gold', 'white'],
        size: 1.9,
        gravity: 12,
      });
    }
    clearTimeout(state.revealBurstTimer);
    state.revealBurstTimer = setTimeout(() => {
      if (state.fx) {
        state.fx.burst(window.innerWidth / 2, window.innerHeight * 0.46, {
          count: 140,
          power: 360,
          lifetime: 1.6,
          colors: ['gold', 'white', 'cyan', 'pink', 'violet'],
          size: 1.0,
          gravity: 30,
        });
      }
    }, 1400);
  }
  try {
    navigator.vibrate?.(12);
  } catch (_) {
    /* ignore */
  }
}

function handleTreeReady() {
  state.revealed = true;
  document.body.dataset.state = 'tree';
  document.body.classList.remove('dragging');
  ui.pullHint.classList.add('is-hidden');
  ui.writeBtn.hidden = false;
  ui.bookBtn.hidden = false;
  ui.treeHud.hidden = true;
  updateCounts();
  renderBook();
  state.sfx?.treeReady();
  if (cleanView) {
    ui.envelopeStage.hidden = true;
    syncMerry();
    return;
  }
  if (state.hasWritten || state.envelopeDismissed) {
    ui.treeHud.hidden = false;
  } else {
    showEnvelope();
  }
  syncMerry();
}

function showEnvelope() {
  ui.envelopeStage.hidden = false;
  ui.treeHud.hidden = true;
  syncMerry();
}

function dismissEnvelope(showHud) {
  ui.envelopeStage.hidden = true;
  state.envelopeDismissed = true;
  writeSession('xmas-envelope-dismissed', '1');
  if (showHud && state.revealed && !cleanView) ui.treeHud.hidden = false;
  syncMerry();
}

function syncMerry() {
  if (!ui.merry) return;
  ui.merry.classList.toggle('is-visible', !!state.revealed && !cleanView && ui.envelopeStage.hidden);
}

function playFlash() {
  ui.flash.classList.remove('is-playing');
  // force reflow so the animation can restart
  void ui.flash.offsetWidth;
  ui.flash.classList.add('is-playing');
}

/* ------------------------------------------------------------------ */
/*  Letters & polling                                                  */
/* ------------------------------------------------------------------ */

function signatureOf(list) {
  return list
    .map((l) => `${l.id}:${l.name}:${l.isPublic ? 1 : 0}:${l.createdAt}:${l.content ? l.content.length : 0}`)
    .join('|');
}

async function loadLetters(initial) {
  await refreshLetters(initial);
}

function refreshIfStale(force = false) {
  if (!state.scene) return;
  if (state.pollBusy) return;
  if (!force && Date.now() - state.lastPollAt < 4000) return;
  refreshLetters(false);
}

async function refreshLetters(initial) {
  if (state.pollBusy) return;
  state.pollBusy = true;
  state.lastPollAt = Date.now();
  const versionAtStart = state.dataVersion;
  try {
    const list = await listLetters();
    if (versionAtStart !== state.dataVersion) {
      // a local submission happened while this request was in flight
      return;
    }
    const wasInitial = !state.initialLoaded;
    applyLetters(list, initial || wasInitial);
  } catch (err) {
    console.warn('[star]', err);
    if (!state.initialLoaded) {
      if (state.firstFrame) showToast('共享星河暂时连不上，稍后会自动重试');
      else state.pendingInitialError = true;
    }
  } finally {
    state.pollBusy = false;
  }
}

function applyLetters(list, hard) {
  const sorted = [...list].sort((a, b) => a.createdAt - b.createdAt);
  const prevIds = new Set(state.letters.map((l) => l.id));
  const wasInitial = !state.initialLoaded;
  const newLetters = sorted.filter((l) => !prevIds.has(l.id));
  state.letters = sorted;
  state.initialLoaded = true;
  state.lastSignature = signatureOf(sorted);
  if (!state.scene) return;
  if (hard || wasInitial) state.scene.replaceLetters(sorted);
  else state.scene.setLetters(sorted);
  updateCounts();
  renderBook();
  if (!wasInitial && newLetters.length && state.revealed && document.body.dataset.state === 'tree') {
    showToast(
      newLetters.length === 1
        ? `「${newLetters[0].name}」的星信刚刚落入星河`
        : `又有 ${newLetters.length} 封星信落进了星河`
    );
  }
}

function updateCounts() {
  const total = state.letters.length;
  const open = state.letters.filter((l) => l.isPublic).length;
  const secret = total - open;
  ui.bookCount.textContent = String(total);
  ui.statLetters.textContent = String(total);
  ui.statDetail.textContent = `${open} 封公开 · ${secret} 封保密`;
}

/* ------------------------------------------------------------------ */
/*  Letter book                                                        */
/* ------------------------------------------------------------------ */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function renderBook() {
  const total = state.letters.length;
  const open = state.letters.filter((l) => l.isPublic).length;
  const secret = total - open;
  ui.bookSummary.replaceChildren();
  ui.bookSummary.append(document.createTextNode(`${total} 封星信 · ${open} 封公开 · ${secret} 封保密`));
  if (mode.demo) {
    const demo = el('span', 'demo', '本地演示：这些信只保存在这台设备的浏览器里');
    ui.bookSummary.append(demo);
  }
  const sorted = [...state.letters].sort((a, b) => b.createdAt - a.createdAt);
  ui.bookList.replaceChildren();
  if (!sorted.length) {
    const empty = el('li', 'book-empty');
    empty.append(el('span', null, '✦'), document.createTextNode('星河里还没有信。成为第一个写下心愿的人吧。'));
    ui.bookList.append(empty);
    return;
  }
  for (const letter of sorted) {
    const isPrivate = !letter.isPublic;
    const li = el('li');
    const btn = el('button', `book-item${isPrivate ? ' private' : ''}`);
    btn.type = 'button';
    btn.setAttribute(
      'aria-label',
      `${letter.name} 的${isPrivate ? '保密' : '公开'}星信，${formatTime(letter.createdAt, true)}，点击查看`
    );
    btn.append(el('span', 'book-star'));
    const main = el('span', 'book-main');
    main.append(el('strong', null, letter.name));
    let preview;
    let previewClass = '';
    if (!isPrivate) {
      preview = letter.content || '这封信暂时藏在星雾里。';
    } else if (letter.mine) {
      preview = '这是你写的保密信，内容只留在这台设备上。';
      previewClass = 'private-text';
    } else {
      preview = '这封信选择了保密，只有主人知道它写了什么。';
      previewClass = 'private-text';
    }
    const p = el('p', previewClass, preview);
    main.append(p);
    btn.append(main);
    const side = el('span', 'book-side');
    side.append(el('span', `book-tag${isPrivate ? ' private' : ''}`, isPrivate ? (letter.mine ? '我的保密信' : '保密') : '公开'));
    side.append(el('time', null, formatTime(letter.createdAt)));
    btn.append(side);
    btn.addEventListener('click', () => {
      closeOverlay('bookDrawer');
      openReader(letter);
    });
    li.append(btn);
    ui.bookList.append(li);
  }
}

function openBook() {
  if (!state.revealed) return;
  renderBook();
  state.sfx?.click();
  openOverlay('bookDrawer', false);
  setTimeout(() => ui.closeBook?.focus(), 50);
}

/* ------------------------------------------------------------------ */
/*  Reading                                                            */
/* ------------------------------------------------------------------ */

function openReader(letter) {
  hideTooltip();
  state.sfx?.letter();
  ui.readerName.textContent = letter.name;
  const mine = !!letter.mine;
  ui.readerMeta.textContent = `${formatTime(letter.createdAt, true)}${mine ? ' · 你的星信' : ''}`;
  const canSee = typeof letter.content === 'string' && letter.content.length > 0;
  if (canSee) {
    ui.readerBody.hidden = false;
    ui.readerBody.textContent = letter.content;
    ui.readerLock.hidden = true;
    let vis = letter.isPublic ? '公开星信 · 谢谢你把心愿分享给路过的人' : '保密星信';
    if (!letter.isPublic && mine) vis += ' · 内容只保存在这台设备上';
    ui.readerVis.textContent = vis;
  } else {
    ui.readerBody.hidden = true;
    ui.readerBody.textContent = '';
    ui.readerLock.hidden = false;
    ui.readerVis.textContent = letter.isPublic ? '公开星信 · 内容暂时藏在星雾里' : '保密星信 · 内容不公开';
    const p = ui.readerLock.querySelector('p');
    const small = ui.readerLock.querySelector('small');
    if (mine && !letter.isPublic) {
      p.textContent = '这封信选择了保密。';
      small.textContent = '这台设备没有保存它的内容，所以暂时无法回看。';
    } else {
      p.textContent = '这封信被主人收进了星光里。';
      small.textContent = '内容不公开，但你知道，有人曾在这里许下心愿。';
    }
  }
  openOverlay('readerModal', false);
}

/* ------------------------------------------------------------------ */
/*  Writing                                                            */
/* ------------------------------------------------------------------ */

function openCompose() {
  if (state.scene && state.scene.state !== 'tree') return;
  dismissEnvelope(false);
  ui.writeBtn.hidden = false;
  ui.bookBtn.hidden = false;
  ui.treeHud.hidden = false;
  ui.formError.textContent = '';
  if (!ui.nicknameInput.value) ui.nicknameInput.value = getNickname();
  updateComposeCounts();
  updatePrivacyHint();
  setSubmitBusy(false);
  openOverlay('composeModal', false);
  state.sfx?.paper();
  setTimeout(() => {
    if (!ui.nicknameInput.value.trim()) ui.nicknameInput.focus();
    else ui.contentInput.focus();
  }, 120);
}

function updateComposeCounts() {
  ui.nameCount.textContent = `${ui.nicknameInput.value.length} / 20`;
  ui.contentCount.textContent = `${ui.contentInput.value.length} / 600`;
  if (ui.formError.textContent) ui.formError.textContent = '';
}

function updatePrivacyHint() {
  ui.privacyHint.textContent = ui.publicToggle.checked
    ? '开启后，其他人点开你的星星就能读到内容'
    : '关闭后，其他人只能看到你的昵称和一把小锁';
}

function setSubmitBusy(busy) {
  ui.submitLetter.disabled = busy;
  ui.submitLabel.textContent = busy ? '正在把信送往星河…' : '折成星星 · 挂上圣诞树';
}

function requestComposeClose() {
  if (state.submitting) return;
  if (state.activeOverlay !== 'composeModal') return;
  const content = ui.contentInput.value.trim();
  if (!content) {
    closeOverlay('composeModal');
    return;
  }
  // Closing the letter with content in it auto-saves it as a star, so the
  // visitor does not need to press the submit button. Public / private is
  // respected exactly as selected in the toggle.
  const usingFallback = !ui.nicknameInput.value.trim();
  if (usingFallback) {
    ui.nicknameInput.value = '无名星';
    updateComposeCounts();
  }
  submitCompose({ auto: true, usingFallback });
}

async function onSubmit(e) {
  e.preventDefault();
  if (state.submitting) return;
  await submitCompose({ auto: false });
}

async function submitCompose({ auto = false, usingFallback = false } = {}) {
  if (state.submitting) return false;
  const name = ui.nicknameInput.value.trim();
  const content = ui.contentInput.value.trim();
  const isPublic = ui.publicToggle.checked;
  if (!name) {
    ui.formError.textContent = '先给自己取一个星星般的昵称吧';
    ui.nicknameInput.focus();
    return false;
  }
  if (!content) {
    if (auto) {
      closeOverlay('composeModal');
      return false;
    }
    ui.formError.textContent = '信里还没有字，写一点点再折成星星吧';
    ui.contentInput.focus();
    return false;
  }
  ui.formError.textContent = '';
  state.submitting = true;
  setSubmitBusy(true);
  const modalRect = document.querySelector('.letter-modal')?.getBoundingClientRect();
  const from = modalRect
    ? { x: modalRect.left + modalRect.width / 2, y: modalRect.top + modalRect.height * 0.56 }
    : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  let letter = null;
  try {
    letter = await submitLetter({ name, content, isPublic });
    if (!usingFallback) setNickname(name);
    state.hasWritten = true;
    writeSession('xmas-star-written', '1');
    state.dataVersion++;
    state.letters = [...state.letters.filter((l) => l.id !== letter.id), letter].sort((a, b) => a.createdAt - b.createdAt);
    state.lastSignature = signatureOf(state.letters);
    if (state.scene) state.scene.setLetters(state.letters);

    // The letter flies from the card into the tree, then its star pops out.
    let target = null;
    if (state.scene) {
      target = state.scene.getLetterScreen(letter.id);
      state.scene.delayLetter(letter.id, 0.72);
    }
    updateCounts();
    renderBook();

    state.submitting = false;
    state.sfx?.send();
    closeOverlay('composeModal');
    dismissEnvelope(true);
    if (target && state.fx) {
      const colors = letter.isPublic
        ? ['gold', 'white', 'cyan', 'pink']
        : ['blue', 'white', 'violet'];
      state.fx.flyStar(from, target, {
        color: letter.isPublic ? 'gold' : 'blue',
        duration: 0.82,
        onArrive: () => {
          state.fx?.burst(target.x, target.y, {
            count: 64,
            power: 250,
            lifetime: 1.15,
            colors,
            size: 0.95,
            gravity: 35,
          });
          state.sfx?.arrive();
        },
      });
    }
    showToast(auto ? '信已自动保存，变成星星挂上了圣诞树' : '信已化作一颗星星，住进了星河里');
    ui.contentInput.value = '';
    updateComposeCounts();
    updatePrivacyHint();
    return true;
  } catch (err) {
    console.warn('[star]', err);
    ui.formError.textContent = err?.message || '星河暂时没有回应，请稍后再试';
    return false;
  } finally {
    state.submitting = false;
    setSubmitBusy(false);
  }
}

/* ------------------------------------------------------------------ */
/*  Tooltip                                                            */
/* ------------------------------------------------------------------ */

function handleLetterHover(letter, pos) {
  if (!letter || !pos) {
    hideTooltip();
    return;
  }
  ui.tooltip.replaceChildren();
  ui.tooltip.append(el('span', 'tt-star', '✦'));
  ui.tooltip.append(el('span', 'tt-name', letter.name));
  const privateLetter = letter.isPublic === false;
  ui.tooltip.append(
    el(
      'span',
      `tt-tag${privateLetter ? ' locked' : ''}`,
      privateLetter ? (letter.mine ? '我的保密信 · 点击查看' : '保密 · 点击查看') : '公开 · 点击读信'
    )
  );
  ui.tooltip.hidden = false;
  const x = Math.min(Math.max(pos.x, 100), window.innerWidth - 100);
  const y = Math.min(Math.max(pos.y, 86), window.innerHeight - 20);
  ui.tooltip.style.left = `${x}px`;
  ui.tooltip.style.top = `${y}px`;
}

function hideTooltip() {
  ui.tooltip.hidden = true;
}

/* ------------------------------------------------------------------ */
/*  Overlays / toast                                                   */
/* ------------------------------------------------------------------ */

function openOverlay(id, keepFocus = true) {
  const node = $(id);
  if (!node) return;
  if (state.activeOverlay && state.activeOverlay !== id) closeOverlay(state.activeOverlay, false);
  if (!state.activeOverlay && keepFocus !== false) state.lastFocus = document.activeElement;
  node.hidden = false;
  state.activeOverlay = id;
  hideTooltip();
  if (state.scene) state.scene.clearHover?.();
}

function closeOverlay(id, restoreFocus = true) {
  const node = $(id);
  if (!node) return;
  node.hidden = true;
  if (state.activeOverlay === id) state.activeOverlay = null;
  if (restoreFocus && state.lastFocus && document.contains(state.lastFocus)) {
    try {
      state.lastFocus.focus({ preventScroll: true });
    } catch (_) {
      /* ignore */
    }
  }
}

function showToast(message, duration = 3400) {
  clearTimeout(state.toastTimer);
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  state.toastTimer = setTimeout(() => {
    ui.toast.classList.remove('show');
  }, duration);
}

start();
