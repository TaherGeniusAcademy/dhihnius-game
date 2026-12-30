/* =========================================================
   js/cloud_ttl_guard.js — Pure Firestore TTL & Progress Guard
   Enforces 30-day (empty) / 90-day (active) account retention
   using genuine Firestore Timestamp fields & deep progress inspection.
   ========================================================= */
(function (global) {
  'use strict';

  var TTL_EMPTY_DAYS = 30;
  var TTL_ACTIVE_DAYS = 90;
  var DAY_MS = 24 * 60 * 60 * 1000;

  /**
   * Deeply inspects a Dhihnius user document or local snapshot across both
   * nested (gameData / profile / smartCoach) and flat structures to prevent
   * false "empty" classification.
   */
  function hasDhihniusProgress(userData) {
    if (!userData || typeof userData !== 'object') return false;

    // Never downgrade an account already marked active on the server
    if (userData.accountStatus === 'active') return true;

    var gd = userData.gameData || userData.profile || userData;
    var stats = gd.stats || gd.analytics || userData.stats || {};
    var ops = stats.operations || gd.operations || {};

    // 1. Coins earned
    if (Number(gd.coins || userData.coins || 0) > 0) return true;

    // 2. Streak or Daily Challenge / Tasks progress
    if (Number(gd.streak || gd.bestStreak || userData.streak || 0) > 0) return true;
    if (gd.dailyChallenge && typeof gd.dailyChallenge === 'object' && Object.keys(gd.dailyChallenge).length > 0) return true;
    if (stats.daily && (Number(stats.daily.streak || 0) > 0 || Number(stats.daily.bestStreak || 0) > 0 || Number(stats.daily.todayProgress || 0) > 0)) return true;
    if (Array.isArray(gd.completedTasks) && gd.completedTasks.length > 0) return true;

    // 3. Badges unlocked
    if (Array.isArray(gd.badges) && gd.badges.length > 0) return true;
    if (gd.badges && typeof gd.badges === 'object' && Object.keys(gd.badges).some(function (k) { return Boolean(gd.badges[k]); })) return true;

    // 4. Operation attempts (+, -, ×, ÷)
    var opKeys = Object.keys(ops);
    for (var i = 0; i < opKeys.length; i++) {
      var op = ops[opKeys[i]];
      if (op && (Number(op.attempts || 0) > 0 || Number(op.correct || 0) > 0 || Number(op.total || 0) > 0)) {
        return true;
      }
    }

    // 5. Table mastery (1–10) across tableStats / tableMastery / stats.tables
    var tables = gd.tableStats || stats.tables || gd.tableMastery || gd.mastery || {};
    var tKeys = Object.keys(tables);
    for (var j = 0; j < tKeys.length; j++) {
      var t = tables[tKeys[j]];
      if (typeof t === 'number' && t > 0) return true;
      if (t && (Number(t.attempts || 0) > 0 || Number(t.correct || 0) > 0 || Number(t.mastery || 0) > 0 || t.mastered === true)) {
        return true;
      }
    }

    // 6. Session history or Smart Coach activity
    var sessions = gd.sessions || gd.sessionHistory || stats.sessions || stats.history || [];
    if (Array.isArray(sessions) && sessions.length > 0) return true;
    var sc = userData.smartCoach || gd.smartCoach || null;
    if (sc && typeof sc === 'object') {
      if (sc.stats && Object.keys(sc.stats).length > 0) return true;
      if (sc.reviewQueue && Object.keys(sc.reviewQueue).length > 0) return true;
    }

    // 7. Store items purchased (beyond default starter kit <= 6 items)
    var ownedArr = gd.ownedItems || gd.unlockedItems || gd.inventory || [];
    if (Array.isArray(ownedArr) && ownedArr.length > 6) return true;
    if (gd.owned && typeof gd.owned === 'object' && !Array.isArray(gd.owned)) {
      var ownedTotal = 0;
      ['themes', 'dances', 'stages', 'accessories'].forEach(function (cat) {
        if (Array.isArray(gd.owned[cat])) ownedTotal += gd.owned[cat].length;
      });
      if (ownedTotal > 6) return true;
    }

    // 8. Total games / questions answered
    if (Number(gd.totalQuestions || gd.totalAnswered || gd.totalCorrect || gd.gamesPlayed || stats.totalAnswered || 0) > 0) {
      return true;
    }

    return false;
  }

  /**
   * Computes safe TTL metadata using a genuine Firestore Timestamp.
   * Empty account: 30 days | Active account: 90 days
   */
  function computeCloudAccountExpiry(userData, knownHasProgress, TimestampClass, serverTimestampFn) {
    var isActive = Boolean(knownHasProgress) || hasDhihniusProgress(userData);
    var accountStatus = isActive ? 'active' : 'empty';
    var ttlDays = isActive ? TTL_ACTIVE_DAYS : TTL_EMPTY_DAYS;
    var expiresDate = new Date(Date.now() + ttlDays * DAY_MS);

    var expiresAt = (TimestampClass && typeof TimestampClass.fromDate === 'function')
      ? TimestampClass.fromDate(expiresDate)
      : expiresDate;

    var lastActiveAt = (typeof serverTimestampFn === 'function')
      ? serverTimestampFn()
      : new Date();

    return {
      accountStatus: accountStatus,
      ttlDays: ttlDays,
      lastActiveAt: lastActiveAt,
      expiresAt: expiresAt,
      expiresAtMs: expiresDate.getTime()
    };
  }

  function extractExpiryMs(val) {
    if (!val) return null;
    if (typeof val === 'number' && val > 0) return val;
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (val instanceof Date) return val.getTime();
    if (typeof val.seconds === 'number') return val.seconds * 1000;
    return null;
  }

  function formatExpiryDate(val, lang) {
    var ms = extractExpiryMs(val);
    if (!ms) return '';
    try {
      return new Intl.DateTimeFormat(lang || 'ar', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(ms));
    } catch (e) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  global.CloudTTLGuard = {
    TTL_EMPTY_DAYS: TTL_EMPTY_DAYS,
    TTL_ACTIVE_DAYS: TTL_ACTIVE_DAYS,
    hasDhihniusProgress: hasDhihniusProgress,
    computeCloudAccountExpiry: computeCloudAccountExpiry,
    extractExpiryMs: extractExpiryMs,
    formatExpiryDate: formatExpiryDate
  };
})(window);
