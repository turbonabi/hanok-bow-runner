/* App bootstrap: wires DOM, responsive resizing, mouse/touch/keyboard input */
(function () {
  'use strict';

  const { SoundFX, GameEngine, GameRenderer, CONFIG } = window.HanokGame;

  const canvas = document.getElementById('game-canvas');
  const hud = document.getElementById('hud');
  const controlsBar = document.getElementById('controls-bar');
  const statePill = document.getElementById('state-pill');
  const titleOverlay = document.getElementById('title-overlay');
  const pauseOverlay = document.getElementById('pause-overlay');
  const gameoverOverlay = document.getElementById('gameover-overlay');

  const dashFill = document.getElementById('dash-fill');
  const slowFill = document.getElementById('slow-fill');
  const inkFill = document.getElementById('ink-fill');
  const scoreVal = document.getElementById('score-val');
  const distVal = document.getElementById('dist-val');

  const finalScore = document.getElementById('final-score');
  const finalBest = document.getElementById('final-best');
  const finalDist = document.getElementById('final-dist');
  const finalHits = document.getElementById('final-hits');
  const gameoverReason = document.getElementById('gameover-reason');

  const startBtn = document.getElementById('start-btn');
  const retryBtn = document.getElementById('retry-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const pauseRestartBtn = document.getElementById('pause-restart-btn');
  const muteBtn = document.getElementById('mute-btn');

  const sfx = new SoundFX();
  const engine = new GameEngine(sfx);
  const renderer = new GameRenderer(canvas);
  const gameContainer = document.getElementById('game-shell');
  const fsBtn = document.getElementById('fullscreen-btn');

  fsBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      // Enter fullscreen
      if (gameContainer.requestFullscreen) {
        gameContainer.requestFullscreen().catch((err) => {
          console.warn(`Error attempting to enable fullscreen: ${err.message}`);
        });
      } else if (gameContainer.webkitRequestFullscreen) {
        // Fallback for older Android WebViews
        gameContainer.webkitRequestFullscreen();
      }
    } else {
      // Exit fullscreen
      if (document.exitFullscreen) {
        document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    }
  });
  let activePointerId = null;
  let gestureMode = null; // 'pending' | 'draw' | 'aim'
  let gestureStartClientX = 0;
  let gestureStartClientY = 0;
  let gestureStartWorldX = 0;
  let gestureStartWorldY = 0;
  let lastFrame = performance.now();

  function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, engine);
  }
  window.addEventListener('resize', resize);
  resize();

  function syncUI() {
    if (engine.mode === 'playing') {
      hud.classList.remove('hidden');
      controlsBar.classList.remove('hidden');
      statePill.classList.remove('hidden');
      titleOverlay.classList.add('hidden');
      pauseOverlay.classList.add('hidden');
      gameoverOverlay.classList.add('hidden');
      pauseBtn.textContent = '⏸';
      pauseBtn.setAttribute('aria-label', 'Pause game');
    } else if (engine.mode === 'paused') {
      hud.classList.remove('hidden');
      controlsBar.classList.add('hidden');
      statePill.classList.add('hidden');
      titleOverlay.classList.add('hidden');
      pauseOverlay.classList.remove('hidden');
      gameoverOverlay.classList.add('hidden');
      pauseBtn.textContent = '▶';
      pauseBtn.setAttribute('aria-label', 'Resume game');
    } else if (engine.mode === 'gameover') {
      hud.classList.add('hidden');
      controlsBar.classList.add('hidden');
      statePill.classList.add('hidden');
      pauseOverlay.classList.add('hidden');
      gameoverOverlay.classList.remove('hidden');
      finalScore.textContent = String(engine.score);
      finalBest.textContent = String(engine.bestScore);
      finalDist.textContent = `${Math.floor(engine.distance)}m`;
      finalHits.textContent = String(engine.targetsHit);
      if (gameoverReason) {
        gameoverReason.textContent = engine.gameOverReason || '';
      }
    } else {
      hud.classList.add('hidden');
      controlsBar.classList.add('hidden');
      statePill.classList.add('hidden');
      titleOverlay.classList.remove('hidden');
      pauseOverlay.classList.add('hidden');
      gameoverOverlay.classList.add('hidden');
    }
  }

  function startRun() {
    activePointerId = null;
    gestureMode = null;
    engine.start();
    syncUI();
  }

  function togglePause() {
    if (engine.mode !== 'playing' && engine.mode !== 'paused') return;
    activePointerId = null;
    gestureMode = null;
    engine.togglePause();
    syncUI();
  }

  startBtn.addEventListener('click', startRun);
  retryBtn.addEventListener('click', startRun);
  pauseBtn.addEventListener('click', togglePause);
  resumeBtn.addEventListener('click', togglePause);
  pauseRestartBtn.addEventListener('click', startRun);

  muteBtn.addEventListener('click', () => {
    sfx.unlock();
    const on = sfx.toggle();
    muteBtn.textContent = on ? '🔊' : '🔇';
  });

  // Single-button / single-finger control:
  // - Drag RIGHT -> create fixed-size straight platform (drag angle sets slope)
  // - Drag LEFT  -> pull & aim the 국궁 bow (slow-motion while aiming, release to shoot)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (engine.mode !== 'playing') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (activePointerId !== null) return;
    sfx.unlock();
    activePointerId = e.pointerId;
    gestureMode = 'pending';
    gestureStartClientX = e.clientX;
    gestureStartClientY = e.clientY;
    const world = renderer.clientToWorld(e.clientX, e.clientY, engine);
    gestureStartWorldX = world.x;
    gestureStartWorldY = world.y;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (engine.mode !== 'playing' || e.pointerId !== activePointerId) return;

    const dxScreen = e.clientX - gestureStartClientX;
    const dyScreen = e.clientY - gestureStartClientY;
    const dragLen = Math.hypot(dxScreen, dyScreen);

    // Determine desired mode from drag direction & thresholds
    let desiredMode = 'pending';
    if (dxScreen > 0 && dragLen >= CONFIG.PLATFORM_DRAG_THRESHOLD) {
      desiredMode = 'draw';
    } else if (dxScreen < 0 && dragLen >= CONFIG.BOW_DRAG_THRESHOLD) {
      desiredMode = 'aim';
    }

    // Cancel current action if below threshold OR switching directions
    if (desiredMode !== gestureMode) {
      if (gestureMode === 'draw') {
        engine.cancelDraw();
      } else if (gestureMode === 'aim') {
        engine.cancelAim();
      }

      gestureMode = desiredMode;

      if (gestureMode === 'draw') {
        const world = renderer.clientToWorld(e.clientX, e.clientY, engine);
        engine.startDraw(gestureStartWorldX, gestureStartWorldY);
        engine.moveDraw(world.x, world.y);
      } else if (gestureMode === 'aim') {
        const rect = canvas.getBoundingClientRect();
        engine.startAim();
        engine.updateAimPull(
          dxScreen,
          dyScreen,
          gestureStartClientX - rect.left,
          gestureStartClientY - rect.top
        );
      }
      return;
    }

    // Continue active gesture
    if (gestureMode === 'draw' && engine.isDrawing) {
      const world = renderer.clientToWorld(e.clientX, e.clientY, engine);
      engine.moveDraw(world.x, world.y);
    } else if (gestureMode === 'aim' && engine.aiming) {
      const rect = canvas.getBoundingClientRect();
      engine.updateAimPull(
        dxScreen,
        dyScreen,
        gestureStartClientX - rect.left,
        gestureStartClientY - rect.top
      );
    }
  });

  function finishPointer(e) {
    if (e.pointerId !== activePointerId) return;

    if (gestureMode === 'draw') {
      engine.endDraw();
    } else if (gestureMode === 'aim') {
      engine.releaseAim();
    } else if (gestureMode === 'pending') {
      // Below threshold on release: ensure both actions are canceled cleanly
      engine.cancelDraw();
      engine.cancelAim();
    }

    activePointerId = null;
    gestureMode = null;
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  // Keyboard shortcuts for starting/restarting/pausing
  window.addEventListener('keydown', (e) => {
    if ((e.code === 'KeyP' || e.code === 'Escape') && (engine.mode === 'playing' || engine.mode === 'paused')) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (engine.mode === 'title' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      startRun();
      return;
    }
    if (engine.mode === 'gameover' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyR')) {
      e.preventDefault();
      startRun();
      return;
    }
  });

  function loop(now) {
    const dt = (now - lastFrame) / 1000;
    lastFrame = now;

    const prevMode = engine.mode;
    engine.update(dt);
    renderer.render(engine);

    if (engine.mode !== prevMode) {
      syncUI();
    }

    if (engine.mode === 'playing') {
      dashFill.style.width = `${engine.dashGauge.toFixed(1)}%`;
      slowFill.style.width = `${engine.slowMoGauge.toFixed(1)}%`;
      inkFill.style.width = `${engine.ink.toFixed(1)}%`;
      scoreVal.textContent = String(engine.score);
      distVal.textContent = `${Math.floor(engine.distance)}m`;

      const stCfg = engine._getStageConfig ? engine._getStageConfig() : null;
      const stageGoal = stCfg && stCfg.advanceHits ? ` ${engine.stageHits}/${stCfg.advanceHits}` : '';
      const label = engine.slowMoActive
        ? `S${engine.stage} · SLOW-MO`
        : engine.stageBannerTimer > 0 && stCfg
        ? `STAGE ${engine.stage} · ${stCfg.name.toUpperCase()}`
        : `STAGE ${engine.stage}${stageGoal} · ${engine.player.state.toUpperCase()}`;
      statePill.textContent = label;
    }

    requestAnimationFrame(loop);
  }

  syncUI();
  requestAnimationFrame(loop);
})();
