/* =========================================================
   js/main.js — Application Controller & UI Orchestrator (V3)
   - Multi-Operation Math (×, +, ÷, -, Mixed)
   - Explicit Numeric Inputs + Quick Presets (Rounds & Duration)
   - Persistent Camera Stream Across Turns (ZERO repeated popups!)
   - End Game -> Detailed Final Leaderboard (saves current points!)
   - HUGE High-Contrast Equation Banner on Wrong Answer
   - Full Custom Avatar Creator (Solo Mode Only, 2D & 3D)
   - Saved Class Rosters, Teacher Insights, Winner Certificate
   - Calm Untimed Mode (∞), Fullscreen (⛶), Space-to-Start Gate
   ========================================================= */
(function (global) {
  'use strict';

  const App = global.MulAcademy;
  const Sound = App.Sound;
  const Shop = App.Shop;
  const GameEngine = App.GameEngine;
  const Classroom = App.Classroom;
  const PoseTracker = App.PoseTracker;
  const AvatarBuilder = App.AvatarBuilder;
  const I18n = global.DhihniusI18n || null;
  const Auth = global.DhihniusAuth || null;
  const Vault = global.DnsVault || null;
  const VoiceAnswer = global.DhihniusVoice || null;
  const StateRestore = global.DhihniusStateRestore || null;
  let parentReqUnsub = null;
  let activeParentReq = null;
  let parentPraiseUnsub = null;
  let activePendingPraise = null;
  let isClaimingPraise = false;
  let classAssignUnsub = null;
  let classAssignments = [];
  let activeAssignmentId = null;
  let visitorStatsUnsub = null;
  let latestGlobalVisitors = [];
  let soloReverseMode = false;
  try { soloReverseMode = localStorage.getItem('dhihnius_reverse_mode') === '1'; } catch (e) {}
  let freezeUsedThisRound = false;

  function applyStageSizePrefs(avatarSz, camSz) {
    const a = ['sm', 'md', 'lg'].indexOf(avatarSz) !== -1 ? avatarSz : 'md';
    const c = ['sm', 'md', 'lg'].indexOf(camSz) !== -1 ? camSz : 'md';
    document.documentElement.setAttribute('data-avatar-size', a);
    document.documentElement.setAttribute('data-camera-size', c);
    document.querySelectorAll('#avatar-size-pills [data-avatar-size]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-avatar-size') === a);
    });
    document.querySelectorAll('#camera-size-pills [data-camera-size]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-camera-size') === c);
    });
  }

  function syncInGameBoostersUI() {
    if (!Shop || typeof Shop.getBoosterCount !== 'function') return;
    const isSolo = Boolean(currentSession && currentSession.mode === 'solo' && currentSession.running);
    const fCnt = Shop.getBoosterCount('freeze-time');
    const hCnt = Shop.getBoosterCount('smart-hint');
    if ($('btn-use-freeze')) {
      $('btn-use-freeze').classList.toggle('hidden', !isSolo || fCnt <= 0 || freezeUsedThisRound);
      if ($('qty-use-freeze')) $('qty-use-freeze').textContent = String(fCnt);
    }
    if ($('btn-use-hint')) {
      $('btn-use-hint').classList.toggle('hidden', !isSolo || hCnt <= 0 || (currentSession && currentSession.controlMode === 'camera'));
      if ($('qty-use-hint')) $('qty-use-hint').textContent = String(hCnt);
    }
  }
  let fitReps = { hands: 0, legs: 0 };
  const Coach = global.DhihniusCoach || null;
  const SmartCoach = global.SmartCoach || null;

  let psPwdMode = null; // 'add' | 'change' | 'remove'
  let gamePendingDnsRaw = null;
  let gamePendingDnsDecrypted = null;

  function setInlineErrGame(el, msg) {
    if (!el) return;
    if (!msg) { el.textContent = ''; el.classList.add('hidden'); }
    else { el.textContent = msg; el.classList.remove('hidden'); }
  }

  function triggerShakeGame(el) {
    if (!el) return;
    el.classList.remove('shake-error');
    void el.offsetWidth;
    el.classList.add('shake-error');
  }

  function syncPsSecurityUI(profile) {
    const secBox = $('ps-local-security-section');
    if (!secBox) return;
    const isCloud = Boolean(activeAppSession && activeAppSession.mode === 'solo-cloud');
    const isLocal = !isCloud && profile && !profile.isVirtual;
    secBox.classList.toggle('hidden', !isLocal);
    if (!isLocal) return;
    const fresh = (Auth && Auth.getLocalProfileById) ? (Auth.getLocalProfileById(profile.id) || profile) : profile;
    const hasPwd = Boolean(fresh.hasPassword && fresh.passwordHash);
    if ($('ps-pwd-status')) $('ps-pwd-status').textContent = hasPwd ? tr('sec_status_protected') : tr('sec_status_open');
    if ($('ps-sec-actions-no-pwd')) $('ps-sec-actions-no-pwd').classList.toggle('hidden', hasPwd);
    if ($('ps-sec-actions-has-pwd')) $('ps-sec-actions-has-pwd').classList.toggle('hidden', !hasPwd);
    if ($('ps-pwd-form')) $('ps-pwd-form').classList.add('hidden');
    setInlineErrGame($('ps-pwd-error'), '');
    psPwdMode = null;
  }

  function openPsPwdForm(mode) {
    psPwdMode = mode;
    const form = $('ps-pwd-form');
    if (!form) return;
    form.classList.remove('hidden');
    setInlineErrGame($('ps-pwd-error'), '');
    ['ps-pwd-current', 'ps-pwd-new', 'ps-pwd-confirm'].forEach(function (id) {
      if ($(id)) { $(id).value = ''; $(id).type = 'password'; }
    });
    if ($('ps-pwd-current-wrap')) $('ps-pwd-current-wrap').classList.toggle('hidden', mode === 'add');
    if ($('ps-pwd-new-wrap')) $('ps-pwd-new-wrap').classList.toggle('hidden', mode === 'remove');
    if ($('ps-pwd-confirm-wrap')) $('ps-pwd-confirm-wrap').classList.toggle('hidden', mode === 'remove');
    if ($('btn-ps-pwd-submit')) {
      $('btn-ps-pwd-submit').textContent = mode === 'remove' ? tr('sec_confirm_remove_btn') : tr('sec_save_pwd_btn');
    }
  }

  function showGameDnsImportPreview(decrypted) {
    gamePendingDnsDecrypted = decrypted;
    const isBundle = decrypted.type === 'bundle' && decrypted.data && Array.isArray(decrypted.data.profiles);
    const profiles = isBundle
      ? decrypted.data.profiles
      : (decrypted.data && decrypted.data.profile ? [decrypted.data.profile] : [decrypted.data]);
    const summaries = profiles.map(function (p) { return Auth ? Auth.summarizeProfile(p) : { name: p.name, coins: p.coins || 0, accuracy: 0, badges: 0, hasPassword: false }; });
    const hasConflict = Auth ? profiles.some(function (p) { return Boolean(Auth.findConflictingLocalProfile(p)); }) : false;
    const totalCoins = summaries.reduce(function (s, x) { return s + x.coins; }, 0);
    const avgAcc = summaries.length ? Math.round(summaries.reduce(function (s, x) { return s + x.accuracy; }, 0) / summaries.length) : 0;
    const totalBadges = summaries.reduce(function (s, x) { return s + x.badges; }, 0);
    const dateStr = decrypted.exportedAt ? String(decrypted.exportedAt).slice(0, 10) : '';
    const typeLabel = isBundle ? tr('dns_type_bundle', { n: profiles.length }) : tr('dns_type_profile');
    const namesText = summaries.map(function (x) { return (x.hasPassword ? '🔒 ' : '') + x.name; }).slice(0, 8).join(', ') + (summaries.length > 8 ? '…' : '');
    if ($('dns-imp-summary')) {
      $('dns-imp-summary').innerHTML =
        '<div class="dns-preview-type">' + escHtml(typeLabel) + '</div>' +
        '<div class="dns-preview-names">' + escHtml(namesText) + '</div>' +
        '<div class="dns-preview-stats">' +
          '<span class="dns-stat-pill">🪙 ' + escHtml(tr('dns_meta_coins')) + ': ' + totalCoins + '</span>' +
          '<span class="dns-stat-pill">📊 ' + escHtml(tr('dns_meta_mastery')) + ': ' + avgAcc + '%</span>' +
          '<span class="dns-stat-pill">🏅 ' + escHtml(tr('dns_meta_badges')) + ': ' + totalBadges + '</span>' +
          (dateStr ? '<span class="dns-stat-pill">📅 ' + escHtml(tr('dns_meta_date')) + ': ' + escHtml(dateStr) + '</span>' : '') +
        '</div>';
    }
    if ($('dns-conflict-box')) $('dns-conflict-box').classList.toggle('hidden', !hasConflict);
    document.querySelectorAll('.dns-strategy-opt').forEach(function (lbl) {
      const inp = lbl.querySelector('input[type="radio"]');
      if (inp) { inp.checked = inp.value === 'smart'; lbl.classList.toggle('active', inp.checked); }
    });
    if ($('modal-dns-import-preview')) $('modal-dns-import-preview').classList.remove('hidden');
  }

  function handleGameDnsRawText(rawText) {
    if (!Vault) return;
    let info;
    try {
      info = Vault.inspectDnsFile(rawText);
    } catch (e) {
      showToast(tr('dns_invalid_file'), 'error');
      return;
    }
    gamePendingDnsRaw = rawText;
    if (info.locked) {
      if ($('dns-pass-input')) { $('dns-pass-input').value = ''; $('dns-pass-input').type = 'password'; }
      setInlineErrGame($('dns-pass-error'), '');
      if ($('modal-dns-passphrase')) $('modal-dns-passphrase').classList.remove('hidden');
      setTimeout(function () { if ($('dns-pass-input')) $('dns-pass-input').focus(); }, 60);
    } else {
      Vault.decryptFromDns(rawText, '').then(function (decrypted) {
        showGameDnsImportPreview(decrypted);
      }).catch(function (err) {
        showToast(err && err.message === 'WEBCRYPTO_REQUIRED' ? tr('dns_webcrypto_req') : tr('dns_tampered_file'), 'error');
      });
    }
  }

  function tr(key, vars) {
    if (I18n && typeof I18n.t === 'function') return I18n.t(key, vars);
    return key;
  }

  const RING_CIRCUMFERENCE = 326.73;

  let currentScreen = 'solo-hub';
  let lastScreenBeforeShop = 'solo-hub';
  let lastSoloViewBeforeShop = 'play';
  let pendingConfirmCallback = null;
  let activeStage = null;
  let activeStageMountId = null;
  let headerAvatarStage = null;
  let psAvatarStage = null;
  let currentSession = null;
  let activeAppSession = null;
  let linkedClassComp = null;
  let lbSavedOnce = false;
  let isTeacherTrial = false;
  let nextProblemTimeout = null;
  let feedbackTimeout = null;
  let hugeEqTimeout = null;

  function itemNameT(item) {
    if (!item) return '';
    return (I18n && typeof I18n.itemName === 'function') ? I18n.itemName(item.id, item.name) : item.name;
  }

  function itemDescT(item) {
    if (!item) return '';
    return (I18n && typeof I18n.itemDesc === 'function') ? I18n.itemDesc(item) : item.desc;
  }

  function missionTitleT(m) {
    if (!m) return '';
    return (I18n && typeof I18n.missionTitle === 'function') ? I18n.missionTitle(m) : m.title;
  }

  function scopedKey(baseKey) {
    if (Auth && typeof Auth.getScopedKey === 'function') {
      return Auth.getScopedKey(baseKey);
    }
    return 'dhihnius_local_' + baseKey;
  }

  function isCloudSessionActive() {
    return Boolean(
      activeAppSession &&
      activeAppSession.mode === 'solo-cloud' &&
      activeAppSession.uid &&
      Auth &&
      typeof Auth.hasActiveFirebaseUser === 'function' &&
      Auth.hasActiveFirebaseUser()
    );
  }

  function getSmartCoachRaw(profileId) {
    try {
      const raw = localStorage.getItem(scopedKey('smart_coach_' + (profileId || 'guest')));
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function triggerCloudSync(immediate) {
    if (!Auth || !isCloudSessionActive()) return;
    if (typeof Auth.syncCloudProfile !== 'function') return;
    const prof = Shop.getActiveProfile();
    if (!prof || prof.isVirtual) return;
    Auth.syncCloudProfile(prof, getSmartCoachRaw(prof.id), Boolean(immediate));
  }

  function mountHeaderAvatar() {
    const mount = $('header-player-avatar');
    if (!mount || !App.create2DRenderer) return;
    if (headerAvatarStage && headerAvatarStage.dispose) {
      headerAvatarStage.dispose();
      headerAvatarStage = null;
    }
    mount.innerHTML = '';
    headerAvatarStage = App.create2DRenderer(mount);
    if (headerAvatarStage && headerAvatarStage.updateConfig) {
      const cfg = (currentScreen === 'classroom-setup' || currentScreen === 'classroom-ready')
        ? Shop.getDefaultConfig()
        : Shop.getEquippedConfig();
      headerAvatarStage.updateConfig(cfg);
    }
  }

  function disposePsAvatar() {
    if (psAvatarStage && psAvatarStage.dispose) psAvatarStage.dispose();
    psAvatarStage = null;
  }

  function getJoinedClassInfo() {
    try {
      var raw = localStorage.getItem(scopedKey('joined_class'));
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function renderJoinedClassUI() {
    var infoBox = $('ps-joined-class-info');
    var infoTxt = $('ps-joined-class-text');
    var form = $('ps-join-class-form');
    var localHint = $('ps-join-local-hint');
    if (!infoBox || !infoTxt) return;
    var isCloud = Boolean(activeAppSession && activeAppSession.mode === 'solo-cloud');
    var jc = getJoinedClassInfo();
    if (!isCloud) {
      infoBox.classList.add('hidden');
      if (form) form.classList.add('hidden');
      if (localHint) localHint.classList.remove('hidden');
      return;
    }
    if (localHint) localHint.classList.add('hidden');
    if (jc && jc.classId) {
      infoTxt.textContent = tr('t_join_linked', { name: jc.className || jc.joinCode, code: jc.joinCode || '' });
      infoBox.classList.remove('hidden');
      if (form) form.classList.add('hidden');
    } else {
      infoBox.classList.add('hidden');
      if (form) form.classList.remove('hidden');
    }
  }

  function renderClassAssignments() {
    var card = $('teacher-assignments-card');
    var listEl = $('teacher-assignments-list');
    var badgeEl = $('teacher-assignments-badge');
    if (!card || !listEl) return;
    var uid = activeAppSession && activeAppSession.uid;
    var visible = (classAssignments || []).filter(function (a) {
      return !a.targetStudentUid || a.targetStudentUid === 'all' || a.targetStudentUid === uid;
    });
    if (!visible.length) {
      card.classList.add('hidden');
      return;
    }
    var pendingCount = visible.filter(function (a) {
      return !(Array.isArray(a.completedBy) && uid && a.completedBy.indexOf(uid) !== -1);
    }).length;
    if (badgeEl) badgeEl.textContent = String(pendingCount);
    listEl.innerHTML = visible.map(function (a) {
      var done = Boolean(Array.isArray(a.completedBy) && uid && a.completedBy.indexOf(uid) !== -1);
      var opTxt = Array.isArray(a.ops) && a.ops.length ? a.ops.join('+') : (a.operation || 'mul');
      var tblTxt = (a.table && a.table !== 'all') ? (' • ×' + a.table) : '';
      var dueTxt = a.dueDate ? (' • 📅 ' + a.dueDate) : '';
      var actionHtml = done
        ? '<span class="t-badge good">' + escHtml(tr('t_assign_done_badge')) + '</span>'
        : '<button type="button" class="btn btn-cta btn-sm" data-start-assign="' + escHtml(a.id) + '">' + escHtml(tr('t_assign_start_btn')) + '</button>';
      return '<div class="t-assign-item' + (done ? ' done' : '') + '">' +
        '<div style="display:flex;flex-direction:column;gap:2px;min-width:0;">' +
          '<strong>' + escHtml(a.title || '') + '</strong>' +
          '<span class="t-assign-meta">' + escHtml(opTxt + tblTxt + dueTxt + (a.teacherName ? (' • ' + a.teacherName) : '')) + '</span>' +
        '</div>' + actionHtml + '</div>';
    }).join('');
    listEl.querySelectorAll('[data-start-assign]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var aid = btn.getAttribute('data-start-assign');
        var task = classAssignments.find(function (x) { return x.id === aid; });
        if (!task) return;
        activeAssignmentId = aid;
        var opsList = (Array.isArray(task.ops) && task.ops.length) ? task.ops : [task.operation || 'mul'];
        var durSec = Math.max(60, Math.min(600, Number(task.durationMin ? task.durationMin * 60 : task.duration) || 120));
        if (Sound && Sound.start) Sound.start();
        launchTargetedSoloSession(opsList.length === 1 ? opsList[0] : 'mixed', task.table || 'all', durSec, false, false, opsList);
      });
    });
    card.classList.remove('hidden');
  }

  function subscribeClassAssignments() {
    if (classAssignUnsub) { try { classAssignUnsub(); } catch (e) {} classAssignUnsub = null; }
    classAssignments = [];
    renderClassAssignments();
    var jc = getJoinedClassInfo();
    if (!jc || !jc.classId || !isCloudSessionActive() || !global.firebase || !global.firebase.firestore) return;
    try {
      classAssignUnsub = global.firebase.firestore()
        .collection('classes').doc(jc.classId).collection('assignments')
        .orderBy('createdAt', 'desc')
        .limit(20)
        .onSnapshot(function (snap) {
          var arr = [];
          if (snap && !snap.empty) {
            snap.forEach(function (d) {
              var item = d.data() || {};
              item.id = d.id;
              arr.push(item);
            });
          }
          classAssignments = arr;
          renderClassAssignments();
        }, function (err) {
          console.warn('[ASSIGNMENTS] snapshot error:', err);
        });
    } catch (e) {}
  }

  function markAssignmentCompleted(taskId) {
    var jc = getJoinedClassInfo();
    if (!taskId || !jc || !jc.classId || !isCloudSessionActive() || !global.firebase || !global.firebase.firestore) return;
    var FV = global.firebase.firestore.FieldValue;
    var uid = activeAppSession.uid;
    global.firebase.firestore()
      .collection('classes').doc(jc.classId).collection('assignments').doc(taskId)
      .update({ completedBy: FV.arrayUnion(uid) })
      .then(function () {
        showToast(tr('t_assign_done_toast'), 'success');
      })
      .catch(function (err) {
        console.warn('[ASSIGNMENTS] mark completed error:', err);
      });
  }

  function renderTeacherMissionBanner() {
    var banner = $('teacher-mission-banner');
    if (!banner) return;
    var mission = null;
    try {
      var raw = localStorage.getItem(scopedKey('teacher_mission_latest'));
      mission = raw ? JSON.parse(raw) : null;
      if (mission && sessionStorage.getItem('dhihnius_dismissed_mission') === String(mission.id || mission.title)) {
        mission = null;
      }
    } catch (e) {}
    if (!mission || !mission.title) {
      banner.classList.add('hidden');
      return;
    }
    if ($('tmb-title')) $('tmb-title').textContent = mission.title;
    if ($('tmb-meta')) {
      var parts = [];
      if (Array.isArray(mission.ops) && mission.ops.length) parts.push(mission.ops.join(' / '));
      if (mission.table && mission.table !== 'all') parts.push('×' + mission.table);
      if (mission.duration) parts.push(mission.duration + 's');
      if (mission.due) parts.push(mission.due);
      $('tmb-meta').textContent = parts.join(' • ');
    }
    banner.classList.remove('hidden');
  }

  function syncRosterSummaryToClass(prof) {
    try {
      var jc = getJoinedClassInfo();
      if (!jc || !jc.classId || !isCloudSessionActive()) return;
      if (!global.firebase || !global.firebase.firestore || !prof) return;
      var kpi = Coach ? Coach.getOverallKPIs(prof) : { attempts: 0, accuracy: 0, avgSpeedSec: 0, streak: 0 };
      var opsOut = {};
      var srcOps = (prof.stats && prof.stats.operations) || {};
      ['add', 'sub', 'mul', 'div'].forEach(function (op) {
        var o = srcOps[op] || {};
        var att = Number(o.attempts || 0), cor = Number(o.correct || 0);
        opsOut[op] = { attempts: att, correct: cor, accuracy: att > 0 ? Math.round((cor / att) * 100) : 0, avgSpeedSec: att > 0 && o.totalTimeMs ? Math.round((o.totalTimeMs / att / 100)) / 10 : 0 };
      });
      var tblOut = {};
      for (var t = 1; t <= 10; t++) {
        var tk = (prof.tableStats && prof.tableStats[String(t)]) || {};
        var attT = Number(tk.attempts || 0), corT = Number(tk.correct || 0);
        tblOut[String(t)] = { attempts: attT, correct: corT, accuracy: attT > 0 ? Math.round((corT / attT) * 100) : (tk.mastered ? 90 : 0), avgSpeedSec: 0 };
      }
      var meta = (Auth && Auth.getCloudAccountMeta) ? Auth.getCloudAccountMeta(activeAppSession.uid) : null;
      global.firebase.firestore().collection('classes').doc(jc.classId).collection('roster').doc(activeAppSession.uid).set({
        name: prof.name || activeAppSession.displayName || 'Student',
        displayName: prof.name || activeAppSession.displayName || 'Student',
        accountType: 'cloud',
        avatarColor: prof.avatarColor || '#2563eb',
        accuracy: kpi.accuracy || 0,
        avgSpeedSec: kpi.avgSpeedSec || 0,
        streak: kpi.streak || 0,
        coins: prof.coins || 0,
        totalAnswered: kpi.attempts || 0,
        opsStats: opsOut,
        tablesStats: tblOut,
        recentSessions: (prof.stats && Array.isArray(prof.stats.history)) ? prof.stats.history.slice(0, 15) : [],
        lastActiveAt: Date.now(),
        updatedAt: Date.now(),
        expiresAtMs: (meta && meta.expiresAtMs) || (Date.now() + 90 * 86400000)
      }, { merge: true }).catch(function () {});
    } catch (e) {}
  }

  function renderCloudTtlBadge() {
    const box = $('ps-cloud-ttl-box');
    const txt = $('ps-cloud-ttl-text');
    const dt = $('ps-cloud-ttl-date');
    if (!box || !txt) return;
    const isCloud = Boolean(activeAppSession && activeAppSession.mode === 'solo-cloud');
    box.classList.toggle('hidden', !isCloud);
    if (!isCloud || !Auth) return;

    const meta = Auth.getCloudAccountMeta ? Auth.getCloudAccountMeta(activeAppSession.uid) : null;
    const guard = global.CloudTTLGuard || null;
    const prof = Shop.getActiveProfile();
    const isActive = (meta && meta.accountStatus === 'active') || (guard && guard.hasDhihniusProgress({ profile: prof }));
    box.classList.toggle('is-active', Boolean(isActive));
    box.classList.toggle('is-empty', !isActive);
    txt.textContent = isActive ? tr('cloud_ttl_active') : tr('cloud_ttl_empty');

    if (dt) {
      const expStr = (meta && meta.expiresAtMs && guard) ? guard.formatExpiryDate(meta.expiresAtMs, I18n ? I18n.getLang() : 'ar') : '';
      if (expStr) {
        dt.textContent = tr('cloud_ttl_expires_on', { date: expStr });
        dt.classList.remove('hidden');
      } else {
        dt.classList.add('hidden');
      }
    }
  }

  function openPlayerSettingsModal() {
    const modal = $('player-settings-modal');
    if (!modal) return;
    const profile = Shop.getActiveProfile();
    const isCloud = Boolean(activeAppSession && activeAppSession.mode === 'solo-cloud');
    const isTeacher = Boolean(activeAppSession && activeAppSession.role === 'teacher');
    const displayName = (!profile.isVirtual && profile.name)
      ? profile.name
      : ((activeAppSession && activeAppSession.displayName) || tr('default_hero'));

    if ($('ps-player-name')) $('ps-player-name').textContent = displayName;
    if ($('ps-name-input')) $('ps-name-input').value = displayName;
    if ($('ps-role-badge')) $('ps-role-badge').textContent = isTeacher ? tr('role_badge_teacher') : tr('role_badge_student');
    if ($('ps-acct-badge')) $('ps-acct-badge').textContent = isCloud ? tr('acct_type_cloud') : tr('acct_type_local');
    if ($('ps-upgrade-card')) $('ps-upgrade-card').classList.toggle('hidden', isCloud);
    if ($('ps-cloud-pwd-section')) {
      $('ps-cloud-pwd-section').classList.toggle('hidden', !isCloud);
      const gOnly = isCloud && Auth && Auth.isGoogleOnlyUser && Auth.isGoogleOnlyUser();
      if ($('ps-google-pwd-note')) $('ps-google-pwd-note').classList.toggle('hidden', !gOnly);
      if ($('ps-cloud-pwd-form')) $('ps-cloud-pwd-form').classList.toggle('hidden', gOnly);
    }
    if ($('ps-del-reauth-wrap')) {
      const needReauthPwd = isCloud && !(Auth && Auth.isGoogleOnlyUser && Auth.isGoogleOnlyUser());
      $('ps-del-reauth-wrap').classList.toggle('hidden', !needReauthPwd);
    }
    if ($('ps-delete-confirm-box')) $('ps-delete-confirm-box').classList.add('hidden');
    if ($('ps-upgrade-email') && isCloud && activeAppSession.email) $('ps-upgrade-email').value = activeAppSession.email;
    if ($('ps-upgrade-pass')) $('ps-upgrade-pass').value = '';
    renderCloudTtlBadge();
    renderJoinedClassUI();
    syncPsSecurityUI(profile);

    const prevMount = $('ps-avatar-preview');
    if (prevMount && App.create2DRenderer) {
      disposePsAvatar();
      prevMount.innerHTML = '';
      psAvatarStage = App.create2DRenderer(prevMount);
      if (psAvatarStage && psAvatarStage.updateConfig) {
        psAvatarStage.updateConfig(Shop.getEquippedConfig());
      }
    }
    modal.classList.remove('hidden');
  }

  function closePlayerSettingsModal() {
    disposePsAvatar();
    const modal = $('player-settings-modal');
    if (modal) modal.classList.add('hidden');
    if ($('ps-delete-confirm-box')) $('ps-delete-confirm-box').classList.add('hidden');
  }

  function backToEntryPage() {
    Sound.click();
    pauseActiveSession();
    disposeStage();
    if (parentReqUnsub) { try { parentReqUnsub(); } catch (e) {} parentReqUnsub = null; }
    if (visitorStatsUnsub) { try { visitorStatsUnsub(); } catch (e) {} visitorStatsUnsub = null; }
    PoseTracker.releaseCamera();
    if (Auth) Auth.logoutToEntry();
    else global.location.href = 'index.html';
  }

  function renderTeacherHub() {
    const titleEl = $('teacher-welcome-title');
    if (!titleEl) return;
    const name = (activeAppSession && activeAppSession.displayName) || '';
    titleEl.textContent = name ? tr('teacher_welcome', { name: name }) : tr('teacher_hub_title');
  }

  // Shop state
  let activeShopTab = 'themes';
  let activeShopFilter = 'all';
  let activeShopRarity = 'all';
  let shopAutoSpin = false;
  let previewState = null;

  // Custom Avatar Studio state
  let activeAvatarTab = 'species';
  let draftAvatar = AvatarBuilder.createDefault();
  let studioAutoSpin = false;
  let activeMasteryOp = 'mul';
  let activeHeatmapOp = 'mul';
  let activeSoloView = 'play';
  let activeCommSort = 'points';
  let currentProblemShownAt = 0;
  let dailyCountdownInterval = null;
  let camCalibrationTimer = null;
  let clsNextTimer = null;
  let clsMotIdx = 0;

  function clearClsNextCountdown() {
    if (clsNextTimer) {
      clearTimeout(clsNextTimer);
      clsNextTimer = null;
    }
    const ov = $('cls-next-countdown-overlay');
    if (ov) ov.classList.add('hidden');
  }

  function runClassroomNextCountdown(onDone) {
    clearClsNextCountdown();
    const ov = $('cls-next-countdown-overlay');
    const numEl = $('cls-next-cd-num');
    const msgEl = $('cls-next-cd-msg');
    if (!ov || !numEl || !msgEl) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    const motKeys = ['cls_mot_1', 'cls_mot_2', 'cls_mot_3', 'cls_mot_4'];
    msgEl.textContent = tr(motKeys[clsMotIdx % motKeys.length]);
    clsMotIdx += 1;
    ov.classList.remove('hidden');

    let step = 3;
    function tick() {
      if (!currentSession || !currentSession.running || currentScreen !== 'play') {
        clearClsNextCountdown();
        return;
      }
      if (step > 0) {
        numEl.textContent = String(step);
        numEl.classList.remove('pop-cd');
        void numEl.offsetWidth;
        numEl.classList.add('pop-cd');
        Sound.countdownBeep();
        step -= 1;
        clsNextTimer = setTimeout(tick, 820);
      } else {
        numEl.textContent = tr('cls_mot_go');
        numEl.classList.remove('pop-cd');
        void numEl.offsetWidth;
        numEl.classList.add('pop-cd');
        Sound.countdownGo();
        clsNextTimer = setTimeout(function () {
          clearClsNextCountdown();
          if (typeof onDone === 'function') onDone();
        }, 420);
      }
    }
    tick();
  }

  function clearCamCalibration() {
    if (camCalibrationTimer) {
      clearTimeout(camCalibrationTimer);
      camCalibrationTimer = null;
    }
    const ov = $('cam-countdown-overlay');
    if (ov) ov.classList.add('hidden');
    if (PoseTracker && typeof PoseTracker.setCalibrationMode === 'function') {
      PoseTracker.setCalibrationMode(false);
    }
  }

  function updateCalibBodyPill(detected) {
    const pill = $('cam-countdown-body-pill');
    if (!pill) return;
    pill.textContent = detected ? tr('cam_cal_body_ok') : tr('cam_cal_body_wait');
    pill.classList.toggle('ok', Boolean(detected));
    pill.classList.toggle('wait', !detected);
  }

  function toggleMainDrawer(forceOpen) {
    const drawer = $('game-menu-drawer');
    const backdrop = $('game-menu-backdrop');
    const btn = $('btn-main-menu');
    if (!drawer || !backdrop) return;
    const willOpen = (typeof forceOpen === 'boolean') ? forceOpen : drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    backdrop.classList.toggle('hidden', !willOpen);
    if (btn) btn.setAttribute('aria-expanded', String(willOpen));
  }

  function syncHeaderViewSeg() {
    const isSolo = isSoloModeScreen(currentScreen);
    document.querySelectorAll('[data-hview]').forEach(function (btn) {
      const v = btn.getAttribute('data-hview');
      btn.classList.toggle('active', isSolo && currentScreen === 'solo-hub' && activeSoloView === v);
    });
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderGameVisitedCountries(globalList) {
    const wrap = $('game-visited-countries-list');
    if (!wrap || !I18n) return;
    if (Array.isArray(globalList)) latestGlobalVisitors = globalList;
    const items = latestGlobalVisitors;
    wrap.innerHTML = items.map(function (entry) {
      const code = String(entry.code || '').toUpperCase();
      const lower = code.toLowerCase();
      const emoji = I18n.countryCodeToEmoji ? I18n.countryCodeToEmoji(code) : '🌍';
      const name = escHtml(I18n.getCountryDisplayName ? I18n.getCountryDisplayName(code) : code);
      const count = entry.count || 1;
      return '<span class="country-pill-chip" title="' + name + '">' +
        '<img src="https://flagcdn.com/w40/' + lower + '.png" alt="' + escHtml(code) + '" class="country-flag-img" onerror="this.outerHTML=\'<span>' + emoji + '</span>\'" />' +
        '<span class="country-pill-name">' + name + '</span>' +
        '<span class="country-pill-count">' + count + '</span>' +
      '</span>';
    }).join('');
  }

  function setExclusiveActive(groupOrButtons, clickedBtn) {
    const btns = Array.isArray(groupOrButtons) || (groupOrButtons && groupOrButtons.length !== undefined)
      ? Array.from(groupOrButtons)
      : (groupOrButtons ? Array.from(groupOrButtons.querySelectorAll('button')) : []);
    btns.forEach(function (btn) {
      const isTarget = btn === clickedBtn;
      btn.classList.remove('active', 'selected');
      btn.setAttribute('aria-pressed', isTarget ? 'true' : 'false');
      if (isTarget) btn.classList.add('active');
    });
  }

  function renderCommunityView() {
    const podium = $('comm-podium');
    const tbody = $('comm-leaderboard-tbody');
    if (!podium || !tbody) return;

    const activeProf = Shop.getActiveProfile();
    const activeKpi = Coach ? Coach.getOverallKPIs(activeProf) : { attempts: 0, accuracy: 0, streak: 0 };
    const activeName = (!activeProf.isVirtual && activeProf.name)
      ? activeProf.name
      : ((activeAppSession && activeAppSession.displayName) || tr('default_hero'));
    const activePts = Math.max(0, Number(activeProf.coins || 0) + (activeKpi.attempts || 0) * 5);

    // Collect real local profiles + active player + friendly academy benchmarks so the podium is always populated
    const entries = [];
    const seenIds = {};
    const localList = (Auth && typeof Auth.getLocalProfiles === 'function') ? Auth.getLocalProfiles() : [];
    localList.forEach(function (p) {
      const kpi = Coach ? Coach.getOverallKPIs(p) : { attempts: 0, accuracy: 0, streak: 0 };
      const isMe = activeProf && !activeProf.isVirtual && p.id === activeProf.id;
      seenIds[p.id] = true;
      entries.push({
        id: p.id,
        name: isMe ? activeName : (p.name || tr('default_hero')),
        points: Math.max(0, Number(p.coins || 0) + (kpi.attempts || 0) * 5),
        streak: kpi.streak || 0,
        accuracy: kpi.accuracy || 0,
        isYou: isMe
      });
    });

    if (activeProf && !seenIds[activeProf.id]) {
      entries.push({
        id: activeProf.id || 'me',
        name: activeName,
        points: activePts,
        streak: activeKpi.streak || 0,
        accuracy: activeKpi.accuracy || 0,
        isYou: true
      });
    }

    // Add gentle friendly benchmarks only when fewer than 3 local profiles exist
    if (entries.length < 3) {
      [
        { id: 'bm-1', name: 'Genius Star ⭐', points: 420, streak: 7, accuracy: 94, isYou: false },
        { id: 'bm-2', name: 'Math Pilot 🚀', points: 290, streak: 5, accuracy: 88, isYou: false },
        { id: 'bm-3', name: 'Quick Mind ⚡', points: 180, streak: 3, accuracy: 82, isYou: false }
      ].forEach(function (bm) { entries.push(bm); });
    }

    // Filter out expired accounts (Spark Plan client-side check)
    const nowMs = Date.now();
    const visibleEntries = entries.filter(function (e) {
      if (e.expiresAtMs && Number(e.expiresAtMs) < nowMs) return false;
      if (e.expiresAt && typeof e.expiresAt.toMillis === 'function' && e.expiresAt.toMillis() < nowMs) return false;
      return true;
    });

    visibleEntries.sort(function (a, b) {
      if (activeCommSort === 'streak') return (b.streak - a.streak) || (b.points - a.points);
      if (activeCommSort === 'accuracy') return (b.accuracy - a.accuracy) || (b.points - a.points);
      return (b.points - a.points) || (b.accuracy - a.accuracy);
    });

    document.querySelectorAll('#comm-sort-pills [data-comm-sort]').forEach(function (btn) {
      const isAct = btn.getAttribute('data-comm-sort') === activeCommSort;
      btn.classList.remove('active', 'selected');
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) btn.classList.add('active');
    });

    podium.innerHTML = visibleEntries.slice(0, 3).map(function (e, i) {
      const val = activeCommSort === 'streak'
        ? ('🔥 ' + e.streak)
        : (activeCommSort === 'accuracy' ? (e.accuracy + '%') : String(e.points));
      return '<div class="podium-slot podium-' + (i + 1) + '">' +
        '<span class="podium-medal">' + (i === 0 ? '🥇' : (i === 1 ? '🥈' : '🥉')) + '</span>' +
        '<span class="podium-name">' + escHtml(e.name) + '</span>' +
        '<span class="podium-score">' + val + '</span>' +
      '</div>';
    }).join('');

    tbody.innerHTML = visibleEntries.map(function (e, i) {
      const rankTxt = i === 0 ? '🥇 1' : (i === 1 ? '🥈 2' : (i === 2 ? '🥉 3' : String(i + 1)));
      const youTag = e.isYou ? ('<span class="comm-you-tag">' + escHtml(tr('comm_you_tag')) + '</span>') : '';
      return '<tr class="' + (e.isYou ? 'comm-you-row' : '') + '">' +
        '<td>' + rankTxt + '</td>' +
        '<td><strong>' + escHtml(e.name) + '</strong>' + youTag + '</td>' +
        '<td>' + e.points + '</td>' +
        '<td>🔥 ' + e.streak + '</td>' +
        '<td>' + e.accuracy + '%</td>' +
      '</tr>';
    }).join('');

    // Weekly Community Challenge progress (last 7 days)
    let weeklyDone = 0;
    if (Coach && typeof Coach.getHistory === 'function') {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      Coach.getHistory(activeProf, 30).forEach(function (h) {
        const ts = h.timestamp || (h.date ? Date.parse(h.date) : 0);
        if (ts >= weekAgo) weeklyDone += Number(h.attempts || 0);
      });
    }
    const goal = 50;
    const shown = Math.min(goal, weeklyDone);
    if ($('comm-weekly-badge')) $('comm-weekly-badge').textContent = shown + ' / ' + goal;
    if ($('comm-weekly-bar')) $('comm-weekly-bar').style.width = Math.min(100, Math.round((shown / goal) * 100)) + '%';
  }

  function switchSoloView(viewId) {
    const clean = (viewId === 'stats' || viewId === 'mastery' || viewId === 'community') ? viewId : 'play';
    activeSoloView = clean;
    if (StateRestore) StateRestore.save('game', { tab: clean });
    document.querySelectorAll('[data-solo-view]').forEach(function (tab) {
      const isAct = tab.getAttribute('data-solo-view') === clean;
      tab.classList.toggle('active', isAct);
      tab.setAttribute('aria-selected', String(isAct));
    });
    ['play', 'stats', 'mastery', 'community'].forEach(function (v) {
      const sec = $('solo-view-' + v);
      if (sec) {
        sec.classList.toggle('hidden', v !== clean);
        sec.classList.toggle('active', v === clean);
      }
    });
    if (clean === 'stats') {
      renderAnalyticsDashboard(Shop.getActiveProfile());
      renderDailyChallengeAndCoach(Shop.getActiveProfile());
    } else if (clean === 'mastery') {
      renderAnalyticsDashboard(Shop.getActiveProfile());
    } else if (clean === 'community') {
      renderCommunityView();
    }
    // Role-specific logout label in slide-out drawer
    const drawerLogoutBtn = $('btn-drawer-logout');
    if (drawerLogoutBtn) {
      const isTeacherRole = Boolean(activeAppSession && activeAppSession.role === 'teacher');
      drawerLogoutBtn.textContent = isTeacherRole ? tr('t_logout_btn') : tr('logout_player');
    }

    syncHeaderViewSeg();
  }

  // Delete modal targets (NO browser confirm() / alert()!)
  let pendingDeleteProfileId = null;
  let pendingDeleteRosterId = null;

  function openConfirmModal(opts) {
    const modal = $('modal-confirm-delete');
    if (!modal) return;
    if ($('cfm-del-icon')) $('cfm-del-icon').textContent = (opts && opts.icon) || '⚠️';
    if ($('cfm-del-title')) $('cfm-del-title').textContent = (opts && opts.title) || tr('cfm_del_title');
    if ($('cfm-del-message')) $('cfm-del-message').textContent = (opts && opts.message) || '';
    const itemEl = $('cfm-del-item');
    if (itemEl) {
      if (opts && opts.itemName) {
        itemEl.textContent = String(opts.itemName);
        itemEl.classList.remove('hidden');
      } else {
        itemEl.classList.add('hidden');
      }
    }
    if ($('btn-cfm-del-ok')) $('btn-cfm-del-ok').textContent = (opts && opts.confirmLabel) || tr('cfm_del_confirm');
    pendingConfirmCallback = (opts && typeof opts.onConfirm === 'function') ? opts.onConfirm : null;
    modal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    pendingConfirmCallback = null;
    const modal = $('modal-confirm-delete');
    if (modal) modal.classList.add('hidden');
  }

  function syncClsOpButtons() {
    const isMixed = Classroom.config.operation === 'mixed';
    const selected = Array.isArray(Classroom.config.operations) && Classroom.config.operations.length
      ? Classroom.config.operations
      : [Classroom.config.operation || 'mul'];
    document.querySelectorAll('#cls-op-row [data-cls-op]').forEach(function (btn) {
      const op = btn.getAttribute('data-cls-op');
      const active = op === 'mixed' ? isMixed : (!isMixed && selected.indexOf(op) !== -1);
      btn.classList.remove('active', 'selected');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) btn.classList.add('active');
    });
    const baseOp = isMixed ? 'mul' : (selected[0] || 'mul');
    Classroom.config.subOption = populateSubOptions(
      baseOp,
      $('cls-subopt-group'),
      $('cls-subopt-label'),
      $('cls-table-select'),
      Classroom.config.subOption
    );
    if (isMixed || selected.length > 1) {
      const lbl = $('cls-subopt-label');
      if (lbl) lbl.textContent = tr('col_op_table') + ' (1–10)';
    }
    if ($('cls-subopt-group')) $('cls-subopt-group').classList.remove('hidden');
  }

  const soloConfig = {
    operation: 'mul',
    selectedOps: ['mul'],
    subOption: 'all',
    duration: 30,
    untimed: false,
    control: 'mouse'
  };

  function syncSoloOpButtons() {
    const isMixed = soloConfig.operation === 'mixed';
    document.querySelectorAll('#solo-op-row [data-solo-op]').forEach(function (btn) {
      const op = btn.getAttribute('data-solo-op');
      const active = op === 'mixed'
        ? isMixed
        : (!isMixed && soloConfig.selectedOps.indexOf(op) !== -1);
      btn.classList.remove('active', 'selected');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) btn.classList.add('active');
    });
    soloConfig.subOption = populateSubOptions(
      isMixed ? 'mul' : (soloConfig.selectedOps[0] || 'mul'),
      $('solo-subopt-group'),
      $('solo-subopt-label'),
      $('solo-table-select'),
      soloConfig.subOption
    );
    if (isMixed || soloConfig.selectedOps.length > 1) {
      const lbl = $('solo-subopt-label');
      if (lbl) lbl.textContent = tr('col_op_table') + ' (1–10)';
    }
    $('solo-subopt-group').classList.remove('hidden');
  }

  function $(id) { return document.getElementById(id); }

  function isSoloModeScreen(screenId) {
    if (screenId === 'solo-hub' || screenId === 'shop' || screenId === 'avatar-studio') return true;
    if ((screenId === 'play' || screenId === 'turn-result') && currentSession && currentSession.mode === 'solo') return true;
    if (screenId === 'turn-result' && !currentSession && $('res-coins-box') && !$('res-coins-box').classList.contains('hidden')) return true;
    return false;
  }

  function showToast(msg, type) {
    const container = $('toast-container');
    if (!container) return;
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    container.appendChild(t);
    setTimeout(function () {
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.25s ease';
      setTimeout(function () { t.remove(); }, 280);
    }, 2400);
  }

  function flashScreen(colorClass) {
    const el = $('screen-flash');
    if (!el) return;
    el.className = 'screen-flash';
    void el.offsetWidth;
    el.classList.add(colorClass);
  }

  function showHugeEquation(eqFull, bridgeHint) {
    const ov = $('huge-equation-overlay');
    const txt = $('huge-eq-text');
    const hintBox = $('huge-eq-hint');
    const hintMath = $('huge-eq-hint-math');
    if (!ov || !txt) return;
    txt.textContent = eqFull;
    if (bridgeHint && hintBox && hintMath) {
      hintMath.textContent = bridgeHint;
      hintBox.classList.remove('hidden');
    } else if (hintBox) {
      hintBox.classList.add('hidden');
    }
    ov.classList.remove('hidden');
    clearTimeout(hugeEqTimeout);
    hugeEqTimeout = setTimeout(function () { ov.classList.add('hidden'); }, bridgeHint ? 1950 : 1550);
  }

  function hideHugeEquation() {
    clearTimeout(hugeEqTimeout);
    const ov = $('huge-equation-overlay');
    if (ov) ov.classList.add('hidden');
  }

  function applyUiTheme(themeId, silent) {
    const applied = Shop.setUiTheme(themeId);
    if (Auth && typeof Auth.saveTheme === 'function') Auth.saveTheme(applied);
    document.documentElement.setAttribute('data-ui-theme', applied);
    document.querySelectorAll('[data-ui-theme-pick]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-ui-theme-pick') === applied);
    });
    if (!silent) Sound.click();
  }

  function syncHeader() {
    const showCoins = isSoloModeScreen(currentScreen);

    if ($('drawer-solo-links')) $('drawer-solo-links').classList.toggle('hidden', !showCoins);

    // Sync pill (Cloud vs Local)
    const syncPill = $('header-sync-pill');
    if (syncPill) {
      const isCloud = Boolean(activeAppSession && activeAppSession.mode === 'solo-cloud');
      syncPill.textContent = isCloud ? tr('sync_cloud_ok') : tr('sync_local_only');
      syncPill.classList.toggle('sync-cloud', isCloud);
      syncPill.classList.toggle('sync-local', !isCloud);
    }

    // Active theme name inside header pill
    const hThemeLbl = $('header-theme-label');
    if (hThemeLbl) hThemeLbl.textContent = tr('theme_' + Shop.getUiTheme());

    // Role-specific logout label in slide-out drawer
    const drawerLogoutBtn = $('btn-drawer-logout');
    if (drawerLogoutBtn) {
      const isTeacherRole = Boolean(activeAppSession && activeAppSession.role === 'teacher');
      drawerLogoutBtn.textContent = isTeacherRole ? tr('t_logout_btn') : tr('logout_player');
    }

    syncHeaderViewSeg();
    mountHeaderAvatar();

    $('mute-icon').textContent = Sound.isMuted() ? '🔇' : '🔊';

    const mode = Shop.getRenderMode();
    // Hide the global header 2D/3D toggle in Studio & Shop so no duplicate toggle is ever visible!
    const hideHeaderRender = (currentScreen === 'avatar-studio' || currentScreen === 'shop');
    if ($('header-render-toggle')) $('header-render-toggle').classList.toggle('hidden', hideHeaderRender);
    document.querySelectorAll('.render-toggle').forEach(function (tw) { tw.setAttribute('data-mode', mode); });
    if ($('btn-render-2d')) $('btn-render-2d').classList.toggle('active', mode === '2d');
    if ($('btn-render-3d')) $('btn-render-3d').classList.toggle('active', mode === '3d');
    if ($('btn-studio-render-2d')) $('btn-studio-render-2d').classList.toggle('active', mode === '2d');
    if ($('btn-studio-render-3d')) $('btn-studio-render-3d').classList.toggle('active', mode === '3d');
    if ($('btn-shop-render-2d')) $('btn-shop-render-2d').classList.toggle('active', mode === '2d');
    if ($('btn-shop-render-3d')) $('btn-shop-render-3d').classList.toggle('active', mode === '3d');
    if ($('btn-shop-rot-auto')) $('btn-shop-rot-auto').classList.toggle('active', shopAutoSpin);

    document.querySelectorAll('[data-setting="render"] .seg-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-val') === mode);
    });
    document.querySelectorAll('[data-render-pick]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-render-pick') === mode);
    });
    Classroom.setConfig('render', mode);

    // Show explicit stop camera button ONLY while singleton camera stream is live
    const camLive = PoseTracker.hasLiveStream();
    const stopHeader = $('btn-stop-camera-header');
    if (stopHeader) stopHeader.classList.toggle('hidden', !camLive);
    const stopReady = $('btn-ready-stop-camera');
    if (stopReady) stopReady.classList.toggle('hidden', !camLive);

    syncTTSButton();
  }

  function syncTTSButton() {
    const btn = $('btn-tts-toggle');
    const icon = $('tts-toggle-icon');
    if (!btn || !icon) return;
    const on = Sound.isTTSEnabled();
    btn.classList.toggle('active', on);
    btn.classList.toggle('off', !on);
    btn.setAttribute('aria-pressed', String(on));
    icon.textContent = on ? '🗣️' : '🤐';
  }

  /* ---------------- Operation Sub-Options Helper (All 1–10 Fact Families!) ---------------- */
  function populateSubOptions(op, groupEl, labelEl, selectEl, currentVal) {
    if (op === 'mixed') {
      groupEl.classList.add('hidden');
      return 'all';
    }
    groupEl.classList.remove('hidden');
    selectEl.innerHTML = '';

    let prefix = tr('tbl_mul_prefix');
    if (op === 'mul') {
      labelEl.textContent = tr('tbl_mul_label');
      prefix = tr('tbl_mul_prefix');
    } else if (op === 'add') {
      labelEl.textContent = tr('tbl_add_label');
      prefix = tr('tbl_add_prefix');
    } else if (op === 'sub') {
      labelEl.textContent = tr('tbl_sub_label');
      prefix = tr('tbl_sub_prefix');
    } else if (op === 'div') {
      labelEl.textContent = tr('tbl_div_label');
      prefix = tr('tbl_div_prefix');
    }

    const opts = [['all', tr('tbl_all')]];
    for (let i = 1; i <= 10; i++) opts.push([String(i), prefix + i]);
    opts.forEach(function (o) {
      const el = document.createElement('option'); el.value = o[0]; el.textContent = o[1]; selectEl.appendChild(el);
    });

    let defaultVal = String(currentVal || 'all');
    if (!opts.some(function (o) { return o[0] === defaultVal; })) defaultVal = 'all';
    selectEl.value = defaultVal;
    return selectEl.value;
  }

  /* ---------------- Dual 2D / 3D Stage Manager ---------------- */
  function getStageConfigForMount(mountId) {
    if (mountId === 'home-stage-mount') return Shop.getDefaultConfig();
    if (currentSession && currentSession.mode === 'classroom') return Shop.getDefaultConfig();
    if (mountId === 'studio-stage-mount') {
      return Shop.getEquippedConfig({ forceCustomAvatar: true, customAvatar: draftAvatar });
    }
    if (mountId === 'shop-stage-mount' && previewState) {
      return Shop.getEquippedConfig(previewState.override);
    }
    return Shop.getEquippedConfig();
  }

  function mountStage(mountId) {
    const mount = $(mountId);
    if (!mount) return null;
    disposeStage();
    activeStageMountId = mountId;

    const desiredMode = Shop.getRenderMode();
    const use3D = desiredMode === '3d' && App.isWebGLAvailable && App.isWebGLAvailable();
    activeStage = use3D ? App.create3DRenderer(mount) : App.create2DRenderer(mount);

    if (activeStage && activeStage.updateConfig) {
      activeStage.updateConfig(getStageConfigForMount(mountId));
    }
    if (mountId === 'studio-stage-mount' && activeStage && activeStage.setInteractiveRotate) {
      activeStage.setInteractiveRotate(true, function (angleLabel) {
        const badge = $('studio-angle-badge');
        if (badge) badge.textContent = angleLabel;
      });
      activeStage.setAutoSpin(studioAutoSpin);
    }
    if (mountId === 'shop-stage-mount' && activeStage) {
      if (activeStage.setInteractiveRotate) {
        activeStage.setInteractiveRotate(true, function (angleLabel) {
          const badge = $('shop-angle-badge');
          if (badge) badge.textContent = angleLabel;
        });
      }
      if (activeStage.setAutoSpin) activeStage.setAutoSpin(shopAutoSpin);
      if (previewState && previewState.category === 'dances' && activeStage.setLoopDance) {
        activeStage.setLoopDance(previewState.item.id);
      }
    }
    return activeStage;
  }

  function disposeStage() {
    if (activeStage && activeStage.dispose) activeStage.dispose();
    activeStage = null;
    activeStageMountId = null;
  }

  function setRenderMode(mode, silent) {
    if (mode === '3d' && (!App.isWebGLAvailable || !App.isWebGLAvailable())) {
      showToast(tr('render_fallback_2d'), 'gold');
      mode = '2d';
    }
    Shop.setRenderMode(mode);
    syncHeader();
    if (!silent) Sound.click();
    if (activeStageMountId) mountStage(activeStageMountId);
  }

  /* ---------------- Screen Navigation & Camera Lifecycle ---------------- */
  function showScreen(screenId) {
    // Remember where student came from before entering the Rewards Shop
    if (screenId === 'shop' && currentScreen !== 'shop') {
      lastScreenBeforeShop = currentScreen || 'solo-hub';
      lastSoloViewBeforeShop = activeSoloView || 'play';
    }
    // Pause active timers/detection if leaving Play screen (CAMERA STREAM STAYS WARM!)
    if (currentScreen === 'play' && screenId !== 'play') {
      pauseActiveSession();
    }
    if (currentScreen === 'shop' && screenId !== 'shop') {
      clearShopPreview(true);
    }
    if (currentScreen === 'solo-hub' && screenId !== 'solo-hub') {
      stopDailyCountdown();
    }

    currentScreen = screenId;
    if (StateRestore && ['solo-hub', 'shop', 'avatar-studio', 'classroom-setup', 'teacher-hub'].indexOf(screenId) !== -1) {
      StateRestore.save('game', { entity: screenId });
    }
    document.querySelectorAll('.screen').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'screen-' + screenId);
    });

    $('theme-popover').classList.add('hidden');
    toggleMainDrawer(false);
    syncHeader();

    if (screenId === 'teacher-hub') {
      disposeStage();
      renderTeacherHub();
    } else if (screenId === 'classroom-setup') {
      disposeStage();
      renderClassroomSetup();
    } else if (screenId === 'classroom-ready') {
      disposeStage();
      renderClassroomReady();
    } else if (screenId === 'solo-hub') {
      disposeStage();
      renderSoloHub();
      mountHeaderAvatar();
    } else if (screenId === 'avatar-studio') {
      draftAvatar = Object.assign({}, Shop.getCustomAvatar());
      mountStage('studio-stage-mount');
      renderAvatarStudio();
    } else if (screenId === 'shop') {
      mountStage('shop-stage-mount');
      renderShop();
    } else if (screenId === 'leaderboard') {
      disposeStage();
      renderLeaderboard();
    }
  }

  /* ---------------- Classroom Setup, Rosters & Teacher Gate ---------------- */
  function renderSavedRosters() {
    const listWrap = $('saved-rosters-list');
    const rosters = Classroom.getSavedRosters();
    listWrap.innerHTML = '';

    if (rosters.length === 0) {
      listWrap.innerHTML = '<small class="muted-note">' + tr('rosters_empty') + '</small>';
      return;
    }

    rosters.forEach(function (r) {
      const wrap = document.createElement('div');
      wrap.className = 'roster-chip-wrap';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'roster-load-btn';
      loadBtn.textContent = '📂 ' + r.name + ' (' + r.students.length + ')';
      loadBtn.addEventListener('click', function () {
        Sound.click();
        Classroom.loadRoster(r.id);
        renderClassroomSetup();
        showToast(tr('roster_loaded_toast', { name: r.name }), 'success');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'roster-del-btn';
      delBtn.title = tr('title_delete_roster');
      delBtn.textContent = '×';
      delBtn.addEventListener('click', function () {
        Sound.click();
        pendingDeleteRosterId = r.id;
        $('delete-roster-name').textContent = r.name;
        const dDesc = $('delete-roster-desc');
        if (dDesc) dDesc.textContent = tr('modal_del_roster_desc', { name: r.name });
        $('modal-delete-roster').classList.remove('hidden');
      });

      wrap.append(loadBtn, delBtn);
      listWrap.appendChild(wrap);
    });
  }

  function renderClassroomSetup() {
    const chipsWrap = $('student-chips');
    $('student-count').textContent = String(Classroom.students.length);

    const isLinkedFromTeacher = Boolean(linkedClassComp && linkedClassComp.className);
    const clsBackBtn = $('btn-cls-back');
    if (clsBackBtn) {
      const isTeacherRole = activeAppSession && activeAppSession.role === 'teacher';
      clsBackBtn.textContent = (isLinkedFromTeacher || isTeacherRole) ? tr('t_back_to_teacher') : tr('nav_back_entry');
    }

    // Single Source of Truth: hide redundant standalone student card & show class name in title when linked!
    const titleEl = $('cls-setup-title');
    if (titleEl) {
      titleEl.textContent = isLinkedFromTeacher
        ? (tr('cls_setup_title') + ' — ' + linkedClassComp.className)
        : tr('cls_setup_title');
    }
    const stuCard = $('cls-students-card');
    const setupGrid = $('cls-setup-grid');
    const rosterSum = $('cls-linked-roster-summary');
    if (stuCard) stuCard.classList.toggle('hidden', isLinkedFromTeacher);
    if (setupGrid) setupGrid.classList.toggle('single-col', isLinkedFromTeacher);
    if (rosterSum) {
      if (isLinkedFromTeacher) {
        rosterSum.classList.remove('hidden');
        rosterSum.innerHTML = '<strong>👥 ' + escHtml(linkedClassComp.className) + ' (' + Classroom.students.length + '):</strong> ' +
          Classroom.students.map(function (s) { return '<span class="cls-sum-pill">' + escHtml(s.name) + '</span>'; }).join('');
      } else {
        rosterSum.classList.add('hidden');
      }
    }

    if (Classroom.students.length === 0) {
      chipsWrap.innerHTML = '<p class="empty-hint">' + tr('cls_empty_hint') + '</p>';
    } else {
      chipsWrap.innerHTML = '';
      Classroom.students.forEach(function (stu, idx) {
        const chip = document.createElement('div');
        chip.className = 'student-chip';

        const num = document.createElement('span');
        num.className = 'chip-order';
        num.textContent = String(idx + 1);

        const nm = document.createElement('span');
        nm.textContent = stu.name;

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'chip-del';
        del.title = tr('title_delete');
        del.textContent = '×';
        del.addEventListener('click', function () {
          Sound.click();
          openConfirmModal({
            icon: '🗑️',
            title: tr('cfm_del_student_title'),
            message: tr('cfm_del_student_msg'),
            itemName: stu.name,
            confirmLabel: tr('cfm_del_confirm'),
            onConfirm: function () {
              Classroom.removeStudent(stu.id);
              renderClassroomSetup();
            }
          });
        });

        chip.append(num, nm, del);
        chipsWrap.appendChild(chip);
      });
    }

    syncClsOpButtons();
    $('cls-rounds-input').value = String(Classroom.config.rounds);
    $('cls-duration-input').value = String(Classroom.config.duration);
    syncPresetPills('[data-setting="rounds"]', Classroom.config.rounds);
    syncPresetPills('[data-setting="duration"]', Classroom.config.duration);
    renderSavedRosters();
  }

  function syncPresetPills(selector, value) {
    document.querySelectorAll(selector + ' .seg-btn').forEach(function (b) {
      const isAct = Number(b.getAttribute('data-val')) === Number(value);
      b.classList.remove('active', 'selected');
      b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) b.classList.add('active');
    });
  }

  function renderClassroomReady() {
    const stu = Classroom.getCurrentStudent();
    if (!stu) { showScreen('classroom-setup'); return; }

    $('ready-round-pill').textContent = tr('ready_round_pill', { r: Classroom.currentRound, total: Classroom.config.rounds });
    $('ready-control-pill').textContent = Classroom.config.control === 'camera'
      ? tr('cls_ctrl_camera')
      : tr('cls_ctrl_mouse');
    $('ready-table-pill').textContent = Classroom.getOperationLabel(
      Classroom.config.operation,
      Classroom.config.subOption,
      Classroom.getOperationsList ? Classroom.getOperationsList() : null
    );
    $('ready-duration').textContent = String(Classroom.config.duration);

    $('ready-student-name').textContent = stu.name;
    $('btn-go-student-name').textContent = stu.name;

    const prevRankBox = $('ready-prev-rank');
    if (Classroom.currentRound >= 2 && stu.prevRoundRank) {
      prevRankBox.classList.remove('hidden');
      const medal = stu.prevRoundRank === 1 ? '🥇' : (stu.prevRoundRank === 2 ? '🥈' : (stu.prevRoundRank === 3 ? '🥉' : '🏅'));
      $('ready-rank-icon').textContent = medal;
      $('ready-rank-text').textContent = tr('ready_prev_rank', { rank: stu.prevRoundRank, score: stu.totalScore });
    } else {
      prevRankBox.classList.add('hidden');
    }

    // Warm Camera Preview on Teacher Ready Gate (ZERO repeated permission popups!)
    const camPanel = $('ready-camera-panel');
    if (Classroom.config.control === 'camera') {
      camPanel.classList.remove('hidden');
      if (PoseTracker.isStreamAlive()) {
        PoseTracker.attachPreview($('ready-pose-preview'));
        $('ready-camera-status').textContent = tr('ready_cam_ready');
      } else {
        $('ready-camera-status').textContent = tr('ready_cam_warming');
        PoseTracker.warmUp({
          previewEl: $('ready-pose-preview'),
          onError: function (msg) { $('ready-camera-status').textContent = msg; }
        }).then(function (ok) {
          if (ok && currentScreen === 'classroom-ready') {
            $('ready-camera-status').textContent = tr('ready_cam_ready');
          }
        });
      }
    } else {
      camPanel.classList.add('hidden');
    }

    const queueList = $('ready-queue-list');
    queueList.innerHTML = '';
    Classroom.getRoundQueue().forEach(function (entry, idx) {
      const q = document.createElement('span');
      q.className = 'queue-item ' + entry.status;
      q.textContent = (entry.status === 'done' ? '✓ ' : (idx + 1) + '. ') + entry.student.name;
      queueList.appendChild(q);
    });
  }

  function finishClassroomEarlyToLeaderboard() {
    if (currentSession && currentSession.mode === 'classroom') {
      Classroom.recordTurnScore(currentSession.score, {
        correct: currentSession.correct || 0,
        wrong: currentSession.wrong || 0,
        totalTimeMs: currentSession.totalResponseMs || 0
      });
      pauseActiveSession();
      currentSession = null;
    }
    Classroom.finishEarlyToLeaderboard();
    // Keep camera stream warm in case teacher immediately replays!
    PoseTracker.setDetectionPaused(true);
    Sound.victory();
    showScreen('leaderboard');
  }

  /* ---------------- Solo Hub ---------------- */
  function openDeleteAccountModal(profile) {
    pendingDeleteProfileId = profile.id;
    $('delete-modal-name').textContent = profile.name;
    const dDesc = $('delete-modal-desc');
    if (dDesc) dDesc.textContent = tr('modal_del_acc_desc', { name: profile.name });
    $('modal-delete-account').classList.remove('hidden');
  }

  function closeDeleteAccountModal() {
    pendingDeleteProfileId = null;
    $('modal-delete-account').classList.add('hidden');
  }

  function stopDailyCountdown() {
    if (dailyCountdownInterval) {
      clearInterval(dailyCountdownInterval);
      dailyCountdownInterval = null;
    }
  }

  function startDailyCountdown() {
    stopDailyCountdown();
    const timerEl = $('daily-countdown-timer');
    if (!timerEl || !Coach) return;
    timerEl.textContent = Coach.getCountdownToTomorrow();
    dailyCountdownInterval = setInterval(function () {
      const el = $('daily-countdown-timer');
      if (!el || currentScreen !== 'solo-hub') { stopDailyCountdown(); return; }
      el.textContent = Coach.getCountdownToTomorrow();
    }, 1000);
  }

  function renderDailyChallengeAndCoach(profile) {
    if (!Coach) return;
    const dc = Coach.getDailyChallenge(profile);
    const pct = Math.min(100, Math.round((dc.progress / dc.goal) * 100));

    if ($('daily-reward-badge')) $('daily-reward-badge').textContent = tr('daily_reward_badge', { n: dc.reward });
    if ($('daily-progress-text')) $('daily-progress-text').textContent = tr('daily_progress_fmt', { p: dc.progress, g: dc.goal });
    if ($('daily-streak-pill')) $('daily-streak-pill').textContent = tr('streak_days_badge', { n: dc.streak });
    if ($('daily-bar-fill')) $('daily-bar-fill').style.width = pct + '%';

    const activeBox = $('daily-active-actions');
    const doneBox = $('daily-completed-box');
    if (dc.completed) {
      if (activeBox) activeBox.classList.add('hidden');
      if (doneBox) doneBox.classList.remove('hidden');
      startDailyCountdown();
    } else {
      if (activeBox) activeBox.classList.remove('hidden');
      if (doneBox) doneBox.classList.add('hidden');
      stopDailyCountdown();
    }

    // Smart Mental Math Coach card (js/smart_coach.js — fluency tiers, inverse diagnosis, tricks, spaced repetition)
    const smartMount = $('smart-coach-mount');
    if (SmartCoach && smartMount) {
      SmartCoach.renderCoachCard(smartMount, profile.id, function (rec) {
        Sound.start();
        launchTargetedSoloSession(rec.op, String(rec.table), 45, false, false);
      });
    }

    // Adaptive Coach Insights + Compact Competency Strip on Play View
    const insights = Coach.buildCoachInsights(profile, tr);
    const kpiNow = Coach.getOverallKPIs(profile);
    const tierBadge = $('play-coach-tier');
    const barFill = $('play-coach-bar-fill');
    const tipLine = $('coach-tip-line');
    if (SmartCoach && !profile.isVirtual) {
      const rec = SmartCoach.getRecommendation(profile.id);
      if (tierBadge) {
        tierBadge.textContent = SmartCoach.tierLabel(rec.tier);
        tierBadge.className = 'sc-tier-badge tier-' + rec.tier;
      }
      if (tipLine) tipLine.textContent = rec.message || rec.tip || '';
      if (barFill) {
        const pctTier = rec.tier === 'genius' ? 100 : (rec.tier === 'proficient' ? Math.max(78, kpiNow.accuracy || 78) : Math.max(15, kpiNow.accuracy || 15));
        barFill.style.width = Math.min(100, pctTier) + '%';
      }
    } else {
      if (tierBadge) {
        tierBadge.textContent = kpiNow.accuracy >= 85 ? tr('status_mastered') : tr('status_improving');
        tierBadge.className = 'sc-tier-badge ' + (kpiNow.accuracy >= 85 ? 'tier-proficient' : 'tier-learning');
      }
      if (tipLine && insights.messages && insights.messages[0]) {
        tipLine.textContent = insights.messages[0].text;
      }
      if (barFill) barFill.style.width = Math.max(12, kpiNow.accuracy || 12) + '%';
    }
    const msgWrap = $('coach-messages-list');
    if (msgWrap) {
      msgWrap.innerHTML = '';
      insights.messages.forEach(function (m) {
        const div = document.createElement('div');
        div.className = 'coach-msg ' + (m.tone || '');
        div.textContent = m.text;
        msgWrap.appendChild(div);
      });
    }

    const chWrap = $('coach-challenges-grid');
    if (chWrap) {
      chWrap.innerHTML = '';
      insights.challenges.forEach(function (ch) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'coach-ch-btn';
        btn.innerHTML = '<span class="coach-ch-icon">' + ch.icon + '</span><span><strong>' + ch.title + '</strong><small>' + ch.sub + '</small></span>';
        btn.addEventListener('click', function () {
          Sound.start();
          launchTargetedSoloSession(ch.op, ch.subOption, ch.duration, ch.untimed, false);
        });
        chWrap.appendChild(btn);
      });
    }
  }

  function renderAnalyticsDashboard(profile) {
    if (!Coach) return;
    const kpi = Coach.getOverallKPIs(profile);
    if ($('kpi-total')) $('kpi-total').textContent = String(kpi.attempts);
    if ($('kpi-acc')) $('kpi-acc').textContent = kpi.accuracy + '%';
    if ($('kpi-speed')) $('kpi-speed').textContent = tr('speed_unit_sec', { s: kpi.avgSpeedSec });
    if ($('kpi-streak')) $('kpi-streak').textContent = String(kpi.streak);

    const displayName = (profile && !profile.isVirtual && profile.name)
      ? profile.name
      : ((activeAppSession && activeAppSession.displayName) || tr('default_hero'));
    const reportMeta = $('report-student-meta');
    if (reportMeta) {
      const todayStr = new Date().toISOString().slice(0, 10);
      reportMeta.textContent = tr('report_title') + ' • ' + displayName + ' • ' + todayStr;
    }

    const opRows = Coach.getOperationRows(profile);
    const histAll = Coach.getHistory(profile, 30);

    Coach.renderLineChartSVG($('analytics-line-chart'), histAll, tr);
    Coach.renderBarChartSVG($('analytics-bar-chart'), opRows, tr);

    // Heatmap 1-10
    document.querySelectorAll('[data-heatmap-op]').forEach(function (btn) {
      const isAct = btn.getAttribute('data-heatmap-op') === activeHeatmapOp;
      btn.classList.remove('active', 'selected');
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) btn.classList.add('active');
    });
    const hmGrid = $('tables-heatmap-grid');
    if (hmGrid) {
      const cells = Coach.getTableHeatmap(profile, activeHeatmapOp);
      hmGrid.innerHTML = '';
      cells.forEach(function (c) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hm-cell st-' + c.status;
        btn.innerHTML = '<strong>' + c.table + '</strong><small>' + (c.attempts > 0 ? (c.accuracy + '%') : '—') + '</small>';
        btn.title = tr('op_name_' + activeHeatmapOp) + ' ' + c.table + ': ' + c.correct + '/' + c.attempts;
        btn.addEventListener('click', function () {
          Sound.start();
          launchTargetedSoloSession(activeHeatmapOp, String(c.table), 45, false, false);
        });
        hmGrid.appendChild(btn);
      });
    }

    // Operations Breakdown Table
    const opsTbody = $('ops-breakdown-tbody');
    if (opsTbody) {
      opsTbody.innerHTML = opRows.map(function (r) {
        const stKey = r.status === 'mastered' ? 'status_mastered' : (r.status === 'improving' ? 'status_improving' : (r.status === 'needs' ? 'status_needs' : 'status_none'));
        return '<tr>' +
          '<td><strong>' + r.symbol + ' ' + tr('op_name_' + r.op) + '</strong></td>' +
          '<td>' + r.attempts + '</td>' +
          '<td>' + r.correct + '</td>' +
          '<td>' + r.wrong + '</td>' +
          '<td><strong>' + (r.attempts > 0 ? (r.accuracy + '%') : '—') + '</strong></td>' +
          '<td>' + (r.attempts > 0 ? tr('speed_unit_sec', { s: r.avgSpeedSec }) : '—') + '</td>' +
          '<td><span class="status-pill st-' + r.status + '">' + tr(stKey) + '</span></td>' +
        '</tr>';
      }).join('');
    }

    // Recent Sessions Log Table (last 15)
    const histTbody = $('sessions-history-tbody');
    if (histTbody) {
      const recent = histAll.slice(0, 15);
      if (recent.length === 0) {
        histTbody.innerHTML = '<tr><td colspan="6" style="padding:16px;color:var(--text-muted);font-weight:700;">' + tr('history_empty') + '</td></tr>';
      } else {
        histTbody.innerHTML = recent.map(function (h) {
          const opLbl = Classroom.getOperationLabel(h.op || 'mixed', h.table || 'all');
          return '<tr>' +
            '<td>' + (h.date || '') + '</td>' +
            '<td>' + opLbl + '</td>' +
            '<td>' + h.attempts + '</td>' +
            '<td>' + h.correct + '</td>' +
            '<td><strong>' + h.accuracy + '%</strong></td>' +
            '<td>' + tr('speed_unit_sec', { s: h.avgSpeedSec }) + '</td>' +
          '</tr>';
        }).join('');
      }
    }
  }

  function renderSoloHub() {
    const profile = Shop.getActiveProfile();
    $('solo-coins').textContent = String(profile.coins);

    const kpi = Coach ? Coach.getOverallKPIs(profile) : { accuracy: 0, streak: 0 };
    const masteredCount = Shop.getMasteredCount();
    $('solo-owned-summary').textContent = Shop.getTotalOwnedCount() + '/' + Shop.TOTAL_ITEMS;

    // Populate Single-Row Player Summary Strip (Identity/Avatar lives in Top Header!)
    const bStreak = $('solo-banner-streak');
    if (bStreak) bStreak.textContent = tr('streak_days_badge', { n: kpi.streak || 0 });
    const bStats = $('solo-banner-stats');
    if (bStats) bStats.textContent = tr('student_stats_inline', { acc: kpi.accuracy || 0, m: masteredCount });
    const bModel = $('solo-banner-model');
    if (bModel) {
      const cfg = Shop.getEquippedConfig();
      if (cfg.customAvatar && AvatarBuilder) {
        const sp = AvatarBuilder.findSpecies(cfg.customAvatar.species);
        const spLabel = (I18n && I18n.avatarSpeciesLabel) ? I18n.avatarSpeciesLabel(sp.id, sp.label) : sp.label;
        bModel.textContent = sp.icon + ' ' + spLabel;
      } else {
        bModel.textContent = cfg.theme.icon + ' ' + itemNameT(cfg.theme);
      }
    }

    syncSoloOpButtons();
    $('solo-duration-input').value = String(soloConfig.duration);
    $('solo-untimed-toggle').checked = !!soloConfig.untimed;
    $('solo-duration-group').classList.toggle('hidden', !!soloConfig.untimed);
    syncPresetPills('[data-solo-setting="duration"]', soloConfig.duration);

    const affordableCount = Shop.getAffordableUnownedCount();
    const promoBadge = $('solo-shop-promo-badge');
    if (affordableCount > 0 && !profile.isVirtual) {
      promoBadge.textContent = tr('promo_new_items', { n: affordableCount });
      promoBadge.classList.remove('hidden');
    } else {
      promoBadge.classList.add('hidden');
    }

    renderDailyChallengeAndCoach(profile);
    renderAnalyticsDashboard(profile);
    renderTeacherMissionBanner();

    // Sync active 2D/3D toggle inside Quick Practice Setup
    const curRender = Shop.getRenderMode();
    document.querySelectorAll('[data-render-pick]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-render-pick') === curRender);
    });

    // Ensure active tabbed view stays crisp
    switchSoloView(activeSoloView);

    const daily = Shop.getDailyMissions();
    $('daily-missions-date').textContent = tr('mission_date', { date: daily.date });
    const mGrid = $('daily-missions-grid');
    mGrid.innerHTML = '';
    daily.list.forEach(function (m) {
      const done = m.progress >= m.target;
      const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
      const card = document.createElement('div');
      card.className = 'mission-card' + (done ? ' done' : '');
      let footAction = '';
      if (m.claimed) footAction = '<span style="color:var(--green-dark);font-weight:900;">' + tr('mission_claimed') + '</span>';
      else if (done) footAction = '<button type="button" class="btn btn-cta btn-sm" data-claim-mission="' + m.id + '">' + tr('mission_claim_btn') + '</button>';
      else footAction = '<span>' + m.progress + ' / ' + m.target + '</span>';

      card.innerHTML =
        '<div class="mission-head"><span class="mission-title">' + missionTitleT(m) + '</span><span class="mission-reward">+' + m.reward + ' 🪙</span></div>' +
        '<div class="mission-bar"><div class="mission-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="mission-foot"><span>' + pct + '%</span>' + footAction + '</div>';

      const claimBtn = card.querySelector('[data-claim-mission]');
      if (claimBtn) {
        claimBtn.addEventListener('click', function () {
          const res = Shop.claimMission(m.id);
          if (res.ok) {
            Sound.mastery();
            showToast(tr('mission_claimed_toast', { n: res.reward }), 'gold');
            syncHeader(); renderSoloHub();
          }
        });
      }
      mGrid.appendChild(card);
    });

    const bGrid = $('mastery-badges-grid');
    bGrid.innerHTML = '';
    const opStats = Shop.getOpMasteryStats(activeMasteryOp);
    const opSym = activeMasteryOp === 'add' ? '+' : (activeMasteryOp === 'sub' ? '-' : (activeMasteryOp === 'div' ? '÷' : '×'));
    document.querySelectorAll('[data-mastery-op]').forEach(function (btn) {
      const isAct = btn.getAttribute('data-mastery-op') === activeMasteryOp;
      btn.classList.remove('active', 'selected');
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) btn.classList.add('active');
    });
    for (let t = 1; t <= 10; t++) {
      const stat = opStats[String(t)] || { correct: 0, streak: 0, mastered: false };
      const pct = stat.mastered ? 100 : Math.min(95, Math.max(Math.round((stat.streak / 6) * 100), Math.round((stat.correct / 8) * 100)));
      const card = document.createElement('div');
      card.className = 'table-badge-card' + (stat.mastered ? ' mastered' : '');
      card.innerHTML =
        '<span class="tb-icon">' + (stat.mastered ? '🏅' : '🔒') + '</span>' +
        '<span class="tb-title" dir="ltr">' + opSym + ' ' + t + '</span>' +
        '<div class="tb-bar"><div class="tb-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="tb-sub">' + (stat.mastered ? tr('mastery_done') : tr('mastery_prog', { c: stat.correct, s: stat.streak })) + '</span>';
      bGrid.appendChild(card);
    }
  }

  /* ---------------- Full Custom Avatar Studio (SOLO ONLY) ---------------- */
  function refreshStudioPreview() {
    if (activeStage && activeStageMountId === 'studio-stage-mount') {
      activeStage.updateConfig(Shop.getEquippedConfig({ forceCustomAvatar: true, customAvatar: draftAvatar }));
    }
  }

  function buildPartSection(title, propKey, list) {
    const sec = document.createElement('div');
    sec.className = 'studio-section';
    const h = document.createElement('h4'); h.textContent = title;
    const grid = document.createElement('div'); grid.className = 'avatar-part-grid';

    list.forEach(function (opt) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-part-btn' + (draftAvatar[propKey] === opt.id ? ' active' : '');
      const lbl = (I18n && I18n.avatarPartLabel) ? I18n.avatarPartLabel(propKey, opt.id, opt.label) : opt.label;
      btn.innerHTML = '<span class="part-icon">' + opt.icon + '</span><span>' + lbl + '</span>';
      btn.addEventListener('click', function () {
        Sound.click();
        draftAvatar[propKey] = opt.id;
        refreshStudioPreview();
        renderAvatarStudio();
      });
      grid.appendChild(btn);
    });

    sec.append(h, grid);
    return sec;
  }

  function buildColorSection(title, propKey, swatches) {
    const sec = document.createElement('div');
    sec.className = 'studio-section';
    const h = document.createElement('h4'); h.textContent = title;
    const row = document.createElement('div'); row.className = 'color-picker-row';

    swatches.forEach(function (hex) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'color-swatch-btn' + (draftAvatar[propKey].toLowerCase() === hex.toLowerCase() ? ' active' : '');
      sw.style.backgroundColor = hex;
      sw.title = hex;
      sw.addEventListener('click', function () {
        Sound.click();
        draftAvatar[propKey] = hex;
        refreshStudioPreview();
        renderAvatarStudio();
      });
      row.appendChild(sw);
    });

    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'native-color-input';
    picker.value = draftAvatar[propKey];
    picker.title = tr('studio_pick_color');
    picker.addEventListener('input', function (e) {
      draftAvatar[propKey] = e.target.value;
      refreshStudioPreview();
    });
    row.appendChild(picker);

    sec.append(h, row);
    return sec;
  }

  function renderAvatarStudio() {
    document.querySelectorAll('.studio-tab').forEach(function (tab) {
      tab.classList.toggle('active', tab.getAttribute('data-avatar-tab') === activeAvatarTab);
    });

    const area = $('studio-options-area');
    area.innerHTML = '';

    if (activeAvatarTab === 'species') {
      AvatarBuilder.SPECIES_GROUPS.forEach(function (grp) {
        const sec = document.createElement('div');
        sec.className = 'studio-section';
        const h = document.createElement('h4');
        h.textContent = (I18n && I18n.avatarGroupLabel) ? I18n.avatarGroupLabel(grp.id, grp.label) : grp.label;
        const grid = document.createElement('div'); grid.className = 'avatar-part-grid';
        grp.items.forEach(function (sp) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'avatar-part-btn' + (draftAvatar.species === sp.id ? ' active' : '');
          const spLbl = (I18n && I18n.avatarSpeciesLabel) ? I18n.avatarSpeciesLabel(sp.id, sp.label) : sp.label;
          btn.innerHTML = '<span class="part-icon">' + sp.icon + '</span><span>' + spLbl + '</span>';
          btn.addEventListener('click', function () {
            Sound.click();
            draftAvatar = AvatarBuilder.applySpeciesPreset(draftAvatar, sp.id);
            refreshStudioPreview();
            renderAvatarStudio();
            if (activeStage) activeStage.playBurst();
          });
          grid.appendChild(btn);
        });
        sec.append(h, grid);
        area.appendChild(sec);
      });
    } else if (activeAvatarTab === 'head') {
      area.appendChild(buildPartSection(tr('studio_sec_head_shape'), 'headShape', AvatarBuilder.OPTIONS.headShape));
      area.appendChild(buildPartSection(tr('studio_sec_ears'), 'ears', AvatarBuilder.OPTIONS.ears));
      area.appendChild(buildPartSection(tr('studio_sec_eyes'), 'eyes', AvatarBuilder.OPTIONS.eyes));
      area.appendChild(buildPartSection(tr('studio_sec_headgear'), 'headgear', AvatarBuilder.OPTIONS.headgear));
    } else if (activeAvatarTab === 'body') {
      area.appendChild(buildPartSection(tr('studio_sec_legs'), 'legLength', AvatarBuilder.OPTIONS.legLength));
      area.appendChild(buildPartSection(tr('studio_sec_body'), 'bodyStyle', AvatarBuilder.OPTIONS.bodyStyle));
    } else if (activeAvatarTab === 'back') {
      area.appendChild(buildPartSection(tr('studio_sec_back'), 'backProp', AvatarBuilder.OPTIONS.backProp));
    } else {
      area.appendChild(buildColorSection(tr('studio_col_skin'), 'skinColor', AvatarBuilder.COLOR_SWATCHES.skinColor));
      area.appendChild(buildColorSection(tr('studio_col_outfit'), 'outfitColor', AvatarBuilder.COLOR_SWATCHES.outfitColor));
      area.appendChild(buildColorSection(tr('studio_col_secondary'), 'secondaryColor', AvatarBuilder.COLOR_SWATCHES.secondaryColor));
      area.appendChild(buildColorSection(tr('studio_col_shoe'), 'shoeColor', AvatarBuilder.COLOR_SWATCHES.shoeColor));
    }

    const statusBadge = $('avatar-status-badge');
    if (statusBadge) {
      const activeCustom = Shop.isUsingCustomAvatar();
      statusBadge.classList.toggle('hidden', !activeCustom);
      if (activeCustom) statusBadge.textContent = tr('studio_status_active');
    }
  }

  /* ---------------- Mega Shop (80 Items) & Live Preview ---------------- */
  function clearShopPreview(skipRender) {
    previewState = null;
    if (activeStage) {
      if (activeStage.setLoopDance) activeStage.setLoopDance(null);
      if (activeStageMountId === 'shop-stage-mount') activeStage.updateConfig(Shop.getEquippedConfig());
    }
    if (!skipRender && currentScreen === 'shop') renderShop();
  }

  function startShopPreview(category, item) {
    const override = {};
    if (category === 'themes') override.theme = item.id;
    else if (category === 'dances') override.dance = item.id;
    else if (category === 'stages') override.stage = item.id;
    else if (category === 'accessories') override.accessory = item.id;
    else if (category === 'effects') override.effect = item.id;
    else if (category === 'frames') override.frame = item.id;

    previewState = { category: category, item: item, override: override };
    if (category === 'dances') Shop.trackDanceTried(item.id);

    if (activeStage && activeStageMountId === 'shop-stage-mount') {
      try {
        activeStage.updateConfig(Shop.getEquippedConfig(override));
        if (category === 'dances') {
          if (activeStage.setLoopDance) activeStage.setLoopDance(item.id);
          if (activeStage.playDance) activeStage.playDance(item.id);
        } else {
          if (activeStage.setLoopDance) activeStage.setLoopDance(null);
          if (activeStage.playBurst) activeStage.playBurst();
        }
      } catch (err) {
        console.warn('[SHOP PREVIEW] err:', err);
      }
    }
    if (category === 'effects' && item.id === 'fx-chime-pro' && Sound && Sound.streak) Sound.streak();
    else if (Sound && Sound.click) Sound.click();
    renderShop();
  }

  function renderShop() {
    const profile = Shop.getActiveProfile();
    $('shop-coins').textContent = String(profile.coins);
    if ($('shop-coins-sticky-val')) $('shop-coins-sticky-val').textContent = '🪙 ' + String(profile.coins);
    $('shop-preview-profile').textContent = profile.name;

    const prevBadge = $('live-preview-badge');
    const prevActions = $('live-preview-actions');
    const btnPrevBuy = $('btn-preview-buy');
    const btnPrevEquip = $('btn-preview-equip');

    if (previewState) {
      const cat = previewState.category, it = previewState.item;
      const owned = Shop.isOwned(cat, it.id);
      const equipped = Shop.isEquipped(cat, it.id);
      const dispName = itemNameT(it);

      prevBadge.classList.remove('hidden');
      $('live-preview-name').textContent = dispName;
      const rEl = $('live-preview-rarity');
      rEl.textContent = Shop.getRarityLabel(it.rarity);
      rEl.className = 'rarity-pill rarity-' + (it.rarity || 'common');

      prevActions.classList.remove('hidden');
      if (equipped) { btnPrevBuy.classList.add('hidden'); btnPrevEquip.classList.add('hidden'); }
      else if (owned) { btnPrevBuy.classList.add('hidden'); btnPrevEquip.classList.remove('hidden'); btnPrevEquip.textContent = tr('shop_equip_named', { name: dispName }); }
      else { btnPrevEquip.classList.add('hidden'); btnPrevBuy.classList.remove('hidden'); btnPrevBuy.textContent = tr('shop_buy_price', { price: it.price }); btnPrevBuy.disabled = profile.coins < it.price; }
    } else {
      prevBadge.classList.add('hidden'); prevActions.classList.add('hidden');
      if (activeStage && activeStageMountId === 'shop-stage-mount') activeStage.updateConfig(Shop.getEquippedConfig());
    }

    document.querySelectorAll('.shop-tab').forEach(function (tab) {
      const isAct = tab.getAttribute('data-tab') === activeShopTab;
      tab.classList.remove('active', 'selected');
      tab.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) tab.classList.add('active');
    });
    document.querySelectorAll('.filter-chip[data-filter]').forEach(function (ch) {
      const isAct = ch.getAttribute('data-filter') === activeShopFilter;
      ch.classList.remove('active', 'selected');
      ch.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) ch.classList.add('active');
    });
    document.querySelectorAll('.filter-chip[data-rarity-filter]').forEach(function (ch) {
      const isAct = ch.getAttribute('data-rarity-filter') === activeShopRarity;
      ch.classList.remove('active', 'selected');
      ch.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (isAct) ch.classList.add('active');
    });
    $('btn-remove-accessory').classList.toggle('hidden', activeShopTab !== 'accessories' || profile.equipped.accessory === 'none');

    // Highlighted Daily Featured / Recommended Card
    const featBox = $('shop-daily-featured');
    if (featBox && typeof Shop.getDailyFeaturedItem === 'function') {
      const feat = Shop.getDailyFeaturedItem();
      if (feat && feat.item) {
        const fOwned = Shop.isOwned(feat.category, feat.item.id);
        const fName = itemNameT(feat.item);
        const fDesc = itemDescT(feat.item);
        const fRarity = Shop.getRarityLabel(feat.item.rarity);
        const dPrice = typeof feat.discountPrice === 'number' ? feat.discountPrice : feat.item.price;
        featBox.classList.remove('hidden');
        featBox.innerHTML =
          '<div class="sfc-badge">' + escHtml(tr('shop_deal_badge')) + '</div>' +
          '<div class="sfc-main">' +
            '<span class="sfc-icon">' + escHtml(feat.item.icon) + '</span>' +
            '<div class="sfc-text">' +
              '<strong>' + escHtml(fName) + ' <span class="rarity-pill rarity-' + escHtml(feat.item.rarity || 'rare') + '">' + escHtml(fRarity) + '</span>' +
              (dPrice < feat.item.price ? (' <span class="sfc-discount-pill">−20%</span>') : '') + '</strong>' +
              '<small>' + escHtml(fDesc) + '</small>' +
            '</div>' +
          '</div>' +
          '<div class="sfc-actions">' +
            '<button type="button" id="btn-feat-preview" class="btn btn-secondary btn-sm">' + escHtml(tr('shop_featured_preview')) + '</button>' +
            '<button type="button" id="btn-feat-buy" class="btn btn-cta btn-sm">' + escHtml(fOwned ? tr('shop_equip') : tr('shop_buy_price', { price: dPrice })) + '</button>' +
          '</div>';
        const fp = $('btn-feat-preview');
        if (fp) fp.addEventListener('click', function () {
          activeShopTab = feat.category;
          startShopPreview(feat.category, feat.item);
        });
        const fb = $('btn-feat-buy');
        if (fb) {
          if (!fOwned && profile.coins < dPrice) fb.disabled = true;
          fb.addEventListener('click', function () { handleShopPurchaseOrEquip(feat.category, feat.item, dPrice); });
        }
      } else {
        featBox.classList.add('hidden');
      }
    }

    const items = (Shop.CATALOG[activeShopTab] || []).filter(function (item) {
      const owned = Shop.isOwned(activeShopTab, item.id);
      if (activeShopFilter === 'owned' && !owned) return false;
      if (activeShopFilter === 'unowned' && owned) return false;
      if (activeShopRarity !== 'all' && item.rarity !== activeShopRarity) return false;
      return true;
    });

    const grid = $('shop-items-grid');
    grid.innerHTML = '';
    if (items.length === 0) {
      grid.innerHTML = '<p class="empty-hint" style="grid-column:1/-1;">' + tr('shop_no_items_filter') + '</p>';
      return;
    }

    items.forEach(function (item) {
      const owned = Shop.isOwned(activeShopTab, item.id);
      const equipped = Shop.isEquipped(activeShopTab, item.id) && !(activeShopTab === 'themes' && Shop.isUsingCustomAvatar());
      const isPreviewing = previewState && previewState.category === activeShopTab && previewState.item.id === item.id;

      const card = document.createElement('div');
      card.className = 'shop-item-card' + (equipped ? ' equipped' : '') + (isPreviewing ? ' previewing' : '');
      card.addEventListener('click', function () { startShopPreview(activeShopTab, item); });

      const rarityPill = document.createElement('span');
      rarityPill.className = 'rarity-pill rarity-' + (item.rarity || 'common');
      rarityPill.textContent = Shop.getRarityLabel(item.rarity);

      const icon = document.createElement('div');
      icon.className = 'shop-item-icon'; icon.textContent = item.icon;

      let swatchBar = null;
      if (item.colors) {
        swatchBar = document.createElement('span'); swatchBar.className = 'item-swatch-bar';
        swatchBar.style.background = 'linear-gradient(90deg,' + item.colors.primary + ',' + item.colors.secondary + ',' + item.colors.accent + ')';
      } else if (item.palette) {
        swatchBar = document.createElement('span'); swatchBar.className = 'item-swatch-bar';
        swatchBar.style.background = 'linear-gradient(90deg,' + item.palette.skyTop + ',' + item.palette.ground + ',' + item.palette.platform + ')';
      }

      const name = document.createElement('div'); name.className = 'shop-item-name'; name.textContent = itemNameT(item);
      const desc = document.createElement('div'); desc.className = 'shop-item-desc'; desc.textContent = itemDescT(item);

      const isBooster = activeShopTab === 'boosters' || Boolean(item.consumable);
      const boosterQty = isBooster && Shop.getBoosterCount ? Shop.getBoosterCount(item.id) : 0;
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'shop-item-btn';
      if (isBooster) {
        btn.classList.add('buy');
        btn.textContent = tr('shop_buy_qty', { price: item.price }) + (boosterQty > 0 ? (' • ' + tr('shop_owned_qty', { n: boosterQty })) : '');
        if (profile.coins < item.price) btn.disabled = true;
      } else if (equipped) { btn.classList.add('equipped'); btn.textContent = tr('shop_equipped_now'); }
      else if (owned) { btn.classList.add('equip'); btn.textContent = tr('shop_equip'); }
      else { btn.classList.add('buy'); btn.textContent = tr('shop_buy_price', { price: item.price }); if (profile.coins < item.price) btn.disabled = true; }

      btn.addEventListener('click', function (e) { e.stopPropagation(); handleShopPurchaseOrEquip(activeShopTab, item); });

      card.append(rarityPill, icon);
      if (swatchBar) card.appendChild(swatchBar);
      card.append(name, desc, btn);
      grid.appendChild(card);
    });
  }

  function handleShopPurchaseOrEquip(category, item, overridePrice) {
    const res = Shop.buyOrEquip(category, item.id, overridePrice);
    if (res.ok) {
      if (res.action === 'bought') { Sound.buy(); showToast(tr('shop_bought_toast', { name: itemNameT(item) }), 'gold'); }
      else { Sound.equip(); showToast(tr('shop_equipped_toast', { name: itemNameT(item) }), 'success'); }
      previewState = null; syncHeader(); renderShop();
      triggerCloudSync(false);
      if (activeStage) {
        if (activeStage.setLoopDance) activeStage.setLoopDance(null);
        activeStage.updateConfig(Shop.getEquippedConfig());
        if (category === 'dances') { Shop.trackDanceTried(item.id); activeStage.playDance(item.id); }
        else activeStage.playBurst();
      }
    } else if (res.reason === 'insufficient-coins') {
      Sound.wrong(); showToast(tr('shop_need_coins', { n: res.needed }), 'error');
    }
  }

  /* ---------------- Active Gameplay ---------------- */
  function startSession(opts) {
    pauseActiveSession();
    hideHugeEquation();
    currentSession = GameEngine.createSession(opts);
    showScreen('play');

    $('hud-player-name').textContent = currentSession.playerName;
    $('hud-round-label').textContent = currentSession.roundLabel;
    $('hud-score').textContent = '0';
    $('hud-streak').textContent = '0/3';
    $('hud-streak-pill').classList.remove('hot');
    $('hud-timer-pill').classList.remove('low', 'penalty-flash', 'bonus-glow');
    $('character-feedback-bubble').classList.add('hidden');
    $('btn-end-game-lb').classList.toggle('hidden', currentSession.mode !== 'classroom');

    updateTimerUI();

    const isCam = currentSession.controlMode === 'camera';
    const isFit = currentSession.controlMode === 'fitness';
    const isVoice = currentSession.controlMode === 'voice';
    $('arena-mouse').classList.toggle('hidden', isCam || isFit);
    $('arena-camera').classList.toggle('hidden', !isCam);
    if ($('arena-fitness')) $('arena-fitness').classList.toggle('hidden', !isFit);
    if ($('voice-hud-bar')) $('voice-hud-bar').classList.toggle('hidden', !isVoice);
    if ($('btn-voice-fallback')) $('btn-voice-fallback').classList.add('hidden');
    if ($('voice-transcript-text')) $('voice-transcript-text').textContent = '';
    if ($('res-fitness-summary')) $('res-fitness-summary').classList.add('hidden');
    fitReps = { hands: 0, legs: 0 };
    if ($('fit-reps-pill')) $('fit-reps-pill').textContent = '💪 0';

    mountStage(isFit ? 'play-stage-mount-fit' : (isCam ? 'play-stage-mount-cam' : 'play-stage-mount-mouse'));
    updateCamRing('left', 0); updateCamRing('right', 0);

    function beginQuestionLoop() {
      if (!currentSession || currentScreen !== 'play') return;
      currentSession.running = true;
      displayNextProblem();
      if (isVoice && VoiceAnswer) {
        if ($('voice-status-text')) $('voice-status-text').textContent = tr('voice_listening');
        VoiceAnswer.start({
          onState: function (st) {
            if (st === 'listening' && $('voice-status-text')) $('voice-status-text').textContent = tr('voice_listening');
          },
          onTranscript: function (txt) {
            if ($('voice-transcript-text')) $('voice-transcript-text').textContent = tr('voice_heard') + ' "' + txt + '"';
          },
          onNumbers: function (nums) {
            if (!currentSession || !currentSession.running || currentSession.locked || !currentSession.currentProblem) return false;
            const opts = currentSession.currentProblem.options || [];
            if (currentSession.currentProblem.reverseMode) {
              for (let i = 0; i < nums.length; i++) {
                const n = Number(nums[i]);
                if (n >= 1 && n <= opts.length) {
                  handleAnswerSelection(opts[n - 1], n - 1);
                  return currentSession.lastFactKey || String(n);
                }
              }
            }
            for (let i = 0; i < nums.length; i++) {
              const matchIdx = opts.indexOf(Number(nums[i]));
              if (matchIdx !== -1) {
                handleAnswerSelection(opts[matchIdx], matchIdx);
                return currentSession.lastFactKey || String(nums[i]);
              }
              if (Number(nums[i]) === currentSession.currentProblem.answer) {
                const ansIdx = opts.indexOf(currentSession.currentProblem.answer);
                handleAnswerSelection(currentSession.currentProblem.answer, ansIdx >= 0 ? ansIdx : 0);
                return currentSession.lastFactKey || String(nums[i]);
              }
            }
            return false;
          },
          onError: function (code) {
            if ($('voice-status-text')) $('voice-status-text').textContent = code === 'denied' ? tr('voice_denied') : tr('voice_unsupported');
            if ($('btn-voice-fallback')) $('btn-voice-fallback').classList.remove('hidden');
          }
        });
      }
      if (!currentSession.untimed) {
        currentSession.timerId = setInterval(function () {
          if (!currentSession || !currentSession.running || currentSession.timerPaused) return;
          currentSession.remaining = Math.max(0, currentSession.remaining - 1);
          updateTimerUI();
          if (currentSession.remaining > 0 && currentSession.remaining <= 5) Sound.tick();
          if (currentSession.remaining <= 0) endActiveSession();
        }, 1000);
      }
    }

    function runCameraCalibrationCountdown() {
      clearCamCalibration();
      const ov = $('cam-countdown-overlay');
      const numEl = $('cam-countdown-num');
      if (!ov || !numEl) {
        Sound.start();
        beginQuestionLoop();
        return;
      }
      PoseTracker.setCalibrationMode(true);
      updateCalibBodyPill(PoseTracker.lastBodyDetected);
      ov.classList.remove('hidden');

      let step = 5;
      function tickCountdown() {
        if (!currentSession || currentScreen !== 'play') {
          clearCamCalibration();
          return;
        }
        if (step > 0) {
          numEl.textContent = String(step);
          numEl.classList.remove('pop-cd');
          void numEl.offsetWidth;
          numEl.classList.add('pop-cd');
          Sound.countdownBeep();
          step -= 1;
          camCalibrationTimer = setTimeout(tickCountdown, 1000);
        } else {
          numEl.textContent = tr('cam_cal_go');
          numEl.classList.remove('pop-cd');
          void numEl.offsetWidth;
          numEl.classList.add('pop-cd');
          Sound.countdownGo();
          camCalibrationTimer = setTimeout(function () {
            clearCamCalibration();
            beginQuestionLoop();
          }, 700);
        }
      }
      tickCountdown();
    }

    // Persistent Camera Stream: reuses warm stream if already granted!
    if (isFit) {
      clearCamCalibration();
      if ($('fit-cam-error-box')) $('fit-cam-error-box').classList.add('hidden');
      if ($('fit-posture-warn')) $('fit-posture-warn').classList.add('hidden');
      PoseTracker.start({
        fitnessMode: true,
        calibrationMode: true,
        videoEl: $('fit-pose-video'),
        canvasEl: $('fit-pose-canvas'),
        onStatus: function (txt) { if ($('fit-status-pill')) $('fit-status-pill').textContent = txt; },
        onBodyDetected: function (detected) {
          if (PoseTracker.calibrationMode && $('fit-status-pill')) {
            $('fit-status-pill').textContent = detected ? tr('fit_calib_msg') : tr('cam_status_stand');
          }
        },
        onPostureHint: function (hint) { if ($('fit-posture-warn')) $('fit-posture-warn').classList.toggle('hidden', hint !== 'step_back'); },
        onLimbPose: function (p) { if (activeStage && activeStage.setLimbPose) activeStage.setLimbPose(p); },
        onProgress: function (zone, prog) {
          const bar = $('fit-prog-' + zone);
          const card = $('fit-card-' + zone);
          if (bar) bar.style.width = Math.round(prog * 100) + '%';
          if (card) card.classList.toggle('targeting', prog > 0.05);
        },
        onSelect: function (zone) {
          if (!currentSession || !currentSession.running || currentSession.locked) return;
          const map = { 'top-left': 0, 'top-right': 1, 'bottom-left': 2, 'bottom-right': 3 };
          const idx = map[zone];
          if (idx === undefined) return;
          if (zone.indexOf('top-') === 0) fitReps.hands += 1;
          else fitReps.legs += 1;
          const totalR = fitReps.hands + fitReps.legs;
          if ($('fit-reps-pill')) $('fit-reps-pill').textContent = '💪 ' + totalR + ' (' + fitReps.hands + '/' + fitReps.legs + ')';
          const lockedCard = $('fit-card-' + zone);
          if (lockedCard) {
            lockedCard.classList.remove('fit-locked-pop');
            void lockedCard.offsetWidth;
            lockedCard.classList.add('fit-locked-pop');
          }
          handleAnswerSelection(currentSession.currentProblem.options[idx], idx);
        },
        onError: function (msg) {
          if ($('fit-status-pill')) $('fit-status-pill').textContent = tr('cam_unavailable');
          if ($('fit-cam-error-text')) $('fit-cam-error-text').textContent = msg;
          if ($('fit-cam-error-box')) $('fit-cam-error-box').classList.remove('hidden');
        }
      });
      if ($('fit-status-pill')) $('fit-status-pill').textContent = tr('fit_calib_msg');
      camCalibrationTimer = setTimeout(function () {
        if (!currentSession || currentScreen !== 'play') {
          clearCamCalibration();
          return;
        }
        clearCamCalibration();
        Sound.start();
        if ($('fit-status-pill')) $('fit-status-pill').textContent = tr('cam_status_ready');
        beginQuestionLoop();
      }, 2200);
    } else if (isCam) {
      $('cam-error-box').classList.add('hidden');
      PoseTracker.start({
        calibrationMode: true,
        videoEl: $('pose-video'),
        canvasEl: $('pose-overlay-canvas'),
        onStatus: function (txt) { $('pose-status-pill').textContent = txt; },
        onBodyDetected: function (detected) { updateCalibBodyPill(detected); },
        onLimbPose: function (p) { if (activeStage && activeStage.setLimbPose) activeStage.setLimbPose(p); },
        onProgress: function (side, progress) { updateCamRing(side, progress); },
        onSelect: function (side) {
          if (!currentSession || !currentSession.running || currentSession.locked) return;
          const idx = side === 'left' ? 0 : 1;
          handleAnswerSelection(currentSession.currentProblem.options[idx], idx);
        },
        onError: function (msg) {
          $('cam-error-text').textContent = msg;
          $('cam-error-box').classList.remove('hidden');
          $('pose-status-pill').textContent = tr('cam_unavailable');
        }
      });
      // Always start the friendly 5-second calibration countdown BEFORE starting question timer!
      runCameraCalibrationCountdown();
    } else {
      Sound.start();
      beginQuestionLoop();
    }
  }

  function updateCamRing(side, progress) {
    const circle = $(side === 'left' ? 'ring-left' : 'ring-right');
    const card = $(side === 'left' ? 'cam-card-left' : 'cam-card-right');
    if (circle) circle.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, progress))));
    if (card) card.classList.toggle('targeting', progress > 0.02);
  }

  function updateTimerUI() {
    if (!currentSession) return;
    if (currentSession.untimed) {
      $('hud-timer-value').textContent = '∞';
      $('hud-timer-unit').textContent = '';
      $('hud-timer-pill').classList.remove('low');
    } else {
      $('hud-timer-value').textContent = String(currentSession.remaining);
      $('hud-timer-unit').textContent = tr('play_sec_short');
      $('hud-timer-pill').classList.toggle('low', currentSession.remaining <= 5 && currentSession.remaining > 0);
    }
  }

  function triggerTimerBadge(text, isPenalty) {
    const pill = $('hud-timer-pill');
    const badge = $('timer-float-badge');
    pill.classList.remove('penalty-flash', 'bonus-glow');
    badge.className = 'timer-float-badge';
    void badge.offsetWidth;
    badge.textContent = text;
    pill.classList.add(isPenalty ? 'penalty-flash' : 'bonus-glow');
    badge.classList.add(isPenalty ? 'show-penalty' : 'show-bonus');
    setTimeout(function () { pill.classList.remove('penalty-flash', 'bonus-glow'); }, 520);
  }

  function showCharacterBubble(text, cls) {
    const b = $('character-feedback-bubble');
    if (!b) return;
    b.textContent = text;
    b.className = 'feedback-bubble ' + (cls || 'good');
    clearTimeout(feedbackTimeout);
    feedbackTimeout = setTimeout(function () { b.classList.add('hidden'); }, 950);
  }

  function displayNextProblem() {
    if (!currentSession || !currentSession.running) return;
    let prob = GameEngine.nextProblem(currentSession);

    // Skip SmartCoach spaced-repetition override when in Reverse Mode so options stay valid reverse expressions
    if (!currentSession.reverseMode && SmartCoach && currentSession.mode === 'solo' && Math.random() < 0.35) {
      const profile = Shop.getActiveProfile();
      if (profile && !profile.isVirtual) {
        const due = SmartCoach.getNextSpacedQuestion(profile.id, currentSession.operation);
        if (due && due.answer !== undefined) {
          const sym = due.op === 'mul' ? '×' : (due.op === 'add' ? '+' : (due.op === 'sub' ? '-' : '÷'));
          const optCount = currentSession.controlMode === 'camera' ? 2 : 4;
          const opts = [Number(due.answer)];
          const seen = {}; seen[Number(due.answer)] = true;
          let guard = 0;
          while (opts.length < optCount && guard < 40) {
            guard++;
            const delta = Math.floor(Math.random() * 9) - 4;
            const cand = Math.max(1, Number(due.answer) + (delta === 0 ? 2 : delta));
            if (!seen[cand]) { seen[cand] = true; opts.push(cand); }
          }
          for (let i = opts.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = opts[i]; opts[i] = opts[j]; opts[j] = tmp;
          }
          prob = {
            op: due.op,
            symbol: sym,
            a: Number(due.a),
            b: Number(due.b),
            answer: Number(due.answer),
            tableKey: Number(due.table) || Number(due.a) || 1,
            isRecall: true,
            bridgeHint: due.op === 'div' ? (due.b + ' × ' + due.answer + ' = ' + due.a)
              : (due.op === 'sub' ? (due.b + ' + ' + due.answer + ' = ' + due.a) : null),
            options: opts
          };
          currentSession.currentProblem = prob;
        }
      }
    }

    currentSession.locked = false;
    currentSession.timerPaused = false;
    if ($('hud-timer-pill')) $('hud-timer-pill').classList.remove('paused');
    currentProblemShownAt = performance.now();
    syncInGameBoostersUI();

    const isRev = Boolean(prob.reverseMode && Array.isArray(prob.optionLabels));
    const revLbl = $('prob-reverse-label');
    const eqEl = document.querySelector('#problem-card .eq');
    const qmEl = document.querySelector('#problem-card .qmark');
    if (revLbl) revLbl.classList.toggle('hidden', !isRev);
    if (isRev) {
      $('prob-a').textContent = String(prob.answer);
      $('prob-op').textContent = '';
      $('prob-b').textContent = '';
      if (eqEl) eqEl.classList.add('hidden');
      if (qmEl) qmEl.classList.add('hidden');
    } else {
      $('prob-a').textContent = String(prob.a);
      $('prob-op').textContent = prob.symbol;
      $('prob-b').textContent = String(prob.b);
      if (eqEl) eqEl.classList.remove('hidden');
      if (qmEl) qmEl.classList.remove('hidden');
    }
    $('smart-recall-badge').classList.toggle('hidden', !prob.isRecall);

    const pCard = $('problem-card');
    pCard.classList.remove('pop'); void pCard.offsetWidth; pCard.classList.add('pop');
    hideHugeEquation();

    // Speak each new equation (or target number in reverse mode)
    if (!isRev) Sound.speakEquation(prob.a, prob.symbol, prob.b);

    if (currentSession.controlMode === 'mouse' || currentSession.controlMode === 'voice') {
      document.querySelectorAll('#arena-mouse .answer-card').forEach(function (card, idx) {
        card.classList.remove('correct-state', 'wrong-state', 'dimmed');
        card.classList.toggle('rev-expr', isRev);
        card.disabled = false;
        const valEl = card.querySelector('.ans-val');
        if (valEl) {
          valEl.textContent = isRev ? String(prob.optionLabels[idx] || '') : String(prob.options[idx]);
          if (isRev) valEl.setAttribute('dir', 'ltr');
          else valEl.removeAttribute('dir');
        }
      });
      if (VoiceAnswer) VoiceAnswer.resetForProblem('');
    } else if (currentSession.controlMode === 'fitness') {
      ['top-left', 'top-right', 'bottom-left', 'bottom-right'].forEach(function (z, idx) {
        const fel = $('fit-val-' + z);
        if (fel) {
          fel.textContent = isRev ? String(prob.optionLabels[idx] || '') : String(prob.options[idx]);
          fel.classList.toggle('rev-expr', isRev);
        }
        if ($('fit-card-' + z)) $('fit-card-' + z).classList.remove('correct-state', 'wrong-state', 'targeting');
        if ($('fit-prog-' + z)) $('fit-prog-' + z).style.width = '0%';
      });
    } else {
      $('cam-val-left').textContent = isRev ? String(prob.optionLabels[0] || '') : String(prob.options[0]);
      $('cam-val-right').textContent = isRev ? String(prob.optionLabels[1] || '') : String(prob.options[1]);
      $('cam-val-left').classList.toggle('rev-expr', isRev);
      $('cam-val-right').classList.toggle('rev-expr', isRev);
      $('cam-card-left').classList.remove('correct-state', 'wrong-state', 'targeting');
      $('cam-card-right').classList.remove('correct-state', 'wrong-state', 'targeting');
      updateCamRing('left', 0); updateCamRing('right', 0);
    }
  }

  function handleAnswerSelection(chosenValue, chosenIndex) {
    if (!currentSession || !currentSession.running || currentSession.locked) return;
    Sound.stopSpeech();
    // Freeze question timer the exact millisecond an answer is submitted / correction begins!
    currentSession.timerPaused = true;
    if ($('hud-timer-pill')) $('hud-timer-pill').classList.add('paused');
    const responseTimeMs = currentProblemShownAt ? Math.max(250, Math.round(performance.now() - currentProblemShownAt)) : 2500;
    const answeredProb = currentSession.currentProblem;
    const result = GameEngine.evaluateAnswer(currentSession, chosenValue);
    if (!result) return;

    // Accumulate response time and record into full analytics + SmartCoach + daily challenge tracker (solo mode only!)
    currentSession.totalResponseMs = (currentSession.totalResponseMs || 0) + responseTimeMs;
    let dailyCompletedNow = false;
    if (currentSession.mode === 'solo' && answeredProb) {
      const activeProf = Shop.getActiveProfile();
      if (SmartCoach && activeProf && !activeProf.isVirtual) {
        SmartCoach.recordAttempt(
          activeProf.id,
          answeredProb.op,
          answeredProb.tableKey || answeredProb.a,
          answeredProb.a,
          answeredProb.b,
          answeredProb.answer,
          result.isCorrect,
          responseTimeMs / 1000
        );
      }
      if (Coach) {
        const cRes = Coach.recordAnswer(
          activeProf,
          answeredProb,
          result.isCorrect,
          responseTimeMs,
          Boolean(currentSession.isDailyChallenge)
        );
        if (cRes && cRes.dailyCompletedNow) {
          dailyCompletedNow = true;
          currentSession.coinsEarned = (currentSession.coinsEarned || 0) + cRes.reward;
          Sound.mastery();
          showToast(tr('daily_completed_toast', { n: cRes.reward }), 'gold');
        }
      }
      // Upgrade brand-new 'empty' cloud accounts to 'active' (90d TTL) right after first answered exercise!
      if (activeAppSession && activeAppSession.mode === 'solo-cloud' && Auth && Auth.getCloudAccountMeta) {
        const curMeta = Auth.getCloudAccountMeta(activeAppSession.uid);
        if (!curMeta || curMeta.accountStatus !== 'active') {
          triggerCloudSync(false);
        }
      }
    }

    $('hud-score').textContent = String(currentSession.score);
    $('hud-streak').textContent = currentSession.streak >= 3 ? currentSession.streak + ' 🔥' : currentSession.streak + '/3';
    $('hud-streak-pill').classList.toggle('hot', currentSession.streak >= 3);
    updateTimerUI();
    syncHeader();

    if (currentSession.controlMode === 'mouse' || currentSession.controlMode === 'voice') {
      document.querySelectorAll('#arena-mouse .answer-card').forEach(function (card, idx) {
        card.disabled = true;
        const val = currentSession.currentProblem.options[idx];
        if (val === result.correctAnswer) card.classList.add('correct-state');
        else if (idx === chosenIndex && !result.isCorrect) card.classList.add('wrong-state');
        else card.classList.add('dimmed');
      });
    } else if (currentSession.controlMode === 'fitness') {
      ['top-left', 'top-right', 'bottom-left', 'bottom-right'].forEach(function (z, idx) {
        const fCard = $('fit-card-' + z);
        if (!fCard) return;
        const val = currentSession.currentProblem.options[idx];
        if (val === result.correctAnswer) fCard.classList.add('correct-state');
        else if (idx === chosenIndex && !result.isCorrect) fCard.classList.add('wrong-state');
        fCard.classList.remove('targeting');
        if ($('fit-prog-' + z)) $('fit-prog-' + z).style.width = '0%';
      });
    } else {
      const lCard = $('cam-card-left'), rCard = $('cam-card-right');
      if (currentSession.currentProblem.options[0] === result.correctAnswer) lCard.classList.add('correct-state');
      if (currentSession.currentProblem.options[1] === result.correctAnswer) rCard.classList.add('correct-state');
      if (!result.isCorrect) (chosenIndex === 0 ? lCard : rCard).classList.add('wrong-state');
      updateCamRing('left', 0); updateCamRing('right', 0);
    }

    if (result.isCorrect) {
      if (currentSession.controlMode === 'fitness' && currentSession.streak > 0 && currentSession.streak % 5 === 0) {
        showToast(tr('fit_stretch_tip'), 'gold');
      }
      let chosenDanceId = null;
      let bubbleTxt = '';
      if (currentSession.mode === 'classroom') {
        const randDance = Shop.getRandomDance();
        chosenDanceId = randDance.id;
        bubbleTxt = randDance.icon + ' ' + itemNameT(randDance) + '!';
      } else {
        bubbleTxt = result.coinsDelta > 0 ? tr('bubble_awesome_coins', { n: result.coinsDelta }) : tr('bubble_well_done');
      }

      if (result.streakBonusAwarded) {
        Sound.streak(); flashScreen('flash-green');
        triggerTimerBadge(tr('badge_plus_sec'), false);
        showCharacterBubble(tr('bubble_streak'), 'streak');
      } else {
        Sound.correct();
        if (result.coinsDelta > 0) Sound.coin();
        showCharacterBubble(bubbleTxt, 'good');
      }

      if (activeStage) activeStage.playDance(chosenDanceId);
      if (currentSession.mode === 'classroom' && activeStage && activeStage.playBurst) activeStage.playBurst();
      if (result.newlyMastered.length > 0) {
        Sound.mastery();
        showToast(tr('mastery_toast', { tables: result.newlyMastered.join(tr('join_and')) }), 'gold');
      }
    } else {
      // Wrong answer: HUGE high-contrast equation banner + Mental Math Fact-Family Bridge!
      Sound.wrong(); flashScreen('flash-red');
      if (result.penaltyApplied) triggerTimerBadge(tr('badge_minus_sec'), true);
      if (currentSession.mode === 'classroom') {
        showCharacterBubble(tr('cls_thinking_bubble'), 'good');
        if (activeStage && activeStage.playThinking) activeStage.playThinking();
        else if (activeStage) activeStage.playAngry();
      } else {
        showCharacterBubble(tr('bubble_try_again'), 'bad');
        if (activeStage) activeStage.playAngry();
      }
      showHugeEquation(result.equationFull, result.bridgeHint);
    }

    clearTimeout(nextProblemTimeout);
    const delayMs = result.isCorrect ? 780 : (result.bridgeHint ? 2050 : 1650);
    nextProblemTimeout = setTimeout(function () {
      if (!currentSession || !currentSession.running) return;
      if (dailyCompletedNow || result.timeExpired || (!currentSession.untimed && currentSession.remaining <= 0)) {
        endActiveSession();
      } else if (currentSession.mode === 'classroom') {
        hideHugeEquation();
        runClassroomNextCountdown(function () {
          if (!currentSession || !currentSession.running) return;
          if (!currentSession.untimed && currentSession.remaining <= 0) endActiveSession();
          else displayNextProblem();
        });
      } else {
        displayNextProblem();
      }
    }, delayMs);
  }

  /* Pause detection between turns WITHOUT stopping the persistent camera stream! */
  function pauseActiveSession() {
    clearTimeout(nextProblemTimeout);
    clearTimeout(feedbackTimeout);
    clearCamCalibration();
    clearClsNextCountdown();
    hideHugeEquation();
    Sound.stopSpeech();
    if (VoiceAnswer) VoiceAnswer.stop();
    if (activeStage && activeStage.setLimbPose) activeStage.setLimbPose(null);
    if (currentSession) {
      currentSession.running = false;
      currentSession.timerPaused = false;
      if (currentSession.timerId) { clearInterval(currentSession.timerId); currentSession.timerId = null; }
    }
    if ($('hud-timer-pill')) $('hud-timer-pill').classList.remove('paused');
    PoseTracker.pauseDetection();
  }

  function endActiveSession() {
    if (!currentSession) return;
    const finishedSession = currentSession;
    pauseActiveSession();
    Sound.finish();

    $('res-score').textContent = String(finishedSession.score);
    $('res-correct').textContent = String(finishedSession.correct);
    $('res-wrong').textContent = String(finishedSession.wrong);
    $('res-streak').textContent = String(finishedSession.bestStreak);
    const fitSum = $('res-fitness-summary');
    if (fitSum) {
      if (finishedSession.controlMode === 'fitness') {
        const totReps = fitReps.hands + fitReps.legs;
        const kcal = Math.max(1, Math.round(totReps * 0.8 + (finishedSession.duration || 30) * 0.08));
        const balanced = fitReps.hands > 0 && fitReps.legs > 0;
        fitSum.innerHTML = '<strong>' + escHtml(tr('fit_summary_title')) + '</strong> — 💪 ' +
          escHtml(tr('fit_reps_lbl')) + ': ' + totReps + ' (' + escHtml(tr('fit_hands_lbl')) + ': ' + fitReps.hands + ' • ' + escHtml(tr('fit_legs_lbl')) + ': ' + fitReps.legs + ') • 🔥 ' +
          escHtml(tr('fit_kcal_lbl')) + ': ' + kcal + (balanced ? ('<br /><span>' + escHtml(tr('fit_balanced_bonus')) + '</span>') : '');
        fitSum.classList.remove('hidden');
      } else {
        fitSum.classList.add('hidden');
      }
    }

    const coinsBox = $('res-coins-box');
    const masteryAlert = $('res-mastery-alert');
    const miniStandings = $('res-mini-standings');
    const btnPrimary = $('btn-result-primary');
    const btnSecondary = $('btn-result-secondary');

    if (finishedSession.mode === 'classroom') {
      const stu = Classroom.recordTurnScore(finishedSession.score, {
        correct: finishedSession.correct || 0,
        wrong: finishedSession.wrong || 0,
        totalTimeMs: finishedSession.totalResponseMs || 0
      });
      $('result-badge-icon').textContent = finishedSession.score >= 80 ? '🌟' : '🎉';
      $('result-title').textContent = tr('res_title_cls', { name: stu ? stu.name : finishedSession.playerName });
      $('result-subtitle').textContent = tr('res_sub_cls', { r: Classroom.currentRound, total: Classroom.config.rounds });

      coinsBox.classList.add('hidden');
      masteryAlert.classList.add('hidden');

      const board = Classroom.getLeaderboard().slice(0, 5);
      const miniList = $('res-mini-list');
      miniList.innerHTML = '';
      board.forEach(function (s, i) {
        const row = document.createElement('div');
        row.className = 'mini-standing-row';
        row.innerHTML = '<span>' + (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '#' + (i + 1)) + ' ' + s.name + '</span><span>' + tr('res_pts', { n: s.totalScore }) + '</span>';
        miniList.appendChild(row);
      });
      miniStandings.classList.remove('hidden');

      const nextState = Classroom.advanceAfterTurn();
      if (nextState.finished) {
        PoseTracker.setDetectionPaused(true);
        btnPrimary.textContent = tr('res_btn_final_lb');
        btnPrimary.onclick = function () { Sound.victory(); showScreen('leaderboard'); };
      } else {
        btnPrimary.textContent = nextState.newRound ? tr('res_btn_next_round', { r: Classroom.currentRound }) : tr('res_btn_next_student');
        btnPrimary.onclick = function () { Sound.click(); showScreen('classroom-ready'); };
      }
      btnSecondary.textContent = tr('res_btn_end_lb');
      btnSecondary.onclick = function () { finishClassroomEarlyToLeaderboard(); };
    } else if (isTeacherTrial) {
      isTeacherTrial = false;
      $('result-badge-icon').textContent = '👨‍🏫';
      $('result-title').textContent = tr('res_title_solo', { name: finishedSession.playerName });
      $('result-subtitle').textContent = tr('teacher_trial_label');
      coinsBox.classList.add('hidden');
      masteryAlert.classList.add('hidden');
      miniStandings.classList.add('hidden');
      btnPrimary.textContent = tr('res_btn_play_again');
      btnPrimary.onclick = function () { Sound.click(); startTeacherTrial(); };
      btnSecondary.textContent = tr('res_btn_back_teacher');
      btnSecondary.onclick = function () { Sound.click(); showScreen('teacher-hub'); };
    } else {
      const completedMission = finishedSession.operation === 'mul'
        ? Shop.trackSoloRoundFinished(finishedSession.subOption)
        : null;

      // Append completed solo session to chronological history log for progress charts!
      if (Coach) {
        Coach.recordSessionSummary(Shop.getActiveProfile(), finishedSession);
      }
      // Mark active teacher assignment complete in Firestore if launched from one!
      if (activeAssignmentId) {
        markAssignmentCompleted(activeAssignmentId);
        activeAssignmentId = null;
      }
      triggerCloudSync(true);
      syncRosterSummaryToClass(Shop.getActiveProfile());

      $('result-badge-icon').textContent = finishedSession.newlyMastered.length > 0 ? '🏅' : '🎉';
      $('result-title').textContent = tr('res_title_solo', { name: finishedSession.playerName });
      $('result-subtitle').textContent = Classroom.getOperationLabel(finishedSession.operation, finishedSession.subOption);

      coinsBox.classList.remove('hidden');
      $('res-coins-earned').textContent = tr('res_coins_val', { n: finishedSession.coinsEarned });

      const alerts = [];
      if (finishedSession.newlyMastered.length > 0) {
        const primaryTbl = Number(finishedSession.subOption);
        const isSingleTbl = !isNaN(primaryTbl) && primaryTbl >= 1 && primaryTbl <= 10;
        const primaryHit = isSingleTbl && finishedSession.newlyMastered.indexOf(primaryTbl) !== -1;
        const bonusList = finishedSession.newlyMastered.filter(function (t) { return !isSingleTbl || t !== primaryTbl; });
        if (primaryHit) alerts.push(tr('res_mastery_primary', { table: primaryTbl }));
        if (bonusList.length > 0) {
          alerts.push(tr(isSingleTbl ? 'res_mastery_bonus' : 'res_mastery_alert', { tables: bonusList.join(tr('join_and')) }));
        }
      }
      if (completedMission) alerts.push(tr('res_mission_alert', { n: completedMission.reward }));

      if (alerts.length > 0) { masteryAlert.classList.remove('hidden'); masteryAlert.textContent = alerts.join(' • '); }
      else masteryAlert.classList.add('hidden');

      miniStandings.classList.add('hidden');
      btnPrimary.textContent = tr('res_btn_play_again');
      btnPrimary.onclick = function () { Sound.click(); startSoloSession(); };
      btnSecondary.textContent = tr('res_btn_back_solo');
      btnSecondary.onclick = function () { Sound.click(); showScreen('solo-hub'); };
    }

    const rqs = $('res-quick-switch');
    if (rqs) {
      const showRqs = finishedSession.mode === 'solo';
      rqs.classList.toggle('hidden', !showRqs);
      if (showRqs) {
        rqs.querySelectorAll('[data-rqs-ctrl]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-rqs-ctrl') === soloConfig.control);
        });
        if ($('res-qs-table')) $('res-qs-table').value = String(soloConfig.subOption || 'all');
        if ($('btn-res-qs-mute')) $('btn-res-qs-mute').textContent = Sound.isMuted() ? '🔇' : '🔊';
      }
    }

    currentSession = null;
    showScreen('turn-result');
  }

  function startTeacherTrial() {
    isTeacherTrial = true;
    const tName = (activeAppSession && activeAppSession.displayName) || tr('default_hero');
    startSession({
      mode: 'trial',
      playerName: tName,
      roundLabel: tr('teacher_trial_label'),
      operation: 'mixed',
      subOption: 'all',
      duration: 30,
      untimed: false,
      controlMode: 'mouse'
    });
  }

  function launchTargetedSoloSession(op, subOption, duration, untimed, isDailyChallenge, opsList) {
    isTeacherTrial = false;
    freezeUsedThisRound = false;
    const profile = Shop.getActiveProfile();
    const pName = (!profile.isVirtual && profile.name) ? profile.name : ((activeAppSession && activeAppSession.displayName) || tr('default_hero'));
    const label = isDailyChallenge
      ? tr('daily_round_label')
      : tr('solo_round_label', { op: Classroom.getOperationLabel(op, subOption) });
    startSession({
      mode: 'solo',
      playerName: pName,
      roundLabel: label,
      operation: op || 'mixed',
      operations: Array.isArray(opsList) ? opsList.slice() : null,
      subOption: subOption || 'all',
      duration: Math.max(10, Math.min(300, Number(duration) || 45)),
      untimed: Boolean(untimed),
      controlMode: soloConfig.control,
      reverseMode: Boolean(soloReverseMode),
      isDailyChallenge: Boolean(isDailyChallenge)
    });
  }

  function startDailyChallengeSession() {
    if (!Coach) return;
    const dc = Coach.getDailyChallenge(Shop.getActiveProfile());
    if (dc.completed) return;
    launchTargetedSoloSession(dc.op, dc.subOption, 90, true, true);
  }

  function startSoloSession() {
    const opsList = soloConfig.operation === 'mixed'
      ? ['mul', 'add', 'sub', 'div']
      : (soloConfig.selectedOps.length > 0 ? soloConfig.selectedOps.slice() : ['mul']);
    const effectiveOp = opsList.length === 1 ? opsList[0] : 'mixed';
    launchTargetedSoloSession(effectiveOp, soloConfig.subOption, soloConfig.duration, soloConfig.untimed, false, opsList);
  }

  function saveCompetitionResultsToClass(autoMode) {
    const sorted = Classroom.getLeaderboard();
    if (!sorted.length) return;
    const nowMs = Date.now();
    const todayIso = new Date().toISOString().slice(0, 10);
    const originUid = (linkedClassComp && linkedClassComp.originUid) || (activeAppSession && activeAppSession.uid) || null;
    const originMode = (linkedClassComp && linkedClassComp.originMode) || (activeAppSession && activeAppSession.originMode) || (originUid ? 'solo-cloud' : 'solo-local');
    const classId = (linkedClassComp && linkedClassComp.classId) || 'local';
    const className = (linkedClassComp && linkedClassComp.className) || 'Class';
    const opsList = Classroom.getOperationsList ? Classroom.getOperationsList() : [Classroom.config.operation || 'mul'];
    const rankings = sorted.map(function (s, i) {
      const cor = Number(s.totalCorrect) || 0;
      const wrg = Number(s.totalWrong) || 0;
      const att = cor + wrg;
      const acc = att > 0 ? Math.round((cor / att) * 100) : null;
      const avgSec = (att > 0 && s.totalTimeMs > 0) ? (Math.round((s.totalTimeMs / att) / 100) / 10) : null;
      return {
        uid: s.uid || null,
        name: s.name,
        score: Number(s.totalScore) || 0,
        correct: cor,
        wrong: wrg,
        attempts: att,
        accuracy: acc,
        avgSpeedSec: avgSec,
        rank: i + 1
      };
    });
    const rec = {
      id: 'comp_' + nowMs,
      date: todayIso,
      ts: nowMs,
      status: 'done',
      classId: classId,
      className: className,
      operation: Classroom.config.operation || 'mul',
      operations: opsList,
      tables: Classroom.config.subOption || 'all',
      rounds: Math.max(1, Classroom.maxRoundPlayed || Classroom.config.rounds),
      rankings: rankings
    };

    const compKey = (originMode === 'solo-cloud' && originUid)
      ? (Auth && Auth.getScopedKey ? Auth.getScopedKey('class_competitions', 'cloud', originUid) : ('dhihnius_cloud_' + originUid + '_class_competitions'))
      : (Auth && Auth.getScopedKey ? Auth.getScopedKey('class_competitions', 'local', null) : 'dhihnius_local_class_competitions');
    try {
      const raw = localStorage.getItem(compKey);
      const arr = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(arr) ? arr : [];
      next.unshift(rec);
      localStorage.setItem(compKey, JSON.stringify(next.slice(0, 50)));
    } catch (e) {
      console.error('[COMP SAVE] localStorage competitions write failed:', e);
    }

    // Update teacher_classes_v1 local cache roster stats immediately (Local & Cloud cache parity)
    const classesKey = (originMode === 'solo-cloud' && originUid)
      ? (Auth && Auth.getScopedKey ? Auth.getScopedKey('teacher_classes_v1', 'cloud', originUid) : ('dhihnius_cloud_' + originUid + '_teacher_classes_v1'))
      : (Auth && Auth.getScopedKey ? Auth.getScopedKey('teacher_classes_v1', 'local', null) : 'dhihnius_local_teacher_classes_v1');
    try {
      const cRaw = localStorage.getItem(classesKey);
      const cArr = cRaw ? JSON.parse(cRaw) : null;
      if (Array.isArray(cArr) && cArr.length) {
        const targetCls = cArr.find(function (c) { return c.id === classId; }) || (classId === 'local' ? cArr[0] : null);
        if (targetCls && Array.isArray(targetCls.students)) {
          rankings.forEach(function (r) {
            const stuObj = targetCls.students.find(function (st) {
              return (r.uid && st.uid && st.uid === r.uid) || (st.name && st.name === r.name);
            });
            if (!stuObj) return;
            stuObj.lastCompScore = r.score;
            stuObj.lastCompDate = todayIso;
            if (r.accuracy !== null) stuObj.lastCompAccuracy = r.accuracy;
            if (r.avgSpeedSec !== null) stuObj.lastCompAvgSpeedSec = r.avgSpeedSec;
            stuObj.compCount = (Number(stuObj.compCount) || 0) + 1;
            stuObj.compTotalScore = (Number(stuObj.compTotalScore) || 0) + r.score;
            stuObj.lastActiveAt = nowMs;
            stuObj.updatedAt = nowMs;
            if (r.attempts > 0) {
              stuObj.attempts = (Number(stuObj.attempts) || 0) + r.attempts;
              stuObj.correct = (Number(stuObj.correct) || 0) + r.correct;
              if (r.accuracy !== null) stuObj.accuracy = stuObj.accuracy ? Math.round((stuObj.accuracy + r.accuracy) / 2) : r.accuracy;
              if (r.avgSpeedSec !== null) stuObj.avgSpeedSec = stuObj.avgSpeedSec ? (Math.round(((stuObj.avgSpeedSec + r.avgSpeedSec) / 2) * 10) / 10) : r.avgSpeedSec;
            }
          });
          localStorage.setItem(classesKey, JSON.stringify(cArr));
        }
      }
    } catch (e) {
      console.error('[COMP SAVE] local roster update failed:', e);
    }

    lbSavedOnce = true;
    if ($('lb-saved-class-badge')) $('lb-saved-class-badge').classList.remove('hidden');
    if ($('btn-lb-save-class')) $('btn-lb-save-class').classList.add('hidden');

    function flushCompetitionToCloud() {
      try {
        const db = global.firebase.firestore();
        const fv = global.firebase.firestore.FieldValue;
        const compPromise = db.collection('classes').doc(classId).collection('competitions').doc(rec.id).set(rec, { merge: true });
        const rosterPromises = rankings.map(function (r) {
          if (!r.uid || String(r.uid).indexOf('demo_') === 0 || String(r.uid).indexOf('stu_') === 0) {
            return Promise.resolve();
          }
          const patch = {
            lastCompScore: r.score,
            lastCompDate: todayIso,
            lastActiveAt: nowMs,
            updatedAt: nowMs,
            compCount: (fv && fv.increment) ? fv.increment(1) : 1,
            compTotalScore: (fv && fv.increment) ? fv.increment(r.score) : r.score
          };
          if (r.accuracy !== null) patch.lastCompAccuracy = r.accuracy;
          if (r.avgSpeedSec !== null) patch.lastCompAvgSpeedSec = r.avgSpeedSec;
          return db.collection('classes').doc(classId).collection('roster').doc(r.uid).set(patch, { merge: true })
            .catch(function (err) {
              console.error('[COMP SAVE] roster update failed for', r.uid, err);
              throw err;
            });
        });
        Promise.all([compPromise].concat(rosterPromises))
          .then(function () {
            console.info('[COMP SAVE] Cloud saved competition + roster for', rankings.length, 'students');
            showToast(tr('t_comp_saved_count', { n: rankings.length }), 'success');
          })
          .catch(function (err) {
            console.error('[COMP SAVE] Cloud competition save failed:', err);
            showToast(tr('t_comp_save_err'), 'error');
          });
      } catch (e) {
        console.error('[COMP SAVE] Firestore exception:', e);
        showToast(tr('t_comp_save_err'), 'error');
      }
    }

    const fbUser = (global.firebase && global.firebase.auth && global.firebase.auth().currentUser) || null;
    const isCloudClassTarget = Boolean(
      originMode === 'solo-cloud' &&
      originUid &&
      classId && classId !== 'local' &&
      global.firebase && global.firebase.firestore
    );

    if (isCloudClassTarget && fbUser && fbUser.uid === originUid) {
      flushCompetitionToCloud();
    } else if (isCloudClassTarget && global.firebase && global.firebase.auth) {
      // Wait briefly for Firebase Auth restoration so rapid finishes never drop cloud scores
      let flushed = false;
      const unsubOnce = global.firebase.auth().onAuthStateChanged(function (u) {
        if (flushed) return;
        flushed = true;
        try { if (typeof unsubOnce === 'function') unsubOnce(); } catch (e) {}
        if (u && u.uid === originUid) {
          flushCompetitionToCloud();
        } else {
          console.warn('[COMP SAVE] Auth user missing or mismatch for cloud save:', u && u.uid, 'expected:', originUid);
          showToast(tr('t_comp_save_err'), 'error');
        }
      });
    } else {
      showToast(tr('t_comp_saved_count', { n: rankings.length }), 'success');
    }
  }

  /* ---------------- Final Leaderboard + Teacher Insights + Certificate ---------------- */
  function renderLeaderboard() {
    const sorted = Classroom.getLeaderboard();
    const rounds = Math.max(1, Classroom.maxRoundPlayed || Classroom.config.rounds);
    if ($('btn-lb-save-class')) $('btn-lb-save-class').classList.toggle('hidden', lbSavedOnce);
    if ($('lb-saved-class-badge')) $('lb-saved-class-badge').classList.toggle('hidden', !lbSavedOnce);
    if (!lbSavedOnce && linkedClassComp && linkedClassComp.launchedFromTeacher) {
      saveCompetitionResultsToClass(true);
    }

    $('lb-subtitle').textContent = tr('lb_sub_format', {
      r: rounds,
      op: Classroom.getOperationLabel(Classroom.config.operation, Classroom.config.subOption),
      ctrl: Classroom.config.control === 'camera' ? tr('lb_ctrl_cam') : tr('lb_ctrl_mouse')
    });

    const podium = $('lb-podium');
    podium.innerHTML = '';
    sorted.slice(0, 3).forEach(function (stu, idx) {
      const slot = document.createElement('div');
      slot.className = 'podium-slot podium-' + (idx + 1);
      slot.innerHTML =
        '<span class="podium-medal">' + (idx === 0 ? '🥇' : (idx === 1 ? '🥈' : '🥉')) + '</span>' +
        '<span class="podium-name">' + stu.name + '</span>' +
        '<span class="podium-score">' + stu.totalScore + '</span>';
      podium.appendChild(slot);
    });

    let headHtml = '<tr><th>' + tr('lb_col_rank') + '</th><th>' + tr('lb_col_name') + '</th>';
    for (let r = 1; r <= rounds; r++) headHtml += '<th>' + tr('lb_col_round', { r: r }) + '</th>';
    headHtml += '<th>' + tr('lb_col_total') + '</th></tr>';
    $('lb-thead').innerHTML = headHtml;

    const tbody = $('lb-tbody');
    tbody.innerHTML = '';
    sorted.forEach(function (stu, idx) {
      const tr = document.createElement('tr');
      if (idx === 0) tr.className = 'top-row';
      let rowHtml = '<td>' + (idx === 0 ? '🥇 1' : (idx === 1 ? '🥈 2' : (idx === 2 ? '🥉 3' : String(idx + 1)))) + '</td><td class="name-cell">' + stu.name + '</td>';
      for (let r = 0; r < rounds; r++) rowHtml += '<td>' + (typeof stu.roundScores[r] === 'number' ? stu.roundScores[r] : 0) + '</td>';
      rowHtml += '<td class="total-cell">' + stu.totalScore + '</td>';
      tr.innerHTML = rowHtml;
      tbody.appendChild(tr);
    });

    // Teacher Insights: Top 5 most-missed equations!
    const missed = Classroom.getTopMissedEquations(5);
    const insCard = $('lb-insights-card');
    const insList = $('lb-insights-list');
    if (missed.length > 0) {
      insCard.classList.remove('hidden');
      insList.innerHTML = '';
      missed.forEach(function (m) {
        const ch = document.createElement('span');
        ch.className = 'insight-chip';
        ch.innerHTML = '<span class="insight-eq">' + m.eqFull + '</span><span class="insight-count">×' + m.count + '</span>';
        insList.appendChild(ch);
      });
    } else {
      insCard.classList.add('hidden');
    }

    // Prepare winner certificate fields
    const winner = sorted[0];
    if (winner) {
      $('cert-winner-name').textContent = winner.name;
      const opLbl = Classroom.getOperationLabel(Classroom.config.operation, Classroom.config.subOption);
      const descBox = $('cert-desc-box');
      if (descBox) descBox.innerHTML = tr('cert_desc_html', { score: winner.totalScore, op: opLbl });
      const d = new Date();
      $('cert-date').textContent = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }

  /* ---------------- Event Wiring ---------------- */
  function initEvents() {
    document.addEventListener('pointerdown', function () { Sound.unlock(); }, { once: true });

    // Fullscreen toggle for Smartboards
    $('btn-fullscreen').addEventListener('click', function () {
      Sound.click();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen && document.exitFullscreen().catch(function () {});
      }
    });
    document.addEventListener('fullscreenchange', function () {
      $('fullscreen-icon').textContent = document.fullscreenElement ? '🗗' : '⛶';
    });

    // UI Theme Switcher
    $('btn-theme-menu').addEventListener('click', function (e) {
      e.stopPropagation(); Sound.click();
      if (I18n && typeof I18n.closeAllLangMenus === 'function') I18n.closeAllLangMenus();
      const pop = $('theme-popover');
      const willOpen = pop.classList.contains('hidden');
      pop.classList.toggle('hidden', !willOpen);
      $('btn-theme-menu').setAttribute('aria-expanded', String(willOpen));
    });
    document.querySelectorAll('[data-ui-theme-pick]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        applyUiTheme(btn.getAttribute('data-ui-theme-pick'));
        $('theme-popover').classList.add('hidden');
        $('btn-theme-menu').setAttribute('aria-expanded', 'false');
      });
    });
    document.addEventListener('click', function (e) {
      const pop = $('theme-popover');
      if (pop && !pop.classList.contains('hidden') && e.target && typeof e.target.closest === 'function' && !e.target.closest('.theme-switcher-wrap')) {
        pop.classList.add('hidden');
        $('btn-theme-menu').setAttribute('aria-expanded', 'false');
      }
    });

    // Explicit Stop Camera handlers (ONLY place releasing camera tracks!)
    function explicitStopCamera() {
      Sound.click();
      PoseTracker.releaseCamera();
      syncHeader();
      showToast(tr('cam_stopped_toast'), '');
      if (currentScreen === 'classroom-ready') {
        $('ready-camera-status').textContent = tr('cam_stopped_ready');
      }
    }
    $('btn-stop-camera-header').addEventListener('click', explicitStopCamera);
    $('btn-ready-stop-camera').addEventListener('click', explicitStopCamera);

    // Header 7-language dropdown
    const langBtn = $('lang-switcher-btn');
    if (langBtn && I18n) {
      langBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const pop = $('theme-popover');
        if (pop) pop.classList.add('hidden');
        const tBtn = $('btn-theme-menu');
        if (tBtn) tBtn.setAttribute('aria-expanded', 'false');
        I18n.toggleLangMenu('lang-switcher-menu', e);
      });
    }

    // Slide-out Menu Drawer + Header Quick Action Pills
    const btnMainMenu = $('btn-main-menu');
    if (btnMainMenu) btnMainMenu.addEventListener('click', function () { Sound.click(); toggleMainDrawer(); });
    const btnCloseMenu = $('btn-close-menu');
    if (btnCloseMenu) btnCloseMenu.addEventListener('click', function () { Sound.click(); toggleMainDrawer(false); });
    const menuBackdrop = $('game-menu-backdrop');
    if (menuBackdrop) menuBackdrop.addEventListener('click', function () { toggleMainDrawer(false); });
    const btnDrawerLogout = $('btn-drawer-logout');
    if (btnDrawerLogout) btnDrawerLogout.addEventListener('click', function () { toggleMainDrawer(false); backToEntryPage(); });
    const btnDrawerFs = $('btn-drawer-fullscreen');
    if (btnDrawerFs) btnDrawerFs.addEventListener('click', function () { toggleMainDrawer(false); $('btn-fullscreen').click(); });
    document.querySelectorAll('[data-hview]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const targetView = btn.getAttribute('data-hview');
        Sound.click();
        toggleMainDrawer(false);
        showScreen('solo-hub');
        switchSoloView(targetView);
      });
    });

    // Interactive Player Avatar Trigger (Header ONLY) -> Open Player Settings Modal!
    $('btn-home').addEventListener('click', function () {
      Sound.click();
      openPlayerSettingsModal();
    });

    // Player Settings Modal Handlers
    const btnClosePs = $('btn-close-ps-modal');
    if (btnClosePs) btnClosePs.addEventListener('click', function () { Sound.click(); closePlayerSettingsModal(); });
    const psModal = $('player-settings-modal');
    if (psModal) psModal.addEventListener('click', function (e) { if (e.target === psModal) closePlayerSettingsModal(); });
    const btnPsSaveName = $('btn-ps-save-name');
    if (btnPsSaveName && Auth) {
      btnPsSaveName.addEventListener('click', function () {
        const ni = $('ps-name-input');
        const newName = ni ? ni.value.trim() : '';
        if (!newName) { showToast(tr('ps_name_empty'), 'error'); return; }
        const prof = Shop.getActiveProfile();
        const res = Auth.updateDisplayName(prof && !prof.isVirtual ? prof.id : null, newName);
        if (res.ok) {
          Sound.equip();
          if (prof && !prof.isVirtual) prof.name = res.name;
          if (activeAppSession) activeAppSession.displayName = res.name;
          if ($('ps-player-name')) $('ps-player-name').textContent = res.name;
          syncHeader();
          if (currentScreen === 'solo-hub') renderSoloHub();
          triggerCloudSync(true);
      syncRosterSummaryToClass(Shop.getActiveProfile());
          showToast(tr('ps_name_saved'), 'success');
        }
      });
    }
    const btnPsChangeAv = $('btn-ps-change-avatar');
    if (btnPsChangeAv) {
      btnPsChangeAv.addEventListener('click', function () {
        Sound.click();
        closePlayerSettingsModal();
        showScreen('avatar-studio');
      });
    }
    // Show/Hide password eye toggles
    document.querySelectorAll('[data-toggle-eye]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const inp = $(btn.getAttribute('data-toggle-eye'));
        if (!inp) return;
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.textContent = show ? '🙈' : '👁️';
      });
    });

    // Local Account Security inside Player Settings Modal
    if ($('btn-ps-add-pwd')) $('btn-ps-add-pwd').addEventListener('click', function () { Sound.click(); openPsPwdForm('add'); });
    if ($('btn-ps-change-pwd')) $('btn-ps-change-pwd').addEventListener('click', function () { Sound.click(); openPsPwdForm('change'); });
    if ($('btn-ps-remove-pwd')) $('btn-ps-remove-pwd').addEventListener('click', function () { Sound.click(); openPsPwdForm('remove'); });
    if ($('btn-ps-pwd-cancel')) $('btn-ps-pwd-cancel').addEventListener('click', function () { Sound.click(); if ($('ps-pwd-form')) $('ps-pwd-form').classList.add('hidden'); setInlineErrGame($('ps-pwd-error'), ''); });
    if ($('ps-pwd-form') && Auth && Vault) {
      $('ps-pwd-form').addEventListener('submit', function (e) {
        e.preventDefault();
        const activeProf = Shop.getActiveProfile();
        if (!activeProf || activeProf.isVirtual) return;
        const fresh = Auth.getLocalProfileById ? (Auth.getLocalProfileById(activeProf.id) || activeProf) : activeProf;
        const curPwd = $('ps-pwd-current') ? $('ps-pwd-current').value : '';
        const newPwd = $('ps-pwd-new') ? $('ps-pwd-new').value : '';
        const cfmPwd = $('ps-pwd-confirm') ? $('ps-pwd-confirm').value : '';

        const verifyCurrent = function () {
          if (psPwdMode === 'add') return Promise.resolve(true);
          return Vault.verifyPassword(curPwd, fresh.passwordSalt, fresh.passwordHash);
        };

        verifyCurrent().then(function (ok) {
          if (!ok) {
            setInlineErrGame($('ps-pwd-error'), tr('sec_current_wrong'));
            triggerShakeGame($('ps-pwd-form'));
            return;
          }
          if (psPwdMode === 'remove') {
            Auth.removeLocalProfilePassword(fresh.id);
            syncPsSecurityUI(fresh);
            showToast(tr('sec_pwd_removed_ok'), 'success');
            return;
          }
          if (newPwd.length < 4) {
            setInlineErrGame($('ps-pwd-error'), tr('pwd_too_short'));
            return;
          }
          if (newPwd !== cfmPwd) {
            setInlineErrGame($('ps-pwd-error'), tr('pwd_mismatch'));
            return;
          }
          Vault.hashPassword(newPwd).then(function (hashed) {
            Auth.setLocalProfilePassword(fresh.id, hashed.salt, hashed.hash);
            syncPsSecurityUI(fresh);
            showToast(tr('sec_pwd_saved_ok'), 'success');
          });
        });
      });
    }

    // Join a Class & Start Teacher Mission handlers
    if ($('btn-ps-join-upgrade')) {
      $('btn-ps-join-upgrade').addEventListener('click', function () {
        const upgCard = $('ps-upgrade-card');
        if (upgCard) upgCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if ($('ps-upgrade-email')) setTimeout(function () { $('ps-upgrade-email').focus(); }, 220);
      });
    }
    if ($('btn-dismiss-teacher-mission')) {
      $('btn-dismiss-teacher-mission').addEventListener('click', function () {
        try {
          var raw = localStorage.getItem(scopedKey('teacher_mission_latest'));
          var m = raw ? JSON.parse(raw) : null;
          if (m) sessionStorage.setItem('dhihnius_dismissed_mission', String(m.id || m.title));
        } catch (e) {}
        if ($('teacher-mission-banner')) $('teacher-mission-banner').classList.add('hidden');
      });
    }
    if ($('ps-join-class-form')) {
      $('ps-join-class-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var code = ($('ps-join-code-input') ? $('ps-join-code-input').value : '').trim().toUpperCase();
        if (!code) return;
        if (!activeAppSession || activeAppSession.mode !== 'solo-cloud' || !global.firebase || !global.firebase.firestore) {
          showToast(tr('t_join_need_cloud'), 'gold');
          return;
        }
        global.firebase.firestore().collection('classCodes').doc(code).get()
          .then(function (snap) {
            if (!snap || !snap.exists) { showToast(tr('t_join_not_found'), 'error'); return; }
            var data = snap.data() || {};
            localStorage.setItem(scopedKey('joined_class'), JSON.stringify({ classId: data.classId, className: data.className || code, joinCode: code }));
            // Persist joined class metadata in dhihnius_users/{uid} respecting hard load gate!
            if (Auth && Auth.isCloudGateOpen && Auth.isCloudGateOpen(activeAppSession.uid)) {
              global.firebase.firestore().collection('dhihnius_users').doc(activeAppSession.uid).set({
                classId: data.classId,
                className: data.className || code,
                joinCode: code,
                updatedAt: Date.now()
              }, { merge: true }).catch(function () {});
            }
            renderJoinedClassUI();
            subscribeClassAssignments();
            syncRosterSummaryToClass(Shop.getActiveProfile());
            showToast(tr('t_join_ok', { name: data.className || code }), 'success');
          })
          .catch(function () { showToast(tr('t_join_not_found'), 'error'); });
      });
    }
    if ($('btn-ps-leave-class')) {
      $('btn-ps-leave-class').addEventListener('click', function () {
        const jc = getJoinedClassInfo();
        openConfirmModal({
          icon: '🚪',
          title: tr('cfm_leave_class_title'),
          message: tr('cfm_leave_class_msg'),
          itemName: (jc && (jc.className || jc.joinCode)) || '',
          confirmLabel: tr('t_join_leave'),
          onConfirm: function () {
            localStorage.removeItem(scopedKey('joined_class'));
            if (activeAppSession && activeAppSession.mode === 'solo-cloud' && Auth && Auth.isCloudGateOpen && Auth.isCloudGateOpen(activeAppSession.uid) && global.firebase && global.firebase.firestore) {
              global.firebase.firestore().collection('dhihnius_users').doc(activeAppSession.uid).set({ classId: null, className: null, joinCode: null, updatedAt: Date.now() }, { merge: true }).catch(function () {});
            }
            renderJoinedClassUI();
            subscribeClassAssignments();
            showToast(tr('cfm_leave_class_done'), 'success');
          }
        });
      });
    }
    if ($('btn-start-teacher-mission')) {
      $('btn-start-teacher-mission').addEventListener('click', function () {
        try {
          var raw = localStorage.getItem(scopedKey('teacher_mission_latest'));
          var m = raw ? JSON.parse(raw) : null;
          if (!m) return;
          Sound.start();
          var opsList = (Array.isArray(m.ops) && m.ops.length) ? m.ops : ['mul'];
          launchTargetedSoloSession(opsList.length === 1 ? opsList[0] : 'mixed', m.table || 'all', m.duration || 60, false, false, opsList);
        } catch (e) {}
      });
    }

    // Encrypted .dns Export / Import inside Player Settings Modal
    if ($('btn-ps-export-dns')) {
      $('btn-ps-export-dns').addEventListener('click', function () {
        Sound.click();
        if ($('dns-export-pass')) { $('dns-export-pass').value = ''; $('dns-export-pass').type = 'password'; }
        $('modal-dns-export').classList.remove('hidden');
      });
    }
    if ($('btn-close-dns-export')) $('btn-close-dns-export').addEventListener('click', function () { $('modal-dns-export').classList.add('hidden'); });
    if ($('dns-export-form') && Auth && Vault) {
      $('dns-export-form').addEventListener('submit', function (e) {
        e.preventDefault();
        const prof = Shop.getActiveProfile();
        const pass = $('dns-export-pass') ? $('dns-export-pass').value : '';
        const payload = Auth.buildProfileExportPayload(prof);
        Vault.encryptToDns(payload, { type: 'profile', passphrase: pass, summary: Auth.summarizeProfile(prof) })
          .then(function (dnsStr) {
            const fname = Vault.downloadDnsFile(dnsStr, 'Dhihnius_' + (prof.name || 'Student'));
            $('modal-dns-export').classList.add('hidden');
            showToast(tr('dns_export_ok', { file: fname }), 'success');
          })
          .catch(function () { showToast(tr('dns_export_err'), 'error'); });
      });
    }

    if ($('btn-ps-import-dns') && $('game-dns-file-input')) {
      $('btn-ps-import-dns').addEventListener('click', function () {
        Sound.click();
        $('game-dns-file-input').value = '';
        $('game-dns-file-input').click();
      });
      $('game-dns-file-input').addEventListener('change', function (e) {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = function () { handleGameDnsRawText(String(r.result || '')); };
        r.onerror = function () { showToast(tr('dns_invalid_file'), 'error'); };
        r.readAsText(f, 'utf-8');
      });
    }

    if ($('btn-close-dns-pass')) $('btn-close-dns-pass').addEventListener('click', function () { $('modal-dns-passphrase').classList.add('hidden'); });
    if ($('dns-pass-form') && Vault) {
      $('dns-pass-form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!gamePendingDnsRaw) return;
        Vault.decryptFromDns(gamePendingDnsRaw, $('dns-pass-input').value).then(function (decrypted) {
          $('modal-dns-passphrase').classList.add('hidden');
          showGameDnsImportPreview(decrypted);
        }).catch(function (err) {
          const msg = err && err.message === 'WEBCRYPTO_REQUIRED'
            ? tr('dns_webcrypto_req')
            : (err && err.message === 'WRONG_PASSPHRASE' ? tr('dns_wrong_pass') : tr('dns_tampered_file'));
          setInlineErrGame($('dns-pass-error'), msg);
          triggerShakeGame($('dns-pass-card'));
        });
      });
    }

    if ($('btn-close-dns-imp')) $('btn-close-dns-imp').addEventListener('click', function () { $('modal-dns-import-preview').classList.add('hidden'); gamePendingDnsDecrypted = null; });
    document.querySelectorAll('.dns-strategy-opt input[type="radio"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        document.querySelectorAll('.dns-strategy-opt').forEach(function (lbl) {
          const inp = lbl.querySelector('input[type="radio"]');
          lbl.classList.toggle('active', Boolean(inp && inp.checked));
        });
      });
    });
    if ($('btn-dns-confirm-import') && Auth) {
      $('btn-dns-confirm-import').addEventListener('click', function () {
        if (!gamePendingDnsDecrypted) return;
        const picked = document.querySelector('input[name="dns-strategy"]:checked');
        const strategy = picked ? picked.value : 'smart';
        const res = Auth.importDnsProfiles(gamePendingDnsDecrypted, strategy);
        $('modal-dns-import-preview').classList.add('hidden');
        gamePendingDnsDecrypted = null;
        if (res.activeProfileId) {
          Shop.setActiveProfile(res.activeProfileId);
          if (activeAppSession && activeAppSession.mode === 'solo-local') {
            activeAppSession.profileId = res.activeProfileId;
            if (res.importedNames[0]) activeAppSession.displayName = res.importedNames[0];
          }
        }
        syncHeader();
        if (currentScreen === 'solo-hub') renderSoloHub();
        if ($('player-settings-modal') && !$('player-settings-modal').classList.contains('hidden')) openPlayerSettingsModal();
        showToast(res.count === 1 ? tr('dns_import_ok_one', { name: res.importedNames[0] || '' }) : tr('dns_import_ok_many', { n: res.count }), 'success');
      });
    }

    const psUpgradeForm = $('ps-upgrade-form');
    if (psUpgradeForm && Auth) {
      psUpgradeForm.addEventListener('submit', function (e) {
        e.preventDefault();
        Sound.click();
        const email = $('ps-upgrade-email') ? $('ps-upgrade-email').value.trim() : '';
        const pass = $('ps-upgrade-pass') ? $('ps-upgrade-pass').value : '';
        const prof = Shop.getActiveProfile();
        const scData = getSmartCoachRaw(prof && prof.id);
        Auth.upgradeLocalToCloud(prof, scData, email, pass).then(function (res) {
          showToast(res.message, res.ok ? 'success' : 'gold');
          if (res.ok) {
            activeAppSession = Auth.getSession();
            syncHeader();
            renderJoinedClassUI();
            closePlayerSettingsModal();
          }
        });
      });
    }
    const btnPsUpgradeGoogle = $('btn-ps-upgrade-google');
    if (btnPsUpgradeGoogle && Auth && Auth.upgradeLocalWithGoogle) {
      btnPsUpgradeGoogle.addEventListener('click', function () {
        Sound.click();
        const prof = Shop.getActiveProfile();
        const scData = getSmartCoachRaw(prof && prof.id);
        Auth.upgradeLocalWithGoogle(prof, scData).then(function (res) {
          showToast(res.message, res.ok ? 'success' : 'gold');
          if (res.ok) {
            activeAppSession = Auth.getSession();
            syncHeader();
            renderJoinedClassUI();
            closePlayerSettingsModal();
          }
        });
      });
    }
    const btnPsLogout = $('btn-ps-logout');
    if (btnPsLogout) btnPsLogout.addEventListener('click', function () { closePlayerSettingsModal(); backToEntryPage(); });
    const btnPsDelete = $('btn-ps-delete');
    if (btnPsDelete) {
      btnPsDelete.addEventListener('click', function () {
        Sound.click();
        const box = $('ps-delete-confirm-box');
        if (box) box.classList.remove('hidden');
      });
    }
    const btnPsCancelDel = $('btn-ps-cancel-delete');
    if (btnPsCancelDel) {
      btnPsCancelDel.addEventListener('click', function () {
        Sound.click();
        const box = $('ps-delete-confirm-box');
        if (box) box.classList.add('hidden');
      });
    }
    // Cloud Change Password inside Player Settings
    if ($('ps-cloud-pwd-form') && Auth) {
      $('ps-cloud-pwd-form').addEventListener('submit', function (e) {
        e.preventDefault();
        const cur = $('ps-cpwd-cur').value, nw = $('ps-cpwd-new').value, cfm = $('ps-cpwd-cfm').value;
        if (nw !== cfm) { showToast(tr('pwd_mismatch'), 'error'); return; }
        Auth.changeCloudPassword(cur, nw).then(function (res) {
          showToast(res.message, res.ok ? 'success' : 'error');
          if (res.ok) $('ps-cloud-pwd-form').reset();
        });
      });
    }
    // Voice fallback button
    if ($('btn-voice-fallback')) {
      $('btn-voice-fallback').addEventListener('click', function () {
        if (!currentSession) return;
        if (VoiceAnswer) VoiceAnswer.stop();
        currentSession.controlMode = 'mouse';
        if ($('voice-hud-bar')) $('voice-hud-bar').classList.add('hidden');
        showToast(tr('voice_fallback_btn'), 'success');
      });
    }
    // 4-Limb Fitness Coach touch fallback clicks on corner cards
    ['top-left', 'top-right', 'bottom-left', 'bottom-right'].forEach(function (z, idx) {
      const el = $('fit-card-' + z);
      if (el) el.addEventListener('click', function () {
        if (!currentSession || !currentSession.running || currentSession.locked) return;
        handleAnswerSelection(currentSession.currentProblem.options[idx], idx);
      });
    });
    if ($('btn-fit-fallback-mouse')) {
      $('btn-fit-fallback-mouse').addEventListener('click', function () {
        if (!currentSession) return;
        clearCamCalibration();
        PoseTracker.releaseCamera();
        currentSession.controlMode = 'mouse';
        if ($('arena-fitness')) $('arena-fitness').classList.add('hidden');
        $('arena-mouse').classList.remove('hidden');
        mountStage('play-stage-mount-mouse');
        displayNextProblem();
        showToast(tr('cam_fallback_btn'), 'success');
      });
    }
    // Parent Praise Badge Claim (+10 bonus coins!) — delegated + double-click locked + confetti!
    function spawnPraiseConfetti(anchorEl) {
      const rect = anchorEl ? anchorEl.getBoundingClientRect() : { left: global.innerWidth / 2, top: global.innerHeight / 3, width: 0, height: 0 };
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#a855f7', '#facc15'];
      for (let i = 0; i < 20; i++) {
        const piece = document.createElement('span');
        piece.className = 'dh-confetti-piece';
        const angle = (Math.PI * 2 * i) / 20 + Math.random() * 0.3;
        const dist = 60 + Math.random() * 110;
        piece.style.left = cx + 'px';
        piece.style.top = cy + 'px';
        piece.style.background = colors[i % colors.length];
        piece.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
        piece.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 40) + 'px');
        document.body.appendChild(piece);
        setTimeout(function () { piece.remove(); }, 950);
      }
    }

    document.addEventListener('click', function (e) {
      const claimBtn = e.target && e.target.closest ? e.target.closest('#btn-claim-parent-praise') : null;
      if (!claimBtn) return;
      e.preventDefault();
      e.stopPropagation();
      if (isClaimingPraise || !activePendingPraise || !Auth) return;
      isClaimingPraise = true;
      claimBtn.disabled = true;
      const coinsAdd = Math.max(10, Number(activePendingPraise.coins || 10));
      const praiseSnapshot = activePendingPraise;
      const claimFn = (typeof Auth.claimPendingPraise === 'function')
        ? Auth.claimPendingPraise(coinsAdd)
        : Promise.resolve({ ok: true });

      claimFn.then(function (res) {
        if (res && res.ok === false) {
          console.error('[PRAISE CLAIM] Failed:', res.message);
          showToast(res.message || tr('p_praise_claim_err'), 'error');
          return;
        }
        activePendingPraise = null;
        spawnPraiseConfetti(claimBtn);
        if ($('parent-praise-banner')) $('parent-praise-banner').classList.add('hidden');
        Shop.addCoins(coinsAdd);
        if (Sound && Sound.victory) Sound.victory();
        showToast(tr('p_praise_coins_toast'), 'success');
        syncHeader();
        if (currentScreen === 'solo-hub') renderSoloHub();
        triggerCloudSync(true);
      }).catch(function (err) {
        console.error('[PRAISE CLAIM] Unexpected error:', err);
        activePendingPraise = praiseSnapshot;
        showToast(tr('p_praise_claim_err'), 'error');
      }).finally(function () {
        isClaimingPraise = false;
        claimBtn.disabled = false;
      });
    });

    // Parent Link Request Accept / Reject
    if ($('btn-accept-parent-req')) {
      $('btn-accept-parent-req').addEventListener('click', function () {
        if (!activeParentReq || !Auth) return;
        Auth.respondParentRequest(activeParentReq.id, activeParentReq.parentUid, true).then(function (res) {
          showToast(res.message, res.ok ? 'success' : 'error');
          if ($('parent-req-banner')) $('parent-req-banner').classList.add('hidden');
          activeParentReq = null;
        });
      });
    }
    if ($('btn-reject-parent-req')) {
      $('btn-reject-parent-req').addEventListener('click', function () {
        if (!activeParentReq || !Auth) return;
        Auth.respondParentRequest(activeParentReq.id, activeParentReq.parentUid, false).then(function (res) {
          showToast(res.message, 'success');
          if ($('parent-req-banner')) $('parent-req-banner').classList.add('hidden');
          activeParentReq = null;
        });
      });
    }

    const btnPsConfirmDel = $('btn-ps-confirm-delete');
    if (btnPsConfirmDel && Auth) {
      btnPsConfirmDel.addEventListener('click', function () {
        const prof = Shop.getActiveProfile();
        const reauthPw = $('ps-del-reauth-pwd') ? $('ps-del-reauth-pwd').value : '';
        Sound.wrong();
        if (parentReqUnsub) { try { parentReqUnsub(); } catch (e) {} parentReqUnsub = null; }
        if (visitorStatsUnsub) { try { visitorStatsUnsub(); } catch (e) {} visitorStatsUnsub = null; }
        Auth.deleteCurrentUserAccount(reauthPw, prof && !prof.isVirtual ? prof.id : null).then(function (res) {
          if (res && res.ok) {
            closePlayerSettingsModal();
            global.location.href = res.redirectUrl || 'index.html?deleted=1';
          } else {
            showToast((res && res.message) || tr('fb_err_requires_recent_login'), 'error');
          }
        });
      });
    }

    // Teacher Dashboard buttons
    const btnTeacherCls = $('btn-teacher-open-classroom');
    if (btnTeacherCls) {
      btnTeacherCls.addEventListener('click', function () { Sound.click(); showScreen('classroom-setup'); });
    }
    const btnTeacherTry = $('btn-teacher-try-game');
    if (btnTeacherTry) {
      btnTeacherTry.addEventListener('click', function () { Sound.start(); startTeacherTrial(); });
    }
    const btnTeacherBack = $('btn-teacher-back-entry');
    if (btnTeacherBack) btnTeacherBack.addEventListener('click', backToEntryPage);

    // Classroom Setup Back button -> always return to teacher.html for teacher/linked classes!
    const btnClsBack = $('btn-cls-back');
    if (btnClsBack) {
      btnClsBack.addEventListener('click', function () {
        if ((linkedClassComp && linkedClassComp.launchedFromTeacher) || (activeAppSession && activeAppSession.role === 'teacher')) {
          Sound.click();
          try {
            if (activeAppSession && activeAppSession.originMode === 'solo-cloud' && activeAppSession.uid) {
              localStorage.setItem('dhihnius_session', JSON.stringify(Object.assign({}, activeAppSession, { mode: 'solo-cloud', role: 'teacher' })));
            }
          } catch (e) {}
          global.location.href = 'teacher.html';
        } else {
          backToEntryPage();
        }
      });
    }

    // Leaderboard Home button -> Entry Page (index.html)
    const btnLbHome = $('btn-lb-home');
    if (btnLbHome) btnLbHome.addEventListener('click', backToEntryPage);
    $('btn-render-2d').addEventListener('click', function () { setRenderMode('2d'); });
    $('btn-render-3d').addEventListener('click', function () { setRenderMode('3d'); });
    $('btn-mute').addEventListener('click', function () { Sound.toggleMute(); syncHeader(); });

    // Equation Voice Reading (Google TTS) Controls
    Sound.setSpeakingListener(function (isSpeaking) {
      const rb = $('btn-replay-speech');
      if (rb) rb.classList.toggle('speaking', isSpeaking);
    });
    $('btn-tts-toggle').addEventListener('click', function () {
      const enabled = Sound.toggleTTS();
      syncTTSButton();
      if (enabled && currentScreen === 'play' && currentSession && currentSession.currentProblem && !currentSession.locked) {
        const p = currentSession.currentProblem;
        Sound.speakEquation(p.a, p.symbol, p.b);
      }
      showToast(enabled ? tr('tts_on_toast') : tr('tts_off_toast'), '');
    });
    $('btn-replay-speech').addEventListener('click', function () {
      if (!currentSession || !currentSession.currentProblem) return;
      if (Sound.isMuted()) {
        showToast(tr('tts_muted_toast'), '');
        return;
      }
      const p = currentSession.currentProblem;
      Sound.speakEquation(p.a, p.symbol, p.b, true);
    });

    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () { Sound.click(); showScreen(btn.getAttribute('data-nav')); });
    });

    // Classroom Setup
    $('add-student-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const input = $('student-name-input');
      const res = Classroom.addStudent(input.value);
      if (res.ok) { Sound.click(); input.value = ''; renderClassroomSetup(); }
      else if (res.reason === 'duplicate') showToast(tr('student_dup_toast'), 'error');
      else if (res.reason === 'max') showToast(tr('student_max_toast'), 'error');
      input.focus();
    });

    $('btn-fill-sample').addEventListener('click', function () {
      Sound.click();
      const added = Classroom.fillSampleStudents();
      renderClassroomSetup();
      if (added > 0) showToast(tr('sample_added_toast', { n: added }), 'success');
    });

    // Saved Class Rosters
    $('save-roster-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const input = $('roster-name-input');
      const res = Classroom.saveCurrentRoster(input.value);
      if (res.ok) {
        Sound.buy(); input.value = '';
        renderSavedRosters();
        showToast(tr('roster_saved_toast', { name: res.name, n: res.count }), 'success');
      } else if (res.reason === 'empty-students') showToast(tr('roster_empty_students'), 'error');
      else showToast(tr('roster_empty_name'), 'error');
    });

    $('btn-cancel-delete-roster').addEventListener('click', function () {
      Sound.click(); pendingDeleteRosterId = null; $('modal-delete-roster').classList.add('hidden');
    });
    $('btn-confirm-delete-roster').addEventListener('click', function () {
      if (!pendingDeleteRosterId) return;
      const name = Classroom.deleteRoster(pendingDeleteRosterId);
      pendingDeleteRosterId = null;
      $('modal-delete-roster').classList.add('hidden');
      renderSavedRosters();
      if (name) showToast(tr('roster_deleted_toast', { name: name }), 'error');
    });

    // Reusable Custom Confirm Delete Modal buttons
    if ($('btn-cfm-del-cancel')) $('btn-cfm-del-cancel').addEventListener('click', function () { Sound.click(); closeConfirmModal(); });
    if ($('modal-confirm-delete')) $('modal-confirm-delete').addEventListener('click', function (e) { if (e.target === $('modal-confirm-delete')) closeConfirmModal(); });
    if ($('btn-cfm-del-ok')) {
      $('btn-cfm-del-ok').addEventListener('click', function () {
        Sound.click();
        const cb = pendingConfirmCallback;
        closeConfirmModal();
        if (typeof cb === 'function') cb();
      });
    }

    // Classroom Operation selector (MULTI-SELECT toggle pills!)
    document.querySelectorAll('#cls-op-row [data-cls-op]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Sound.click();
        const op = btn.getAttribute('data-cls-op');
        let list = Array.isArray(Classroom.config.operations) ? Classroom.config.operations.slice() : ['mul'];
        if (op === 'mixed') {
          Classroom.setConfig('operations', ['mul', 'add', 'sub', 'div']);
          Classroom.config.operation = 'mixed';
        } else {
          if (Classroom.config.operation === 'mixed') {
            Classroom.setConfig('operations', [op]);
          } else {
            const idx = list.indexOf(op);
            if (idx !== -1) {
              if (list.length > 1) list.splice(idx, 1);
            } else {
              list.push(op);
            }
            Classroom.setConfig('operations', list);
          }
        }
        syncClsOpButtons();
      });
    });

    $('cls-table-select').addEventListener('change', function (e) {
      Sound.click(); Classroom.setConfig('subOption', e.target.value);
    });

    // Explicit Numeric Inputs + Quick Presets (Classroom Rounds & Duration)
    $('cls-rounds-input').addEventListener('change', function (e) {
      Classroom.setConfig('rounds', e.target.value);
      e.target.value = String(Classroom.config.rounds);
      syncPresetPills('[data-setting="rounds"]', Classroom.config.rounds);
    });
    $('cls-duration-input').addEventListener('change', function (e) {
      Classroom.setConfig('duration', e.target.value);
      e.target.value = String(Classroom.config.duration);
      syncPresetPills('[data-setting="duration"]', Classroom.config.duration);
    });

    document.querySelectorAll('[data-setting]').forEach(function (row) {
      const key = row.getAttribute('data-setting');
      row.querySelectorAll('.seg-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          Sound.click();
          const val = btn.getAttribute('data-val');
          setExclusiveActive(row, btn);
          Classroom.setConfig(key, val);
          if (key === 'rounds') $('cls-rounds-input').value = String(Classroom.config.rounds);
          if (key === 'duration') $('cls-duration-input').value = String(Classroom.config.duration);
          if (key === 'render') setRenderMode(val, true);
        });
      });
    });

    $('btn-start-classroom').addEventListener('click', function () {
      // Sync latest typed numeric values before starting
      Classroom.setConfig('rounds', $('cls-rounds-input').value);
      Classroom.setConfig('duration', $('cls-duration-input').value);
      if (Classroom.students.length === 0) {
        Sound.wrong(); showToast(tr('student_min_toast'), 'error'); $('student-name-input').focus(); return;
      }
      Sound.start();
      Classroom.startCompetition();
      showScreen('classroom-ready');
    });

    $('btn-teacher-go').addEventListener('click', function () {
      const stu = Classroom.getCurrentStudent(); if (!stu) return;
      const opsList = Classroom.getOperationsList ? Classroom.getOperationsList() : [Classroom.config.operation || 'mul'];
      startSession({
        mode: 'classroom',
        playerName: stu.name,
        roundLabel: tr('ready_round_pill', { r: Classroom.currentRound, total: Classroom.config.rounds }),
        operation: opsList.length === 1 ? opsList[0] : 'mixed',
        operations: opsList,
        subOption: Classroom.config.subOption,
        duration: Classroom.config.duration,
        untimed: false,
        controlMode: Classroom.config.control
      });
    });

    $('btn-ready-end-to-lb').addEventListener('click', function () { finishClassroomEarlyToLeaderboard(); });
    $('btn-ready-cancel').addEventListener('click', function () { Sound.click(); PoseTracker.setDetectionPaused(true); showScreen('classroom-setup'); });

    // Clean Multi-View Student Dashboard Navigation Tabs
    document.querySelectorAll('[data-solo-view]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        Sound.click();
        switchSoloView(tab.getAttribute('data-solo-view'));
      });
    });

    // Quick link inside 1-line Coach Tip Pill -> Stats View
    const btnCoachStats = $('btn-coach-open-stats');
    if (btnCoachStats) {
      btnCoachStats.addEventListener('click', function () {
        Sound.click();
        switchSoloView('stats');
      });
    }

    // 2D / 3D quick toggle inside Practice Setup Card
    document.querySelectorAll('[data-render-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const picked = btn.getAttribute('data-render-pick');
        setRenderMode(picked);
        document.querySelectorAll('[data-render-pick]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-render-pick') === Shop.getRenderMode());
        });
      });
    });

    // Community View Sort Pills & Share Rank (single-select)
    document.querySelectorAll('#comm-sort-pills [data-comm-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Sound.click();
        activeCommSort = btn.getAttribute('data-comm-sort') || 'points';
        setExclusiveActive($('comm-sort-pills'), btn);
        renderCommunityView();
      });
    });
    const btnCommShare = $('btn-comm-share');
    if (btnCommShare) {
      btnCommShare.addEventListener('click', function () {
        Sound.click();
        const prof = Shop.getActiveProfile();
        const kpi = Coach ? Coach.getOverallKPIs(prof) : { accuracy: 0, streak: 0 };
        const name = (!prof.isVirtual && prof.name) ? prof.name : ((activeAppSession && activeAppSession.displayName) || tr('default_hero'));
        const text = tr('brand_name') + ' — ' + name + ' | ' + kpi.accuracy + '% | 🔥 ' + (kpi.streak || 0) + ' | https://tahergeniusacademy.github.io/dhihnius-game/';
        if (navigator.share) {
          navigator.share({ title: tr('brand_name'), text: text }).catch(function () {});
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            showToast(tr('comm_shared_ok'), 'success');
          }).catch(function () {
            showToast(tr('comm_shared_ok'), 'success');
          });
        } else {
          showToast(tr('comm_shared_ok'), 'success');
        }
      });
    }

    // Daily Challenge start button
    const btnStartDaily = $('btn-start-daily');
    if (btnStartDaily) btnStartDaily.addEventListener('click', function () { Sound.start(); startDailyChallengeSession(); });

    // Heatmap operation tabs (single-select)
    document.querySelectorAll('[data-heatmap-op]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Sound.click();
        activeHeatmapOp = btn.getAttribute('data-heatmap-op');
        setExclusiveActive($('heatmap-op-tabs'), btn);
        renderAnalyticsDashboard(Shop.getActiveProfile());
      });
    });

    // Print Student Report button
    const btnPrintReport = $('btn-print-student-report');
    if (btnPrintReport) {
      btnPrintReport.addEventListener('click', function () {
        Sound.click();
        document.body.classList.remove('printing-certificate');
        document.body.classList.add('printing-student-report');
        window.print();
        setTimeout(function () { document.body.classList.remove('printing-student-report'); }, 700);
      });
    }

    // Delete Local Account Modal (kept cleanly for compatibility)
    $('btn-cancel-delete-account').addEventListener('click', function () { Sound.click(); closeDeleteAccountModal(); });
    $('modal-delete-account').addEventListener('click', function (e) { if (e.target === $('modal-delete-account')) closeDeleteAccountModal(); });
    $('btn-confirm-delete-account').addEventListener('click', function () {
      if (!pendingDeleteProfileId) return;
      const res = Shop.deleteProfile(pendingDeleteProfileId);
      closeDeleteAccountModal();
      if (res.ok) { Sound.wrong(); showToast(tr('profile_deleted_toast', { name: res.deletedName }), 'error'); syncHeader(); renderSoloHub(); }
    });

    // Solo Multi-Select Operations & Duration
    document.querySelectorAll('[data-solo-op]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Sound.click();
        const op = btn.getAttribute('data-solo-op');
        if (op === 'mixed') {
          soloConfig.operation = 'mixed';
          soloConfig.selectedOps = ['mul', 'add', 'sub', 'div'];
        } else {
          if (soloConfig.operation === 'mixed') {
            soloConfig.operation = op;
            soloConfig.selectedOps = [op];
          } else {
            const idx = soloConfig.selectedOps.indexOf(op);
            if (idx !== -1) {
              if (soloConfig.selectedOps.length > 1) {
                soloConfig.selectedOps.splice(idx, 1);
              }
            } else {
              soloConfig.selectedOps.push(op);
            }
            soloConfig.operation = soloConfig.selectedOps.length === 1 ? soloConfig.selectedOps[0] : 'multi';
          }
        }
        syncSoloOpButtons();
      });
    });

    $('solo-table-select').addEventListener('change', function (e) { Sound.click(); soloConfig.subOption = e.target.value; });
    document.querySelectorAll('#res-quick-switch [data-rqs-ctrl]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const ctrl = btn.getAttribute('data-rqs-ctrl');
        soloConfig.control = ctrl;
        if (ctrl === 'camera' || ctrl === 'fitness') PoseTracker.ensureCameraReady({});
        document.querySelectorAll('#res-quick-switch [data-rqs-ctrl]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-rqs-ctrl') === ctrl);
        });
        Sound.click();
      });
    });
    if ($('res-qs-table')) {
      $('res-qs-table').addEventListener('change', function (e) {
        soloConfig.subOption = e.target.value;
        if ($('solo-table-select')) $('solo-table-select').value = e.target.value;
        Sound.click();
      });
    }
    if ($('btn-res-qs-mute')) {
      $('btn-res-qs-mute').addEventListener('click', function () {
        Sound.toggleMute();
        $('btn-res-qs-mute').textContent = Sound.isMuted() ? '🔇' : '🔊';
        syncHeader();
      });
    }

    $('solo-untimed-toggle').addEventListener('change', function (e) {
      Sound.click();
      soloConfig.untimed = !!e.target.checked;
      $('solo-duration-group').classList.toggle('hidden', soloConfig.untimed);
    });

    $('solo-duration-input').addEventListener('change', function (e) {
      const v = Math.max(10, Math.min(300, Math.round(Number(e.target.value) || 30)));
      soloConfig.duration = v; e.target.value = String(v);
      syncPresetPills('[data-solo-setting="duration"]', v);
    });

    document.querySelectorAll('[data-solo-setting]').forEach(function (row) {
      const key = row.getAttribute('data-solo-setting');
      row.querySelectorAll('.seg-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          Sound.click();
          setExclusiveActive(row, btn);
          if (key === 'duration') {
            soloConfig.duration = Number(btn.getAttribute('data-val'));
            $('solo-duration-input').value = String(soloConfig.duration);
          } else soloConfig[key] = btn.getAttribute('data-val');
        });
      });
    });

    $('btn-start-solo').addEventListener('click', function () {
      soloConfig.duration = Math.max(10, Math.min(300, Math.round(Number($('solo-duration-input').value) || 30)));
      Sound.start(); startSoloSession();
    });

    // Mastery Badges per-operation tabs (single-select)
    document.querySelectorAll('[data-mastery-op]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Sound.click();
        activeMasteryOp = btn.getAttribute('data-mastery-op');
        setExclusiveActive($('mastery-op-tabs'), btn);
        renderSoloHub();
      });
    });

    // Avatar Studio 360° Rotation Buttons
    $('btn-rot-left').addEventListener('click', function () {
      Sound.click();
      studioAutoSpin = false;
      $('btn-rot-auto').classList.remove('active');
      if (activeStage && activeStage.rotateBy) activeStage.rotateBy(-45);
    });
    $('btn-rot-right').addEventListener('click', function () {
      Sound.click();
      studioAutoSpin = false;
      $('btn-rot-auto').classList.remove('active');
      if (activeStage && activeStage.rotateBy) activeStage.rotateBy(45);
    });
    $('btn-rot-auto').addEventListener('click', function () {
      Sound.click();
      studioAutoSpin = !studioAutoSpin;
      $('btn-rot-auto').classList.toggle('active', studioAutoSpin);
      if (activeStage && activeStage.setAutoSpin) activeStage.setAutoSpin(studioAutoSpin);
    });
    $('btn-rot-front').addEventListener('click', function () {
      Sound.click();
      studioAutoSpin = false;
      $('btn-rot-auto').classList.remove('active');
      if (activeStage && activeStage.resetRotation) activeStage.resetRotation();
    });

    // Custom Avatar Studio
    document.querySelectorAll('.studio-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        Sound.click();
        activeAvatarTab = tab.getAttribute('data-avatar-tab');
        renderAvatarStudio();
      });
    });

    $('btn-avatar-random').addEventListener('click', function () {
      Sound.click();
      draftAvatar = AvatarBuilder.randomize();
      refreshStudioPreview();
      renderAvatarStudio();
      if (activeStage) activeStage.playBurst();
    });

    $('btn-avatar-dance').addEventListener('click', function () {
      Sound.correct();
      if (activeStage) activeStage.playDance();
    });

    $('btn-avatar-save').addEventListener('click', function () {
      Shop.saveCustomAvatar(draftAvatar);
      Sound.mastery();
      showToast(tr('studio_saved_toast'), 'gold');
      renderAvatarStudio();
      mountHeaderAvatar();
      triggerCloudSync(true);
      syncRosterSummaryToClass(Shop.getActiveProfile());
      if (activeStage) activeStage.playDance();
    });

    // Mega Shop (returns cleanly to the exact screen & tab student came from!)
    $('btn-shop-back').addEventListener('click', function () {
      Sound.click();
      const target = (lastScreenBeforeShop && lastScreenBeforeShop !== 'shop') ? lastScreenBeforeShop : 'solo-hub';
      showScreen(target);
      if (target === 'solo-hub' && lastSoloViewBeforeShop) {
        switchSoloView(lastSoloViewBeforeShop);
      }
    });
    document.querySelectorAll('.shop-tab').forEach(function (tab) {
      tab.addEventListener('click', function () { Sound.click(); activeShopTab = tab.getAttribute('data-tab'); setExclusiveActive(document.querySelectorAll('.shop-tab'), tab); renderShop(); });
    });
    document.querySelectorAll('.filter-chip[data-filter]').forEach(function (ch) {
      ch.addEventListener('click', function () { Sound.click(); activeShopFilter = ch.getAttribute('data-filter'); setExclusiveActive(document.querySelectorAll('.filter-chip[data-filter]'), ch); renderShop(); });
    });
    document.querySelectorAll('.filter-chip[data-rarity-filter]').forEach(function (ch) {
      ch.addEventListener('click', function () { Sound.click(); activeShopRarity = ch.getAttribute('data-rarity-filter'); setExclusiveActive(document.querySelectorAll('.filter-chip[data-rarity-filter]'), ch); renderShop(); });
    });
    // Avatar Studio local 2D | 3D toggle (synced with global mode & Shop!)
    document.querySelectorAll('[data-studio-render]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setRenderMode(btn.getAttribute('data-studio-render'));
      });
    });

    // Shop Preview local 2D | 3D toggle + Auto-Rotate toggle
    document.querySelectorAll('[data-shop-render]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setRenderMode(btn.getAttribute('data-shop-render'));
      });
    });
    if ($('btn-shop-rot-auto')) {
      $('btn-shop-rot-auto').addEventListener('click', function () {
        Sound.click();
        shopAutoSpin = !shopAutoSpin;
        $('btn-shop-rot-auto').classList.toggle('active', shopAutoSpin);
        if (activeStage && activeStageMountId === 'shop-stage-mount' && activeStage.setAutoSpin) {
          activeStage.setAutoSpin(shopAutoSpin);
        }
      });
    }
    $('btn-shop-random').addEventListener('click', function () {
      const picked = Shop.equipRandomOwned(activeShopTab);
      if (picked) {
        if (activeShopTab === 'themes') Shop.setUseCustomAvatar(false);
        Sound.equip(); previewState = null;
        if (activeStage) {
          if (activeStage.setLoopDance) activeStage.setLoopDance(null);
          activeStage.updateConfig(Shop.getEquippedConfig());
          if (activeShopTab === 'dances') { Shop.trackDanceTried(picked.id); activeStage.playDance(picked.id); }
          else activeStage.playBurst();
        }
        showToast(tr('shop_random_toast', { name: itemNameT(picked) }), 'success');
        renderShop();
      } else showToast(tr('shop_no_owned_cat'), 'error');
    });
    $('btn-remove-accessory').addEventListener('click', function () {
      Sound.click(); Shop.unequipAccessory(); previewState = null;
      if (activeStage) activeStage.updateConfig(Shop.getEquippedConfig());
      renderShop(); showToast(tr('shop_removed_acc'), '');
    });
    $('btn-preview-cancel').addEventListener('click', function () { Sound.click(); clearShopPreview(); });
    $('btn-preview-buy').addEventListener('click', function () { if (previewState) handleShopPurchaseOrEquip(previewState.category, previewState.item); });
    $('btn-preview-equip').addEventListener('click', function () { if (previewState) handleShopPurchaseOrEquip(previewState.category, previewState.item); });
    $('btn-preview-dance').addEventListener('click', function () {
      Sound.correct();
      const danceId = (previewState && previewState.category === 'dances') ? previewState.item.id : Shop.getEquippedConfig().dance.id;
      Shop.trackDanceTried(danceId);
      if (activeStage) activeStage.playDance(danceId);
    });
    $('btn-preview-angry').addEventListener('click', function () { Sound.wrong(); if (activeStage) activeStage.playAngry(); });

    // Play Screen Exit & End Game -> Leaderboard
    $('btn-exit-game').addEventListener('click', function () {
      Sound.click();
      const wasClass = currentSession && currentSession.mode === 'classroom';
      const wasTrial = isTeacherTrial;
      isTeacherTrial = false;
      pauseActiveSession(); currentSession = null;
      if (wasClass) showScreen('classroom-ready');
      else if (wasTrial) showScreen('teacher-hub');
      else showScreen('solo-hub');
    });

    $('btn-end-game-lb').addEventListener('click', function () {
      finishClassroomEarlyToLeaderboard();
    });

    document.querySelectorAll('#arena-mouse .answer-card').forEach(function (card) {
      card.addEventListener('click', function () {
        if (!currentSession || !currentSession.running || currentSession.locked) return;
        const idx = Number(card.getAttribute('data-index'));
        handleAnswerSelection(currentSession.currentProblem.options[idx], idx);
      });
    });

    $('cam-card-left').addEventListener('click', function () {
      if (!currentSession || !currentSession.running || currentSession.locked) return;
      handleAnswerSelection(currentSession.currentProblem.options[0], 0);
    });
    $('cam-card-right').addEventListener('click', function () {
      if (!currentSession || !currentSession.running || currentSession.locked) return;
      handleAnswerSelection(currentSession.currentProblem.options[1], 1);
    });

    $('btn-cam-fallback-mouse').addEventListener('click', function () {
      if (!currentSession) return;
      PoseTracker.releaseCamera(); // Explicit switch to Mouse/Touch releases camera!
      const opts = {
        mode: currentSession.mode,
        playerName: currentSession.playerName,
        roundLabel: currentSession.roundLabel,
        operation: currentSession.operation,
        subOption: currentSession.subOption,
        duration: Math.max(10, currentSession.remaining),
        untimed: currentSession.untimed,
        controlMode: 'mouse'
      };
      if (currentSession.mode === 'classroom') Classroom.setConfig('control', 'mouse');
      else soloConfig.control = 'mouse';
      startSession(opts);
    });

    // Keyboard shortcuts (Space on Ready Gate, 1-4 Mouse, Arrows Camera)
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if ($('modal-confirm-delete') && !$('modal-confirm-delete').classList.contains('hidden')) { closeConfirmModal(); return; }
        if ($('player-settings-modal') && !$('player-settings-modal').classList.contains('hidden')) { closePlayerSettingsModal(); return; }
        if (!$('modal-delete-account').classList.contains('hidden')) { closeDeleteAccountModal(); return; }
        if (!$('modal-delete-roster').classList.contains('hidden')) { $('modal-delete-roster').classList.add('hidden'); return; }
      }
      if (currentScreen === 'classroom-ready' && (e.code === 'Space' || e.key === ' ')) {
        e.preventDefault();
        $('btn-teacher-go').click();
        return;
      }
      if (currentScreen !== 'play' || !currentSession || !currentSession.running || currentSession.locked) return;
      if (currentSession.controlMode === 'mouse') {
        const idx = ['1', '2', '3', '4'].indexOf(e.key);
        if (idx !== -1 && currentSession.currentProblem && idx < currentSession.currentProblem.options.length) {
          handleAnswerSelection(currentSession.currentProblem.options[idx], idx);
        }
      } else {
        if (e.key === 'ArrowLeft') handleAnswerSelection(currentSession.currentProblem.options[0], 0);
        else if (e.key === 'ArrowRight') handleAnswerSelection(currentSession.currentProblem.options[1], 1);
      }
    });

    // Save Competition Results to Class History button
    if ($('btn-lb-save-class')) {
      $('btn-lb-save-class').addEventListener('click', function () {
        Sound.click();
        saveCompetitionResultsToClass(false);
      });
    }

    // Leaderboard & Printable Winner Certificate
    $('btn-lb-print').addEventListener('click', function () {
      Sound.click();
      document.body.classList.remove('printing-certificate');
      window.print();
    });
    $('btn-lb-certificate').addEventListener('click', function () {
      Sound.mastery();
      document.body.classList.add('printing-certificate');
      window.print();
      setTimeout(function () { document.body.classList.remove('printing-certificate'); }, 600);
    });
    $('btn-lb-replay').addEventListener('click', function () { Sound.start(); Classroom.replayCompetition(); showScreen('classroom-ready'); });
    $('btn-lb-setup').addEventListener('click', function () { Sound.click(); showScreen('classroom-setup'); });
  }

  function boot() {
    // Require active session from index.html; redirect gracefully if opened directly
    activeAppSession = (Auth && typeof Auth.requireSessionOrRedirect === 'function')
      ? Auth.requireSessionOrRedirect()
      : null;
    if (Auth && !activeAppSession) return;

    // Sync theme chosen on index.html
    const initialTheme = (Auth && typeof Auth.getSavedTheme === 'function')
      ? Auth.getSavedTheme()
      : Shop.getUiTheme();
    applyUiTheme(initialTheme, true);

    // Sync active local profile if chosen during login
    if (activeAppSession && activeAppSession.mode === 'solo-local' && activeAppSession.profileId) {
      Shop.setActiveProfile(activeAppSession.profileId);
    }

    if (Shop.getRenderMode() === '3d' && (!App.isWebGLAvailable || !App.isWebGLAvailable())) {
      Shop.setRenderMode('2d');
    }

    PoseTracker.callbacks.onCameraState = function () { syncHeader(); };
    initEvents();

    // Apply 7-language dictionary and hook live language switching across all dynamic views
    if (I18n) {
      I18n.applyTranslations(document);
      renderGameVisitedCountries();
      I18n.onChange(function () {
        syncHeader();
        renderGameVisitedCountries();
        if (currentScreen === 'teacher-hub') renderTeacherHub();
        else if (currentScreen === 'classroom-setup') renderClassroomSetup();
        else if (currentScreen === 'classroom-ready') renderClassroomReady();
        else if (currentScreen === 'solo-hub') { renderSoloHub(); mountHeaderAvatar(); }
        else if (currentScreen === 'avatar-studio') renderAvatarStudio();
        else if (currentScreen === 'shop') renderShop();
        else if (currentScreen === 'leaderboard') renderLeaderboard();
      });
    }

    syncHeader();

    // Two-Way Teacher Space -> Classroom Competition Handoff
    try {
      var compRaw = localStorage.getItem('dhihnius_class_competition_launch') || localStorage.getItem('dhihnius_smartboard_launch');
      if (compRaw) {
        var sb = JSON.parse(compRaw);
        localStorage.removeItem('dhihnius_class_competition_launch');
        localStorage.removeItem('dhihnius_smartboard_launch');
        if (sb && Array.isArray(sb.students) && sb.students.length) {
          Classroom.students = [];
          sb.students.forEach(function (item) {
            var nm = typeof item === 'string' ? item : (item && item.name);
            var extUid = (item && typeof item === 'object') ? (item.uid || item.id || null) : null;
            if (nm) Classroom.addStudent(nm, extUid);
          });
          if (Array.isArray(sb.suggestedOps) && sb.suggestedOps.length) {
            Classroom.setConfig('operations', sb.suggestedOps);
          } else {
            var opPick = sb.suggestedOp || sb.operation;
            if (opPick === 'mixed') {
              Classroom.setConfig('operations', ['mul', 'add', 'sub', 'div']);
              Classroom.config.operation = 'mixed';
            } else if (opPick) {
              Classroom.setConfig('operations', [opPick]);
            }
          }
          var tblPick = sb.suggestedTables || sb.subOption;
          if (tblPick) Classroom.setConfig('subOption', tblPick);
          if (sb.launchedFromTeacher || sb.className) {
            linkedClassComp = {
              classId: sb.classId || 'local',
              className: sb.className || 'Class',
              launchedFromTeacher: Boolean(sb.launchedFromTeacher),
              originUid: sb.originUid || null,
              originMode: sb.originMode || (sb.originUid ? 'solo-cloud' : 'solo-local')
            };
            lbSavedOnce = false;
          }
        }
      }
    } catch (e) {}

    // Direct role-based routing (index.html is the single Home page!)
    if (activeAppSession && activeAppSession.mode === 'classroom') {
      showScreen('classroom-setup');
    } else if (activeAppSession && activeAppSession.role === 'teacher') {
      showScreen('teacher-hub');
    } else {
      showScreen('solo-hub');
    }

    // Strict Server-First Role Guard + Live Parent Request Listener + Global Visitor Stats + State Restore
    // Stage size preference controls (Avatar & Camera, persisted in localStorage)
    let savedAvSz = 'md', savedCamSz = 'md';
    let showAvatarPref = true, showCameraPref = true;
    try {
      savedAvSz = localStorage.getItem('dhihnius_avatar_size') || 'md';
      savedCamSz = localStorage.getItem('dhihnius_camera_size') || 'md';
      showAvatarPref = localStorage.getItem('dhihnius_show_avatar') !== '0';
      showCameraPref = localStorage.getItem('dhihnius_show_camera') !== '0';
    } catch (e) {}
    applyStageSizePrefs(savedAvSz, savedCamSz);

    function applyStageVisibility() {
      document.documentElement.classList.toggle('hide-avatar', !showAvatarPref);
      document.documentElement.classList.toggle('hide-camera', !showCameraPref);
      const ab = $('btn-toggle-show-avatar');
      const cb = $('btn-toggle-show-camera');
      if (ab) {
        ab.classList.toggle('active', showAvatarPref);
        ab.setAttribute('aria-pressed', String(showAvatarPref));
        ab.textContent = tr(showAvatarPref ? 'toggle_avatar_show' : 'toggle_avatar_hide');
      }
      if (cb) {
        cb.classList.toggle('active', showCameraPref);
        cb.setAttribute('aria-pressed', String(showCameraPref));
        cb.textContent = tr(showCameraPref ? 'toggle_camera_show' : 'toggle_camera_hide');
      }
    }
    applyStageVisibility();
    if ($('btn-toggle-show-avatar')) $('btn-toggle-show-avatar').addEventListener('click', function () {
      showAvatarPref = !showAvatarPref;
      try { localStorage.setItem('dhihnius_show_avatar', showAvatarPref ? '1' : '0'); } catch (e) {}
      applyStageVisibility();
      if (Sound && Sound.click) Sound.click();
    });
    if ($('btn-toggle-show-camera')) $('btn-toggle-show-camera').addEventListener('click', function () {
      showCameraPref = !showCameraPref;
      try { localStorage.setItem('dhihnius_show_camera', showCameraPref ? '1' : '0'); } catch (e) {}
      applyStageVisibility();
      if (Sound && Sound.click) Sound.click();
    });

    // Mouse Drag-to-Resize grip handle for desktop Shop grid (persisted in dhihnius_shop_grid_h!)
    (function wireShopResizeGrip() {
      const grip = $('shop-resize-grip');
      const grid = $('shop-items-grid');
      if (!grip || !grid) return;
      try {
        const savedH = Number(localStorage.getItem('dhihnius_shop_grid_h') || 0);
        if (savedH >= 360 && savedH <= 900) {
          document.documentElement.style.setProperty('--shop-grid-h', savedH + 'px');
        }
      } catch (e) {}

      let dragging = false, startY = 0, startH = 0;
      grip.addEventListener('pointerdown', function (e) {
        dragging = true;
        startY = e.clientY;
        startH = grid.getBoundingClientRect().height || 520;
        grip.classList.add('dragging');
        if (grip.setPointerCapture) { try { grip.setPointerCapture(e.pointerId); } catch (err) {} }
      });
      grip.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        const nextH = Math.max(360, Math.min(900, Math.round(startH + (e.clientY - startY))));
        document.documentElement.style.setProperty('--shop-grid-h', nextH + 'px');
      });
      function finishDrag() {
        if (!dragging) return;
        dragging = false;
        grip.classList.remove('dragging');
        const val = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--shop-grid-h'), 10);
        if (val >= 360 && val <= 900) {
          try { localStorage.setItem('dhihnius_shop_grid_h', String(val)); } catch (err) {}
        }
      }
      grip.addEventListener('pointerup', finishDrag);
      grip.addEventListener('pointercancel', finishDrag);
      grip.addEventListener('dblclick', function () {
        document.documentElement.style.removeProperty('--shop-grid-h');
        try { localStorage.removeItem('dhihnius_shop_grid_h'); } catch (err) {}
      });
    })();
    document.querySelectorAll('#avatar-size-pills [data-avatar-size]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const val = btn.getAttribute('data-avatar-size');
        try { localStorage.setItem('dhihnius_avatar_size', val); } catch (e) {}
        applyStageSizePrefs(val, localStorage.getItem('dhihnius_camera_size') || 'md');
        if (Sound && Sound.click) Sound.click();
      });
    });
    document.querySelectorAll('#camera-size-pills [data-camera-size]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const val = btn.getAttribute('data-camera-size');
        try { localStorage.setItem('dhihnius_camera_size', val); } catch (e) {}
        applyStageSizePrefs(localStorage.getItem('dhihnius_avatar_size') || 'md', val);
        if (Sound && Sound.click) Sound.click();
      });
    });

    // In-game non-cheat smart booster buttons
    if ($('btn-use-freeze')) $('btn-use-freeze').addEventListener('click', function () {
      if (!currentSession || !currentSession.running || freezeUsedThisRound || !Shop.consumeBooster('freeze-time')) return;
      freezeUsedThisRound = true;
      currentSession.remaining = (currentSession.remaining || 0) + 5;
      updateTimerUI();
      showToast(tr('booster_used_freeze'), 'success');
      if (Sound && Sound.streak) Sound.streak();
      syncInGameBoostersUI();
      triggerCloudSync(false);
    });
    if ($('btn-use-hint')) $('btn-use-hint').addEventListener('click', function () {
      if (!currentSession || !currentSession.running || currentSession.locked || !currentSession.currentProblem || !Shop.consumeBooster('smart-hint')) return;
      const opts = currentSession.currentProblem.options || [];
      const ans = currentSession.currentProblem.answer;
      const wrongCards = [];
      document.querySelectorAll('#arena-mouse .answer-card').forEach(function (card, idx) {
        if (!card.disabled && !card.classList.contains('dimmed') && opts[idx] !== ans) wrongCards.push(card);
      });
      if (wrongCards.length > 0) {
        const victim = wrongCards[Math.floor(Math.random() * wrongCards.length)];
        victim.disabled = true;
        victim.classList.add('dimmed');
      }
      showToast(tr('booster_used_hint'), 'gold');
      if (Sound && Sound.equip) Sound.equip();
      syncInGameBoostersUI();
      triggerCloudSync(false);
    });

    // Reverse Operations Mode toggle pill (persisted device-globally)
    const revBtn = $('btn-solo-reverse-mode');
    if (revBtn) {
      revBtn.classList.toggle('active', soloReverseMode);
      revBtn.setAttribute('aria-pressed', String(soloReverseMode));
      revBtn.addEventListener('click', function () {
        soloReverseMode = !soloReverseMode;
        try { localStorage.setItem('dhihnius_reverse_mode', soloReverseMode ? '1' : '0'); } catch (e) {}
        revBtn.classList.toggle('active', soloReverseMode);
        revBtn.setAttribute('aria-pressed', String(soloReverseMode));
        if (Sound && Sound.click) Sound.click();
      });
    }

    if (Auth && typeof Auth.subscribeVisitorStats === 'function') {
      visitorStatsUnsub = Auth.subscribeVisitorStats(function (globalList) { renderGameVisitedCountries(globalList); });
    }
    if (StateRestore) {
      StateRestore.bindScrollTracking('game');
      const savedV = StateRestore.load('game');
      const restorableScreens = ['solo-hub', 'shop', 'avatar-studio', 'classroom-setup', 'teacher-hub'];
      if (savedV.entity && restorableScreens.indexOf(savedV.entity) !== -1 && savedV.entity !== currentScreen) {
        if (savedV.entity !== 'classroom-setup' || (activeAppSession && activeAppSession.mode === 'classroom')) {
          showScreen(savedV.entity);
        }
      }
      if (savedV.tab && ['play', 'stats', 'mastery', 'community'].indexOf(savedV.tab) !== -1 && currentScreen === 'solo-hub') {
        switchSoloView(savedV.tab);
      }
      StateRestore.restoreScroll(savedV.scrollY);
    }
    if (Auth && activeAppSession && activeAppSession.mode === 'solo-cloud' && activeAppSession.email && global.firebase && global.firebase.firestore) {
      try {
        parentReqUnsub = global.firebase.firestore().collection('parent_requests')
          .where('childEmail', '==', String(activeAppSession.email).trim().toLowerCase())
          .where('status', '==', 'pending')
          .onSnapshot(function (snap) {
            if (!snap || snap.empty) {
              activeParentReq = null;
              if ($('parent-req-banner')) $('parent-req-banner').classList.add('hidden');
              return;
            }
            const doc = snap.docs[0];
            const d = doc.data() || {};
            activeParentReq = { id: doc.id, parentUid: d.parentUid, parentName: d.parentName || d.parentEmail };
            if ($('parent-req-text')) $('parent-req-text').textContent = (d.parentName || '') + ' (' + (d.parentEmail || '') + ')';
            if ($('parent-req-banner')) $('parent-req-banner').classList.remove('hidden');
          }, function () {});
      } catch (e) {}
    }
  function cleanupGameListeners() {
      if (parentReqUnsub) { try { parentReqUnsub(); } catch (e) {} parentReqUnsub = null; }
      if (parentPraiseUnsub) { try { parentPraiseUnsub(); } catch (e) {} parentPraiseUnsub = null; }
      if (classAssignUnsub) { try { classAssignUnsub(); } catch (e) {} classAssignUnsub = null; }
      if (visitorStatsUnsub) { try { visitorStatsUnsub(); } catch (e) {} visitorStatsUnsub = null; }
      activePendingPraise = null;
      activeAssignmentId = null;
      classAssignments = [];
      if (VoiceAnswer) VoiceAnswer.stop();
    }
    global.addEventListener('beforeunload', cleanupGameListeners);
    if (Auth && typeof Auth.registerCleanupListener === 'function') {
      Auth.registerCleanupListener(cleanupGameListeners);
    }

    // Live Teacher Assignments listener (classes/{classId}/assignments)
    subscribeClassAssignments();

    // Live Parent Praise Badge Listener (+10 bonus coins!)
    if (Auth && activeAppSession && activeAppSession.mode === 'solo-cloud' && activeAppSession.uid && global.firebase && global.firebase.firestore) {
      try {
        parentPraiseUnsub = global.firebase.firestore().collection('dhihnius_users').doc(activeAppSession.uid)
          .onSnapshot(function (snap) {
            if (!snap || !snap.exists) return;
            const d = snap.data() || {};
            const pr = d.pendingPraise;
            if (pr && pr.message && !pr.claimed) {
              activePendingPraise = pr;
              if ($('parent-praise-text')) $('parent-praise-text').textContent = (pr.parentName ? (pr.parentName + ': ') : '') + pr.message;
              if ($('parent-praise-banner')) $('parent-praise-banner').classList.remove('hidden');
            } else {
              activePendingPraise = null;
              if ($('parent-praise-banner')) $('parent-praise-banner').classList.add('hidden');
            }
          }, function () {});
      } catch (e) {}
    }

    // Parent 5-Min Challenge Deep-Link (?challenge=5min&op=mul&table=7&dur=300)
    try {
      if (global.location.search && global.location.search.indexOf('challenge=5min') !== -1 && currentScreen === 'solo-hub') {
        const sp = new URLSearchParams(global.location.search);
        const cOp = ['mul', 'add', 'sub', 'div'].indexOf(sp.get('op')) !== -1 ? sp.get('op') : 'mul';
        const cTbl = sp.get('table') || 'all';
        const cDur = Math.max(60, Math.min(600, Number(sp.get('dur')) || 300));
        if (global.history && global.history.replaceState) {
          global.history.replaceState(null, '', global.location.pathname);
        }
        setTimeout(function () {
          launchTargetedSoloSession(cOp, cTbl, cDur, false, false, [cOp]);
        }, 550);
      }
    } catch (e) {}

    if (Auth && typeof Auth.enforcePageRoleGuard === 'function') {
      Auth.enforcePageRoleGuard('student');
    }

    // Strict Cloud Hydration (ZERO Local<->Cloud bleed, Hard Load Gate, Metadata-Only Heartbeat)
    if (Auth && activeAppSession && activeAppSession.mode === 'solo-cloud' && activeAppSession.uid && typeof Auth.loadCloudProfile === 'function') {
      const uid = activeAppSession.uid;
      const cloudStateKey = Auth.getScopedKey('state_v2', 'cloud', uid);
      Auth.loadCloudProfile(uid).then(function (res) {
        if (!res || !res.ok) {
          // Offline or Firestore error: keep load gate CLOSED so nothing can overwrite remote data!
          return;
        }
        const guard = global.CloudTTLGuard || null;

        if (res.exists && res.data) {
          const remoteData = res.data;
          let hasAnyProgress = Boolean(res.hasProgress);
          try {
            const st = { version: 2, renderMode: Shop.getRenderMode(), uiTheme: Auth.getSavedTheme(), activeProfileId: null, profiles: [] };
            if (remoteData.profile) {
              // Firestore is the SINGLE source of truth for Cloud accounts — NEVER merge with Local storage!
              const rp = JSON.parse(JSON.stringify(remoteData.profile));
              rp.accountType = 'cloud';
              if (remoteData.name || remoteData.displayName) {
                rp.name = remoteData.name || remoteData.displayName;
              }
              st.profiles.push(rp);
              st.activeProfileId = rp.id;
              localStorage.setItem(cloudStateKey, JSON.stringify(st));
              if (remoteData.smartCoach && rp.id) {
                localStorage.setItem(Auth.getScopedKey('smart_coach_' + rp.id, 'cloud', uid), JSON.stringify(remoteData.smartCoach));
              }
              if (remoteData.classId) {
                localStorage.setItem(Auth.getScopedKey('joined_class', 'cloud', uid), JSON.stringify({
                  classId: remoteData.classId,
                  className: remoteData.className || remoteData.joinCode || remoteData.classId,
                  joinCode: remoteData.joinCode || ''
                }));
              } else {
                localStorage.removeItem(Auth.getScopedKey('joined_class', 'cloud', uid));
              }
              subscribeClassAssignments();
              if (Shop.reloadForSession) Shop.reloadForSession();
              Shop.setActiveProfile(rp.id);
              hasAnyProgress = hasAnyProgress || (guard ? guard.hasDhihniusProgress({ profile: rp }) : false);
            } else {
              // Existing cloud doc with no profile object yet: create a CLEAN cloud profile isolated from Local!
              localStorage.setItem(cloudStateKey, JSON.stringify(st));
              if (Shop.reloadForSession) Shop.reloadForSession();
              const cleanName = remoteData.name || remoteData.displayName || activeAppSession.displayName || 'Student';
              const created = Shop.createProfile(cleanName, 'student');
              if (created && created.profile) {
                created.profile.accountType = 'cloud';
                Shop.saveState();
              }
            }
          } catch (e) {}

          // Open Hard Load Gate ONLY after getDoc resolved and isolated Cloud state hydrated!
          Auth.markCloudProfileLoaded(uid, hasAnyProgress);
          // Throttled metadata-only updateDoc() heartbeat (cannot touch profile/stats!)
          if (typeof Auth.touchCloudAccountHeartbeat === 'function') {
            Auth.touchCloudAccountHeartbeat(uid, remoteData).then(function () {
              if ($('player-settings-modal') && !$('player-settings-modal').classList.contains('hidden')) renderCloudTtlBadge();
            });
          }
          syncHeader();
          if (currentScreen === 'solo-hub') renderSoloHub();
          if ($('player-settings-modal') && !$('player-settings-modal').classList.contains('hidden')) renderCloudTtlBadge();
        } else {
          // Brand-new cloud user explicitly confirmed (!snap.exists): initialize CLEAN cloud state isolated from Local!
          const freshState = { version: 2, renderMode: Shop.getRenderMode(), uiTheme: Auth.getSavedTheme(), activeProfileId: null, profiles: [] };
          localStorage.setItem(cloudStateKey, JSON.stringify(freshState));
          if (Shop.reloadForSession) Shop.reloadForSession();
          const cleanName = activeAppSession.displayName || (activeAppSession.email ? activeAppSession.email.split('@')[0] : 'Student');
          const created = Shop.createProfile(cleanName, 'student');
          if (created && created.profile) {
            created.profile.accountType = 'cloud';
            Shop.saveState();
          }
          Auth.markCloudProfileLoaded(uid, false, { accountStatus: 'empty', ttlDays: 30 });
          if (typeof Auth.touchCloudAccountHeartbeat === 'function') {
            Auth.touchCloudAccountHeartbeat(uid, null, { isNewDoc: true }).then(function () {
              if ($('player-settings-modal') && !$('player-settings-modal').classList.contains('hidden')) renderCloudTtlBadge();
            });
          }
          syncHeader();
          if (currentScreen === 'solo-hub') renderSoloHub();
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
