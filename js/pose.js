/* =========================================================
   js/pose.js — Session-Wide Singleton Camera Stream
   TRUE MIRROR MODE (MediaPipe Pose without camera_utils!)

   GUARANTEES:
   - ONE persistent MediaStream + ONE hidden master <video> kept
     alive for the entire browser session once permission is granted.
   - getUserMedia() lives in ONE guarded place and is NEVER called
     again while a live video track exists.
   - ZERO track.stop() or srcObject = null between turns, rounds,
     Ready Gate, Turn Results, Leaderboard, or Replay.
   - Only explicit user action ("إيقاف الكاميرا 📷" or switching
     to Mouse/Touch mode) calls releaseCamera().
   ========================================================= */
(function (global) {
  'use strict';

  const HOLD_DURATION_MS = 250; // 0.25s confirmation ring (classic 2-hand)
  const FITNESS_HOLD_MS = 350;  // 0.35s intentional dwell (4-limb anti-accidental trigger)
  const RAISE_THRESHOLD = 0.045;
  const MIN_VISIBILITY = 0.4;
  const LOWER_BODY_MIN_VIS = 0.45;

  function tr(key) {
    return (global.DhihniusI18n && global.DhihniusI18n.t) ? global.DhihniusI18n.t(key) : key;
  }

  function createMasterVideo() {
    const v = document.createElement('video');
    v.setAttribute('playsinline', '');
    v.setAttribute('muted', '');
    v.muted = true;
    v.autoplay = true;
    v.style.position = 'fixed';
    v.style.width = '1px';
    v.style.height = '1px';
    v.style.opacity = '0';
    v.style.pointerEvents = 'none';
    v.style.top = '-10px';
    v.style.left = '-10px';
    return v;
  }

  const PoseTracker = {
    HOLD_DURATION_MS: HOLD_DURATION_MS,

    stream: null,
    masterVideo: null,
    poseInstance: null,
    overlayCanvas: null,
    overlayCtx: null,

    detectionPaused: true,
    calibrationMode: false,
    fitnessMode: false,
    fitnessCalibSamples: [],
    fitnessBaseline: null,
    lastPostureHint: null,
    lastBodyDetected: false,
    loopRunning: false,
    processing: false,
    rafId: null,
    acquiringPromise: null,

    holdSide: null,
    holdStartMs: 0,
    requireNeutral: false,

    callbacks: {
      onProgress: null,
      onSelect: null,
      onStatus: null,
      onError: null,
      onCameraState: null,
      onBodyDetected: null,
      onPostureHint: null,
      onLimbPose: null
    },

    hasLiveStream: function () {
      return Boolean(
        this.stream &&
        this.stream.active &&
        this.stream.getVideoTracks().some(function (t) { return t.readyState === 'live'; })
      );
    },

    isStreamAlive: function () {
      return this.hasLiveStream();
    },

    _notifyState: function () {
      if (this.callbacks.onCameraState) {
        this.callbacks.onCameraState(this.hasLiveStream());
      }
    },

    _setStatus: function (text) {
      if (this.callbacks.onStatus) this.callbacks.onStatus(text);
    },

    _resetHold: function () {
      this.holdSide = null;
      this.holdStartMs = 0;
      if (this.callbacks.onProgress) {
        this.callbacks.onProgress('left', 0);
        this.callbacks.onProgress('right', 0);
        this.callbacks.onProgress('top-left', 0);
        this.callbacks.onProgress('top-right', 0);
        this.callbacks.onProgress('bottom-left', 0);
        this.callbacks.onProgress('bottom-right', 0);
      }
    },

    _ensureMasterVideo: function () {
      if (!this.masterVideo) {
        this.masterVideo = createMasterVideo();
        if (document.body) document.body.appendChild(this.masterVideo);
      } else if (!this.masterVideo.isConnected && document.body) {
        document.body.appendChild(this.masterVideo);
      }
      return this.masterVideo;
    },

    _ensurePoseInstance: function () {
      if (this.poseInstance) return true;
      if (typeof global.Pose === 'undefined') {
        if (this.callbacks.onError) {
          this.callbacks.onError(tr('cam_err_mediapipe'));
        }
        return false;
      }
      const self = this;
      this.poseInstance = new global.Pose({
        locateFile: function (file) {
          return 'https://cdn.jsdelivr.net/npm/@mediapipe/pose/' + file;
        }
      });
      this.poseInstance.setOptions({
        modelComplexity: 0,
        smoothLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      this.poseInstance.onResults(function (res) { self._handleResults(res); });
      return true;
    },

    /* Session-Wide Singleton Acquisition — ONLY place calling getUserMedia! */
    ensureCameraReady: async function (opts) {
      opts = opts || {};
      if (opts.onError) this.callbacks.onError = opts.onError;
      if (opts.onStatus) this.callbacks.onStatus = opts.onStatus;
      if (opts.onCameraState) this.callbacks.onCameraState = opts.onCameraState;

      // Fast path: reuse existing live stream immediately (ZERO permission popups!)
      if (this.hasLiveStream()) {
        const mv = this._ensureMasterVideo();
        if (mv.srcObject !== this.stream) mv.srcObject = this.stream;
        mv.play().catch(function () {});
        this._ensurePoseInstance();
        this._notifyState();
        return true;
      }

      // Deduplicate concurrent requests while permission prompt is open
      if (this.acquiringPromise) {
        return this.acquiringPromise;
      }

      const self = this;
      this.acquiringPromise = (async function () {
        const mediaDevices = navigator.mediaDevices;
        if (!mediaDevices || !mediaDevices.getUserMedia) {
          if (self.callbacks.onError) {
            self.callbacks.onError(tr('cam_err_unsupported'));
          }
          return false;
        }

        self._setStatus(tr('cam_status_request'));

        try {
          self.stream = await mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
            audio: false
          });
        } catch (err) {
          self.stream = null;
          const msg = err && err.name === 'NotAllowedError'
            ? tr('cam_err_denied')
            : tr('cam_err_notfound');
          if (self.callbacks.onError) self.callbacks.onError(msg);
          self._notifyState();
          return false;
        }

        // If browser/user revokes track externally, clear flag gracefully
        self.stream.getVideoTracks().forEach(function (track) {
          track.addEventListener('ended', function () {
            if (!self.hasLiveStream()) {
              self.detectionPaused = true;
              self._stopLoop();
              self._notifyState();
            }
          });
        });

        const mv = self._ensureMasterVideo();
        mv.srcObject = self.stream;
        try { await mv.play(); } catch (e) {}

        self._ensurePoseInstance();
        self._notifyState();
        return true;
      })();

      try {
        return await this.acquiringPromise;
      } finally {
        this.acquiringPromise = null;
      }
    },

    /* Attach the SAME singleton stream to any visible <video> preview element */
    attachPreview: function (previewEl) {
      if (!previewEl || !this.hasLiveStream()) return false;
      if (previewEl.srcObject !== this.stream) {
        previewEl.srcObject = this.stream;
      }
      previewEl.play().catch(function () {});
      return true;
    },

    /* Pre-warm helper for Ready Gate */
    warmUp: async function (opts) {
      opts = opts || {};
      const ok = await this.ensureCameraReady(opts);
      if (ok && opts.previewEl) {
        this.attachPreview(opts.previewEl);
      }
      return ok;
    },

    /* Start/bind active turn detection using the persistent singleton stream */
    start: async function (opts) {
      opts = opts || {};
      this.callbacks = {
        onProgress: opts.onProgress || null,
        onSelect: opts.onSelect || null,
        onStatus: opts.onStatus || null,
        onError: opts.onError || null,
        onCameraState: opts.onCameraState || this.callbacks.onCameraState,
        onBodyDetected: opts.onBodyDetected || null,
        onPostureHint: opts.onPostureHint || null,
        onLimbPose: opts.onLimbPose || null
      };
      this.calibrationMode = Boolean(opts.calibrationMode);
      this.fitnessMode = Boolean(opts.fitnessMode);
      this.fitnessCalibSamples = [];
      this.fitnessBaseline = null;
      this.lastPostureHint = null;

      this.overlayCanvas = opts.canvasEl || null;
      this.overlayCtx = this.overlayCanvas ? this.overlayCanvas.getContext('2d') : null;

      const ok = await this.ensureCameraReady(opts);
      if (!ok) return false;

      if (opts.videoEl) {
        this.attachPreview(opts.videoEl);
      }

      if (this.overlayCanvas && this.masterVideo) {
        this.overlayCanvas.width = this.masterVideo.videoWidth || 640;
        this.overlayCanvas.height = this.masterVideo.videoHeight || 480;
      }

      this.setDetectionPaused(false);
      return true;
    },

    /* Instant zero-latency pause/resume of hand-raise triggers (stream stays warm!) */
    setDetectionPaused: function (paused) {
      this.detectionPaused = Boolean(paused);
      this._resetHold();
      this.requireNeutral = false;

      if (this.detectionPaused) {
        if (this.overlayCanvas && this.overlayCtx) {
          this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
        }
        this._stopLoop();
      } else {
        if (!this.hasLiveStream() || !this.poseInstance) return;
        this._setStatus(tr('cam_status_ready'));
        this._startLoop();
      }
    },

    setCalibrationMode: function (flag) {
      this.calibrationMode = Boolean(flag);
      if (!this.calibrationMode) {
        this._resetHold();
        this.requireNeutral = false;
      }
    },

    pauseDetection: function () { this.setDetectionPaused(true); },
    resumeDetection: function () { this.setDetectionPaused(false); },
    stop: function () { this.setDetectionPaused(true); },

    _startLoop: function () {
      if (this.loopRunning) return;
      this.loopRunning = true;
      const self = this;

      function tick() {
        if (!self.loopRunning || self.detectionPaused) {
          self.loopRunning = false;
          self.rafId = null;
          return;
        }
        const mv = self.masterVideo;
        if (mv && self.poseInstance && mv.readyState >= 2 && !self.processing) {
          self.processing = true;
          Promise.resolve(self.poseInstance.send({ image: mv }))
            .catch(function () {})
            .finally(function () { self.processing = false; });
        }
        self.rafId = requestAnimationFrame(tick);
      }

      this.rafId = requestAnimationFrame(tick);
    },

    _stopLoop: function () {
      this.loopRunning = false;
      this.processing = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    },

    /* ONLY called when user EXPLICITLY clicks "إيقاف الكاميرا" or switches to Mouse/Touch! */
    releaseCamera: function () {
      this.setDetectionPaused(true);
      if (this.stream) {
        this.stream.getTracks().forEach(function (track) { track.stop(); });
        this.stream = null;
      }
      if (this.masterVideo) {
        this.masterVideo.pause();
      }
      this._notifyState();
    },

    _drawOverlay: function (landmarks, activeSide, progress) {
      const c = this.overlayCanvas;
      const ctx = this.overlayCtx;
      if (!c || !ctx) return;
      if (this.masterVideo && this.masterVideo.videoWidth > 0 && this.masterVideo.videoHeight > 0) {
        if (c.width !== this.masterVideo.videoWidth || c.height !== this.masterVideo.videoHeight) {
          c.width = this.masterVideo.videoWidth;
          c.height = this.masterVideo.videoHeight;
        }
      }
      const w = c.width;
      const h = c.height;
      ctx.clearRect(0, 0, w, h);
      if (!landmarks) return;

      // Mirror X coordinate to match CSS scaleX(-1) video feed (TRUE MIRROR MODE)
      function pt(idx) {
        const lm = landmarks[idx];
        if (!lm) return null;
        return { x: (1 - lm.x) * w, y: lm.y * h, v: lm.visibility || 0 };
      }

      const lShoulder = pt(11), rShoulder = pt(12);
      const lElbow = pt(13), rElbow = pt(14);
      const lWrist = pt(15), rWrist = pt(16);

      function drawBone(a, b, color, lw) {
        if (!a || !b || a.v < 0.35 || b.v < 0.35) return;
        ctx.strokeStyle = color; ctx.lineWidth = lw || 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }

      drawBone(lShoulder, rShoulder, 'rgba(255,255,255,0.65)', 3);

      const rightCol = (activeSide === 'right' || activeSide === 'top-right') ? '#ffe066' : '#ff6b81';
      drawBone(rShoulder, rElbow, rightCol, 5);
      drawBone(rElbow, rWrist, rightCol, 5);

      const leftCol = (activeSide === 'left' || activeSide === 'top-left') ? '#ffe066' : '#74c0fc';
      drawBone(lShoulder, lElbow, leftCol, 5);
      drawBone(lElbow, lWrist, leftCol, 5);

      function drawWrist(p, isActive, color) {
        if (!p || p.v < 0.35) return;
        ctx.fillStyle = isActive ? '#ffe066' : color;
        ctx.beginPath(); ctx.arc(p.x, p.y, isActive ? 10 : 7, 0, Math.PI * 2); ctx.fill();
        if (isActive && progress > 0) {
          ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 17, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
          ctx.stroke();
        }
      }

      drawWrist(rWrist, activeSide === 'right' || activeSide === 'top-right', '#ff6b81');
      drawWrist(lWrist, activeSide === 'left' || activeSide === 'top-left', '#74c0fc');

      if (this.fitnessMode) {
        const lHip = pt(23), rHip = pt(24), lKnee = pt(25), rKnee = pt(26), lAnk = pt(27), rAnk = pt(28);
        drawBone(lShoulder, lHip, 'rgba(255,255,255,0.45)', 3);
        drawBone(rShoulder, rHip, 'rgba(255,255,255,0.45)', 3);
        drawBone(lHip, rHip, 'rgba(255,255,255,0.55)', 3);
        const rLegCol = activeSide === 'bottom-right' ? '#ffe066' : '#34d399';
        const lLegCol = activeSide === 'bottom-left' ? '#ffe066' : '#38bdf8';
        drawBone(rHip, rKnee, rLegCol, 5); drawBone(rKnee, rAnk, rLegCol, 5);
        drawBone(lHip, lKnee, lLegCol, 5); drawBone(lKnee, lAnk, lLegCol, 5);
        drawWrist(rKnee, activeSide === 'bottom-right', '#34d399');
        drawWrist(lKnee, activeSide === 'bottom-left', '#38bdf8');
        drawWrist(rAnk, activeSide === 'bottom-right', '#34d399');
        drawWrist(lAnk, activeSide === 'bottom-left', '#38bdf8');
      }
    },

    _handleResults: function (results) {
      if (this.detectionPaused) return;

      const lms = results && results.poseLandmarks;
      if (!lms) {
        this.lastBodyDetected = false;
        if (this.callbacks.onBodyDetected) this.callbacks.onBodyDetected(false);
        this._resetHold();
        this._drawOverlay(null, null, 0);
        this._setStatus(tr('cam_status_stand'));
        return;
      }

      const rShoulder = lms[12], lShoulder = lms[11];
      const rWrist = lms[16], lWrist = lms[15];
      const bodyVisible = Boolean(
        ((rShoulder && (rShoulder.visibility || 0) >= MIN_VISIBILITY) ||
         (lShoulder && (lShoulder.visibility || 0) >= MIN_VISIBILITY))
      );
      this.lastBodyDetected = bodyVisible;
      if (this.callbacks.onBodyDetected) this.callbacks.onBodyDetected(bodyVisible);

      // Drive live avatar full-body mirroring (screen-space mirrored arms + legs + torsoLean + headTilt!)
      if (this.callbacks.onLimbPose) {
        const lHip = lms[23], rHip = lms[24], lKnee = lms[25], rKnee = lms[26], lAnk = lms[27], rAnk = lms[28];
        const lEar = lms[7], rEar = lms[8];
        const shCenterX = (lShoulder && rShoulder)
          ? (((1 - lShoulder.x) + (1 - rShoulder.x)) / 2)
          : (lShoulder ? (1 - lShoulder.x) : (rShoulder ? (1 - rShoulder.x) : 0.5));
        const hipCenterX = (lHip && rHip)
          ? (((1 - lHip.x) + (1 - rHip.x)) / 2)
          : shCenterX;

        // Map raised arm values strictly by mirrored screen-space side (left < shCenterX, right >= shCenterX)
        let screenLArm = 0, screenRArm = 0;
        [[lWrist, lShoulder], [rWrist, rShoulder]].forEach(function (pair) {
          const w = pair[0], sh = pair[1];
          if (!w || !sh || (w.visibility || 0) < 0.25) return;
          const up = Math.max(0, Math.min(1, (sh.y - w.y + 0.05) / 0.25));
          const sx = 1 - w.x;
          if (sx < shCenterX) screenLArm = Math.max(screenLArm, up);
          else screenRArm = Math.max(screenRArm, up);
        });

        // Map raised leg values strictly by mirrored screen-space side
        let screenLLeg = 0, screenRLeg = 0;
        if (lAnk && rAnk) {
          const baseAnkY = Math.max(lAnk.y, rAnk.y);
          [lAnk, rAnk].forEach(function (a) {
            if ((a.visibility || 0) < 0.35) return;
            const up = Math.max(0, Math.min(1, ((baseAnkY - a.y) - 0.02) / 0.14));
            const sx = 1 - a.x;
            if (sx < hipCenterX) screenLLeg = Math.max(screenLLeg, up);
            else screenRLeg = Math.max(screenRLeg, up);
          });
        }

        const torsoLean = Math.max(-1, Math.min(1, (shCenterX - hipCenterX) * 4.5));
        let headTilt = 0;
        if (lEar && rEar && (lEar.visibility || 0) > 0.3 && (rEar.visibility || 0) > 0.3) {
          const leftEar = ((1 - lEar.x) < (1 - rEar.x)) ? lEar : rEar;
          const rightEar = (leftEar === lEar) ? rEar : lEar;
          headTilt = Math.max(-1, Math.min(1, (rightEar.y - leftEar.y) * 5.0));
        }

        this.callbacks.onLimbPose({
          leftArm: screenLArm,
          rightArm: screenRArm,
          leftLeg: screenLLeg,
          rightLeg: screenRLeg,
          torsoLean: torsoLean,
          headTilt: headTilt
        });
      }

      // During 5-second calibration countdown, capture standing neutral baseline for Fitness Coach Mode!
      if (this.calibrationMode) {
        if (this.fitnessMode && lms[23] && lms[24] && lms[25] && lms[26] && lms[27] && lms[28]) {
          this.fitnessCalibSamples.push({
            shY: ((lShoulder ? lShoulder.y : 0) + (rShoulder ? rShoulder.y : 0)) / 2,
            hipY: (lms[23].y + lms[24].y) / 2,
            kneeY: (lms[25].y + lms[26].y) / 2,
            ankleY: (lms[27].y + lms[28].y) / 2
          });
          if (this.fitnessCalibSamples.length > 35) this.fitnessCalibSamples.shift();
          const n = this.fitnessCalibSamples.length;
          const sum = this.fitnessCalibSamples.reduce(function (a, b) {
            return { shY: a.shY + b.shY, hipY: a.hipY + b.hipY, kneeY: a.kneeY + b.kneeY, ankleY: a.ankleY + b.ankleY };
          }, { shY: 0, hipY: 0, kneeY: 0, ankleY: 0 });
          this.fitnessBaseline = { shY: sum.shY / n, hipY: sum.hipY / n, kneeY: sum.kneeY / n, ankleY: sum.ankleY / n };
        }
        this._drawOverlay(lms, null, 0);
        return;
      }

      // ========== 4-LIMB FITNESS COACH MODE ==========
      if (this.fitnessMode) {
        const lHip = lms[23], rHip = lms[24], lKnee = lms[25], rKnee = lms[26], lAnk = lms[27], rAnk = lms[28];
        const lowerVis = Math.max(
          Math.min(lKnee ? (lKnee.visibility || 0) : 0, lAnk ? (lAnk.visibility || 0) : 0),
          Math.min(rKnee ? (rKnee.visibility || 0) : 0, rAnk ? (rAnk.visibility || 0) : 0)
        );
        const hint = lowerVis < LOWER_BODY_MIN_VIS ? 'step_back' : null;
        if (hint !== this.lastPostureHint) {
          this.lastPostureHint = hint;
          if (this.callbacks.onPostureHint) this.callbacks.onPostureHint(hint);
        }

        const base = this.fitnessBaseline;
        const bodyH = base ? Math.max(0.2, base.ankleY - base.shY) : 0.55;
        const armThresh = Math.max(0.04, bodyH * 0.1);
        const legThresh = Math.max(0.055, bodyH * 0.11);

        // STRICT VIEWER-MIRRORED SCREEN-SPACE MAPPING (matches CSS scaleX(-1) video!):
        // screenX = 1 - lm.x  ->  LEFT side < centerX, RIGHT side >= centerX
        const shCenterX = (lShoulder && rShoulder)
          ? (((1 - lShoulder.x) + (1 - rShoulder.x)) / 2)
          : (lShoulder ? (1 - lShoulder.x) : (rShoulder ? (1 - rShoulder.x) : 0.5));
        const hipCenterX = (lHip && rHip)
          ? (((1 - lHip.x) + (1 - rHip.x)) / 2)
          : shCenterX;

        const raisedArms = [];
        [[lWrist, lShoulder], [rWrist, rShoulder]].forEach(function (pair) {
          const w = pair[0], sh = pair[1];
          if (!w || !sh || (w.visibility || 0) < MIN_VISIBILITY || (sh.visibility || 0) < MIN_VISIBILITY) return;
          const lift = (sh.y - w.y) - armThresh;
          if (lift > 0) {
            const screenX = 1 - w.x;
            raisedArms.push({ zone: screenX >= shCenterX ? 'top-right' : 'top-left', lift: lift });
          }
        });

        const raisedLegs = [];
        if (lAnk && rAnk && (lAnk.visibility || 0) >= LOWER_BODY_MIN_VIS && (rAnk.visibility || 0) >= LOWER_BODY_MIN_VIS) {
          const groundY = Math.max(lAnk.y, rAnk.y);
          [lAnk, rAnk].forEach(function (a) {
            const lift = (groundY - a.y) - legThresh;
            if (lift > 0) {
              const screenX = 1 - a.x;
              raisedLegs.push({ zone: screenX >= hipCenterX ? 'bottom-right' : 'bottom-left', lift: lift });
            }
          });
        }
        if (base) {
          [lKnee, rKnee].forEach(function (k) {
            if (!k || (k.visibility || 0) < LOWER_BODY_MIN_VIS) return;
            const lift = (base.kneeY - k.y) - (legThresh * 0.85);
            if (lift > 0) {
              const screenX = 1 - k.x;
              raisedLegs.push({ zone: screenX >= hipCenterX ? 'bottom-right' : 'bottom-left', lift: lift });
            }
          });
        }

        let zone = null;
        if (raisedArms.length > 0) {
          raisedArms.sort(function (a, b) { return b.lift - a.lift; });
          zone = raisedArms[0].zone;
        } else if (raisedLegs.length > 0) {
          raisedLegs.sort(function (a, b) { return b.lift - a.lift; });
          zone = raisedLegs[0].zone;
        }

        if (this.requireNeutral) {
          if (!zone) {
            this.requireNeutral = false;
            this._setStatus(tr('cam_status_ready'));
          } else {
            this._setStatus(tr('cam_status_lower'));
          }
          this._drawOverlay(lms, null, 0);
          return;
        }

        const nowF = performance.now();
        let progF = 0;
        if (zone) {
          if (this.holdSide !== zone) { this.holdSide = zone; this.holdStartMs = nowF; }
          progF = Math.min(1, (nowF - this.holdStartMs) / FITNESS_HOLD_MS);
          if (this.callbacks.onProgress) {
            ['top-left','top-right','bottom-left','bottom-right'].forEach(function (z) {
              this.callbacks.onProgress(z, z === zone ? progF : 0);
            }, this);
          }
          if (progF >= 1) {
            const pickedZone = zone;
            this.requireNeutral = true;
            this._resetHold();
            this._drawOverlay(lms, pickedZone, 1);
            if (this.callbacks.onSelect) this.callbacks.onSelect(pickedZone);
            return;
          }
        } else {
          this._resetHold();
          this._setStatus(tr('cam_status_ready'));
        }
        this._drawOverlay(lms, zone, progF);
        return;
      }

      const rightValid = rWrist && rShoulder &&
        (rWrist.visibility || 0) >= MIN_VISIBILITY && (rShoulder.visibility || 0) >= MIN_VISIBILITY;
      const leftValid = lWrist && lShoulder &&
        (lWrist.visibility || 0) >= MIN_VISIBILITY && (lShoulder.visibility || 0) >= MIN_VISIBILITY;

      const rightRaised = rightValid && (rWrist.y < rShoulder.y - RAISE_THRESHOLD);
      const leftRaised = leftValid && (lWrist.y < lShoulder.y - RAISE_THRESHOLD);

      let detectedSide = null;
      if (rightRaised && leftRaised) {
        if (Math.abs(rWrist.y - lWrist.y) > 0.03) detectedSide = rWrist.y < lWrist.y ? 'right' : 'left';
      } else if (rightRaised) detectedSide = 'right';
      else if (leftRaised) detectedSide = 'left';

      if (this.requireNeutral) {
        if (!detectedSide) {
          this.requireNeutral = false;
          this._setStatus(tr('cam_status_ready'));
        } else {
          this._setStatus(tr('cam_status_lower'));
        }
        this._drawOverlay(lms, null, 0);
        return;
      }

      const now = performance.now();
      let progress = 0;

      if (detectedSide) {
        if (this.holdSide !== detectedSide) {
          this.holdSide = detectedSide;
          this.holdStartMs = now;
        }
        progress = Math.min(1, (now - this.holdStartMs) / HOLD_DURATION_MS);

        if (this.callbacks.onProgress) {
          this.callbacks.onProgress('right', detectedSide === 'right' ? progress : 0);
          this.callbacks.onProgress('left', detectedSide === 'left' ? progress : 0);
        }

        this._setStatus(detectedSide === 'right' ? tr('cam_status_right') : tr('cam_status_left'));

        if (progress >= 1) {
          const chosen = detectedSide;
          this.requireNeutral = true;
          this._resetHold();
          this._drawOverlay(lms, chosen, 1);
          if (this.callbacks.onSelect) this.callbacks.onSelect(chosen);
          return;
        }
      } else {
        this._resetHold();
        this._setStatus(tr('cam_status_ready'));
      }

      this._drawOverlay(lms, detectedSide, progress);
    }
  };

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.PoseTracker = PoseTracker;
})(window);
