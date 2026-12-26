(function () {
  'use strict';

  const B = window.LudoBoard;

  function getActivePlayersForConfig(config) {
    if (config.mode === 'ai') {
      return [0, 1, 2, 3];
    }
    if (config.playerCount === 2) {
      return [0, 2]; // Opposite corners: Red vs Yellow
    }
    if (config.playerCount === 3) {
      return [0, 1, 2];
    }
    return [0, 1, 2, 3];
  }

  function createInitialState(config) {
    const activePlayers = getActivePlayersForConfig(config);
    const players = B.PLAYERS.map((meta) => {
      const active = activePlayers.includes(meta.id);
      const isAI = config.mode === 'ai' ? meta.id !== config.humanColor : false;
      return {
        id: meta.id,
        name: meta.name,
        active,
        isAI,
        tokens: [-1, -1, -1, -1], // -1 = base, 0..50 = track, 51..55 = home stretch, 56 = finished
        captures: 0,
        finishedCount: 0
      };
    });

    const firstTurn = config.mode === 'ai' ? config.humanColor : activePlayers[0];

    return {
      screen: 'title', // 'title' | 'playing' | 'gameover'
      config: {
        mode: config.mode || 'ai',
        humanColor: config.humanColor ?? 0,
        playerCount: config.playerCount || 4
      },
      activePlayers,
      players,
      turnIndex: firstTurn,
      phase: 'wait_roll', // 'wait_roll' | 'rolling' | 'wait_move' | 'animating' | 'gameover'
      dieValue: 6,
      consecutiveSixes: 0,
      validMoves: [],
      winner: null,
      turnCount: 0,
      lastEvent: ''
    };
  }

  function findCapturesAt(state, moverIdx, trackIdx) {
    if (trackIdx < 0 || B.isSafeTrack(trackIdx)) return [];
    const victims = [];
    for (let p = 0; p < 4; p++) {
      if (p === moverIdx || !state.players[p].active) continue;
      const tokens = state.players[p].tokens;
      for (let t = 0; t < 4; t++) {
        const s = tokens[t];
        if (s >= 0 && s < B.HOME_STRETCH_START) {
          if (B.getTrackIndex(p, s) === trackIdx) {
            victims.push({ playerIdx: p, tokenIdx: t });
          }
        }
      }
    }
    return victims;
  }

  function getValidMoves(state, playerIdx, roll) {
    const player = state.players[playerIdx];
    if (!player || !player.active) return [];
    const moves = [];

    for (let t = 0; t < 4; t++) {
      const steps = player.tokens[t];
      if (steps >= B.FINISH_STEP) continue;

      if (steps === -1) {
        if (roll === 6) {
          const trackIdx = B.getTrackIndex(playerIdx, 0);
          moves.push({
            tokenIdx: t,
            fromSteps: -1,
            toSteps: 0,
            isExitBase: true,
            isFinish: false,
            isSafe: true,
            captures: []
          });
        }
      } else {
        const nextSteps = steps + roll;
        if (nextSteps <= B.FINISH_STEP) {
          const trackIdx = B.getTrackIndex(playerIdx, nextSteps);
          const captures = findCapturesAt(state, playerIdx, trackIdx);
          moves.push({
            tokenIdx: t,
            fromSteps: steps,
            toSteps: nextSteps,
            isExitBase: false,
            isFinish: nextSteps === B.FINISH_STEP,
            isSafe: nextSteps >= B.HOME_STRETCH_START || B.isSafeTrack(trackIdx),
            captures
          });
        }
      }
    }

    return moves;
  }

  // Threat count: how many opponent tokens are 1..6 steps behind this track square
  function countThreatsBehind(state, playerIdx, trackIdx) {
    if (trackIdx < 0 || B.isSafeTrack(trackIdx)) return 0;
    let threats = 0;
    for (let p = 0; p < 4; p++) {
      if (p === playerIdx || !state.players[p].active) continue;
      const tokens = state.players[p].tokens;
      for (let t = 0; t < 4; t++) {
        const s = tokens[t];
        if (s >= 0 && s < B.HOME_STRETCH_START) {
          const oppTrack = B.getTrackIndex(p, s);
          const dist = (trackIdx - oppTrack + 52) % 52;
          if (dist >= 1 && dist <= 6 && s + dist < B.HOME_STRETCH_START) {
            threats++;
          }
        }
      }
    }
    return threats;
  }

  function rollDieValue(state, playerIdx) {
    if (playerIdx !== 0) {
      return 1 + Math.floor(Math.random() * 6);
    }

    const player = state.players[0];
    const weights = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
    const inBaseCount = player.tokens.filter((s) => s === -1).length;
    const onBoardTokens = player.tokens
      .map((steps, idx) => ({ steps, idx }))
      .filter((o) => o.steps >= 0 && o.steps < B.FINISH_STEP);

    // Base momentum & base-exit bias
    if (inBaseCount === 4) {
      weights[5] += 4.6;
    } else if (inBaseCount > 0) {
      weights[5] += 2.7;
    } else {
      weights[5] += 0.8;
    }

    // Evaluate each candidate roll 1..6 for captures, finishes, safe landings, and danger escape
    for (let r = 1; r <= 6; r++) {
      const moves = getValidMoves(state, 0, r);
      let rollBonus = 0;

      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        if (m.isFinish) {
          rollBonus = Math.max(rollBonus, 4.4);
        }
        if (m.captures.length > 0) {
          rollBonus = Math.max(rollBonus, 3.8);
        }
        if (m.fromSteps < B.HOME_STRETCH_START && m.toSteps >= B.HOME_STRETCH_START) {
          rollBonus = Math.max(rollBonus, 1.8);
        }
        if (!m.isExitBase && m.isSafe && m.toSteps < B.HOME_STRETCH_START) {
          rollBonus = Math.max(rollBonus, 1.4);
        }
      }

      // Check if any token in immediate danger can escape with roll r
      for (let i = 0; i < onBoardTokens.length; i++) {
        const tok = onBoardTokens[i];
        if (tok.steps < B.HOME_STRETCH_START) {
          const curTrack = B.getTrackIndex(0, tok.steps);
          const curDanger = countThreatsBehind(state, 0, curTrack);
          if (curDanger > 0 && tok.steps + r <= B.FINISH_STEP) {
            const nextTrack = B.getTrackIndex(0, tok.steps + r);
            const nextDanger = nextTrack < 0 ? 0 : countThreatsBehind(state, 0, nextTrack);
            if (nextDanger < curDanger) {
              rollBonus = Math.max(rollBonus, r === 6 ? 2.6 : 1.7);
            }
          }
        }
      }

      weights[r - 1] += rollBonus;
    }

    // Avoid self-forfeiting on 3 consecutive sixes
    if (state.consecutiveSixes >= 2) {
      weights[5] = 0.12;
    }

    let total = 0;
    for (let i = 0; i < 6; i++) total += weights[i];
    let pick = Math.random() * total;
    for (let i = 0; i < 6; i++) {
      pick -= weights[i];
      if (pick <= 0) return i + 1;
    }
    return 6;
  }

  function chooseAiMove(state, playerIdx, roll, validMoves) {
    if (!validMoves || validMoves.length === 0) return null;
    if (validMoves.length === 1) return validMoves[0];

    let bestMove = validMoves[0];
    let bestScore = -Infinity;

    for (let i = 0; i < validMoves.length; i++) {
      const m = validMoves[i];
      let score = 0;

      // Exact finish is highest priority
      if (m.isFinish) score += 160;

      // Capturing an opponent token
      if (m.captures.length > 0) {
        score += 125 + m.captures.length * 25;
      }

      // Entering the safe colored home stretch
      if (m.fromSteps < B.HOME_STRETCH_START && m.toSteps >= B.HOME_STRETCH_START) {
        score += 72;
      }

      // Leaving base on a 6
      if (m.isExitBase) {
        const activeOut = state.players[playerIdx].tokens.filter((s) => s >= 0 && s < B.FINISH_STEP).length;
        score += activeOut === 0 ? 95 : activeOut === 1 ? 68 : 48;
      }

      // Danger analysis before vs after
      if (m.fromSteps >= 0 && m.fromSteps < B.HOME_STRETCH_START) {
        const curTrack = B.getTrackIndex(playerIdx, m.fromSteps);
        const curThreats = countThreatsBehind(state, playerIdx, curTrack);
        const nextTrack = B.getTrackIndex(playerIdx, m.toSteps);
        const nextThreats = nextTrack < 0 ? 0 : countThreatsBehind(state, playerIdx, nextTrack);

        // Escaping danger is very valuable, especially for advanced tokens
        if (curThreats > 0 && nextThreats === 0) {
          score += 55 + m.fromSteps * 0.6;
        }
        // Leaving a safe star when another move exists has a mild penalty
        if (B.isSafeTrack(curTrack) && !m.isSafe) {
          score -= 18;
        }
        // Moving into danger has a penalty proportional to progress
        if (nextThreats > 0) {
          score -= nextThreats * (16 + m.toSteps * 0.45);
        }
      }

      // Landing on a safe star
      if (!m.isExitBase && m.isSafe && m.toSteps < B.HOME_STRETCH_START) {
        score += 34;
      }

      // Favor advancing tokens that are already closer to home
      score += Math.max(0, m.toSteps) * 0.55;

      // Slight jitter to break ties naturally
      score += Math.random() * 2.5;

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
      }
    }

    return bestMove;
  }

  function applyMove(state, playerIdx, move) {
    const player = state.players[playerIdx];
    player.tokens[move.tokenIdx] = move.toSteps;

    const captured = [];
    for (let i = 0; i < move.captures.length; i++) {
      const vic = move.captures[i];
      state.players[vic.playerIdx].tokens[vic.tokenIdx] = -1;
      captured.push(vic);
      player.captures++;
    }

    const finishedToken = move.toSteps === B.FINISH_STEP;
    if (finishedToken) {
      player.finishedCount = player.tokens.filter((s) => s === B.FINISH_STEP).length;
    }

    let winner = null;
    if (player.finishedCount === 4) {
      winner = playerIdx;
      state.winner = playerIdx;
      state.phase = 'gameover';
      state.screen = 'gameover';
    }

    const landedSafe = !move.isExitBase && move.isSafe && !finishedToken && move.toSteps < B.HOME_STRETCH_START;
    const extraTurn = !winner && (state.dieValue === 6 || captured.length > 0 || finishedToken);

    return {
      captured,
      finishedToken,
      landedSafe,
      extraTurn,
      winner
    };
  }

  function getNextActivePlayer(state, currentIdx) {
    const list = state.activePlayers;
    const pos = list.indexOf(currentIdx);
    return list[(pos + 1) % list.length];
  }

  window.LudoRules = {
    createInitialState,
    getValidMoves,
    rollDieValue,
    chooseAiMove,
    applyMove,
    getNextActivePlayer,
    countThreatsBehind
  };
})();
