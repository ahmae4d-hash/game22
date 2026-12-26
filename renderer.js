(function () {
  'use strict';

  const B = window.LudoBoard;

  class LudoRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = 1;
      this.size = 600;
      this.framePad = 14;
      this.boardPx = 572;
      this.cell = this.boardPx / 15;
      this.staticCache = null;
      this.cacheKey = '';
      this.time = 0;

      this.hoveredToken = null; // { playerIdx, tokenIdx }
      this.animations = []; // active token hop / knockback animations
      this.particles = []; // confetti & sparkles
      this.floatingTexts = []; // "+1 TURN!", "CAPTURE!", "SAFE!"
    }

    resize(cssSize) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const clamped = Math.max(260, Math.floor(cssSize));
      this.dpr = dpr;
      this.size = clamped;
      this.framePad = Math.max(10, Math.round(clamped * 0.024));
      this.boardPx = clamped - this.framePad * 2;
      this.cell = this.boardPx / 15;

      this.canvas.width = Math.round(clamped * dpr);
      this.canvas.height = Math.round(clamped * dpr);
      this.canvas.style.width = clamped + 'px';
      this.canvas.style.height = clamped + 'px';

      this.buildStaticBoard();
    }

    gridToPx(gx, gy) {
      return {
        x: this.framePad + gx * this.cell,
        y: this.framePad + gy * this.cell
      };
    }

    pxToGrid(px, py) {
      return {
        x: (px - this.framePad) / this.cell,
        y: (py - this.framePad) / this.cell
      };
    }

    buildStaticBoard() {
      const key = this.size + '_' + this.dpr;
      if (this.cacheKey === key && this.staticCache) return;
      this.cacheKey = key;

      const off = document.createElement('canvas');
      off.width = Math.round(this.size * this.dpr);
      off.height = Math.round(this.size * this.dpr);
      const ctx = off.getContext('2d');
      ctx.scale(this.dpr, this.dpr);

      const pad = this.framePad;
      const bp = this.boardPx;
      const c = this.cell;

      // Outer wooden board frame
      const outerR = Math.max(12, pad * 1.15);
      const woodGrad = ctx.createLinearGradient(0, 0, this.size, this.size);
      woodGrad.addColorStop(0, '#5B402D');
      woodGrad.addColorStop(0.5, '#4A3323');
      woodGrad.addColorStop(1, '#3B281B');
      this.roundRect(ctx, 0, 0, this.size, this.size, outerR);
      ctx.fillStyle = woodGrad;
      ctx.fill();

      // Subtle inner wood bevel highlight
      this.roundRect(ctx, 2, 2, this.size - 4, this.size - 4, outerR - 1);
      ctx.strokeStyle = 'rgba(255, 232, 200, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Matte ivory board surface
      const innerR = Math.max(6, pad * 0.55);
      ctx.save();
      this.roundRect(ctx, pad, pad, bp, bp, innerR);
      ctx.fillStyle = '#F7F3EB';
      ctx.fill();
      ctx.clip();

      // Draw all 52 track cells
      for (let i = 0; i < B.TRACK.length; i++) {
        const [col, row] = B.TRACK[i];
        const x = pad + col * c;
        const y = pad + row * c;

        let fill = '#FBF8F2';
        let startOwner = -1;
        for (let p = 0; p < 4; p++) {
          if (B.PLAYERS[p].startTrackIdx === i) {
            fill = B.PLAYERS[p].color;
            startOwner = p;
          }
        }
        if (B.STAR_TRACK_INDICES.has(i)) {
          fill = '#EFE9DD';
        }

        ctx.fillStyle = fill;
        ctx.fillRect(x, y, c, c);

        // Cell border
        ctx.strokeStyle = 'rgba(72, 58, 46, 0.18)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, c - 1, c - 1);

        // Start cell directional chevron + star ring
        if (startOwner >= 0) {
          const dir = B.PLAYERS[startOwner].startDir;
          this.drawChevron(ctx, x + c * 0.5, y + c * 0.5, c * 0.28, dir[0], dir[1], 'rgba(255,255,255,0.92)');
        } else if (B.STAR_TRACK_INDICES.has(i)) {
          this.drawStar(ctx, x + c * 0.5, y + c * 0.5, c * 0.31, c * 0.14, 5, '#B8A88F', '#8E7D64');
        }
      }

      // Draw 4 colored home stretches
      for (let p = 0; p < 4; p++) {
        const pl = B.PLAYERS[p];
        for (let i = 0; i < pl.homeStretch.length; i++) {
          const [col, row] = pl.homeStretch[i];
          const x = pad + col * c;
          const y = pad + row * c;
          ctx.fillStyle = pl.color;
          ctx.fillRect(x, y, c, c);
          // Subtle matte sheen
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x, y, c, c * 0.45);
          ctx.strokeStyle = 'rgba(255,255,255,0.32)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, c - 1, c - 1);
        }
      }

      // Draw 4 home bases (6x6 corners)
      for (let p = 0; p < 4; p++) {
        const pl = B.PLAYERS[p];
        const bx = pad + pl.baseRect.col * c;
        const by = pad + pl.baseRect.row * c;
        const bw = pl.baseRect.w * c;
        const bh = pl.baseRect.h * c;

        // Rich matte color base
        const grad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
        grad.addColorStop(0, pl.color);
        grad.addColorStop(1, pl.dark);
        ctx.fillStyle = grad;
        ctx.fillRect(bx, by, bw, bh);

        // Subtle border around 6x6 yard
        ctx.strokeStyle = 'rgba(0,0,0,0.14)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx + 0.75, by + 0.75, bw - 1.5, bh - 1.5);

        // Crisp rounded ivory inner tray
        const inset = c * 0.72;
        const trayX = bx + inset;
        const trayY = by + inset;
        const trayW = bw - inset * 2;
        const trayH = bh - inset * 2;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.18)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        this.roundRect(ctx, trayX, trayY, trayW, trayH, c * 0.55);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();
        ctx.restore();

        // 4 recessed token nests
        for (let s = 0; s < 4; s++) {
          const [sx, sy] = pl.baseSlots[s];
          const px = pad + sx * c;
          const py = pad + sy * c;
          const r = c * 0.56;

          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = pl.tint;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = pl.color;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px, py, r * 0.65, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.fill();
        }
      }

      // Draw central 4-triangle finish zone (3x3 at cols 6..8, rows 6..8)
      const cx = pad + 7.5 * c;
      const cy = pad + 7.5 * c;
      for (let p = 0; p < 4; p++) {
        const pl = B.PLAYERS[p];
        const tri = pl.finishTriangle;
        ctx.beginPath();
        ctx.moveTo(pad + tri[0][0] * c, pad + tri[0][1] * c);
        ctx.lineTo(pad + tri[1][0] * c, pad + tri[1][1] * c);
        ctx.lineTo(pad + tri[2][0] * c, pad + tri[2][1] * c);
        ctx.closePath();
        ctx.fillStyle = pl.color;
        ctx.fill();
        ctx.strokeStyle = '#FAF7F0';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Outer border of center finish square
      ctx.strokeStyle = 'rgba(55, 42, 32, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad + 6 * c, pad + 6 * c, 3 * c, 3 * c);

      // Subtle golden center medallion
      ctx.beginPath();
      ctx.arc(cx, cy, c * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();
      ctx.strokeStyle = '#D4A537';
      ctx.lineWidth = 2;
      ctx.stroke();
      this.drawStar(ctx, cx, cy, c * 0.26, c * 0.12, 5, '#EAB308', '#B78500');

      ctx.restore();
      this.staticCache = off;
    }

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    drawStar(ctx, cx, cy, outerR, innerR, points, fill, stroke) {
      ctx.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / points - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    drawChevron(ctx, cx, cy, size, dx, dy, color) {
      const angle = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-size * 0.45, -size * 0.72);
      ctx.lineTo(size * 0.55, 0);
      ctx.lineTo(-size * 0.45, size * 0.72);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, size * 0.34);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    startHopAnimation(playerIdx, tokenIdx, pathPoints, onStep, onDone) {
      this.animations.push({
        type: 'hop',
        playerIdx,
        tokenIdx,
        points: pathPoints,
        segIndex: 0,
        segProgress: 0,
        segDuration: 0.145,
        onStep,
        onDone
      });
    }

    startKnockbackAnimation(playerIdx, tokenIdx, fromGrid, toGrid, onDone) {
      this.animations.push({
        type: 'knockback',
        playerIdx,
        tokenIdx,
        from: fromGrid,
        to: toGrid,
        progress: 0,
        duration: 0.42,
        onDone
      });
    }

    spawnBurst(gx, gy, color, count, confetti) {
      const p = this.gridToPx(gx, gy);
      const palette = confetti
        ? ['#E53935', '#2E9E5B', '#EAB308', '#2575FC', '#FFFFFF', '#FF8A65']
        : [color, '#FFFFFF', '#FDE047'];

      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const speed = (confetti ? 95 : 55) + Math.random() * (confetti ? 190 : 105);
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - (confetti ? 75 : 25),
          size: confetti ? 4 + Math.random() * 5 : 3 + Math.random() * 3.5,
          color: palette[i % palette.length],
          life: 0,
          maxLife: confetti ? 1.1 + Math.random() * 0.8 : 0.45 + Math.random() * 0.3,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 11,
          confetti: !!confetti
        });
      }
    }

    spawnFloatingText(gx, gy, text, color) {
      const p = this.gridToPx(gx, gy);
      this.floatingTexts.push({
        x: p.x,
        y: p.y - this.cell * 0.4,
        text,
        color: color || '#FFFFFF',
        life: 0,
        maxLife: 1.05
      });
    }

    update(dt) {
      this.time += dt;

      // Update token animations
      for (let i = this.animations.length - 1; i >= 0; i--) {
        const a = this.animations[i];
        if (a.type === 'hop') {
          a.segProgress += dt / a.segDuration;
          while (a.segProgress >= 1 && a.segIndex < a.points.length - 1) {
            a.segProgress -= 1;
            a.segIndex++;
            if (a.onStep) a.onStep(a.segIndex);
          }
          if (a.segIndex >= a.points.length - 1) {
            this.animations.splice(i, 1);
            if (a.onDone) a.onDone();
          }
        } else if (a.type === 'knockback') {
          a.progress += dt / a.duration;
          if (a.progress >= 1) {
            this.animations.splice(i, 1);
            if (a.onDone) a.onDone();
          }
        }
      }

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        pt.vy += (pt.confetti ? 260 : 120) * dt;
        pt.vx *= 1 - 1.6 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vrot * dt;
      }

      // Update floating texts
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life += dt;
        ft.y -= 32 * dt;
        if (ft.life >= ft.maxLife) {
          this.floatingTexts.splice(i, 1);
        }
      }
    }

    getAnimatedTokenPose(playerIdx, tokenIdx) {
      for (let i = 0; i < this.animations.length; i++) {
        const a = this.animations[i];
        if (a.playerIdx === playerIdx && a.tokenIdx === tokenIdx) {
          if (a.type === 'hop') {
            const p0 = a.points[Math.min(a.segIndex, a.points.length - 1)];
            const p1 = a.points[Math.min(a.segIndex + 1, a.points.length - 1)];
            const t = Math.min(1, Math.max(0, a.segProgress));
            const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
            return {
              x: p0.x + (p1.x - p0.x) * ease,
              y: p0.y + (p1.y - p0.y) * ease,
              lift: Math.sin(t * Math.PI) * 0.55
            };
          }
          if (a.type === 'knockback') {
            const t = Math.min(1, a.progress);
            const ease = 1 - Math.pow(1 - t, 3);
            return {
              x: a.from.x + (a.to.x - a.from.x) * ease,
              y: a.from.y + (a.to.y - a.from.y) * ease,
              lift: Math.sin(t * Math.PI) * 1.1
            };
          }
        }
      }
      return null;
    }

    computeTokenRenderList(state) {
      // Group non-animating tokens by cell so stacked tokens spread cleanly
      const groups = new Map();
      const items = [];

      for (let p = 0; p < 4; p++) {
        const pl = state.players[p];
        if (!pl.active) continue;
        for (let t = 0; t < 4; t++) {
          const steps = pl.tokens[t];
          const anim = this.getAnimatedTokenPose(p, t);
          if (anim) {
            items.push({
              playerIdx: p,
              tokenIdx: t,
              steps,
              gx: anim.x,
              gy: anim.y,
              lift: anim.lift,
              scale: 1,
              animating: true
            });
          } else {
            const key = steps < 0 || steps >= B.FINISH_STEP
              ? 'solo_' + p + '_' + t
              : B.getCellKey(p, steps);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push({ playerIdx: p, tokenIdx: t, steps });
          }
        }
      }

      const offsets2 = [[-0.2, -0.06], [0.2, 0.08]];
      const offsets3 = [[0, -0.2], [-0.21, 0.16], [0.21, 0.16]];
      const offsets4 = [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]];

      groups.forEach((group) => {
        const count = group.length;
        const scale = count === 1 ? 1 : count === 2 ? 0.82 : 0.72;
        for (let i = 0; i < count; i++) {
          const entry = group[i];
          const base = B.getTokenGridCoords(entry.playerIdx, entry.tokenIdx, entry.steps);
          let ox = 0;
          let oy = 0;
          if (count === 2) {
            ox = offsets2[i][0];
            oy = offsets2[i][1];
          } else if (count === 3) {
            ox = offsets3[i][0];
            oy = offsets3[i][1];
          } else if (count >= 4) {
            const o = offsets4[i % 4];
            ox = o[0];
            oy = o[1];
          }
          items.push({
            playerIdx: entry.playerIdx,
            tokenIdx: entry.tokenIdx,
            steps: entry.steps,
            gx: base.x + ox,
            gy: base.y + oy,
            lift: 0,
            scale: entry.steps >= B.FINISH_STEP ? 0.72 : scale,
            animating: false
          });
        }
      });

      // Draw order: lower Y first, then animating/movable tokens on top
      const movableSet = new Set(
        state.phase === 'wait_move'
          ? state.validMoves.map((m) => state.turnIndex + '_' + m.tokenIdx)
          : []
      );

      items.sort((a, b) => {
        if (a.animating !== b.animating) return a.animating ? 1 : -1;
        const am = movableSet.has(a.playerIdx + '_' + a.tokenIdx);
        const bm = movableSet.has(b.playerIdx + '_' + b.tokenIdx);
        if (am !== bm) return am ? 1 : -1;
        return a.gy - b.gy;
      });

      return { items, movableSet };
    }

    render(state) {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.clearRect(0, 0, this.size, this.size);

      // 1. Baked static board
      if (this.staticCache) {
        ctx.drawImage(this.staticCache, 0, 0, this.size, this.size);
      }

      // 2. Active player glowing home-base highlight
      if (state.screen === 'playing') {
        const activePl = B.PLAYERS[state.turnIndex];
        const pulse = 0.55 + 0.45 * Math.sin(this.time * 4.2);
        const bx = this.framePad + activePl.baseRect.col * this.cell;
        const by = this.framePad + activePl.baseRect.row * this.cell;
        const bw = activePl.baseRect.w * this.cell;
        const bh = activePl.baseRect.h * this.cell;

        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.shadowColor = activePl.color;
        ctx.shadowBlur = 12 + pulse * 14;
        ctx.lineWidth = 3 + pulse * 2.5;
        ctx.globalAlpha = 0.55 + pulse * 0.4;
        ctx.strokeRect(bx + 2, by + 2, bw - 4, bh - 4);
        ctx.restore();
      }

      // 3. Destination ghost preview when hovering a movable token
      if (state.phase === 'wait_move' && this.hoveredToken) {
        const mv = state.validMoves.find(
          (m) =>
            this.hoveredToken.playerIdx === state.turnIndex &&
            m.tokenIdx === this.hoveredToken.tokenIdx
        );
        if (mv) {
          const dest = B.getTokenGridCoords(state.turnIndex, mv.tokenIdx, mv.toSteps);
          const dp = this.gridToPx(dest.x, dest.y);
          const activeColor = B.PLAYERS[state.turnIndex].color;
          const pRing = 0.5 + 0.5 * Math.sin(this.time * 6);
          ctx.save();
          ctx.beginPath();
          ctx.arc(dp.x, dp.y, this.cell * (0.34 + pRing * 0.08), 0, Math.PI * 2);
          ctx.fillStyle = B.PLAYERS[state.turnIndex].glow;
          ctx.globalAlpha = 0.35;
          ctx.fill();
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = activeColor;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 4. Tokens
      const { items, movableSet } = this.computeTokenRenderList(state);
      const canHumanPick =
        state.phase === 'wait_move' && !state.players[state.turnIndex].isAI;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const isMovable = canHumanPick && movableSet.has(it.playerIdx + '_' + it.tokenIdx);
        const isHovered =
          isMovable &&
          this.hoveredToken &&
          this.hoveredToken.playerIdx === it.playerIdx &&
          this.hoveredToken.tokenIdx === it.tokenIdx;

        this.drawToken(ctx, it, isMovable, isHovered);
      }

      // 5. Particles
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        if (pt.confetti) {
          ctx.fillRect(-pt.size * 0.6, -pt.size * 0.35, pt.size * 1.2, pt.size * 0.7);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, pt.size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Floating feedback callouts
      for (let i = 0; i < this.floatingTexts.length; i++) {
        const ft = this.floatingTexts[i];
        const t = ft.life / ft.maxLife;
        const alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 ' + Math.max(13, Math.round(this.cell * 0.44)) + 'px "LilitaOne", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(28, 22, 18, 0.85)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();
    }

    drawToken(ctx, item, isMovable, isHovered) {
      const pl = B.PLAYERS[item.playerIdx];
      const pos = this.gridToPx(item.gx, item.gy);
      const baseR = this.cell * 0.37 * item.scale;
      const bob = isMovable ? Math.sin(this.time * 6.5 + item.tokenIdx) * this.cell * 0.065 : 0;
      const liftPx = item.lift * this.cell * 0.85 + (isHovered ? this.cell * 0.08 : 0) + Math.max(0, bob);

      // Pulsing selection halo under movable tokens
      if (isMovable) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 6.5);
        ctx.save();
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, baseR * (1.28 + pulse * 0.28), 0, Math.PI * 2);
        ctx.strokeStyle = isHovered ? '#FFFFFF' : pl.color;
        ctx.lineWidth = isHovered ? 3 : 2.2;
        ctx.globalAlpha = 0.55 + pulse * 0.45;
        ctx.stroke();
        ctx.restore();
      }

      // Ground shadow
      const shadowScale = Math.max(0.55, 1 - liftPx / (this.cell * 2.2));
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(
        pos.x,
        pos.y + baseR * 0.22,
        baseR * 0.96 * shadowScale,
        baseR * 0.56 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(20, 14, 10, 0.32)';
      ctx.fill();
      ctx.restore();

      const ty = pos.y - liftPx;

      // Token outer pedestal ring (white ceramic rim)
      ctx.beginPath();
      ctx.arc(pos.x, ty, baseR, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = Math.max(1.4, baseR * 0.14);
      ctx.strokeStyle = pl.dark;
      ctx.stroke();

      // Colored matte dome
      const domeR = baseR * 0.78;
      const grad = ctx.createRadialGradient(
        pos.x - domeR * 0.3,
        ty - domeR * 0.32,
        domeR * 0.1,
        pos.x,
        ty,
        domeR
      );
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.24, pl.color);
      grad.addColorStop(1, pl.dark);

      ctx.beginPath();
      ctx.arc(pos.x, ty, domeR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Inner tactile cap ring
      ctx.beginPath();
      ctx.arc(pos.x, ty, domeR * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
    }

    hitTestToken(clientX, clientY, state) {
      if (state.phase !== 'wait_move' || state.players[state.turnIndex].isAI) return null;
      const rect = this.canvas.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * this.size;
      const py = ((clientY - rect.top) / rect.height) * this.size;

      const { items } = this.computeTokenRenderList(state);
      const validIds = new Set(state.validMoves.map((m) => m.tokenIdx));
      const hitRadius = Math.max(24, this.cell * 0.68);

      let best = null;
      let bestDist = Infinity;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.playerIdx !== state.turnIndex || !validIds.has(it.tokenIdx)) continue;
        const pos = this.gridToPx(it.gx, it.gy);
        const dist = Math.hypot(px - pos.x, py - pos.y);
        if (dist <= hitRadius && dist < bestDist) {
          bestDist = dist;
          best = { playerIdx: it.playerIdx, tokenIdx: it.tokenIdx };
        }
      }

      return best;
    }
  }

  window.LudoRenderer = LudoRenderer;
})();
