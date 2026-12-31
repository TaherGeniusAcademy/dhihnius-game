/* =========================================================
   js/game.js — Mental Math Curriculum Engine (1–10 Fact Families)
   1) جدول الضرب (1–10): a × b = product
   2) جدول الجمع (1–10): a + b = sum
   3) الطرح من جدول الجمع (1–10): (a + b) - a = b  (always 1..10, never negative!)
      + Fact-family hint: تذكّر: a + b = sum
   4) القسمة من جدول الضرب (1–10): (a × b) ÷ a = b (always 1..10, zero remainders!)
      + Fact-family hint: تذكّر: a × b = product
   5) تحدي الحساب الذهني الشامل (مختلط)
   ========================================================= */
(function (global) {
  'use strict';

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function generateDistractors(prob, count) {
    const ans = prob.answer;
    const candidates = [];

    if (prob.op === 'mul') {
      candidates.push(
        prob.a * Math.max(1, prob.b - 1),
        prob.a * (prob.b + 1),
        Math.max(1, prob.a - 1) * prob.b,
        (prob.a + 1) * prob.b,
        ans + prob.a, ans - prob.a,
        ans + prob.b, ans - prob.b,
        ans + 10, ans - 10,
        ans + 2, ans - 2,
        ans + 1, ans - 1
      );
    } else if (prob.op === 'sub' || prob.op === 'div') {
      // Answers are strictly 1..10 — keep distractors mostly within 1..12!
      for (let d = 1; d <= 4; d++) {
        candidates.push(ans + d, ans - d);
      }
      for (let v = 1; v <= 12; v++) candidates.push(v);
    } else {
      // Addition (1..10 + 1..10 => 2..20)
      for (let d = 1; d <= 4; d++) {
        candidates.push(ans + d, ans - d);
      }
      candidates.push(ans + 5, ans - 5, ans + 10, ans - 10);
    }

    const minVal = (prob.op === 'sub' || prob.op === 'div') ? 1 : (prob.op === 'add' ? 2 : 1);
    const maxVal = (prob.op === 'sub' || prob.op === 'div') ? 12 : (prob.op === 'add' ? 22 : 110);
    const seen = new Set([ans]);
    const pool = [];

    shuffle(candidates).forEach(function (val) {
      if (val >= minVal && val <= maxVal && !seen.has(val)) {
        seen.add(val);
        pool.push(val);
      }
    });

    let guard = 0;
    while (pool.length < count && guard < 100) {
      guard++;
      const f = (prob.op === 'sub' || prob.op === 'div')
        ? randInt(1, 12)
        : Math.max(minVal, ans + randInt(-6, 6));
      if (!seen.has(f)) { seen.add(f); pool.push(f); }
    }

    return pool.slice(0, count);
  }

  function formatExprLabel(op, a, b) {
    const sym = op === 'mul' ? '×' : (op === 'add' ? '+' : (op === 'sub' ? '−' : '÷'));
    return a + ' ' + sym + ' ' + b;
  }

  function buildReverseOptions(prob, isCamera) {
    const target = prob.answer;
    const optionCount = isCamera ? 2 : 4;
    const op = prob.op;
    const exprs = [];
    const seenLabels = new Set();

    function addExpr(a, b, val, isCorrect) {
      const lbl = formatExprLabel(op, a, b);
      if (seenLabels.has(lbl)) return false;
      seenLabels.add(lbl);
      exprs.push({ a: a, b: b, value: val, label: lbl, isCorrect: Boolean(isCorrect) });
      return true;
    }

    function makeValidPair() {
      if (op === 'mul') {
        const pairs = [];
        for (let x = 1; x <= 10; x++) {
          if (target % x === 0) {
            const y = target / x;
            if (y >= 1 && y <= 10) pairs.push([x, y]);
          }
        }
        return pairs;
      }
      if (op === 'add') {
        const pairs = [];
        for (let x = 1; x <= 10; x++) {
          const y = target - x;
          if (y >= 1 && y <= 10) pairs.push([x, y]);
        }
        return pairs;
      }
      if (op === 'sub') {
        const pairs = [];
        for (let y = 1; y <= 10; y++) {
          const x = target + y;
          if (x <= 20) pairs.push([x, y]);
        }
        return pairs;
      }
      // div
      const pairs = [];
      for (let y = 1; y <= 10; y++) {
        const x = target * y;
        if (x <= 100) pairs.push([x, y]);
      }
      return pairs;
    }

    // Add primary correct expression
    addExpr(prob.a, prob.b, target, true);

    // Camera mode strictly allows 1 or AT MOST 2 correct expressions (never > 2, never 0)
    if (isCamera && Math.random() < 0.45) {
      const altPairs = shuffle(makeValidPair());
      for (let i = 0; i < altPairs.length; i++) {
        if (addExpr(altPairs[i][0], altPairs[i][1], target, true)) break;
      }
    }

    // Fill remaining slots with distractors evaluating to DIFFERENT numbers close to target!
    const distVals = generateDistractors(prob, 12);
    let di = 0, guard = 0;
    while (exprs.length < optionCount && guard < 80) {
      guard++;
      const wantVal = distVals[di % distVals.length];
      di++;
      if (!wantVal || wantVal === target) continue;
      let a = 1, b = 1, ok = false;
      if (op === 'mul') {
        for (let x = 2; x <= 10; x++) {
          if (wantVal % x === 0 && (wantVal / x) >= 1 && (wantVal / x) <= 10) {
            a = x; b = wantVal / x; ok = true; break;
          }
        }
        if (!ok) {
          a = randInt(2, 10); b = randInt(1, 10);
          if (a * b === target) continue;
          addExpr(a, b, a * b, false); continue;
        }
      } else if (op === 'add') {
        a = Math.max(1, Math.min(10, Math.floor(wantVal / 2)));
        b = wantVal - a;
        if (b < 1 || b > 10 || a + b === target) continue;
        ok = true;
      } else if (op === 'sub') {
        b = randInt(1, 10);
        a = wantVal + b;
        if (a > 20 || a - b === target) continue;
        ok = true;
      } else {
        b = randInt(1, 10);
        a = wantVal * b;
        if (a > 100 || Math.round(a / b) === target) continue;
        ok = true;
      }
      if (ok) addExpr(a, b, wantVal, false);
    }
    return shuffle(exprs.slice(0, optionCount));
  }

  function pickWeightedMistake(tableFilter) {
    const list = global.MulAcademy.Shop.getMistakesList(tableFilter);
    if (!list || list.length === 0) return null;
    let totalWeight = 0;
    list.forEach(function (m) { totalWeight += Math.max(1, m.count || 1); });
    let r = Math.random() * totalWeight;
    for (let i = 0; i < list.length; i++) {
      r -= Math.max(1, list[i].count || 1);
      if (r <= 0) return list[i];
    }
    return list[0];
  }

  function parseTableFilter(subOption) {
    if (!subOption || subOption === 'all') return null;
    const n = Number(subOption);
    if (isNaN(n) || n < 1 || n > 10) return null;
    return Math.round(n);
  }

  function generateSingleProblem(opMode, subOption, mode, opsList) {
    let effectiveOp = opMode;
    if (Array.isArray(opsList) && opsList.length > 0) {
      effectiveOp = opsList[randInt(0, opsList.length - 1)];
    } else if (opMode === 'mixed') {
      effectiveOp = ['mul', 'add', 'sub', 'div'][randInt(0, 3)];
    }

    const isMulti = (opMode === 'mixed') || (Array.isArray(opsList) && opsList.length > 1);
    const chosenTable = parseTableFilter(subOption);
    // When multiple ops are selected, apply table filter cleanly to whichever op was picked!
    void isMulti;

    if (effectiveOp === 'mul') {
      let a = 1, b = 1, isRecall = false;
      const tblFilter = chosenTable ? String(chosenTable) : 'all';

      // Smart Mistake Recall in Solo Mode for multiplication facts
      if (mode === 'solo' && Math.random() < 0.38) {
        const m = pickWeightedMistake(tblFilter);
        if (m) {
          if (Math.random() < 0.5) { a = m.a; b = m.b; } else { a = m.b; b = m.a; }
          isRecall = true;
        }
      }

      if (!isRecall) {
        if (chosenTable) {
          if (Math.random() < 0.72) { a = chosenTable; b = randInt(1, 10); }
          else { a = randInt(1, 10); b = chosenTable; }
        } else {
          a = randInt(1, 10); b = randInt(1, 10);
        }
      }
      return {
        op: 'mul', symbol: '×', a: a, b: b, answer: a * b,
        tableKey: chosenTable || a, isRecall: isRecall, bridgeHint: null
      };
    }

    if (effectiveOp === 'add') {
      // Addition Table (1–10)
      let a, b;
      if (chosenTable) {
        if (Math.random() < 0.72) { a = chosenTable; b = randInt(1, 10); }
        else { a = randInt(1, 10); b = chosenTable; }
      } else {
        a = randInt(1, 10); b = randInt(1, 10);
      }
      return {
        op: 'add', symbol: '+', a: a, b: b, answer: a + b,
        tableKey: chosenTable || a, isRecall: false, bridgeHint: null
      };
    }

    if (effectiveOp === 'sub') {
      // Subtraction strictly from Addition Table (1–10):
      // sum = a + b, ask: sum - a = b (answer ALWAYS 1..10, NEVER negative!)
      const a = chosenTable || randInt(1, 10);
      const b = randInt(1, 10);
      const sum = a + b;
      return {
        op: 'sub', symbol: '-', a: sum, b: a, answer: b,
        tableKey: a, isRecall: false,
        bridgeHint: a + ' + ' + b + ' = ' + sum
      };
    }

    // Division strictly from Multiplication Table (1–10):
    // product = a * b, ask: product ÷ a = b (answer ALWAYS integer 1..10, ZERO remainders!)
    const a = chosenTable || randInt(1, 10);
    const b = randInt(1, 10);
    const product = a * b;
    return {
      op: 'div', symbol: '÷', a: product, b: a, answer: b,
      tableKey: a, isRecall: false,
      bridgeHint: a + ' × ' + b + ' = ' + product
    };
  }

  const GameEngine = {
    createSession: function (opts) {
      const duration = Math.max(10, Math.min(300, Number(opts.duration) || 30));
      const tr = function (k) {
        return (global.DhihniusI18n && global.DhihniusI18n.t) ? global.DhihniusI18n.t(k) : k;
      };
      return {
        mode: opts.mode || 'solo',
        playerName: opts.playerName || tr('default_hero'),
        roundLabel: opts.roundLabel || tr('default_solo_label'),
        operation: opts.operation || 'mul',
        operations: Array.isArray(opts.operations) ? opts.operations.slice() : null,
        subOption: opts.subOption || 'all',
        duration: duration,
        untimed: !!opts.untimed,
        controlMode: opts.controlMode || 'mouse',
        reverseMode: Boolean(opts.reverseMode),
        isDailyChallenge: Boolean(opts.isDailyChallenge),
        totalResponseMs: 0,
        remaining: duration,
        score: 0,
        correct: 0,
        wrong: 0,
        streak: 0,
        bestStreak: 0,
        coinsEarned: 0,
        newlyMastered: [],
        lastFactKey: null,
        currentProblem: null,
        locked: false,
        running: false,
        timerId: null
      };
    },

    formatEquation: function (prob, includeAnswer) {
      if (!prob) return '';
      const base = prob.a + ' ' + prob.symbol + ' ' + prob.b + ' = ';
      return includeAnswer ? (base + prob.answer) : (base + '?');
    },

    nextProblem: function (session) {
      const optionCount = session.controlMode === 'camera' ? 2 : 4;
      let prob = null, key = '', guard = 0;

      do {
        prob = generateSingleProblem(session.operation, session.subOption, session.mode, session.operations);
        key = prob.op + ':' + prob.a + ':' + prob.b;
        guard++;
      } while (key === session.lastFactKey && guard < 12);

      session.lastFactKey = key;
      const isCam = session.controlMode === 'camera';
      prob.reverseMode = Boolean(session.reverseMode);
      if (prob.reverseMode) {
        const revList = buildReverseOptions(prob, isCam);
        prob.reverseOptions = revList;
        prob.options = revList.map(function (r) { return r.value; });
        prob.optionLabels = revList.map(function (r) { return r.label; });
      } else {
        prob.options = shuffle([prob.answer].concat(generateDistractors(prob, optionCount - 1)));
        prob.optionLabels = null;
        prob.reverseOptions = null;
      }
      session.currentProblem = prob;
      return prob;
    },

    evaluateAnswer: function (session, chosenValue) {
      if (!session || !session.currentProblem || session.locked || !session.running) return null;
      session.locked = true;

      const prob = session.currentProblem;
      const isCorrect = Number(chosenValue) === prob.answer;
      let streakBonusAwarded = false;
      let penaltyApplied = false;
      let coinsDelta = 0;
      let newlyMastered = [];

      if (isCorrect) {
        session.correct += 1;
        session.streak += 1;
        if (session.streak > session.bestStreak) session.bestStreak = session.streak;
        session.score += 10 + (session.streak >= 3 ? 5 : 0);

        if (!session.untimed && session.streak > 0 && session.streak % 3 === 0) {
          session.remaining += 1;
          streakBonusAwarded = true;
        }

        if (session.mode === 'solo') {
          coinsDelta = 3 + (session.streak >= 3 && session.streak % 3 === 0 ? 5 : 0);
          session.coinsEarned += coinsDelta;
          newlyMastered = global.MulAcademy.Shop.recordSoloMathAnswer(
            prob.op, prob.tableKey, prob.a, prob.b, true, session.streak
          );
          global.MulAcademy.Shop.addCoins(coinsDelta);
        }
      } else {
        session.wrong += 1;
        session.streak = 0;

        if (!session.untimed) {
          session.remaining = Math.max(0, session.remaining - 2);
          penaltyApplied = true;
        }

        if (session.mode === 'solo') {
          global.MulAcademy.Shop.recordSoloMathAnswer(
            prob.op, prob.tableKey, prob.a, prob.b, false, 0
          );
        } else if (session.mode === 'classroom') {
          const eqKey = prob.op + ':' + prob.a + ':' + prob.b;
          const eqFull = prob.a + ' ' + prob.symbol + ' ' + prob.b + ' = ' + prob.answer;
          global.MulAcademy.Classroom.recordMissedEquation(eqKey, eqFull);
        }
      }

      if (newlyMastered.length > 0) {
        newlyMastered.forEach(function (t) {
          if (session.newlyMastered.indexOf(t) === -1) session.newlyMastered.push(t);
        });
      }

      return {
        isCorrect: isCorrect,
        op: prob.op,
        correctAnswer: prob.answer,
        chosenValue: Number(chosenValue),
        equationFull: this.formatEquation(prob, true),
        bridgeHint: prob.bridgeHint || null,
        streakBonusAwarded: streakBonusAwarded,
        penaltyApplied: penaltyApplied,
        coinsDelta: coinsDelta,
        newlyMastered: newlyMastered,
        remaining: session.remaining,
        timeExpired: !session.untimed && session.remaining <= 0
      };
    }
  };

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.GameEngine = GameEngine;
})(window);
