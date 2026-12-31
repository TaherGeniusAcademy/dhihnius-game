/* =========================================================
   js/voice_answer.js — Hands-Free Multilingual Voice Answer
   - Web Speech API (SpeechRecognition || webkitSpeechRecognition)
   - Synced to active app language (ar-SA, en-US, fr-FR, de-DE,
     ja-JP, zh-CN, tr-TR)
   - Robust spoken-number parser for digits (ASCII + Eastern Arabic
     ٠-٩) AND spoken words across all 7 languages (including
     colloquial Arabic STT variants!)
   - Debounce/cooldown so 1 utterance never triggers 2 questions
   - Auto-restart on onend during active round + clean leak-free stop
   ========================================================= */
(function (global) {
  'use strict';

  var LANG_CODES = {
    ar: 'ar-SA',
    en: 'en-US',
    fr: 'fr-FR',
    de: 'de-DE',
    ja: 'ja-JP',
    zh: 'zh-CN',
    tr: 'tr-TR'
  };

  var ARABIC_INDIC = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9' };

  function normalizeArabic(s) {
    return String(s || '')
      .replace(/[٠-٩]/g, function (d) { return ARABIC_INDIC[d] || d; })
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[.,!?،؛؟\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  var AR_MAP = {
    'صفر':0,'زيرو':0,
    'واحد':1,'وحده':1,'احد':1,'احدى':1,
    'اثنان':2,'اثنين':2,'اتنين':2,'تنين':2,'اثنتان':2,'زوج':2,
    'ثلاثه':3,'تلاته':3,'ثلاث':3,'تلات':3,
    'اربعه':4,'اربع':4,
    'خمسه':5,'خمس':5,
    'سته':6,'ست':6,
    'سبعه':7,'سبع':7,
    'ثمانيه':8,'تمانيه':8,'ثمان':8,'تمان':8,
    'تسعه':9,'تسع':9,
    'عشره':10,'عشر':10,
    'احد عشر':11,'حداشر':11,'احدعشر':11,'احداشر':11,
    'اثنا عشر':12,'اثني عشر':12,'اتناشر':12,'طناشر':12,'اثنعشر':12,
    'ثلاثه عشر':13,'تلتاشر':13,'تلطاشر':13,'ثلاثة عشر':13,
    'اربعه عشر':14,'اربعتاشر':14,'اربعطاشر':14,
    'خمسه عشر':15,'خمستاشر':15,'خمسطاشر':15,
    'سته عشر':16,'ستاشر':16,'سطاشر':16,
    'سبعه عشر':17,'سبعتاشر':17,'سبعطاشر':17,
    'ثمانيه عشر':18,'تمنتاشر':18,'تمنطاشر':18,'ثماني عشر':18,
    'تسعه عشر':19,'تسعتاشر':19,'تسعطاشر':19,
    'عشرون':20,'عشرين':20,
    'ثلاثون':30,'ثلاثين':30,'تلاتين':30,
    'اربعون':40,'اربعين':40,
    'خمسون':50,'خمسين':50,
    'ستون':60,'ستين':60,
    'سبعون':70,'سبعين':70,
    'ثمانون':80,'ثمانين':80,'تمانين':80,
    'تسعون':90,'تسعين':90,
    'مائه':100,'مئه':100,'ميه':100,'ميت':100,
    'مائتان':200,'ميتين':200
  };

  var EN_ONES = { zero:0,oh:0,one:1,won:1,two:2,to:2,too:2,three:3,four:4,for:4,five:5,six:6,seven:7,eight:8,ate:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19 };
  var EN_TENS = { twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90 };

  var FR_MAP = {
    'zero':0,'zéro':0,'un':1,'une':1,'deux':2,'trois':3,'quatre':4,'cinq':5,'six':6,'sept':7,'huit':8,'neuf':9,'dix':10,
    'onze':11,'douze':12,'treize':13,'quatorze':14,'quinze':15,'seize':16,'vingt':20,'trente':30,'quarante':40,'cinquante':50,
    'soixante':60,'cent':100
  };

  var DE_MAP = {
    'null':0,'eins':1,'ein':1,'zwei':2,'drei':3,'vier':4,'fünf':5,'funf':5,'sechs':6,'sieben':7,'acht':8,'neun':9,'zehn':10,
    'elf':11,'zwölf':12,'zwolf':12,'dreizehn':13,'vierzehn':14,'fünfzehn':15,'sechzehn':16,'siebzehn':17,'achtzehn':18,'neunzehn':19,
    'zwanzig':20,'dreißig':30,'dreissig':30,'vierzig':40,'fünfzig':50,'sechzig':60,'siebzig':70,'achtzig':80,'neunzig':90,'hundert':100
  };

  var TR_ONES = { 'sıfır':0,'sifir':0,'bir':1,'iki':2,'üç':3,'uc':3,'dört':4,'dort':4,'beş':5,'bes':5,'altı':6,'alti':6,'yedi':7,'sekiz':8,'dokuz':9 };
  var TR_TENS = { 'on':10,'yirmi':20,'otuz':30,'kırk':40,'kirk':40,'elli':50,'altmış':60,'altmis':60,'yetmiş':70,'yetmis':70,'seksen':80,'doksan':90,'yüz':100,'yuz':100 };

  var CJK_DIGITS = { '零':0,'〇':0,'一':1,'いち':1,'二':2,'に':2,'三':3,'さん':3,'四':4,'し':4,'よん':4,'五':5,'ご':5,'六':6,'ろく':6,'七':7,'なな':7,'しち':7,'八':8,'はち':8,'九':9,'きゅう':9,'く':9 };

  function parseArabicNumber(text) {
    var norm = normalizeArabic(text);
    if (AR_MAP[norm] !== undefined) return AR_MAP[norm];
    // Handle exact compound phrases: "سته وخمسون" / "اربعه وستين" / "خمسه و عشرين"
    var joined = norm.replace(/\s+و\s+/g, ' و');
    var tokens = joined.split(/\s+/);
    var total = 0;
    var found = false;
    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i].replace(/^و/, '');
      if (i + 1 < tokens.length && AR_MAP[tk + ' ' + tokens[i + 1].replace(/^و/, '')] !== undefined) {
        total += AR_MAP[tk + ' ' + tokens[i + 1].replace(/^و/, '')];
        found = true; i++;
      } else if (AR_MAP[tk] !== undefined) {
        total += AR_MAP[tk];
        found = true;
      }
    }
    return found ? total : null;
  }

  function parseEnglish(text) {
    var clean = text.toLowerCase().replace(/[-,]/g, ' ').replace(/\band\b/g, ' ').trim();
    var parts = clean.split(/\s+/);
    var cur = 0, total = 0, found = false;
    for (var i = 0; i < parts.length; i++) {
      var w = parts[i];
      if (EN_ONES[w] !== undefined) { cur += EN_ONES[w]; found = true; }
      else if (EN_TENS[w] !== undefined) { cur += EN_TENS[w]; found = true; }
      else if (w === 'hundred') { cur = (cur || 1) * 100; total += cur; cur = 0; found = true; }
    }
    return found ? (total + cur) : null;
  }

  function parseFrench(text) {
    var s = text.toLowerCase().replace(/[-,]/g, ' ').replace(/\bet\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (s.indexOf('quatre vingt dix') !== -1) {
      var r90 = s.replace('quatre vingt dix', '').trim();
      return 90 + (FR_MAP[r90] || 0);
    }
    if (s.indexOf('quatre vingt') !== -1) {
      var r80 = s.replace('quatre vingt', '').trim();
      return 80 + (FR_MAP[r80] || 0);
    }
    if (s.indexOf('soixante dix') !== -1) {
      var r70 = s.replace('soixante dix', '').trim();
      return 70 + (FR_MAP[r70] || 0);
    }
    var total = 0, found = false;
    s.split(' ').forEach(function (w) {
      if (FR_MAP[w] !== undefined) { total += FR_MAP[w]; found = true; }
    });
    return found ? total : null;
  }

  function parseGerman(text) {
    var s = text.toLowerCase().replace(/\s+/g, '').trim();
    if (DE_MAP[s] !== undefined) return DE_MAP[s];
    var m = s.match(/^(ein|zwei|drei|vier|fünf|funf|sechs|sieben|acht|neun)und(zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)$/);
    if (m) return (DE_MAP[m[1]] || 0) + (DE_MAP[m[2]] || 0);
    return null;
  }

  function parseTurkish(text) {
    var parts = text.toLowerCase().replace(/[,.-]/g, ' ').split(/\s+/);
    var total = 0, found = false;
    parts.forEach(function (w) {
      if (TR_TENS[w] !== undefined) { total += TR_TENS[w]; found = true; }
      else if (TR_ONES[w] !== undefined) { total += TR_ONES[w]; found = true; }
    });
    return found ? total : null;
  }

  function parseCJK(text) {
    var s = text.replace(/\s+/g, '');
    if (/^[零〇一二三四五六七八九十百]+$/.test(s)) {
      if (s === '百' || s === '一百') return 100;
      var total = 0, num = 0;
      for (var i = 0; i < s.length; i++) {
        var ch = s[i];
        if (CJK_DIGITS[ch] !== undefined) num = CJK_DIGITS[ch];
        else if (ch === '十') { total += (num || 1) * 10; num = 0; }
        else if (ch === '百') { total += (num || 1) * 100; num = 0; }
      }
      return total + num;
    }
    return null;
  }

  function parseSpokenNumbers(rawTranscript, lang) {
    var results = [];
    var normDigits = String(rawTranscript || '').replace(/[٠-٩]/g, function (d) { return ARABIC_INDIC[d] || d; });
    var matches = normDigits.match(/\d+/g);
    if (matches) {
      matches.forEach(function (m) {
        var n = parseInt(m, 10);
        if (!isNaN(n)) results.push(n);
      });
    }
    if (results.length > 0) return results;

    var l = lang || 'ar';
    var parsed = null;
    if (l === 'ar') parsed = parseArabicNumber(rawTranscript);
    else if (l === 'en') parsed = parseEnglish(rawTranscript);
    else if (l === 'fr') parsed = parseFrench(rawTranscript);
    else if (l === 'de') parsed = parseGerman(rawTranscript);
    else if (l === 'tr') parsed = parseTurkish(rawTranscript);
    else if (l === 'zh' || l === 'ja') parsed = parseCJK(rawTranscript);
    if (parsed !== null && !isNaN(parsed)) results.push(parsed);
    return results;
  }

  var SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition || null;

  var VoiceAnswer = {
    recognition: null,
    active: false,
    lastTriggerMs: 0,
    lastProblemKey: '',
    callbacks: {},

    isSupported: function () {
      return Boolean(SpeechRec);
    },

    parseSpokenNumbers: parseSpokenNumbers,

    start: function (opts) {
      opts = opts || {};
      this.callbacks = opts;
      if (!SpeechRec) {
        if (opts.onError) opts.onError('unsupported');
        return false;
      }
      this.stop();
      this.active = true;
      this.lastProblemKey = '';
      this._createAndStart();
      return true;
    },

    _createAndStart: function () {
      if (!this.active || !SpeechRec) return;
      var self = this;
      try {
        var rec = new SpeechRec();
        var lang = (global.DhihniusI18n && global.DhihniusI18n.getLang) ? global.DhihniusI18n.getLang() : 'ar';
        rec.lang = LANG_CODES[lang] || 'ar-SA';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 3;

        rec.onstart = function () {
          if (self.callbacks.onState) self.callbacks.onState('listening');
        };

        rec.onresult = function (event) {
          if (!self.active) return;
          var bestTranscript = '';
          var candidates = [];
          for (var i = event.resultIndex; i < event.results.length; i++) {
            var res = event.results[i];
            for (var a = 0; a < res.length; a++) {
              var txt = (res[a] && res[a].transcript) ? String(res[a].transcript).trim() : '';
              if (!txt) continue;
              if (!bestTranscript) bestTranscript = txt;
              parseSpokenNumbers(txt, lang).forEach(function (num) {
                if (candidates.indexOf(num) === -1) candidates.push(num);
              });
            }
          }
          if (bestTranscript && self.callbacks.onTranscript) {
            self.callbacks.onTranscript(bestTranscript, candidates);
          }
          if (candidates.length > 0 && self.callbacks.onNumbers) {
            var now = Date.now();
            if (now - self.lastTriggerMs < 950) return;
            var accepted = self.callbacks.onNumbers(candidates, self.lastProblemKey);
            if (accepted) {
              self.lastTriggerMs = now;
              self.lastProblemKey = String(accepted);
            }
          }
        };

        rec.onerror = function (e) {
          var code = (e && e.error) || 'error';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            self.active = false;
            if (self.callbacks.onState) self.callbacks.onState('denied');
            if (self.callbacks.onError) self.callbacks.onError('denied');
          } else if (code !== 'no-speech' && code !== 'aborted') {
            if (self.callbacks.onState) self.callbacks.onState('idle');
          }
        };

        rec.onend = function () {
          if (self.active) {
            setTimeout(function () {
              if (self.active) self._createAndStart();
            }, 220);
          } else if (self.callbacks.onState) {
            self.callbacks.onState('stopped');
          }
        };

        this.recognition = rec;
        rec.start();
      } catch (err) {
        if (this.callbacks.onError) this.callbacks.onError('error');
      }
    },

    resetForProblem: function (probKey) {
      this.lastProblemKey = String(probKey || '');
    },

    stop: function () {
      this.active = false;
      if (this.recognition) {
        try {
          this.recognition.onend = null;
          this.recognition.onresult = null;
          this.recognition.abort();
        } catch (e) {}
        this.recognition = null;
      }
      if (this.callbacks && this.callbacks.onState) {
        this.callbacks.onState('stopped');
      }
    }
  };

  global.DhihniusVoice = VoiceAnswer;
})(window);
