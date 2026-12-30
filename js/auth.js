/* =========================================================
   js/auth.js — Session Manager + Firebase-Ready Cloud Auth
   + Local Profiles (localStorage) + Teacher/Student Role
   NO default starter profile is ever auto-created!
   Shared by BOTH index.html (entry/auth) and game.html
   ========================================================= */
(function (global) {
  'use strict';

  const SESSION_KEY = 'dhihnius_session';
  const THEME_KEY = 'dhihnius_theme';
  const LANG_KEY = 'dhihnius_lang';
  const STATE_KEY = 'mulAcademy_state_v2';
  const VALID_THEMES = ['light', 'dark', 'ocean', 'forest', 'sunset', 'neon'];
  const PROFILE_COLORS = ['#2d8cff', '#16c47f', '#ff9b26', '#845ef7', '#ff5470', '#0ca678'];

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

  function tr(key, vars) {
    if (global.DhihniusI18n && global.DhihniusI18n.t) {
      return global.DhihniusI18n.t(key, vars);
    }
    return key;
  }

  function normalizeRole(role) {
    return role === 'teacher' ? 'teacher' : 'student';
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
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSavedTheme() {
    try {
      const direct = localStorage.getItem(THEME_KEY);
      if (direct && VALID_THEMES.indexOf(direct) !== -1) return direct;
      const rawState = localStorage.getItem(STATE_KEY);
      if (rawState) {
        const parsed = JSON.parse(rawState);
        if (parsed && VALID_THEMES.indexOf(parsed.uiTheme) !== -1) return parsed.uiTheme;
      }
    } catch (e) {}
    return 'light';
  }

  function saveTheme(themeId) {
    const clean = VALID_THEMES.indexOf(themeId) !== -1 ? themeId : 'light';
    try {
      localStorage.setItem(THEME_KEY, clean);
      const rawState = localStorage.getItem(STATE_KEY);
      if (rawState) {
        const parsed = JSON.parse(rawState);
        if (parsed && typeof parsed === 'object') {
          parsed.uiTheme = clean;
          localStorage.setItem(STATE_KEY, JSON.stringify(parsed));
        }
      }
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

  /* ---------------- Local Profiles (EMPTY by default!) ---------------- */
  function readAppState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeAppState(stateObj) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(stateObj));
    } catch (e) {}
  }

  function buildProfile(name, idx, role) {
    const tableStats = {};
    for (let i = 1; i <= 10; i++) {
      tableStats[String(i)] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
    }
    return {
      id: 'p_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      name: String(name || '').trim(),
      role: normalizeRole(role),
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

  function createLocalProfile(name, role) {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, reason: 'empty' };
    const st = ensureStateContainer();
    const profile = buildProfile(clean, st.profiles.length, role);
    st.profiles.push(profile);
    st.activeProfileId = profile.id;
    writeAppState(st);
    return { ok: true, profile: profile };
  }

  /* ---------------- Session Persistence ---------------- */
  function saveSession(payload) {
    const session = {
      mode: payload.mode || 'solo-local',
      role: payload.role ? normalizeRole(payload.role) : (payload.mode === 'classroom' ? 'teacher' : 'student'),
      profileId: payload.profileId || null,
      displayName: payload.displayName || '',
      email: payload.email || null,
      uid: payload.uid || null,
      lang: getSavedLang(),
      theme: getSavedTheme(),
      createdAt: Date.now()
    };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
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

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  function redirectToGame() {
    global.location.href = 'game.html';
  }

  function logoutToEntry() {
    // Clear ONLY active session flag; preserve all saved local profiles & coins!
    clearSession();
    global.location.href = 'index.html';
  }

  function requireSessionOrRedirect() {
    const sess = getSession();
    if (!sess) {
      global.location.replace('index.html');
      return null;
    }
    return sess;
  }

  /* ---------------- Cloud Auth Actions (Graceful when unconfigured) ---------------- */
  function cloudGoogleSignIn(role) {
    const chosenRole = normalizeRole(role);
    if (!ensureFirebaseApp()) {
      return Promise.resolve({ ok: false, reason: 'not-configured', message: tr('cloud_not_configured') });
    }
    const provider = new global.firebase.auth.GoogleAuthProvider();
    return global.firebase.auth().signInWithPopup(provider)
      .then(function (cred) {
        const user = cred.user;
        const name = (user && (user.displayName || user.email)) || 'Cloud Player';
        saveSession({ mode: 'solo-cloud', role: chosenRole, displayName: name, email: user ? user.email : null, uid: user ? user.uid : null });
        return { ok: true, user: user, role: chosenRole, message: tr('cloud_login_ok') };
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
        const user = cred.user;
        const name = (user && (user.displayName || (user.email ? user.email.split('@')[0] : ''))) || 'Cloud Player';
        saveSession({ mode: 'solo-cloud', role: chosenRole, displayName: name, email: user ? user.email : cleanEmail, uid: user ? user.uid : null });
        return { ok: true, user: user, role: chosenRole, message: tr(action === 'register' ? 'cloud_signup_ok' : 'cloud_login_ok') };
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

  function loadCloudProfile(uid) {
    const db = ensureFirestore();
    if (!db || !uid) return Promise.resolve(null);
    return db.collection('dhihnius_users').doc(uid).get()
      .then(function (snap) {
        if (!snap || !snap.exists) return null;
        return snap.data() || null;
      })
      .catch(function () { return null; });
  }

  let syncDebounceTimer = null;
  function syncCloudProfile(profileSnapshot, smartCoachData, immediate) {
    const sess = getSession();
    if (!sess || sess.mode !== 'solo-cloud' || !sess.uid) return Promise.resolve(false);
    const db = ensureFirestore();
    if (!db) return Promise.resolve(false);

    const doWrite = function () {
      const payload = {
        uid: sess.uid,
        email: sess.email || null,
        role: sess.role || (profileSnapshot && profileSnapshot.role) || 'student',
        displayName: sess.displayName || (profileSnapshot && profileSnapshot.name) || '',
        profile: profileSnapshot || null,
        smartCoach: smartCoachData || null,
        updatedAt: Date.now()
      };
      return db.collection('dhihnius_users').doc(sess.uid).set(payload, { merge: true })
        .then(function () { return true; })
        .catch(function () { return false; });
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
        const name = (profileSnapshot && profileSnapshot.name) || cleanEmail.split('@')[0] || 'Cloud Player';
        const db = ensureFirestore();
        const finalize = function () {
          saveSession({
            mode: 'solo-cloud',
            role: (profileSnapshot && profileSnapshot.role) || 'student',
            profileId: profileSnapshot ? profileSnapshot.id : null,
            displayName: name,
            email: (user && user.email) || cleanEmail,
            uid: uid
          });
          return { ok: true, user: user, message: tr('upgrade_success') };
        };
        if (db && uid) {
          return db.collection('dhihnius_users').doc(uid).set({
            uid: uid,
            email: (user && user.email) || cleanEmail,
            role: (profileSnapshot && profileSnapshot.role) || 'student',
            displayName: name,
            profile: profileSnapshot || null,
            smartCoach: smartCoachData || null,
            migratedAt: Date.now(),
            updatedAt: Date.now()
          }, { merge: true }).then(finalize);
        }
        return finalize();
      })
      .catch(function (err) {
        return { ok: false, reason: 'firebase-error', message: (err && err.message) || tr('cloud_login_err') };
      });
  }

  function updateDisplayName(profileId, newName) {
    const clean = String(newName || '').trim();
    if (!clean) return { ok: false, reason: 'empty' };
    try {
      const st = ensureStateContainer();
      const target = st.profiles.find(function (p) { return p.id === profileId; });
      if (target) {
        target.name = clean;
        writeAppState(st);
      }
      const sess = getSession();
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
      const db = uid ? ensureFirestore() : null;
      if (db && uid) {
        db.collection('dhihnius_users').doc(uid).delete().catch(function () {});
        if (global.firebase && global.firebase.auth && global.firebase.auth().currentUser) {
          global.firebase.auth().currentUser.delete().catch(function () {});
        }
      }
      const st = ensureStateContainer();
      st.profiles = st.profiles.filter(function (p) { return p.id !== profileId; });
      st.activeProfileId = st.profiles[0] ? st.profiles[0].id : null;
      writeAppState(st);
      if (profileId) {
        localStorage.removeItem('dhihnius_smart_coach_v1_' + profileId);
      }
      clearSession();
      return { ok: true };
    } catch (e) {
      return { ok: false };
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
    setActiveLocalProfile: setActiveLocalProfile,
    createLocalProfile: createLocalProfile,
    saveSession: saveSession,
    getSession: getSession,
    clearSession: clearSession,
    requireSessionOrRedirect: requireSessionOrRedirect,
    redirectToGame: redirectToGame,
    logoutToEntry: logoutToEntry,
    cloudGoogleSignIn: cloudGoogleSignIn,
    cloudEmailAuth: cloudEmailAuth,
    loadCloudProfile: loadCloudProfile,
    syncCloudProfile: syncCloudProfile,
    upgradeLocalToCloud: upgradeLocalToCloud,
    updateDisplayName: updateDisplayName,
    deleteAccountData: deleteAccountData
  };

  global.DhihniusAuth = DhihniusAuth;
})(window);
