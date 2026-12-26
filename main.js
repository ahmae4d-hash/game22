(function () {
  'use strict';

  const B = window.LudoBoard;
  const R = window.LudoRules;
  const A = window.LudoAudio;

  // Target Euler rotations for each face of the 3D CSS die
  const FACE_ROTATIONS = {
    1: [0, 0],
    2: [0, 180],
    3: [0, -90],
    4: [0, 90],
    5: [-90, 0],
    6: [90, 0]
  };

  const canvas = document.getElementById('board-canvas');
  const renderer = new window.LudoRenderer(canvas);

  const elPlayersList = document.getElementById('players-list');
  const elTurnDot = document.getElementById('turn-dot');
  const elTurnTitle = document.getElementById('turn-title');
  const elTurnHint = document.getElementById('turn-hint');
  const elDiceBtn = document.getElementById('dice-btn');
  const elDiceCube = document.getElementById('dice-cube');
  const elRollCta = document.getElementById('roll-cta');
  const elBtnMute = document.getElementById('btn-mute');
  const elMuteIcon = document.getElementById('mute-icon');
  const elBtnMenu = document.getElementById('btn-menu');

  const elTitleOverlay = document.getElementById('title-overlay');
  const elModeAi = document.getElementById('mode-ai');
  const elModeLocal = document.getElementById('mode-local');
  const elColorSection = document.getElementById('color-picker-section');
  const elCountSection = document.getElementById('player-count-section');
  const elBtnStart = document.getElementById('btn-start');

  const elWinOverlay = document.getElementById('win-overlay');
  const elWinTitle = document.getElementById('win-title');
  const elWinSubtitle = document.getElementById('win-subtitle');
  const elWinStats = document.getElementById('win-stats');
  const elBtnPlayAgain = document.getElementById('btn-play-again');
  const elBtnBackMenu = document.getElementById('btn-back-menu');

  let setupConfig = {
    mode: 'ai',
    humanColor: 0,
    playerCount: 4
  };

  let state = R.createInitialState(setupConfig);
  let paused = false;
  let lastTs = 0;
  let diceSpinCount = 0;
  let timers = [];

  function schedule(fn, delaySec) {
    const entry = { remaining: delaySec, fn, canceled: false };
    timers.push(entry);
    return entry;
  }

  function clearTimers() {
    for (let i = 0; i < timers.length; i++) timers[i].canceled = true;
    timers = [];
  }

  function updateMuteIcon() {
    elMuteIcon.innerHTML = A.isMuted()
      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  }

  function setDieFace(val, animate) {
    const [rx, ry] = FACE_ROTATIONS[val] || [0, 0];
    if (animate) {
      diceSpinCount++;
      const spinX = rx + diceSpinCount * 360;
      const spinY = ry + diceSpinCount * 360;
      elDiceCube.classList.add('rolling');
      elDiceCube.style.transform = `rotateX(${spinX}deg) rotateY(${spinY}deg)`;
    } else {
      elDiceCube.classList.remove('rolling');
      elDiceCube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    }
    elDiceCube.dataset.face = String(val);
  }

  function computeBoardSize() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPortrait = vw <= 680 || (vw <= 820 && vh > vw);
    const isCompactLandscape = vh <= 460 && vw > vh;

    if (isPortrait) {
      const availW = vw - 24;
      const availH = vh - 235;
      return Math.max(260, Math.min(availW, availH, 540));
    }
    if (isCompactLandscape) {
      const availW = vw - 296;
      const availH = vh - 20;
      return Math.max(260, Math.min(availW, availH));
    }
    const availW = vw - 344;
    const availH = vh - 32;
    return Math.max(300, Math.min(availW, availH, 680));
  }

  function handleResize() {
    renderer.resize(computeBoardSize());
    renderer.render(state);
  }

  function renderPlayersHud() {
    elPlayersList.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const pl = state.players[i];
      const meta = B.PLAYERS[i];
      const card = document.createElement('div');
      card.className = 'player-card';
      if (!pl.active) card.classList.add('inactive');
      if (state.screen === 'playing' && state.turnIndex === i) card.classList.add('active');
      card.style.setProperty('--p-color', meta.color);
      card.style.setProperty('--p-glow', meta.glow);

      const tag = !pl.active
        ? 'Off'
        : pl.isAI
          ? 'AI'
          : state.config.mode === 'ai'
            ? 'You'
            : 'P' + (state.activePlayers.indexOf(i) + 1);

      let pipsHtml = '';
      for (let k = 0; k < 4; k++) {
        pipsHtml += `<span class="home-pip${k < pl.finishedCount ? ' done' : ''}"></span>`;
      }

      card.innerHTML = `
        <div class="player-meta">
          <span class="player-swatch"></span>
          <span class="player-name">${meta.name}</span>
          <span class="player-tag">${tag}</span>
        </div>
        <div class="home-pips" aria-label="${pl.finishedCount} of 4 home">${pipsHtml}</div>
      `;
      elPlayersList.appendChild(card);
    }
  }

  function syncHud() {
    renderPlayersHud();

    const cur = state.players[state.turnIndex];
    const meta = B.PLAYERS[state.turnIndex];
    elTurnDot.style.background = meta.color;
    elTurnDot.style.boxShadow = `0 0 10px ${meta.color}`;
    elTurnTitle.textContent = cur.isAI ? `${meta.name} (AI)` : `${meta.name}'s Turn`;

    const isHumanRoll = state.screen === 'playing' && state.phase === 'wait_roll' && !cur.isAI;
    elDiceBtn.disabled = !isHumanRoll;
    elRollCta.disabled = !isHumanRoll;
    elDiceBtn.classList.toggle('ready', isHumanRoll);

    const appEl = document.getElementById('app');
    if (appEl) appEl.classList.toggle('in-menu', state.screen === 'title');

    const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (state.screen === 'title') {
      elTurnHint.textContent = 'Ready to play';
    } else if (state.screen === 'gameover') {
      elTurnHint.textContent = `${B.PLAYERS[state.winner].name} won the match!`;
    } else if (state.phase === 'rolling') {
      elTurnHint.textContent = 'Rolling…';
    } else if (state.phase === 'animating') {
      elTurnHint.textContent = state.lastEvent || 'Moving token…';
    } else if (state.phase === 'wait_move') {
      elTurnHint.textContent = cur.isAI
        ? `Rolled ${state.dieValue} — choosing move`
        : `Rolled ${state.dieValue} — tap a glowing token`;
    } else {
      elTurnHint.textContent = cur.isAI
        ? 'AI rolling…'
        : isTouch
          ? 'Tap dice to roll'
          : 'Tap dice or press Space';
    }

    syncWindowGameState();
  }

  function startMatch() {
    A.unlock();
    A.playUiClick();
    clearTimers();
    renderer.animations = [];
    renderer.particles = [];
    renderer.floatingTexts = [];
    renderer.hoveredToken = null;

    state = R.createInitialState(setupConfig);
    state.screen = 'playing';
    state.phase = 'wait_roll';
    setDieFace(6, false);

    elTitleOverlay.classList.add('hidden');
    elWinOverlay.classList.add('hidden');

    syncHud();
    maybeTriggerAiRoll();
  }

  function openSetupMenu() {
    A.unlock();
    A.playUiClick();
    clearTimers();
    state.screen = 'title';
    elWinOverlay.classList.add('hidden');
    elTitleOverlay.classList.remove('hidden');
    syncHud();
  }

  function maybeTriggerAiRoll() {
    if (state.screen !== 'playing' || state.phase !== 'wait_roll') return;
    const cur = state.players[state.turnIndex];
    if (cur.isAI) {
      schedule(() => {
        if (state.screen === 'playing' && state.phase === 'wait_roll' && state.players[state.turnIndex].isAI) {
          triggerRoll();
        }
      }, 0.55);
    }
  }

  function triggerRoll() {
    if (state.screen !== 'playing' || state.phase !== 'wait_roll') return;
    A.unlock();
    A.playDiceRoll();

    state.phase = 'rolling';
    state.turnCount++;
    const roll = R.rollDieValue(state, state.turnIndex);
    state.dieValue = roll;
    setDieFace(roll, true);
    syncHud();

    schedule(() => {
      if (state.screen !== 'playing') return;
      onRollSettled(roll);
    }, 0.5);
  }

  function onRollSettled(roll) {
    if (roll === 6) {
      state.consecutiveSixes++;
      if (state.consecutiveSixes >= 3) {
        state.consecutiveSixes = 0;
        state.lastEvent = 'Three 6s! Turn forfeited';
        A.playNoMove();
        const base = B.PLAYERS[state.turnIndex].baseRect;
        renderer.spawnFloatingText(base.col + 3, base.row + 3, '3× SIX! SKIP', '#FFD54F');
        syncHud();
        schedule(() => advanceTurn(), 0.7);
        return;
      }
    } else {
      state.consecutiveSixes = 0;
    }

    const moves = R.getValidMoves(state, state.turnIndex, roll);
    state.validMoves = moves;

    if (moves.length === 0) {
      state.lastEvent = `Rolled ${roll} — no moves`;
      A.playNoMove();
      syncHud();
      schedule(() => advanceTurn(), 0.65);
      return;
    }

    state.phase = 'wait_move';
    syncHud();

    const cur = state.players[state.turnIndex];
    if (cur.isAI) {
      const choice = R.chooseAiMove(state, state.turnIndex, roll, moves);
      schedule(() => {
        if (state.screen === 'playing' && state.phase === 'wait_move') {
          executeMove(choice);
        }
      }, 0.42);
      return;
    }

    // If human has only 1 distinct choice (e.g. single valid move, or all valid moves are identical base exits), auto-move smoothly
    const allBaseExits = moves.every((m) => m.isExitBase);
    if (moves.length === 1 || allBaseExits) {
      schedule(() => {
        if (state.screen === 'playing' && state.phase === 'wait_move') {
          executeMove(moves[0]);
        }
      }, 0.24);
    }
  }

  function executeMove(move) {
    if (!move || state.phase !== 'wait_move') return;

    const moverIdx = state.turnIndex;
    const plMeta = B.PLAYERS[moverIdx];
    state.phase = 'animating';
    state.validMoves = [];
    renderer.hoveredToken = null;
    state.lastEvent = `${plMeta.name} moves ${state.dieValue}`;
    syncHud();

    const path = B.getStepPath(moverIdx, move.tokenIdx, move.fromSteps, move.toSteps);
    // Capture start coordinates for any victim tokens before mutating state
    const victimVisuals = move.captures.map((vic) => ({
      playerIdx: vic.playerIdx,
      tokenIdx: vic.tokenIdx,
      from: B.getTokenGridCoords(vic.playerIdx, vic.tokenIdx, state.players[vic.playerIdx].tokens[vic.tokenIdx]),
      to: B.getTokenGridCoords(vic.playerIdx, vic.tokenIdx, -1)
    }));

    A.playHop(0);
    renderer.startHopAnimation(
      moverIdx,
      move.tokenIdx,
      path,
      (stepIdx) => {
        A.playHop(stepIdx);
      },
      () => {
        const outcome = R.applyMove(state, moverIdx, move);
        const dest = B.getTokenGridCoords(moverIdx, move.tokenIdx, move.toSteps);

        if (outcome.captured.length > 0) {
          A.playCapture();
          renderer.spawnBurst(dest.x, dest.y, plMeta.color, 26, true);
          renderer.spawnFloatingText(dest.x, dest.y, 'CAPTURE!', '#FFE082');
          victimVisuals.forEach((v) => {
            renderer.startKnockbackAnimation(v.playerIdx, v.tokenIdx, v.from, v.to);
          });
          if (navigator.vibrate) navigator.vibrate(25);
        } else if (outcome.finishedToken) {
          A.playHomeFinish();
          renderer.spawnBurst(7.5, 7.5, plMeta.color, 34, true);
          renderer.spawnFloatingText(dest.x, dest.y, 'HOME!', '#FFF59D');
        } else if (outcome.landedSafe) {
          A.playSafeZone();
          renderer.spawnBurst(dest.x, dest.y, '#FDE047', 12, false);
          renderer.spawnFloatingText(dest.x, dest.y, 'SAFE ★', '#FFF59D');
        }

        if (outcome.winner !== null) {
          onVictory(outcome.winner);
          return;
        }

        if (outcome.extraTurn) {
          state.phase = 'wait_roll';
          state.lastEvent = outcome.captured.length > 0 ? 'Capture bonus! Roll again' : 'Bonus roll!';
          if (state.dieValue === 6 && outcome.captured.length === 0 && !outcome.finishedToken) {
            renderer.spawnFloatingText(dest.x, dest.y, '+1 TURN', '#FFFFFF');
          }
          syncHud();
          maybeTriggerAiRoll();
        } else {
          advanceTurn();
        }
      }
    );
  }

  function advanceTurn() {
    if (state.screen !== 'playing') return;
    state.consecutiveSixes = 0;
    state.turnIndex = R.getNextActivePlayer(state, state.turnIndex);
    state.phase = 'wait_roll';
    state.validMoves = [];
    syncHud();
    maybeTriggerAiRoll();
  }

  function onVictory(winnerIdx) {
    const meta = B.PLAYERS[winnerIdx];
    const pl = state.players[winnerIdx];
    A.playWin();

    elWinTitle.textContent = `${meta.name} Wins!`;
    elWinTitle.style.color = meta.color;
    elWinSubtitle.textContent = pl.isAI
      ? 'AI opponent completed all 4 tokens'
      : 'All 4 tokens safely reached the crown!';

    elWinStats.innerHTML = `
      <div class="stat-box">
        <div class="stat-val">${state.turnCount}</div>
        <div class="stat-lbl">Total Rolls</div>
      </div>
      <div class="stat-box">
        <div class="stat-val">${pl.captures}</div>
        <div class="stat-lbl">Captures</div>
      </div>
    `;

    elWinOverlay.classList.remove('hidden');
    syncHud();

    // Celebratory confetti bursts on the board
    const burstPoints = [[7.5, 7.5], [3.5, 4.5], [11.5, 4.5], [3.5, 11.5], [11.5, 11.5]];
    burstPoints.forEach((pt, idx) => {
      schedule(() => {
        renderer.spawnBurst(pt[0], pt[1], meta.color, 34, true);
      }, idx * 0.22);
    });
  }

  // Input handlers
  elDiceBtn.addEventListener('click', () => triggerRoll());
  elRollCta.addEventListener('click', () => triggerRoll());

  elBtnMute.addEventListener('click', () => {
    A.unlock();
    A.toggleMute();
    updateMuteIcon();
    if (!A.isMuted()) A.playUiClick();
  });

  elBtnMenu.addEventListener('click', () => openSetupMenu());
  elBtnStart.addEventListener('click', () => startMatch());
  elBtnPlayAgain.addEventListener('click', () => startMatch());
  elBtnBackMenu.addEventListener('click', () => openSetupMenu());

  function updateSetupUi() {
    elModeAi.classList.toggle('active', setupConfig.mode === 'ai');
    elModeLocal.classList.toggle('active', setupConfig.mode === 'local');
    elColorSection.classList.toggle('hidden', setupConfig.mode !== 'ai');
    elCountSection.classList.toggle('hidden', setupConfig.mode !== 'local');

    document.querySelectorAll('.color-chip').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.color) === setupConfig.humanColor);
    });
    document.querySelectorAll('[data-count]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.count) === setupConfig.playerCount);
    });
  }

  elModeAi.addEventListener('click', () => {
    A.unlock();
    A.playUiClick();
    setupConfig.mode = 'ai';
    updateSetupUi();
  });

  elModeLocal.addEventListener('click', () => {
    A.unlock();
    A.playUiClick();
    setupConfig.mode = 'local';
    updateSetupUi();
  });

  document.querySelectorAll('.color-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      A.unlock();
      A.playUiClick();
      setupConfig.humanColor = Number(btn.dataset.color);
      updateSetupUi();
    });
  });

  document.querySelectorAll('[data-count]').forEach((btn) => {
    btn.addEventListener('click', () => {
      A.unlock();
      A.playUiClick();
      setupConfig.playerCount = Number(btn.dataset.count);
      updateSetupUi();
    });
  });

  // Canvas pointer & touch interaction
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const hit = renderer.hitTestToken(e.clientX, e.clientY, state);
    renderer.hoveredToken = hit;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  });

  canvas.addEventListener('pointerleave', () => {
    renderer.hoveredToken = null;
  });

  canvas.addEventListener('pointerdown', (e) => {
    A.unlock();
    if (state.screen !== 'playing') return;

    if (state.phase === 'wait_move' && !state.players[state.turnIndex].isAI) {
      const hit = renderer.hitTestToken(e.clientX, e.clientY, state);
      if (hit) {
        const mv = state.validMoves.find((m) => m.tokenIdx === hit.tokenIdx);
        if (mv) executeMove(mv);
      }
      return;
    }

    if (state.phase === 'wait_roll' && !state.players[state.turnIndex].isAI) {
      // Allow tapping active player's home base to roll as well
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * renderer.size;
      const py = ((e.clientY - rect.top) / rect.height) * renderer.size;
      const g = renderer.pxToGrid(px, py);
      const base = B.PLAYERS[state.turnIndex].baseRect;
      if (g.x >= base.col && g.x <= base.col + base.w && g.y >= base.row && g.y <= base.row + base.h) {
        triggerRoll();
      }
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      if (state.screen === 'title') {
        e.preventDefault();
        startMatch();
        return;
      }
      if (state.screen === 'playing' && state.phase === 'wait_roll' && !state.players[state.turnIndex].isAI) {
        e.preventDefault();
        triggerRoll();
        return;
      }
    }
    if (state.screen === 'playing' && state.phase === 'wait_move' && !state.players[state.turnIndex].isAI) {
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < state.validMoves.length) {
        executeMove(state.validMoves[idx]);
      }
    }
  });

  function stepSimulation(dt) {
    // Advance timers
    for (let i = timers.length - 1; i >= 0; i--) {
      const t = timers[i];
      if (t.canceled) {
        timers.splice(i, 1);
        continue;
      }
      t.remaining -= dt;
      if (t.remaining <= 0) {
        timers.splice(i, 1);
        t.fn();
      }
    }
    renderer.update(dt);
  }

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    if (!paused) {
      stepSimulation(rawDt);
    }
    renderer.render(state);
    requestAnimationFrame(loop);
  }

  // Deterministic debug/playtest handle
  const gameHandle = {
    state: {
      screen: 'title',
      score: 0,
      lives: 4,
      player: { color: 'Red', finished: 0, captures: 0 },
      turnIndex: 0,
      phase: 'wait_roll',
      dieValue: 6,
      winner: null,
      turnCount: 0
    },
    sim(seconds) {
      const steps = Math.max(1, Math.round(seconds * 60));
      const dt = seconds / steps;
      for (let i = 0; i < steps; i++) {
        stepSimulation(dt);
      }
      renderer.render(state);
      syncWindowGameState();
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    roll() {
      triggerRoll();
    },
    startMatch() {
      startMatch();
    }
  };

  function syncWindowGameState() {
    const humanIdx = state.config.mode === 'ai' ? state.config.humanColor : state.activePlayers[0];
    const hp = state.players[humanIdx];
    gameHandle.state.screen = state.screen;
    gameHandle.state.score = hp.finishedCount * 100 + hp.captures * 25;
    gameHandle.state.lives = 4;
    gameHandle.state.player = {
      color: B.PLAYERS[humanIdx].name,
      finished: hp.finishedCount,
      captures: hp.captures,
      tokens: hp.tokens.slice()
    };
    gameHandle.state.turnIndex = state.turnIndex;
    gameHandle.state.phase = state.phase;
    gameHandle.state.dieValue = state.dieValue;
    gameHandle.state.winner = state.winner;
    gameHandle.state.turnCount = state.turnCount;
  }

  window.game = gameHandle;

  // Boot
  window.addEventListener('resize', handleResize);
  updateMuteIcon();
  updateSetupUi();
  setDieFace(6, false);

  const initRender = () => {
    handleResize();
    syncHud();
    requestAnimationFrame(loop);
  };

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(initRender);
  } else {
    initRender();
  }
})();
