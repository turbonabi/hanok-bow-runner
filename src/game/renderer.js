/* Canvas 2D Renderer - Korean Hanok ink-wash sunset aesthetic */
(function (root) {
  'use strict';

  const HanokGame = (root.HanokGame = root.HanokGame || {});
  const CFG = HanokGame.CONFIG;

  class GameRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = 1;
      this.scale = 1;
    }

    resize(cssWidth, cssHeight, engine) {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.max(1, Math.floor(cssWidth * this.dpr));
      this.canvas.height = Math.max(1, Math.floor(cssHeight * this.dpr));

      // Fit logical WORLD_HEIGHT cleanly while adapting horizontal view width
      this.scale = cssHeight / CFG.WORLD_HEIGHT;
      const logicalW = cssWidth / this.scale;
      engine.setViewWidth(logicalW);
    }

    clientToWorld(clientX, clientY, engine) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = (clientX - rect.left) / this.scale;
      const sy = (clientY - rect.top) / this.scale;
      return {
        x: sx + engine.cameraX,
        y: sy
      };
    }

    render(engine) {
      const ctx = this.ctx;
      const viewW = this.canvas.width / (this.dpr * this.scale);
      const viewH = CFG.WORLD_HEIGHT;

      ctx.save();
      ctx.scale(this.dpr * this.scale, this.dpr * this.scale);

      // Subtle screen shake on target hits
      if (engine.shakeTime > 0) {
        const mag = engine.shakeMag * (engine.shakeTime / 0.14);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      this._drawSky(ctx, viewW, viewH, engine);
      this._drawMountains(ctx, viewW, viewH, engine);
      this._drawLeaves(ctx, engine.leaves);

      // World space
      ctx.save();
      ctx.translate(-engine.cameraX, 0);

      // Draw Hanok roofs
      for (let i = 0; i < engine.roofs.length; i++) {
        this._drawHanokRoof(ctx, engine.roofs[i], engine.time);
      }

      // Draw user ink-brush platforms
      for (let i = 0; i < engine.strokes.length; i++) {
        this._drawInkPlatform(ctx, engine.strokes[i]);
      }

      // Draw floating targets (lanterns, kites, archery discs)
      for (let i = 0; i < engine.targets.length; i++) {
        this._drawTarget(ctx, engine.targets[i], engine.time);
      }

      // Draw obstacles (flying crows, flaming projectiles, fortress walls)
      for (let i = 0; i < engine.obstacles.length; i++) {
        this._drawObstacle(ctx, engine.obstacles[i], engine.time, engine.cameraX, viewW);
      }

      // Draw dash afterimages
      for (let i = 0; i < engine.player.afterimages.length; i++) {
        const img = engine.player.afterimages[i];
        this._drawArcher(ctx, img.x, img.y, img.lean, img.animPhase, 'dash', null, 0, 0, img.life / 0.22 * 0.32, false);
      }

      // Aim trajectory preview when aiming 국궁
      if (engine.aiming) {
        this._drawAimTrajectory(ctx, engine);
      }

      // Draw main character (Joseon archer with 국궁)
      this._drawRibbon(ctx, engine.player.ribbon);
      this._drawArcher(
        ctx,
        engine.player.x,
        engine.player.y,
        engine.player.lean,
        engine.player.animPhase,
        engine.player.state,
        engine.aiming ? engine.aimAngle : null,
        engine.bowDraw,
        engine.time,
        1.0,
        engine.aiming
      );

      // Draw flying arrows
      for (let i = 0; i < engine.arrows.length; i++) {
        this._drawArrow(ctx, engine.arrows[i]);
      }

      // Draw particles & floating texts
      this._drawParticles(ctx, engine.particles);
      this._drawFloatingTexts(ctx, engine.floatingTexts);

      ctx.restore();

      // Subtle slow-motion ink vignette when aiming with time slowed
      if (engine.timeScale < 0.92) {
        const alpha = (1 - engine.timeScale) * 0.52;
        const grad = ctx.createRadialGradient(
          viewW * 0.5,
          viewH * 0.5,
          viewH * 0.24,
          viewW * 0.5,
          viewH * 0.5,
          viewW * 0.68
        );
        grad.addColorStop(0, 'rgba(30, 52, 74, 0)');
        grad.addColorStop(1, `rgba(18, 34, 52, ${alpha.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, viewW, viewH);
      }

      // Draw discrete pulling-strength power bar starting from the click point
      if (engine.aiming && engine.hasAimScreenOrigin) {
        this._drawBowPowerBar(ctx, engine);
      }

      ctx.restore();
    }

    _drawSky(ctx, viewW, viewH, engine) {
      const grad = ctx.createLinearGradient(0, 0, 0, viewH);
      grad.addColorStop(0, '#1e2c44');
      grad.addColorStop(0.38, '#534f6e');
      grad.addColorStop(0.7, '#d38a6d');
      grad.addColorStop(1, '#f4d3a1');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Glowing full moon / sunset sun disc in upper right sky
      const sunX = viewW * 0.78 - ((engine.cameraX * 0.008) % (viewW * 0.3));
      const sunY = viewH * 0.22;
      const halo = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 145);
      halo.addColorStop(0, 'rgba(255, 240, 200, 0.92)');
      halo.addColorStop(0.35, 'rgba(255, 205, 142, 0.35)');
      halo.addColorStop(1, 'rgba(255, 180, 120, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 145, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff1cf';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
      ctx.fill();

      // Stylized Korean drifting clouds
      ctx.fillStyle = 'rgba(255, 232, 204, 0.22)';
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 340 - engine.cameraX * 0.05) % (viewW + 380) + (viewW + 380)) % (viewW + 380) - 180;
        const cy = 95 + (i % 3) * 68;
        ctx.beginPath();
        ctx.roundRect(cx, cy, 130 + (i % 2) * 55, 18, 9);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(cx + 28, cy - 10, 72, 16, 8);
        ctx.fill();
      }
    }

    _drawMountains(ctx, viewW, viewH, engine) {
      // Far mountain layer (ink wash silhouettes)
      const layers = [
        { parallax: 0.08, baseH: 430, amp: 110, freq: 0.0024, color: 'rgba(42, 48, 72, 0.62)' },
        { parallax: 0.16, baseH: 500, amp: 85, freq: 0.0038, color: 'rgba(34, 42, 58, 0.76)' },
        { parallax: 0.28, baseH: 585, amp: 58, freq: 0.0052, color: 'rgba(24, 30, 42, 0.88)' }
      ];

      for (let l = 0; l < layers.length; l++) {
        const layer = layers[l];
        const offset = engine.cameraX * layer.parallax;
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        ctx.moveTo(0, viewH);
        for (let sx = 0; sx <= viewW + 40; sx += 32) {
          const wx = sx + offset;
          const h =
            layer.baseH -
            Math.abs(Math.sin(wx * layer.freq)) * layer.amp -
            Math.sin(wx * layer.freq * 2.3 + l) * (layer.amp * 0.25);
          ctx.lineTo(sx, h);
        }
        ctx.lineTo(viewW, viewH);
        ctx.closePath();
        ctx.fill();
      }

      // Soft bottom mist to emphasize abyss / game over depth
      const mist = ctx.createLinearGradient(0, viewH - 135, 0, viewH);
      mist.addColorStop(0, 'rgba(244, 211, 161, 0)');
      mist.addColorStop(1, 'rgba(28, 22, 32, 0.72)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, viewH - 135, viewW, 135);
    }

    _drawLeaves(ctx, leaves) {
      for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(l.rot);
        ctx.fillStyle = l.color;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.ellipse(0, 0, l.size, l.size * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawHanokRoof(ctx, roof, time) {
      const x1 = roof.x1;
      const x2 = roof.x2;
      const y = roof.y;
      const w = x2 - x1;

      ctx.save();

      // Main Hanok house body beneath the roof
      const bodyX = x1 + 26;
      const bodyW = Math.max(40, w - 52);
      const bodyH = CFG.WORLD_HEIGHT - y + 40;

      // Dark timber wall & warm glowing Changhoji paper doors
      ctx.fillStyle = '#2d201c';
      ctx.fillRect(bodyX, y + 36, bodyW, bodyH);

      // Pillars
      ctx.fillStyle = '#5a2e22';
      const pillarSpacing = 120;
      for (let px = bodyX; px <= bodyX + bodyW; px += pillarSpacing) {
        ctx.fillRect(px, y + 34, 14, bodyH);
      }
      ctx.fillRect(bodyX + bodyW - 14, y + 34, 14, bodyH);

      // Glowing lattice windows (창호지)
      const winCount = Math.max(1, Math.floor((bodyW - 40) / 110));
      const winStep = bodyW / winCount;
      for (let i = 0; i < winCount; i++) {
        const wx = bodyX + i * winStep + 22;
        const ww = Math.min(72, winStep - 44);
        const wy = y + 66;
        const wh = 98;
        if (ww > 22) {
          const glow = ctx.createLinearGradient(wx, wy, wx, wy + wh);
          glow.addColorStop(0, '#ffdfb0');
          glow.addColorStop(1, '#e8a862');
          ctx.fillStyle = glow;
          ctx.fillRect(wx, wy, ww, wh);

          // Wooden lattice grid
          ctx.strokeStyle = '#593323';
          ctx.lineWidth = 2;
          ctx.strokeRect(wx, wy, ww, wh);
          ctx.beginPath();
          ctx.moveTo(wx + ww / 2, wy);
          ctx.lineTo(wx + ww / 2, wy + wh);
          ctx.moveTo(wx, wy + wh / 3);
          ctx.lineTo(wx + ww, wy + wh / 3);
          ctx.moveTo(wx, wy + (wh * 2) / 3);
          ctx.lineTo(wx + ww, wy + (wh * 2) / 3);
          ctx.stroke();
        }
      }

      // Dancheong (단청) accent beam under eaves
      ctx.fillStyle = '#2d6b5e';
      ctx.fillRect(bodyX - 8, y + 26, bodyW + 16, 12);
      ctx.fillStyle = '#b43e32';
      ctx.fillRect(bodyX - 12, y + 18, bodyW + 24, 9);

      // Upturned curved Giwa (기와) tiled roof silhouette!
      ctx.fillStyle = '#1f2833';
      ctx.beginPath();
      ctx.moveTo(x1 - 24, y - 16); // Left upturned eave tip
      ctx.quadraticCurveTo(x1 + 20, y + 10, x1 + 62, y + 2);
      ctx.lineTo(x2 - 62, y + 2);
      ctx.quadraticCurveTo(x2 - 20, y + 10, x2 + 24, y - 16); // Right upturned eave tip
      ctx.lineTo(x2 + 16, y + 22);
      ctx.quadraticCurveTo(x2 - 18, y + 36, x2 - 52, y + 28);
      ctx.lineTo(x1 + 52, y + 28);
      ctx.quadraticCurveTo(x1 + 18, y + 36, x1 - 16, y + 22);
      ctx.closePath();
      ctx.fill();

      // Highlight ridge (용마루) where the runner's feet touch
      ctx.strokeStyle = '#9db4c4';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x1 + 4, y + 1);
      ctx.lineTo(x2 - 4, y + 1);
      ctx.stroke();

      // Tile vertical ribs along the roof
      ctx.strokeStyle = 'rgba(130, 155, 175, 0.34)';
      ctx.lineWidth = 2;
      for (let tx = x1 + 24; tx < x2 - 16; tx += 18) {
        ctx.beginPath();
        ctx.moveTo(tx, y + 3);
        ctx.lineTo(tx - 4, y + 27);
        ctx.stroke();
      }

      // Hanging glowing lanterns under eaves
      const lCount = roof.lanternCount || 2;
      for (let i = 0; i < lCount; i++) {
        const lx = x1 + 38 + (i / Math.max(1, lCount - 1)) * (w - 76);
        const sway = Math.sin(time * 2.2 + i * 1.4 + roof.id) * 4;
        const ly = y + 48;
        ctx.strokeStyle = '#3a2218';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(lx, y + 28);
        ctx.lineTo(lx + sway, ly);
        ctx.stroke();

        const lGlow = ctx.createRadialGradient(lx + sway, ly + 8, 2, lx + sway, ly + 8, 24);
        lGlow.addColorStop(0, 'rgba(255, 224, 150, 0.7)');
        lGlow.addColorStop(1, 'rgba(255, 140, 70, 0)');
        ctx.fillStyle = lGlow;
        ctx.beginPath();
        ctx.arc(lx + sway, ly + 8, 24, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = i % 2 === 0 ? '#d95343' : '#3a7d8c';
        ctx.beginPath();
        ctx.roundRect(lx + sway - 7, ly, 14, 18, 5);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawInkPlatform(ctx, stroke) {
      const pts = stroke.points;
      if (!pts || pts.length < 2) return;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Warm golden-jade glow underneath for high figure-ground readability
      ctx.strokeStyle = 'rgba(245, 210, 128, 0.36)';
      ctx.lineWidth = CFG.PLATFORM_THICKNESS + 9;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y + 2);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y + 2);
      }
      ctx.stroke();

      // Main calligraphic ink stroke
      ctx.strokeStyle = '#181e28';
      ctx.lineWidth = CFG.PLATFORM_THICKNESS;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y + 1);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y + 1);
      }
      ctx.stroke();

      // Crisp top footing highlight (ivory hanji edge)
      ctx.strokeStyle = '#f8e6c2';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y - 1.5);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y - 1.5);
      }
      ctx.stroke();

      // Brush end-cap dot
      ctx.fillStyle = '#e6b85c';
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawObstacle(ctx, o, time, cameraX, viewW) {
      ctx.save();

      if (o.type === 'flying') {
        // Dark spirit crow (까마귀) with crimson eye & flapping wings
        ctx.translate(o.x, o.y);
        const flap = Math.sin(o.wingPhase) * 16;

        // Subtle danger aura
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
        glow.addColorStop(0, 'rgba(224, 79, 62, 0.38)');
        glow.addColorStop(1, 'rgba(224, 79, 62, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();

        // Wings
        ctx.strokeStyle = '#151822';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(4, -2);
        ctx.quadraticCurveTo(10, -22 + flap, 24, -14 + flap * 1.15);
        ctx.moveTo(-2, -2);
        ctx.quadraticCurveTo(-8, -22 - flap * 0.4, -22, -10 + flap * 0.9);
        ctx.stroke();

        // Body
        ctx.fillStyle = '#1a1f2b';
        ctx.beginPath();
        ctx.ellipse(0, 2, 18, 11, -0.1, 0, Math.PI * 2);
        ctx.fill();

        // Tail feathers
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(28, -5);
        ctx.lineTo(26, 7);
        ctx.closePath();
        ctx.fill();

        // Sharp beak pointing left
        ctx.fillStyle = '#c88d3a';
        ctx.beginPath();
        ctx.moveTo(-16, -2);
        ctx.lineTo(-27, 2);
        ctx.lineTo(-15, 6);
        ctx.closePath();
        ctx.fill();

        // Glowing crimson eye
        ctx.fillStyle = '#ff4d3d';
        ctx.beginPath();
        ctx.arc(-10, -1, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.type === 'projectile') {
        if (!o.launched) {
          // Telegraph warning line & pulsing marker at right edge of screen
          const pulse = 0.55 + Math.sin(time * 24) * 0.4;
          const warnX = cameraX + viewW - 28;
          ctx.strokeStyle = `rgba(255, 96, 62, ${(pulse * 0.5).toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([10, 10]);
          ctx.beginPath();
          ctx.moveTo(cameraX, o.y);
          ctx.lineTo(warnX, o.y);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = `rgba(255, 90, 54, ${pulse.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(warnX, o.y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff3d6';
          ctx.font = '800 15px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', warnX, o.y + 1);
        } else {
          // Flaming arrow flying right-to-left
          ctx.translate(o.x, o.y);
          const trailGrad = ctx.createLinearGradient(0, 0, 58, 0);
          trailGrad.addColorStop(0, 'rgba(255, 118, 52, 0.9)');
          trailGrad.addColorStop(1, 'rgba(255, 180, 70, 0)');
          ctx.fillStyle = trailGrad;
          ctx.beginPath();
          ctx.ellipse(26, 0, 32, 9, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#2d1a14';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(-16, 0);
          ctx.lineTo(24, 0);
          ctx.stroke();

          ctx.fillStyle = '#ff6b35';
          ctx.beginPath();
          ctx.moveTo(-24, 0);
          ctx.lineTo(-10, -7);
          ctx.lineTo(-10, 7);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fff1a8';
          ctx.beginPath();
          ctx.arc(-14, 0, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (o.type === 'barricade') {
        // Destructible wooden & bamboo barricade (나무 장벽) with glowing bullseye seal
        const x = o.x;
        const y = o.y;
        const w = o.w;
        const h = o.h;

        // Vertical timber posts
        ctx.fillStyle = '#6f4226';
        ctx.fillRect(x + 3, y + 4, 8, h - 4);
        ctx.fillRect(x + w - 11, y + 4, 8, h - 4);

        // Horizontal nailed planks
        ctx.fillStyle = '#a4693b';
        ctx.strokeStyle = '#3d2214';
        ctx.lineWidth = 1.6;
        for (let py = y + 10; py < y + h - 10; py += 20) {
          ctx.fillRect(x, py, w, 13);
          ctx.strokeRect(x, py, w, 13);
        }

        // Crossed diagonal brace
        ctx.strokeStyle = '#c98a51';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 10);
        ctx.lineTo(x + w - 4, y + h - 8);
        ctx.moveTo(x + w - 4, y + 10);
        ctx.lineTo(x + 4, y + h - 8);
        ctx.stroke();

        // Bright target emblem in center so it's unmistakably shootable!
        const cx = x + w * 0.5;
        const cy = y + h * 0.48;
        ctx.fillStyle = '#f7ebd4';
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#202632';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#d94d3f';
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe082';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.type === 'wall') {
        // Huge stone & timber fortress wall (성벽 / 거대 담장)
        const x = o.x;
        const y = o.y;
        const w = o.w;
        const h = o.h;

        // Stone base body
        ctx.fillStyle = '#2a2e38';
        ctx.fillRect(x, y + 14, w, h);

        // Stone block pattern
        ctx.strokeStyle = 'rgba(190, 198, 210, 0.2)';
        ctx.lineWidth = 1.5;
        for (let row = 0; row * 28 < h; row++) {
          const ry = y + 18 + row * 28;
          ctx.beginPath();
          ctx.moveTo(x, ry);
          ctx.lineTo(x + w, ry);
          ctx.stroke();
          const offset = (row % 2) * (w * 0.5);
          ctx.beginPath();
          ctx.moveTo(x + (offset || w * 0.35), ry);
          ctx.lineTo(x + (offset || w * 0.35), ry + 28);
          ctx.stroke();
        }

        // Vermilion danger border on left face
        ctx.fillStyle = '#c84b38';
        ctx.fillRect(x, y + 14, 5, h);

        // Giwa-tiled top cap (safe to run/jump over!)
        ctx.fillStyle = '#1b222c';
        ctx.fillRect(x - 6, y, w + 12, 16);
        ctx.strokeStyle = '#9db4c4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 4, y + 1);
        ctx.lineTo(x + w + 4, y + 1);
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawTarget(ctx, t, time) {
      ctx.save();
      ctx.translate(t.x, t.y);

      if (t.type === 'lantern') {
        // Floating sky lantern (풍등)
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
        glow.addColorStop(0, 'rgba(255, 226, 150, 0.85)');
        glow.addColorStop(1, 'rgba(255, 130, 60, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f58c42';
        ctx.beginPath();
        ctx.roundRect(-18, -22, 36, 42, 12);
        ctx.fill();
        ctx.fillStyle = '#ffe59c';
        ctx.beginPath();
        ctx.roundRect(-11, -14, 22, 26, 8);
        ctx.fill();
        ctx.fillStyle = '#6c2f23';
        ctx.fillRect(-10, -25, 20, 4);
        ctx.fillRect(-10, 20, 20, 4);
      } else if (t.type === 'kite') {
        // Traditional Korean shield kite (방패연)
        ctx.rotate(Math.sin(time * 3 + t.bobPhase) * 0.14);
        ctx.fillStyle = '#4fb3a4';
        ctx.fillRect(-20, -24, 40, 48);
        ctx.strokeStyle = '#f9ecd2';
        ctx.lineWidth = 3;
        ctx.strokeRect(-20, -24, 40, 48);
        ctx.fillStyle = '#d94d3f';
        ctx.beginPath();
        ctx.arc(0, -4, 9, 0, Math.PI * 2);
        ctx.fill();
        // Flowing kite tail
        ctx.strokeStyle = '#f9ecd2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 24);
        ctx.quadraticCurveTo(Math.sin(time * 6) * 14, 38, Math.cos(time * 5) * 12, 54);
        ctx.stroke();
      } else {
        // Traditional archery disc (과녁)
        ctx.fillStyle = '#f7ebd4';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#202632';
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.fillStyle = '#d4453a';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffe082';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawRibbon(ctx, ribbon) {
      if (!ribbon || ribbon.length < 2) return;
      ctx.save();
      ctx.strokeStyle = '#e04f3e';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ribbon[0].x, ribbon[0].y);
      for (let i = 1; i < ribbon.length; i++) {
        ctx.lineTo(ribbon[i].x, ribbon[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawArcher(ctx, x, y, lean, animPhase, state, aimAngle, bowDraw, time, alpha, isAiming) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);

      // Smooth grounded stride when running (no hopping bounce)
      const crouch = state === 'slide' ? 14 : state === 'climb' ? 4 : 0;
      ctx.translate(0, crouch);
      ctx.rotate(lean);

      // Legs
      const legSwing =
        state === 'run'
          ? Math.sin(animPhase) * 18
          : state === 'stop'
          ? 7
          : state === 'climb'
          ? Math.sin(animPhase) * 14
          : state === 'slide'
          ? 18
          : 10;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Back leg
      ctx.strokeStyle = '#1f2836';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(-legSwing * 0.65, -10);
      ctx.lineTo(-legSwing, -2);
      ctx.stroke();

      // Front leg
      ctx.strokeStyle = '#2d3b50';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(legSwing * 0.7 + (state === 'slide' ? 8 : 0), -11);
      ctx.lineTo(legSwing * 0.9 + (state === 'slide' ? 14 : 0), -2);
      ctx.stroke();

      // Torso (traditional hanbok jeogori silhouette)
      ctx.fillStyle = '#f5ebd6';
      ctx.beginPath();
      ctx.roundRect(-10, -48, 20, 26, 6);
      ctx.fill();
      ctx.strokeStyle = '#2b394e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-8, -46);
      ctx.lineTo(8, -32);
      ctx.stroke();

      // Waist sash (허리띠)
      ctx.fillStyle = '#d94d3f';
      ctx.fillRect(-10, -28, 20, 5.5);

      // Quiver (전통) on back
      ctx.save();
      ctx.rotate(-0.42);
      ctx.fillStyle = '#5c3424';
      ctx.fillRect(-16, -42, 7, 22);
      ctx.fillStyle = '#f7e5b7';
      ctx.fillRect(-15, -48, 2, 7);
      ctx.fillRect(-12, -47, 2, 6);
      ctx.restore();

      // Head
      ctx.fillStyle = '#f5d2b2';
      ctx.beginPath();
      ctx.arc(2, -56, 9.5, 0, Math.PI * 2);
      ctx.fill();

      // Hair / Topknot (상투) + headband
      ctx.fillStyle = '#1b1d24';
      ctx.beginPath();
      ctx.arc(1, -59, 9.2, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-2, -68, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e04f3e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-7, -58);
      ctx.lineTo(10, -58);
      ctx.stroke();

      // Back arm or reaching arm
      if (state === 'reach') {
        ctx.strokeStyle = '#f5ebd6';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(4, -44);
        ctx.lineTo(28, -56);
        ctx.stroke();
      } else if (state === 'climb') {
        ctx.strokeStyle = '#f5ebd6';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(4, -44);
        ctx.lineTo(22, -58 + Math.sin(animPhase) * 8);
        ctx.stroke();
      }

      // Draw 국궁 (Gakgung traditional composite horn bow)
      if (isAiming && aimAngle !== null) {
        ctx.save();
        ctx.translate(6, -42);
        ctx.rotate(aimAngle - lean);
        this._drawGakgung(ctx, bowDraw, true);
        ctx.restore();
      } else {
        // Carried across back while running
        ctx.save();
        ctx.translate(-8, -38);
        ctx.rotate(-0.65);
        ctx.scale(0.85, 0.85);
        this._drawGakgung(ctx, 0, false);
        ctx.restore();
      }

      ctx.restore();
    }

    _drawGakgung(ctx, drawAmount, withArrow) {
      const pull = drawAmount * 18;
      // Reflex-recurved Korean horn bow silhouette
      ctx.strokeStyle = '#d4a259';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-2, -26);
      ctx.bezierCurveTo(10, -18, 12, -8, 10, 0);
      ctx.bezierCurveTo(12, 8, 10, 18, -2, 26);
      ctx.stroke();

      // Dark horn grip accent
      ctx.strokeStyle = '#3a2218';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(10, -6);
      ctx.lineTo(10, 6);
      ctx.stroke();

      // Bowstring
      ctx.strokeStyle = '#f8f0dc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-2, -25);
      ctx.lineTo(-2 - pull, 0);
      ctx.lineTo(-2, 25);
      ctx.stroke();

      if (withArrow) {
        // Arrow shaft
        ctx.strokeStyle = '#fff1c9';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-2 - pull, 0);
        ctx.lineTo(28 - pull * 0.25, 0);
        ctx.stroke();

        // Glowing arrowhead
        ctx.fillStyle = drawAmount > 0.7 ? '#ffe680' : '#d6e3ea';
        ctx.beginPath();
        ctx.moveTo(35 - pull * 0.25, 0);
        ctx.lineTo(26 - pull * 0.25, -4);
        ctx.lineTo(26 - pull * 0.25, 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawAimTrajectory(ctx, engine) {
      const bowX = engine.player.x + 12;
      const bowY = engine.player.y - 44;
      const power = Math.max(0.2, engine.bowDraw);
      const speed = HanokGame.lerp(CFG.ARROW_MIN_SPEED, CFG.ARROW_MAX_SPEED, power);
      let vx = Math.cos(engine.aimAngle) * speed + engine.player.vx * 0.25;
      let vy = Math.sin(engine.aimAngle) * speed;

      ctx.save();
      for (let i = 1; i <= 11; i++) {
        const t = i * 0.055;
        const px = bowX + vx * t;
        const py = bowY + vy * t + 0.5 * CFG.ARROW_GRAVITY * t * t;
        ctx.fillStyle = `rgba(255, 232, 152, ${(0.88 - i * 0.07).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2, 5.2 - i * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBowPowerBar(ctx, engine) {
      const colors = ['#5eead4', '#4ade80', '#facc15', '#fb923c', '#ef4444'];
      const totalSegments = colors.length;
      const innerStart = 18;
      const segThickness = 22;
      const gap = 5;
      const halfSpread = 0.28; // ~32° total sector width
      const outerEnd = innerStart + totalSegments * segThickness + (totalSegments - 1) * gap;

      const ox = engine.aimStartX / this.scale;
      const oy = engine.aimStartY / this.scale;
      const dragAngle = Math.atan2(engine.aimPullDy, engine.aimPullDx);

      const power = HanokGame.clamp(engine.bowDraw, 0, 1);
      const litCount = Math.max(1, Math.min(totalSegments, Math.ceil(power * totalSegments)));

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(dragAngle);

      // Dark ink backing sector behind all 5 bands
      ctx.fillStyle = 'rgba(18, 24, 34, 0.72)';
      ctx.strokeStyle = 'rgba(247, 235, 212, 0.52)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, outerEnd + 7, -halfSpread - 0.04, halfSpread + 0.04);
      ctx.arc(0, 0, Math.max(4, innerStart - 6), halfSpread + 0.04, -halfSpread - 0.04, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 5 concentric discrete sector bands radiating out from the click point
      for (let i = 0; i < totalSegments; i++) {
        const rIn = innerStart + i * (segThickness + gap);
        const rOut = rIn + segThickness;
        const isLit = i < litCount;
        ctx.fillStyle = isLit ? colors[i] : 'rgba(247, 235, 212, 0.14)';
        ctx.beginPath();
        ctx.arc(0, 0, rOut, -halfSpread, halfSpread);
        ctx.arc(0, 0, rIn, halfSpread, -halfSpread, true);
        ctx.closePath();
        ctx.fill();
      }

      // Click-point anchor dot
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawArrow(ctx, a) {
      ctx.save();
      if (a.trail.length > 1) {
        ctx.strokeStyle = 'rgba(255, 236, 176, 0.55)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(a.trail[0].x, a.trail[0].y);
        for (let i = 1; i < a.trail.length; i++) {
          ctx.lineTo(a.trail[i].x, a.trail[i].y);
        }
        ctx.stroke();
      }
      const ang = Math.atan2(a.vy, a.vx);
      ctx.translate(a.x, a.y);
      ctx.rotate(ang);
      ctx.strokeStyle = '#fff1c9';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(8, -4);
      ctx.lineTo(8, 4);
      ctx.closePath();
      ctx.fill();
      // Feather fletching
      ctx.strokeStyle = '#e04f3e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(-24, -4);
      ctx.moveTo(-18, 0);
      ctx.lineTo(-24, 4);
      ctx.stroke();
      ctx.restore();
    }

    _drawParticles(ctx, particles) {
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawFloatingTexts(ctx, texts) {
      for (let i = 0; i < texts.length; i++) {
        const ft = texts[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.font = '700 22px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#1d1614';
        ctx.fillText(ft.text, ft.x + 2, ft.y + 2);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }
    }
  }

  HanokGame.GameRenderer = GameRenderer;
})(window);
