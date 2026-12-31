/* =========================================================
   js/smart_calendar.js — Shared Weekly/Monthly Calendar Engine
   Used by BOTH Teacher Space (teacher.html) & Parent Portal (parent.html)
   - ISO date keys (YYYY-MM-DD)
   - Localized weekday/month labels (7 languages)
   - Week & Month grid builders
   - Fair Random Picker (never repeats before everyone gets a turn!)
   ========================================================= */
(function (global) {
  'use strict';

  function pad(n) { return String(n).padStart(2, '0'); }

  function toIso(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseIso(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return new Date();
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function addDays(dateObj, delta) {
    var d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + delta);
    return d;
  }

  function startOfWeek(dateObj) {
    var d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    var day = d.getDay(); // 0 = Sun
    d.setDate(d.getDate() - day);
    return d;
  }

  function getWeekKey(dateObj) {
    var s = startOfWeek(dateObj || new Date());
    return toIso(s);
  }

  function getLocaleTag(lang) {
    var map = { ar: 'ar-DZ', en: 'en-US', fr: 'fr-FR', de: 'de-DE', ja: 'ja-JP', zh: 'zh-CN', tr: 'tr-TR' };
    return map[lang] || 'ar-DZ';
  }

  function getWeekdayLabels(lang) {
    var loc = getLocaleTag(lang);
    var out = [];
    var base = new Date(2026, 0, 4); // Sunday
    for (var i = 0; i < 7; i++) {
      try {
        out.push(new Intl.DateTimeFormat(loc, { weekday: 'short' }).format(addDays(base, i)));
      } catch (e) {
        out.push(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]);
      }
    }
    return out;
  }

  function getMonthTitle(anchorDate, lang) {
    var loc = getLocaleTag(lang);
    try {
      return new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric' }).format(anchorDate);
    } catch (e) {
      return anchorDate.getFullYear() + '-' + pad(anchorDate.getMonth() + 1);
    }
  }

  function getWeekTitle(anchorDate, lang) {
    var s = startOfWeek(anchorDate);
    var e = addDays(s, 6);
    var loc = getLocaleTag(lang);
    try {
      var fmt = new Intl.DateTimeFormat(loc, { month: 'short', day: 'numeric' });
      return fmt.format(s) + ' – ' + fmt.format(e) + ' (' + e.getFullYear() + ')';
    } catch (err) {
      return toIso(s) + ' – ' + toIso(e);
    }
  }

  function buildGridCells(mode, anchorDate) {
    var todayIso = toIso(new Date());
    var cells = [];
    if (mode === 'week') {
      var s = startOfWeek(anchorDate);
      for (var i = 0; i < 7; i++) {
        var d = addDays(s, i);
        cells.push({ iso: toIso(d), day: d.getDate(), inMonth: true, isToday: toIso(d) === todayIso, isFuture: toIso(d) > todayIso });
      }
      return cells;
    }
    // Month grid (starts Sunday, always full weeks)
    var first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    var last = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0);
    var gridStart = startOfWeek(first);
    var cur = gridStart;
    var safety = 0;
    while ((cur <= last || cur.getDay() !== 0) && safety < 42) {
      var iso = toIso(cur);
      cells.push({
        iso: iso,
        day: cur.getDate(),
        inMonth: cur.getMonth() === anchorDate.getMonth(),
        isToday: iso === todayIso,
        isFuture: iso > todayIso
      });
      cur = addDays(cur, 1);
      safety++;
    }
    return cells;
  }

  function pickFairRandomStudent(students, usedMap) {
    if (!Array.isArray(students) || !students.length) return null;
    var pool = students.filter(function (s) { return !usedMap[s.uid || s.id || s.name]; });
    if (!pool.length) {
      Object.keys(usedMap).forEach(function (k) { delete usedMap[k]; });
      pool = students.slice();
    }
    var picked = pool[Math.floor(Math.random() * pool.length)];
    usedMap[picked.uid || picked.id || picked.name] = true;
    return picked;
  }

  function daysSince(isoOrMs) {
    if (!isoOrMs) return 999;
    var ts = typeof isoOrMs === 'number' ? isoOrMs : parseIso(String(isoOrMs).slice(0, 10)).getTime();
    if (!ts || isNaN(ts)) return 999;
    return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
  }

  function getLast7Days() {
    var out = [];
    var now = new Date();
    for (var i = 6; i >= 0; i--) {
      out.push(toIso(addDays(now, -i)));
    }
    return out;
  }

  function getTrickSafe(op, table) {
    if (global.SmartCoach && typeof global.SmartCoach.getTrick === 'function') {
      return global.SmartCoach.getTrick(op || 'mul', table || 7);
    }
    return '';
  }

  global.DhihniusCalendar = {
    toIso: toIso,
    parseIso: parseIso,
    addDays: addDays,
    startOfWeek: startOfWeek,
    getWeekKey: getWeekKey,
    getLocaleTag: getLocaleTag,
    getWeekdayLabels: getWeekdayLabels,
    getMonthTitle: getMonthTitle,
    getWeekTitle: getWeekTitle,
    buildGridCells: buildGridCells,
    pickFairRandomStudent: pickFairRandomStudent,
    daysSince: daysSince,
    getLast7Days: getLast7Days,
    getTrickSafe: getTrickSafe
  };
})(window);
