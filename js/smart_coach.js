/**
 * Dhihnius | ذِهْنيوس — Smart Mental Math Coach (js/smart_coach.js)
 * Features:
 *  - Fluency tiers (Learning / Proficient / Mental Genius) using accuracy & speed
 *  - Inverse relationship diagnosis (× ↔ ÷, + ↔ −)
 *  - Targeted mental math strategies bank in 7 languages
 *  - Spaced repetition queue for missed/slow facts in localStorage
 *  - Actionable next-mission recommendation with theme-aware CSS
 */
(function (global) {
  'use strict';

  const OP_SYMBOLS = { mul: '×', add: '+', sub: '−', div: '÷' };
  const INVERSE_MAP = { div: 'mul', sub: 'add', mul: 'div', add: 'sub' };

  const I18N_COACH = {
    ar: {
      title: 'المدرب الذكي',
      tierLearning: 'قيد التعلّم',
      tierProficient: 'متقن',
      tierGenius: 'عبقري الحساب الذهني',
      startBtn: 'ابدأ التدريب المقترح',
      focusMission: 'مهمة اليوم: درّب جدول {table} في {op} ({count} أسئلة)',
      inverseTip: 'ممتاز! أنت تتقن {strongOp} في جدول {table}. استخدم العلاقة العكسية لإتقان {weakOp} بسرعة!',
      dueReview: 'لديك {n} عملية تحتاج لمراجعة ذكية اليوم.',
      keepGoing: 'أداؤك رائع! واصل التدرّب لتصل إلى مستوى عبقري الحساب الذهني.',
      opNames: { mul: 'الضرب', add: 'الجمع', sub: 'الطرح', div: 'القسمة' },
      tricks: {
        mul9: 'حيلة ×9: اضرب في 10 ثم اطرح العدد نفسه!',
        mul4: 'حيلة ×4: ضاعف العدد مرتين (×2 ثم ×2).',
        mul5: 'حيلة ×5: اضرب في 10 ثم اقسم على 2.',
        mul8: 'حيلة ×8: ضاعف العدد 3 مرات متتالية.',
        add9: 'حيلة +9: أضف 10 ثم اطرح 1!',
        sub9: 'حيلة −9: اطرح 10 ثم أضف 1!',
        div: 'تذكّر: القسمة هي عكس الضرب — اسأل نفسك: ما العدد الذي أضربه في المقسوم عليه؟',
        sub: 'تذكّر: الطرح هو عكس الجمع — كم أحتاج لأصل من العدد الصغير إلى الكبير؟',
        default: 'ركّز على الدقة أولاً ثم زِد سرعتك تدريجياً!'
      }
    },
    en: {
      title: 'Smart Coach',
      tierLearning: 'Learning',
      tierProficient: 'Proficient',
      tierGenius: 'Mental Genius',
      startBtn: 'Start Recommended Training',
      focusMission: 'Focus Mission: Practice Table {table} ({op}) — {count} questions',
      inverseTip: 'Great! You mastered {strongOp} for table {table}. Use the inverse fact to solve {weakOp} faster!',
      dueReview: 'You have {n} facts ready for smart review today.',
      keepGoing: 'Awesome progress! Keep practicing to reach Mental Genius speed.',
      opNames: { mul: 'Multiplication', add: 'Addition', sub: 'Subtraction', div: 'Division' },
      tricks: {
        mul9: '×9 Trick: Multiply by 10, then subtract the number itself!',
        mul4: '×4 Trick: Double the number twice (×2, then ×2).',
        mul5: '×5 Trick: Multiply by 10, then divide by 2.',
        mul8: '×8 Trick: Double the number 3 times.',
        add9: '+9 Trick: Add 10, then subtract 1!',
        sub9: '−9 Trick: Subtract 10, then add 1!',
        div: 'Tip: Division is the inverse of multiplication!',
        sub: 'Tip: Subtraction is the inverse of addition — count up from the smaller number!',
        default: 'Focus on accuracy first, then build your speed!'
      }
    },
    fr: {
      title: 'Coach Intelligent',
      tierLearning: 'En apprentissage',
      tierProficient: 'Maîtrisé',
      tierGenius: 'Génie Mental',
      startBtn: 'Lancer l’entraînement',
      focusMission: 'Mission : Entraîne la table {table} ({op}) — {count} questions',
      inverseTip: 'Bravo ! Tu maîtrises {strongOp} pour la table {table}. Utilise l’inverse pour {weakOp} !',
      dueReview: 'Tu as {n} calculs à réviser aujourd’hui.',
      keepGoing: 'Superbe progression ! Continue pour atteindre le niveau Génie.',
      opNames: { mul: 'Multiplication', add: 'Addition', sub: 'Soustraction', div: 'Division' },
      tricks: {
        mul9: 'Astuce ×9 : Multiplie par 10, puis retire le nombre !',
        mul4: 'Astuce ×4 : Double le nombre deux fois.',
        mul5: 'Astuce ×5 : Multiplie par 10, puis divise par 2.',
        mul8: 'Astuce ×8 : Double le nombre 3 fois.',
        add9: 'Astuce +9 : Ajoute 10, puis retire 1 !',
        sub9: 'Astuce −9 : Retire 10, puis ajoute 1 !',
        div: 'Astuce : La division est l’inverse de la multiplication !',
        sub: 'Astuce : La soustraction est l’inverse de l’addition !',
        default: 'Vise d’abord la précision, puis la vitesse !'
      }
    },
    de: {
      title: 'Smarter Trainer',
      tierLearning: 'Im Lernen',
      tierProficient: 'Sicher',
      tierGenius: 'Rechengenie',
      startBtn: 'Empfohlenes Training starten',
      focusMission: 'Mission: Übe die {table}er-Reihe ({op}) — {count} Fragen',
      inverseTip: 'Super! Du beherrschst {strongOp} bei {table}. Nutze die Umkehraufgabe für {weakOp}!',
      dueReview: 'Du hast {n} Aufgaben zur Wiederholung.',
      keepGoing: 'Starke Leistung! Bleib dran für Genie-Tempo.',
      opNames: { mul: 'Multiplikation', add: 'Addition', sub: 'Subtraktion', div: 'Division' },
      tricks: {
        mul9: '×9-Trick: Mal 10, dann die Zahl abziehen!',
        mul4: '×4-Trick: Zweimal verdoppeln.',
        mul5: '×5-Trick: Mal 10, dann halbieren.',
        mul8: '×8-Trick: Dreimal verdoppeln.',
        add9: '+9-Trick: Plus 10, dann minus 1!',
        sub9: '−9-Trick: Minus 10, dann plus 1!',
        div: 'Tipp: Geteilt ist die Umkehrung von Mal!',
        sub: 'Tipp: Minus ist die Umkehrung von Plus!',
        default: 'Erst genau, dann schnell!'
      }
    },
    ja: {
      title: 'スマートコーチ',
      tierLearning: '学習中',
      tierProficient: '習熟',
      tierGenius: '暗算の天才',
      startBtn: 'おすすめ練習を開始',
      focusMission: '今日の目標：{table}の段（{op}）を{count}問練習しよう',
      inverseTip: 'すごい！{table}の{strongOp}は得意だね。逆算を使って{weakOp}も速く解こう！',
      dueReview: '今日復習する問題が{n}問あります。',
      keepGoing: '順調です！この調子で天才レベルを目指そう！',
      opNames: { mul: 'かけ算', add: 'たし算', sub: 'ひき算', div: 'わり算' },
      tricks: {
        mul9: '×9のコツ：10倍してからその数をひく！',
        mul4: '×4のコツ：2倍を2回くり返す。',
        mul5: '×5のコツ：10倍して半分にする。',
        mul8: '×8のコツ：2倍を3回くり返す。',
        add9: '+9のコツ：10をたして1をひく！',
        sub9: '−9のコツ：10をひいて1をたす！',
        div: 'ヒント：わり算はかけ算の逆だよ！',
        sub: 'ヒント：ひき算はたし算の逆だよ！',
        default: 'まずは正確さ、その次にスピード！'
      }
    },
    zh: {
      title: '智能教练',
      tierLearning: '学习中',
      tierProficient: '熟练',
      tierGenius: '心算天才',
      startBtn: '开始推荐训练',
      focusMission: '今日任务：练习 {table} 的{op}（{count} 题）',
      inverseTip: '太棒了！你已经掌握了 {table} 的{strongOp}，用逆运算快速攻克{weakOp}吧！',
      dueReview: '今天有 {n} 道题需要智能复习。',
      keepGoing: '进步很快！继续保持，冲刺心算天才！',
      opNames: { mul: '乘法', add: '加法', sub: '减法', div: '除法' },
      tricks: {
        mul9: '×9技巧：先乘10，再减去原数！',
        mul4: '×4技巧：连续翻倍两次。',
        mul5: '×5技巧：先乘10，再除以2。',
        mul8: '×8技巧：连续翻倍三次。',
        add9: '+9技巧：先加10，再减1！',
        sub9: '−9技巧：先减10，再加1！',
        div: '提示：除法是乘法的逆运算！',
        sub: '提示：减法是加法的逆运算！',
        default: '先求准确，再提速度！'
      }
    },
    tr: {
      title: 'Akıllı Koç',
      tierLearning: 'Öğreniyor',
      tierProficient: 'Usta',
      tierGenius: 'Zihin Dehası',
      startBtn: 'Önerilen Eğitimi Başlat',
      focusMission: 'Bugünün Görevi: {table} tablosu ({op}) — {count} soru',
      inverseTip: 'Harika! {table} tablosunda {strongOp} çok iyi. Tersini kullanarak {weakOp} hızlandır!',
      dueReview: 'Bugün tekrar edilecek {n} işlem var.',
      keepGoing: 'Süper gidiyorsun! Deha hızına ulaşmak için devam et.',
      opNames: { mul: 'Çarpma', add: 'Toplama', sub: 'Çıkarma', div: 'Bölme' },
      tricks: {
        mul9: '×9 İpucu: 10 ile çarp, sonra sayıyı çıkar!',
        mul4: '×4 İpucu: Sayıyı iki kez ikiye katla.',
        mul5: '×5 İpucu: 10 ile çarp, sonra 2’ye böl.',
        mul8: '×8 İpucu: Sayıyı üç kez ikiye katla.',
        add9: '+9 İpucu: 10 ekle, sonra 1 çıkar!',
        sub9: '−9 İpucu: 10 çıkar, sonra 1 ekle!',
        div: 'İpucu: Bölme, çarpmanın tersidir!',
        sub: 'İpucu: Çıkarma, toplamanın tersidir!',
        default: 'Önce doğruluk, sonra hız!'
      }
    }
  };

  function getLang() {
    if (global.DhihniusI18n && typeof global.DhihniusI18n.getLang === 'function') {
      const l = global.DhihniusI18n.getLang();
      if (I18N_COACH[l]) return l;
    }
    try {
      const raw = (localStorage.getItem('dhihnius_lang') || document.documentElement.lang || 'ar').slice(0, 2);
      return I18N_COACH[raw] ? raw : 'ar';
    } catch (_) {
      return 'ar';
    }
  }

  function t(key, vars) {
    const dict = I18N_COACH[getLang()];
    let str = dict[key] || I18N_COACH.en[key] || key;
    if (vars && typeof str === 'string') {
      Object.keys(vars).forEach(function (k) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return str;
  }

  function getUserKey(userId) {
    const base = 'smart_coach_' + (userId || 'guest');
    if (global.DhihniusAuth && typeof global.DhihniusAuth.getScopedKey === 'function') {
      return global.DhihniusAuth.getScopedKey(base);
    }
    return 'dhihnius_local_' + base;
  }

  function loadData(userId) {
    try {
      const raw = localStorage.getItem(getUserKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (!parsed.stats) parsed.stats = {};
          if (!parsed.reviewQueue) parsed.reviewQueue = {};
          return parsed;
        }
      }
    } catch (_) {}
    return { stats: {}, reviewQueue: {} };
  }

  function saveData(userId, data) {
    try {
      localStorage.setItem(getUserKey(userId), JSON.stringify(data));
    } catch (_) {}
  }

  function getFluencyTier(stat) {
    if (!stat || stat.attempts === 0) return 'learning';
    const acc = stat.correct / stat.attempts;
    const avgSec = stat.totalTimeSec / stat.attempts;
    if (acc >= 0.95 && avgSec <= 2.8 && stat.attempts >= 5) return 'genius';
    if (acc >= 0.85 && avgSec <= 5.0 && stat.attempts >= 3) return 'proficient';
    return 'learning';
  }

  function tierLabel(tier) {
    if (tier === 'genius') return t('tierGenius');
    if (tier === 'proficient') return t('tierProficient');
    return t('tierLearning');
  }

  function getTrick(op, table) {
    const tricks = I18N_COACH[getLang()].tricks;
    const tbl = Number(table);
    if (op === 'mul' && tbl === 9) return tricks.mul9;
    if (op === 'mul' && tbl === 4) return tricks.mul4;
    if (op === 'mul' && tbl === 5) return tricks.mul5;
    if (op === 'mul' && tbl === 8) return tricks.mul8;
    if (op === 'add' && tbl === 9) return tricks.add9;
    if (op === 'sub' && tbl === 9) return tricks.sub9;
    if (op === 'div') return tricks.div;
    if (op === 'sub') return tricks.sub;
    return tricks.default;
  }

  function recordAttempt(userId, op, table, a, b, answer, isCorrect, responseTimeSec) {
    const data = loadData(userId);
    const tbl = Math.max(1, Math.min(10, Math.round(Number(table) || 1)));
    const statKey = op + '_' + tbl;
    if (!data.stats[statKey]) {
      data.stats[statKey] = { op: op, table: tbl, attempts: 0, correct: 0, totalTimeSec: 0 };
    }
    const s = data.stats[statKey];
    const sec = Math.min(Math.max(Number(responseTimeSec) || 2, 0.3), 30);
    s.attempts += 1;
    if (isCorrect) s.correct += 1;
    s.totalTimeSec += sec;

    // Spaced Repetition Queue management
    const factKey = op + ':' + a + ':' + b;
    const isSlow = sec > 4.5;
    if (!isCorrect || isSlow) {
      data.reviewQueue[factKey] = {
        op: op,
        a: a,
        b: b,
        table: tbl,
        answer: answer,
        streakFast: 0,
        nextDueAt: Date.now() + 90 * 1000
      };
    } else if (data.reviewQueue[factKey]) {
      data.reviewQueue[factKey].streakFast += 1;
      if (data.reviewQueue[factKey].streakFast >= 2) {
        delete data.reviewQueue[factKey];
      } else {
        data.reviewQueue[factKey].nextDueAt = Date.now() + 10 * 60 * 1000;
      }
    }

    saveData(userId, data);
    return s;
  }

  function getNextSpacedQuestion(userId, filterOp) {
    const data = loadData(userId);
    const now = Date.now();
    const candidates = Object.keys(data.reviewQueue).map(function (k) { return data.reviewQueue[k]; }).filter(function (q) {
      return q && q.nextDueAt <= now && (!filterOp || filterOp === 'all' || filterOp === 'mixed' || q.op === filterOp);
    });
    if (!candidates.length) return null;
    candidates.sort(function (x, y) { return x.nextDueAt - y.nextDueAt; });
    return candidates[0];
  }

  function getDueCount(userId) {
    const data = loadData(userId);
    const now = Date.now();
    return Object.keys(data.reviewQueue).filter(function (k) { return data.reviewQueue[k] && data.reviewQueue[k].nextDueAt <= now; }).length;
  }

  function getRecommendation(userId) {
    const data = loadData(userId);
    const dict = I18N_COACH[getLang()];
    const entries = Object.keys(data.stats).map(function (k) { return data.stats[k]; });
    const dueCount = getDueCount(userId);

    if (!entries.length) {
      return {
        op: 'mul',
        table: 7,
        count: 10,
        tier: 'learning',
        dueCount: dueCount,
        message: t('focusMission', { table: 7, op: dict.opNames.mul, count: 10 }),
        tip: getTrick('mul', 7)
      };
    }

    let weakest = entries[0];
    let worstScore = Infinity;
    entries.forEach(function (s) {
      const acc = s.correct / Math.max(1, s.attempts);
      const avgTime = s.totalTimeSec / Math.max(1, s.attempts);
      const fluencyScore = acc * 100 - avgTime * 4;
      if (fluencyScore < worstScore) {
        worstScore = fluencyScore;
        weakest = s;
      }
    });

    const tier = getFluencyTier(weakest);
    const invOp = INVERSE_MAP[weakest.op];
    const invStat = data.stats[invOp + '_' + weakest.table];
    const invTier = invStat ? getFluencyTier(invStat) : 'learning';

    let message = t('focusMission', {
      table: weakest.table,
      op: dict.opNames[weakest.op] || weakest.op,
      count: 10
    });

    if ((weakest.op === 'div' || weakest.op === 'sub') && invTier !== 'learning') {
      message = t('inverseTip', {
        strongOp: dict.opNames[invOp],
        weakOp: dict.opNames[weakest.op],
        table: weakest.table
      });
    } else if (tier === 'genius') {
      message = t('keepGoing');
    }

    return {
      op: weakest.op,
      table: weakest.table,
      count: 10,
      tier: tier,
      dueCount: dueCount,
      message: message,
      tip: getTrick(weakest.op, weakest.table)
    };
  }

  function renderCoachCard(containerEl, userId, onStartMission) {
    if (!containerEl) return;
    const rec = getRecommendation(userId);
    const dueHtml = rec.dueCount > 0
      ? '<div class="sc-due">🔄 ' + t('dueReview', { n: rec.dueCount }) + '</div>'
      : '';

    containerEl.innerHTML =
      '<div class="sc-card">' +
        '<div class="sc-head">' +
          '<div class="sc-title">🧠 ' + t('title') + '</div>' +
          '<span class="sc-tier-badge tier-' + rec.tier + '">' + tierLabel(rec.tier) + '</span>' +
        '</div>' +
        '<div class="sc-msg">' + rec.message + '</div>' +
        '<div class="sc-trick">💡 ' + rec.tip + '</div>' +
        dueHtml +
        '<button id="smart-coach-start-btn" type="button" class="sc-btn">🎯 ' + t('startBtn') + ' (' + (OP_SYMBOLS[rec.op] || '') + ' ' + rec.table + ')</button>' +
      '</div>';

    const btn = containerEl.querySelector('#smart-coach-start-btn');
    if (btn && typeof onStartMission === 'function') {
      btn.addEventListener('click', function () { onStartMission(rec); });
    }
  }

  global.SmartCoach = {
    recordAttempt: recordAttempt,
    getNextSpacedQuestion: getNextSpacedQuestion,
    getDueCount: getDueCount,
    getFluencyTier: getFluencyTier,
    tierLabel: tierLabel,
    getRecommendation: getRecommendation,
    renderCoachCard: renderCoachCard,
    getTrick: getTrick
  };
})(window);
