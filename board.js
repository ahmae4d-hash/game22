(function () {
  'use strict';

  // Standard 15x15 Ludo clockwise perimeter track (52 cells)
  // Coordinates are [col, row] in 0..14
  const TRACK = [
    // Red arm -> right (0..4)
    [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
    // Top arm -> up (5..10)
    [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
    // Top turn (11..12)
    [7, 0], [8, 0],
    // Top arm -> down (13..17), 13 is Green start
    [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
    // Right arm -> right (18..23)
    [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
    // Right turn (24..25)
    [14, 7], [14, 8],
    // Right arm -> left (26..30), 26 is Yellow start
    [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
    // Bottom arm -> down (31..36)
    [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
    // Bottom turn (37..38)
    [7, 14], [6, 14],
    // Bottom arm -> up (39..43), 39 is Blue start
    [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
    // Left arm -> left (44..49)
    [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    // Left turn (50..51)
    [0, 7], [0, 6]
  ];

  // Start squares + star squares (8 steps after each start)
  const START_TRACK_INDICES = new Set([0, 13, 26, 39]);
  const STAR_TRACK_INDICES = new Set([8, 21, 34, 47]);
  const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

  const PLAYERS = [
    {
      id: 0,
      key: 'red',
      name: 'Red',
      color: '#E53935',
      dark: '#A31D1D',
      light: '#FFEBEE',
      tint: '#F9D6D5',
      glow: 'rgba(229, 57, 53, 0.55)',
      startTrackIdx: 0,
      startDir: [1, 0],
      baseRect: { col: 0, row: 0, w: 6, h: 6 },
      baseSlots: [
        [1.9, 1.9],
        [4.1, 1.9],
        [1.9, 4.1],
        [4.1, 4.1]
      ],
      homeStretch: [
        [1, 7], [2, 7], [3, 7], [4, 7], [5, 7]
      ],
      finishTriangle: [[6, 6], [6, 9], [7.5, 7.5]],
      finishSlots: [
        [6.36, 7.05],
        [6.36, 7.95],
        [6.82, 7.5],
        [6.55, 7.5]
      ]
    },
    {
      id: 1,
      key: 'green',
      name: 'Green',
      color: '#2E9E5B',
      dark: '#19693A',
      light: '#E8F6EE',
      tint: '#CBEAD6',
      glow: 'rgba(46, 158, 91, 0.55)',
      startTrackIdx: 13,
      startDir: [0, 1],
      baseRect: { col: 9, row: 0, w: 6, h: 6 },
      baseSlots: [
        [10.9, 1.9],
        [13.1, 1.9],
        [10.9, 4.1],
        [13.1, 4.1]
      ],
      homeStretch: [
        [7, 1], [7, 2], [7, 3], [7, 4], [7, 5]
      ],
      finishTriangle: [[6, 6], [9, 6], [7.5, 7.5]],
      finishSlots: [
        [7.05, 6.36],
        [7.95, 6.36],
        [7.5, 6.82],
        [7.5, 6.55]
      ]
    },
    {
      id: 2,
      key: 'yellow',
      name: 'Yellow',
      color: '#EAB308',
      dark: '#A17400',
      light: '#FEF9E7',
      tint: '#FBEBB5',
      glow: 'rgba(234, 179, 8, 0.6)',
      startTrackIdx: 26,
      startDir: [-1, 0],
      baseRect: { col: 9, row: 9, w: 6, h: 6 },
      baseSlots: [
        [10.9, 10.9],
        [13.1, 10.9],
        [10.9, 13.1],
        [13.1, 13.1]
      ],
      homeStretch: [
        [13, 7], [12, 7], [11, 7], [10, 7], [9, 7]
      ],
      finishTriangle: [[9, 6], [9, 9], [7.5, 7.5]],
      finishSlots: [
        [8.64, 7.05],
        [8.64, 7.95],
        [8.18, 7.5],
        [8.45, 7.5]
      ]
    },
    {
      id: 3,
      key: 'blue',
      name: 'Blue',
      color: '#2575FC',
      dark: '#144BB0',
      light: '#EAF2FF',
      tint: '#C9DFFF',
      glow: 'rgba(37, 117, 252, 0.55)',
      startTrackIdx: 39,
      startDir: [0, -1],
      baseRect: { col: 0, row: 9, w: 6, h: 6 },
      baseSlots: [
        [1.9, 10.9],
        [4.1, 10.9],
        [1.9, 13.1],
        [4.1, 13.1]
      ],
      homeStretch: [
        [7, 13], [7, 12], [7, 11], [7, 10], [7, 9]
      ],
      finishTriangle: [[6, 9], [9, 9], [7.5, 7.5]],
      finishSlots: [
        [7.05, 8.64],
        [7.95, 8.64],
        [7.5, 8.18],
        [7.5, 8.45]
      ]
    }
  ];

  const FINISH_STEP = 56;
  const HOME_STRETCH_START = 51;

  function getTrackIndex(playerIdx, steps) {
    if (steps < 0 || steps >= HOME_STRETCH_START) return -1;
    return (PLAYERS[playerIdx].startTrackIdx + steps) % 52;
  }

  function isSafeTrack(trackIdx) {
    return SAFE_TRACK_INDICES.has(trackIdx);
  }

  // Returns center coordinates in 0..15 grid space (where cell [c, r] center is c + 0.5, r + 0.5)
  function getTokenGridCoords(playerIdx, tokenIdx, steps) {
    const p = PLAYERS[playerIdx];
    if (steps < 0) {
      const slot = p.baseSlots[tokenIdx];
      return { x: slot[0], y: slot[1] };
    }
    if (steps < HOME_STRETCH_START) {
      const cell = TRACK[getTrackIndex(playerIdx, steps)];
      return { x: cell[0] + 0.5, y: cell[1] + 0.5 };
    }
    if (steps < FINISH_STEP) {
      const cell = p.homeStretch[steps - HOME_STRETCH_START];
      return { x: cell[0] + 0.5, y: cell[1] + 0.5 };
    }
    const fSlot = p.finishSlots[tokenIdx];
    return { x: fSlot[0], y: fSlot[1] };
  }

  function getStepPath(playerIdx, tokenIdx, fromSteps, toSteps) {
    const points = [];
    if (fromSteps < 0 && toSteps === 0) {
      points.push(getTokenGridCoords(playerIdx, tokenIdx, -1));
      points.push(getTokenGridCoords(playerIdx, tokenIdx, 0));
      return points;
    }
    for (let s = fromSteps; s <= toSteps; s++) {
      points.push(getTokenGridCoords(playerIdx, tokenIdx, s));
    }
    return points;
  }

  // Unique cell key for grouping stacked tokens
  function getCellKey(playerIdx, steps) {
    if (steps < 0) return 'base_' + playerIdx;
    if (steps >= FINISH_STEP) return 'finish_' + playerIdx;
    if (steps >= HOME_STRETCH_START) return 'home_' + playerIdx + '_' + steps;
    return 'track_' + getTrackIndex(playerIdx, steps);
  }

  window.LudoBoard = {
    TRACK,
    PLAYERS,
    START_TRACK_INDICES,
    STAR_TRACK_INDICES,
    SAFE_TRACK_INDICES,
    FINISH_STEP,
    HOME_STRETCH_START,
    getTrackIndex,
    isSafeTrack,
    getTokenGridCoords,
    getStepPath,
    getCellKey
  };
})();
