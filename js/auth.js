/* =========================================================
   js/auth.js — Session Manager + Firebase-Ready Cloud Auth
   + Local Profiles (localStorage) + Teacher/Student Role
   NO default starter profile is ever auto-created!
   Shared by BOTH index.html (entry/auth) and game.html
   ========================================================= */
(function (global) {
  'use strict';

  const SESSION_KEY = 'dhihnius_session';
  const ACTIVE_ROLE_KEY = 'dhihnius_active_role';
  const THEME_KEY = 'dhihnius_theme';
  const LANG_KEY = 'dhihnius_lang';
  const LEGACY_STATE_KEY = 'mulAcademy_state_v2';
  const LOCAL_STATE_KEY = 'dhihnius_local_state_v2';
  const VALID_THEMES = ['light', 'dark', 'ocean', 'forest', 'sunset', 'neon'];
  const PROFILE_COLORS = ['#2d8cff', '#16c47f', '#ff9b26', '#845ef7', '#ff5470', '#0ca678'];
  const cleanupListeners = [];

  /* ---------------- Strict Namespace Isolation Helpers ---------------- */
  function registerCleanupListener(fn) {
    if (typeof fn === 'function' && cleanupListeners.indexOf(fn) === -1) {
      cleanupListeners.push(fn);
    }
  }

  function runAllCleanupListeners() {
    cleanupListeners.slice().forEach(function (fn) {
      try { fn(); } catch (e) {}
    });
  }

  function getSessionMode() {
    const sess = getSession();
    if (!sess) return null;
    return sess.mode === 'solo-cloud' ? 'cloud' : 'local';
  }

  function getActiveUid() {
    const sess = getSession();
    if (!sess || sess.mode !== 'solo-cloud' || !sess.uid) return null;
    return String(sess.uid);
  }

  function getNamespacePrefix(explicitMode, explicitUid) {
    const mode = explicitMode || getSessionMode();
    const uid = explicitUid || getActiveUid();
    if (mode === 'cloud' && uid) {
      return 'dhihnius_cloud_' + uid + '_';
    }
    return 'dhihnius_local_';
  }

  function getScopedKey(baseKey, explicitMode, explicitUid) {
    const clean = String(baseKey || '').replace(/^dhihnius_(local|cloud_[^_]+)_/, '');
    return getNamespacePrefix(explicitMode, explicitUid) + clean;
  }

  function clearCloudCacheForUid(uid) {
    if (!uid) return;
    const prefix = 'dhihnius_cloud_' + uid + '_';
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) toRemove.push(k);
      }
      toRemove.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    try { sessionStorage.removeItem('dhihnius_hb_' + uid); } catch (e) {}
  }

  function clearAllSessionRestoreKeys() {
    try {
      if (global.DhihniusStateRestore && typeof global.DhihniusStateRestore.clearAll === 'function') {
        global.DhihniusStateRestore.clearAll();
      }
      const sRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && (k.indexOf('dhihnius_view_state_v1_') === 0 || k === 'dhihnius_dismissed_mission')) {
          sRemove.push(k);
        }
      }
      sRemove.forEach(function (k) { sessionStorage.removeItem(k); });
    } catch (e) {}
  }

  function hasActiveFirebaseUser() {
    try {
      return Boolean(ensureFirebaseApp() && global.firebase.auth && global.firebase.auth().currentUser);
    } catch (e) {
      return false;
    }
  }

  /* Firebase Project Configuration — Dhihnius (Genius Academy) */
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyCVYBu1sK0tH5smMShrlCCF3Zh78CWjI1E',
    authDomain: 'dhihnius.firebaseapp.com',
    projectId: 'dhihnius',
    storageBucket: 'dhihnius.firebasestorage.app',
    messagingSenderId: '463171864559',
    appId: '1:463171864559:web:d40925032f093a5534581a'
  };

  let firebaseInitialized = false;
  // Golden Rule 1: Hard Load Gate & Per-UID Progress Lock
  let cloudProfileLoadedUid = null;
  let authListenerAttached = false;
  const cloudKnownHasProgress = Object.create(null);
  const cloudLastHeartbeatAt = Object.create(null);
  const cloudAccountMeta = Object.create(null);
  const HEARTBEAT_THROTTLE_MS = 30 * 60 * 1000;

  function getTTLGuard() {
    return global.CloudTTLGuard || null;
  }

  function resetCloudGate(reason) {
    cloudProfileLoadedUid = null;
    if (reason) console.info('[CloudTTL] Load gate closed:', reason);
  }

  function isCloudGateOpen(uid) {
    return Boolean(uid && cloudProfileLoadedUid === uid);
  }

  function markCloudProfileLoaded(uid, hasProgress, meta) {
    if (!uid) return;
    cloudProfileLoadedUid = uid;
    if (hasProgress) cloudKnownHasProgress[uid] = true;
    if (meta && typeof meta === 'object') {
      cloudAccountMeta[uid] = Object.assign({}, cloudAccountMeta[uid] || {}, meta);
    }
  }

  function getCloudAccountMeta(uid) {
    const sess = getSession();
    const key = uid || (sess && sess.uid);
    if (!key) return null;
    return cloudAccountMeta[key] || null;
  }

  function tr(key, vars) {
    if (global.DhihniusI18n && global.DhihniusI18n.t) {
      return global.DhihniusI18n.t(key, vars);
    }
    return key;
  }

  function normalizeRole(role) {
    if (role === 'teacher') return 'teacher';
    if (role === 'parent') return 'parent';
    return 'student';
  }

  function isUntouchedStarterProfile(p) {
    return Boolean(
      p &&
      p.name === 'بطل الأكاديمية' &&
      (p.totalAnswered || 0) === 0 &&
      (p.bestStreak || 0) === 0 &&
      (p.coins === 60 || p.coins === undefined) &&
      !p.role
    );
  }

  function isFirebaseConfigured() {
    return Boolean(
      FIREBASE_CONFIG.apiKey &&
      FIREBASE_CONFIG.apiKey.indexOf('YOUR_') !== 0 &&
      FIREBASE_CONFIG.projectId &&
      FIREBASE_CONFIG.projectId.indexOf('YOUR_') !== 0 &&
      typeof global.firebase !== 'undefined' &&
      global.firebase &&
      typeof global.firebase.initializeApp === 'function' &&
      typeof global.firebase.auth === 'function'
    );
  }

  function ensureFirebaseApp() {
    if (!isFirebaseConfigured()) return false;
    try {
      if (!firebaseInitialized && (!global.firebase.apps || global.firebase.apps.length === 0)) {
        global.firebase.initializeApp(FIREBASE_CONFIG);
      }
      firebaseInitialized = true;
      if (!authListenerAttached && typeof global.firebase.auth === 'function') {
        authListenerAttached = true;
        global.firebase.auth().onAuthStateChanged(function (user) {
          const nextUid = user ? user.uid : null;
          if (!nextUid || (cloudProfileLoadedUid && cloudProfileLoadedUid !== nextUid)) {
            resetCloudGate('auth-state-change');
          }
        });
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSavedTheme() {
    try {
      const direct = localStorage.getItem(THEME_KEY);
      if (direct && VALID_THEMES.indexOf(direct) !== -1) return direct;
    } catch (e) {}
    return 'light';
  }

  function saveTheme(themeId) {
    const clean = VALID_THEMES.indexOf(themeId) !== -1 ? themeId : 'light';
    try {
      localStorage.setItem(THEME_KEY, clean);
    } catch (e) {}
    document.documentElement.setAttribute('data-ui-theme', clean);
    return clean;
  }

  function getSavedLang() {
    if (global.DhihniusI18n && global.DhihniusI18n.getLang) {
      return global.DhihniusI18n.getLang();
    }
    try {
      return localStorage.getItem(LANG_KEY) || 'ar';
    } catch (e) {
      return 'ar';
    }
  }

  /* ---------------- Local Profiles (Strictly scoped to dhihnius_local_state_v2!) ---------------- */
  function readAppState() {
    try {
      let raw = localStorage.getItem(LOCAL_STATE_KEY);
      if (!raw) {
        // One-time read-only legacy fallback strictly for Local mode (NEVER used in Cloud mode!)
        const legacyRaw = localStorage.getItem(LEGACY_STATE_KEY);
        if (legacyRaw) raw = legacyRaw;
      }
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeAppState(stateObj) {
    // Strict Local Write Guard: never mutate local profiles registry while inside a Cloud session!
    if (getSessionMode() === 'cloud') return;
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(stateObj));
    } catch (e) {}
  }

  function readActiveScopedState() {
    try {
      const key = getScopedKey('state_v2');
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeActiveScopedState(stateObj) {
    try {
      const mode = getSessionMode();
      if (mode === 'cloud' && !getActiveUid()) return;
      const key = getScopedKey('state_v2');
      localStorage.setItem(key, JSON.stringify(stateObj));
    } catch (e) {}
  }

  function buildProfile(name, idx, role, securityOpts) {
    const tableStats = {};
    for (let i = 1; i <= 10; i++) {
      tableStats[String(i)] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
    }
    const sec = securityOpts && securityOpts.passwordHash && securityOpts.passwordSalt
      ? { hasPassword: true, passwordSalt: String(securityOpts.passwordSalt), passwordHash: String(securityOpts.passwordHash) }
      : { hasPassword: false, passwordSalt: null, passwordHash: null };
    return {
      id: 'p_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      name: String(name || '').trim(),
      role: normalizeRole(role),
      accountType: 'local',
      createdAt: new Date().toISOString(),
      hasPassword: sec.hasPassword,
      passwordSalt: sec.passwordSalt,
      passwordHash: sec.passwordHash,
      avatarColor: PROFILE_COLORS[(idx || 0) % PROFILE_COLORS.length],
      coins: 60,
      totalCorrect: 0,
      totalAnswered: 0,
      bestStreak: 0,
      owned: {
        themes: ['sky-hero'],
        dances: ['happy-hop', 'wave-party'],
        stages: ['sunny-classroom', 'playful-forest'],
        accessories: ['bow-tie']
      },
      equipped: {
        theme: 'sky-hero',
        dance: 'happy-hop',
        stage: 'playful-forest',
        accessory: 'none'
      },
      mistakes: {},
      tableStats: tableStats,
      useCustomAvatar: false
    };
  }

  function ensureStateContainer() {
    let st = readAppState();
    let dirty = false;
    if (!st || typeof st !== 'object') {
      st = {
        version: 2,
        renderMode: '3d',
        uiTheme: getSavedTheme(),
        activeProfileId: null,
        profiles: []
      };
      dirty = true;
    }
    if (!Array.isArray(st.profiles)) {
      st.profiles = [];
      dirty = true;
    }
    // Gracefully remove any untouched auto-generated starter account
    const beforeLen = st.profiles.length;
    st.profiles = st.profiles.filter(function (p) { return !isUntouchedStarterProfile(p); });
    if (st.profiles.length !== beforeLen) {
      dirty = true;
    }
    if (!st.activeProfileId || !st.profiles.some(function (p) { return p.id === st.activeProfileId; })) {
      st.activeProfileId = st.profiles[0] ? st.profiles[0].id : null;
      dirty = true;
    }
    if (dirty) writeAppState(st);
    return st;
  }

  function getLocalProfiles() {
    return ensureStateContainer().profiles;
  }

  function setActiveLocalProfile(profileId, roleOverride) {
    const st = ensureStateContainer();
    const target = st.profiles.find(function (p) { return p.id === profileId; });
    if (!target) return null;
    if (roleOverride) target.role = normalizeRole(roleOverride);
    else if (!target.role) target.role = 'student';
    st.activeProfileId = target.id;
    writeAppState(st);
    return target;
  }

  function getLocalProfileById(profileId) {
    if (!profileId) return null;
    return ensureStateContainer().profiles.find(function (p) { return p.id === profileId; }) || null;
  }

  function createLocalProfile(name, role, securityOpts) {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, reason: 'empty' };
    const st = ensureStateContainer();
    const profile = buildProfile(clean, st.profiles.length, role, securityOpts);
    st.profiles.push(profile);
    st.activeProfileId = profile.id;
    writeAppState(st);
    return { ok: true, profile: profile };
  }

  function setLocalProfilePassword(profileId, salt, hash) {
    if (!profileId || !salt || !hash) return { ok: false };
    const st = ensureStateContainer();
    const target = st.profiles.find(function (p) { return p.id === profileId; });
    if (!target) return { ok: false };
    target.hasPassword = true;
    target.passwordSalt = String(salt);
    target.passwordHash = String(hash);
    writeAppState(st);
    return { ok: true, profile: target };
  }

  function removeLocalProfilePassword(profileId) {
    if (!profileId) return { ok: false };
    const st = ensureStateContainer();
    const target = st.profiles.find(function (p) { return p.id === profileId; });
    if (!target) return { ok: false };
    target.hasPassword = false;
    target.passwordSalt = null;
    target.passwordHash = null;
    writeAppState(st);
    return { ok: true, profile: target };
  }

  /* ---------------- Encrypted .dns Vault Payload & Smart Merge Helpers ---------------- */
  function readSmartCoachFor(profileId, explicitMode, explicitUid) {
    try {
      const key = getScopedKey('smart_coach_' + profileId, explicitMode || 'local', explicitUid);
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeSmartCoachFor(profileId, scObj, explicitMode, explicitUid) {
    if (!profileId || !scObj || typeof scObj !== 'object') return;
    try {
      const key = getScopedKey('smart_coach_' + profileId, explicitMode || 'local', explicitUid);
      localStorage.setItem(key, JSON.stringify(scObj));
    } catch (e) {}
  }

  function getRenderModeSaved() {
    try {
      return localStorage.getItem('dhihnius_render_mode') || ensureStateContainer().renderMode || '3d';
    } catch (e) {
      return '3d';
    }
  }

  function buildProfileExportPayload(profile) {
    const src = JSON.parse(JSON.stringify(profile || {}));
    const sc = src.id ? readSmartCoachFor(src.id) : null;
    return {
      profile: src,
      smartCoach: sc,
      preferences: {
        theme: getSavedTheme(),
        lang: getSavedLang(),
        renderMode: getRenderModeSaved()
      }
    };
  }

  function buildBundleExportPayload() {
    const profiles = getLocalProfiles();
    const smartCoachMap = {};
    profiles.forEach(function (p) {
      const sc = readSmartCoachFor(p.id);
      if (sc) smartCoachMap[p.id] = sc;
    });
    return {
      profiles: JSON.parse(JSON.stringify(profiles)),
      smartCoachMap: smartCoachMap,
      preferences: {
        theme: getSavedTheme(),
        lang: getSavedLang(),
        renderMode: getRenderModeSaved()
      }
    };
  }

  function summarizeProfile(p) {
    if (!p) return { name: '', coins: 0, accuracy: 0, badges: 0, streak: 0, hasPassword: false };
    let attempts = Number(p.totalAnswered || 0);
    let correct = Number(p.totalCorrect || 0);
    if (p.stats && p.stats.operations) {
      let sAtt = 0, sCor = 0;
      ['mul', 'add', 'sub', 'div'].forEach(function (op) {
        const o = p.stats.operations[op];
        if (o) { sAtt += Number(o.attempts || 0); sCor += Number(o.correct || 0); }
      });
      if (sAtt > attempts) { attempts = sAtt; correct = sCor; }
    }
    const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
    let badges = 0;
    if (p.tableStats) {
      for (let i = 1; i <= 10; i++) {
        if (p.tableStats[String(i)] && p.tableStats[String(i)].mastered) badges++;
      }
    }
    const streak = Math.max(
      Number(p.bestStreak || 0),
      Number((p.stats && p.stats.daily && p.stats.daily.streak) || 0)
    );
    return {
      name: String(p.name || ''),
      coins: Number(p.coins || 0),
      accuracy: accuracy,
      badges: badges,
      streak: streak,
      hasPassword: Boolean(p.hasPassword && p.passwordHash)
    };
  }

  function findConflictingLocalProfile(incoming) {
    if (!incoming) return null;
    const profiles = getLocalProfiles();
    const normName = String(incoming.name || '').trim().toLowerCase();
    return profiles.find(function (p) {
      return p.id === incoming.id || (normName && String(p.name || '').trim().toLowerCase() === normName);
    }) || null;
  }

  function unionStrings(a, b) {
    const out = [];
    const seen = {};
    (Array.isArray(a) ? a : []).concat(Array.isArray(b) ? b : []).forEach(function (item) {
      const k = String(item);
      if (!seen[k]) { seen[k] = true; out.push(item); }
    });
    return out;
  }

  function smartMergeProfiles(existing, incoming) {
    const merged = JSON.parse(JSON.stringify(existing));
    const inc = JSON.parse(JSON.stringify(incoming));
    merged.coins = Math.max(Number(existing.coins || 0), Number(inc.coins || 0));
    merged.totalCorrect = Math.max(Number(existing.totalCorrect || 0), Number(inc.totalCorrect || 0));
    merged.totalAnswered = Math.max(Number(existing.totalAnswered || 0), Number(inc.totalAnswered || 0));
    merged.bestStreak = Math.max(Number(existing.bestStreak || 0), Number(inc.bestStreak || 0));

    // Union owned shop items
    merged.owned = merged.owned || { themes: ['sky-hero'], dances: [], stages: [], accessories: [] };
    const incOwned = inc.owned || {};
    ['themes', 'dances', 'stages', 'accessories'].forEach(function (cat) {
      merged.owned[cat] = unionStrings(merged.owned[cat], incOwned[cat]);
    });

    // Keep avatar customization if incoming has one and existing does not
    if (inc.customAvatar && (!merged.customAvatar || inc.useCustomAvatar)) {
      merged.customAvatar = inc.customAvatar;
      merged.useCustomAvatar = Boolean(inc.useCustomAvatar || merged.useCustomAvatar);
    }

    // Merge 1-10 tableStats mastery
    merged.tableStats = merged.tableStats || {};
    const incTbl = inc.tableStats || {};
    for (let i = 1; i <= 10; i++) {
      const k = String(i);
      const a = merged.tableStats[k] || { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
      const b = incTbl[k] || { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
      merged.tableStats[k] = {
        correct: Math.max(Number(a.correct || 0), Number(b.correct || 0)),
        attempts: Math.max(Number(a.attempts || 0), Number(b.attempts || 0)),
        streak: Math.max(Number(a.streak || 0), Number(b.streak || 0)),
        mastered: Boolean(a.mastered || b.mastered),
        recent: (Array.isArray(b.recent) && b.recent.length > (a.recent || []).length) ? b.recent : (a.recent || [])
      };
    }

    // Merge per-op analytics stats & history
    if (inc.stats && typeof inc.stats === 'object') {
      merged.stats = merged.stats || { operations: {}, weakFacts: {}, history: [], daily: { lastCompletedDate: null, streak: 0, bestStreak: 0, todayProgress: 0, todayGoal: 10 } };
      merged.stats.operations = merged.stats.operations || {};
      ['mul', 'add', 'sub', 'div'].forEach(function (op) {
        const oa = merged.stats.operations[op] || { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0, byTable: {} };
        const ob = (inc.stats.operations && inc.stats.operations[op]) || { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0, byTable: {} };
        const byTable = {};
        for (let t = 1; t <= 10; t++) {
          const tk = String(t);
          const ta = (oa.byTable && oa.byTable[tk]) || { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 };
          const tb = (ob.byTable && ob.byTable[tk]) || { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 };
          byTable[tk] = (Number(tb.attempts || 0) >= Number(ta.attempts || 0)) ? tb : ta;
        }
        merged.stats.operations[op] = {
          attempts: Math.max(Number(oa.attempts || 0), Number(ob.attempts || 0)),
          correct: Math.max(Number(oa.correct || 0), Number(ob.correct || 0)),
          wrong: Math.max(Number(oa.wrong || 0), Number(ob.wrong || 0)),
          totalTimeMs: Math.max(Number(oa.totalTimeMs || 0), Number(ob.totalTimeMs || 0)),
          byTable: byTable
        };
      });

      // Deduplicate session history by timestamp+op+attempts
      const histSeen = {};
      const histMerged = [];
      (Array.isArray(merged.stats.history) ? merged.stats.history : []).concat(Array.isArray(inc.stats.history) ? inc.stats.history : []).forEach(function (h) {
        if (!h) return;
        const hk = (h.timestamp || h.date || '') + '_' + (h.op || '') + '_' + (h.attempts || 0);
        if (!histSeen[hk]) { histSeen[hk] = true; histMerged.push(h); }
      });
      histMerged.sort(function (x, y) { return (y.timestamp || 0) - (x.timestamp || 0); });
      merged.stats.history = histMerged.slice(0, 30);

      // Merge daily streak
      const da = merged.stats.daily || {};
      const db = inc.stats.daily || {};
      const latestDate = (!da.lastCompletedDate || (db.lastCompletedDate && db.lastCompletedDate > da.lastCompletedDate))
        ? (db.lastCompletedDate || da.lastCompletedDate || null)
        : da.lastCompletedDate;
      merged.stats.daily = {
        lastCompletedDate: latestDate,
        streak: Math.max(Number(da.streak || 0), Number(db.streak || 0)),
        bestStreak: Math.max(Number(da.bestStreak || 0), Number(db.bestStreak || 0)),
        todayProgress: Math.max(Number(da.todayProgress || 0), Number(db.todayProgress || 0)),
        todayGoal: Number(da.todayGoal || db.todayGoal || 10)
      };
    }

    // Merge mistakes map
    merged.mistakes = Object.assign({}, inc.mistakes || {}, merged.mistakes || {});

    // Preserve password if either has one (existing kept if set, else incoming)
    if (!merged.hasPassword && inc.hasPassword && inc.passwordHash && inc.passwordSalt) {
      merged.hasPassword = true;
      merged.passwordSalt = inc.passwordSalt;
      merged.passwordHash = inc.passwordHash;
    }

    return merged;
  }

  function makeUniqueCopyName(baseName, existingProfiles) {
    const clean = String(baseName || 'Player').replace(/\s*\(\d+\)\s*$/, '').trim();
    let n = 2;
    let candidate = clean + ' (' + n + ')';
    const hasName = function (nm) {
      return existingProfiles.some(function (p) { return String(p.name || '').trim().toLowerCase() === nm.toLowerCase(); });
    };
    while (hasName(candidate) && n < 99) {
      n++;
      candidate = clean + ' (' + n + ')';
    }
    return candidate;
  }

  function mergeSmartCoach(existingSc, incomingSc) {
    if (!incomingSc || typeof incomingSc !== 'object') return existingSc;
    if (!existingSc || typeof existingSc !== 'object') return incomingSc;
    const stats = Object.assign({}, existingSc.stats || {});
    Object.keys(incomingSc.stats || {}).forEach(function (k) {
      const a = stats[k];
      const b = incomingSc.stats[k];
      if (!a || (b && b.attempts >= a.attempts)) stats[k] = b;
    });
    const reviewQueue = Object.assign({}, incomingSc.reviewQueue || {}, existingSc.reviewQueue || {});
    return { stats: stats, reviewQueue: reviewQueue };
  }

  function importDnsProfiles(decryptedObj, strategy) {
    const mode = (strategy === 'replace' || strategy === 'copy') ? strategy : 'smart';
    const st = ensureStateContainer();
    const list = [];
    const scMap = {};

    if (decryptedObj.type === 'bundle' && decryptedObj.data && Array.isArray(decryptedObj.data.profiles)) {
      decryptedObj.data.profiles.forEach(function (p) { if (p && p.name) list.push(p); });
      Object.assign(scMap, decryptedObj.data.smartCoachMap || {});
    } else if (decryptedObj.data && decryptedObj.data.profile) {
      const p = decryptedObj.data.profile;
      list.push(p);
      if (decryptedObj.data.smartCoach && p.id) scMap[p.id] = decryptedObj.data.smartCoach;
    } else if (decryptedObj.data && decryptedObj.data.name) {
      list.push(decryptedObj.data);
    }

    const importedNames = [];
    let lastId = st.activeProfileId;

    list.forEach(function (rawProf) {
      const inc = JSON.parse(JSON.stringify(rawProf));
      const incSc = scMap[inc.id] || null;
      const existingIdx = st.profiles.findIndex(function (p) {
        return p.id === inc.id || String(p.name || '').trim().toLowerCase() === String(inc.name || '').trim().toLowerCase();
      });

      if (existingIdx === -1) {
        if (!inc.id) inc.id = 'p_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
        inc.role = normalizeRole(inc.role);
        st.profiles.push(inc);
        if (incSc) writeSmartCoachFor(inc.id, incSc);
        importedNames.push(inc.name);
        lastId = inc.id;
      } else if (mode === 'copy') {
        const copyId = 'p_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
        inc.id = copyId;
        inc.name = makeUniqueCopyName(inc.name, st.profiles);
        inc.role = normalizeRole(inc.role);
        st.profiles.push(inc);
        if (incSc) writeSmartCoachFor(copyId, incSc);
        importedNames.push(inc.name);
        lastId = copyId;
      } else if (mode === 'replace') {
        const keepId = st.profiles[existingIdx].id;
        inc.id = keepId;
        inc.role = normalizeRole(inc.role);
        st.profiles[existingIdx] = inc;
        if (incSc) writeSmartCoachFor(keepId, incSc);
        importedNames.push(inc.name);
        lastId = keepId;
      } else {
        // Smart Merge
        const merged = smartMergeProfiles(st.profiles[existingIdx], inc);
        st.profiles[existingIdx] = merged;
        if (incSc) writeSmartCoachFor(merged.id, mergeSmartCoach(readSmartCoachFor(merged.id), incSc));
        importedNames.push(merged.name);
        lastId = merged.id;
      }
    });

    if (lastId) st.activeProfileId = lastId;
    writeAppState(st);

    return { count: importedNames.length, importedNames: importedNames, activeProfileId: lastId };
  }

  /* ---------------- Session Persistence & Complete Wipe on Switch ---------------- */
  function saveSession(payload) {
    const prev = getSession();
    const nextMode = payload.mode || 'solo-local';
    const nextUid = payload.uid || null;
    const isSwitch = Boolean(
      prev && (
        prev.mode !== nextMode ||
        (prev.uid || null) !== nextUid ||
        (prev.profileId || null) !== (payload.profileId || null)
      )
    );
    if (isSwitch) {
      runAllCleanupListeners();
      clearAllSessionRestoreKeys();
      resetCloudGate('account-switch');
    }

    const session = {
      mode: nextMode,
      role: payload.role ? normalizeRole(payload.role) : (nextMode === 'classroom' ? 'teacher' : 'student'),
      profileId: payload.profileId || null,
      displayName: payload.displayName || '',
      email: payload.email || null,
      uid: nextUid,
      lang: getSavedLang(),
      theme: getSavedTheme(),
      createdAt: Date.now()
    };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(ACTIVE_ROLE_KEY, session.role);
    } catch (e) {}
    return session;
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.mode) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function clearSession(opts) {
    const prev = getSession();
    const prevUid = (prev && prev.mode === 'solo-cloud' && prev.uid) ? prev.uid : null;
    runAllCleanupListeners();
    clearAllSessionRestoreKeys();
    resetCloudGate('clear-session');
    if (prevUid && opts && opts.clearCloudCache) {
      clearCloudCacheForUid(prevUid);
    }
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(ACTIVE_ROLE_KEY);
    } catch (e) {}
  }

  function redirectToGame(role) {
    var targetRole = role;
    if (!targetRole) {
      var sess = getSession();
      targetRole = sess ? sess.role : 'student';
    }
    if (targetRole === 'parent') {
      global.location.href = 'parent.html';
      return;
    }
    if (targetRole === 'teacher') {
      var s = getSession();
      if (s && s.mode === 'classroom') {
        global.location.href = 'game.html';
        return;
      }
      global.location.href = 'teacher.html';
      return;
    }
    global.location.href = 'game.html';
  }

  function logoutToEntry() {
    // Complete isolation wipe: unsubscribe listeners, clear sessionStorage, wipe previous Cloud UID cache, sign out Auth!
    clearSession({ clearCloudCache: true });
    signOutFirebaseSilent().then(function () {
      global.location.href = 'index.html';
    });
  }

  function requireSessionOrRedirect() {
    const sess = getSession();
    if (!sess) {
      global.location.replace('index.html');
      return null;
    }
    return sess;
  }

  /* ---------------- Cloud Auth Actions (Strict Isolation — ZERO auto-merge!) ---------------- */
  function readJoinedClassLocal(explicitMode, explicitUid) {
    try {
      const key = getScopedKey('joined_class', explicitMode, explicitUid);
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && parsed.classId) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function markLocalProfileAsCloud(localProfileId, uid, email) {
    if (!localProfileId) return;
    try {
      const st = ensureStateContainer();
      const target = st.profiles.find(function (p) { return p.id === localProfileId; });
      if (target) {
        target.accountType = 'cloud';
        target.cloudUid = uid || target.cloudUid || null;
        if (email) target.cloudEmail = email;
        writeAppState(st);
      }
    } catch (e) {}
  }

  function findAutoUpgradeLocalStudent(preferredId) {
    const profiles = getLocalProfiles().filter(function (p) { return normalizeRole(p.role) === 'student'; });
    if (profiles.length === 0) return null;
    if (preferredId) {
      const exact = profiles.find(function (p) { return p.id === preferredId; });
      if (exact) return exact;
    }
    if (profiles.length === 1) return profiles[0];
    return null;
  }

  function migrateLocalToRemoteDoc(user, profileSnapshot, smartCoachData, roleOverride) {
    const uid = user ? user.uid : null;
    const db = ensureFirestore();
    const guard = getTTLGuard();
    const chosenRole = normalizeRole(roleOverride || (profileSnapshot && profileSnapshot.role) || 'student');
    const localClass = readJoinedClassLocal('local', null);
    const fallbackName = (profileSnapshot && profileSnapshot.name) || (user && (user.displayName || (user.email ? user.email.split('@')[0] : ''))) || 'Cloud Player';

    if (!db || !uid) {
      return Promise.resolve({
        name: fallbackName,
        role: chosenRole,
        metaObj: { accountStatus: 'empty', expiresAtMs: null, ttlDays: 30 },
        profileId: profileSnapshot ? profileSnapshot.id : null
      });
    }

    const docRef = db.collection('dhihnius_users').doc(uid);
    return docRef.get().then(function (snap) {
      const remoteData = (snap && snap.exists) ? (snap.data() || {}) : null;
      // Strict Role Guard: NEVER overwrite an existing saved role!
      const savedRemoteRole = (remoteData && (remoteData.role === 'teacher' || remoteData.role === 'student')) ? remoteData.role : null;
      const effectiveRole = savedRemoteRole || chosenRole;
      const mergedProfile = (remoteData && remoteData.profile && profileSnapshot)
        ? smartMergeProfiles(remoteData.profile, profileSnapshot)
        : (profileSnapshot || (remoteData && remoteData.profile) || null);
      if (mergedProfile) {
        mergedProfile.accountType = 'cloud';
        mergedProfile.role = effectiveRole;
      }
      const mergedSc = (remoteData && remoteData.smartCoach)
        ? mergeSmartCoach(remoteData.smartCoach, smartCoachData)
        : (smartCoachData || null);

      const finalName = (remoteData && (remoteData.name || remoteData.displayName)) || fallbackName;
      const classId = (localClass && localClass.classId) || (remoteData && remoteData.classId) || null;
      const className = (localClass && localClass.className) || (remoteData && remoteData.className) || null;
      const joinCode = (localClass && localClass.joinCode) || (remoteData && remoteData.joinCode) || null;

      const hasProg = guard
        ? (guard.hasDhihniusProgress(remoteData) || guard.hasDhihniusProgress({ profile: mergedProfile, smartCoach: mergedSc }))
        : Boolean(mergedProfile && Number(mergedProfile.coins || 0) > 0);
      if (hasProg) cloudKnownHasProgress[uid] = true;

      const ts = getTimestampHelpers();
      const expiry = guard
        ? guard.computeCloudAccountExpiry({ profile: mergedProfile, smartCoach: mergedSc }, hasProg, ts.TimestampClass, ts.serverTimestampFn)
        : { accountStatus: hasProg ? 'active' : 'empty', ttlDays: hasProg ? 90 : 30, lastActiveAt: new Date(), expiresAt: new Date(), expiresAtMs: Date.now() + 30 * 86400000 };

      const metaObj = {
        accountStatus: expiry.accountStatus,
        expiresAtMs: expiry.expiresAtMs,
        ttlDays: expiry.ttlDays
      };

      const writePayload = {
        uid: uid,
        email: (user && user.email) || null,
        role: effectiveRole,
        displayName: finalName,
        profile: mergedProfile,
        smartCoach: mergedSc,
        accountType: 'cloud',
        accountStatus: expiry.accountStatus,
        lastActiveAt: expiry.lastActiveAt,
        expiresAt: expiry.expiresAt,
        expiresAtMs: expiry.expiresAtMs,
        migratedAt: Date.now(),
        updatedAt: Date.now()
      };
      if (classId) {
        writePayload.classId = classId;
        writePayload.className = className || classId;
        writePayload.joinCode = joinCode || '';
      }

      return docRef.set(writePayload, { merge: true }).then(function () {
        if (profileSnapshot && profileSnapshot.id) {
          markLocalProfileAsCloud(profileSnapshot.id, uid, user ? user.email : null);
        }
        if (classId && !localClass) {
          try { localStorage.setItem(getScopedKey('joined_class', 'cloud', uid), JSON.stringify({ classId: classId, className: className || classId, joinCode: joinCode || '' })); } catch (e) {}
        }
        return {
          name: finalName,
          role: effectiveRole,
          metaObj: metaObj,
          profileId: (mergedProfile && mergedProfile.id) || (profileSnapshot && profileSnapshot.id) || null
        };
      });
    });
  }

  function resolveUserRole(uid, fallbackName, pageLabel, selectedRoleLabel) {
    const db = ensureFirestore();
    const page = pageLabel || (global.location && global.location.pathname ? global.location.pathname.split('/').pop() : 'unknown');
    if (!db || !uid) {
      const errMsg = tr('role_verify_error');
      console.log('[ROLE GUARD]', { page: page, uid: uid, selectedRole: selectedRoleLabel || null, firestoreRole: null, ownsClasses: false, action: 'ERROR_NO_FIRESTORE' });
      return Promise.resolve({ ok: false, exists: false, role: null, name: fallbackName || '', ownsClasses: false, error: errMsg });
    }

    const primaryRef = db.collection('dhihnius_users').doc(uid);
    const legacyRef = db.collection('users').doc(uid);

    return primaryRef.get()
      .then(function (snap) {
        if (snap && snap.exists) return { snap: snap, source: 'dhihnius_users' };
        // Also inspect legacy `users/{uid}` if primary doc doesn't exist
        return legacyRef.get()
          .then(function (lsnap) { return { snap: (lsnap && lsnap.exists) ? lsnap : snap, source: (lsnap && lsnap.exists) ? 'users' : 'dhihnius_users' }; })
          .catch(function () { return { snap: snap, source: 'dhihnius_users' }; });
      })
      .then(function (res) {
        const snap = res.snap;
        let exists = false;
        let role = null;
        let name = fallbackName || '';
        if (snap && snap.exists) {
          exists = true;
          const d = snap.data() || {};
          const topRole = (d.role === 'teacher' || d.role === 'student' || d.role === 'parent') ? d.role : null;
          const nestedRole = (d.profile && (d.profile.role === 'teacher' || d.profile.role === 'student' || d.profile.role === 'parent')) ? d.profile.role : null;
          role = topRole || nestedRole || null;
          name = d.name || d.displayName || (d.profile && d.profile.name) || name;
        }

        if (role) {
          try { localStorage.setItem(ACTIVE_ROLE_KEY, role); } catch (e) {}
          console.log('[ROLE GUARD]', { page: page, uid: uid, selectedRole: selectedRoleLabel || null, firestoreRole: role, source: res.source, ownsClasses: false, action: 'RESOLVED_FROM_DOC' });
          return { ok: true, exists: exists, role: role, name: name, ownsClasses: false };
        }

        // Missing/empty role -> check if user owns any class (`teacherUid` or `teacherId`)
        return db.collection('classes').where('teacherUid', '==', uid).limit(1).get()
          .then(function (cSnap) {
            if (cSnap && !cSnap.empty) return true;
            return db.collection('classes').where('teacherId', '==', uid).limit(1).get()
              .then(function (cSnap2) { return Boolean(cSnap2 && !cSnap2.empty); });
          })
          .then(function (ownsClasses) {
            if (ownsClasses) {
              // Persist discovered teacher role safely with { merge: true }
              primaryRef.set({ role: 'teacher', updatedAt: Date.now() }, { merge: true }).catch(function () {});
              try { localStorage.setItem(ACTIVE_ROLE_KEY, 'teacher'); } catch (e) {}
              console.log('[ROLE GUARD]', { page: page, uid: uid, selectedRole: selectedRoleLabel || null, firestoreRole: null, ownsClasses: true, action: 'RESOLVED_TEACHER_VIA_CLASSES' });
              return { ok: true, exists: exists, role: 'teacher', name: name, ownsClasses: true };
            }
            console.log('[ROLE GUARD]', { page: page, uid: uid, selectedRole: selectedRoleLabel || null, firestoreRole: null, ownsClasses: false, action: exists ? 'NO_ROLE_EXISTING_DOC' : 'NEW_ACCOUNT_DOC' });
            return { ok: true, exists: exists, role: null, name: name, ownsClasses: false };
          });
      })
      .catch(function (err) {
        console.log('[ROLE GUARD]', { page: page, uid: uid, selectedRole: selectedRoleLabel || null, firestoreRole: null, ownsClasses: false, action: 'FIRESTORE_ERROR', error: (err && (err.code || err.message)) || String(err) });
        return { ok: false, exists: false, role: null, name: fallbackName || '', ownsClasses: false, error: (err && err.message) || tr('role_verify_error') };
      });
  }

  function showGuardOverlayError(message) {
    const loader = document.getElementById('role-guard-loader');
    if (loader) {
      loader.innerHTML =
        '<div style="max-width:420px;text-align:center;padding:24px;border-radius:20px;background:#1e293b;border:1.5px solid rgba(248,113,113,0.5);color:#fff;">' +
          '<div style="font-size:2.4rem;margin-bottom:8px;">⚠️</div>' +
          '<p style="font-weight:800;line-height:1.6;margin-bottom:16px;">' + String(message || tr('role_verify_error')) + '</p>' +
          '<button type="button" id="btn-guard-back-home" style="padding:10px 18px;border-radius:12px;border:none;background:#2563eb;color:#fff;font-weight:900;cursor:pointer;">' + tr('nav_back_entry') + '</button>' +
        '</div>';
      const backBtn = document.getElementById('btn-guard-back-home');
      if (backBtn) backBtn.addEventListener('click', function () { logoutToEntry(); });
    }
  }

  function revealGuardedPage() {
    document.documentElement.classList.remove('role-guard-pending');
    const loader = document.getElementById('role-guard-loader');
    if (loader) loader.remove();
  }

  /**
   * Hard Blocking Page-Load Guard for game.html ('student') and teacher.html ('teacher').
   * Keeps page hidden until Firebase auth + Firestore role check explicitly succeeds!
   */
  function enforcePageRoleGuard(expectedRole, onVerified) {
    const page = expectedRole === 'teacher' ? 'teacher.html' : (expectedRole === 'parent' ? 'parent.html' : 'game.html');
    const sess = getSession();
    if (!sess) {
      console.log('[ROLE GUARD]', { page: page, uid: null, selectedRole: expectedRole, firestoreRole: null, ownsClasses: false, action: 'REDIRECT_NO_SESSION' });
      global.location.replace('index.html');
      return;
    }

    // Classroom competition launched from Teacher Space runs inside game.html
    if (expectedRole === 'student' && sess.mode === 'classroom') {
      console.log('[ROLE GUARD]', { page: page, uid: sess.uid || null, selectedRole: 'classroom', firestoreRole: sess.role, ownsClasses: false, action: 'ALLOW_CLASSROOM_MODE' });
      revealGuardedPage();
      if (typeof onVerified === 'function') onVerified(sess);
      return;
    }

    // Block local (non-Firebase) profiles from entering teacher.html or parent.html!
    if ((expectedRole === 'teacher' || expectedRole === 'parent') && sess.mode !== 'solo-cloud') {
      console.log('[ROLE GUARD]', { page: page, uid: null, selectedRole: expectedRole, firestoreRole: 'local', ownsClasses: false, action: 'BLOCK_LOCAL_PORTAL' });
      clearSession();
      global.location.replace('index.html');
      return;
    }

    // Local student on game.html
    if (expectedRole === 'student' && sess.mode !== 'solo-cloud') {
      if (sess.role === 'teacher') {
        global.location.replace('teacher.html');
        return;
      }
      if (sess.role === 'parent') {
        global.location.replace('parent.html');
        return;
      }
      revealGuardedPage();
      if (typeof onVerified === 'function') onVerified(sess);
      return;
    }

    // Cloud account: strictly wait for Firebase onAuthStateChanged + authoritative Firestore resolveUserRole(uid)!
    if (!ensureFirebaseApp() || !global.firebase.auth) {
      showGuardOverlayError(tr('role_verify_error'));
      return;
    }

    let handled = false;
    global.firebase.auth().onAuthStateChanged(function (user) {
      if (handled) return;
      handled = true;
      if (!user) {
        console.log('[ROLE GUARD]', { page: page, uid: null, selectedRole: expectedRole, firestoreRole: null, ownsClasses: false, action: 'REDIRECT_NO_AUTH_USER' });
        clearSession();
        global.location.replace('index.html');
        return;
      }
      resolveUserRole(user.uid, sess.displayName || user.displayName || '', page, expectedRole).then(function (ident) {
        if (!ident.ok || !ident.role) {
          showGuardOverlayError(tr('role_verify_error'));
          return;
        }
        const actualRole = ident.role;
        try {
          localStorage.setItem(ACTIVE_ROLE_KEY, actualRole);
          const cur = getSession();
          if (cur) {
            cur.role = actualRole;
            if (ident.name) cur.displayName = ident.name;
            localStorage.setItem(SESSION_KEY, JSON.stringify(cur));
          }
        } catch (e) {}

        if (actualRole !== expectedRole) {
          console.log('[ROLE GUARD]', { page: page, uid: user.uid, selectedRole: expectedRole, firestoreRole: actualRole, ownsClasses: ident.ownsClasses, action: 'BOUNCE_TO_' + actualRole.toUpperCase() });
          if (actualRole === 'teacher') global.location.replace('teacher.html');
          else if (actualRole === 'parent') global.location.replace('parent.html');
          else global.location.replace('game.html');
          return;
        }
        console.log('[ROLE GUARD]', { page: page, uid: user.uid, selectedRole: expectedRole, firestoreRole: actualRole, ownsClasses: ident.ownsClasses, action: 'ALLOW' });
        revealGuardedPage();
        if (typeof onVerified === 'function') onVerified(getSession());
      });
    });
  }

  function finalizeCloudSessionFromCred(cred, chosenRole) {
    const user = cred.user;
    const uid = user ? user.uid : null;
    const fallbackName = (user && (user.displayName || (user.email ? user.email.split('@')[0] : ''))) || 'Cloud Player';

    // Strict Blocking Server-First Role Check BEFORE creating any session or redirecting!
    // ZERO implicit Local -> Cloud auto-merge: Cloud accounts ALWAYS isolate from Local storage!
    return resolveUserRole(uid, fallbackName, 'index.html', chosenRole).then(function (ident) {
      if (!ident.ok) {
        return signOutFirebaseSilent().then(function () {
          clearSession({ clearCloudCache: true });
          return { verifyError: true, message: tr('role_verify_error') };
        });
      }

      if (ident.role && ident.role !== chosenRole) {
        console.log('[ROLE GUARD]', { page: 'index.html', uid: uid, selectedRole: chosenRole, firestoreRole: ident.role, ownsClasses: ident.ownsClasses, action: 'SIGN_OUT_ROLE_MISMATCH' });
        // Immediately sign out & clear active role so mismatched user CANNOT navigate manually!
        return signOutFirebaseSilent().then(function () {
          clearSession({ clearCloudCache: true });
          return {
            roleMismatch: true,
            actualRole: ident.role,
            attemptedRole: chosenRole,
            name: ident.name,
            user: null,
            email: user ? user.email : null,
            uid: uid
          };
        });
      }

      // Brand-new account (!ident.exists) -> persist chosen role cleanly (NEVER overwrite an existing role!)
      const saveNewRolePromise = (!ident.exists && uid)
        ? (function () {
            const db = ensureFirestore();
            if (!db) return Promise.resolve();
            return db.collection('dhihnius_users').doc(uid).set({
              uid: uid,
              email: user ? user.email : null,
              role: chosenRole,
              name: ident.name,
              displayName: ident.name,
              createdAt: Date.now(),
              updatedAt: Date.now()
            }, { merge: true }).catch(function () {});
          })()
        : Promise.resolve();

      return saveNewRolePromise.then(function () {
        const finalRole = ident.role || chosenRole;
        saveSession({ mode: 'solo-cloud', role: finalRole, displayName: ident.name, email: user ? user.email : null, uid: uid });
        console.log('[ROLE GUARD]', { page: 'index.html', uid: uid, selectedRole: chosenRole, firestoreRole: ident.role, ownsClasses: ident.ownsClasses, action: 'LOGIN_ALLOWED_' + finalRole.toUpperCase() });
        return { user: user, upgraded: false, name: ident.name, role: finalRole };
      });
    });
  }

  function signOutFirebaseSilent() {
    try {
      if (ensureFirebaseApp() && global.firebase.auth) {
        return global.firebase.auth().signOut().catch(function () {});
      }
    } catch (e) {}
    return Promise.resolve();
  }

  function cloudGoogleSignIn(role) {
    const chosenRole = normalizeRole(role);
    if (!ensureFirebaseApp()) {
      return Promise.resolve({ ok: false, reason: 'not-configured', message: tr('cloud_not_configured') });
    }
    const provider = new global.firebase.auth.GoogleAuthProvider();
    return global.firebase.auth().signInWithPopup(provider)
      .then(function (cred) {
        return finalizeCloudSessionFromCred(cred, chosenRole).then(function (res) {
          if (res.verifyError) {
            return { ok: false, reason: 'verify-error', message: res.message };
          }
          if (res.roleMismatch) {
            return {
              ok: false,
              reason: 'role-mismatch',
              actualRole: res.actualRole,
              attemptedRole: res.attemptedRole,
              displayName: res.name,
              email: res.email,
              uid: res.uid,
              message: tr(res.actualRole === 'teacher' ? 'role_mismatch_is_teacher' : 'role_mismatch_is_student')
            };
          }
          return { ok: true, user: res.user, role: res.role, upgraded: false, message: tr('cloud_login_ok') };
        });
      })
      .catch(function (err) {
        return { ok: false, reason: 'firebase-error', message: (err && err.message) || tr('cloud_login_err') };
      });
  }

  function cloudEmailAuth(action, email, password, role) {
    const chosenRole = normalizeRole(role);
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    if (!cleanEmail || cleanPass.length < 6) {
      return Promise.resolve({ ok: false, reason: 'invalid-input', message: tr('cloud_empty_fields') });
    }
    if (!ensureFirebaseApp()) {
      return Promise.resolve({ ok: false, reason: 'not-configured', message: tr('cloud_not_configured') });
    }
    const auth = global.firebase.auth();
    const op = action === 'register'
      ? auth.createUserWithEmailAndPassword(cleanEmail, cleanPass)
      : auth.signInWithEmailAndPassword(cleanEmail, cleanPass);

    return op
      .then(function (cred) {
        return finalizeCloudSessionFromCred(cred, chosenRole).then(function (res) {
          if (res.verifyError) {
            return { ok: false, reason: 'verify-error', message: res.message };
          }
          if (res.roleMismatch) {
            return {
              ok: false,
              reason: 'role-mismatch',
              actualRole: res.actualRole,
              attemptedRole: res.attemptedRole,
              displayName: res.name,
              email: res.email,
              uid: res.uid,
              message: tr(res.actualRole === 'teacher' ? 'role_mismatch_is_teacher' : 'role_mismatch_is_student')
            };
          }
          const msgKey = action === 'register' ? 'cloud_signup_ok' : 'cloud_login_ok';
          return { ok: true, user: res.user, role: res.role, upgraded: false, message: tr(msgKey) };
        });
      })
      .catch(function (err) {
        return { ok: false, reason: 'firebase-error', message: (err && err.message) || tr('cloud_login_err') };
      });
  }

  function ensureFirestore() {
    if (!ensureFirebaseApp()) return null;
    try {
      return typeof global.firebase.firestore === 'function' ? global.firebase.firestore() : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------------- Safe Firestore TTL & Hydration (5 Golden Rules) ---------------- */
  function getTimestampHelpers() {
    const fs = global.firebase && global.firebase.firestore;
    const TimestampClass = fs && fs.Timestamp ? fs.Timestamp : null;
    const serverTimestampFn = fs && fs.FieldValue && typeof fs.FieldValue.serverTimestamp === 'function'
      ? function () { return fs.FieldValue.serverTimestamp(); }
      : function () { return new Date(); };
    return { TimestampClass: TimestampClass, serverTimestampFn: serverTimestampFn };
  }

  function loadCloudProfile(uid) {
    const db = ensureFirestore();
    if (!db || !uid) return Promise.resolve({ ok: false, exists: false, data: null });
    const guard = getTTLGuard();
    return db.collection('dhihnius_users').doc(uid).get()
      .then(function (snap) {
        if (!snap || !snap.exists) {
          return { ok: true, exists: false, data: null };
        }
        const data = snap.data() || {};
        const hasProg = guard ? guard.hasDhihniusProgress(data) : Boolean(data.accountStatus === 'active');
        if (hasProg) cloudKnownHasProgress[uid] = true;
        cloudAccountMeta[uid] = {
          accountStatus: (hasProg || data.accountStatus === 'active') ? 'active' : 'empty',
          expiresAtMs: guard ? guard.extractExpiryMs(data.expiresAt || data.expiresAtMs) : (data.expiresAtMs || null),
          ttlDays: (hasProg || data.accountStatus === 'active') ? 90 : 30
        };
        return { ok: true, exists: true, data: data, hasProgress: hasProg };
      })
      .catch(function (err) {
        console.warn('[CloudTTL] Failed initial getDoc (gate kept CLOSED):', err);
        return { ok: false, exists: false, data: null };
      });
  }

  /**
   * Golden Rule 2: Metadata-only Heartbeat!
   * - Existing docs: strictly updateDoc({ lastActiveAt, accountStatus, expiresAt, expiresAtMs })
   * - Brand-new docs (!snap.exists confirmed): single setDoc(..., { merge: true })
   */
  function touchCloudAccountHeartbeat(uid, existingDocData, opts) {
    const db = ensureFirestore();
    const guard = getTTLGuard();
    if (!db || !uid || !guard) return Promise.resolve(false);

    const force = Boolean(opts && opts.force);
    const isNewDoc = Boolean(opts && opts.isNewDoc);
    const nowMs = Date.now();
    const hbKey = 'dhihnius_hb_' + uid;
    let lastHb = cloudLastHeartbeatAt[uid] || 0;
    try {
      const savedHb = Number(sessionStorage.getItem(hbKey) || 0);
      if (savedHb > lastHb) lastHb = savedHb;
    } catch (e) {}
    if (!force && !isNewDoc && lastHb && (nowMs - lastHb) < HEARTBEAT_THROTTLE_MS) {
      return Promise.resolve(false);
    }

    const ts = getTimestampHelpers();
    const docRef = db.collection('dhihnius_users').doc(uid);
    const knownActive = Boolean(cloudKnownHasProgress[uid]);
    const expiry = guard.computeCloudAccountExpiry(existingDocData || null, knownActive, ts.TimestampClass, ts.serverTimestampFn);

    const metaFields = {
      accountStatus: expiry.accountStatus,
      lastActiveAt: expiry.lastActiveAt,
      expiresAt: expiry.expiresAt,
      expiresAtMs: expiry.expiresAtMs
    };

    cloudAccountMeta[uid] = {
      accountStatus: expiry.accountStatus,
      expiresAtMs: expiry.expiresAtMs,
      ttlDays: expiry.ttlDays
    };
    cloudLastHeartbeatAt[uid] = nowMs;
    try { sessionStorage.setItem(hbKey, String(nowMs)); } catch (e) {}

    if (isNewDoc) {
      const sess = getSession() || {};
      const initPayload = Object.assign({
        uid: uid,
        email: sess.email || null,
        role: sess.role || 'student',
        displayName: sess.displayName || '',
        createdAt: Date.now()
      }, metaFields);
      return docRef.set(initPayload, { merge: true })
        .then(function () { return true; })
        .catch(function () { return false; });
    }

    // Existing doc: STRICT update() — physically cannot touch profile/stats/gameData!
    return docRef.update(metaFields)
      .then(function () { return true; })
      .catch(function () { return false; });
  }

  let syncDebounceTimer = null;
  function syncCloudProfile(profileSnapshot, smartCoachData, immediate) {
    const sess = getSession();
    if (!sess || sess.mode !== 'solo-cloud' || !sess.uid || !hasActiveFirebaseUser()) {
      return Promise.resolve({ blocked: true, reason: 'NO_CLOUD_SESSION' });
    }
    const uid = sess.uid;

    // Golden Rule 1: Hard Load Gate
    if (cloudProfileLoadedUid !== uid) {
      console.info('[CloudTTL] Blocked premature save before initial cloud hydration.');
      return Promise.resolve({ blocked: true, reason: 'LOAD_GATE_CLOSED' });
    }

    const db = ensureFirestore();
    const guard = getTTLGuard();
    if (!db) return Promise.resolve({ blocked: true, reason: 'NO_FIRESTORE' });

    const doWrite = function () {
      // Golden Rule 4: Anti-Downgrade & Anti-Empty-Overwrite Guard
      const candidateObj = { profile: profileSnapshot || null, smartCoach: smartCoachData || null };
      const payloadHasProgress = guard ? guard.hasDhihniusProgress(candidateObj) : Boolean(profileSnapshot && Number(profileSnapshot.coins || 0) > 0);
      if (cloudKnownHasProgress[uid] === true && !payloadHasProgress) {
        console.warn('[CloudTTL] BLOCKED empty overwrite on an account with known progress!', uid);
        return Promise.resolve({ blocked: true, reason: 'NO_DOWNGRADE_PROTECTION' });
      }
      if (payloadHasProgress) cloudKnownHasProgress[uid] = true;

      const ts = getTimestampHelpers();
      const expiry = guard
        ? guard.computeCloudAccountExpiry(candidateObj, cloudKnownHasProgress[uid], ts.TimestampClass, ts.serverTimestampFn)
        : { accountStatus: payloadHasProgress ? 'active' : 'empty', ttlDays: payloadHasProgress ? 90 : 30, lastActiveAt: new Date(), expiresAt: new Date(), expiresAtMs: Date.now() + 30 * 86400000 };

      cloudAccountMeta[uid] = {
        accountStatus: expiry.accountStatus,
        expiresAtMs: expiry.expiresAtMs,
        ttlDays: expiry.ttlDays
      };
      cloudLastHeartbeatAt[uid] = Date.now();

      const payload = {
        uid: uid,
        email: sess.email || null,
        role: sess.role || (profileSnapshot && profileSnapshot.role) || 'student',
        displayName: sess.displayName || (profileSnapshot && profileSnapshot.name) || '',
        profile: profileSnapshot || null,
        smartCoach: smartCoachData || null,
        accountStatus: expiry.accountStatus,
        lastActiveAt: expiry.lastActiveAt,
        expiresAt: expiry.expiresAt,
        expiresAtMs: expiry.expiresAtMs,
        updatedAt: Date.now()
      };
      return db.collection('dhihnius_users').doc(uid).set(payload, { merge: true })
        .then(function () { return { ok: true, accountStatus: expiry.accountStatus, expiresAtMs: expiry.expiresAtMs }; })
        .catch(function () { return { ok: false }; });
    };

    if (immediate) return doWrite();
    clearTimeout(syncDebounceTimer);
    return new Promise(function (resolve) {
      syncDebounceTimer = setTimeout(function () {
        doWrite().then(resolve);
      }, 900);
    });
  }

  function upgradeLocalToCloud(profileSnapshot, smartCoachData, email, password) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    if (!cleanEmail || cleanPass.length < 6) {
      return Promise.resolve({ ok: false, reason: 'invalid-input', message: tr('cloud_empty_fields') });
    }
    if (!ensureFirebaseApp()) {
      return Promise.resolve({ ok: false, reason: 'not-configured', message: tr('upgrade_not_ready') });
    }
    const auth = global.firebase.auth();
    return auth.createUserWithEmailAndPassword(cleanEmail, cleanPass)
      .catch(function (err) {
        if (err && err.code === 'auth/email-already-in-use') {
          return auth.signInWithEmailAndPassword(cleanEmail, cleanPass);
        }
        throw err;
      })
      .then(function (cred) {
        const user = cred.user;
        const uid = user ? user.uid : null;
        return migrateLocalToRemoteDoc(user, profileSnapshot, smartCoachData, (profileSnapshot && profileSnapshot.role) || 'student')
          .then(function (info) {
            saveSession({
              mode: 'solo-cloud',
              role: info.role,
              profileId: info.profileId,
              displayName: info.name,
              email: (user && user.email) || cleanEmail,
              uid: uid
            });
            if (uid) markCloudProfileLoaded(uid, info.metaObj && info.metaObj.accountStatus === 'active', info.metaObj);
            return { ok: true, user: user, message: tr('upgrade_success') };
          });
      })
      .catch(function (err) {
        return { ok: false, reason: 'firebase-error', message: (err && err.message) || tr('cloud_login_err') };
      });
  }

  function upgradeLocalWithGoogle(profileSnapshot, smartCoachData) {
    if (!ensureFirebaseApp()) {
      return Promise.resolve({ ok: false, reason: 'not-configured', message: tr('upgrade_not_ready') });
    }
    const provider = new global.firebase.auth.GoogleAuthProvider();
    return global.firebase.auth().signInWithPopup(provider)
      .then(function (cred) {
        const user = cred.user;
        const uid = user ? user.uid : null;
        return migrateLocalToRemoteDoc(user, profileSnapshot, smartCoachData, (profileSnapshot && profileSnapshot.role) || 'student')
          .then(function (info) {
            saveSession({
              mode: 'solo-cloud',
              role: info.role,
              profileId: info.profileId,
              displayName: info.name,
              email: user ? user.email : null,
              uid: uid
            });
            if (uid) markCloudProfileLoaded(uid, info.metaObj && info.metaObj.accountStatus === 'active', info.metaObj);
            return { ok: true, user: user, message: tr('upgrade_success') };
          });
      })
      .catch(function (err) {
        return { ok: false, reason: 'firebase-error', message: (err && err.message) || tr('cloud_login_err') };
      });
  }

  function resolveSavedCloudName(uid, fallbackName) {
    const db = ensureFirestore();
    if (!db || !uid) return Promise.resolve(fallbackName);
    return db.collection('dhihnius_users').doc(uid).get()
      .then(function (snap) {
        if (snap && snap.exists) {
          const d = snap.data() || {};
          return d.name || d.displayName || (d.profile && d.profile.name) || fallbackName;
        }
        return fallbackName;
      })
      .catch(function () { return fallbackName; });
  }

  function updateDisplayName(profileId, newName) {
    const clean = String(newName || '').trim();
    if (!clean) return { ok: false, reason: 'empty' };
    try {
      const sess = getSession();
      if (sess && sess.mode === 'solo-cloud') {
        const stCloud = readActiveScopedState();
        if (stCloud && Array.isArray(stCloud.profiles)) {
          const targetC = profileId
            ? stCloud.profiles.find(function (p) { return p.id === profileId; })
            : stCloud.profiles.find(function (p) { return p.id === stCloud.activeProfileId; });
          if (targetC) {
            targetC.name = clean;
            writeActiveScopedState(stCloud);
          }
        }
        sess.displayName = clean;
        localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
        if (hasActiveFirebaseUser()) {
          const user = global.firebase.auth().currentUser;
          if (user && typeof user.updateProfile === 'function') {
            user.updateProfile({ displayName: clean }).catch(function () {});
          }
          const db = ensureFirestore();
          if (db && sess.uid && cloudProfileLoadedUid === sess.uid) {
            db.collection('dhihnius_users').doc(sess.uid).set({ name: clean, displayName: clean, updatedAt: Date.now() }, { merge: true }).catch(function () {});
          }
        }
        return { ok: true, name: clean };
      }

      // Strictly Local session: update ONLY dhihnius_local_state_v2
      const st = ensureStateContainer();
      const target = profileId ? st.profiles.find(function (p) { return p.id === profileId; }) : st.profiles.find(function (p) { return p.id === st.activeProfileId; });
      if (target) {
        target.name = clean;
        writeAppState(st);
      }
      if (sess) {
        sess.displayName = clean;
        localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      }
      return { ok: true, name: clean };
    } catch (e) {
      return { ok: false };
    }
  }

  function deleteAccountData(profileId) {
    try {
      const sess = getSession();
      const uid = sess && sess.mode === 'solo-cloud' ? sess.uid : null;
      if (uid && hasActiveFirebaseUser()) {
        const db = ensureFirestore();
        if (db) db.collection('dhihnius_users').doc(uid).delete().catch(function () {});
        global.firebase.auth().currentUser.delete().catch(function () {});
      }
      if (!uid) {
        const st = ensureStateContainer();
        st.profiles = st.profiles.filter(function (p) { return p.id !== profileId; });
        st.activeProfileId = st.profiles[0] ? st.profiles[0].id : null;
        writeAppState(st);
        if (profileId) {
          localStorage.removeItem(getScopedKey('smart_coach_' + profileId, 'local', null));
        }
      }
      clearSession({ clearCloudCache: true });
      return { ok: true };
    } catch (e) {
      return { ok: false };
    }
  }

  /* ---------------- Firebase Error Mapping (7 Languages) ---------------- */
  function mapAuthError(err) {
    const code = (err && err.code) || '';
    const map = {
      'auth/invalid-credential': 'fb_err_invalid_credential',
      'auth/wrong-password': 'fb_err_wrong_password',
      'auth/weak-password': 'fb_err_weak_password',
      'auth/too-many-requests': 'fb_err_too_many_requests',
      'auth/requires-recent-login': 'fb_err_requires_recent_login',
      'auth/email-already-in-use': 'fb_err_email_in_use',
      'auth/user-not-found': 'fb_err_user_not_found',
      'auth/network-request-failed': 'fb_err_network'
    };
    return map[code] ? tr(map[code]) : ((err && err.message) || tr('cloud_login_err'));
  }

  function isGoogleOnlyUser() {
    if (!ensureFirebaseApp() || !global.firebase.auth) return false;
    const u = global.firebase.auth().currentUser;
    if (!u || !Array.isArray(u.providerData)) return false;
    const hasPwd = u.providerData.some(function (p) { return p && p.providerId === 'password'; });
    const hasGoogle = u.providerData.some(function (p) { return p && p.providerId === 'google.com'; });
    return hasGoogle && !hasPwd;
  }

  function changeCloudPassword(currentPwd, newPwd) {
    if (!ensureFirebaseApp() || !global.firebase.auth) {
      return Promise.resolve({ ok: false, message: tr('cloud_not_configured') });
    }
    const user = global.firebase.auth().currentUser;
    if (!user || !user.email) {
      return Promise.resolve({ ok: false, message: tr('fb_err_requires_recent_login') });
    }
    if (isGoogleOnlyUser()) {
      return Promise.resolve({ ok: false, reason: 'google-only', message: tr('chg_pwd_google_note') });
    }
    if (!newPwd || newPwd.length < 6) {
      return Promise.resolve({ ok: false, message: tr('fb_err_weak_password') });
    }
    const cred = global.firebase.auth.EmailAuthProvider.credential(user.email, String(currentPwd || ''));
    return user.reauthenticateWithCredential(cred)
      .then(function () { return user.updatePassword(String(newPwd)); })
      .then(function () { return { ok: true, message: tr('chg_pwd_ok') }; })
      .catch(function (err) { return { ok: false, code: err && err.code, message: mapAuthError(err) }; });
  }

  function sendPasswordReset(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || clean.indexOf('@') === -1) {
      return Promise.resolve({ ok: false, message: tr('forgot_pwd_need_email') });
    }
    if (!ensureFirebaseApp() || !global.firebase.auth) {
      return Promise.resolve({ ok: false, message: tr('cloud_not_configured') });
    }
    return global.firebase.auth().sendPasswordResetEmail(clean)
      .then(function () { return { ok: true, message: tr('forgot_pwd_sent') }; })
      .catch(function (err) { return { ok: false, message: mapAuthError(err) }; });
  }

  /* ---------------- Cascading Account Deletion (Zero Orphaned Records!) ---------------- */
  async function reauthenticateForDeletion(user, currentPassword) {
    if (!user) return false;
    if (isGoogleOnlyUser()) {
      const provider = new global.firebase.auth.GoogleAuthProvider();
      await user.reauthenticateWithPopup(provider);
      return true;
    }
    if (!currentPassword) {
      const e = new Error('requires-recent-login');
      e.code = 'auth/requires-recent-login';
      throw e;
    }
    const cred = global.firebase.auth.EmailAuthProvider.credential(user.email, String(currentPassword));
    await user.reauthenticateWithCredential(cred);
    return true;
  }

  async function deleteCurrentUserAccount(reauthPassword, localProfileId) {
    const sess = getSession() || {};
    if (sess.mode !== 'solo-cloud') {
      return deleteAccountData(localProfileId || sess.profileId);
    }
    if (!ensureFirebaseApp() || !global.firebase.auth) {
      return { ok: false, message: tr('cloud_not_configured') };
    }
    const user = global.firebase.auth().currentUser;
    const db = ensureFirestore();
    if (!user || !db) {
      return { ok: false, message: tr('fb_err_requires_recent_login') };
    }

    // Step 1: Re-authenticate FIRST if password supplied or Google-only — BEFORE deleting any Firestore docs!
    if (reauthPassword || isGoogleOnlyUser()) {
      try {
        await reauthenticateForDeletion(user, reauthPassword);
      } catch (err) {
        return { ok: false, code: err && err.code, message: mapAuthError(err) };
      }
    } else if (user.metadata && user.metadata.lastSignInTime) {
      const ageMs = Date.now() - Date.parse(user.metadata.lastSignInTime);
      if (ageMs > 4.5 * 60 * 1000) {
        return { ok: false, code: 'auth/requires-recent-login', message: tr('fb_err_requires_recent_login') };
      }
    }

    const uid = user.uid;
    const emailLower = (user.email || '').trim().toLowerCase();
    const role = sess.role || 'student';
    const FV = global.firebase.firestore.FieldValue;

    try {
      const userDocRef = db.collection('dhihnius_users').doc(uid);
      const userSnap = await userDocRef.get().catch(function () { return null; });
      const userData = (userSnap && userSnap.exists) ? (userSnap.data() || {}) : {};

      if (role === 'student') {
        // 1a) Remove from joined class roster (stored classId + scan classes if needed)
        const jc = readJoinedClassLocal();
        const classIds = {};
        if (jc && jc.classId) classIds[jc.classId] = true;
        if (userData.classId) classIds[userData.classId] = true;
        for (const cid of Object.keys(classIds)) {
          await db.collection('classes').doc(cid).collection('roster').doc(uid).delete().catch(function () {});
        }
        // 1b) Delete parent_requests referencing this student
        const reqsByUid = await db.collection('parent_requests').where('childUid', '==', uid).get().catch(function () { return null; });
        if (reqsByUid) {
          for (const d of reqsByUid.docs) await d.ref.delete().catch(function () {});
        }
        if (emailLower) {
          const reqsByEmail = await db.collection('parent_requests').where('childEmail', '==', emailLower).get().catch(function () { return null; });
          if (reqsByEmail) {
            for (const d of reqsByEmail.docs) await d.ref.delete().catch(function () {});
          }
        }
        // 1c) Remove uid from linked parents' children arrays
        const parents = Array.isArray(userData.parents) ? userData.parents : [];
        for (const pUid of parents) {
          await db.collection('dhihnius_users').doc(pUid).set({ children: FV.arrayRemove(uid), updatedAt: Date.now() }, { merge: true }).catch(function () {});
        }
      } else if (role === 'teacher') {
        // 2a) Delete all classes owned by teacherUid / teacherId (+ rosters & classCodes)
        const c1 = await db.collection('classes').where('teacherUid', '==', uid).get().catch(function () { return null; });
        const c2 = await db.collection('classes').where('teacherId', '==', uid).get().catch(function () { return null; });
        const ownedClasses = {};
        [c1, c2].forEach(function (snap) {
          if (snap && snap.docs) snap.docs.forEach(function (d) { ownedClasses[d.id] = d; });
        });
        for (const cid of Object.keys(ownedClasses)) {
          const cDoc = ownedClasses[cid];
          const cd = cDoc.data() || {};
          if (cd.joinCode) await db.collection('classCodes').doc(cd.joinCode).delete().catch(function () {});
          const rSnap = await db.collection('classes').doc(cid).collection('roster').get().catch(function () { return null; });
          if (rSnap && rSnap.docs) {
            for (const rd of rSnap.docs) await rd.ref.delete().catch(function () {});
          }
          await cDoc.ref.delete().catch(function () {});
        }
      } else if (role === 'parent') {
        // 3a) Delete parent_requests where parentUid == uid & remove parentUid from children
        const prSnap = await db.collection('parent_requests').where('parentUid', '==', uid).get().catch(function () { return null; });
        if (prSnap && prSnap.docs) {
          for (const d of prSnap.docs) await d.ref.delete().catch(function () {});
        }
        const kids = Array.isArray(userData.children) ? userData.children : [];
        for (const kUid of kids) {
          await db.collection('dhihnius_users').doc(kUid).set({ parents: FV.arrayRemove(uid), updatedAt: Date.now() }, { merge: true }).catch(function () {});
        }
      }

      // Delete primary & legacy user docs
      await userDocRef.delete().catch(function () {});
      await db.collection('users').doc(uid).delete().catch(function () {});

      // Finally delete Firebase Auth user while request.auth is valid
      await user.delete();

      // Clear ONLY this Cloud UID's cache & session state (do NOT touch unrelated Local profiles!)
      clearCloudCacheForUid(uid);
      localStorage.removeItem(getScopedKey('joined_class', 'cloud', uid));
      clearSession({ clearCloudCache: true });
      try { sessionStorage.clear(); } catch (e) {}
      return { ok: true, redirectUrl: 'index.html?deleted=1' };
    } catch (err) {
      return { ok: false, code: err && err.code, message: mapAuthError(err) };
    }
  }

  /* ---------------- Global Shared Visitor Country Counter (stats/visitors) ---------------- */
  function subscribeVisitorStats(onUpdate) {
    const db = ensureFirestore();
    if (!db || typeof onUpdate !== 'function') return function () {};
    const ref = db.collection('stats').doc('visitors');
    const unsub = ref.onSnapshot(function (snap) {
      if (!snap || !snap.exists) return;
      const data = snap.data() || {};
      const counts = data.countries || {};
      const list = Object.keys(counts).map(function (cc) {
        return { code: cc.toUpperCase(), count: Number(counts[cc] || 0) };
      }).filter(function (x) { return /^[A-Z]{2}$/.test(x.code) && x.count > 0; });
      list.sort(function (a, b) { return b.count - a.count; });
      if (list.length > 0) onUpdate(list);
    }, function () {});
    return unsub;
  }

  function incrementGlobalVisitorCountry(countryCode) {
    const cc = String(countryCode || '').toUpperCase().trim();
    if (!/^[A-Z]{2}$/.test(cc)) return Promise.resolve(false);
    const countedKey = 'dhihnius_visitor_counted_v1';
    try { if (localStorage.getItem(countedKey) === '1') return Promise.resolve(false); } catch (e) {}
    const db = ensureFirestore();
    if (!db) return Promise.resolve(false);
    const FV = global.firebase.firestore.FieldValue;
    const patch = { total: FV.increment(1), updatedAt: Date.now(), countries: {} };
    patch.countries[cc] = FV.increment(1);
    return db.collection('stats').doc('visitors').set(patch, { merge: true })
      .then(function () {
        try { localStorage.setItem(countedKey, '1'); } catch (e) {}
        return true;
      })
      .catch(function () { return false; });
  }

  /* ---------------- Parent <-> Child Linking Helpers ---------------- */
  function sendParentLinkRequest(childEmail) {
    const db = ensureFirestore();
    const sess = getSession();
    const clean = String(childEmail || '').trim().toLowerCase();
    if (!clean || clean.indexOf('@') === -1) return Promise.resolve({ ok: false, message: tr('p_link_invalid_email') });
    if (!db || !sess || sess.mode !== 'solo-cloud' || !sess.uid) return Promise.resolve({ ok: false, message: tr('cloud_not_configured') });
    return db.collection('parent_requests')
      .where('parentUid', '==', sess.uid)
      .where('childEmail', '==', clean)
      .get()
      .then(function (snap) {
        if (snap && !snap.empty && snap.docs.some(function (d) { return (d.data() || {}).status !== 'rejected'; })) {
          return { ok: false, message: tr('p_link_already') };
        }
        return db.collection('parent_requests').add({
          parentUid: sess.uid,
          parentName: sess.displayName || sess.email || 'Parent',
          parentEmail: (sess.email || '').toLowerCase(),
          childEmail: clean,
          childUid: null,
          status: 'pending',
          createdAt: Date.now()
        }).then(function () { return { ok: true, message: tr('p_link_sent_ok') }; });
      })
      .catch(function (err) { return { ok: false, message: mapAuthError(err) }; });
  }

  function respondParentRequest(reqId, parentUid, accept) {
    const db = ensureFirestore();
    const sess = getSession();
    if (!db || !sess || sess.mode !== 'solo-cloud' || !sess.uid || !hasActiveFirebaseUser()) {
      return Promise.resolve({ ok: false });
    }
    const reqRef = db.collection('parent_requests').doc(reqId);
    if (!accept) {
      return reqRef.set({ status: 'rejected', updatedAt: Date.now() }, { merge: true })
        .then(function () { return { ok: true, message: tr('p_req_rejected_ok') }; });
    }
    const FV = global.firebase.firestore.FieldValue;
    return reqRef.get().then(function (reqSnap) {
      const reqData = (reqSnap && reqSnap.exists) ? (reqSnap.data() || {}) : {};
      const parentName = reqData.parentName || reqData.parentEmail || 'Parent';
      return reqRef.set({ status: 'approved', childUid: sess.uid, updatedAt: Date.now() }, { merge: true })
        .then(function () {
          return Promise.all([
            db.collection('dhihnius_users').doc(parentUid).set({ children: FV.arrayUnion(sess.uid), updatedAt: Date.now() }, { merge: true }),
            db.collection('dhihnius_users').doc(sess.uid).set({ parents: FV.arrayUnion(parentUid), updatedAt: Date.now() }, { merge: true })
          ]);
        })
        .then(function () {
          // Sync lightweight parent-link metadata into the student's joined class roster doc!
          return db.collection('dhihnius_users').doc(sess.uid).get().then(function (stuSnap) {
            const stuData = (stuSnap && stuSnap.exists) ? (stuSnap.data() || {}) : {};
            const jc = readJoinedClassLocal('cloud', sess.uid);
            const classId = (jc && jc.classId) || stuData.classId || null;
            const parentsArr = Array.isArray(stuData.parents) ? stuData.parents : [parentUid];
            if (parentsArr.indexOf(parentUid) === -1) parentsArr.push(parentUid);
            if (!classId) return true;
            return db.collection('classes').doc(classId).collection('roster').doc(sess.uid).set({
              hasParent: true,
              parentCount: parentsArr.length,
              primaryParentUid: parentsArr[0] || parentUid,
              primaryParentName: parentName,
              updatedAt: Date.now()
            }, { merge: true }).catch(function () { return true; });
          }).catch(function () { return true; });
        })
        .then(function () { return { ok: true, message: tr('p_req_accepted_ok') }; });
    }).catch(function (err) { return { ok: false, message: mapAuthError(err) }; });
  }

  function sendPraiseBadgeToChild(childUid, messageText) {
    const db = ensureFirestore();
    const sess = getSession();
    if (!db || !sess || sess.mode !== 'solo-cloud' || !sess.uid || !hasActiveFirebaseUser() || !childUid) {
      return Promise.resolve({ ok: false, message: tr('msg_cloud_only') });
    }
    const praiseObj = {
      id: 'pr_' + Date.now(),
      parentUid: sess.uid,
      parentName: sess.displayName || sess.email || 'Parent',
      message: String(messageText || '').trim().slice(0, 140),
      coins: 10,
      claimed: false,
      createdAt: Date.now()
    };
    return db.collection('dhihnius_users').doc(childUid).set({
      pendingPraise: praiseObj,
      updatedAt: Date.now()
    }, { merge: true })
      .then(function () { return { ok: true, message: tr('p_praise_sent') }; })
      .catch(function (err) { return { ok: false, message: mapAuthError(err) }; });
  }

  function claimPendingPraise(coinsAmount) {
    const db = ensureFirestore();
    const sess = getSession();
    if (!db || !sess || sess.mode !== 'solo-cloud' || !sess.uid || !hasActiveFirebaseUser()) {
      return Promise.resolve({ ok: false, message: tr('p_praise_claim_err') });
    }
    const uid = sess.uid;
    const addCoins = Math.max(0, Number(coinsAmount || 10));
    const FV = global.firebase.firestore.FieldValue;
    const userPatch = {
      pendingPraise: null,
      updatedAt: Date.now()
    };
    if (addCoins > 0 && FV && typeof FV.increment === 'function') {
      userPatch.coins = FV.increment(addCoins);
    }
    return db.collection('dhihnius_users').doc(uid).set(userPatch, { merge: true })
      .then(function () {
        // Also clear legacy users/{uid}.pendingPraise if present (ignore errors)
        db.collection('users').doc(uid).update({ pendingPraise: null }).catch(function () {});
        return { ok: true };
      })
      .catch(function (err) {
        console.error('[PRAISE CLAIM] Firestore write failed:', err);
        return { ok: false, message: mapAuthError(err) || tr('p_praise_claim_err') };
      });
  }

  function saveParentChildGoal(childUid, minutes) {
    const db = ensureFirestore();
    const sess = getSession();
    if (!db || !sess || sess.mode !== 'solo-cloud' || !sess.uid || !hasActiveFirebaseUser() || !childUid) {
      return Promise.resolve({ ok: false, message: tr('msg_cloud_only') });
    }
    const cleanMin = [5, 10, 15].indexOf(Number(minutes)) !== -1 ? Number(minutes) : 10;
    const patch = { childGoals: {}, updatedAt: Date.now() };
    patch.childGoals[childUid] = cleanMin;
    return db.collection('dhihnius_users').doc(sess.uid).set(patch, { merge: true })
      .then(function () { return { ok: true, message: tr('p_goal_saved'), minutes: cleanMin }; })
      .catch(function (err) { return { ok: false, message: mapAuthError(err) }; });
  }

  async function unlinkChildFromParent(childUid) {
    const db = ensureFirestore();
    const sess = getSession();
    if (!db || !sess || sess.mode !== 'solo-cloud' || !sess.uid || !hasActiveFirebaseUser() || !childUid) {
      return { ok: false, message: tr('p_unlink_err') };
    }
    const parentUid = sess.uid;
    const FV = global.firebase.firestore.FieldValue;
    try {
      // 1. Remove childUid from parent's children array
      await db.collection('dhihnius_users').doc(parentUid).set({
        children: FV.arrayRemove(childUid),
        updatedAt: Date.now()
      }, { merge: true });

      // 2. Remove parentUid from child's parents array (NEVER deletes child account or progress!)
      const childRef = db.collection('dhihnius_users').doc(childUid);
      const childSnap = await childRef.get().catch(function () { return null; });
      const childData = (childSnap && childSnap.exists) ? (childSnap.data() || {}) : {};
      await childRef.set({
        parents: FV.arrayRemove(parentUid),
        updatedAt: Date.now()
      }, { merge: true });

      // 3. Delete matching parent_requests docs between them
      const reqSnap = await db.collection('parent_requests')
        .where('parentUid', '==', parentUid)
        .get()
        .catch(function () { return null; });
      if (reqSnap && !reqSnap.empty) {
        const childEmailLower = String(childData.email || '').trim().toLowerCase();
        for (const d of reqSnap.docs) {
          const rd = d.data() || {};
          if (rd.childUid === childUid || (childEmailLower && String(rd.childEmail || '').toLowerCase() === childEmailLower)) {
            await d.ref.delete().catch(function () {});
          }
        }
      }

      // 4. Sync lightweight parent-link metadata inside child's joined class roster doc
      const remainingParents = (Array.isArray(childData.parents) ? childData.parents : []).filter(function (p) { return p !== parentUid; });
      const classId = childData.classId || null;
      if (classId) {
        await db.collection('classes').doc(classId).collection('roster').doc(childUid).set({
          hasParent: remainingParents.length > 0,
          parentCount: remainingParents.length,
          primaryParentUid: remainingParents.length > 0 ? remainingParents[0] : null,
          primaryParentName: remainingParents.length > 0 ? (childData.primaryParentName || '') : '',
          updatedAt: Date.now()
        }, { merge: true }).catch(function () {});
      }

      return { ok: true, message: tr('p_unlink_done') };
    } catch (err) {
      console.error('[PARENT UNLINK] error:', err);
      return { ok: false, message: mapAuthError(err) || tr('p_unlink_err') };
    }
  }

  const DhihniusAuth = {
    SESSION_KEY: SESSION_KEY,
    THEME_KEY: THEME_KEY,
    FIREBASE_CONFIG: FIREBASE_CONFIG,
    VALID_THEMES: VALID_THEMES,
    normalizeRole: normalizeRole,
    isUntouchedStarterProfile: isUntouchedStarterProfile,
    isFirebaseConfigured: isFirebaseConfigured,
    getSavedTheme: getSavedTheme,
    saveTheme: saveTheme,
    getLocalProfiles: getLocalProfiles,
    getLocalProfileById: getLocalProfileById,
    setActiveLocalProfile: setActiveLocalProfile,
    createLocalProfile: createLocalProfile,
    setLocalProfilePassword: setLocalProfilePassword,
    removeLocalProfilePassword: removeLocalProfilePassword,
    buildProfileExportPayload: buildProfileExportPayload,
    buildBundleExportPayload: buildBundleExportPayload,
    summarizeProfile: summarizeProfile,
    findConflictingLocalProfile: findConflictingLocalProfile,
    smartMergeProfiles: smartMergeProfiles,
    mergeSmartCoach: mergeSmartCoach,
    importDnsProfiles: importDnsProfiles,
    isCloudGateOpen: isCloudGateOpen,
    resetCloudGate: resetCloudGate,
    markCloudProfileLoaded: markCloudProfileLoaded,
    touchCloudAccountHeartbeat: touchCloudAccountHeartbeat,
    getCloudAccountMeta: getCloudAccountMeta,
    getSessionMode: getSessionMode,
    getActiveUid: getActiveUid,
    getNamespacePrefix: getNamespacePrefix,
    getScopedKey: getScopedKey,
    clearCloudCacheForUid: clearCloudCacheForUid,
    clearAllSessionRestoreKeys: clearAllSessionRestoreKeys,
    registerCleanupListener: registerCleanupListener,
    runAllCleanupListeners: runAllCleanupListeners,
    hasActiveFirebaseUser: hasActiveFirebaseUser,
    readActiveScopedState: readActiveScopedState,
    writeActiveScopedState: writeActiveScopedState,
    readSmartCoachFor: readSmartCoachFor,
    writeSmartCoachFor: writeSmartCoachFor,
    saveSession: saveSession,
    getSession: getSession,
    clearSession: clearSession,
    requireSessionOrRedirect: requireSessionOrRedirect,
    redirectToGame: redirectToGame,
    logoutToEntry: logoutToEntry,
    cloudGoogleSignIn: cloudGoogleSignIn,
    cloudEmailAuth: cloudEmailAuth,
    findAutoUpgradeLocalStudent: findAutoUpgradeLocalStudent,
    markLocalProfileAsCloud: markLocalProfileAsCloud,
    signOutFirebaseSilent: signOutFirebaseSilent,
    resolveUserRole: resolveUserRole,
    enforcePageRoleGuard: enforcePageRoleGuard,
    loadCloudProfile: loadCloudProfile,
    syncCloudProfile: syncCloudProfile,
    upgradeLocalToCloud: upgradeLocalToCloud,
    upgradeLocalWithGoogle: upgradeLocalWithGoogle,
    updateDisplayName: updateDisplayName,
    deleteAccountData: deleteAccountData,
    deleteCurrentUserAccount: deleteCurrentUserAccount,
    mapAuthError: mapAuthError,
    isGoogleOnlyUser: isGoogleOnlyUser,
    changeCloudPassword: changeCloudPassword,
    sendPasswordReset: sendPasswordReset,
    subscribeVisitorStats: subscribeVisitorStats,
    incrementGlobalVisitorCountry: incrementGlobalVisitorCountry,
    sendParentLinkRequest: sendParentLinkRequest,
    respondParentRequest: respondParentRequest,
    sendPraiseBadgeToChild: sendPraiseBadgeToChild,
    claimPendingPraise: claimPendingPraise,
    saveParentChildGoal: saveParentChildGoal,
    unlinkChildFromParent: unlinkChildFromParent
  };

  global.DhihniusAuth = DhihniusAuth;
})(window);
