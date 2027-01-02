/* =========================================================
   js/teacher_analytics.js — Pure Pedagogical Analytics Engine
   - Computes Accuracy, Automaticity (Speed), Consistency (Streak)
   - Classifies students into 4 Speed-vs-Accuracy Quadrants
   - Groups students into 3 Smart Differentiation Tiers
   - Aggregates Class Heatmap (Tables 1-10 & 4 Ops), 8-week growth,
     Top 5 Missed Facts with SmartCoach tricks
   - Realistic 12-student Demo Class Generator
   - Printable Worksheet Generator (exact integer division, no negatives)
   - UTF-8 BOM Excel / CSV Export
   ========================================================= */
(function (global) {
  'use strict';

  var OPS = ['add', 'sub', 'mul', 'div'];
  var OP_SYM = { add: '+', sub: '−', mul: '×', div: '÷' };
  var DAY_MS = 24 * 60 * 60 * 1000;

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function classifyQuadrant(accuracy, avgSpeedSec) {
    var fast = avgSpeedSec > 0 && avgSpeedSec <= 2.8;
    var accurate = accuracy >= 85;
    if (accurate && fast) return 'master';
    if (accurate && !fast) return 'deliberate';
    if (!accurate && fast) return 'rushed';
    return 'support';
  }

  function classifyTier(accuracy, avgSpeedSec) {
    if (accuracy < 65) return 'tier1';       // Priority Remedial Support
    if (accuracy < 85 || avgSpeedSec > 3.5) return 'tier2'; // Fluency & Speed
    return 'tier3';                          // Excellence & Mixed Challenge
  }

  function normalizeStudent(raw) {
    var s = raw || {};
    var ops = {};
    var srcOps = s.opsStats || (s.stats && s.stats.operations) || {};
    OPS.forEach(function (op) {
      var o = srcOps[op] || {};
      var att = Number(o.attempts || 0);
      var cor = Number(o.correct || 0);
      var acc = o.accuracy !== undefined ? Number(o.accuracy) : (att > 0 ? Math.round((cor / att) * 100) : 0);
      var spd = o.avgSpeedSec !== undefined ? Number(o.avgSpeedSec) : (att > 0 && o.totalTimeMs ? Math.round((o.totalTimeMs / att / 100)) / 10 : 0);
      ops[op] = { attempts: att, correct: cor, accuracy: clamp(Math.round(acc), 0, 100), avgSpeedSec: Number(spd) || 0 };
    });

    var tables = {};
    var srcTbl = s.tablesStats || s.tableStats || {};
    for (var t = 1; t <= 10; t++) {
      var k = String(t);
      var tb = srcTbl[k] || {};
      var tAtt = Number(tb.attempts || 0);
      var tCor = Number(tb.correct || 0);
      var tAcc = tb.accuracy !== undefined ? Number(tb.accuracy) : (tAtt > 0 ? Math.round((tCor / tAtt) * 100) : (tb.mastered ? 92 : 0));
      var tSpd = tb.avgSpeedSec !== undefined ? Number(tb.avgSpeedSec) : (tAtt > 0 && tb.totalTimeMs ? Math.round((tb.totalTimeMs / tAtt / 100)) / 10 : 0);
      tables[k] = { attempts: tAtt, correct: tCor, accuracy: clamp(Math.round(tAcc), 0, 100), avgSpeedSec: Number(tSpd) || 0 };
    }

    var totalAtt = Number(s.totalAnswered || 0);
    if (!totalAtt) {
      OPS.forEach(function (op) { totalAtt += ops[op].attempts; });
    }
    var accuracy = s.accuracy !== undefined ? Number(s.accuracy) : (totalAtt > 0 && s.totalCorrect ? Math.round((s.totalCorrect / totalAtt) * 100) : 0);
    var avgSpeedSec = Number(s.avgSpeedSec || 0);
    if (!avgSpeedSec) {
      var spdSum = 0, spdN = 0;
      OPS.forEach(function (op) { if (ops[op].avgSpeedSec > 0) { spdSum += ops[op].avgSpeedSec; spdN++; } });
      avgSpeedSec = spdN > 0 ? Math.round((spdSum / spdN) * 10) / 10 : (totalAtt > 0 ? 3.5 : 0);
    }

    // Weakest op & table
    var weakestOp = null;
    OPS.forEach(function (op) {
      if (ops[op].attempts > 0) {
        if (!weakestOp || ops[op].accuracy < weakestOp.accuracy) {
          weakestOp = { op: op, accuracy: ops[op].accuracy, avgSpeedSec: ops[op].avgSpeedSec };
        }
      }
    });
    var weakestTable = null;
    for (var wt = 1; wt <= 10; wt++) {
      var tk = tables[String(wt)];
      if (tk.attempts > 0) {
        if (!weakestTable || tk.accuracy < weakestTable.accuracy) {
          weakestTable = { table: wt, accuracy: tk.accuracy, avgSpeedSec: tk.avgSpeedSec };
        }
      }
    }

    var updatedAtMs = Number(s.updatedAtMs || s.updatedAt || Date.now());
    var isInactive7d = (Date.now() - updatedAtMs) > (7 * DAY_MS);

    var recentSessions = Array.isArray(s.recentSessions) ? s.recentSessions
      : (s.stats && Array.isArray(s.stats.history) ? s.stats.history : []);

    var weeklyHistory = Array.isArray(s.weeklyHistory) ? s.weeklyHistory : [];
    var missedFacts = Array.isArray(s.missedFacts) ? s.missedFacts : [];
    if (!missedFacts.length && s.mistakes && typeof s.mistakes === 'object') {
      missedFacts = Object.keys(s.mistakes).map(function (mk) {
        var m = s.mistakes[mk];
        return { op: 'mul', a: m.a, b: m.b, answer: m.a * m.b, count: m.count || 1, eq: m.a + ' × ' + m.b + ' = ' + (m.a * m.b) };
      }).sort(function (x, y) { return y.count - x.count; }).slice(0, 5);
    }

    var quad = classifyQuadrant(accuracy, avgSpeedSec || 9);
    var tier = classifyTier(accuracy, avgSpeedSec || 9);
    var growthDelta = Number(s.growthDelta !== undefined ? s.growthDelta : 0);
    if (!growthDelta && weeklyHistory.length >= 2) {
      var lastW = weeklyHistory[weeklyHistory.length - 1];
      var prevW = weeklyHistory[weeklyHistory.length - 2];
      growthDelta = Math.round((lastW.accuracy || 0) - (prevW.accuracy || 0));
    }

    return {
      uid: s.uid || s.id || ('stu_' + Math.random().toString(36).slice(2, 8)),
      name: String(s.name || 'Student'),
      accountType: s.accountType === 'cloud' ? 'cloud' : 'local',
      avatarColor: s.avatarColor || '#2d8cff',
      coins: Number(s.coins || 0),
      streak: Number(s.streak || s.bestStreak || 0),
      totalAnswered: totalAtt,
      accuracy: clamp(Math.round(accuracy), 0, 100),
      avgSpeedSec: Math.round(avgSpeedSec * 10) / 10,
      opsStats: ops,
      tablesStats: tables,
      missedFacts: missedFacts.slice(0, 5),
      recentSessions: recentSessions.slice(0, 15),
      weeklyHistory: weeklyHistory.slice(-8),
      quadrant: quad,
      tier: tier,
      weakestOp: weakestOp,
      weakestTable: weakestTable,
      updatedAtMs: updatedAtMs,
      isInactive7d: isInactive7d,
      growthDelta: growthDelta,
      teacherNote: s.teacherNote || '',
      remedialFocus: s.remedialFocus || '',
      personalMission: s.personalMission || null,
      hasParent: Boolean(s.hasParent),
      parentCount: Number(s.parentCount || 0),
      primaryParentUid: s.primaryParentUid || null,
      primaryParentName: s.primaryParentName || '',
      lastCompScore: s.lastCompScore !== undefined && s.lastCompScore !== null ? Number(s.lastCompScore) : null,
      lastCompDate: s.lastCompDate || null,
      lastCompAccuracy: s.lastCompAccuracy !== undefined && s.lastCompAccuracy !== null ? Number(s.lastCompAccuracy) : null,
      lastCompAvgSpeedSec: s.lastCompAvgSpeedSec !== undefined && s.lastCompAvgSpeedSec !== null ? Number(s.lastCompAvgSpeedSec) : null,
      compCount: Number(s.compCount || 0),
      compTotalScore: Number(s.compTotalScore || 0),
      email: s.email || '',
      linkedCloudUid: s.linkedCloudUid || null,
      linkedFromLocalId: s.linkedFromLocalId || null
    };
  }

  function convertLocalProfileToRosterEntry(profile) {
    if (!profile) return null;
    var ops = {};
    var srcOps = (profile.stats && profile.stats.operations) || {};
    var totalAtt = Number(profile.totalAnswered || 0);
    var totalCor = Number(profile.totalCorrect || 0);
    var totalMs = 0;

    OPS.forEach(function (op) {
      var o = srcOps[op] || {};
      var att = Number(o.attempts || 0);
      var cor = Number(o.correct || 0);
      totalMs += Number(o.totalTimeMs || 0);
      ops[op] = {
        attempts: att,
        correct: cor,
        accuracy: att > 0 ? Math.round((cor / att) * 100) : 0,
        avgSpeedSec: att > 0 && o.totalTimeMs ? Math.round((o.totalTimeMs / att / 100)) / 10 : 0
      };
    });

    var tables = {};
    var ts = profile.tableStats || {};
    var mulByTbl = (srcOps.mul && srcOps.mul.byTable) || {};
    for (var i = 1; i <= 10; i++) {
      var k = String(i);
      var a = ts[k] || {};
      var b = mulByTbl[k] || {};
      var att = Math.max(Number(a.attempts || 0), Number(b.attempts || 0));
      var cor = Math.max(Number(a.correct || 0), Number(b.correct || 0));
      var spd = b.attempts > 0 && b.totalTimeMs ? Math.round((b.totalTimeMs / b.attempts / 100)) / 10 : 0;
      tables[k] = {
        attempts: att,
        correct: cor,
        accuracy: att > 0 ? Math.round((cor / att) * 100) : (a.mastered ? 90 : 0),
        avgSpeedSec: spd
      };
    }

    var acc = totalAtt > 0 ? Math.round((totalCor / totalAtt) * 100) : 0;
    var avgSpd = totalAtt > 0 && totalMs > 0 ? Math.round((totalMs / totalAtt / 100)) / 10 : 0;

    return normalizeStudent({
      uid: profile.id,
      name: profile.name,
      accountType: profile.accountType === 'cloud' ? 'cloud' : 'local',
      avatarColor: profile.avatarColor,
      coins: profile.coins || 0,
      streak: Math.max(Number(profile.bestStreak || 0), Number((profile.stats && profile.stats.daily && profile.stats.daily.streak) || 0)),
      totalAnswered: totalAtt,
      accuracy: acc,
      avgSpeedSec: avgSpd,
      opsStats: ops,
      tablesStats: tables,
      mistakes: profile.mistakes || {},
      recentSessions: (profile.stats && profile.stats.history) || [],
      updatedAtMs: Date.now()
    });
  }

  function computeClassAnalytics(rawList) {
    var students = (rawList || []).map(normalizeStudent);
    var n = students.length;
    if (!n) {
      return {
        students: [],
        totalCount: 0,
        activeCount: 0,
        avgAccuracy: 0,
        accuracyDelta: 0,
        avgSpeedSec: 0,
        supportCount: 0,
        opsComparison: { add: 0, sub: 0, mul: 0, div: 0 },
        columnAvgsTables: {},
        columnAvgsOps: {},
        weeklyGrowth: [],
        tierGroups: { tier1: [], tier2: [], tier3: [] },
        topMovers: [],
        inactiveList: [],
        topMissedFacts: []
      };
    }

    var activeCount = 0, accSum = 0, spdSum = 0, spdN = 0, deltaSum = 0;
    var tierGroups = { tier1: [], tier2: [], tier3: [] };
    var opsSums = { add: 0, sub: 0, mul: 0, div: 0 };
    var opsNs = { add: 0, sub: 0, mul: 0, div: 0 };
    var tblSums = {}, tblNs = {}, tblSpdSums = {}, tblSpdNs = {};
    for (var ti = 1; ti <= 10; ti++) { tblSums[ti] = 0; tblNs[ti] = 0; tblSpdSums[ti] = 0; tblSpdNs[ti] = 0; }
    var missedMap = {};

    students.forEach(function (st) {
      if (!st.isInactive7d) activeCount++;
      accSum += st.accuracy;
      deltaSum += st.growthDelta;
      if (st.avgSpeedSec > 0) { spdSum += st.avgSpeedSec; spdN++; }
      tierGroups[st.tier].push(st);

      OPS.forEach(function (op) {
        if (st.opsStats[op].attempts > 0) {
          opsSums[op] += st.opsStats[op].accuracy;
          opsNs[op]++;
        }
      });

      for (var t = 1; t <= 10; t++) {
        var tb = st.tablesStats[String(t)];
        if (tb.attempts > 0) {
          tblSums[t] += tb.accuracy;
          tblNs[t]++;
          if (tb.avgSpeedSec > 0) { tblSpdSums[t] += tb.avgSpeedSec; tblSpdNs[t]++; }
        }
      }

      st.missedFacts.forEach(function (m) {
        var mk = m.eq || (m.a + (OP_SYM[m.op] || '×') + m.b + '=' + m.answer);
        if (!missedMap[mk]) missedMap[mk] = { eq: mk, op: m.op || 'mul', table: m.a || 7, count: 0 };
        missedMap[mk].count += Number(m.count || 1);
      });
    });

    var opsComparison = {};
    var columnAvgsOps = {};
    OPS.forEach(function (op) {
      var a = opsNs[op] > 0 ? Math.round(opsSums[op] / opsNs[op]) : 0;
      opsComparison[op] = a;
      columnAvgsOps[op] = { accuracy: a, tested: opsNs[op] };
    });

    var columnAvgsTables = {};
    for (var ct = 1; ct <= 10; ct++) {
      columnAvgsTables[String(ct)] = {
        accuracy: tblNs[ct] > 0 ? Math.round(tblSums[ct] / tblNs[ct]) : 0,
        avgSpeedSec: tblSpdNs[ct] > 0 ? Math.round((tblSpdSums[ct] / tblSpdNs[ct]) * 10) / 10 : 0,
        tested: tblNs[ct]
      };
    }

    // 8-Week aggregated growth series
    var weeklyGrowth = [];
    for (var w = 0; w < 8; w++) {
      var wAcc = 0, wSpd = 0, wN = 0;
      students.forEach(function (st) {
        var hw = st.weeklyHistory[w];
        if (hw) { wAcc += Number(hw.accuracy || 0); wSpd += Number(hw.avgSpeedSec || 0); wN++; }
      });
      if (wN > 0) {
        weeklyGrowth.push({
          label: 'W' + (w + 1),
          accuracy: Math.round(wAcc / wN),
          avgSpeedSec: Math.round((wSpd / wN) * 10) / 10
        });
      }
    }

    var topMovers = students.slice().sort(function (a, b) { return b.growthDelta - a.growthDelta; }).slice(0, 3);
    var inactiveList = students.filter(function (st) { return st.isInactive7d; });
    var topMissedFacts = Object.keys(missedMap).map(function (k) { return missedMap[k]; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 5);

    return {
      students: students,
      totalCount: n,
      activeCount: activeCount,
      avgAccuracy: Math.round(accSum / n),
      accuracyDelta: Math.round(deltaSum / n),
      avgSpeedSec: spdN > 0 ? Math.round((spdSum / spdN) * 10) / 10 : 0,
      supportCount: tierGroups.tier1.length,
      opsComparison: opsComparison,
      columnAvgsTables: columnAvgsTables,
      columnAvgsOps: columnAvgsOps,
      weeklyGrowth: weeklyGrowth,
      tierGroups: tierGroups,
      topMovers: topMovers,
      inactiveList: inactiveList,
      topMissedFacts: topMissedFacts
    };
  }

  function generateDemoStudents() {
    var specs = [
      { name: 'آدم بن علي', acc: 96, spd: 2.1, streak: 14, coins: 460, type: 'cloud', daysAgo: 0, delta: 8, color: '#10b981' },
      { name: 'لينا بوزيد', acc: 92, spd: 2.4, streak: 11, coins: 390, type: 'cloud', daysAgo: 1, delta: 6, color: '#0ea5e9' },
      { name: 'يوسف منصوري', acc: 89, spd: 2.6, streak: 9, coins: 340, type: 'cloud', daysAgo: 0, delta: 5, color: '#6366f1' },
      { name: 'مريم قدوري', acc: 90, spd: 3.6, streak: 7, coins: 280, type: 'cloud', daysAgo: 2, delta: 7, color: '#8b5cf6' },
      { name: 'كريم حمدي', acc: 86, spd: 3.9, streak: 5, coins: 230, type: 'local', daysAgo: 1, delta: 4, color: '#14b8a6' },
      { name: 'إيمان رحماني', acc: 78, spd: 2.5, streak: 4, coins: 195, type: 'cloud', daysAgo: 2, delta: 3, color: '#f59e0b' },
      { name: 'وليد سايح', acc: 74, spd: 2.7, streak: 3, coins: 170, type: 'local', daysAgo: 3, delta: 2, color: '#fb923c' },
      { name: 'نور الهدى', acc: 71, spd: 3.8, streak: 4, coins: 160, type: 'cloud', daysAgo: 4, delta: 9, color: '#ec4899' },
      { name: 'أنس بلحاج', acc: 61, spd: 4.5, streak: 1, coins: 110, type: 'cloud', daysAgo: 8, delta: -2, color: '#ef4444' },
      { name: 'سارة عمراني', acc: 56, spd: 5.1, streak: 2, coins: 95, type: 'local', daysAgo: 9, delta: 1, color: '#f43f5e' },
      { name: 'بلال شريف', acc: 52, spd: 4.8, streak: 0, coins: 75, type: 'cloud', daysAgo: 10, delta: -3, color: '#dc2626' },
      { name: 'رانيا طاهري', acc: 82, spd: 3.1, streak: 6, coins: 255, type: 'cloud', daysAgo: 1, delta: 10, color: '#0284c7' }
    ];

    return specs.map(function (sp, idx) {
      var ops = {
        add: { attempts: 30, correct: Math.round(30 * clamp(sp.acc + 6, 40, 100) / 100), accuracy: clamp(sp.acc + 6, 40, 100), avgSpeedSec: Math.max(1.5, Math.round((sp.spd - 0.4) * 10) / 10) },
        sub: { attempts: 28, correct: Math.round(28 * clamp(sp.acc - 1, 35, 98) / 100), accuracy: clamp(sp.acc - 1, 35, 98), avgSpeedSec: Math.round((sp.spd + 0.1) * 10) / 10 },
        mul: { attempts: 40, correct: Math.round(40 * clamp(sp.acc - 2, 30, 99) / 100), accuracy: clamp(sp.acc - 2, 30, 99), avgSpeedSec: Math.round((sp.spd + 0.2) * 10) / 10 },
        div: { attempts: 26, correct: Math.round(26 * clamp(sp.acc - 8, 28, 96) / 100), accuracy: clamp(sp.acc - 8, 28, 96), avgSpeedSec: Math.round((sp.spd + 0.6) * 10) / 10 }
      };
      var tables = {};
      for (var t = 1; t <= 10; t++) {
        // Deliberately make table 7 & 8 slightly weaker across class to showcase heatmap insight!
        var penalty = (t === 7) ? -18 : (t === 8 ? -12 : (t === 9 ? -7 : (t <= 3 ? 8 : 0)));
        var tAcc = clamp(sp.acc + penalty + ((idx + t) % 5) - 2, 32, 100);
        tables[String(t)] = { attempts: 12 + (t % 5), correct: Math.round((12 + (t % 5)) * tAcc / 100), accuracy: tAcc, avgSpeedSec: Math.max(1.4, Math.round((sp.spd + (t === 7 ? 1.1 : 0)) * 10) / 10) };
      }
      var weekly = [];
      for (var w = 0; w < 8; w++) {
        var frac = w / 7;
        weekly.push({
          label: 'W' + (w + 1),
          accuracy: clamp(Math.round((sp.acc - 14) + frac * 14 + (w % 2)), 28, 100),
          avgSpeedSec: Math.max(1.5, Math.round(((sp.spd + 1.4) - frac * 1.4) * 10) / 10)
        });
      }
      var sessions = [];
      for (var r = 0; r < 10; r++) {
        var sAcc = clamp(Math.round(sp.acc - 6 + r * 0.8), 30, 100);
        var sSpd = Math.max(1.4, Math.round((sp.spd + 0.5 - r * 0.05) * 10) / 10);
        var d = new Date(Date.now() - (sp.daysAgo + r) * DAY_MS);
        sessions.push({
          date: d.toISOString().slice(0, 10),
          op: OPS[(r + idx) % 4],
          table: String(((r + idx) % 8) + 2),
          mode: r % 3 === 0 ? 'camera' : 'mouse',
          attempts: 10,
          correct: Math.round(sAcc / 10),
          accuracy: sAcc,
          avgSpeedSec: sSpd,
          score: sAcc + 15
        });
      }
      var missed = [
        { op: 'mul', a: 7, b: 8, answer: 56, count: Math.max(1, Math.round((100 - sp.acc) / 12)), eq: '7 × 8 = 56' },
        { op: 'div', a: 56, b: 7, answer: 8, count: Math.max(1, Math.round((100 - sp.acc) / 15)), eq: '56 ÷ 7 = 8' },
        { op: 'mul', a: 8, b: 9, answer: 72, count: Math.max(1, Math.round((100 - sp.acc) / 18)), eq: '8 × 9 = 72' },
        { op: 'sub', a: 15, b: 8, answer: 7, count: Math.max(1, Math.round((100 - sp.acc) / 22)), eq: '15 − 8 = 7' },
        { op: 'mul', a: 6, b: 7, answer: 42, count: Math.max(1, Math.round((100 - sp.acc) / 24)), eq: '6 × 7 = 42' }
      ];

      return normalizeStudent({
        uid: 'demo_' + (idx + 1),
        name: sp.name,
        accountType: sp.type,
        avatarColor: sp.color,
        coins: sp.coins,
        streak: sp.streak,
        totalAnswered: 124 + idx * 8,
        accuracy: sp.acc,
        avgSpeedSec: sp.spd,
        opsStats: ops,
        tablesStats: tables,
        missedFacts: missed,
        recentSessions: sessions,
        weeklyHistory: weekly,
        updatedAtMs: Date.now() - sp.daysAgo * DAY_MS,
        growthDelta: sp.delta
      });
    });
  }

  function generateWorksheetProblems(opsList, tableFilter, count) {
    var ops = (Array.isArray(opsList) && opsList.length) ? opsList : ['mul'];
    var n = clamp(Number(count) || 20, 6, 40);
    var tbl = (tableFilter && tableFilter !== 'all') ? Number(tableFilter) : null;
    var list = [];
    var seen = {};
    var guard = 0;

    while (list.length < n && guard < n * 10) {
      guard++;
      var op = ops[Math.floor(Math.random() * ops.length)];
      var a = tbl || (Math.floor(Math.random() * 9) + 2);
      var b = Math.floor(Math.random() * 10) + 1;
      var q = '', ans = 0;
      if (op === 'mul') { q = a + ' × ' + b; ans = a * b; }
      else if (op === 'add') { q = a + ' + ' + b; ans = a + b; }
      else if (op === 'sub') { var sum = a + b; q = sum + ' − ' + a; ans = b; }
      else { var prod = a * b; q = prod + ' ÷ ' + a; ans = b; }
      if (!seen[q] || guard > n * 5) {
        seen[q] = true;
        list.push({ q: q, ans: ans });
      }
    }
    return list;
  }

  function buildCsvUtf8Bom(students, tr) {
    var t = tr || function (k) { return k; };
    var esc = function (v) {
      var s = String(v == null ? '' : v).replace(/"/g, '""');
      return '"' + s + '"';
    };
    var header = [
      t('t_col_student'),
      t('t_col_type'),
      t('t_col_acc'),
      t('t_col_speed'),
      t('op_short_add') + ' %',
      t('op_short_sub') + ' %',
      t('op_short_mul') + ' %',
      t('op_short_div') + ' %',
      t('t_col_streak'),
      t('t_csv_col_coins'),
      t('t_csv_col_tier')
    ];
    var tierName = {
      tier1: t('t_tier1_title'),
      tier2: t('t_tier2_title'),
      tier3: t('t_tier3_title')
    };
    var rows = [header.map(esc).join(',')];
    (students || []).forEach(function (st) {
      rows.push([
        st.name,
        st.accountType === 'cloud' ? t('t_acct_cloud') : t('t_acct_local'),
        st.accuracy + '%',
        st.avgSpeedSec,
        st.opsStats.add.accuracy + '%',
        st.opsStats.sub.accuracy + '%',
        st.opsStats.mul.accuracy + '%',
        st.opsStats.div.accuracy + '%',
        st.streak,
        st.coins,
        tierName[st.tier] || st.tier
      ].map(esc).join(','));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  global.TeacherAnalytics = {
    OPS: OPS,
    OP_SYM: OP_SYM,
    classifyQuadrant: classifyQuadrant,
    classifyTier: classifyTier,
    normalizeStudent: normalizeStudent,
    convertLocalProfileToRosterEntry: convertLocalProfileToRosterEntry,
    computeClassAnalytics: computeClassAnalytics,
    generateDemoStudents: generateDemoStudents,
    generateWorksheetProblems: generateWorksheetProblems,
    buildCsvUtf8Bom: buildCsvUtf8Bom
  };
})(window);
