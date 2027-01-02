/* =========================================================
   js/audio.js — Web Audio API Procedural Sound Engine
   Cheerful kid-friendly sound effects with mute toggle
   ========================================================= */
(function (global) {
  'use strict';

  const MUTE_KEY = 'mulAcademy_muted';
  const TTS_KEY = 'mulAcademy_ttsEnabled';
  let audioCtx = null;
  let muted = false;
  let ttsEnabled = true;

  // Equation Speech Engine (Google Translate TTS + graceful Web Speech API fallback)
  let ttsAudio = null;
  let speechToken = 0;
  let speakingListener = null;

  try {
    muted = localStorage.getItem(MUTE_KEY) === 'true';
    const savedTts = localStorage.getItem(TTS_KEY);
    ttsEnabled = savedTts === null ? true : savedTts === 'true';
  } catch (e) {
    muted = false;
    ttsEnabled = true;
  }

  function emitSpeaking(isSpeaking) {
    if (typeof speakingListener === 'function') {
      speakingListener(Boolean(isSpeaking));
    }
  }

  function formatSpokenEquation(a, operator, b) {
    if (global.DhihniusI18n && typeof global.DhihniusI18n.formatSpokenEquation === 'function') {
      return global.DhihniusI18n.formatSpokenEquation(a, operator, b);
    }
    const op = String(operator || '').trim();
    if (op === '×' || op === '*') return a + ' ضرب ' + b;
    if (op === '+') return a + ' زائد ' + b;
    if (op === '-' || op === '−') return a + ' ناقص ' + b;
    if (op === '÷' || op === '/') return a + ' قسمة ' + b;
    return a + ' ' + op + ' ' + b;
  }

  function getTtsLangCode() {
    if (global.DhihniusI18n && typeof global.DhihniusI18n.getTtsLang === 'function') {
      return global.DhihniusI18n.getTtsLang();
    }
    return 'ar';
  }

  function getSpeechLangTag() {
    if (global.DhihniusI18n && typeof global.DhihniusI18n.getSpeechLangTag === 'function') {
      return global.DhihniusI18n.getSpeechLangTag();
    }
    return 'ar-SA';
  }

  let cachedVoices = [];
  let voicesListenerBound = false;

  function readVoices() {
    try {
      if (!global.speechSynthesis || typeof global.speechSynthesis.getVoices !== 'function') return [];
      const list = global.speechSynthesis.getVoices();
      if (Array.isArray(list) && list.length > 0) cachedVoices = list;
      return cachedVoices;
    } catch (e) {
      return cachedVoices;
    }
  }

  function loadVoicesWithWait(cb) {
    const existing = readVoices();
    if (existing.length > 0) {
      cb(existing);
      return;
    }
    if (!global.speechSynthesis) {
      cb([]);
      return;
    }
    let settled = false;
    function finish() {
      if (settled) return;
      settled = true;
      cb(readVoices());
    }
    if (!voicesListenerBound && typeof global.speechSynthesis.addEventListener === 'function') {
      voicesListenerBound = true;
      global.speechSynthesis.addEventListener('voiceschanged', function () {
        readVoices();
      });
    }
    const onChanged = function () {
      try { global.speechSynthesis.removeEventListener('voiceschanged', onChanged); } catch (e) {}
      finish();
    };
    try {
      if (typeof global.speechSynthesis.addEventListener === 'function') {
        global.speechSynthesis.addEventListener('voiceschanged', onChanged);
      } else {
        global.speechSynthesis.onvoiceschanged = finish;
      }
    } catch (e) {}
    setTimeout(finish, 450);
  }

  function pickBestVoice(voices, langTag) {
    if (!Array.isArray(voices) || voices.length === 0) return null;
    const tagLower = String(langTag || 'ar-SA').toLowerCase();
    const prefix = tagLower.split('-')[0];
    // 1. Exact locale match (e.g. ar-sa, fr-fr, en-us)
    let match = voices.find(function (v) {
      return v && v.lang && v.lang.toLowerCase().replace('_', '-') === tagLower;
    });
    if (match) return match;
    // 2. For Arabic, prefer well-supported dialects (ar-SA, ar-DZ, ar-EG, ar-MA)
    if (prefix === 'ar') {
      const preferred = ['ar-sa', 'ar-dz', 'ar-eg', 'ar-ma', 'ar-tn', 'ar-ae'];
      for (let i = 0; i < preferred.length; i++) {
        match = voices.find(function (v) {
          return v && v.lang && v.lang.toLowerCase().replace('_', '-') === preferred[i];
        });
        if (match) return match;
      }
    }
    // 3. Any voice sharing the exact language prefix (e.g. ar-*)
    match = voices.find(function (v) {
      const vl = v && v.lang ? v.lang.toLowerCase().replace('_', '-') : '';
      return vl === prefix || vl.indexOf(prefix + '-') === 0;
    });
    if (match) return match;
    // 4. Last-resort check by Arabic voice name when voice.lang is empty/omitted (never match en-*)
    if (prefix === 'ar') {
      match = voices.find(function (v) {
        const vl = v && v.lang ? v.lang.toLowerCase() : '';
        const vn = v && v.name ? v.name.toLowerCase() : '';
        return (!vl || vl.indexOf('ar') === 0) && (vn.indexOf('arabic') !== -1 || vn.indexOf('العربية') !== -1);
      });
    }
    return match || null;
  }

  function playGentleTtsChime() {
    try {
      playTone(587.33, 0, 0.08, 'sine', 0.08, 783.99);
    } catch (e) {}
  }

  function fallbackWebSpeech(spokenText, myToken) {
    try {
      if (!global.speechSynthesis || typeof global.SpeechSynthesisUtterance === 'undefined') {
        emitSpeaking(false);
        playGentleTtsChime();
        return;
      }
      const langTag = getSpeechLangTag();
      const langPrefix = String(langTag || 'ar-SA').split('-')[0].toLowerCase();

      loadVoicesWithWait(function (voices) {
        if (myToken !== speechToken) return;
        const matchedVoice = pickBestVoice(voices, langTag);
        // CRITICAL: Never let a browser read Arabic (or any non-English text) with an English voice!
        if (!matchedVoice && langPrefix !== 'en') {
          emitSpeaking(false);
          playGentleTtsChime();
          return;
        }
        // Double-check matched voice is genuinely not English when UI expects non-English speech
        if (matchedVoice && langPrefix !== 'en') {
          const mvLang = String(matchedVoice.lang || '').toLowerCase();
          if (mvLang && mvLang.indexOf(langPrefix) !== 0) {
            emitSpeaking(false);
            playGentleTtsChime();
            return;
          }
        }
        try {
          global.speechSynthesis.cancel();
          const utter = new global.SpeechSynthesisUtterance(spokenText);
          utter.lang = matchedVoice ? matchedVoice.lang : langTag;
          if (matchedVoice) utter.voice = matchedVoice;
          utter.rate = 0.95;

          utter.onstart = function () {
            if (myToken === speechToken) emitSpeaking(true);
          };
          utter.onend = function () {
            if (myToken === speechToken) emitSpeaking(false);
          };
          utter.onerror = function () {
            if (myToken === speechToken) emitSpeaking(false);
          };
          emitSpeaking(true);
          global.speechSynthesis.speak(utter);
        } catch (err) {
          if (myToken === speechToken) emitSpeaking(false);
        }
      });
    } catch (e) {
      if (myToken === speechToken) emitSpeaking(false);
    }
  }

  // Pre-warm voices list early so Chrome populates Arabic/foreign voices before first equation
  try {
    if (global.speechSynthesis) {
      readVoices();
      if (typeof global.speechSynthesis.addEventListener === 'function') {
        voicesListenerBound = true;
        global.speechSynthesis.addEventListener('voiceschanged', function () { readVoices(); });
      }
    }
  } catch (e) {}

  function stopSpeech() {
    speechToken += 1;
    if (ttsAudio) {
      try {
        ttsAudio.onended = null;
        ttsAudio.onerror = null;
        ttsAudio.onplaying = null;
        ttsAudio.pause();
        ttsAudio.removeAttribute('src');
        ttsAudio.load();
      } catch (e) {}
    }
    try {
      if (global.speechSynthesis) global.speechSynthesis.cancel();
    } catch (e) {}
    emitSpeaking(false);
  }

  function speakEquation(a, operator, b, forceSpeak) {
    if (muted) return;
    if (!forceSpeak && !ttsEnabled) return;

    stopSpeech();
    const myToken = speechToken;
    const spokenText = formatSpokenEquation(a, operator, b);
    const ttsLang = getTtsLangCode();
    const url = 'https://translate.google.com/translate_tts?ie=UTF-8&q=' +
      encodeURIComponent(spokenText) + '&tl=' + encodeURIComponent(ttsLang) + '&client=tw-ob';

    try {
      if (!ttsAudio) {
        ttsAudio = document.createElement('audio');
        ttsAudio.preload = 'auto';
      }
      // CRITICAL: prevent Referer header so Google TTS does not block playback
      ttsAudio.setAttribute('referrerpolicy', 'no-referrer');
      ttsAudio.referrerPolicy = 'no-referrer';

      let fellBack = false;
      function triggerFallback() {
        if (fellBack || myToken !== speechToken) return;
        fellBack = true;
        fallbackWebSpeech(spokenText, myToken);
      }

      ttsAudio.onplaying = function () {
        if (myToken === speechToken) emitSpeaking(true);
      };
      ttsAudio.onended = function () {
        if (myToken === speechToken) emitSpeaking(false);
      };
      ttsAudio.onerror = triggerFallback;

      ttsAudio.src = url;
      emitSpeaking(true);
      const playPromise = ttsAudio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(triggerFallback);
      }
    } catch (e) {
      fallbackWebSpeech(spokenText, myToken);
    }
  }

  function ensureContext() {
    if (muted) return null;
    if (!audioCtx) {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function playTone(freq, startOffset, duration, type, volume, slideTo) {
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  const Sound = {
    isMuted: function () {
      return muted;
    },

    toggleMute: function () {
      muted = !muted;
      try {
        localStorage.setItem(MUTE_KEY, String(muted));
      } catch (e) {}
      if (muted) stopSpeech();
      else this.click();
      return muted;
    },

    isTTSEnabled: function () {
      return ttsEnabled;
    },

    toggleTTS: function () {
      ttsEnabled = !ttsEnabled;
      try {
        localStorage.setItem(TTS_KEY, String(ttsEnabled));
      } catch (e) {}
      if (!ttsEnabled) stopSpeech();
      else this.click();
      return ttsEnabled;
    },

    setSpeakingListener: function (fn) {
      speakingListener = typeof fn === 'function' ? fn : null;
    },

    formatSpokenEquation: formatSpokenEquation,
    speakEquation: speakEquation,
    stopSpeech: stopSpeech,

    unlock: function () {
      ensureContext();
    },

    click: function () {
      playTone(520, 0, 0.07, 'sine', 0.1, 660);
    },

    correct: function () {
      playTone(523.25, 0, 0.12, 'triangle', 0.18);      // C5
      playTone(659.25, 0.08, 0.13, 'triangle', 0.18);   // E5
      playTone(783.99, 0.16, 0.22, 'triangle', 0.2);    // G5
    },

    wrong: function () {
      playTone(260, 0, 0.16, 'sawtooth', 0.12, 200);
      playTone(195, 0.14, 0.24, 'sawtooth', 0.13, 145);
    },

    streak: function () {
      playTone(587.33, 0, 0.1, 'triangle', 0.2);        // D5
      playTone(783.99, 0.07, 0.1, 'triangle', 0.2);     // G5
      playTone(987.77, 0.14, 0.12, 'triangle', 0.2);    // B5
      playTone(1174.66, 0.21, 0.28, 'sine', 0.22);      // D6
    },

    coin: function () {
      playTone(987.77, 0, 0.08, 'sine', 0.14);          // B5
      playTone(1318.51, 0.06, 0.18, 'sine', 0.15);      // E6
    },

    buy: function () {
      playTone(523.25, 0, 0.09, 'triangle', 0.16);
      playTone(659.25, 0.07, 0.09, 'triangle', 0.16);
      playTone(783.99, 0.14, 0.09, 'triangle', 0.16);
      playTone(1046.5, 0.21, 0.26, 'sine', 0.2);
    },

    equip: function () {
      playTone(440, 0, 0.08, 'sine', 0.14, 620);
      playTone(660, 0.07, 0.12, 'triangle', 0.14, 760);
    },

    start: function () {
      playTone(440, 0, 0.1, 'triangle', 0.18);
      playTone(554.37, 0.1, 0.1, 'triangle', 0.18);
      playTone(659.25, 0.2, 0.22, 'triangle', 0.2);
    },

    tick: function () {
      playTone(840, 0, 0.045, 'square', 0.045);
    },

    countdownBeep: function () {
      playTone(660, 0, 0.11, 'sine', 0.14);
    },

    countdownGo: function () {
      playTone(587.33, 0, 0.1, 'triangle', 0.18);
      playTone(880, 0.09, 0.14, 'triangle', 0.2);
      playTone(1174.66, 0.19, 0.28, 'sine', 0.22);
    },

    finish: function () {
      playTone(523.25, 0, 0.14, 'triangle', 0.18);
      playTone(659.25, 0.12, 0.14, 'triangle', 0.18);
      playTone(783.99, 0.24, 0.16, 'triangle', 0.18);
      playTone(1046.5, 0.36, 0.36, 'triangle', 0.22);
    },

    mastery: function () {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach(function (n, idx) {
        playTone(n, idx * 0.08, 0.26, 'triangle', 0.2);
      });
    },

    victory: function () {
      const melody = [
        [523.25, 0, 0.14],
        [523.25, 0.15, 0.14],
        [659.25, 0.3, 0.16],
        [783.99, 0.48, 0.28],
        [659.25, 0.78, 0.16],
        [1046.5, 0.96, 0.5]
      ];
      melody.forEach(function (m) {
        playTone(m[0], m[1], m[2], 'triangle', 0.2);
      });
    }
  };

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.Sound = Sound;
})(window);
