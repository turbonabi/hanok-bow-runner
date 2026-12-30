/* Core simulation engine - decoupled from DOM/Canvas so it can be ported anywhere */
(function (root) {
  'use strict';

  const HanokGame = (root.HanokGame = root.HanokGame || {});
  const CFG = HanokGame.CONFIG;
  const clamp = HanokGame.clamp;
  const lerp = HanokGame.lerp;

  class GameEngine {
    constructor(soundFX) {
      this.sfx = soundFX || null;
      this.viewWidth = 1280;
      this.viewHeight = CFG.WORLD_HEIGHT;

      this.mode = 'title'; // 'title' | 'playing' | 'gameover'
      this.bestScore = 0;
      try {
        this.bestScore = Number(localStorage.getItem('hanok_bow_best') || 0) || 0;
      } catch (_) {}

      this.reset();
    }

    setViewWidth(width) {
      this.viewWidth = clamp(width, CFG.MIN_VIEW_WIDTH, CFG.MAX_VIEW_WIDTH);
    }

    reset() {
      this.time = 0;
      this.runTime = 0;
      this.hitstop = 0;
      this.distance = 0;
      this.score = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.targetsHit = 0;
      this.arrowsShot = 0;
      this.shakeTime = 0;
      this.shakeMag = 0;

      this.cameraX = 0;
      this.scrollSpeed = CFG.BASE_RUN_SPEED;
      this.timeScale = 1.0;

      // Character state
      this.player = {
        x: 110,
        y: CFG.START_ROOF_Y,
        vx: CFG.BASE_RUN_SPEED,
        vy: 0,
        state: CFG.STATES.RUN,
        grounded: true,
        onRoof: true,
        groundSlope: 0,
        dashTimer: 0,
        coyoteTimer: 0,
        jumpBuffer: 0,
        animPhase: 0,
        facingAngle: 0,
        lean: 0,
        reachTimer: 0,
        reachStartX: 0,
        reachStartY: 0,
        reachTargetX: 0,
        reachTargetY: 0,
        ribbon: [],
        afterimages: []
      };

      // Initialize flowing headband/ribbon nodes
      for (let i = 0; i < 9; i++) {
        this.player.ribbon.push({ x: this.player.x - i * 8, y: this.player.y - 54 });
      }

      // Gauges
      this.dashGauge = 55; // Start partially charged so player can try dashing early
      this.slowMoGauge = 100; // Start ready to try slow-mo bow shot
      this.ink = CFG.INK_MAX;

      // Bow / aiming state
      this.aiming = false;
      this.aimWorldX = this.player.x + 260;
      this.aimWorldY = this.player.y - 120;
      this.aimAngle = -0.35;
      this.bowDraw = 0; // 0..1
      this.slowMoActive = false;

      // Drawing state
      this.isDrawing = false;
      this.activeStroke = null;
      this.strokes = [];
      this.nextStrokeId = 1;

      // Hanok roofs
      this.roofs = [];
      this._spawnRoof(CFG.START_ROOF_START_X, CFG.START_ROOF_END_X, CFG.START_ROOF_Y, true);
      this._nextRoofX = CFG.START_ROOF_END_X + 680;
      this._spawnNextRoofs();

      // Entities
      this.arrows = [];
      this.targets = [];
      this.obstacles = [];
      this.particles = [];
      this.floatingTexts = [];
      this.leaves = [];
      this._targetTimer = 1.6;
      this._obstacleTimer = CFG.OBSTACLE_GRACE_SEC;
      this.gameOverReason = '';

      // Pre-spawn a welcoming lantern target near the end of the starting roof
      this._spawnTarget(this.player.x + 560, CFG.START_ROOF_Y - 190, 'lantern');
      this._spawnTarget(this.player.x + 860, CFG.START_ROOF_Y - 230, 'target');

      // Ambient ginkgo leaves / petals
      for (let i = 0; i < 22; i++) {
        this.leaves.push({
          x: Math.random() * 1600,
          y: Math.random() * CFG.WORLD_HEIGHT,
          vx: -30 - Math.random() * 50,
          vy: 18 + Math.random() * 28,
          size: 3 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 3,
          color: Math.random() > 0.45 ? '#f2c15c' : '#e89b87'
        });
      }
    }

    start() {
      this.reset();
      this.mode = 'playing';
      if (this.sfx) this.sfx.unlock();
    }

    _spawnRoof(x1, x2, y, isStart) {
      this.roofs.push({
        id: this.nextStrokeId++,
        x1,
        x2,
        y,
        isStart: !!isStart,
        hasPavilion: !isStart && Math.random() > 0.45,
        lanternCount: isStart ? 3 : 2 + Math.floor(Math.random() * 2),
        points: [
          { x: x1, y },
          { x: x2, y }
        ],
        isRoof: true
      });
    }

    _spawnNextRoofs() {
      while (this._nextRoofX < this.cameraX + this.viewWidth + 900) {
        const width = 260 + Math.random() * 200;
        const y = clamp(
          340 + Math.sin(this._nextRoofX * 0.0021) * 90 + (Math.random() - 0.5) * 140,
          250,
          560
        );
        this._spawnRoof(this._nextRoofX, this._nextRoofX + width, y, false);
        const gap =
          CFG.NEXT_ROOF_MIN_GAP +
          Math.random() * (CFG.NEXT_ROOF_MAX_GAP - CFG.NEXT_ROOF_MIN_GAP);
        this._nextRoofX += width + gap;
      }
    }

    _spawnTarget(x, y, type) {
      const chosen = type || (Math.random() < 0.48 ? 'lantern' : Math.random() < 0.8 ? 'target' : 'kite');
      this.targets.push({
        x,
        y,
        baseY: y,
        type: chosen,
        radius: chosen === 'target' ? 28 : 26,
        bobPhase: Math.random() * Math.PI * 2,
        bobAmp: 12 + Math.random() * 18,
        hit: false,
        points: chosen === 'kite' ? 150 : chosen === 'target' ? 120 : 100
      });
    }

    _spawnObstacle() {
      const roll = Math.random();
      const rightEdge = this.cameraX + this.viewWidth;

      if (roll < 0.36) {
        // 1) Flying object (dark spirit crow patrolling right-to-left)
        const baseY = clamp(
          this.player.y - 45 + (Math.random() - 0.5) * 200,
          120,
          CFG.WORLD_HEIGHT - 160
        );
        this.obstacles.push({
          type: 'flying',
          x: rightEdge + 120,
          y: baseY,
          baseY,
          vx: -(CFG.FLYING_SPEED + Math.random() * 65),
          radius: 22,
          bobPhase: Math.random() * Math.PI * 2,
          bobAmp: 18 + Math.random() * 18,
          wingPhase: Math.random() * Math.PI * 2,
          destroyable: true,
          points: 160,
          hit: false
        });
      } else if (roll < 0.72) {
        // 2) Projectile (flaming arrow / cursed bolt with right-edge telegraph warning)
        const y = clamp(
          this.player.y - 36 + (Math.random() - 0.5) * 110,
          110,
          CFG.WORLD_HEIGHT - 120
        );
        this.obstacles.push({
          type: 'projectile',
          x: rightEdge + 40,
          y,
          vx: -(CFG.PROJECTILE_SPEED + Math.min(180, this.runTime * 2.2)),
          radius: 14,
          telegraph: CFG.PROJECTILE_TELEGRAPH_SEC,
          launched: false,
          destroyable: true,
          points: 180,
          hit: false
        });
      } else {
        // 3) Huge structural object (stone & timber fortress wall rising from bottom)
        const w = CFG.WALL_WIDTH + Math.floor(Math.random() * 20);
        const topY = clamp(
          this.player.y - (55 + Math.random() * 115),
          CFG.WALL_MIN_TOP_Y,
          CFG.WALL_MAX_TOP_Y
        );
        const x = rightEdge + 160;
        this.obstacles.push({
          type: 'wall',
          x,
          y: topY,
          w,
          h: CFG.WORLD_HEIGHT - topY + 60,
          points: [
            { x, y: topY },
            { x: x + w, y: topY }
          ],
          isRoof: false,
          destroyable: false,
          hit: false
        });
      }
    }

    // --- Input API ---

    startDraw(worldX, worldY) {
      if (this.mode !== 'playing') return;
      if (this.aiming) return;
      const costPerPx = this._getInkCostPerPx();
      const fixedLen = CFG.FIXED_PLATFORM_LENGTH;
      const cost = fixedLen * costPerPx;
      if (this.ink < cost) return;

      const sy = clamp(worldY, 70, CFG.WORLD_HEIGHT - 24);
      this.isDrawing = true;
      this.ink = Math.max(0, this.ink - cost);
      this.activeStroke = {
        id: this.nextStrokeId++,
        points: [
          { x: worldX, y: sy },
          { x: worldX + fixedLen, y: sy }
        ],
        anchorX: worldX,
        anchorY: sy,
        fixedLen,
        inkUsed: cost,
        costPerPx,
        isRoof: false,
        createdAt: this.time
      };
      this.strokes.push(this.activeStroke);
      this._trimOldStrokes();
      if (this.sfx) this.sfx.playBrush();
    }

    _getInkCostPerPx() {
      const steps = Math.floor(this.runTime / 10);
      return CFG.INK_COST_PER_PX + steps * CFG.INK_COST_RAMP_PER_10S;
    }

    moveDraw(worldX, worldY) {
      if (!this.isDrawing || !this.activeStroke || this.mode !== 'playing') return;
      const s = this.activeStroke;
      const cy = clamp(worldY, 70, CFG.WORLD_HEIGHT - 24);
      const dx = worldX - s.anchorX;
      const dy = cy - s.anchorY;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 4) return;

      // Keep platform at exact fixed length; dragging sets its angle/slope
      const ux = dx / d;
      const uy = dy / d;
      const ex = s.anchorX + ux * s.fixedLen;
      const ey = clamp(s.anchorY + uy * s.fixedLen, 70, CFG.WORLD_HEIGHT - 24);

      s.points[0].x = s.anchorX;
      s.points[0].y = s.anchorY;
      s.points[1].x = ex;
      s.points[1].y = ey;

      if (this.sfx && d >= CFG.MIN_SEG_LENGTH) this.sfx.playBrush();
    }

    endDraw() {
      if (!this.isDrawing) return;
      this.isDrawing = false;
      this.activeStroke = null;
    }

    cancelDraw() {
      if (!this.isDrawing) return;
      if (this.activeStroke) {
        // Refund ink for the uncommitted platform and remove it
        this.ink = Math.min(CFG.INK_MAX, this.ink + (this.activeStroke.inkUsed || 0));
        const idx = this.strokes.indexOf(this.activeStroke);
        if (idx !== -1) this.strokes.splice(idx, 1);
        this.activeStroke = null;
      }
      this.isDrawing = false;
    }

    triggerJumpOrDash() {
      // Jumps and dashes are now fully automatic based on the next platform.
      // Method kept as a no-op for API compatibility.
    }

    _executeAutoLeap(dx, targetY, useDash) {
      const p = this.player;
      const g = CFG.GRAVITY;

      // Exact apex-based ballistic arc so every jump clears the front lip and lands
      // right on the beginning edge of the next platform without overshooting.
      const isHigher = targetY < p.y;
      const clearance = isHigher
        ? 22
        : clamp(22 + dx * 0.12, 22, 58);

      const apexY = Math.min(p.y, targetY) - clearance;
      const hUp = Math.max(8, p.y - apexY);
      const hDown = Math.max(0, targetY - apexY);

      let neededVy = -Math.sqrt(2 * g * hUp);
      const tUp = Math.abs(neededVy) / g;
      const tDown = Math.sqrt((2 * hDown) / g);
      const totalFlightTime = Math.max(0.18, tUp + tDown);
      let neededVx = dx / totalFlightTime;

      // Enforce hard physical limits on jump height and horizontal speed/distance
      const maxJumpH = useDash ? CFG.AUTO_DASH_MAX_UP : CFG.AUTO_NORMAL_MAX_UP;
      const maxUpSpeed = Math.sqrt(2 * g * maxJumpH);
      const maxVx = useDash
        ? this.scrollSpeed + CFG.DASH_SPEED_BOOST
        : this.scrollSpeed + 120;
      const minVx = this.scrollSpeed * 0.55;

      neededVy = clamp(neededVy, -maxUpSpeed, -180);
      neededVx = clamp(neededVx, minVx, maxVx);

      if (useDash) {
        const distFactor = clamp(dx / CFG.AUTO_DASH_MAX_DX, 0.55, 1.0);
        const spent = Math.min(
          this.dashGauge,
          Math.max(CFG.DASH_MIN_COST, CFG.DASH_MAX_CHARGE_USE * distFactor)
        );
        this.dashGauge = Math.max(0, this.dashGauge - spent);
        p.dashTimer = CFG.DASH_DURATION;
        p.state = CFG.STATES.DASH;
        this._spawnBurst(p.x - 6, p.y - 24, '#6de0c6', 12, 175);
        if (this.sfx) this.sfx.playJump(true);
      } else {
        p.state = CFG.STATES.AIR;
        this._spawnBurst(p.x, p.y - 4, '#f0e6d2', 6, 95);
        if (this.sfx) this.sfx.playJump(false);
      }

      p.vx = neededVx;
      p.vy = neededVy;
      p.grounded = false;
      p.onRoof = false;
      p.coyoteTimer = 0;
    }

    _hasFlushContinuation(strokeEndX, feetY, currentStroke) {
      const check = (items) => {
        for (let i = 0; i < items.length; i++) {
          const s = items[i];
          if (currentStroke && s === currentStroke) continue;
          const pts = s.points;
          if (!pts || pts.length < 2) continue;
          for (let j = 0; j < pts.length - 1; j++) {
            let a = pts[j];
            let b = pts[j + 1];
            if (b.x < a.x) {
              const tmp = a;
              a = b;
              b = tmp;
            }
            if (b.x <= strokeEndX + 4) continue;
            if (a.x > strokeEndX + 36) continue;
            const segW = Math.max(1, b.x - a.x);
            const t = clamp((Math.max(a.x, strokeEndX) - a.x) / segW, 0, 1);
            const yAtEdge = a.y + (b.y - a.y) * t;
            const dy = feetY - yAtEdge;
            if (dy >= -CFG.STEP_DOWN_TOLERANCE && dy <= CFG.STEP_UP_TOLERANCE) {
              return true;
            }
          }
        }
        return false;
      };

      if (check(this.strokes)) return true;
      if (check(this.obstacles.filter((o) => o.type === 'wall'))) return true;
      return false;
    }

    _getStrokeEndX(stroke) {
      if (!stroke || !stroke.points || stroke.points.length === 0) return -Infinity;
      let maxX = -Infinity;
      for (let i = 0; i < stroke.points.length; i++) {
        if (stroke.points[i].x > maxX) maxX = stroke.points[i].x;
      }
      return maxX;
    }

    _findNextPlatformTarget(x, feetY, currentSurface) {
      let best = null;
      let bestScore = Infinity;
      let tooFarBest = null;
      let tooFarScore = Infinity;

      const currentStroke = currentSurface ? currentSurface.stroke : null;
      const strokeEndX = currentStroke ? this._getStrokeEndX(currentStroke) : x;
      const canDash = this.dashGauge >= CFG.DASH_MIN_COST;
      const maxDx = canDash ? CFG.AUTO_DASH_MAX_DX : CFG.AUTO_NORMAL_MAX_DX;
      const maxUp = canDash ? CFG.AUTO_DASH_MAX_UP : CFG.AUTO_NORMAL_MAX_UP;
      const sightMaxDx = CFG.AUTO_DASH_MAX_DX + 520;
      const sightMaxUp = 380;
      const sightMaxDown = 360;

      const scan = (items) => {
        for (let i = 0; i < items.length; i++) {
          const s = items[i];
          // Never treat segments of the SAME continuous platform/roof we are running on as a jump target
          if (currentStroke && s === currentStroke) continue;
          const pts = s.points;
          if (!pts || pts.length < 2) continue;

          for (let j = 0; j < pts.length - 1; j++) {
            let a = pts[j];
            let b = pts[j + 1];
            if (b.x < a.x) {
              const tmp = a;
              a = b;
              b = tmp;
            }
            if (b.x <= x + 16) continue;
            if (currentSurface && a === currentSurface.segA && b === currentSurface.segB) continue;

            // Aim precisely at the beginning (leading edge) of the next platform so we never overshoot
            let targetX;
            if (a.x > x + 12) {
              targetX = Math.min(b.x, a.x + 6);
            } else {
              // Overlapping horizontally — only consider if significantly above (higher platform to leap up to)
              targetX = Math.min(b.x, x + 56);
            }

            const segW = Math.max(1, b.x - a.x);
            const t = clamp((targetX - a.x) / segW, 0, 1);
            const targetY = a.y + (b.y - a.y) * t;
            const dx = targetX - x;
            const upAmount = feetY - targetY; // positive = target is higher
            const downAmount = targetY - feetY;

            // Skip platforms that are right beneath our feet (handled by step-down/normal run)
            if (a.x <= x + 12 && upAmount < 38) continue;

            // Skip if it's basically flush continuation right after the current platform's true end
            if (Math.abs(a.x - strokeEndX) < 32 && Math.abs(targetY - feetY) < CFG.STEP_UP_TOLERANCE) {
              continue;
            }

            if (dx < 18) continue;

            // Track too-far upcoming platforms so the archer still attempts a dash-jump toward them at the edge
            if (dx <= sightMaxDx && upAmount <= sightMaxUp && downAmount <= sightMaxDown) {
              const farScore = dx + Math.abs(upAmount) * 0.4;
              if (farScore < tooFarScore) {
                tooFarScore = farScore;
                tooFarBest = { x: targetX, y: targetY, dx, upAmount, needsDash: true, tooFar: true };
              }
            }

            if (dx > maxDx || upAmount > maxUp || downAmount > CFG.AUTO_MAX_DOWN) continue;

            // Need dash if gap or climb exceeds normal jump reach
            const needsDash = dx > CFG.AUTO_NORMAL_MAX_DX || upAmount > CFG.AUTO_NORMAL_MAX_UP || (dx > 180 && upAmount > 70);
            if (needsDash && !canDash) continue;

            const score = dx + Math.abs(upAmount) * 0.55 + (needsDash ? 40 : 0);
            if (score < bestScore) {
              bestScore = score;
              best = { x: targetX, y: targetY, dx, upAmount, needsDash, tooFar: false };
            }
          }
        }
      };

      // When running on a roof, do not auto-jump/dash directly to another roof;
      // require a user-drawn platform (or wall) to leap to.
      if (!currentSurface || !currentSurface.isRoof) {
        scan(this.roofs);
      }
      scan(this.strokes);
      scan(this.obstacles.filter((o) => o.type === 'wall'));
      return best || tooFarBest;
    }

    startAim(worldX, worldY) {
      if (this.mode !== 'playing') return;
      this.endDraw();
      this.aiming = true;
      this.bowDraw = 0.08;
      if (typeof worldX === 'number' && typeof worldY === 'number') {
        this.updateAim(worldX, worldY);
      }
      if (this.sfx) this.sfx.playBowDraw();
    }

    updateAim(worldX, worldY) {
      this.aimWorldX = worldX;
      this.aimWorldY = worldY;
      const bowX = this.player.x + 8;
      const bowY = this.player.y - 44;
      const dx = worldX - bowX;
      const dy = worldY - bowY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        this.aimAngle = Math.atan2(dy, dx);
      }
    }

    updateAimPull(pullDx, pullDy) {
      // Dragging LEFT draws the bow forward (right); vertical drag directly matches aim up/down
      const dist = Math.hypot(pullDx, pullDy);
      if (dist > 4) {
        this.aimAngle = Math.atan2(pullDy, -pullDx);
        this.bowDraw = clamp(dist / 135, 0.2, 1.0);
      }
    }

    releaseAim() {
      if (!this.aiming) return;
      const power = clamp(this.bowDraw, 0.2, 1.0);
      this.aiming = false;
      this.slowMoActive = false;

      if (this.mode === 'playing') {
        this._fireArrow(this.aimAngle, power);
      }
      this.bowDraw = 0;
    }

    cancelAim() {
      this.aiming = false;
      this.slowMoActive = false;
      this.bowDraw = 0;
    }

    _fireArrow(angle, power) {
      const bowX = this.player.x + 12;
      const bowY = this.player.y - 44;
      const speed = lerp(CFG.ARROW_MIN_SPEED, CFG.ARROW_MAX_SPEED, power);
      this.arrows.push({
        x: bowX + Math.cos(angle) * 20,
        y: bowY + Math.sin(angle) * 20,
        vx: Math.cos(angle) * speed + this.player.vx * 0.25,
        vy: Math.sin(angle) * speed,
        trail: [],
        life: 2.2
      });
      this.arrowsShot++;
      this._spawnBurst(bowX + Math.cos(angle) * 18, bowY + Math.sin(angle) * 18, '#f6d27a', 6, 90);
      if (this.sfx) this.sfx.playBowRelease(power);
    }

    _trimOldStrokes() {
      let totalPts = 0;
      for (let i = this.strokes.length - 1; i >= 0; i--) {
        totalPts += this.strokes[i].points.length;
        if (totalPts > CFG.MAX_PLATFORM_POINTS && this.strokes[i] !== this.activeStroke) {
          this.strokes.splice(0, i + 1);
          break;
        }
      }
    }

    _spawnBurst(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (0.3 + Math.random() * 0.7) * speed;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 40,
          size: 2.5 + Math.random() * 4.5,
          color,
          life: 0.35 + Math.random() * 0.4,
          maxLife: 0.75
        });
      }
    }

    _spawnFloatingText(x, y, text, color) {
      this.floatingTexts.push({
        x,
        y,
        text,
        color: color || '#ffe28a',
        life: 0.95,
        maxLife: 0.95
      });
    }

    // --- Main Update Loop ---

    update(rawDt) {
      const clampedDt = Math.min(rawDt, 0.05);

      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - clampedDt);
        return;
      }

      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - clampedDt);
      }

      // Update ambient leaves even on title/gameover
      for (let i = 0; i < this.leaves.length; i++) {
        const l = this.leaves[i];
        l.x += (l.vx - (this.mode === 'playing' ? this.scrollSpeed * 0.16 * this.timeScale : 16)) * clampedDt;
        l.y += l.vy * clampedDt;
        l.rot += l.vrot * clampedDt;
        if (l.x < -30) {
          l.x = this.viewWidth + 30 + Math.random() * 120;
          l.y = Math.random() * (CFG.WORLD_HEIGHT * 0.75);
        }
        if (l.y > CFG.WORLD_HEIGHT + 20) {
          l.y = -20;
          l.x = Math.random() * (this.viewWidth + 200);
        }
      }

      if (this.mode === 'title') {
        // Gentle idle running preview on the Hanok roof!
        this.time += clampedDt;
        this.player.animPhase += clampedDt * 9;
        this._updateRibbon(clampedDt);
        return;
      }

      if (this.mode === 'gameover') {
        this._updateParticles(clampedDt);
        this._updateFloatingTexts(clampedDt);
        return;
      }

      // Slow-motion handling while aiming the 국궁 bow
      if (this.aiming) {
        if (
          this.slowMoActive ||
          this.slowMoGauge >= CFG.SLOW_MO_MIN_ACTIVATE
        ) {
          this.slowMoActive = this.slowMoGauge > 0.5;
        }
        if (this.slowMoActive) {
          this.slowMoGauge = Math.max(0, this.slowMoGauge - CFG.SLOW_MO_DRAIN_RATE * clampedDt);
          if (this.slowMoGauge <= 0) {
            this.slowMoActive = false;
          }
        }
        // Bow draws steadily even during slow motion so aiming feels crisp
        this.bowDraw = Math.min(1, this.bowDraw + clampedDt / CFG.BOW_DRAW_TIME);
      } else {
        this.slowMoActive = false;
      }

      const targetScale = this.slowMoActive ? CFG.SLOW_MO_SCALE : 1.0;
      this.timeScale = lerp(this.timeScale, targetScale, Math.min(1, clampedDt * 14));
      const dt = clampedDt * this.timeScale;
      this.time += dt;
      this.runTime += clampedDt;

      // Speed progression
      this.scrollSpeed = Math.min(
        CFG.MAX_RUN_SPEED,
        CFG.BASE_RUN_SPEED + (this.distance / 42) * CFG.SPEED_RAMP_PER_SEC
      );

      // Ink refills by hitting targets (higher combo = more ink!)

      // Combo decay
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.combo = 0;
      }

      this._updatePlayer(dt);
      this._updateCamera(dt);
      this._updateArrows(dt);
      this._updateTargets(dt);
      this._updateObstacles(dt);
      this._updateParticles(dt);
      this._updateFloatingTexts(dt);
      this._updateRibbon(dt);

      // Distance & score
      this.distance = Math.max(this.distance, (this.player.x - 110) / 14);
      this.score = Math.max(this.score, Math.floor(this.distance * 10 + this._bonusScore()));

      // Spawn new Hanok roofs & prune old ones
      this._spawnNextRoofs();
      this.roofs = this.roofs.filter((r) => r.x2 > this.cameraX - 240);
      this.strokes = this.strokes.filter((s) => {
        if (s === this.activeStroke) return true;
        const maxX = s.points.reduce((m, p) => (p.x > m ? p.x : m), -Infinity);
        return maxX > this.cameraX - 200;
      });

      // Spawn periodic targets ahead
      this._targetTimer -= dt;
      if (this._targetTimer <= 0) {
        const tx = this.cameraX + this.viewWidth + 140 + Math.random() * 220;
        const ty = 130 + Math.random() * 280;
        this._spawnTarget(tx, ty);
        this._targetTimer =
          CFG.TARGET_SPAWN_MIN +
          Math.random() * (CFG.TARGET_SPAWN_MAX - CFG.TARGET_SPAWN_MIN);
      }

      // Spawn periodic obstacles (difficulty ramps gently with runTime)
      this._obstacleTimer -= dt;
      if (this._obstacleTimer <= 0) {
        this._spawnObstacle();
        const ramp = Math.min(1.3, this.runTime / 60);
        const minT = Math.max(1.15, CFG.OBSTACLE_SPAWN_MIN - ramp * 0.7);
        const maxT = Math.max(1.9, CFG.OBSTACLE_SPAWN_MAX - ramp * 1.1);
        this._obstacleTimer = minT + Math.random() * (maxT - minT);
      }

      // Game Over when falling below bottom of screen
      if (this.player.y > CFG.WORLD_HEIGHT + 85) {
        this._triggerGameOver('Fell into the dusk mist');
      }
    }

    _bonusScore() {
      return this._hitScore || 0;
    }

    _triggerGameOver(reason) {
      this.mode = 'gameover';
      this.gameOverReason = reason || 'Fell into the dusk mist';
      this.aiming = false;
      this.slowMoActive = false;
      this.endDraw();
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        try {
          localStorage.setItem('hanok_bow_best', String(this.bestScore));
        } catch (_) {}
      }
      if (this.sfx) this.sfx.playGameOver();
    }

    // Collect all walkable segments near playerX
    _getSurfaceAt(x, feetY, prevFeetY, allowStepDown, allowStepUp) {
      let best = null;
      let bestDist = Infinity;

      const checkList = (items) => {
        for (let i = 0; i < items.length; i++) {
          const s = items[i];
          const pts = s.points;
          if (!pts || pts.length < 2) continue;

          for (let j = 0; j < pts.length - 1; j++) {
            let a = pts[j];
            let b = pts[j + 1];
            if (b.x < a.x) {
              const tmp = a;
              a = b;
              b = tmp;
            }
            const segW = b.x - a.x;
            if (segW < 2) continue;
            if (x < a.x - 6 || x > b.x + 6) continue;

            const t = clamp((x - a.x) / segW, 0, 1);
            const sy = a.y + (b.y - a.y) * t;
            const slope = (b.y - a.y) / segW;

            // Skip absurdly inverted overhangs
            if (slope < CFG.MAX_CLIMB_SLOPE) continue;

            const crossed = prevFeetY <= sy + 12 && feetY >= sy - 4;
            const near =
              feetY >= sy - allowStepUp && feetY <= sy + allowStepDown;

            if (crossed || near) {
              const distY = Math.abs(sy - feetY);
              if (distY < bestDist) {
                bestDist = distY;
                best = {
                  y: sy,
                  slope,
                  isRoof: !!s.isRoof,
                  stroke: s,
                  segA: a,
                  segB: b
                };
              }
            }
          }
        }
      };

      checkList(this.roofs);
      checkList(this.strokes);
      checkList(this.obstacles.filter((o) => o.type === 'wall'));
      return best;
    }

    _findLedgeToReach(x, feetY) {
      let best = null;
      let bestScore = Infinity;

      const scan = (items) => {
        for (let i = 0; i < items.length; i++) {
          const s = items[i];
          const pts = s.points;
          if (!pts || pts.length < 2) continue;

          // Check leading endpoint(s) of the stroke/roof
          const p0 = pts[0];
          const pLast = pts[pts.length - 1];
          const lead = p0.x <= pLast.x ? p0 : pLast;
          const dx = lead.x - x;
          const dy = feetY - lead.y; // positive means ledge is above feet

          if (
            dx >= 4 &&
            dx <= CFG.LEDGE_REACH_X &&
            dy > 14 &&
            dy <= CFG.LEDGE_REACH_Y_TOP
          ) {
            const sc = dx + Math.abs(dy) * 0.6;
            if (sc < bestScore) {
              bestScore = sc;
              best = { x: lead.x + 8, y: lead.y, isRoof: !!s.isRoof };
            }
          }
        }
      };

      scan(this.roofs);
      scan(this.strokes);
      return best;
    }

    _updatePlayer(dt) {
      const p = this.player;
      const STATES = CFG.STATES;

      // Handle jump/dash buffer
      if (p.jumpBuffer > 0) p.jumpBuffer -= dt;
      if (p.coyoteTimer > 0) p.coyoteTimer -= dt;

      // If currently reaching/mantling onto a ledge (smooth pull-up, no bounce/taunt)
      if (p.state === STATES.REACH) {
        p.reachTimer += dt;
        const u = clamp(p.reachTimer / CFG.LEDGE_MANTLE_TIME, 0, 1);
        const ease = 1 - Math.pow(1 - u, 3);
        p.x = lerp(p.reachStartX, p.reachTargetX, ease);
        p.y = lerp(p.reachStartY, p.reachTargetY, ease);
        p.animPhase += dt * 14;
        if (u >= 1) {
          p.grounded = true;
          p.state = STATES.RUN;
          p.vx = this.scrollSpeed;
          p.vy = 0;
          p.coyoteTimer = 0.08;
        }
        return;
      }

      // Decay dash timer
      if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        // Record afterimages
        if (Math.random() < 0.7) {
          p.afterimages.push({
            x: p.x,
            y: p.y,
            lean: p.lean,
            animPhase: p.animPhase,
            life: 0.22
          });
        }
      }

      // Horizontal velocity target
      if (p.grounded) {
        if (p.state === STATES.STOP) {
          p.vx = 0;
        } else {
          let targetVx = this.scrollSpeed;
          if (p.state === STATES.SLIDE) {
            targetVx = this.scrollSpeed * (1.28 + clamp(p.groundSlope, 0, 1.2) * 0.45);
          } else if (p.state === STATES.CLIMB) {
            targetVx = this.scrollSpeed * clamp(0.92 + p.groundSlope * 0.28, 0.42, 0.85);
          }
          p.vx = lerp(p.vx, targetVx, Math.min(1, dt * 8));
        }
      } else {
        // Preserve the ballistic jump velocity while airborne so exact edge landings stay accurate
        if (p.dashTimer > 0) {
          p.vx = lerp(p.vx, Math.min(p.vx, this.scrollSpeed + CFG.DASH_SPEED_BOOST), Math.min(1, dt * 1.2));
        }
      }

      const prevY = p.y;
      p.x += p.vx * dt;

      // If the character would drift past the left edge of the screen, push them to the edge
      const screenLeftEdge = this.cameraX + 20;
      if (p.x < screenLeftEdge) {
        p.x = screenLeftEdge;
      }

      if (!p.grounded) {
        p.vy = Math.min(CFG.FALL_TERMINAL_VEL, p.vy + CFG.GRAVITY * dt);
        p.y += p.vy * dt;
      }

      // Surface collision (foot placement, run, slide, climb, step-down)
      const stepDown = p.grounded ? CFG.STEP_DOWN_TOLERANCE : 10;
      const stepUp = p.grounded ? CFG.STEP_UP_TOLERANCE : 8;
      const surface = this._getSurfaceAt(p.x, p.y, prevY, stepDown, stepUp);

      if (surface && (p.vy >= -40 || p.grounded)) {
        p.y = surface.y;
        p.vy = 0;
        const wasAir = !p.grounded;
        p.grounded = true;
        p.onRoof = surface.isRoof;
        p.groundSlope = surface.slope;
        p.coyoteTimer = 0.1;
        p.dashTimer = 0;

        if (surface.slope > CFG.SLIDE_SLOPE_DOWN) {
          p.state = STATES.SLIDE;
          if (Math.random() < 0.35) {
            this._spawnBurst(p.x - 10, p.y - 2, '#f2dec0', 1, 55);
          }
        } else if (surface.slope < CFG.CLIMB_SLOPE_UP) {
          p.state = STATES.CLIMB;
        } else {
          p.state = STATES.RUN;
        }

        if (wasAir) {
          this._spawnBurst(p.x, p.y - 2, surface.isRoof ? '#9eb2c0' : '#f2c15c', 6, 80);
          if (this.sfx) this.sfx.playStep(surface.isRoof);
        } else if (p.state === STATES.RUN && Math.sin(p.animPhase) > 0.92 && this.sfx) {
          this.sfx.playStep(surface.isRoof);
        }

        // Automatic jump / dash planner & stop-at-edge behavior:
        const strokeEndX = this._getStrokeEndX(surface.stroke);
        const distToEdge = strokeEndX - p.x;
        const nearEdge = distToEdge <= CFG.AUTO_JUMP_EDGE_LOOKAHEAD;
        const nextTarget = this._findNextPlatformTarget(p.x, p.y, surface);

        if (nextTarget && !nextTarget.tooFar) {
          const shouldLeapToHigher =
            nextTarget.upAmount > 38 &&
            nextTarget.dx >= 18 &&
            nextTarget.dx <= 165;

          if (nearEdge || shouldLeapToHigher) {
            // If it's a tiny step down right ahead, just run off and step down smoothly
            const isSmallStepDown =
              nextTarget.dx < 34 &&
              nextTarget.upAmount < 0 &&
              Math.abs(nextTarget.upAmount) <= CFG.STEP_DOWN_TOLERANCE;
            if (!isSmallStepDown) {
              const tryDash = nextTarget.needsDash && this.dashGauge >= CFG.DASH_MIN_COST;
              this._executeAutoLeap(nextTarget.dx, nextTarget.y, tryDash);
              return;
            }
          }
        } else if (distToEdge <= 14) {
          // If a new platform connects flush right at/past the edge, keep running onto it!
          if (this._hasFlushContinuation(strokeEndX, p.y, surface.stroke)) {
            p.state = STATES.RUN;
            if (p.vx < this.scrollSpeed * 0.6) {
              p.vx = this.scrollSpeed * 0.85;
            }
          } else if (screenLeftEdge > strokeEndX - 2) {
            // Scrolling screen pushed us off the edge
            p.x = screenLeftEdge;
            p.grounded = false;
            p.vy = 20;
            p.state = STATES.FALL;
            p.coyoteTimer = 0;
          } else {
            // No reachable user-drawn platform (or next roof/platform is too far):
            // Stop running at the edge until one is drawn or the scrolling screen pushes us off!
            p.x = Math.max(screenLeftEdge, Math.min(p.x, strokeEndX - 6));
            p.vx = 0;
            p.state = STATES.STOP;
          }
        }

        // Core mechanic: Dash gauge fills up WHILE actively running on a platform!
        if (p.state !== STATES.STOP) {
          this.dashGauge = Math.min(100, this.dashGauge + CFG.DASH_FILL_RATE * dt);
        }
      } else {
        // Not grounded
        if (p.grounded) {
          p.grounded = false;
          p.coyoteTimer = 0.11;
        }

        // Check ledge reach / grab!
        if (p.vy > -180 && p.vy < 460) {
          const ledge = this._findLedgeToReach(p.x, p.y);
          if (ledge) {
            p.state = STATES.REACH;
            p.reachTimer = 0;
            p.reachStartX = p.x;
            p.reachStartY = p.y;
            p.reachTargetX = ledge.x;
            p.reachTargetY = ledge.y;
            p.vy = 0;
            this._spawnBurst(ledge.x - 10, ledge.y, '#ffe28a', 7, 85);
            if (this.sfx) this.sfx.playLedgeGrab();
            return;
          }
        }

        p.state = p.dashTimer > 0 ? STATES.DASH : p.vy > 320 ? STATES.FALL : STATES.AIR;

        // Core mechanic: Slow-motion gauge fills up WHILE in the air!
        if (!this.slowMoActive) {
          this.slowMoGauge = Math.min(100, this.slowMoGauge + CFG.SLOW_MO_FILL_RATE * dt);
        }
      }

      // Animation phase & body lean
      if (p.state === STATES.RUN) {
        p.animPhase += dt * (p.vx * 0.044);
        p.lean = lerp(p.lean, 0.22 + clamp(p.groundSlope, -0.4, 0.4) * 0.45, dt * 10);
      } else if (p.state === STATES.STOP) {
        p.lean = lerp(p.lean, 0.08, dt * 10);
      } else if (p.state === STATES.SLIDE) {
        p.animPhase += dt * 4;
        p.lean = lerp(p.lean, -0.42, dt * 10);
      } else if (p.state === STATES.CLIMB) {
        p.animPhase += dt * 14;
        p.lean = lerp(p.lean, 0.58, dt * 10);
      } else if (p.state === STATES.DASH) {
        p.animPhase += dt * 18;
        p.lean = lerp(p.lean, 0.5, dt * 12);
      } else {
        p.animPhase += dt * 5;
        p.lean = lerp(p.lean, clamp(p.vy * 0.0005, -0.18, 0.28), dt * 6);
      }

      // Update afterimages
      for (let i = p.afterimages.length - 1; i >= 0; i--) {
        p.afterimages[i].life -= dt;
        if (p.afterimages[i].life <= 0) p.afterimages.splice(i, 1);
      }
    }

    _updateCamera(dt) {
      // Keep scrolling right-to-left continuously even when the character stops at an edge,
      // and catch up smoothly if the runner pulls ahead.
      this.cameraX += this.scrollSpeed * dt;
      const targetCamX = this.player.x - this.viewWidth * 0.27;
      if (targetCamX > this.cameraX) {
        this.cameraX = lerp(this.cameraX, targetCamX, Math.min(1, dt * 9.5));
      }
    }

    _updateArrows(dt) {
      for (let i = this.arrows.length - 1; i >= 0; i--) {
        const a = this.arrows[i];
        a.life -= dt;
        a.vy += CFG.ARROW_GRAVITY * dt;
        const prevX = a.x;
        const prevY = a.y;
        a.x += a.vx * dt;
        a.y += a.vy * dt;

        a.trail.push({ x: a.x, y: a.y });
        if (a.trail.length > 10) a.trail.shift();

        // Check collision with targets
        let hit = false;
        for (let j = this.targets.length - 1; j >= 0; j--) {
          const t = this.targets[j];
          if (t.hit) continue;
          const dx = a.x - t.x;
          const dy = a.y - t.y;
          // Also check midpoint for fast arrows
          const mx = (prevX + a.x) * 0.5 - t.x;
          const my = (prevY + a.y) * 0.5 - t.y;
          const hitR = t.radius + 10;
          if (dx * dx + dy * dy <= hitR * hitR || mx * mx + my * my <= hitR * hitR) {
            t.hit = true;
            hit = true;
            this.targetsHit++;
            this.combo++;
            this.comboTimer = 5.0;
            const gained = t.points * Math.min(this.combo, 5);
            this._hitScore = (this._hitScore || 0) + gained;
            this.dashGauge = Math.min(100, this.dashGauge + 22);
            const inkGain = Math.min(
              CFG.INK_HIT_MAX_PER_TARGET,
              CFG.INK_HIT_BASE + (this.combo - 1) * CFG.INK_HIT_COMBO_BONUS
            );
            this.ink = Math.min(CFG.INK_MAX, this.ink + inkGain);
            this.hitstop = 0.045;
            this.shakeTime = 0.14;
            this.shakeMag = 6;

            const burstCol =
              t.type === 'lantern' ? '#ff9d52' : t.type === 'kite' ? '#7ce2d4' : '#f45d48';
            this._spawnBurst(t.x, t.y, burstCol, 18, 220);
            this._spawnBurst(t.x, t.y, '#fff0c2', 8, 130);
            this._spawnFloatingText(
              t.x,
              t.y - 16,
              `+${gained}${this.combo > 1 ? ` x${Math.min(this.combo, 5)}` : ''}`,
              '#ffe48f'
            );
            this._spawnFloatingText(
              t.x,
              t.y + 10,
              `+${inkGain} INK`,
              '#fae096'
            );
            if (this.sfx) this.sfx.playHit(this.combo);
            break;
          }
        }

        // Check collision with obstacles (destroy flying/projectile threats, spark off walls)
        if (!hit) {
          for (let j = this.obstacles.length - 1; j >= 0; j--) {
            const o = this.obstacles[j];
            if (o.hit) continue;

            if (o.type === 'wall') {
              if (a.x >= o.x - 4 && a.x <= o.x + o.w && a.y >= o.y && a.y <= o.y + o.h) {
                hit = true;
                this._spawnBurst(a.x, a.y, '#d6cbb8', 8, 120);
                break;
              }
              continue;
            }

            if (o.type === 'projectile' && !o.launched) continue;

            const dx = a.x - o.x;
            const dy = a.y - o.y;
            const mx = (prevX + a.x) * 0.5 - o.x;
            const my = (prevY + a.y) * 0.5 - o.y;
            const hitR = o.radius + 12;
            if (dx * dx + dy * dy <= hitR * hitR || mx * mx + my * my <= hitR * hitR) {
              o.hit = true;
              hit = true;
              this.targetsHit++;
              this.combo++;
              this.comboTimer = 5.0;
              const gained = o.points * Math.min(this.combo, 5);
              this._hitScore = (this._hitScore || 0) + gained;
              this.dashGauge = Math.min(100, this.dashGauge + 20);
              const inkGain = Math.min(
                CFG.INK_HIT_MAX_PER_TARGET,
                CFG.INK_HIT_BASE + (this.combo - 1) * CFG.INK_HIT_COMBO_BONUS
              );
              this.ink = Math.min(CFG.INK_MAX, this.ink + inkGain);
              this.hitstop = 0.04;
              this.shakeTime = 0.14;
              this.shakeMag = 6;

              this._spawnBurst(o.x, o.y, '#ff6d4f', 16, 210);
              this._spawnBurst(o.x, o.y, '#ffe599', 6, 120);
              this._spawnFloatingText(o.x, o.y - 16, `+${gained}`, '#ffb899');
              this._spawnFloatingText(o.x, o.y + 10, `+${inkGain} INK`, '#fae096');
              if (this.sfx) this.sfx.playHit(this.combo);
              break;
            }
          }
        }

        if (hit || a.life <= 0 || a.y > CFG.WORLD_HEIGHT + 80 || a.x > this.cameraX + this.viewWidth + 320) {
          this.arrows.splice(i, 1);
        }
      }
    }

    _updateTargets(dt) {
      for (let i = this.targets.length - 1; i >= 0; i--) {
        const t = this.targets[i];
        t.bobPhase += dt * 2.2;
        t.y = t.baseY + Math.sin(t.bobPhase) * t.bobAmp;
        if (t.hit || t.x < this.cameraX - 160) {
          this.targets.splice(i, 1);
        }
      }
    }

    _updateObstacles(dt) {
      const p = this.player;
      // Slightly forgiving hitbox centered on archer's torso/legs
      const pLeft = p.x - 9;
      const pRight = p.x + 9;
      const pTop = p.y - (p.state === CFG.STATES.SLIDE ? 38 : 58);
      const pBottom = p.y - 6;

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const o = this.obstacles[i];
        if (o.hit) {
          this.obstacles.splice(i, 1);
          continue;
        }

        if (o.type === 'flying') {
          o.x += o.vx * dt;
          o.bobPhase += dt * 3.1;
          o.wingPhase += dt * 13;
          o.y = o.baseY + Math.sin(o.bobPhase) * o.bobAmp;

          // Circle vs player box
          const cx = clamp(o.x, pLeft, pRight);
          const cy = clamp(o.y, pTop, pBottom);
          const dx = o.x - cx;
          const dy = o.y - cy;
          if (dx * dx + dy * dy <= (o.radius - 4) * (o.radius - 4)) {
            this._spawnBurst(p.x, p.y - 32, '#e04f3e', 18, 220);
            this._triggerGameOver('Struck by a spirit crow');
            return;
          }

          if (o.x < this.cameraX - 160) this.obstacles.splice(i, 1);
        } else if (o.type === 'projectile') {
          if (!o.launched) {
            o.telegraph -= dt;
            // Track camera right edge while telegraphing warning
            o.x = this.cameraX + this.viewWidth + 32;
            if (o.telegraph <= 0) {
              o.launched = true;
            }
          } else {
            o.x += o.vx * dt;
            const cx = clamp(o.x, pLeft, pRight);
            const cy = clamp(o.y, pTop, pBottom);
            const dx = o.x - cx;
            const dy = o.y - cy;
            if (dx * dx + dy * dy <= (o.radius - 3) * (o.radius - 3)) {
              this._spawnBurst(p.x, p.y - 32, '#ff7d3b', 20, 240);
              this._triggerGameOver('Hit by a flaming arrow');
              return;
            }
            if (o.x < this.cameraX - 160) this.obstacles.splice(i, 1);
          }
        } else if (o.type === 'wall') {
          // Allow landing on top of the wall; hitting the front/body is lethal
          const hitsWallSide =
            pRight > o.x + 5 &&
            pLeft < o.x + o.w - 4 &&
            pBottom > o.y + 14;
          if (hitsWallSide) {
            this._spawnBurst(p.x, p.y - 32, '#d6cbb8', 18, 200);
            this._triggerGameOver('Crashed into a fortress wall');
            return;
          }
          if (o.x + o.w < this.cameraX - 200) this.obstacles.splice(i, 1);
        }
      }
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 320 * dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
    }

    _updateFloatingTexts(dt) {
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        ft.y -= 52 * dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    _updateRibbon(dt) {
      const p = this.player;
      const headX = p.x - Math.sin(p.lean) * -6;
      const headY = p.y - 52 + (p.state === CFG.STATES.SLIDE ? 14 : 0);
      const r = p.ribbon;
      r[0].x = headX - 6;
      r[0].y = headY;
      for (let i = 1; i < r.length; i++) {
        const prev = r[i - 1];
        const curr = r[i];
        curr.x -= (this.mode === 'playing' ? p.vx * 0.14 : 90) * dt;
        curr.y += Math.sin(this.time * 12 + i * 0.8) * 38 * dt;
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const seg = 7.5;
        curr.x = prev.x + (dx / d) * seg;
        curr.y = prev.y + (dy / d) * seg;
      }
    }
  }

  HanokGame.GameEngine = GameEngine;
})(window);
