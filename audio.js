(function () {
  'use strict';

  const MUTE_KEY = 'ludo_royal_muted';
  let ctx = null;
  let muted = false;

  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch (_) {}

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = !!val;
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch (_) {}
  }

  function toggleMute() {
    setMuted(!muted);
    return muted;
  }

  function playTone(freq, duration, type, volume, delay, endFreq) {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;

    const now = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playWoodClick(pitch, volume, delay) {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;

    const now = c.currentTime + (delay || 0);
    // Short filtered noise burst + woody resonance
    const bufferSize = Math.floor(c.sampleRate * 0.045);
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
    }
    const noise = c.createBufferSource();
    noise.buffer = buffer;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(pitch || 900, now);
    filter.Q.setValueAtTime(4.5, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(volume || 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    noise.start(now);
  }

  function playDiceRoll() {
    if (muted) return;
    const hits = [0, 0.055, 0.11, 0.175, 0.255, 0.345];
    hits.forEach((d, idx) => {
      const pitch = 780 + Math.random() * 480 + idx * 40;
      const vol = 0.24 - idx * 0.022;
      playWoodClick(pitch, Math.max(0.08, vol), d);
      playTone(220 + idx * 32, 0.045, 'triangle', 0.06, d, 140);
    });
  }

  function playHop(stepIdx) {
    if (muted) return;
    const base = 360 + Math.min(stepIdx || 0, 8) * 34;
    playTone(base, 0.085, 'triangle', 0.16, 0, base * 1.28);
    playWoodClick(1100 + (stepIdx || 0) * 60, 0.1, 0);
  }

  function playCapture() {
    if (muted) return;
    // Impact punch + downward slide + victory pop
    playTone(180, 0.18, 'sawtooth', 0.18, 0, 65);
    playWoodClick(620, 0.28, 0);
    playTone(523.25, 0.14, 'triangle', 0.16, 0.07, 659.25);
    playTone(783.99, 0.22, 'sine', 0.18, 0.14);
  }

  function playSafeZone() {
    if (muted) return;
    playTone(587.33, 0.18, 'sine', 0.14, 0);
    playTone(880.0, 0.28, 'sine', 0.14, 0.08);
  }

  function playHomeFinish() {
    if (muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      playTone(n, 0.24, 'triangle', 0.16, i * 0.075);
    });
  }

  function playWin() {
    if (muted) return;
    const melody = [
      { f: 523.25, t: 0.0, d: 0.16 },
      { f: 659.25, t: 0.12, d: 0.16 },
      { f: 783.99, t: 0.24, d: 0.16 },
      { f: 1046.5, t: 0.38, d: 0.42 },
      { f: 783.99, t: 0.56, d: 0.15 },
      { f: 1046.5, t: 0.72, d: 0.6 }
    ];
    melody.forEach((n) => {
      playTone(n.f, n.d, 'triangle', 0.19, n.t);
      playTone(n.f * 0.5, n.d, 'sine', 0.1, n.t);
    });
  }

  function playNoMove() {
    if (muted) return;
    playTone(230, 0.1, 'sine', 0.11, 0, 180);
    playTone(175, 0.13, 'sine', 0.1, 0.1, 145);
  }

  function playUiClick() {
    if (muted) return;
    playWoodClick(1350, 0.12, 0);
    playTone(520, 0.05, 'sine', 0.07, 0, 620);
  }

  window.LudoAudio = {
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    playDiceRoll,
    playHop,
    playCapture,
    playSafeZone,
    playHomeFinish,
    playWin,
    playNoMove,
    playUiClick
  };
})();
