/* =========================================================
   js/renderer2d.js — HTML5 2D Canvas Animated Character
   Full support for ALL 80 items:
   - 20 Character Models / Themes
   - 20 Distinct Celebratory Dances (one-shot + shop loop!)
   - 20 Background Stages with ambient animations
   - 20 Accessories
   ========================================================= */
(function (global) {
  'use strict';

  function create2DRenderer(container) {
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas-2d';
    const ctx = canvas.getContext('2d');
    container.innerHTML = '';
    container.appendChild(canvas);

    let rafId = null;
    let disposed = false;
    let width = 400;
    let height = 300;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let config = global.MulAcademy.Shop.getDefaultConfig();
    let state = 'idle'; // 'idle' | 'dance' | 'angry' | 'thinking'
    let stateTimer = 0;
    let liveLimbPose = null;
    let loopDanceId = null;
    let activeDanceId = 'happy-hop';
    let clock = 0;
    let lastTs = performance.now();

    // 4-angle turntable rotation state for 2D Avatar Studio
    let interactiveRotate = false;
    let rotationDeg = 0;      // 0=front, 90=right, 180=back, 270=left
    let autoSpin = false;
    let autoSpinAcc = 0;
    let dragActive = false;
    let dragStartX = 0;
    let dragStartDeg = 0;
    let onAngleChange = null;

    function normDeg(d) {
      let r = d % 360;
      if (r < 0) r += 360;
      return r;
    }

    function getQuadrant(d) {
      const n = normDeg(d);
      if (n >= 45 && n < 135) return 1;  // right side
      if (n >= 135 && n < 225) return 2; // back
      if (n >= 225 && n < 315) return 3; // left side
      return 0;                          // front
    }

    function getAngleLabel() {
      const tr = function (k) { return (global.DhihniusI18n && global.DhihniusI18n.t) ? global.DhihniusI18n.t(k) : k; };
      const q = getQuadrant(rotationDeg);
      return q === 0 ? tr('angle_front') : (q === 1 ? tr('angle_right') : (q === 2 ? tr('angle_back') : tr('angle_left')));
    }

    function notifyAngle() {
      if (onAngleChange) onAngleChange(getAngleLabel(), Math.round(normDeg(rotationDeg)));
    }

    function onPointerDown(e) {
      if (!interactiveRotate) return;
      dragActive = true;
      dragStartX = e.clientX;
      dragStartDeg = rotationDeg;
      autoSpin = false;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    }

    function onPointerMove(e) {
      if (!interactiveRotate || !dragActive) return;
      const dx = e.clientX - dragStartX;
      rotationDeg = normDeg(dragStartDeg + dx * 1.15);
      notifyAngle();
    }

    function onPointerUp() {
      if (!dragActive) return;
      dragActive = false;
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    const particles = [];
    const bgItems = [];
    for (let i = 0; i < 28; i++) {
      bgItems.push({
        x: Math.random(),
        y: Math.random(),
        s: 0.45 + Math.random() * 1.1,
        p: Math.random() * Math.PI * 2,
        v: 0.25 + Math.random() * 0.75
      });
    }

    function resize() {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      width = Math.max(160, Math.round(rect.width || 360));
      height = Math.max(120, Math.round(rect.height || 260));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);
    resize();

    function spawnConfetti(count, colors) {
      const palette = colors || ['#ffd43b', '#ff5470', '#16c47f', '#2d8cff', '#845ef7', '#ff9b26'];
      for (let i = 0; i < (count || 32); i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const speed = 130 + Math.random() * 210;
        particles.push({
          x: width * 0.5 + (Math.random() - 0.5) * 50,
          y: height * 0.45,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          size: 5 + Math.random() * 6,
          color: palette[i % palette.length],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          life: 1.0 + Math.random() * 0.55,
          maxLife: 1.55,
          shape: Math.random() > 0.45 ? 'rect' : 'star'
        });
      }
    }

    function spawnSteam() {
      [-1, 1].forEach(function (side) {
        for (let i = 0; i < 4; i++) {
          particles.push({
            x: width * 0.5 + side * (36 + Math.random() * 14),
            y: height * 0.42 + (Math.random() - 0.5) * 10,
            vx: side * (30 + Math.random() * 45),
            vy: -40 - Math.random() * 45,
            size: 8 + Math.random() * 7,
            color: 'rgba(255,255,255,0.88)',
            rot: 0, vrot: 0, life: 0.65, maxLife: 0.65, shape: 'puff'
          });
        }
      });
    }

    function drawStar(cx, cy, r, spikes) {
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r : r * 0.45;
        const ang = (i * Math.PI) / spikes - Math.PI / 2;
        const x = cx + Math.cos(ang) * rad;
        const y = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }

    function drawRoundRect(x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    /* ---------------- 20 Background Stage Motifs ---------------- */
    function drawStageBackground(stage) {
      const pal = stage.palette;
      const motif = pal.motif || 'forest';

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, pal.skyTop);
      grad.addColorStop(1, pal.skyBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      if (motif === 'classroom') {
        // Chalkboard
        ctx.fillStyle = '#5c3d1e';
        drawRoundRect(width * 0.14, height * 0.12, width * 0.72, height * 0.46, 8);
        ctx.fill();
        ctx.fillStyle = '#2b6b45';
        drawRoundRect(width * 0.16, height * 0.14, width * 0.68, height * 0.42, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = 'bold 16px Cairo, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('2 × 3 = 6    ★    7 × 8 = 56', width * 0.5, height * 0.34);
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.76, width, height * 0.24);
      } else if (motif === 'forest') {
        ctx.fillStyle = 'rgba(255, 232, 102, 0.9)';
        ctx.beginPath();
        ctx.arc(width * 0.82, height * 0.19, Math.min(width, height) * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        for (let i = 0; i < 3; i++) {
          const cx = ((bgItems[i].x * width + clock * 14 * (0.6 + i * 0.2)) % (width + 120)) - 60;
          const cy = height * (0.14 + i * 0.08);
          ctx.beginPath();
          ctx.arc(cx, cy, 16, 0, Math.PI * 2);
          ctx.arc(cx + 18, cy - 5, 20, 0, Math.PI * 2);
          ctx.arc(cx + 38, cy, 15, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#63e6be';
        ctx.beginPath();
        ctx.ellipse(width * 0.2, height * 0.88, width * 0.45, height * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.ground;
        ctx.beginPath();
        ctx.ellipse(width * 0.8, height * 0.9, width * 0.5, height * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        [[0.14, 0.67], [0.87, 0.65]].forEach(function (t) {
          const tx = width * t[0], ty = height * t[1];
          ctx.fillStyle = '#7f4f24';
          ctx.fillRect(tx - 6, ty, 12, 34);
          ctx.fillStyle = pal.accent;
          ctx.beginPath();
          ctx.arc(tx, ty - 6, 24, 0, Math.PI * 2);
          ctx.arc(tx - 14, ty + 4, 15, 0, Math.PI * 2);
          ctx.arc(tx + 14, ty + 4, 15, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (motif === 'space' || motif === 'mars' || motif === 'castle') {
        bgItems.forEach(function (it, i) {
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(clock * (1.5 + it.v * 2) + it.p));
          ctx.fillStyle = 'rgba(255,255,255,' + tw.toFixed(2) + ')';
          if (i % 5 === 0) drawStar(it.x * width, it.y * height * 0.72, 3.6 * it.s, 4);
          else {
            ctx.beginPath();
            ctx.arc(it.x * width, it.y * height * 0.72, 1.8 * it.s, 0, Math.PI * 2);
            ctx.fill();
          }
        });
        if (motif === 'space') {
          ctx.save();
          ctx.translate(width * 0.19, height * 0.24);
          ctx.rotate(-0.25);
          ctx.strokeStyle = 'rgba(165,243,252,0.75)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(0, 0, 42, 11, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#a855f7';
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (motif === 'castle') {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(width * 0.8, height * 0.22, 24, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(width * 0.08, height * 0.44, 38, height * 0.4);
          ctx.fillRect(width * 0.84, height * 0.46, 38, height * 0.38);
          ctx.beginPath();
          ctx.moveTo(width * 0.08 - 5, height * 0.44);
          ctx.lineTo(width * 0.08 + 19, height * 0.30);
          ctx.lineTo(width * 0.08 + 43, height * 0.44);
          ctx.fill();
        }
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.77, width, height * 0.23);
      } else if (motif === 'stadium') {
        [-1, 1].forEach(function (side) {
          const lx = side < 0 ? width * 0.1 : width * 0.9;
          ctx.fillStyle = 'rgba(255,250,200,0.22)';
          ctx.beginPath();
          ctx.moveTo(lx, height * 0.12);
          ctx.lineTo(width * 0.5 - side * 90, height);
          ctx.lineTo(width * 0.5 + side * 120, height);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fff9db';
          drawRoundRect(lx - 18, height * 0.08, 36, 14, 5);
          ctx.fill();
        });
        const flagCols = ['#ff5470', '#ffd43b', '#16c47f', '#845ef7', '#ff9b26'];
        for (let i = 1; i < 10; i++) {
          const fx = (i / 10) * width;
          ctx.fillStyle = flagCols[i % flagCols.length];
          ctx.beginPath();
          ctx.moveTo(fx - 7, height * 0.22);
          ctx.lineTo(fx + 7, height * 0.22);
          ctx.lineTo(fx, height * 0.29 + Math.sin(clock * 4 + i) * 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.72, width, height * 0.28);
      } else if (motif === 'ocean') {
        for (let i = 0; i < 3; i++) {
          const bx = width * (0.2 + i * 0.3) + Math.sin(clock * 0.8 + i) * 14;
          ctx.fillStyle = 'rgba(202,240,248,0.14)';
          ctx.beginPath();
          ctx.moveTo(bx - 22, 0); ctx.lineTo(bx + 22, 0); ctx.lineTo(bx + 68, height); ctx.lineTo(bx - 56, height);
          ctx.closePath(); ctx.fill();
        }
        bgItems.slice(0, 14).forEach(function (it) {
          const by = height - ((clock * 28 * it.v + it.y * height) % (height + 30));
          const bx = it.x * width + Math.sin(clock * 2 + it.p) * 8;
          ctx.strokeStyle = 'rgba(255,255,255,0.62)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(bx, by, 3.5 + it.s * 5, 0, Math.PI * 2); ctx.stroke();
        });
        ctx.fillStyle = '#ff8fa3';
        ctx.beginPath(); ctx.arc(width * 0.14, height * 0.84, 24, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath(); ctx.arc(width * 0.85, height * 0.84, 24, 0, Math.PI * 2); ctx.fill();
      } else if (motif === 'desert') {
        ctx.fillStyle = '#fff3b0';
        ctx.beginPath(); ctx.arc(width * 0.78, height * 0.22, 28, 0, Math.PI * 2); ctx.fill();
        // Pyramids
        ctx.fillStyle = '#d4a373';
        ctx.beginPath(); ctx.moveTo(width * 0.1, height * 0.76); ctx.lineTo(width * 0.24, height * 0.42); ctx.lineTo(width * 0.38, height * 0.76); ctx.fill();
        ctx.fillStyle = '#bc6c25';
        ctx.beginPath(); ctx.moveTo(width * 0.68, height * 0.76); ctx.lineTo(width * 0.8, height * 0.48); ctx.lineTo(width * 0.92, height * 0.76); ctx.fill();
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.74, width, height * 0.26);
      } else if (motif === 'snow' || motif === 'autumn' || motif === 'sakura') {
        const flakeCol = motif === 'snow' ? '#ffffff' : (motif === 'sakura' ? '#ffb3d9' : '#f97316');
        bgItems.slice(0, 18).forEach(function (it) {
          const fy = ((clock * (motif === 'snow' ? 32 : 24) * it.v + it.y * height) % (height + 20)) - 10;
          const fx = it.x * width + Math.sin(clock * 1.8 + it.p) * 14;
          ctx.fillStyle = flakeCol;
          ctx.beginPath();
          ctx.ellipse(fx, fy, motif === 'snow' ? 3 * it.s : 5 * it.s, motif === 'snow' ? 3 * it.s : 3 * it.s, clock + it.p, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.fillStyle = pal.ground;
        ctx.beginPath();
        ctx.ellipse(width * 0.5, height * 0.94, width * 0.75, height * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (motif === 'city') {
        for (let i = 0; i < 8; i++) {
          const bw = width / 8;
          const bh = height * (0.3 + ((i * 37) % 30) / 100);
          ctx.fillStyle = i % 2 === 0 ? '#111827' : '#1e1b4b';
          ctx.fillRect(i * bw, height * 0.8 - bh, bw - 4, bh);
          ctx.fillStyle = i % 2 === 0 ? '#06b6d4' : '#ec4899';
          for (let wy = height * 0.8 - bh + 10; wy < height * 0.74; wy += 16) {
            ctx.fillRect(i * bw + 8, wy, bw - 22, 5);
          }
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, height * 0.78, width, height * 0.22);
      } else if (motif === 'rainbow') {
        const rbCols = ['#ff5470', '#ff9b26', '#ffd43b', '#16c47f', '#2d8cff', '#845ef7'];
        rbCols.forEach(function (c, i) {
          ctx.strokeStyle = c;
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.arc(width * 0.5, height * 0.82, Math.min(width, height) * 0.58 - i * 8, Math.PI, 0);
          ctx.stroke();
        });
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.76, width, height * 0.24);
      } else if (motif === 'candy') {
        [[0.16, '#ff66a3'], [0.84, '#38bdf8']].forEach(function (lp) {
          const lx = width * lp[0];
          ctx.fillStyle = '#fff';
          ctx.fillRect(lx - 4, height * 0.45, 8, height * 0.35);
          ctx.fillStyle = lp[1];
          ctx.beginPath(); ctx.arc(lx, height * 0.42, 24, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(lx, height * 0.42, 12, 0, Math.PI * 2); ctx.fill();
        });
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.76, width, height * 0.24);
      } else if (motif === 'volcano') {
        ctx.fillStyle = '#1f1515';
        ctx.beginPath();
        ctx.moveTo(width * 0.08, height * 0.8);
        ctx.lineTo(width * 0.38, height * 0.28);
        ctx.lineTo(width * 0.62, height * 0.28);
        ctx.lineTo(width * 0.92, height * 0.8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 107, 0, 0.75)';
        ctx.beginPath();
        ctx.ellipse(width * 0.5, height * 0.28, 36, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.78, width, height * 0.22);
      } else if (motif === 'library') {
        for (let r = 0; r < 3; r++) {
          ctx.fillStyle = '#4e2f1a';
          ctx.fillRect(width * 0.06, height * (0.14 + r * 0.2), width * 0.88, 8);
          for (let b = 0; b < 12; b++) {
            ctx.fillStyle = ['#ff5470', '#2d8cff', '#ffd43b', '#16c47f', '#845ef7'][((b + r) % 5)];
            ctx.fillRect(width * 0.08 + b * (width * 0.07), height * (0.04 + r * 0.2), width * 0.05, height * 0.1);
          }
        }
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.78, width, height * 0.22);
      } else {
        // clouds / island / generic cheerful ground
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(width * (0.15 + i * 0.24), height * 0.72 + Math.sin(clock + i) * 5, 36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = pal.ground;
        ctx.fillRect(0, height * 0.76, width, height * 0.24);
      }

      // Glowing Stage Podium
      const platY = height * 0.84;
      const platRx = Math.min(width * 0.34, 140);
      const platRy = Math.min(height * 0.085, 25);

      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(width * 0.5, platY + 11, platRx * 1.04, platRy * 1.08, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.accent;
      ctx.beginPath(); ctx.ellipse(width * 0.5, platY + 6, platRx, platRy, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.platform;
      ctx.beginPath(); ctx.ellipse(width * 0.5, platY, platRx, platRy, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(width * 0.5, platY, platRx * 0.86, platRy * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
    }

    /* ---------------- 20 Distinct Celebratory Dance Motions ---------------- */
    function computeDancePose(danceId, t) {
      const p = t * 9.5;
      const pose = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, lArm: -0.35, rArm: 0.35, leg: 0, flip: 1, flame: false };

      switch (danceId) {
        case 'happy-hop':
          pose.ty = -Math.abs(Math.sin(p * 0.85)) * 52;
          pose.sy = 0.92 + Math.abs(Math.sin(p * 0.85)) * 0.16;
          pose.sx = 1.08 - Math.abs(Math.sin(p * 0.85)) * 0.12;
          pose.lArm = -2.2 + Math.sin(p) * 0.35;
          pose.rArm = 2.2 - Math.sin(p) * 0.35;
          break;
        case 'wave-party':
          pose.ty = -Math.abs(Math.sin(p)) * 22;
          pose.lArm = -2.35 + Math.sin(p * 1.8) * 0.55;
          pose.rArm = 2.35 - Math.sin(p * 1.8) * 0.55;
          break;
        case 'spin-twirl':
          pose.flip = Math.cos(p * 0.95);
          if (Math.abs(pose.flip) < 0.2) pose.flip = pose.flip >= 0 ? 0.2 : -0.2;
          pose.ty = -Math.abs(Math.sin(p * 0.65)) * 30;
          pose.lArm = -2.4; pose.rArm = 2.4;
          break;
        case 'victory-fist':
          pose.ty = -Math.abs(Math.sin(p * 1.1)) * 28;
          pose.rArm = 2.6 + Math.sin(p * 2.2) * 0.35;
          pose.lArm = -0.7;
          pose.rot = -0.1;
          break;
        case 'wiggle-dance':
          pose.rot = Math.sin(p * 1.6) * 0.22;
          pose.sx = 1 + Math.sin(p * 3.2) * 0.08;
          pose.lArm = -1.2 + Math.sin(p * 1.6) * 0.6;
          pose.rArm = 1.2 + Math.sin(p * 1.6) * 0.6;
          break;
        case 'salute-march':
          pose.ty = -Math.abs(Math.sin(p * 1.1)) * 18;
          pose.leg = Math.sin(p * 1.1) * 0.45;
          pose.rArm = 2.35; pose.lArm = -0.25;
          break;
        case 'drum-beat':
          pose.ty = -Math.abs(Math.sin(p * 2)) * 12;
          pose.lArm = -1.35 + Math.sin(p * 3.2) * 0.65;
          pose.rArm = 1.35 - Math.cos(p * 3.2) * 0.65;
          break;
        case 'disco-point':
          pose.tx = Math.sin(p * 0.65) * 20;
          pose.rot = Math.sin(p * 0.65) * 0.16;
          pose.lArm = Math.sin(p * 0.65) > 0 ? -2.45 : -0.3;
          pose.rArm = Math.sin(p * 0.65) > 0 ? 0.3 : 2.45;
          break;
        case 'star-jump': {
          const j = Math.abs(Math.sin(p * 0.9));
          pose.ty = -j * 54;
          pose.lArm = -1.2 - j * 1.35;
          pose.rArm = 1.2 + j * 1.35;
          pose.leg = j * 0.55;
          break;
        }
        case 'robot-groove': {
          const step = Math.floor(p * 0.7) % 4;
          pose.rot = step % 2 === 0 ? -0.12 : 0.12;
          pose.lArm = step < 2 ? -1.57 : -0.5;
          pose.rArm = step >= 2 ? 1.57 : 0.5;
          pose.ty = step % 2 === 0 ? -12 : 0;
          break;
        }
        case 'butterfly-flutter':
          pose.ty = -28 + Math.sin(p * 0.9) * 22;
          pose.lArm = -1.55 + Math.sin(p * 2.5) * 0.95;
          pose.rArm = 1.55 - Math.sin(p * 2.5) * 0.95;
          break;
        case 'karate-kick':
          pose.ty = -Math.abs(Math.sin(p * 0.9)) * 22;
          pose.rot = 0.22 * Math.sin(p * 0.9);
          pose.leg = Math.abs(Math.sin(p * 0.9)) * 0.85;
          pose.lArm = -1.8; pose.rArm = 1.1;
          break;
        case 'floss-swing':
          pose.tx = Math.sin(p * 1.6) * 24;
          pose.lArm = -0.35 + Math.sin(p * 1.6) * 1.15;
          pose.rArm = 0.35 + Math.sin(p * 1.6) * 1.15;
          pose.rot = -Math.sin(p * 1.6) * 0.14;
          break;
        case 'dab-celebration':
          pose.rot = -0.22;
          pose.lArm = -2.45;
          pose.rArm = 1.25;
          pose.ty = -10 - Math.abs(Math.sin(p * 0.7)) * 18;
          break;
        case 'superhero-pose':
          pose.ty = -20;
          pose.sy = 1.07; pose.sx = 0.96;
          pose.lArm = -0.5;
          pose.rArm = 2.65;
          break;
        case 'moonwalk-slide':
          pose.tx = Math.sin(p * 0.55) * 42;
          pose.leg = Math.sin(p * 1.8) * 0.4;
          pose.rot = -0.14;
          pose.lArm = -0.8; pose.rArm = 0.8;
          break;
        case 'backflip-bounce':
          pose.ty = -Math.abs(Math.sin(p * 0.55)) * 68;
          pose.rot = -(p * 1.15) % (Math.PI * 2);
          pose.lArm = -2.3; pose.rArm = 2.3;
          break;
        case 'rocket-launch': {
          const soar = Math.abs(Math.sin(p * 0.5));
          pose.ty = -soar * 74;
          pose.sy = 1 + soar * 0.15;
          pose.sx = 1 - soar * 0.08;
          pose.lArm = -2.75; pose.rArm = 2.75;
          pose.flame = soar > 0.15;
          break;
        }
        case 'rainbow-arc':
          pose.tx = Math.sin(p * 0.55) * 52;
          pose.ty = -Math.abs(Math.cos(p * 0.55)) * 56;
          pose.rot = Math.sin(p * 0.55) * 0.25;
          pose.lArm = -2.4; pose.rArm = 2.4;
          break;
        case 'champion-bow':
          pose.sy = 0.92 + Math.sin(p * 0.7) * 0.08;
          pose.rot = Math.sin(p * 0.6) * 0.22;
          pose.lArm = -1.6; pose.rArm = 1.6;
          break;
        case 'victory-flip':
          pose.ty = -Math.abs(Math.sin(p * 0.7)) * 78;
          pose.rot = (p * 1.45) % (Math.PI * 2);
          pose.lArm = -2.6; pose.rArm = 2.6;
          break;
        case 'breakdance-spin':
          pose.ty = -Math.abs(Math.sin(p * 1.25)) * 22;
          pose.flip = Math.cos(p * 1.8);
          if (Math.abs(pose.flip) < 0.22) pose.flip = pose.flip >= 0 ? 0.22 : -0.22;
          pose.rot = Math.sin(p * 1.2) * 0.35;
          pose.lArm = -2.7 + Math.sin(p * 2.5) * 0.6;
          pose.rArm = 2.7 - Math.sin(p * 2.5) * 0.6;
          break;
        case 'crown-shuffle':
          pose.tx = Math.sin(p * 1.1) * 44;
          pose.ty = -Math.abs(Math.sin(p * 2.2)) * 24;
          pose.lArm = -1.9 + Math.sin(p * 2.2) * 0.35;
          pose.rArm = 2.5;
          break;
        case 'confetti-aura':
          pose.ty = -Math.abs(Math.sin(p * 1.15)) * 52;
          pose.flip = Math.cos(p * 1.0);
          if (Math.abs(pose.flip) < 0.25) pose.flip = pose.flip >= 0 ? 0.25 : -0.25;
          pose.lArm = -2.55; pose.rArm = 2.55;
          pose.sy = 1 + Math.abs(Math.sin(p * 2.3)) * 0.08;
          break;
        default:
          pose.ty = -Math.abs(Math.sin(p)) * 42;
          pose.lArm = -2.2; pose.rArm = 2.2;
      }
      return pose;
    }

    /* ---------------- Custom Avatar 2D Drawer (4-Angle Turntable + 10 Animals + 8 Robots!) ---------------- */
    function drawCustomAvatar(av, tx, ty, sx, sy, rot, leftArm, rightArm, legSwing, flipSpin, flame) {
      const scale = Math.min(width / 320, height / 260) * 1.02;
      const baseX = width * 0.5;
      const baseY = height * 0.83;

      const quad = getQuadrant(rotationDeg); // 0=front, 1=right, 2=back, 3=left
      const isBack = quad === 2;
      const isSide = quad === 1 || quad === 3;
      const sideDir = quad === 1 ? 1 : -1;

      const species = av.species || 'classic';
      const legMult = av.legLength === 'short' ? 0.66 : (av.legLength === 'long' ? 1.42 : 1.0);
      const legH = 28 * legMult;
      const rawBodyW = av.bodyStyle === 'slim' ? 54 : (av.bodyStyle === 'chubby' ? 84 : 68);
      const bodyW = isSide ? Math.round(rawBodyW * 0.68) : rawBodyW;
      const bodyR = av.bodyStyle === 'chubby' ? 32 : 22;
      const hipY = -(legH + 6);
      const torsoTopY = hipY - 64;
      const headCenterY = torsoTopY - 28;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      const shScale = Math.max(0.45, 1 + ty / 160);
      ctx.beginPath(); ctx.ellipse(baseX + tx * 0.5, baseY, 44 * scale * shScale, 10 * scale * shScale, 0, 0, Math.PI * 2); ctx.fill();

      if (state === 'angry') {
        const glow = ctx.createRadialGradient(baseX, baseY + torsoTopY * scale, 12, baseX, baseY + torsoTopY * scale, 105 * scale);
        glow.addColorStop(0, 'rgba(255,59,92,0.58)'); glow.addColorStop(1, 'rgba(255,59,92,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(baseX, baseY + torsoTopY * scale, 105 * scale, 0, Math.PI * 2); ctx.fill();
      }

      if (flame || (av.backProp === 'jetpack' && state === 'dance')) {
        ctx.fillStyle = av.backProp === 'jetpack' ? '#38bdf8' : '#ff922b';
        ctx.beginPath();
        ctx.moveTo(baseX + tx - 16 * scale, baseY + ty);
        ctx.lineTo(baseX + tx + 16 * scale, baseY + ty);
        ctx.lineTo(baseX + tx, baseY + ty + (36 + Math.random() * 18) * scale);
        ctx.closePath(); ctx.fill();
      }

      ctx.save();
      ctx.translate(baseX + tx, baseY + ty);
      ctx.rotate(rot);
      ctx.scale(scale * sx * flipSpin, scale * sy);

      function drawBackPropLayer() {
        const bp = av.backProp;
        const backOffsetX = isSide ? (-sideDir * (bodyW * 0.45)) : 0;

        if (bp === 'wings') {
          const flap = Math.sin(clock * (state === 'dance' ? 16 : 5)) * 0.24;
          if (isSide) {
            ctx.save(); ctx.translate(backOffsetX, torsoTopY + 18); ctx.rotate(-sideDir * (0.25 + flap));
            ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.strokeStyle = '#74c0fc'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(0, 0);
            ctx.bezierCurveTo(-sideDir * 52, -36, -sideDir * 72, -6, -sideDir * 44, 22);
            ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
          } else {
            [-1, 1].forEach(function (side) {
              ctx.save(); ctx.translate(side * (bodyW * 0.3), torsoTopY + 20); ctx.rotate(side * (-0.35 + flap));
              ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.strokeStyle = '#74c0fc'; ctx.lineWidth = 3;
              ctx.beginPath(); ctx.moveTo(0, 0);
              ctx.bezierCurveTo(side * 44, -36, side * 68, -12, side * 46, 16);
              ctx.bezierCurveTo(side * 34, 24, side * 14, 18, 0, 12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
            });
          }
        } else if (bp === 'cape') {
          const wave = Math.sin(clock * (state === 'dance' ? 14 : 4)) * 8;
          ctx.fillStyle = av.secondaryColor;
          ctx.beginPath();
          if (isSide) {
            ctx.moveTo(backOffsetX * 0.6, torsoTopY + 6);
            ctx.quadraticCurveTo(backOffsetX - sideDir * (26 + wave), hipY - 10, backOffsetX - sideDir * (38 + wave), -6);
            ctx.lineTo(backOffsetX * 0.4, -10);
          } else {
            ctx.moveTo(-bodyW * 0.42, torsoTopY + 4); ctx.lineTo(bodyW * 0.42, torsoTopY + 4);
            ctx.quadraticCurveTo(bodyW * 0.6 + wave, hipY - 10, bodyW * 0.72 + wave, -6);
            ctx.quadraticCurveTo(0, -14, -bodyW * 0.72 - wave * 0.6, -6);
            ctx.quadraticCurveTo(-bodyW * 0.6, hipY - 10, -bodyW * 0.42, torsoTopY + 4);
          }
          ctx.closePath(); ctx.fill();
        } else if (bp === 'jetpack') {
          ctx.fillStyle = '#475569';
          if (isSide) {
            drawRoundRect(backOffsetX - (sideDir > 0 ? 18 : 0), torsoTopY + 8, 20, 44, 6); ctx.fill();
            ctx.fillStyle = '#38bdf8'; ctx.fillRect(backOffsetX - (sideDir > 0 ? 12 : -6), torsoTopY + 48, 8, 8);
          } else {
            drawRoundRect(isBack ? -24 : -bodyW * 0.5 - 12, torsoTopY + 8, 18, 44, 6); ctx.fill();
            drawRoundRect(isBack ? 6 : bodyW * 0.5 - 6, torsoTopY + 8, 18, 44, 6); ctx.fill();
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(isBack ? -19 : -bodyW * 0.5 - 7, torsoTopY + 48, 8, 8);
            ctx.fillRect(isBack ? 11 : bodyW * 0.5 - 1, torsoTopY + 48, 8, 8);
          }
        } else if (bp === 'cat-tail') {
          ctx.strokeStyle = av.skinColor || av.outfitColor; ctx.lineWidth = 10; ctx.lineCap = 'round';
          ctx.beginPath();
          const tx0 = isSide ? backOffsetX : (isBack ? 0 : bodyW * 0.35);
          const dir = isSide ? -sideDir : 1;
          ctx.moveTo(tx0, hipY - 6);
          ctx.quadraticCurveTo(tx0 + dir * 32, hipY - 16 + Math.sin(clock * 6) * 8, tx0 + dir * 24, hipY - 56);
          ctx.stroke();
        } else if (bp === 'fox-tail') {
          ctx.save();
          const tx0 = isSide ? backOffsetX : (isBack ? 0 : bodyW * 0.35);
          ctx.translate(tx0, hipY - 8);
          ctx.rotate((isSide ? -sideDir : 1) * (0.45 + Math.sin(clock * 6) * 0.2));
          ctx.fillStyle = av.skinColor;
          ctx.beginPath(); ctx.ellipse(20, -10, 26, 15, -0.3, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(38, -16, 10, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else if (bp === 'bunny-tail') {
          ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(isSide ? backOffsetX : (isBack ? 0 : bodyW * 0.42), hipY - 6, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else if (bp === 'dragon-tail') {
          ctx.save();
          const dir = isSide ? -sideDir : 1;
          ctx.translate(isSide ? backOffsetX : (isBack ? 0 : bodyW * 0.32), hipY - 6);
          ctx.fillStyle = av.skinColor;
          ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(dir * 52, -22); ctx.lineTo(dir * 46, 4); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
          ctx.fillStyle = av.secondaryColor;
          ctx.beginPath(); ctx.moveTo(dir * 46, -24); ctx.lineTo(dir * 64, -14); ctx.lineTo(dir * 44, -4); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }

      // Draw back prop behind body when facing Front or Side
      if (!isBack) drawBackPropLayer();

      // ----- Legs (scales with legLength!) -----
      const legPositions = isSide ? [0] : [-1, 1];
      legPositions.forEach(function (side) {
        ctx.save();
        ctx.translate(side * Math.min(18, bodyW * 0.24), hipY);
        ctx.rotate((side || 1) * legSwing);
        ctx.fillStyle = av.outfitColor;
        drawRoundRect(-9, 0, 18, legH, 8); ctx.fill();
        ctx.fillStyle = av.shoeColor;
        drawRoundRect(isSide ? (sideDir > 0 ? -9 : -17) : -12, legH - 6, 26, 14, 7); ctx.fill();
        ctx.restore();
      });

      // ----- Torso (scales with bodyStyle!) -----
      ctx.fillStyle = av.outfitColor;
      drawRoundRect(-bodyW / 2, torsoTopY, bodyW, 66, bodyR); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.14)'; ctx.lineWidth = 3; ctx.stroke();

      // Mecha armored shoulders
      if (species === 'bot-mecha' && !isSide) {
        ctx.fillStyle = av.secondaryColor;
        drawRoundRect(-bodyW / 2 - 12, torsoTopY - 4, 22, 22, 6); ctx.fill();
        drawRoundRect(bodyW / 2 - 10, torsoTopY - 4, 22, 22, 6); ctx.fill();
      }

      // Front belly / chest core
      if (!isBack) {
        ctx.fillStyle = av.secondaryColor;
        if (isSide) {
          drawRoundRect(sideDir * 4 - 8, torsoTopY + 14, 18, 36, 9); ctx.fill();
        } else {
          drawRoundRect(-bodyW * 0.3, torsoTopY + 14, bodyW * 0.6, 38, 14); ctx.fill();
          if (species === 'bot-astro' || species === 'bot-neon') {
            ctx.fillStyle = '#22d3ee';
            ctx.beginPath(); ctx.arc(0, torsoTopY + 32, 9, 0, Math.PI * 2); ctx.fill();
          }
        }
      }

      // Dino dorsal spikes on back!
      if (species === 'dino' && (isBack || isSide)) {
        ctx.fillStyle = av.secondaryColor;
        for (let i = 0; i < 4; i++) {
          const sy2 = torsoTopY + 10 + i * 14;
          const sx2 = isSide ? -sideDir * (bodyW / 2) : 0;
          ctx.beginPath();
          ctx.moveTo(sx2, sy2 - 6); ctx.lineTo(sx2 + (isSide ? -sideDir * 14 : 0), sy2); ctx.lineTo(sx2, sy2 + 6);
          ctx.closePath(); ctx.fill();
        }
      }

      // ----- Arms -----
      const armSides = isSide ? [sideDir] : [-1, 1];
      armSides.forEach(function (side) {
        ctx.save();
        ctx.translate(isSide ? 0 : side * (bodyW / 2 + 2), torsoTopY + 12);
        ctx.rotate(side < 0 ? leftArm : rightArm);
        ctx.fillStyle = species === 'penguin' ? '#0f172a' : av.outfitColor;
        drawRoundRect(-8.5, 0, 17, species === 'penguin' ? 46 : 42, species === 'penguin' ? 12 : 8); ctx.fill();
        ctx.fillStyle = av.skinColor;
        ctx.beginPath(); ctx.arc(0, 44, 10, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });

      // Draw back prop IN FRONT when viewing the Back (180°)!
      if (isBack) drawBackPropLayer();

      // ----- Head -----
      ctx.save();
      ctx.translate(0, headCenterY);

      // Lion Mane
      if (species === 'lion') {
        ctx.fillStyle = av.secondaryColor || '#b45309';
        ctx.beginPath(); ctx.arc(0, -4, 52, 0, Math.PI * 2); ctx.fill();
      }

      // Ears
      const ears = av.ears;
      if (ears === 'human') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          ctx.fillStyle = av.skinColor; ctx.beginPath(); ctx.arc(isSide ? -sideDir * 8 : s * 39, 0, 9, 0, Math.PI * 2); ctx.fill();
        });
      } else if (ears === 'cat') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          const ex = isSide ? -sideDir * 6 : s * 22;
          ctx.fillStyle = av.skinColor;
          ctx.beginPath(); ctx.moveTo(ex - 12, -26); ctx.lineTo(ex + (s || -sideDir) * 8, -60); ctx.lineTo(ex + 14, -18); ctx.closePath(); ctx.fill();
        });
      } else if (ears === 'bunny') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          ctx.fillStyle = av.skinColor; ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(isSide ? -sideDir * 6 : s * 18, -58, 10, 28, (s || 0) * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
      } else if (ears === 'bear') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          ctx.fillStyle = av.skinColor; ctx.beginPath(); ctx.arc(isSide ? -sideDir * 8 : s * 30, -32, 13, 0, Math.PI * 2); ctx.fill();
        });
      } else if (ears === 'elf') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          const dir = isSide ? -sideDir : s;
          ctx.fillStyle = av.skinColor;
          ctx.beginPath(); ctx.moveTo(dir * 26, -4); ctx.lineTo(dir * 54, -18); ctx.lineTo(dir * 28, 12); ctx.closePath(); ctx.fill();
        });
      } else if (ears === 'antennas') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          ctx.strokeStyle = av.secondaryColor; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(s * 16, -34); ctx.lineTo(s * 24, -58); ctx.stroke();
          ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(s * 24, -60, 6.5, 0, Math.PI * 2); ctx.fill();
        });
      } else if (ears === 'horns') {
        (isSide ? [0] : [-1, 1]).forEach(function (s) {
          ctx.fillStyle = av.secondaryColor;
          ctx.beginPath(); ctx.moveTo(s * 16, -30); ctx.lineTo(s * 34, -54); ctx.lineTo(s * 30, -24); ctx.closePath(); ctx.fill();
        });
      }

      // Head Shape
      ctx.fillStyle = av.skinColor;
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 3;
      if (av.headShape === 'cube') {
        drawRoundRect(isSide ? -32 : -40, -38, isSide ? 64 : 80, 68, 16); ctx.fill(); ctx.stroke();
      } else if (av.headShape === 'star') {
        drawStar(0, -4, 48, 5); ctx.stroke();
      } else if (av.headShape === 'alien') {
        ctx.beginPath(); ctx.moveTo(0, 34); ctx.bezierCurveTo(-44, 18, -42, -42, 0, -44); ctx.bezierCurveTo(42, -42, 44, 18, 0, 34); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(0, -4, isSide ? 35 : 42, 37, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Face Features (hidden when viewing Back!)
      if (!isBack) {
        const fx = isSide ? sideDir * 16 : 0;

        // Panda black eye patches
        if (species === 'panda' && !isSide) {
          ctx.fillStyle = '#1e293b';
          ctx.beginPath(); ctx.ellipse(-14, -4, 11, 13, 0.2, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(14, -4, 11, 13, -0.2, 0, Math.PI * 2); ctx.fill();
        }

        // Frog top-mounted eyes
        if (species === 'frog') {
          (isSide ? [0] : [-1, 1]).forEach(function (s) {
            ctx.fillStyle = av.skinColor;
            ctx.beginPath(); ctx.arc(fx + s * 16, -34, 13, 0, Math.PI * 2); ctx.fill();
          });
        }

        // Eyes / Visor
        const eyes = av.eyes;
        if (eyes === 'visor') {
          ctx.fillStyle = '#1e293b';
          drawRoundRect(isSide ? fx - 14 : -30, -16, isSide ? 30 : 60, 22, 10); ctx.fill();
          ctx.fillStyle = state === 'angry' ? '#ff5470' : '#38bdf8';
          if (isSide) ctx.fillRect(fx - 4, -9, 14, 8);
          else { ctx.fillRect(-20, -9, 16, 8); ctx.fillRect(4, -9, 16, 8); }
        } else if (eyes === 'shades') {
          ctx.fillStyle = '#111827';
          if (isSide) { drawRoundRect(fx - 10, -14, 24, 15, 5); ctx.fill(); }
          else {
            drawRoundRect(-29, -14, 24, 15, 5); ctx.fill();
            drawRoundRect(5, -14, 24, 15, 5); ctx.fill();
            ctx.fillRect(-5, -9, 10, 3);
          }
        } else {
          const eList = isSide ? [0] : [-1, 1];
          eList.forEach(function (side) {
            const ex = isSide ? fx : side * 14;
            const ey = species === 'frog' ? -34 : -4;
            if (eyes === 'happy' || state === 'dance') {
              ctx.strokeStyle = species === 'panda' ? '#fff' : '#1f2a44'; ctx.lineWidth = 4; ctx.lineCap = 'round';
              ctx.beginPath(); ctx.arc(ex, ey + 2, 6.5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
            } else if (eyes === 'stars') {
              ctx.fillStyle = '#f59e0b'; drawStar(ex, ey, 8, 5);
            } else if (eyes === 'wink' && side === 1) {
              ctx.strokeStyle = species === 'panda' ? '#fff' : '#1f2a44'; ctx.lineWidth = 4; ctx.lineCap = 'round';
              ctx.beginPath(); ctx.moveTo(ex - 7, ey); ctx.lineTo(ex + 7, ey); ctx.stroke();
            } else {
              ctx.fillStyle = species === 'panda' ? '#fff' : '#1f2a44';
              ctx.beginPath(); ctx.ellipse(ex, ey, 5.5, 6.8, 0, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex - 1.5, ey - 2, 2.2, 0, Math.PI * 2); ctx.fill();
            }
          });
        }

        // Species snouts / beaks / whiskers
        if (species === 'penguin') {
          ctx.fillStyle = '#ff9b26';
          ctx.beginPath();
          if (isSide) { ctx.moveTo(fx + sideDir * 12, 2); ctx.lineTo(fx + sideDir * 30, 8); ctx.lineTo(fx + sideDir * 12, 14); }
          else { ctx.moveTo(-10, 4); ctx.lineTo(10, 4); ctx.lineTo(0, 18); }
          ctx.closePath(); ctx.fill();
        } else if (species === 'cat' || species === 'fox') {
          ctx.strokeStyle = '#6c3430'; ctx.lineWidth = 2;
          if (!isSide) {
            [-1, 1].forEach(function (s) {
              ctx.beginPath(); ctx.moveTo(s * 14, 7); ctx.lineTo(s * 34, 4); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(s * 14, 12); ctx.lineTo(s * 32, 14); ctx.stroke();
            });
          }
          ctx.fillStyle = '#ff6b81';
          ctx.beginPath(); ctx.arc(fx, 6, 4.5, 0, Math.PI * 2); ctx.fill();
        } else if (species === 'bunny') {
          ctx.fillStyle = '#fff'; ctx.fillRect(fx - 4, 10, 8, 7);
          ctx.strokeStyle = '#6c3430'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(fx, 5, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
        } else {
          ctx.strokeStyle = '#6c3430'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
          if (state === 'angry') {
            ctx.strokeStyle = '#d90429';
            ctx.beginPath(); ctx.arc(fx, 18, 8, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
          } else {
            ctx.beginPath(); ctx.arc(fx, 6, 8, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
          }
        }
      } else {
        // Back of head hair band / neat detail
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.beginPath(); ctx.arc(0, 6, 20, 0, Math.PI); ctx.fill();
      }

      // Headgear / Hair (visible from all 4 angles!)
      const hg = av.headgear;
      if (hg === 'smooth') {
        ctx.fillStyle = '#3b2f2f';
        ctx.beginPath(); ctx.arc(0, -14, isSide ? 35 : 39, Math.PI, 0); ctx.closePath(); ctx.fill();
      } else if (hg === 'spiky') {
        ctx.fillStyle = '#3b2f2f';
        ctx.beginPath(); ctx.moveTo(-34, -18); ctx.lineTo(-24, -50); ctx.lineTo(-10, -34); ctx.lineTo(0, -56); ctx.lineTo(12, -34); ctx.lineTo(26, -50); ctx.lineTo(34, -18); ctx.closePath(); ctx.fill();
      } else if (hg === 'curly') {
        ctx.fillStyle = '#4a3525';
        [-22, -8, 6, 20].forEach(function (cx, idx) {
          ctx.beginPath(); ctx.arc(cx, -34 + (idx % 2) * -4, 13, 0, Math.PI * 2); ctx.fill();
        });
      } else if (hg === 'crown') {
        ctx.fillStyle = '#ffd43b'; ctx.strokeStyle = '#d99100'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-24, -33); ctx.lineTo(-27, -60); ctx.lineTo(-10, -45); ctx.lineTo(0, -64); ctx.lineTo(10, -45); ctx.lineTo(27, -60); ctx.lineTo(24, -33); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (hg === 'cap') {
        ctx.fillStyle = av.secondaryColor;
        ctx.beginPath(); ctx.arc(0, -24, isSide ? 32 : 35, Math.PI, 0); ctx.closePath(); ctx.fill();
        if (!isBack) {
          ctx.fillRect(isSide ? (sideDir > 0 ? 0 : -46) : -10, -28, 46, 9);
        }
      } else if (hg === 'wizard') {
        ctx.fillStyle = '#3b2896';
        ctx.beginPath(); ctx.ellipse(0, -32, 44, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-26, -34); ctx.lineTo(6, -88); ctx.lineTo(26, -34); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd43b'; drawStar(-2, -52, 6, 5);
      } else if (hg === 'graduation') {
        ctx.fillStyle = '#111827';
        ctx.fillRect(-24, -44, 48, 12);
        ctx.beginPath(); ctx.moveTo(-46, -44); ctx.lineTo(0, -56); ctx.lineTo(46, -44); ctx.lineTo(0, -32); ctx.closePath(); ctx.fill();
      }

      ctx.restore(); // head
      ctx.restore(); // char
    }

    /* ---------------- Character Drawing ---------------- */
    function drawCharacter(dt) {
      const theme = config.theme.colors;
      const accId = config.accessory ? config.accessory.id : 'none';

      if (loopDanceId) {
        state = 'dance';
        activeDanceId = loopDanceId;
      } else if (state !== 'idle') {
        stateTimer -= dt;
        if (stateTimer <= 0) {
          state = 'idle';
          stateTimer = 0;
        }
      }

      let tx = 0, ty = 0, sx = 1, sy = 1, rot = 0;
      let leftArm = -0.35 + Math.sin(clock * 2.5) * 0.12;
      let rightArm = 0.35 - Math.sin(clock * 2.5) * 0.12;
      let legSwing = 0, flipSpin = 1, flame = false;

      if (state === 'idle') {
        const b = Math.sin(clock * 3.1);
        ty = -Math.abs(b) * 7;
        sx = 1 + b * 0.03;
        sy = 1 - b * 0.03;
        if (liveLimbPose) {
          leftArm = -0.25 - (liveLimbPose.leftArm || 0) * 2.15;
          rightArm = 0.25 + (liveLimbPose.rightArm || 0) * 2.15;
          legSwing = ((liveLimbPose.rightLeg || 0) - (liveLimbPose.leftLeg || 0)) * 0.55;
          rot = (liveLimbPose.torsoLean || 0) * 0.22 + (liveLimbPose.headTilt || 0) * 0.14;
          tx = (liveLimbPose.torsoLean || 0) * 18;
        }
      } else if (state === 'dance') {
        const dp = computeDancePose(activeDanceId, clock);
        tx = dp.tx; ty = dp.ty; sx = dp.sx; sy = dp.sy; rot = dp.rot;
        leftArm = dp.lArm; rightArm = dp.rArm; legSwing = dp.leg; flipSpin = dp.flip; flame = dp.flame;
      } else if (state === 'thinking') {
        tx = Math.sin(clock * 4.5) * 6;
        rot = Math.sin(clock * 3.8) * 0.11;
        ty = -Math.abs(Math.sin(clock * 3.8)) * 8;
        leftArm = -0.5 + Math.sin(clock * 5) * 0.14;
        rightArm = 1.65 + Math.sin(clock * 5) * 0.12;
      } else if (state === 'angry') {
        tx = Math.sin(clock * 46) * 10;
        rot = Math.sin(clock * 38) * 0.09;
        sx = 1.09; sy = 0.92;
        leftArm = -1.25 + Math.sin(clock * 30) * 0.18;
        rightArm = 1.25 - Math.sin(clock * 30) * 0.18;
      }

      // Render Custom Avatar if equipped/previewed!
      if (config.customAvatar) {
        drawCustomAvatar(config.customAvatar, tx, ty, sx, sy, rot, leftArm, rightArm, legSwing, flipSpin, flame);
        return;
      }

      const scale = Math.min(width / 320, height / 260) * 1.02;
      const baseX = width * 0.5;
      const baseY = height * 0.83;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      const shScale = Math.max(0.45, 1 + ty / 160);
      ctx.beginPath();
      ctx.ellipse(baseX + tx * 0.5, baseY, 44 * scale * shScale, 10 * scale * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Angry red glow aura
      if (state === 'angry') {
        const glow = ctx.createRadialGradient(baseX, baseY - 82 * scale, 12, baseX, baseY - 82 * scale, 105 * scale);
        glow.addColorStop(0, 'rgba(255,59,92,0.58)');
        glow.addColorStop(1, 'rgba(255,59,92,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(baseX, baseY - 82 * scale, 105 * scale, 0, Math.PI * 2); ctx.fill();
      }

      if (flame || (accId === 'jet-pack' && state === 'dance')) {
        ctx.fillStyle = accId === 'jet-pack' ? '#38bdf8' : '#ff922b';
        ctx.beginPath();
        ctx.moveTo(baseX + tx - 16 * scale, baseY + ty);
        ctx.lineTo(baseX + tx + 16 * scale, baseY + ty);
        ctx.lineTo(baseX + tx, baseY + ty + (36 + Math.random() * 18) * scale);
        ctx.closePath(); ctx.fill();
      }

      ctx.save();
      ctx.translate(baseX + tx, baseY + ty);
      ctx.rotate(rot);
      ctx.scale(scale * sx * flipSpin, scale * sy);

      // ----- Back Accessories (Wings, Cape, Jet Pack) -----
      if (accId === 'angel-wings' || accId === 'wings' || accId === 'phoenix-wings-gold') {
        const isPh = accId === 'phoenix-wings-gold';
        const flap = Math.sin(clock * (state === 'dance' ? 16 : 5)) * 0.28;
        [-1, 1].forEach(function (side) {
          ctx.save();
          ctx.translate(side * 22, -74);
          ctx.rotate(side * (-0.35 + flap));
          ctx.fillStyle = isPh ? 'rgba(251,191,36,0.96)' : 'rgba(255,255,255,0.96)';
          ctx.strokeStyle = isPh ? '#ea580c' : '#74c0fc';
          ctx.lineWidth = isPh ? 3.5 : 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(side * (isPh ? 52 : 44), -38, side * (isPh ? 78 : 68), -12, side * (isPh ? 54 : 46), 18);
          ctx.bezierCurveTo(side * 34, 24, side * 14, 18, 0, 12);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
        });
      }

      if (accId === 'superhero-cape' || accId === 'hero-cape') {
        const wave = Math.sin(clock * (state === 'dance' ? 14 : 4)) * 9;
        ctx.fillStyle = '#e03131';
        ctx.beginPath();
        ctx.moveTo(-24, -92); ctx.lineTo(24, -92);
        ctx.quadraticCurveTo(42 + wave, -36, 48 + wave, -6);
        ctx.quadraticCurveTo(0, -14, -48 - wave * 0.6, -6);
        ctx.quadraticCurveTo(-42, -36, -24, -92);
        ctx.closePath(); ctx.fill();
      }

      if (accId === 'jet-pack') {
        ctx.fillStyle = '#475569';
        drawRoundRect(-42, -88, 16, 42, 6); ctx.fill();
        drawRoundRect(26, -88, 16, 42, 6); ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-38, -48, 8, 8);
        ctx.fillRect(30, -48, 8, 8);
      }

      // Tail for fox / dragon
      if (theme.style === 'fox' || theme.style === 'dragon') {
        ctx.save();
        ctx.translate(22, -38);
        ctx.rotate(0.45 + Math.sin(clock * 6) * 0.2);
        ctx.fillStyle = theme.primary;
        ctx.beginPath(); ctx.ellipse(22, -10, 26, 14, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = theme.secondary;
        ctx.beginPath(); ctx.arc(40, -16, 9, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // ----- Legs -----
      [-1, 1].forEach(function (side) {
        ctx.save();
        ctx.translate(side * 15, -34);
        ctx.rotate(side * legSwing);
        ctx.fillStyle = theme.limb;
        drawRoundRect(-9, 0, 18, 28, 8); ctx.fill();
        ctx.fillStyle = theme.shoe;
        drawRoundRect(-12, 20, 26, 14, 7); ctx.fill();
        ctx.restore();
      });

      // ----- Torso -----
      ctx.fillStyle = theme.primary;
      drawRoundRect(-34, -96, 68, 66, theme.style === 'slime' ? 32 : 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.14)'; ctx.lineWidth = 3; ctx.stroke();

      ctx.fillStyle = theme.belly;
      drawRoundRect(-21, -82, 42, 40, 15); ctx.fill();

      if (accId === 'shield-badge') {
        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = '#d99100';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -78); ctx.lineTo(15, -72); ctx.lineTo(12, -52); ctx.lineTo(0, -44); ctx.lineTo(-12, -52); ctx.lineTo(-15, -72);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2d8cff';
        drawStar(0, -62, 6, 5);
      } else if (theme.style === 'hero') {
        ctx.fillStyle = theme.secondary;
        drawStar(0, -62, 12, 5);
      } else if (theme.style === 'robot') {
        ctx.fillStyle = theme.secondary;
        drawRoundRect(-14, -74, 28, 12, 4); ctx.fill();
      } else if (theme.style === 'crystal') {
        ctx.fillStyle = theme.secondary;
        ctx.beginPath();
        ctx.moveTo(0, -78); ctx.lineTo(12, -62); ctx.lineTo(0, -46); ctx.lineTo(-12, -62);
        ctx.closePath(); ctx.fill();
      }

      if (accId === 'bow-tie') {
        ctx.fillStyle = '#ff5470';
        ctx.beginPath();
        ctx.moveTo(0, -92); ctx.lineTo(-14, -100); ctx.lineTo(-14, -84); ctx.closePath();
        ctx.moveTo(0, -92); ctx.lineTo(14, -100); ctx.lineTo(14, -84); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffd43b';
        ctx.beginPath(); ctx.arc(0, -92, 4, 0, Math.PI * 2); ctx.fill();
      }

      // ----- Arms -----
      [-1, 1].forEach(function (side) {
        ctx.save();
        ctx.translate(side * 34, -84);
        ctx.rotate(side < 0 ? leftArm : rightArm);
        ctx.fillStyle = theme.limb;
        drawRoundRect(-9, 0, 18, 42, 9); ctx.fill();
        ctx.fillStyle = theme.style === 'robot' ? theme.secondary : theme.face;
        ctx.beginPath(); ctx.arc(0, 44, 11, 0, Math.PI * 2); ctx.fill();

        // Star Wand accessory in right hand
        if (accId === 'star-wand' && side === 1) {
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(0, 44); ctx.lineTo(0, 74); ctx.stroke();
          ctx.fillStyle = '#ffd43b';
          drawStar(0, 78, 11, 5);
        }
        ctx.restore();
      });

      // ----- Head -----
      ctx.save();
      ctx.translate(0, -124);

      // Theme ears/extras
      if (theme.style === 'fox' || theme.style === 'dragon') {
        [-1, 1].forEach(function (side) {
          ctx.fillStyle = theme.primary;
          ctx.beginPath();
          ctx.moveTo(side * 12, -24); ctx.lineTo(side * 34, -56); ctx.lineTo(side * 38, -14);
          ctx.closePath(); ctx.fill();
        });
      } else if (theme.style === 'panda') {
        [-1, 1].forEach(function (side) {
          ctx.fillStyle = '#1e293b';
          ctx.beginPath(); ctx.arc(side * 28, -32, 13, 0, Math.PI * 2); ctx.fill();
        });
      } else if (theme.style === 'robot') {
        ctx.strokeStyle = theme.limb; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(0, -52); ctx.stroke();
        ctx.fillStyle = state === 'angry' ? '#ff5470' : theme.secondary;
        ctx.beginPath(); ctx.arc(0, -55, 7, 0, Math.PI * 2); ctx.fill();
      }

      // Accessory ears (behind head edge)
      if (accId === 'cat-ears') {
        [-1, 1].forEach(function (side) {
          ctx.fillStyle = '#1f2a44';
          ctx.beginPath(); ctx.moveTo(side * 10, -28); ctx.lineTo(side * 32, -62); ctx.lineTo(side * 36, -20); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ff9ebb';
          ctx.beginPath(); ctx.moveTo(side * 16, -28); ctx.lineTo(side * 29, -50); ctx.lineTo(side * 30, -24); ctx.closePath(); ctx.fill();
        });
      } else if (accId === 'bunny-ears') {
        [-1, 1].forEach(function (side) {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(side * 18, -58, 10, 28, side * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#ff9ebb';
          ctx.beginPath(); ctx.ellipse(side * 18, -58, 5, 18, side * 0.14, 0, Math.PI * 2); ctx.fill();
        });
      }

      // Head shape
      ctx.fillStyle = theme.style === 'astronaut' ? '#f8fafc' : theme.primary;
      if (theme.style === 'robot') {
        drawRoundRect(-40, -38, 80, 68, 20); ctx.fill();
      } else {
        ctx.beginPath(); ctx.ellipse(0, -4, 42, 38, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 3; ctx.stroke();

      // Face / Visor
      if (theme.style === 'robot' || theme.style === 'astronaut' || theme.style === 'knight') {
        ctx.fillStyle = theme.face;
        drawRoundRect(-30, -24, 60, 42, 16); ctx.fill();
      } else {
        ctx.fillStyle = theme.face;
        ctx.beginPath(); ctx.ellipse(0, 2, 32, 26, 0, 0, Math.PI * 2); ctx.fill();
      }

      // Ninja bandana (theme or accessory)
      if (theme.style === 'ninja' || accId === 'ninja-bandana') {
        ctx.fillStyle = accId === 'ninja-bandana' ? '#e03131' : theme.accent;
        ctx.fillRect(-40, -26, 80, 11);
        ctx.beginPath();
        ctx.moveTo(38, -22);
        ctx.lineTo(58 + Math.sin(clock * 8) * 5, -30);
        ctx.lineTo(55 + Math.cos(clock * 8) * 5, -14);
        ctx.closePath(); ctx.fill();
      }

      // Eyes & expressions
      const isBlinking = state === 'idle' && (Math.sin(clock * 0.9) > 0.975);
      const eyeColor = (theme.style === 'robot' || theme.style === 'astronaut' || theme.style === 'knight')
        ? (state === 'angry' ? '#ff5470' : '#38bdf8')
        : '#1f2a44';

      [-1, 1].forEach(function (side) {
        const ex = side * 13, ey = -4;
        if (isBlinking) {
          ctx.strokeStyle = eyeColor; ctx.lineWidth = 3.5;
          ctx.beginPath(); ctx.moveTo(ex - 6, ey); ctx.lineTo(ex + 6, ey); ctx.stroke();
        } else if (state === 'dance') {
          ctx.strokeStyle = eyeColor; ctx.lineWidth = 4; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(ex, ey + 2, 6.5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        } else {
          ctx.fillStyle = eyeColor;
          ctx.beginPath(); ctx.ellipse(ex, ey, 6, 7.2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(ex - 2, ey - 2.5, 2.3, 0, Math.PI * 2); ctx.fill();
        }
        if (state === 'angry') {
          ctx.strokeStyle = '#d90429'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(ex - side * 9, ey - 10); ctx.lineTo(ex + side * 8, ey - 16); ctx.stroke();
        }
      });

      // Mouth
      ctx.strokeStyle = (theme.style === 'robot' || theme.style === 'astronaut') ? '#74c0fc' : '#6c3430';
      ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      if (state === 'dance') {
        ctx.fillStyle = '#ff6b81';
        ctx.beginPath(); ctx.arc(0, 8, 9, 0, Math.PI); ctx.fill(); ctx.stroke();
      } else if (state === 'angry') {
        ctx.strokeStyle = '#d90429';
        ctx.beginPath(); ctx.arc(0, 17, 9, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(0, 6, 8, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      }

      // ----- Head Accessories (all 24 supported!) -----
      if (accId === 'sunglasses' || accId === 'cyber-visor-neon') {
        if (accId === 'cyber-visor-neon') {
          ctx.fillStyle = '#06b6d4'; ctx.strokeStyle = '#e879f9'; ctx.lineWidth = 2.5;
          drawRoundRect(-34, -14, 68, 17, 7); ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(-26, -10, 22, 4);
        } else {
          ctx.fillStyle = '#111827';
          drawRoundRect(-28, -13, 24, 15, 5); ctx.fill();
          drawRoundRect(4, -13, 24, 15, 5); ctx.fill();
          ctx.fillRect(-4, -8, 8, 3);
          ctx.fillStyle = 'rgba(56,189,248,0.55)';
          ctx.fillRect(-23, -10, 7, 4); ctx.fillRect(9, -10, 7, 4);
        }
      } else if (accId === 'astronaut-helmet') {
        ctx.strokeStyle = 'rgba(202,240,248,0.92)';
        ctx.fillStyle = 'rgba(144,224,239,0.22)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, -4, 48, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (accId === 'headphones') {
        ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(0, -6, 44, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = '#ff5470';
        drawRoundRect(-49, -14, 13, 28, 6); ctx.fill();
        drawRoundRect(36, -14, 13, 28, 6); ctx.fill();
      } else if (accId === 'royal-crown' || accId === 'golden-crown-supreme') {
        const isSup = accId === 'golden-crown-supreme';
        ctx.fillStyle = isSup ? '#facc15' : '#ffd43b'; ctx.strokeStyle = isSup ? '#b45309' : '#d99100'; ctx.lineWidth = isSup ? 3 : 2.5;
        const sc = isSup ? 1.15 : 1;
        ctx.beginPath();
        ctx.moveTo(-24 * sc, -33); ctx.lineTo(-27 * sc, -62 * sc); ctx.lineTo(-10 * sc, -45); ctx.lineTo(0, -68 * sc); ctx.lineTo(10 * sc, -45); ctx.lineTo(27 * sc, -62 * sc); ctx.lineTo(24 * sc, -33);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = isSup ? '#22d3ee' : '#ff5470'; ctx.beginPath(); ctx.arc(0, -42, 4.8, 0, Math.PI * 2); ctx.fill();
        if (isSup) {
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath(); ctx.arc(-14, -42, 3.8, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(14, -42, 3.8, 0, Math.PI * 2); ctx.fill();
        }
      } else if (accId === 'wizard-hat') {
        ctx.fillStyle = '#3b2896';
        ctx.beginPath(); ctx.ellipse(0, -32, 44, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-26, -34); ctx.lineTo(6, -88); ctx.lineTo(26, -34); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd43b'; drawStar(-2, -52, 6, 5);
      } else if (accId === 'party-hat') {
        ctx.fillStyle = '#ff66a3';
        ctx.beginPath(); ctx.moveTo(-22, -32); ctx.lineTo(0, -78); ctx.lineTo(22, -32); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd43b'; ctx.beginPath(); ctx.arc(0, -80, 7, 0, Math.PI * 2); ctx.fill();
      } else if (accId === 'pirate-hat') {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath(); ctx.moveTo(-42, -26); ctx.quadraticCurveTo(0, -76, 42, -26); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd43b'; drawStar(0, -44, 7, 5);
      } else if (accId === 'graduation-cap') {
        ctx.fillStyle = '#111827';
        ctx.fillRect(-24, -44, 48, 12);
        ctx.beginPath(); ctx.moveTo(-46, -44); ctx.lineTo(0, -56); ctx.lineTo(46, -44); ctx.lineTo(0, -32); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(34, -44); ctx.lineTo(38, -22); ctx.stroke();
      } else if (accId === 'halo-ring' || accId === 'confetti-aura-ring') {
        const isConf = accId === 'confetti-aura-ring';
        ctx.strokeStyle = isConf ? '#e879f9' : '#ffd43b'; ctx.lineWidth = 5;
        const hy = -54 + Math.sin(clock * 4) * 3;
        ctx.beginPath(); ctx.ellipse(0, hy, isConf ? 34 : 28, 7, 0, 0, Math.PI * 2); ctx.stroke();
        if (isConf) {
          ['#22d3ee', '#fde047', '#f43f5e', '#34d399'].forEach(function (col, idx) {
            const ang = clock * 2.5 + idx * (Math.PI / 2);
            ctx.fillStyle = col;
            ctx.beginPath(); ctx.arc(Math.cos(ang) * 36, hy + Math.sin(ang) * 9, 4.5, 0, Math.PI * 2); ctx.fill();
          });
        }
      } else if (accId === 'viking-horns' || accId === 'dragon-horns') {
        ctx.fillStyle = accId === 'dragon-horns' ? '#ff5400' : '#f1f5f9';
        ctx.strokeStyle = accId === 'dragon-horns' ? '#9d0208' : '#94a3b8';
        ctx.lineWidth = 2.5;
        [-1, 1].forEach(function (side) {
          ctx.beginPath();
          ctx.moveTo(side * 24, -26);
          ctx.quadraticCurveTo(side * 56, -34, side * 42, -68);
          ctx.quadraticCurveTo(side * 34, -42, side * 14, -34);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        });
      }

      ctx.restore(); // end head
      ctx.restore(); // end char
    }

    function updateAndDrawParticles(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life -= dt;
        if (pt.life <= 0) { particles.splice(i, 1); continue; }
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        if (pt.shape !== 'puff') pt.vy += 320 * dt;
        pt.rot += pt.vrot * dt;
        const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        ctx.save(); ctx.globalAlpha = alpha; ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot); ctx.fillStyle = pt.color;
        if (pt.shape === 'rect') ctx.fillRect(-pt.size / 2, -pt.size / 3, pt.size, pt.size * 0.65);
        else if (pt.shape === 'star') drawStar(0, 0, pt.size * 0.85, 5);
        else { ctx.beginPath(); ctx.arc(0, 0, pt.size * (1.2 - alpha * 0.4), 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }

    function loop(ts) {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts; clock += dt;
      if (autoSpin) {
        autoSpinAcc += dt;
        if (autoSpinAcc >= 1.15) {
          autoSpinAcc = 0;
          rotationDeg = normDeg(rotationDeg + 90);
          notifyAngle();
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      drawStageBackground(config.stage);
      drawCharacter(dt);
      updateAndDrawParticles(dt);
      rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);

    return {
      mode: '2d',
      updateConfig: function (newCfg) { if (newCfg) config = newCfg; },
      setInteractiveRotate: function (enabled, cb) {
        interactiveRotate = Boolean(enabled);
        onAngleChange = cb || null;
        canvas.style.cursor = interactiveRotate ? 'grab' : 'default';
        notifyAngle();
      },
      rotateBy: function (deltaDeg) {
        autoSpin = false;
        const step = deltaDeg >= 0 ? 90 : -90;
        rotationDeg = normDeg((getQuadrant(rotationDeg) * 90) + step);
        notifyAngle();
      },
      setAutoSpin: function (enabled) {
        autoSpin = Boolean(enabled);
        autoSpinAcc = 0;
      },
      resetRotation: function () {
        autoSpin = false;
        rotationDeg = 0;
        notifyAngle();
      },
      getAngleLabel: getAngleLabel,
      setLimbPose: function (pose) {
        liveLimbPose = pose || null;
      },
      playThinking: function () {
        loopDanceId = null;
        state = 'thinking'; stateTimer = 1.35;
      },
      playDance: function (overrideDanceId) {
        activeDanceId = overrideDanceId || (config.dance && config.dance.id) || 'happy-hop';
        state = 'dance'; stateTimer = 1.65;
        spawnConfetti(34);
      },
      setLoopDance: function (danceId) {
        loopDanceId = danceId || null;
        if (loopDanceId) {
          activeDanceId = loopDanceId;
          state = 'dance';
        } else {
          state = 'idle';
        }
      },
      playAngry: function () {
        loopDanceId = null;
        state = 'angry'; stateTimer = 1.05;
        spawnSteam();
      },
      playBurst: function () { spawnConfetti(44); },
      resize: resize,
      dispose: function () {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (ro) ro.disconnect();
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
      }
    };
  }

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.create2DRenderer = create2DRenderer;
})(window);
