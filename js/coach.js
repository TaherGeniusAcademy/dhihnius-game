/* =========================================================
   js/coach.js — Full Per-Operation/Table Analytics Tracker,
   Session History, Daily Challenge Engine, Adaptive Coach,
   and Zero-Dependency Crisp SVG Chart Renderers
   ========================================================= */
(function (global) {
  'use strict';

  const OPS = ['mul', 'add', 'sub', 'div'];
  const OP_SYMBOLS = { mul: '×', add: '+', sub: '−', div: '÷' };
  const DAILY_GOAL = 10;
  const DAILY_REWARD = 50;
  const MAX_HISTORY = 30;

  function todayKey(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function emptyOpBucket() {
    const byTable = {};
    for (let t = 1; t <= 10; t++) {
      byTable[String(t)] = { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 };
    }
    return { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0, byTable: byTable };
  }

  function ensureStats(profile) {
    if (!profile) return null;
    if (!profile.stats || typeof profile.stats !== 'object') {
      profile.stats = {};
    }
    const s = profile.stats;
    if (!s.operations || typeof s.operations !== 'object') s.operations = {};
    OPS.forEach(function (op) {
      if (!s.operations[op] || typeof s.operations[op] !== 'object') {
        s.operations[op] = emptyOpBucket();
      } else {
        const b = s.operations[op];
        b.attempts = Number(b.attempts) || 0;
        b.correct = Number(b.correct) || 0;
        b.wrong = Number(b.wrong) || 0;
        b.totalTimeMs = Number(b.totalTimeMs) || 0;
        if (!b.byTable || typeof b.byTable !== 'object') b.byTable = {};
        for (let t = 1; t <= 10; t++) {
          const k = String(t);
          if (!b.byTable[k] || typeof b.byTable[k] !== 'object') {
            b.byTable[k] = { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 };
          } else {
            b.byTable[k].attempts = Number(b.byTable[k].attempts) || 0;
            b.byTable[k].correct = Number(b.byTable[k].correct) || 0;
            b.byTable[k].wrong = Number(b.byTable[k].wrong) || 0;
            b.byTable[k].totalTimeMs = Number(b.byTable[k].totalTimeMs) || 0;
          }
        }
      }
    });
    if (!s.weakFacts || typeof s.weakFacts !== 'object') s.weakFacts = {};
    if (!Array.isArray(s.history)) s.history = [];
    if (!s.daily || typeof s.daily !== 'object') {
      s.daily = {
        lastCompletedDate: null,
        streak: 0,
        bestStreak: 0,
        todayDate: todayKey(0),
        todayProgress: 0,
        todayGoal: DAILY_GOAL,
        todayClaimed: false
      };
    }

    // Reset daily progress if calendar date rolled over
    const tk = todayKey(0);
    if (s.daily.todayDate !== tk) {
      s.daily.todayDate = tk;
      s.daily.todayProgress = 0;
      s.daily.todayClaimed = s.daily.lastCompletedDate === tk;
      // Check if streak expired (missed yesterday)
      const yesterday = todayKey(-1);
      if (s.daily.lastCompletedDate && s.daily.lastCompletedDate !== tk && s.daily.lastCompletedDate !== yesterday) {
        s.daily.streak = 0;
      }
    }
    if (!s.daily.todayGoal) s.daily.todayGoal = DAILY_GOAL;
    return s;
  }

  function persist() {
    if (global.MulAcademy && global.MulAcademy.Shop && typeof global.MulAcademy.Shop.saveState === 'function') {
      global.MulAcademy.Shop.saveState();
    }
  }

  function calcAcc(correct, attempts) {
    if (!attempts || attempts <= 0) return 0;
    return Math.round((correct / attempts) * 100);
  }

  function calcAvgSpeed(totalTimeMs, attempts) {
    if (!attempts || attempts <= 0) return 0;
    return Number((totalTimeMs / attempts / 1000).toFixed(1));
  }

  function statusFor(attempts, accuracy) {
    if (!attempts || attempts <= 0) return 'none';
    if (accuracy >= 85) return 'mastered';
    if (accuracy >= 60) return 'improving';
    return 'needs';
  }

  /* ---------------- 1. Silent Per-Question & Session Recording ---------------- */
  function recordAnswer(profile, prob, isCorrect, responseTimeMs, isDailyChallenge) {
    if (!profile || profile.isVirtual || !prob) return { dailyCompletedNow: false, reward: 0 };
    const s = ensureStats(profile);
    const op = OPS.indexOf(prob.op) !== -1 ? prob.op : 'mul';
    const clampedMs = Math.max(250, Math.min(30000, Math.round(Number(responseTimeMs) || 2500)));
    const tblKey = String(Math.max(1, Math.min(10, Math.round(Number(prob.tableKey) || Number(prob.a) || 1))));

    const bucket = s.operations[op];
    bucket.attempts += 1;
    bucket.totalTimeMs += clampedMs;
    if (isCorrect) bucket.correct += 1;
    else bucket.wrong += 1;

    const tb = bucket.byTable[tblKey];
    if (tb) {
      tb.attempts += 1;
      tb.totalTimeMs += clampedMs;
      if (isCorrect) tb.correct += 1;
      else tb.wrong += 1;
    }

    // Track weak facts
    const fk = op + ':' + prob.a + 'x' + prob.b;
    if (!isCorrect) {
      if (!s.weakFacts[fk]) {
        s.weakFacts[fk] = { op: op, a: prob.a, b: prob.b, wrong: 1, correct: 0, lastSeen: Date.now() };
      } else {
        s.weakFacts[fk].wrong += 1;
        s.weakFacts[fk].lastSeen = Date.now();
      }
    } else if (s.weakFacts[fk]) {
      s.weakFacts[fk].correct += 1;
      s.weakFacts[fk].lastSeen = Date.now();
      if (s.weakFacts[fk].correct >= s.weakFacts[fk].wrong + 2) {
        delete s.weakFacts[fk];
      }
    }

    // Daily Challenge progress (count answered questions in daily challenge mode OR general!)
    let dailyCompletedNow = false;
    let reward = 0;
    const tk = todayKey(0);
    if (isDailyChallenge && s.daily.lastCompletedDate !== tk) {
      s.daily.todayProgress = Math.min(s.daily.todayGoal, (s.daily.todayProgress || 0) + 1);
      if (s.daily.todayProgress >= s.daily.todayGoal && !s.daily.todayClaimed) {
        s.daily.todayClaimed = true;
        const yesterday = todayKey(-1);
        s.daily.streak = (s.daily.lastCompletedDate === yesterday) ? ((s.daily.streak || 0) + 1) : 1;
        if (s.daily.streak > (s.daily.bestStreak || 0)) s.daily.bestStreak = s.daily.streak;
        s.daily.lastCompletedDate = tk;
        profile.coins = (profile.coins || 0) + DAILY_REWARD;
        dailyCompletedNow = true;
        reward = DAILY_REWARD;
      }
    }

    persist();
    return { dailyCompletedNow: dailyCompletedNow, reward: reward };
  }

  function recordSessionSummary(profile, session) {
    if (!profile || profile.isVirtual || !session) return null;
    const attempts = (session.correct || 0) + (session.wrong || 0);
    if (attempts <= 0) return null;
    const s = ensureStats(profile);
    const totalMs = Number(session.totalResponseMs) || (attempts * 2800);
    const entry = {
      date: todayKey(0),
      timestamp: Date.now(),
      op: session.operation || 'mixed',
      table: session.subOption || 'all',
      attempts: attempts,
      correct: session.correct || 0,
      wrong: session.wrong || 0,
      avgSpeedSec: calcAvgSpeed(totalMs, attempts),
      accuracy: calcAcc(session.correct || 0, attempts),
      isDaily: Boolean(session.isDailyChallenge)
    };
    s.history.push(entry);
    if (s.history.length > MAX_HISTORY) {
      s.history = s.history.slice(s.history.length - MAX_HISTORY);
    }
    persist();
    return entry;
  }

  /* ---------------- 2. Summaries & KPIs ---------------- */
  function getOverallKPIs(profile) {
    const s = ensureStats(profile);
    if (!s) return { attempts: 0, correct: 0, wrong: 0, accuracy: 0, avgSpeedSec: 0, streak: 0, bestStreak: 0 };
    let attempts = 0, correct = 0, wrong = 0, totalMs = 0;
    OPS.forEach(function (op) {
      const b = s.operations[op];
      attempts += b.attempts;
      correct += b.correct;
      wrong += b.wrong;
      totalMs += b.totalTimeMs;
    });
    return {
      attempts: attempts,
      correct: correct,
      wrong: wrong,
      accuracy: calcAcc(correct, attempts),
      avgSpeedSec: calcAvgSpeed(totalMs, attempts),
      streak: s.daily.streak || 0,
      bestStreak: s.daily.bestStreak || 0
    };
  }

  function getOperationRows(profile) {
    const s = ensureStats(profile);
    return OPS.map(function (op) {
      const b = s ? s.operations[op] : emptyOpBucket();
      const acc = calcAcc(b.correct, b.attempts);
      return {
        op: op,
        symbol: OP_SYMBOLS[op],
        attempts: b.attempts,
        correct: b.correct,
        wrong: b.wrong,
        accuracy: acc,
        avgSpeedSec: calcAvgSpeed(b.totalTimeMs, b.attempts),
        status: statusFor(b.attempts, acc)
      };
    });
  }

  function getTableHeatmap(profile, op) {
    const s = ensureStats(profile);
    const key = OPS.indexOf(op) !== -1 ? op : 'mul';
    const out = [];
    for (let t = 1; t <= 10; t++) {
      const tb = s ? s.operations[key].byTable[String(t)] : { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 };
      const acc = calcAcc(tb.correct, tb.attempts);
      out.push({
        table: t,
        attempts: tb.attempts,
        correct: tb.correct,
        wrong: tb.wrong,
        accuracy: acc,
        avgSpeedSec: calcAvgSpeed(tb.totalTimeMs, tb.attempts),
        status: statusFor(tb.attempts, acc)
      });
    }
    return out;
  }

  function getHistory(profile, limit) {
    const s = ensureStats(profile);
    if (!s || !Array.isArray(s.history)) return [];
    const copy = s.history.slice().reverse();
    return limit ? copy.slice(0, limit) : copy;
  }

  function getWeakFactsCount(profile) {
    const s = ensureStats(profile);
    return s ? Object.keys(s.weakFacts).length : 0;
  }

  /* ---------------- 3. Daily Challenge (Deterministic per Calendar Day) ---------------- */
  function getDailyChallenge(profile) {
    const s = ensureStats(profile);
    const tk = todayKey(0);
    const seed = hashString(tk + ':' + ((profile && profile.id) || 'guest'));

    // Bias slightly toward the student's weakest operation with data, else deterministic daily op
    let targetOp = 'mixed';
    const rows = getOperationRows(profile).filter(function (r) { return r.attempts >= 3; });
    if (rows.length > 0 && (seed % 3 !== 0)) {
      rows.sort(function (a, b) { return a.accuracy - b.accuracy; });
      targetOp = rows[0].op;
    } else if (seed % 2 === 0) {
      targetOp = OPS[seed % OPS.length];
    }

    const goal = s ? (s.daily.todayGoal || DAILY_GOAL) : DAILY_GOAL;
    const progress = s ? Math.min(goal, s.daily.todayProgress || 0) : 0;
    const completed = s ? (s.daily.lastCompletedDate === tk) : false;

    return {
      date: tk,
      op: targetOp,
      subOption: 'all',
      goal: goal,
      progress: completed ? goal : progress,
      completed: completed,
      reward: DAILY_REWARD,
      streak: s ? (s.daily.streak || 0) : 0,
      bestStreak: s ? (s.daily.bestStreak || 0) : 0
    };
  }

  function getCountdownToTomorrow() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const diffSec = Math.max(0, Math.floor((tomorrow - now) / 1000));
    const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const sec = String(diffSec % 60).padStart(2, '0');
    return h + ':' + m + ':' + sec;
  }

  /* ---------------- 4. Adaptive Student Coaching ---------------- */
  function buildCoachInsights(profile, tFn) {
    const t = tFn || function (k) { return k; };
    const kpi = getOverallKPIs(profile);
    const opRows = getOperationRows(profile);
    const messages = [];
    const challenges = [];

    if (kpi.attempts < 3) {
      messages.push({ tone: 'welcome', text: t('coach_msg_welcome') });
      challenges.push({
        id: 'starter-mul',
        icon: '🚀',
        title: t('coach_ch_starter_title'),
        sub: t('coach_ch_starter_sub'),
        op: 'mul',
        subOption: 'all',
        duration: 45,
        untimed: false
      });
      challenges.push({
        id: 'starter-add',
        icon: '➕',
        title: t('coach_ch_add_title'),
        sub: t('coach_ch_add_sub'),
        op: 'add',
        subOption: 'all',
        duration: 45,
        untimed: true
      });
      return { messages: messages, challenges: challenges };
    }

    // Find weakest table across all operations (attempts >= 3)
    const s = ensureStats(profile);
    let weakestTbl = null;
    OPS.forEach(function (op) {
      for (let tbl = 1; tbl <= 10; tbl++) {
        const tb = s.operations[op].byTable[String(tbl)];
        if (tb.attempts >= 3) {
          const acc = calcAcc(tb.correct, tb.attempts);
          if (acc < 70 && (!weakestTbl || acc < weakestTbl.acc)) {
            weakestTbl = { op: op, table: tbl, acc: acc, attempts: tb.attempts };
          }
        }
      }
    });

    // Find weakest operation (attempts >= 3)
    const activeOps = opRows.filter(function (r) { return r.attempts >= 3; });
    activeOps.sort(function (a, b) { return a.accuracy - b.accuracy; });
    const weakestOp = activeOps[0] && activeOps[0].accuracy < 70 ? activeOps[0] : null;

    if (weakestTbl) {
      const opName = t('op_name_' + weakestTbl.op);
      messages.push({
        tone: 'focus',
        text: t('coach_msg_weak_table', { table: weakestTbl.table, op: opName, acc: weakestTbl.acc })
      });
      challenges.push({
        id: 'weak-tbl-' + weakestTbl.op + '-' + weakestTbl.table,
        icon: '🎯',
        title: t('coach_ch_table_title', { op: opName, table: weakestTbl.table }),
        sub: t('coach_ch_table_sub', { acc: weakestTbl.acc }),
        op: weakestTbl.op,
        subOption: String(weakestTbl.table),
        duration: 45,
        untimed: false
      });
    } else if (weakestOp) {
      const opName = t('op_name_' + weakestOp.op);
      messages.push({
        tone: 'focus',
        text: t('coach_msg_weak_op', { op: opName, acc: weakestOp.accuracy })
      });
      challenges.push({
        id: 'weak-op-' + weakestOp.op,
        icon: '💪',
        title: t('coach_ch_op_title', { op: opName }),
        sub: t('coach_ch_op_sub', { acc: weakestOp.accuracy }),
        op: weakestOp.op,
        subOption: 'all',
        duration: 45,
        untimed: false
      });
    }

    if (kpi.accuracy >= 85 && kpi.avgSpeedSec > 5) {
      messages.push({ tone: 'speed', text: t('coach_msg_speed', { sec: kpi.avgSpeedSec }) });
      challenges.push({
        id: 'speed-boost',
        icon: '⚡',
        title: t('coach_ch_speed_title'),
        sub: t('coach_ch_speed_sub'),
        op: 'mixed',
        subOption: 'all',
        duration: 30,
        untimed: false
      });
    }

    if (kpi.accuracy >= 90 && !weakestTbl && !weakestOp) {
      messages.push({ tone: 'star', text: t('coach_msg_master') });
      challenges.push({
        id: 'mixed-pro',
        icon: '🏆',
        title: t('coach_ch_master_title'),
        sub: t('coach_ch_master_sub'),
        op: 'mixed',
        subOption: 'all',
        duration: 45,
        untimed: false
      });
    }

    if (getWeakFactsCount(profile) > 0 && challenges.length < 3) {
      challenges.push({
        id: 'retry-weak-facts',
        icon: '🧠',
        title: t('coach_ch_recall_title'),
        sub: t('coach_ch_recall_sub', { n: getWeakFactsCount(profile) }),
        op: 'mul',
        subOption: 'all',
        duration: 45,
        untimed: true
      });
    }

    if (challenges.length < 2) {
      challenges.push({
        id: 'balanced-mixed',
        icon: '🎲',
        title: t('coach_ch_mixed_title'),
        sub: t('coach_ch_mixed_sub'),
        op: 'mixed',
        subOption: 'all',
        duration: 45,
        untimed: false
      });
    }

    if (messages.length === 0) {
      messages.push({ tone: 'encouraging', text: t('coach_msg_keep_going', { acc: kpi.accuracy }) });
    }

    return { messages: messages, challenges: challenges.slice(0, 3) };
  }

  /* ---------------- 5. Zero-Dependency Crisp SVG Charts ---------------- */
  function renderLineChartSVG(container, history, tFn) {
    if (!container) return;
    const t = tFn || function (k) { return k; };
    const pts = (history || []).slice().reverse(); // chronological oldest -> newest
    if (pts.length === 0) {
      container.innerHTML = '<div class="chart-empty">' + t('chart_no_data') + '</div>';
      return;
    }

    const W = 520, H = 220;
    const padL = 42, padR = 20, padT = 22, padB = 34;
    const cw = W - padL - padR;
    const ch = H - padT - padB;

    const xFor = function (idx) {
      if (pts.length === 1) return padL + cw / 2;
      return padL + (idx / (pts.length - 1)) * cw;
    };
    const yAcc = function (val) {
      return padT + ch - (Math.max(0, Math.min(100, val)) / 100) * ch;
    };
    const maxSpd = Math.max(8, Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.avgSpeedSec || 0; }))));
    const ySpd = function (val) {
      return padT + ch - (Math.max(0, Math.min(maxSpd, val)) / maxSpd) * ch;
    };

    let grid = '';
    [0, 25, 50, 75, 100].forEach(function (v) {
      const y = yAcc(v);
      grid += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="rgba(148,163,184,0.28)" stroke-dasharray="4 4" />' +
              '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="currentColor" opacity="0.65">' + v + '%</text>';
    });

    const accCoords = pts.map(function (p, i) { return xFor(i).toFixed(1) + ',' + yAcc(p.accuracy).toFixed(1); });
    const spdCoords = pts.map(function (p, i) { return xFor(i).toFixed(1) + ',' + ySpd(p.avgSpeedSec || 0).toFixed(1); });
    const areaPath = 'M ' + xFor(0).toFixed(1) + ',' + (padT + ch) + ' L ' + accCoords.join(' L ') + ' L ' + xFor(pts.length - 1).toFixed(1) + ',' + (padT + ch) + ' Z';

    const dots = pts.map(function (p, i) {
      const x = xFor(i).toFixed(1);
      const y = yAcc(p.accuracy).toFixed(1);
      const lbl = (p.date || '').slice(5);
      return '<g>' +
        '<circle cx="' + x + '" cy="' + y + '" r="4.8" fill="#2563eb" stroke="#fff" stroke-width="2"><title>' + p.date + ' — ' + p.accuracy + '% • ' + p.avgSpeedSec + 's</title></circle>' +
        (pts.length <= 10 || i === 0 || i === pts.length - 1 || i % Math.ceil(pts.length / 6) === 0
          ? '<text x="' + x + '" y="' + (H - 12) + '" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.68">' + lbl + '</text>'
          : '') +
      '</g>';
    }).join('');

    container.innerHTML =
      '<div class="chart-legend">' +
        '<span><i style="background:#2563eb;"></i>' + t('chart_legend_acc') + '</span>' +
        '<span><i style="background:#f59e0b;"></i>' + t('chart_legend_speed') + '</span>' +
      '</div>' +
      '<svg class="analytics-svg" viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" role="img" aria-label="' + t('chart_line_title') + '">' +
        '<defs><linearGradient id="accGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#2563eb" stop-opacity="0.28" />' +
          '<stop offset="100%" stop-color="#2563eb" stop-opacity="0.02" />' +
        '</linearGradient></defs>' +
        grid +
        (pts.length > 1 ? '<path d="' + areaPath + '" fill="url(#accGrad)" />' : '') +
        (pts.length > 1 ? '<polyline fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 4" points="' + spdCoords.join(' ') + '" />' : '') +
        (pts.length > 1 ? '<polyline fill="none" stroke="#2563eb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + accCoords.join(' ') + '" />' : '') +
        dots +
      '</svg>';
  }

  function renderBarChartSVG(container, opRows, tFn) {
    if (!container) return;
    const t = tFn || function (k) { return k; };
    const W = 440, H = 220;
    const padL = 42, padR = 16, padT = 22, padB = 38;
    const cw = W - padL - padR;
    const ch = H - padT - padB;
    const slotW = cw / 4;
    const barW = Math.min(56, slotW * 0.56);

    const colorFor = function (st) {
      if (st === 'mastered') return '#16a34a';
      if (st === 'improving') return '#f59e0b';
      if (st === 'needs') return '#ef4444';
      return '#cbd5e1';
    };

    let grid = '';
    [0, 25, 50, 75, 100].forEach(function (v) {
      const y = padT + ch - (v / 100) * ch;
      grid += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="rgba(148,163,184,0.28)" stroke-dasharray="4 4" />' +
              '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="currentColor" opacity="0.65">' + v + '%</text>';
    });

    const bars = opRows.map(function (r, idx) {
      const cx = padL + slotW * idx + slotW / 2;
      const x = cx - barW / 2;
      const barH = r.attempts > 0 ? Math.max(4, (r.accuracy / 100) * ch) : 4;
      const y = padT + ch - barH;
      const fill = colorFor(r.status);
      const valTxt = r.attempts > 0 ? (r.accuracy + '%') : '—';
      return '<g>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="9" fill="' + fill + '">' +
          '<title>' + t('op_name_' + r.op) + ': ' + valTxt + ' (' + r.attempts + ')</title>' +
        '</rect>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="800" fill="currentColor">' + valTxt + '</text>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="13" font-weight="900" fill="currentColor">' + r.symbol + ' ' + t('op_short_' + r.op) + '</text>' +
      '</g>';
    }).join('');

    container.innerHTML =
      '<div class="chart-legend">' +
        '<span><i style="background:#16a34a;"></i>' + t('status_mastered') + '</span>' +
        '<span><i style="background:#f59e0b;"></i>' + t('status_improving') + '</span>' +
        '<span><i style="background:#ef4444;"></i>' + t('status_needs') + '</span>' +
      '</div>' +
      '<svg class="analytics-svg" viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" role="img" aria-label="' + t('chart_bar_title') + '">' +
        grid + bars +
      '</svg>';
  }

  global.DhihniusCoach = {
    OPS: OPS,
    OP_SYMBOLS: OP_SYMBOLS,
    DAILY_GOAL: DAILY_GOAL,
    DAILY_REWARD: DAILY_REWARD,
    ensureStats: ensureStats,
    recordAnswer: recordAnswer,
    recordSessionSummary: recordSessionSummary,
    getOverallKPIs: getOverallKPIs,
    getOperationRows: getOperationRows,
    getTableHeatmap: getTableHeatmap,
    getHistory: getHistory,
    getDailyChallenge: getDailyChallenge,
    getCountdownToTomorrow: getCountdownToTomorrow,
    buildCoachInsights: buildCoachInsights,
    renderLineChartSVG: renderLineChartSVG,
    renderBarChartSVG: renderBarChartSVG
  };
})(window);
