/* =========================================================
   js/classroom.js — Multi-Student Classroom Competition Manager
   - Round 1 plays in exact order entered by the teacher
   - Round 2+ automatically re-orders descending by previous round
     score (with cumulative total score as tie-breaker)
   - Saved Class Rosters persisted in localStorage
   - Missed Equations Insights for Teacher Review on Leaderboard
   - Multi-operation support (mul / add / div / sub / mixed)
   ========================================================= */
(function (global) {
  'use strict';

  function getRostersKey() {
    if (global.DhihniusAuth && typeof global.DhihniusAuth.getScopedKey === 'function') {
      return global.DhihniusAuth.getScopedKey('rosters_v1');
    }
    return 'dhihnius_local_rosters_v1';
  }
  const SAMPLE_NAMES = ['أحمد', 'سارة', 'عمر', 'ليلى', 'يوسف'];

  function loadRosters() {
    try {
      const raw = localStorage.getItem(getRostersKey());
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function persistRosters(list) {
    try {
      localStorage.setItem(getRostersKey(), JSON.stringify(list));
    } catch (e) {}
  }

  let savedRosters = loadRosters();

  const Classroom = {
    students: [],
    config: {
      rounds: 3,
      duration: 30,
      operation: 'mul',
      operations: ['mul'],
      subOption: 'all',
      control: 'mouse',
      render: '3d'
    },
    currentRound: 1,
    maxRoundPlayed: 1,
    turnOrder: [],
    turnIndex: 0,
    active: false,
    missedEquations: {}, // key -> { eqFull, count }

    addStudent: function (name, externalUid) {
      const clean = (name || '').trim();
      if (!clean) return { ok: false, reason: 'empty' };
      if (this.students.some(function (s) { return s.name === clean; })) return { ok: false, reason: 'duplicate' };
      if (this.students.length >= 30) return { ok: false, reason: 'max' };
      const student = {
        id: externalUid || ('stu_' + Date.now() + '_' + Math.floor(Math.random() * 10000)),
        uid: externalUid || null,
        name: clean,
        enteredOrder: this.students.length,
        roundScores: [],
        totalScore: 0,
        totalCorrect: 0,
        totalWrong: 0,
        totalTimeMs: 0,
        turnsPlayed: 0,
        prevRoundRank: null
      };
      this.students.push(student);
      return { ok: true, student: student };
    },

    removeStudent: function (id) {
      this.students = this.students.filter(function (s) { return s.id !== id; });
      this.students.forEach(function (s, idx) { s.enteredOrder = idx; });
    },

    fillSampleStudents: function () {
      const self = this;
      let added = 0;
      SAMPLE_NAMES.forEach(function (n) { if (self.addStudent(n).ok) added++; });
      return added;
    },

    /* ---------------- Saved Class Rosters ---------------- */
    getSavedRosters: function () { savedRosters = loadRosters(); return savedRosters; },

    saveCurrentRoster: function (rosterName) {
      const clean = (rosterName || '').trim();
      if (!clean) return { ok: false, reason: 'empty-name' };
      if (this.students.length === 0) return { ok: false, reason: 'empty-students' };

      const names = this.students.map(function (s) { return s.name; });
      const existing = savedRosters.find(function (r) { return r.name === clean; });
      if (existing) {
        existing.students = names;
      } else {
        savedRosters.push({
          id: 'ros_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          name: clean,
          students: names
        });
      }
      persistRosters(savedRosters);
      return { ok: true, name: clean, count: names.length };
    },

    loadRoster: function (id) {
      const r = savedRosters.find(function (x) { return x.id === id; });
      if (!r) return false;
      this.students = [];
      const self = this;
      r.students.forEach(function (n) { self.addStudent(n); });
      return true;
    },

    deleteRoster: function (id) {
      const target = savedRosters.find(function (x) { return x.id === id; });
      savedRosters = savedRosters.filter(function (x) { return x.id !== id; });
      persistRosters(savedRosters);
      return target ? target.name : null;
    },

    /* ---------------- Config & Competition Flow ---------------- */
    setConfig: function (key, value) {
      if (key === 'rounds') {
        this.config.rounds = Math.max(1, Math.min(20, Math.round(Number(value) || 1)));
      } else if (key === 'duration') {
        this.config.duration = Math.max(10, Math.min(300, Math.round(Number(value) || 30)));
      } else if (key === 'operations') {
        const arr = Array.isArray(value) ? value.filter(function (x) { return ['mul', 'add', 'sub', 'div'].indexOf(x) !== -1; }) : [];
        this.config.operations = arr.length ? arr : ['mul'];
        this.config.operation = this.config.operations.length === 4 ? 'mixed' : (this.config.operations.length === 1 ? this.config.operations[0] : 'multi');
      } else {
        this.config[key] = value;
      }
    },

    getOperationsList: function () {
      if (this.config.operation === 'mixed') return ['mul', 'add', 'sub', 'div'];
      if (Array.isArray(this.config.operations) && this.config.operations.length > 0) {
        return this.config.operations.slice();
      }
      return [this.config.operation || 'mul'];
    },

    startCompetition: function () {
      if (this.students.length === 0) return false;
      this.active = true;
      this.currentRound = 1;
      this.maxRoundPlayed = 1;
      this.turnIndex = 0;
      this.missedEquations = {};

      this.students.forEach(function (s, idx) {
        s.enteredOrder = idx;
        s.roundScores = [];
        s.totalScore = 0;
        s.totalCorrect = 0;
        s.totalWrong = 0;
        s.totalTimeMs = 0;
        s.turnsPlayed = 0;
        s.prevRoundRank = null;
      });

      // Round 1: EXACT order entered by the teacher!
      this.turnOrder = this.students.map(function (s) { return s.id; });
      return true;
    },

    replayCompetition: function () { return this.startCompetition(); },

    finishEarlyToLeaderboard: function () {
      this.active = false;
      this.maxRoundPlayed = Math.max(1, this.currentRound);
    },

    getStudentById: function (id) {
      return this.students.find(function (s) { return s.id === id; }) || null;
    },

    getCurrentStudent: function () {
      return this.getStudentById(this.turnOrder[this.turnIndex]);
    },

    getRoundQueue: function () {
      const self = this;
      return this.turnOrder.map(function (id, idx) {
        return {
          student: self.getStudentById(id),
          status: idx < self.turnIndex ? 'done' : (idx === self.turnIndex ? 'current' : 'waiting')
        };
      });
    },

    recordTurnScore: function (score, turnStats) {
      const stu = this.getCurrentStudent();
      if (!stu) return null;
      const rIdx = this.currentRound - 1;
      stu.roundScores[rIdx] = score;
      stu.totalScore = stu.roundScores.reduce(function (sum, v) { return sum + (v || 0); }, 0);
      if (turnStats && typeof turnStats === 'object') {
        stu.totalCorrect = (stu.totalCorrect || 0) + (Number(turnStats.correct) || 0);
        stu.totalWrong = (stu.totalWrong || 0) + (Number(turnStats.wrong) || 0);
        stu.totalTimeMs = (stu.totalTimeMs || 0) + (Number(turnStats.totalTimeMs) || 0);
      }
      stu.turnsPlayed = (stu.turnsPlayed || 0) + 1;
      this.maxRoundPlayed = Math.max(this.maxRoundPlayed, this.currentRound);
      return stu;
    },

    recordMissedEquation: function (key, eqFull) {
      if (!this.missedEquations[key]) {
        this.missedEquations[key] = { eqFull: eqFull, count: 1 };
      } else {
        this.missedEquations[key].count += 1;
      }
    },

    getTopMissedEquations: function (limit) {
      const list = Object.keys(this.missedEquations).map(function (k) { return Classroom.missedEquations[k]; });
      list.sort(function (a, b) { return b.count - a.count; });
      return list.slice(0, limit || 5);
    },

    advanceAfterTurn: function () {
      this.turnIndex += 1;
      if (this.turnIndex < this.turnOrder.length) return { finished: false, newRound: false };
      if (this.currentRound >= this.config.rounds) {
        this.active = false;
        this.maxRoundPlayed = this.currentRound;
        return { finished: true, newRound: false };
      }

      // Round 2+: re-order DESCENDING by previous round score, cumulative total as tie-breaker!
      const prevIdx = this.currentRound - 1;
      const sorted = this.students.slice().sort(function (a, b) {
        const sA = a.roundScores[prevIdx] || 0;
        const sB = b.roundScores[prevIdx] || 0;
        if (sB !== sA) return sB - sA;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return a.enteredOrder - b.enteredOrder;
      });
      sorted.forEach(function (s, idx) { s.prevRoundRank = idx + 1; });

      this.currentRound += 1;
      this.maxRoundPlayed = this.currentRound;
      this.turnOrder = sorted.map(function (s) { return s.id; });
      this.turnIndex = 0;
      return { finished: false, newRound: true };
    },

    getLeaderboard: function () {
      return this.students.slice().sort(function (a, b) {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        const lA = a.roundScores[a.roundScores.length - 1] || 0;
        const lB = b.roundScores[b.roundScores.length - 1] || 0;
        if (lB !== lA) return lB - lA;
        return a.enteredOrder - b.enteredOrder;
      });
    },

    getOperationLabel: function (op, subOption, opsArray) {
      const tr = function (k, v) {
        return (global.DhihniusI18n && global.DhihniusI18n.t) ? global.DhihniusI18n.t(k, v) : k;
      };
      const list = Array.isArray(opsArray) && opsArray.length ? opsArray : null;
      if (op === 'mixed' || (list && list.length === 4)) return tr('op_label_mixed');
      if (list && list.length > 1) {
        const names = list.map(function (o) { return tr('op_' + o); }).join(' + ');
        const isAll = !subOption || subOption === 'all';
        return names + (isAll ? '' : ' (' + subOption + ')');
      }
      const single = (list && list[0]) || op;
      const isAll = !subOption || subOption === 'all';
      if (single === 'add') return tr('op_label_add', { sub: isAll ? tr('tbl_all') : tr('tbl_add_prefix') + subOption });
      if (single === 'sub') return tr('op_label_sub', { sub: isAll ? tr('tbl_all') : tr('tbl_sub_prefix') + subOption });
      if (single === 'div') return tr('op_label_div', { sub: isAll ? tr('tbl_all') : tr('tbl_div_prefix') + subOption });
      return tr('op_label_mul', { sub: isAll ? tr('tbl_all') : tr('tbl_mul_prefix') + subOption });
    },

    // Kept for backward compat
    getTableLabel: function (tableVal) {
      return this.getOperationLabel(this.config.operation || 'mul', tableVal);
    }
  };

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.Classroom = Classroom;
})(window);
