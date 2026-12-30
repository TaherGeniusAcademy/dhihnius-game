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

  const HOLD_DURATION_MS = 250; // 0.25s confirmation ring
  const RAISE_THRESHOLD = 0.045;
  const MIN_VISIBILITY = 0.4;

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
      onBodyDetected: null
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
        onBodyDetected: opts.onBodyDetected || null
      };
      this.calibrationMode = Boolean(opts.calibrationMode);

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

      const rightCol = activeSide === 'right' ? '#ffe066' : '#ff6b81';
      drawBone(rShoulder, rElbow, rightCol, 5);
      drawBone(rElbow, rWrist, rightCol, 5);

      const leftCol = activeSide === 'left' ? '#ffe066' : '#74c0fc';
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

      drawWrist(rWrist, activeSide === 'right', '#ff6b81');
      drawWrist(lWrist, activeSide === 'left', '#74c0fc');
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

      // During 5-second calibration countdown, show live skeleton & body status WITHOUT triggering answers!
      if (this.calibrationMode) {
        this._drawOverlay(lms, null, 0);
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
