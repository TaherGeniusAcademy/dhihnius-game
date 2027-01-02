/* =========================================================
   js/renderer3d.js — Three.js 3D Articulated Character
   Full support for ALL 80 items:
   - 20 Character Models / Themes
   - 20 Distinct Celebratory Dances (one-shot + shop loop!)
   - 20 Background Stages
   - 20 Accessories
   ========================================================= */
(function (global) {
  'use strict';

  function isWebGLAvailable() {
    if (typeof global.THREE === 'undefined') return false;
    try {
      const c = document.createElement('canvas');
      return !!(global.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { return false; }
  }

  function hexToInt(hex) {
    if (!hex) return 0x2d8cff;
    return parseInt(String(hex).replace('#', ''), 16);
  }

  function create3DRenderer(container) {
    if (!isWebGLAvailable()) return global.MulAcademy.create2DRenderer(container);

    const THREE = global.THREE;
    let disposed = false;
    let rafId = null;

    container.innerHTML = '';
    const scene = new THREE.Scene();

    const width = Math.max(160, container.clientWidth || 360);
    const height = Math.max(120, container.clientHeight || 260);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 2.15, 5.9);
    camera.lookAt(0, 1.35, 0);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      return global.MulAcademy.create2DRenderer(container);
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8ecae6, 0.96));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.88);
    dirLight.position.set(4, 7, 5);
    scene.add(dirLight);
    const rimLight = new THREE.PointLight(0xffd43b, 0.65, 16);
    rimLight.position.set(-3.5, 3, -3);
    scene.add(rimLight);
    const angryLight = new THREE.PointLight(0xff3b5c, 0, 10);
    angryLight.position.set(0, 2.0, 2.6);
    scene.add(angryLight);

    const stageGroup = new THREE.Group();
    const charRoot = new THREE.Group();
    const confettiGroup = new THREE.Group();
    scene.add(stageGroup, charRoot, confettiGroup);

    let refs = {};
    let confettiItems = [];
    let stageAnims = [];
    let config = global.MulAcademy.Shop.getDefaultConfig();

    let state = 'idle';
    let stateTimer = 0;
    let loopDanceId = null;
    let activeDanceId = 'happy-hop';
    let clock = 0;
    let lastTs = performance.now();

    // Smooth 360° interactive turntable rotation state
    let interactiveRotate = false;
    let targetRotY = 0;
    let currentRotY = 0;
    let autoSpin = false;
    let dragActive = false;
    let dragStartX = 0;
    let dragStartRotY = 0;
    let onAngleChange = null;
    let liveLimbPose = null;

    function getAngleLabel() {
      const tr = function (k) { return (global.DhihniusI18n && global.DhihniusI18n.t) ? global.DhihniusI18n.t(k) : k; };
      let deg = Math.round((targetRotY * 180) / Math.PI) % 360;
      if (deg < 0) deg += 360;
      if (deg >= 45 && deg < 135) return tr('angle_right') + ' (' + deg + '°)';
      if (deg >= 135 && deg < 225) return tr('angle_back') + ' (' + deg + '°)';
      if (deg >= 225 && deg < 315) return tr('angle_left') + ' (' + deg + '°)';
      return tr('angle_front') + ' (' + deg + '°)';
    }

    function notifyAngle() {
      if (onAngleChange) onAngleChange(getAngleLabel());
    }

    const dom = renderer.domElement;
    function onPointerDown(e) {
      if (!interactiveRotate) return;
      dragActive = true;
      autoSpin = false;
      dragStartX = e.clientX;
      dragStartRotY = targetRotY;
      dom.style.cursor = 'grabbing';
      dom.setPointerCapture && dom.setPointerCapture(e.pointerId);
    }
    function onPointerMove(e) {
      if (!interactiveRotate || !dragActive) return;
      const dx = e.clientX - dragStartX;
      targetRotY = dragStartRotY + dx * 0.014;
      notifyAngle();
    }
    function onPointerUp() {
      if (!dragActive) return;
      dragActive = false;
      dom.style.cursor = interactiveRotate ? 'grab' : 'default';
    }
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);

    function clearGroup(g) {
      while (g.children.length > 0) g.remove(g.children[0]);
    }

    function buildStage(stageCfg) {
      clearGroup(stageGroup);
      stageAnims = [];
      const pal = stageCfg.palette;
      const motif = pal.motif || 'forest';

      scene.background = new THREE.Color(hexToInt(pal.skyTop));
      scene.fog = new THREE.Fog(hexToInt(pal.skyBot), 11, 28);

      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(18, 40),
        new THREE.MeshStandardMaterial({ color: hexToInt(pal.ground), roughness: 0.85 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.15;
      stageGroup.add(floor);

      const pod = new THREE.Mesh(
        new THREE.CylinderGeometry(1.55, 1.78, 0.34, 36),
        new THREE.MeshStandardMaterial({ color: hexToInt(pal.platform), roughness: 0.32, metalness: 0.25 })
      );
      pod.position.y = 0.02;
      stageGroup.add(pod);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.62, 0.075, 12, 48),
        new THREE.MeshBasicMaterial({ color: hexToInt(pal.accent) })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.2;
      stageGroup.add(ring);

      if (motif === 'forest') {
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8d5524 });
        const leafMat = new THREE.MeshStandardMaterial({ color: hexToInt(pal.accent), roughness: 0.8 });
        [[-3.6, -2.5, 1.0], [3.8, -2.9, 1.1], [-2.2, -4.6, 0.85], [2.4, -4.8, 0.9]].forEach(function (t) {
          const g = new THREE.Group();
          const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.3, 8), trunkMat); tr.position.y = 0.5;
          const lf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), leafMat); lf.position.y = 1.5;
          g.add(tr, lf); g.position.set(t[0], 0, t[1]); g.scale.setScalar(t[2]); stageGroup.add(g);
        });
      } else if (motif === 'classroom') {
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(5.6, 2.5, 0.16),
          new THREE.MeshStandardMaterial({ color: 0x2b6b45, roughness: 0.8 })
        );
        board.position.set(0, 2.2, -3.8);
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(5.9, 2.75, 0.12),
          new THREE.MeshStandardMaterial({ color: 0x5c3d1e })
        );
        frame.position.set(0, 2.2, -3.86);
        stageGroup.add(frame, board);
      } else if (motif === 'space' || motif === 'mars' || motif === 'castle') {
        const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        for (let i = 0; i < 36; i++) {
          const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.06 + Math.random() * 0.08, 0), starMat);
          st.position.set((Math.random() - 0.5) * 14, 0.6 + Math.random() * 5.2, -3 - Math.random() * 6);
          stageGroup.add(st);
          stageAnims.push({ mesh: st, type: 'spin', speed: 0.8 + Math.random() * 1.4 });
        }
        if (motif === 'space') {
          const pg = new THREE.Group();
          pg.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 20), new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x3b0764 })));
          const pr = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 8, 36), new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
          pr.rotation.x = Math.PI * 0.38; pg.add(pr);
          pg.position.set(-3.4, 3.2, -5.2); stageGroup.add(pg);
          stageAnims.push({ mesh: pg, type: 'spin', speed: 0.35 });
        }
      } else if (motif === 'city') {
        for (let i = -3; i <= 3; i++) {
          const bh = 1.6 + Math.abs((i * 19) % 3) * 1.1;
          const bld = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, bh, 0.95),
            new THREE.MeshStandardMaterial({ color: 0x1e1b4b, emissive: i % 2 === 0 ? 0x0891b2 : 0xbe185d, emissiveIntensity: 0.28 })
          );
          bld.position.set(i * 1.5, bh / 2 - 0.1, -4.6);
          stageGroup.add(bld);
        }
      } else if (motif === 'ocean' || motif === 'snow' || motif === 'sakura' || motif === 'autumn') {
        const pCol = motif === 'snow' ? 0xffffff : (motif === 'sakura' ? 0xffb3d9 : (motif === 'autumn' ? 0xf97316 : 0xcaf0f8));
        const pMat = new THREE.MeshBasicMaterial({ color: pCol, transparent: true, opacity: motif === 'ocean' ? 0.55 : 0.85 });
        for (let i = 0; i < 24; i++) {
          const p = new THREE.Mesh(new THREE.SphereGeometry(motif === 'ocean' ? 0.12 : 0.08, 8, 8), pMat);
          p.position.set((Math.random() - 0.5) * 9, Math.random() * 4.5, -1.2 - Math.random() * 4);
          stageGroup.add(p);
          stageAnims.push({ mesh: p, type: motif === 'ocean' ? 'bubble' : 'fall', speed: 0.4 + Math.random() * 0.6 });
        }
      } else if (motif === 'rainbow') {
        const cols = [0xff5470, 0xff9b26, 0xffd43b, 0x16c47f, 0x2d8cff, 0x845ef7];
        cols.forEach(function (c, i) {
          const arc = new THREE.Mesh(
            new THREE.TorusGeometry(3.8 - i * 0.22, 0.11, 8, 40, Math.PI),
            new THREE.MeshBasicMaterial({ color: c })
          );
          arc.position.set(0, 0.1, -4.8);
          stageGroup.add(arc);
        });
      } else if (motif === 'stadium') {
        const cols = [0xff5470, 0xffd43b, 0x16c47f, 0x845ef7];
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 8), new THREE.MeshStandardMaterial({ color: 0xf1f5f9 }));
          pole.position.set(Math.cos(ang) * 4.5, 1.25, Math.sin(ang) * 3.8 - 2);
          const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 0.06), new THREE.MeshStandardMaterial({ color: cols[i % cols.length] }));
          flag.position.set(Math.cos(ang) * 4.5 + 0.38, 2.45, Math.sin(ang) * 3.8 - 2);
          stageGroup.add(pole, flag);
          stageAnims.push({ mesh: flag, type: 'wave', baseY: flag.position.y, phase: i });
        }
      } else if (motif === 'volcano' || motif === 'desert') {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(2.6, 3.6, 4),
          new THREE.MeshStandardMaterial({ color: motif === 'volcano' ? 0x2b1d1d : 0xd4a373, roughness: 0.85 })
        );
        peak.position.set(-2.6, 1.6, -4.6);
        stageGroup.add(peak);
      } else if (motif === 'candy') {
        [[-3.0, -3.2, 0xff66a3], [3.1, -3.4, 0x38bdf8]].forEach(function (lp) {
          const st = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
          st.position.set(lp[0], 0.9, lp[1]);
          const hd = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 16), new THREE.MeshStandardMaterial({ color: lp[2], roughness: 0.3 }));
          hd.position.set(lp[0], 2.1, lp[1]);
          stageGroup.add(st, hd);
        });
      }
    }

    function buildCharacter(themeCfg, accCfg) {
      clearGroup(charRoot);
      refs = {};

      const c = themeCfg.colors;
      const matPrimary = new THREE.MeshStandardMaterial({
        color: hexToInt(c.primary),
        roughness: c.style === 'robot' || c.style === 'crystal' ? 0.25 : 0.48,
        metalness: c.style === 'robot' ? 0.62 : (c.style === 'crystal' ? 0.42 : 0.08)
      });
      const matSecondary = new THREE.MeshStandardMaterial({ color: hexToInt(c.secondary), roughness: 0.35, metalness: 0.2 });
      const matAccent = new THREE.MeshStandardMaterial({ color: hexToInt(c.accent), roughness: 0.4 });
      const matFace = new THREE.MeshStandardMaterial({ color: hexToInt(c.face), roughness: 0.55 });
      const matBelly = new THREE.MeshStandardMaterial({ color: hexToInt(c.belly), roughness: 0.5 });
      const matLimb = new THREE.MeshStandardMaterial({ color: hexToInt(c.limb), roughness: 0.48 });
      const matShoe = new THREE.MeshStandardMaterial({ color: hexToInt(c.shoe), roughness: 0.5 });

      const bodyGroup = new THREE.Group();
      charRoot.add(bodyGroup);
      refs.bodyGroup = bodyGroup;

      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 1.05, 20), matPrimary);
      torso.position.y = 1.05;
      bodyGroup.add(torso);

      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 14), matBelly);
      belly.scale.set(0.92, 0.96, 0.45);
      belly.position.set(0, 1.04, 0.42);
      bodyGroup.add(belly);

      const accId = accCfg ? accCfg.id : 'none';

      if (accId === 'shield-badge') {
        const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.14, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xffd43b, metalness: 0.65, roughness: 0.25 }));
        shield.rotation.x = Math.PI / 2;
        shield.position.set(0, 1.08, 0.62);
        bodyGroup.add(shield);
      } else {
        const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), matSecondary);
        emblem.position.set(0, 1.08, 0.62);
        bodyGroup.add(emblem);
      }

      if (accId === 'bow-tie') {
        const bow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.12), new THREE.MeshStandardMaterial({ color: 0xff5470 }));
        bow.position.set(0, 1.5, 0.5);
        bodyGroup.add(bow);
      }

      // Legs
      refs.leftLeg = new THREE.Group();
      refs.rightLeg = new THREE.Group();
      [[-0.27, refs.leftLeg], [0.27, refs.rightLeg]].forEach(function (pair) {
        pair[1].position.set(pair[0], 0.62, 0);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.44, 12), matLimb); leg.position.y = -0.22;
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.44), matShoe); shoe.position.set(0, -0.4, 0.08);
        pair[1].add(leg, shoe); bodyGroup.add(pair[1]);
      });

      // Arms
      refs.leftArm = new THREE.Group();
      refs.rightArm = new THREE.Group();
      [[-0.68, refs.leftArm, -1], [0.68, refs.rightArm, 1]].forEach(function (pair) {
        pair[1].position.set(pair[0], 1.4, 0);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.56, 12), matLimb); arm.position.y = -0.28;
        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), c.style === 'robot' ? matSecondary : matFace); hand.position.y = -0.58;
        pair[1].add(arm, hand);
        if (accId === 'star-wand' && pair[2] === 1) {
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 8), new THREE.MeshStandardMaterial({ color: 0xd97706 }));
          rod.position.y = -0.9;
          const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: 0xffd43b }));
          star.position.y = -1.25;
          pair[1].add(rod, star);
        }
        bodyGroup.add(pair[1]);
      });

      // Head
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.98, 0);
      bodyGroup.add(headGroup);
      refs.headGroup = headGroup;

      const headGeo = c.style === 'robot' ? new THREE.BoxGeometry(1.08, 0.96, 0.94) : new THREE.SphereGeometry(0.62, 24, 24);
      headGroup.add(new THREE.Mesh(headGeo, c.style === 'astronaut' ? new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }) : matPrimary));

      const faceMesh = new THREE.Mesh(
        c.style === 'robot' || c.style === 'astronaut' || c.style === 'knight' ? new THREE.BoxGeometry(0.84, 0.56, 0.32) : new THREE.SphereGeometry(0.47, 18, 18),
        matFace
      );
      faceMesh.position.set(0, -0.02, c.style === 'robot' ? 0.38 : 0.25);
      headGroup.add(faceMesh);

      const eyeMat = new THREE.MeshBasicMaterial({
        color: (c.style === 'robot' || c.style === 'astronaut' || c.style === 'knight') ? 0x38bdf8 : 0x1f2a44
      });
      [-0.2, 0.2].forEach(function (ex) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), eyeMat);
        eye.position.set(ex, 0.04, c.style === 'robot' ? 0.54 : 0.67);
        headGroup.add(eye);
      });
      refs.eyeMat = eyeMat;
      refs.baseEyeColor = eyeMat.color.getHex();

      refs.brows = new THREE.Group();
      const browMat = new THREE.MeshBasicMaterial({ color: 0xd90429 });
      [-1, 1].forEach(function (side) {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.06), browMat);
        brow.position.set(side * 0.2, 0.2, c.style === 'robot' ? 0.56 : 0.69);
        brow.rotation.z = side * 0.42;
        refs.brows.add(brow);
      });
      refs.brows.visible = false;
      headGroup.add(refs.brows);

      // Theme ears/extras
      if (c.style === 'fox' || c.style === 'dragon') {
        [-1, 1].forEach(function (side) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.46, 6), matPrimary);
          ear.position.set(side * 0.38, 0.58, 0); ear.rotation.z = -side * 0.25; headGroup.add(ear);
        });
      } else if (c.style === 'panda') {
        [-1, 1].forEach(function (side) {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), matSecondary);
          ear.position.set(side * 0.42, 0.48, 0); headGroup.add(ear);
        });
      } else if (c.style === 'robot') {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 8), matLimb); ant.position.y = 0.62;
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), matSecondary); tip.position.y = 0.82;
        headGroup.add(ant, tip);
      }

      if (c.style === 'ninja' || accId === 'ninja-bandana') {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.61, 0.61, 0.16, 20), accId === 'ninja-bandana' ? new THREE.MeshStandardMaterial({ color: 0xe03131 }) : matAccent);
        band.position.y = 0.25; headGroup.add(band);
      }

      // ---- All 24 Accessories ----
      if (accId === 'royal-crown' || accId === 'golden-crown-supreme') {
        const crown = new THREE.Group();
        const isSup = accId === 'golden-crown-supreme';
        const goldMat = new THREE.MeshStandardMaterial({ color: isSup ? 0xfacc15 : 0xffd43b, metalness: 0.85, roughness: 0.16, emissive: isSup ? 0xca8a04 : 0x000000, emissiveIntensity: isSup ? 0.3 : 0 });
        const sc = isSup ? 1.18 : 1.0;
        crown.add(new THREE.Mesh(new THREE.CylinderGeometry(0.38 * sc, 0.35 * sc, 0.24 * sc, 16), goldMat));
        for (let i = 0; i < (isSup ? 7 : 5); i++) {
          const cnt = isSup ? 7 : 5;
          const ang = (i / cnt) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11 * sc, 0.34 * sc, 6), goldMat);
          sp.position.set(Math.cos(ang) * 0.3 * sc, 0.26 * sc, Math.sin(ang) * 0.3 * sc); crown.add(sp);
          if (isSup) {
            const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.065), new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x22d3ee : 0xf43f5e }));
            gem.position.set(Math.cos(ang) * 0.36 * sc, 0.05, Math.sin(ang) * 0.36 * sc); crown.add(gem);
          }
        }
        crown.position.y = c.style === 'robot' ? 0.58 : 0.66; headGroup.add(crown);
      } else if (accId === 'sunglasses' || accId === 'cyber-visor-neon') {
        const isCyber = accId === 'cyber-visor-neon';
        const darkMat = new THREE.MeshStandardMaterial({ color: isCyber ? 0x06b6d4 : 0x0f172a, roughness: 0.12, metalness: 0.7, emissive: isCyber ? 0x22d3ee : 0x000000, emissiveIntensity: isCyber ? 0.55 : 0 });
        const z = c.style === 'robot' ? 0.55 : 0.68;
        if (isCyber) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.12), darkMat);
          bar.position.set(0, 0.05, z); headGroup.add(bar);
        } else {
          [-0.22, 0.22].forEach(function (lx) {
            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.08), darkMat);
            lens.position.set(lx, 0.04, z); headGroup.add(lens);
          });
        }
      } else if (accId === 'wizard-hat') {
        const wizMat = new THREE.MeshStandardMaterial({ color: 0x3b2896, roughness: 0.6 });
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.78, 0.08, 22), wizMat); brim.position.y = 0.56;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.05, 16), wizMat); cone.position.y = 1.08;
        headGroup.add(brim, cone);
      } else if (accId === 'party-hat') {
        const ph = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 14), new THREE.MeshStandardMaterial({ color: 0xff66a3 }));
        ph.position.y = 0.86;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffd43b }));
        ball.position.y = 1.32;
        headGroup.add(ph, ball);
      } else if (accId === 'pirate-hat') {
        const pir = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.58, 0.28, 3), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
        pir.position.y = 0.62;
        headGroup.add(pir);
      } else if (accId === 'graduation-cap') {
        const capMat = new THREE.MeshStandardMaterial({ color: 0x111827 });
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.95), capMat);
        top.position.y = 0.68; top.rotation.y = Math.PI / 4;
        headGroup.add(top);
      } else if (accId === 'halo-ring' || accId === 'confetti-aura-ring') {
        const isConf = accId === 'confetti-aura-ring';
        const halo = new THREE.Mesh(new THREE.TorusGeometry(isConf ? 0.56 : 0.45, 0.06, 10, 28), new THREE.MeshBasicMaterial({ color: isConf ? 0xe879f9 : 0xffd43b }));
        halo.rotation.x = Math.PI / 2; halo.position.y = 0.94;
        if (isConf) {
          const colors = [0x22d3ee, 0xfde047, 0xf43f5e, 0x34d399];
          for (let ci = 0; ci < 6; ci++) {
            const ang = (ci / 6) * Math.PI * 2;
            const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: colors[ci % colors.length] }));
            st.position.set(Math.cos(ang) * 0.6, Math.sin(ang) * 0.6, 0); halo.add(st);
          }
        }
        headGroup.add(halo);
        refs.halo = halo;
      } else if (accId === 'headphones') {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.06, 8, 28, Math.PI), new THREE.MeshStandardMaterial({ color: 0x1f2937 }));
        headGroup.add(band);
        [-0.68, 0.68].forEach(function (hx) {
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0xff5470 }));
          cup.rotation.z = Math.PI / 2; cup.position.set(hx, 0, 0); headGroup.add(cup);
        });
      } else if (accId === 'cat-ears') {
        [-1, 1].forEach(function (side) {
          const e = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 4), new THREE.MeshStandardMaterial({ color: 0x1f2a44 }));
          e.position.set(side * 0.36, 0.58, 0); e.rotation.z = -side * 0.2; headGroup.add(e);
        });
      } else if (accId === 'bunny-ears') {
        [-1, 1].forEach(function (side) {
          const e = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 10), new THREE.MeshStandardMaterial({ color: 0xffffff }));
          e.position.set(side * 0.24, 0.82, 0); e.rotation.z = -side * 0.15; headGroup.add(e);
        });
      } else if (accId === 'viking-horns' || accId === 'dragon-horns') {
        const hCol = accId === 'dragon-horns' ? 0xff5400 : 0xf1f5f9;
        [-1, 1].forEach(function (side) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.55, 8), new THREE.MeshStandardMaterial({ color: hCol }));
          horn.position.set(side * 0.52, 0.48, 0); horn.rotation.z = -side * 0.95; headGroup.add(horn);
        });
      } else if (accId === 'astronaut-helmet') {
        const glass = new THREE.Mesh(
          new THREE.SphereGeometry(0.76, 22, 22),
          new THREE.MeshStandardMaterial({ color: 0xcaf0f8, transparent: true, opacity: 0.28, roughness: 0.1 })
        );
        headGroup.add(glass);
      } else if (accId === 'angel-wings' || accId === 'wings' || accId === 'phoenix-wings-gold') {
        const isPh = accId === 'phoenix-wings-gold';
        const wingMat = new THREE.MeshStandardMaterial({ color: isPh ? 0xf59e0b : 0xffffff, emissive: isPh ? 0xea580c : 0x74c0fc, emissiveIntensity: isPh ? 0.55 : 0.35 });
        refs.wings = [];
        [-1, 1].forEach(function (side) {
          const wg = new THREE.Group();
          const w1 = new THREE.Mesh(new THREE.BoxGeometry(isPh ? 1.1 : 0.88, isPh ? 0.54 : 0.44, 0.08), wingMat);
          w1.position.set(side * (isPh ? 0.56 : 0.46), 0.14, 0); w1.rotation.z = side * 0.28;
          wg.add(w1); wg.position.set(side * 0.32, 1.25, -0.45); bodyGroup.add(wg);
          refs.wings.push({ g: wg, side: side });
        });
      } else if (accId === 'superhero-cape' || accId === 'hero-cape') {
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.18, 0.08), new THREE.MeshStandardMaterial({ color: 0xe03131 }));
        cape.position.set(0, 1.0, -0.52); cape.rotation.x = 0.22; bodyGroup.add(cape);
        refs.cape = cape;
      } else if (accId === 'jet-pack') {
        const jpMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.3 });
        [-0.25, 0.25].forEach(function (jx) {
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.72, 12), jpMat);
          tank.position.set(jx, 1.08, -0.58); bodyGroup.add(tank);
        });
      }
    }

    function spawnConfetti3D(count) {
      const cols = [0xffd43b, 0xff5470, 0x16c47f, 0x2d8cff, 0x845ef7, 0xff9b26];
      const geo = new THREE.BoxGeometry(0.14, 0.08, 0.04);
      for (let i = 0; i < (count || 28); i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length] }));
        m.position.set((Math.random() - 0.5) * 0.6, 1.9, (Math.random() - 0.5) * 0.6);
        confettiGroup.add(m);
        confettiItems.push({ mesh: m, vx: (Math.random() - 0.5) * 4.2, vy: 2.5 + Math.random() * 3.4, vz: (Math.random() - 0.5) * 4.2, life: 1.4 + Math.random() * 0.5 });
      }
    }

    function buildCustomAvatar3D(av) {
      clearGroup(charRoot);
      refs = {};

      const legMult = av.legLength === 'short' ? 0.62 : (av.legLength === 'long' ? 1.48 : 1.0);
      const legLen = 0.44 * legMult;
      const bodySX = av.bodyStyle === 'slim' ? 0.78 : (av.bodyStyle === 'chubby' ? 1.28 : 1.0);
      const hipY = legLen + 0.18;
      const torsoY = hipY + 0.44;
      const headY = torsoY + 0.9;

      const matSkin = new THREE.MeshStandardMaterial({ color: hexToInt(av.skinColor), roughness: 0.5 });
      const matOutfit = new THREE.MeshStandardMaterial({ color: hexToInt(av.outfitColor), roughness: 0.45 });
      const matSec = new THREE.MeshStandardMaterial({ color: hexToInt(av.secondaryColor), roughness: 0.35, metalness: 0.2 });
      const matShoe = new THREE.MeshStandardMaterial({ color: hexToInt(av.shoeColor), roughness: 0.5 });

      const bodyGroup = new THREE.Group();
      charRoot.add(bodyGroup);
      refs.bodyGroup = bodyGroup;

      // Legs
      refs.leftLeg = new THREE.Group();
      refs.rightLeg = new THREE.Group();
      [[-0.25 * bodySX, refs.leftLeg], [0.25 * bodySX, refs.rightLeg]].forEach(function (pair) {
        pair[1].position.set(pair[0], hipY, 0);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, legLen, 12), matOutfit);
        leg.position.y = -legLen / 2;
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.44), matShoe);
        shoe.position.set(0, -legLen, 0.08);
        pair[1].add(leg, shoe); bodyGroup.add(pair[1]);
      });

      // Torso (scales with bodyStyle!)
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.54 * bodySX, 0.62 * bodySX, 1.0, 20), matOutfit);
      torso.position.y = torsoY;
      bodyGroup.add(torso);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42 * bodySX, 16, 14), matSec);
      belly.scale.set(0.88, 0.9, 0.4);
      belly.position.set(0, torsoY, 0.38 * bodySX);
      bodyGroup.add(belly);

      // Arms
      refs.leftArm = new THREE.Group();
      refs.rightArm = new THREE.Group();
      [[-0.64 * bodySX, refs.leftArm], [0.64 * bodySX, refs.rightArm]].forEach(function (pair) {
        pair[1].position.set(pair[0], torsoY + 0.34, 0);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.56, 12), matOutfit); arm.position.y = -0.28;
        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), matSkin); hand.position.y = -0.58;
        pair[1].add(arm, hand); bodyGroup.add(pair[1]);
      });

      // Back Props / Tails
      const bp = av.backProp;
      if (bp === 'wings') {
        const wingMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x74c0fc, emissiveIntensity: 0.35 });
        refs.wings = [];
        [-1, 1].forEach(function (side) {
          const wg = new THREE.Group();
          const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.44, 0.08), wingMat);
          w1.position.set(side * 0.46, 0.14, 0); w1.rotation.z = side * 0.28;
          wg.add(w1); wg.position.set(side * 0.3 * bodySX, torsoY + 0.18, -0.45 * bodySX);
          bodyGroup.add(wg); refs.wings.push({ g: wg, side: side });
        });
      } else if (bp === 'cape') {
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.95 * bodySX, 1.15, 0.08), matSec);
        cape.position.set(0, torsoY - 0.05, -0.5 * bodySX); cape.rotation.x = 0.22;
        bodyGroup.add(cape); refs.cape = cape;
      } else if (bp === 'jetpack') {
        const jpMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.3 });
        [-0.24, 0.24].forEach(function (jx) {
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.72, 12), jpMat);
          tank.position.set(jx, torsoY + 0.04, -0.52 * bodySX); bodyGroup.add(tank);
        });
      } else if (bp === 'cat-tail' || bp === 'fox-tail' || bp === 'dragon-tail') {
        const rad = bp === 'fox-tail' ? 0.22 : (bp === 'dragon-tail' ? 0.16 : 0.09);
        const tail = new THREE.Mesh(new THREE.ConeGeometry(rad, 0.9, 10), matOutfit);
        tail.position.set(0, hipY + 0.15, -0.68 * bodySX); tail.rotation.x = -0.95; bodyGroup.add(tail);
      } else if (bp === 'bunny-tail') {
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), new THREE.MeshStandardMaterial({ color: 0xffffff }));
        pom.position.set(0, hipY + 0.1, -0.52 * bodySX); bodyGroup.add(pom);
      }

      // Lion mane / Dino dorsal spikes / Mecha shoulders / Panda patches
      const sp = av.species || 'classic';
      if (sp === 'bot-mecha') {
        [-0.7, 0.7].forEach(function (sx) {
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.42), matSec);
          pad.position.set(sx * bodySX, torsoY + 0.4, 0); bodyGroup.add(pad);
        });
      } else if (sp === 'bot-astro' || sp === 'bot-neon') {
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
        core.position.set(0, torsoY + 0.05, 0.56 * bodySX); bodyGroup.add(core);
      } else if (sp === 'dino') {
        for (let i = 0; i < 4; i++) {
          const spk = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 4), matSec);
          spk.position.set(0, hipY + 0.1 + i * 0.28, -0.56 * bodySX); spk.rotation.x = -Math.PI / 2;
          bodyGroup.add(spk);
        }
      }

      // Head
      const headGroup = new THREE.Group();
      headGroup.position.set(0, headY, 0);
      bodyGroup.add(headGroup);
      refs.headGroup = headGroup;

      if (sp === 'lion') {
        const mane = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.22, 10, 18), new THREE.MeshStandardMaterial({ color: hexToInt(av.secondaryColor || '#b45309'), roughness: 0.75 }));
        mane.position.z = -0.08; headGroup.add(mane);
      }

      let headGeo = new THREE.SphereGeometry(0.6, 24, 24);
      if (av.headShape === 'cube') headGeo = new THREE.BoxGeometry(1.04, 0.92, 0.9);
      else if (av.headShape === 'star') headGeo = new THREE.OctahedronGeometry(0.66, 0);
      else if (av.headShape === 'alien') headGeo = new THREE.SphereGeometry(0.58, 22, 22);
      const headMesh = new THREE.Mesh(headGeo, matSkin);
      if (av.headShape === 'cat') headMesh.scale.set(1.12, 0.92, 0.95);
      else if (av.headShape === 'alien') headMesh.scale.set(0.95, 1.15, 0.92);
      headGroup.add(headMesh);

      if (sp === 'panda') {
        const pMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
        [-0.22, 0.22].forEach(function (px) {
          const patch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), pMat);
          patch.scale.set(0.9, 1.1, 0.4); patch.position.set(px, 0.04, 0.5); headGroup.add(patch);
        });
      } else if (sp === 'penguin') {
        const beak = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 4), new THREE.MeshStandardMaterial({ color: 0xff9b26 }));
        beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.08, 0.66); headGroup.add(beak);
      } else if (sp === 'frog') {
        [-0.28, 0.28].forEach(function (fx) {
          const bump = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), matSkin);
          bump.position.set(fx, 0.48, 0.14); headGroup.add(bump);
        });
      }

      // Eyes / Face
      const zEye = av.headShape === 'cube' ? 0.46 : 0.56;
      const eyeMat = new THREE.MeshBasicMaterial({ color: av.eyes === 'stars' ? 0xf59e0b : (av.eyes === 'visor' ? 0x38bdf8 : 0x1f2a44) });
      refs.eyeMat = eyeMat;
      refs.baseEyeColor = eyeMat.color.getHex();

      if (av.eyes === 'visor') {
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.34, 0.18), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
        visor.position.set(0, 0.04, zEye - 0.04); headGroup.add(visor);
        [-0.2, 0.2].forEach(function (ex) {
          const led = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.08), eyeMat);
          led.position.set(ex, 0.04, zEye + 0.06); headGroup.add(led);
        });
      } else if (av.eyes === 'shades') {
        const dk = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.6, roughness: 0.15 });
        [-0.22, 0.22].forEach(function (ex) {
          const lens = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), dk);
          lens.position.set(ex, 0.04, zEye + 0.02); headGroup.add(lens);
        });
      } else {
        [-0.2, 0.2].forEach(function (ex, i) {
          const eye = new THREE.Mesh(av.eyes === 'stars' ? new THREE.OctahedronGeometry(0.11, 0) : new THREE.SphereGeometry(0.085, 12, 12), eyeMat);
          if (av.eyes === 'wink' && i === 1) eye.scale.set(1.2, 0.25, 1);
          eye.position.set(ex, 0.04, zEye); headGroup.add(eye);
        });
      }

      refs.brows = new THREE.Group();
      const browMat = new THREE.MeshBasicMaterial({ color: 0xd90429 });
      [-1, 1].forEach(function (side) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.06), browMat);
        b.position.set(side * 0.2, 0.2, zEye + 0.04); b.rotation.z = side * 0.42; refs.brows.add(b);
      });
      refs.brows.visible = false; headGroup.add(refs.brows);

      // Ears
      if (av.ears === 'human') {
        [-1, 1].forEach(function (s) {
          const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), matSkin);
          e.position.set(s * 0.58, 0, 0); headGroup.add(e);
        });
      } else if (av.ears === 'cat') {
        [-1, 1].forEach(function (s) {
          const e = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 4), matSkin);
          e.position.set(s * 0.36, 0.56, 0); e.rotation.z = -s * 0.22; headGroup.add(e);
        });
      } else if (av.ears === 'bunny') {
        [-1, 1].forEach(function (s) {
          const e = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 10), matSkin);
          e.position.set(s * 0.24, 0.82, 0); e.rotation.z = -s * 0.15; headGroup.add(e);
        });
      } else if (av.ears === 'bear') {
        [-1, 1].forEach(function (s) {
          const e = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), matSkin);
          e.position.set(s * 0.42, 0.48, 0); headGroup.add(e);
        });
      } else if (av.ears === 'elf') {
        [-1, 1].forEach(function (s) {
          const e = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.44, 6), matSkin);
          e.position.set(s * 0.68, 0.04, 0); e.rotation.z = -s * Math.PI / 2.2; headGroup.add(e);
        });
      } else if (av.ears === 'antennas') {
        [-1, 1].forEach(function (s) {
          const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 8), matSec);
          st.position.set(s * 0.22, 0.62, 0);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
          tip.position.set(s * 0.22, 0.82, 0); headGroup.add(st, tip);
        });
      } else if (av.ears === 'horns') {
        [-1, 1].forEach(function (s) {
          const h = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 8), matSec);
          h.position.set(s * 0.42, 0.5, 0); h.rotation.z = -s * 0.55; headGroup.add(h);
        });
      }

      // Headgear / Hair
      if (av.headgear === 'smooth' || av.headgear === 'curly') {
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), new THREE.MeshStandardMaterial({ color: 0x3b2f2f }));
        hair.position.y = 0.04; headGroup.add(hair);
      } else if (av.headgear === 'spiky') {
        for (let i = -2; i <= 2; i++) {
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 6), new THREE.MeshStandardMaterial({ color: 0x3b2f2f }));
          sp.position.set(i * 0.18, 0.62, 0); sp.rotation.z = -i * 0.22; headGroup.add(sp);
        }
      } else if (av.headgear === 'crown') {
        const gold = new THREE.MeshStandardMaterial({ color: 0xffd43b, metalness: 0.72, roughness: 0.22 });
        const crown = new THREE.Group();
        crown.add(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.35, 0.22, 16), gold));
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 6), gold);
          sp.position.set(Math.cos(a) * 0.3, 0.24, Math.sin(a) * 0.3); crown.add(sp);
        }
        crown.position.y = 0.62; headGroup.add(crown);
      } else if (av.headgear === 'cap') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.63, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), matSec);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.55), matSec);
        brim.position.set(0, 0.18, 0.52); headGroup.add(dome, brim);
      } else if (av.headgear === 'wizard') {
        const wm = new THREE.MeshStandardMaterial({ color: 0x3b2896 });
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.76, 0.08, 20), wm); brim.position.y = 0.54;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.0, 14), wm); cone.position.y = 1.04;
        headGroup.add(brim, cone);
      } else if (av.headgear === 'graduation') {
        const gm = new THREE.MeshStandardMaterial({ color: 0x111827 });
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.95), gm);
        top.position.y = 0.66; top.rotation.y = Math.PI / 4; headGroup.add(top);
      }
    }

    function applyConfig(newCfg) {
      config = newCfg;
      buildStage(config.stage);
      if (config.customAvatar) buildCustomAvatar3D(config.customAvatar);
      else buildCharacter(config.theme, config.accessory);
    }

    applyConfig(config);

    function resize() {
      if (disposed) return;
      const w = Math.max(160, container.clientWidth || 360);
      const h = Math.max(120, container.clientHeight || 260);
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);

    function animate(ts) {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts; clock += dt;

      if (loopDanceId) {
        state = 'dance';
        activeDanceId = loopDanceId;
      } else if (state !== 'idle') {
        stateTimer -= dt;
        if (stateTimer <= 0) {
          state = 'idle'; stateTimer = 0;
          if (refs.brows) refs.brows.visible = false;
          if (refs.eyeMat) refs.eyeMat.color.setHex(refs.baseEyeColor);
          angryLight.intensity = 0;
        }
      }

      stageAnims.forEach(function (a) {
        if (a.type === 'spin') a.mesh.rotation.y += dt * a.speed;
        else if (a.type === 'wave') a.mesh.position.y = a.baseY + Math.sin(clock * 3.5 + a.phase) * 0.08;
        else if (a.type === 'bubble') { a.mesh.position.y += dt * a.speed; if (a.mesh.position.y > 4.6) a.mesh.position.y = 0.2; }
        else if (a.type === 'fall') { a.mesh.position.y -= dt * a.speed; if (a.mesh.position.y < 0.2) a.mesh.position.y = 4.6; }
      });

      const bg = refs.bodyGroup;
      if (bg) {
        bg.position.set(0, 0.16, 0);
        bg.rotation.set(0, 0, 0);
        refs.leftLeg.rotation.x = 0;
        refs.rightLeg.rotation.x = 0;

        if (state === 'idle') {
          bg.position.y = 0.16 + Math.abs(Math.sin(clock * 3)) * 0.08;
          bg.rotation.y = Math.sin(clock * 1.1) * 0.14;
          refs.leftArm.rotation.z = -0.25 + Math.sin(clock * 2.4) * 0.12;
          refs.rightArm.rotation.z = 0.25 - Math.sin(clock * 2.4) * 0.12;
        } else if (state === 'dance') {
          const p = clock * 10;
          const d = activeDanceId;
          if (d === 'happy-hop') {
            bg.position.y = 0.16 + Math.abs(Math.sin(p * 0.85)) * 0.88;
            refs.leftArm.rotation.z = -2.4 + Math.sin(p) * 0.35; refs.rightArm.rotation.z = 2.4 - Math.sin(p) * 0.35;
          } else if (d === 'wave-party') {
            bg.position.y = 0.16 + Math.abs(Math.sin(p)) * 0.38;
            refs.leftArm.rotation.z = -2.35 + Math.sin(p * 1.8) * 0.55; refs.rightArm.rotation.z = 2.35 - Math.sin(p * 1.8) * 0.55;
          } else if (d === 'spin-twirl') {
            bg.position.y = 0.2 + Math.abs(Math.sin(p * 0.7)) * 0.55; bg.rotation.y = p;
            refs.leftArm.rotation.z = -2.5; refs.rightArm.rotation.z = 2.5;
          } else if (d === 'victory-fist') {
            bg.position.y = 0.16 + Math.abs(Math.sin(p * 1.1)) * 0.45;
            refs.rightArm.rotation.z = 2.65 + Math.sin(p * 2.2) * 0.35; refs.leftArm.rotation.z = -0.7;
          } else if (d === 'wiggle-dance') {
            bg.rotation.z = Math.sin(p * 1.6) * 0.24;
            refs.leftArm.rotation.z = -1.2 + Math.sin(p * 1.6) * 0.6; refs.rightArm.rotation.z = 1.2 + Math.sin(p * 1.6) * 0.6;
          } else if (d === 'salute-march') {
            bg.position.y = 0.16 + Math.abs(Math.sin(p)) * 0.25;
            refs.rightArm.rotation.z = 2.35; refs.leftArm.rotation.z = -0.25;
            refs.leftLeg.rotation.x = Math.sin(p) * 0.45; refs.rightLeg.rotation.x = -Math.sin(p) * 0.45;
          } else if (d === 'drum-beat') {
            refs.leftArm.rotation.z = -1.4 + Math.sin(p * 3) * 0.6; refs.rightArm.rotation.z = 1.4 - Math.cos(p * 3) * 0.6;
          } else if (d === 'disco-point') {
            bg.position.x = Math.sin(p * 0.65) * 0.38; bg.rotation.z = Math.sin(p * 0.65) * 0.16;
            refs.leftArm.rotation.z = Math.sin(p * 0.65) > 0 ? -2.45 : -0.3;
            refs.rightArm.rotation.z = Math.sin(p * 0.65) > 0 ? 0.3 : 2.45;
          } else if (d === 'star-jump') {
            const j = Math.abs(Math.sin(p * 0.9));
            bg.position.y = 0.16 + j * 0.95;
            refs.leftArm.rotation.z = -1.2 - j * 1.3; refs.rightArm.rotation.z = 1.2 + j * 1.3;
          } else if (d === 'robot-groove') {
            const step = Math.floor(p * 0.7) % 4;
            bg.rotation.y = (step % 2 === 0 ? -0.3 : 0.3);
            refs.leftArm.rotation.z = step < 2 ? -1.57 : -0.4; refs.rightArm.rotation.z = step >= 2 ? 1.57 : 0.4;
          } else if (d === 'butterfly-flutter') {
            bg.position.y = 0.55 + Math.sin(p * 0.9) * 0.4;
            refs.leftArm.rotation.z = -1.55 + Math.sin(p * 2.5) * 0.95; refs.rightArm.rotation.z = 1.55 - Math.sin(p * 2.5) * 0.95;
          } else if (d === 'karate-kick') {
            bg.rotation.y = Math.sin(p * 0.9) * 0.45;
            refs.rightLeg.rotation.x = -Math.abs(Math.sin(p * 0.9)) * 1.1;
            refs.leftArm.rotation.z = -1.8; refs.rightArm.rotation.z = 1.1;
          } else if (d === 'floss-swing') {
            bg.position.x = Math.sin(p * 1.6) * 0.42;
            refs.leftArm.rotation.z = -0.35 + Math.sin(p * 1.6) * 1.15; refs.rightArm.rotation.z = 0.35 + Math.sin(p * 1.6) * 1.15;
          } else if (d === 'dab-celebration') {
            bg.rotation.z = -0.22; bg.rotation.y = -0.35;
            refs.leftArm.rotation.z = -2.45; refs.rightArm.rotation.z = 1.25;
          } else if (d === 'superhero-pose') {
            bg.position.y = 0.42; refs.leftArm.rotation.z = -0.5; refs.rightArm.rotation.z = 2.65;
          } else if (d === 'moonwalk-slide') {
            bg.position.x = Math.sin(p * 0.55) * 0.72; bg.rotation.y = Math.PI * 0.35;
            refs.leftLeg.rotation.x = Math.sin(p * 1.8) * 0.45; refs.rightLeg.rotation.x = -Math.sin(p * 1.8) * 0.45;
          } else if (d === 'backflip-bounce') {
            bg.position.y = 0.25 + Math.abs(Math.sin(p * 0.55)) * 1.25;
            bg.rotation.x = -(p * 1.1);
            refs.leftArm.rotation.z = -2.3; refs.rightArm.rotation.z = 2.3;
          } else if (d === 'rocket-launch') {
            const soar = Math.abs(Math.sin(p * 0.5));
            bg.position.y = 0.16 + soar * 1.45; bg.rotation.y = soar * Math.PI * 2;
            refs.leftArm.rotation.z = -2.75; refs.rightArm.rotation.z = 2.75;
          } else if (d === 'rainbow-arc') {
            bg.position.x = Math.sin(p * 0.55) * 0.9; bg.position.y = 0.16 + Math.abs(Math.cos(p * 0.55)) * 0.95;
            refs.leftArm.rotation.z = -2.4; refs.rightArm.rotation.z = 2.4;
          } else if (d === 'champion-bow') {
            bg.rotation.x = Math.abs(Math.sin(p * 0.6)) * 0.45;
            refs.leftArm.rotation.z = -1.6; refs.rightArm.rotation.z = 1.6;
          } else if (d === 'victory-flip') {
            bg.position.y = 0.28 + Math.abs(Math.sin(p * 0.7)) * 1.45;
            bg.rotation.x = p * 1.45;
            refs.leftArm.rotation.z = -2.6; refs.rightArm.rotation.z = 2.6;
          } else if (d === 'breakdance-spin') {
            bg.position.y = 0.14 + Math.abs(Math.sin(p * 1.4)) * 0.55;
            bg.rotation.y = p * 2.6;
            bg.rotation.z = Math.sin(p * 1.6) * 0.35;
            refs.leftArm.rotation.z = -2.7; refs.rightArm.rotation.z = 2.7;
          } else if (d === 'crown-shuffle') {
            bg.position.x = Math.sin(p * 1.1) * 0.8;
            bg.position.y = 0.12 + Math.abs(Math.sin(p * 2.2)) * 0.42;
            bg.rotation.z = Math.sin(p * 1.1) * -0.14;
            refs.leftArm.rotation.z = -1.9 + Math.sin(p * 2.2) * 0.35;
            refs.rightArm.rotation.z = 2.5;
          } else if (d === 'confetti-aura') {
            bg.position.y = 0.2 + Math.abs(Math.sin(p * 1.2)) * 1.05;
            bg.rotation.y = p * 1.6;
            refs.leftArm.rotation.z = -2.55; refs.rightArm.rotation.z = 2.55;
          } else {
            bg.position.y = 0.14 + Math.abs(Math.sin(p * 1.15)) * 0.78;
            bg.rotation.y = Math.sin(p * 0.9) * 0.5;
            refs.leftArm.rotation.z = -2.25; refs.rightArm.rotation.z = 2.25;
          }
        } else if (state === 'thinking') {
          bg.position.x = Math.sin(clock * 4.5) * 0.1;
          bg.position.y = 0.16 + Math.abs(Math.sin(clock * 3.8)) * 0.12;
          bg.rotation.z = Math.sin(clock * 3.8) * 0.12;
          if (refs.headGroup) refs.headGroup.rotation.z = Math.sin(clock * 4.2) * 0.18;
          refs.leftArm.rotation.z = -0.5 + Math.sin(clock * 5) * 0.12;
          refs.rightArm.rotation.z = 1.75 + Math.sin(clock * 5) * 0.1;
          angryLight.intensity = 0;
        } else if (state === 'angry') {
          bg.position.x = Math.sin(clock * 46) * 0.2;
          bg.rotation.z = Math.sin(clock * 38) * 0.12;
          refs.leftArm.rotation.z = -1.2; refs.rightArm.rotation.z = 1.2;
          angryLight.intensity = 1.8 + Math.sin(clock * 28) * 0.6;
        }

        if (refs.wings) {
          const flap = Math.sin(clock * (state === 'dance' ? 16 : 5)) * 0.35;
          refs.wings.forEach(function (w) { w.g.rotation.y = w.side * (0.2 + flap); });
        }
        if (refs.cape) refs.cape.rotation.x = 0.22 + Math.sin(clock * (state === 'dance' ? 14 : 4)) * 0.18;
        if (refs.halo) refs.halo.position.y = 0.92 + Math.sin(clock * 4) * 0.06;
      }

      for (let i = confettiItems.length - 1; i >= 0; i--) {
        const cf = confettiItems[i]; cf.life -= dt;
        if (cf.life <= 0) { confettiGroup.remove(cf.mesh); cf.mesh.material.dispose(); confettiItems.splice(i, 1); continue; }
        cf.mesh.position.x += cf.vx * dt; cf.mesh.position.y += cf.vy * dt; cf.mesh.position.z += cf.vz * dt;
        cf.vy -= 6.5 * dt; cf.mesh.rotation.x += dt * 7; cf.mesh.rotation.y += dt * 5;
      }

      // Live full-body mirroring override (arms + legs + torsoLean + headTilt)
      if (liveLimbPose && state === 'idle' && refs.leftArm && refs.rightArm && refs.leftLeg && refs.rightLeg) {
        refs.leftArm.rotation.z = -0.15 - (liveLimbPose.leftArm || 0) * 2.1;
        refs.rightArm.rotation.z = 0.15 + (liveLimbPose.rightArm || 0) * 2.1;
        refs.leftLeg.rotation.x = -(liveLimbPose.leftLeg || 0) * 1.1;
        refs.rightLeg.rotation.x = -(liveLimbPose.rightLeg || 0) * 1.1;
        if (bg) {
          bg.rotation.z = (liveLimbPose.torsoLean || 0) * 0.22;
          bg.position.x = (liveLimbPose.torsoLean || 0) * 0.28;
        }
        if (refs.headGroup) {
          refs.headGroup.rotation.z = (liveLimbPose.headTilt || 0) * 0.28;
        }
      } else if (refs.headGroup && state !== 'thinking') {
        refs.headGroup.rotation.z = 0;
      }

      if (autoSpin) {
        targetRotY += dt * 1.15;
        notifyAngle();
      }
      // Smooth damped 360° rotation around Y-axis
      currentRotY += (targetRotY - currentRotY) * Math.min(1, dt * 10);
      charRoot.rotation.y = currentRotY;

      renderer.render(scene, camera);
    }

    rafId = requestAnimationFrame(animate);

    return {
      mode: '3d',
      updateConfig: function (newCfg) { if (newCfg) applyConfig(newCfg); },
      setInteractiveRotate: function (enabled, cb) {
        interactiveRotate = Boolean(enabled);
        onAngleChange = cb || null;
        dom.style.cursor = interactiveRotate ? 'grab' : 'default';
        notifyAngle();
      },
      rotateBy: function (deltaDeg) {
        autoSpin = false;
        targetRotY += (deltaDeg * Math.PI) / 180;
        notifyAngle();
      },
      setAutoSpin: function (enabled) {
        autoSpin = Boolean(enabled);
      },
      resetRotation: function () {
        autoSpin = false;
        targetRotY = 0;
        notifyAngle();
      },
      getAngleLabel: getAngleLabel,
      setLimbPose: function (pose) {
        liveLimbPose = pose || null;
      },
      playDance: function (overrideDanceId) {
        activeDanceId = overrideDanceId || (config.dance && config.dance.id) || 'happy-hop';
        state = 'dance'; stateTimer = 1.65;
        if (refs.brows) refs.brows.visible = false;
        if (refs.eyeMat) refs.eyeMat.color.setHex(refs.baseEyeColor);
        angryLight.intensity = 0;
        spawnConfetti3D(30);
      },
      setLoopDance: function (danceId) {
        loopDanceId = danceId || null;
        if (loopDanceId) {
          activeDanceId = loopDanceId;
          state = 'dance';
          if (refs.brows) refs.brows.visible = false;
          if (refs.eyeMat) refs.eyeMat.color.setHex(refs.baseEyeColor);
          angryLight.intensity = 0;
        } else {
          state = 'idle';
        }
      },
      playThinking: function () {
        loopDanceId = null;
        state = 'thinking'; stateTimer = 1.35;
        if (refs.brows) refs.brows.visible = false;
        if (refs.eyeMat) refs.eyeMat.color.setHex(refs.baseEyeColor);
        angryLight.intensity = 0;
      },
      playAngry: function () {
        loopDanceId = null;
        state = 'angry'; stateTimer = 1.05;
        if (refs.brows) refs.brows.visible = true;
        if (refs.eyeMat) refs.eyeMat.color.setHex(0xff3b5c);
      },
      playBurst: function () { spawnConfetti3D(45); },
      resize: resize,
      dispose: function () {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (ro) ro.disconnect();
        dom.removeEventListener('pointerdown', onPointerDown);
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerup', onPointerUp);
        dom.removeEventListener('pointercancel', onPointerUp);
        renderer.dispose();
      }
    };
  }

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.isWebGLAvailable = isWebGLAvailable;
  global.MulAcademy.create3DRenderer = create3DRenderer;
})(window);
