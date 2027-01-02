/* =========================================================
   js/teacher_dashboard.js — Teacher Space Controller
   - Hybrid Spark-Plan Cloud (classes/{id}/roster/{uid}) + Local Cache
   - Explicit manual Refresh (NO wasteful onSnapshot across 35+ docs!)
   - Chart.js v4 (Quadrant Scatter, 4-Ops Bar, 8-Week Dual-Line,
     Student Radar, Student 15-Session Trend) with strict .destroy()
   - Heatmap (Tables 1-10 / 4 Ops, Accuracy / Speed) + 3 Tiers
   - Slide-Over Student Drawer + 5 Intervention Actions
   - Mission Composer, Smartboard Launcher, Fair Random Picker
   - A4 Printable Report, Certificate, Worksheet (+ Answer Key), Summary
   - .dns Vault Batch Import/Export + UTF-8 BOM Excel/CSV Export
   ========================================================= */
(function (global) {
  'use strict';

  var I18n = global.DhihniusI18n;
  var Auth = global.DhihniusAuth;
  var Vault = global.DnsVault;
  var Analytics = global.TeacherAnalytics;
  var SmartCoach = global.SmartCoach;

  function scopedTeacherKey(baseKey) {
    if (Auth && typeof Auth.getScopedKey === 'function') {
      return Auth.getScopedKey(baseKey);
    }
    return 'dhihnius_local_' + baseKey;
  }

  function isCloudTeacherActive() {
    return Boolean(
      session &&
      session.mode === 'solo-cloud' &&
      session.uid &&
      Auth &&
      typeof Auth.hasActiveFirebaseUser === 'function' &&
      Auth.hasActiveFirebaseUser()
    );
  }

  function getClassesKey() { return scopedTeacherKey('teacher_classes_v1'); }
  function getDemoKey() { return scopedTeacherKey('teacher_demo_mode'); }
  function getCompsKey() { return scopedTeacherKey('class_competitions'); }
  function getMissionLatestKey() { return scopedTeacherKey('teacher_mission_latest'); }
  var THEME_CYCLE = ['light', 'dark', 'ocean', 'forest', 'sunset', 'neon'];

  function $(id) { return document.getElementById(id); }
  function tr(k, v) { return (I18n && I18n.t) ? I18n.t(k, v) : k; }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, type) {
    var wrap = $('t-toast-wrap');
    if (!wrap) return;
    var el = document.createElement('div');
    el.className = 't-toast ' + (type || '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 260); }, 2800);
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg, 'success'); }).catch(function () { toast(okMsg, 'success'); });
    } else {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove();
      toast(okMsg, 'success');
    }
  }

  function genCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = 'DZ-';
    for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function getDb() {
    try {
      if (global.firebase && global.firebase.apps && global.firebase.apps.length && typeof global.firebase.firestore === 'function') {
        return global.firebase.firestore();
      }
      if (Auth && Auth.isFirebaseConfigured && Auth.isFirebaseConfigured()) {
        if (!global.firebase.apps.length) global.firebase.initializeApp(Auth.FIREBASE_CONFIG);
        return global.firebase.firestore();
      }
    } catch (e) {}
    return null;
  }

  // State
  var session = null;
  var classes = [];
  var activeClassId = null;
  var demoMode = false;
  var activeTab = 'overview';
  var rosterUnsub = null;
  var StateRestore = global.DhihniusStateRestore || null;
  var hmMode = 'tables';
  var hmMetric = 'acc';
  var rosterFilter = 'all';
  var rosterSort = 'name';
  var rosterSearch = '';
  var drawerStudentUid = null;
  var editingClassId = null;
  var pendingTConfirmCb = null;
  var sbSelectedOps = ['mul'];
  var sbIsMixed = false;
  var pickedSet = {};

  function openTConfirm(opts) {
    var modal = $('t-modal-confirm-delete');
    if (!modal) return;
    if ($('t-cfm-icon')) $('t-cfm-icon').textContent = (opts && opts.icon) || '⚠️';
    if ($('t-cfm-title')) $('t-cfm-title').textContent = (opts && opts.title) || tr('cfm_del_title');
    if ($('t-cfm-message')) $('t-cfm-message').textContent = (opts && opts.message) || '';
    var itemEl = $('t-cfm-item');
    if (itemEl) {
      if (opts && opts.itemName) {
        itemEl.textContent = String(opts.itemName);
        itemEl.classList.remove('hidden');
      } else {
        itemEl.classList.add('hidden');
      }
    }
    if ($('btn-t-cfm-ok')) $('btn-t-cfm-ok').textContent = (opts && opts.confirmLabel) || tr('cfm_del_confirm');
    pendingTConfirmCb = (opts && typeof opts.onConfirm === 'function') ? opts.onConfirm : null;
    modal.classList.remove('hidden');
  }

  function closeTConfirm() {
    pendingTConfirmCb = null;
    if ($('t-modal-confirm-delete')) $('t-modal-confirm-delete').classList.add('hidden');
  }

  function openEditClassModal(classId) {
    var cls = classes.find(function (c) { return c.id === classId; }) || getActiveClass();
    if (!cls) return;
    editingClassId = cls.id;
    if ($('t-edit-class-name')) $('t-edit-class-name').value = cls.name || '';
    if ($('t-edit-class-grade')) $('t-edit-class-grade').value = cls.gradeLevel || '';
    if ($('t-edit-class-desc')) $('t-edit-class-desc').value = cls.description || '';
    if ($('t-edit-class-code')) $('t-edit-class-code').textContent = cls.joinCode || '—';
    if ($('t-modal-edit-class')) $('t-modal-edit-class').classList.remove('hidden');
  }

  function deleteClassById(classId) {
    if (classes.length <= 1) {
      toast(tr('t_cls_last_warn'), 'error');
      return;
    }
    var target = classes.find(function (c) { return c.id === classId; });
    if (!target) return;
    openTConfirm({
      icon: '🏫',
      title: tr('t_cfm_del_class_title'),
      message: tr('t_cfm_del_class_msg'),
      itemName: target.name,
      confirmLabel: tr('cfm_del_confirm'),
      onConfirm: function () {
        var db = getDb();
        if (db && session && session.mode === 'solo-cloud') {
          if (target.joinCode) {
            db.collection('classCodes').doc(target.joinCode).delete().catch(function (err) { logSyncError('deleteClassCode', err); });
          }
          db.collection('classes').doc(target.id).delete().catch(function (err) { logSyncError('deleteClass', err); });
        }
        classes = classes.filter(function (c) { return c.id !== classId; });
        if (activeClassId === classId) activeClassId = classes[0].id;
        saveLocalClasses();
        renderAll();
        toast(tr('t_cls_deleted_ok'), 'success');
      }
    });
  }

  function removeStudentByUid(uid) {
    var cls = getActiveClass();
    if (!cls || demoMode) {
      toast(tr('t_demo_readonly_warn'), 'error');
      return;
    }
    var st = (cls.students || []).find(function (s) { return s.uid === uid; });
    if (!st) return;
    openTConfirm({
      icon: '🧑‍🎓',
      title: tr('cfm_del_student_title'),
      message: tr('cfm_del_student_msg'),
      itemName: st.name,
      confirmLabel: tr('cfm_del_confirm'),
      onConfirm: function () {
        cls.students = (cls.students || []).filter(function (s) { return s.uid !== uid; });
        saveLocalClasses();
        deleteStudentFromCloud(cls.id, uid);
        if (drawerStudentUid === uid) closeStudentDrawer();
        renderAll();
        toast(tr('t_stu_removed_ok'), 'success');
      }
    });
  }

  function syncSbOpPills() {
    document.querySelectorAll('#t-sb-ops .t-flt-btn').forEach(function (b) {
      var op = b.getAttribute('data-sbop');
      var active = op === 'mixed' ? sbIsMixed : (!sbIsMixed && sbSelectedOps.indexOf(op) !== -1);
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }
  var cachedAnalytics = null;
  var charts = { quad: null, ops: null, growth: null, drwRadar: null, drwTrend: null };

  function destroyChart(key) {
    if (charts[key] && typeof charts[key].destroy === 'function') {
      charts[key].destroy();
    }
    charts[key] = null;
  }

  function loadLocalClasses() {
    try {
      var raw = localStorage.getItem(getClassesKey());
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (e) {}
    // Seed 1 default empty class strictly inside this account's namespace
    return [{
      id: 'cls_' + Date.now(),
      name: 'القسم 4أ',
      gradeLevel: '4',
      joinCode: genCode(),
      isCloud: isCloudTeacherActive(),
      students: [],
      missions: [],
      createdAt: Date.now()
    }];
  }

  function saveLocalClasses() {
    try { localStorage.setItem(getClassesKey(), JSON.stringify(classes)); } catch (e) {}
  }

  function getActiveClass() {
    var found = classes.find(function (c) { return c.id === activeClassId; });
    if (!found && classes.length) { found = classes[0]; activeClassId = found.id; }
    return found || null;
  }

  function getActiveRawStudents() {
    if (demoMode) return Analytics.generateDemoStudents();
    var cls = getActiveClass();
    if (!cls) return [];
    if (Array.isArray(cls.students) && cls.students.length) return cls.students;
    // STRICT ISOLATION: Cloud teachers NEVER pull Local/offline student profiles!
    if (session && session.mode === 'solo-cloud') return [];
    var localProfs = (Auth && Auth.getLocalProfiles) ? Auth.getLocalProfiles() : [];
    return localProfs.filter(function (p) { return p.role !== 'teacher'; }).map(Analytics.convertLocalProfileToRosterEntry).filter(Boolean);
  }

  function syncClassHeader() {
    var sel = $('t-class-select');
    if (sel) {
      sel.innerHTML = classes.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === activeClassId ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('');
    }
    var cls = getActiveClass();
    if ($('t-active-code') && cls) $('t-active-code').textContent = cls.joinCode || '—';
    var isCloud = Boolean(session && session.mode === 'solo-cloud' && getDb());
    var syncPill = $('header-sync-pill');
    if (syncPill) {
      syncPill.textContent = isCloud ? tr('sync_cloud_ok') : tr('sync_local_only');
      syncPill.classList.toggle('sync-cloud', isCloud);
    }
    var rMode = localStorage.getItem('dhihnius_render_mode') || '3d';
    if ($('t-render-toggle')) $('t-render-toggle').setAttribute('data-mode', rMode);
    if ($('btn-render-2d')) $('btn-render-2d').classList.toggle('active', rMode === '2d');
    if ($('btn-render-3d')) $('btn-render-3d').classList.toggle('active', rMode === '3d');
    if ($('mute-icon') && global.MulAcademy && global.MulAcademy.Sound) {
      $('mute-icon').textContent = global.MulAcademy.Sound.isMuted() ? '🔇' : '🔊';
    }
    var demoBtn = $('btn-t-demo');
    if (demoBtn) {
      demoBtn.textContent = demoMode ? tr('t_demo_on') : tr('t_demo_btn');
      demoBtn.classList.toggle('demo-on', demoMode);
    }
    var themeLbl = $('t-theme-label');
    if (themeLbl) themeLbl.textContent = tr('theme_' + (Auth ? Auth.getSavedTheme() : 'light'));
    if ($('t-teacher-name') && session && session.displayName) {
      $('t-teacher-name').textContent = session.displayName;
    }
  }

  /* ---------------- Spark-Plan Cloud Sync (Authoritative Firestore Hydration + Instant Write) ---------------- */
  function logSyncError(op, err) {
    console.error('[TEACHER SYNC]', op, err);
    toast(tr('t_sync_error_toast'), 'error');
  }

  function saveShowDemoPref(flag) {
    demoMode = Boolean(flag);
    try { localStorage.setItem(getDemoKey(), demoMode ? '1' : '0'); } catch (e) {}
    var db = getDb();
    if (db && isCloudTeacherActive()) {
      db.collection('dhihnius_users').doc(session.uid).set({
        settings: { showDemoData: demoMode },
        updatedAt: Date.now()
      }, { merge: true }).catch(function (err) {
        logSyncError('saveShowDemoPref', err);
      });
    }
  }

  function syncClassToCloud(cls) {
    var db = getDb();
    if (!db || !isCloudTeacherActive() || !cls) return Promise.resolve(false);
    var classDoc = {
      teacherUid: session.uid,
      teacherId: session.uid,
      teacherName: session.displayName || 'Teacher',
      name: cls.name,
      gradeLevel: cls.gradeLevel || '',
      description: cls.description || '',
      joinCode: cls.joinCode,
      missions: Array.isArray(cls.missions) ? cls.missions : [],
      activeMission: (cls.missions && cls.missions[0]) || null,
      updatedAt: Date.now()
    };
    return db.collection('classes').doc(cls.id).set(classDoc, { merge: true })
      .then(function () {
        if (!cls.joinCode) return true;
        return db.collection('classCodes').doc(cls.joinCode).set({
          classId: cls.id,
          teacherUid: session.uid,
          teacherId: session.uid,
          className: cls.name
        }, { merge: true }).then(function () { return true; });
      })
      .catch(function (err) {
        logSyncError('syncClassToCloud:' + cls.id, err);
        return false;
      });
  }

  function syncStudentToCloud(classId, stuObj) {
    var db = getDb();
    if (!db || !isCloudTeacherActive() || !classId || !stuObj || !stuObj.uid) {
      return Promise.resolve(false);
    }
    var payload = Object.assign({}, stuObj, { updatedAt: Date.now() });
    return db.collection('classes').doc(classId).collection('roster').doc(stuObj.uid).set(payload, { merge: true })
      .then(function () { return true; })
      .catch(function (err) {
        logSyncError('syncStudentToCloud:' + stuObj.uid, err);
        return false;
      });
  }

  function deleteStudentFromCloud(classId, uid) {
    var db = getDb();
    if (!db || !isCloudTeacherActive() || !classId || !uid) return Promise.resolve(false);
    return db.collection('classes').doc(classId).collection('roster').doc(uid).delete()
      .then(function () { return true; })
      .catch(function (err) {
        logSyncError('deleteStudentFromCloud:' + uid, err);
        return false;
      });
  }

  function isMeaningfulLocalClass(c) {
    if (!c) return false;
    if (Array.isArray(c.students) && c.students.length > 0) return true;
    if (Array.isArray(c.missions) && c.missions.length > 0) return true;
    if (c.description && c.description.trim()) return true;
    return false;
  }

  function uploadLocalClassesToCloud(localOnlyList) {
    var tasks = localOnlyList.map(function (cls) {
      return syncClassToCloud(cls).then(function () {
        var sTasks = (cls.students || []).map(function (stu) { return syncStudentToCloud(cls.id, stu); });
        return Promise.all(sTasks);
      });
    });
    return Promise.all(tasks);
  }

  function hydrateAllClassesFromCloud(isManualRefresh) {
    var db = getDb();
    if (!db || !isCloudTeacherActive()) {
      renderAll();
      if (isManualRefresh) toast(tr('t_refreshed_toast'), 'success');
      return Promise.resolve(false);
    }

    var uid = session.uid;

    return Promise.all([
      db.collection('classes').where('teacherUid', '==', uid).get().catch(function (err) {
        console.warn('[TEACHER SYNC] query teacherUid failed:', err);
        return null;
      }),
      db.collection('classes').where('teacherId', '==', uid).get().catch(function (err) {
        console.warn('[TEACHER SYNC] query teacherId failed:', err);
        return null;
      })
    ]).then(function (snaps) {
      if (!snaps[0] && !snaps[1]) {
        logSyncError('hydrateAllClassesFromCloud', 'Both teacherUid and teacherId queries failed');
        renderAll();
        return false;
      }

      var docsMap = {};
      snaps.forEach(function (snap) {
        if (!snap || snap.empty) return;
        snap.forEach(function (doc) {
          docsMap[doc.id] = doc.data() || {};
        });
      });

      var classIds = Object.keys(docsMap);
      var rosterPromises = classIds.map(function (cid) {
        return db.collection('classes').doc(cid).collection('roster').get()
          .then(function (rSnap) {
            var roster = [];
            if (rSnap && !rSnap.empty) {
              rSnap.forEach(function (d) {
                var item = d.data() || {};
                item.uid = d.id;
                roster.push(item);
              });
            }
            var data = docsMap[cid];
            return {
              id: cid,
              name: data.name || 'Class',
              gradeLevel: data.gradeLevel || '',
              description: data.description || '',
              joinCode: data.joinCode || genCode(),
              isCloud: true,
              students: roster,
              missions: Array.isArray(data.missions) ? data.missions : (data.activeMission ? [data.activeMission] : []),
              createdAt: data.createdAt || Date.now()
            };
          })
          .catch(function (err) {
            logSyncError('fetchRoster:' + cid, err);
            var data = docsMap[cid];
            return {
              id: cid,
              name: data.name || 'Class',
              gradeLevel: data.gradeLevel || '',
              description: data.description || '',
              joinCode: data.joinCode || genCode(),
              isCloud: true,
              students: [],
              missions: Array.isArray(data.missions) ? data.missions : [],
              createdAt: data.createdAt || Date.now()
            };
          });
      });

      return Promise.all(rosterPromises).then(function (cloudClasses) {
        cloudClasses.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });

        // Fetch competition records for every cloud class so history stays synced across devices & reloads!
        var compPromises = cloudClasses.map(function (clsObj) {
          return db.collection('classes').doc(clsObj.id).collection('competitions').get()
            .then(function (cSnap) {
              var out = [];
              if (cSnap && !cSnap.empty) {
                cSnap.forEach(function (d) {
                  var item = d.data() || {};
                  if (!item.id) item.id = d.id;
                  out.push(item);
                });
              }
              return out;
            })
            .catch(function (err) {
              logSyncError('fetchCompetitions:' + clsObj.id, err);
              return [];
            });
        });

        return Promise.all(compPromises).then(function (compLists) {
          var byId = {};
          try {
            var oldRaw = localStorage.getItem(getCompsKey());
            var oldArr = oldRaw ? JSON.parse(oldRaw) : [];
            if (Array.isArray(oldArr)) {
              oldArr.forEach(function (c) { if (c && c.id) byId[c.id] = c; });
            }
          } catch (e) {}
          compLists.forEach(function (lst) {
            lst.forEach(function (c) { if (c && c.id) byId[c.id] = c; });
          });
          var mergedComps = Object.keys(byId).map(function (k) { return byId[k]; });
          mergedComps.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
          try { localStorage.setItem(getCompsKey(), JSON.stringify(mergedComps.slice(0, 80))); } catch (e) {}

          // STRICT ISOLATION: Cloud teacher classes come ONLY from Firestore — NEVER mix Local classes!
          classes = cloudClasses.length > 0 ? cloudClasses : [];
          if (classes.length === 0) {
            classes = [{
              id: 'cls_' + Date.now(),
              name: 'القسم 4أ',
              gradeLevel: '4',
              joinCode: genCode(),
              isCloud: true,
              students: [],
              missions: [],
              createdAt: Date.now()
            }];
          }
          if (!classes.some(function (c) { return c.id === activeClassId; })) {
            activeClassId = classes[0].id;
          }
          saveLocalClasses();

          renderAll();
          if (isManualRefresh) toast(tr('t_refreshed_toast'), 'success');
          return true;
        });
      });
    }).catch(function (err) {
      logSyncError('hydrateAllClassesFromCloud', err);
      renderAll();
      return false;
    });
  }

  function refreshFromCloud() {
    hydrateAllClassesFromCloud(true);
  }

  /* ---------------- Print Engine (A4 Clean Templates) ---------------- */
  function triggerPrintHtml(html) {
    var area = $('t-print-area');
    if (!area) return;
    area.innerHTML = html;
    area.classList.add('print-active');
    setTimeout(function () {
      window.print();
      setTimeout(function () { area.classList.remove('print-active'); }, 600);
    }, 120);
  }

  function printStudentReport(st) {
    if (!st) return;
    var rows = ['add', 'sub', 'mul', 'div'].map(function (op) {
      var o = st.opsStats[op];
      return '<tr><td>' + esc(tr('op_name_' + op)) + '</td><td>' + o.attempts + '</td><td>' + o.accuracy + '%</td><td>' + o.avgSpeedSec + 's</td></tr>';
    }).join('');
    var missedHtml = st.missedFacts.map(function (m) {
      var trick = SmartCoach ? SmartCoach.getTrick(m.op, m.a) : '';
      return '<li><strong dir="ltr">' + esc(m.eq) + '</strong> (×' + m.count + ') — ' + esc(trick) + '</li>';
    }).join('');
    var today = new Date().toISOString().slice(0, 10);
    triggerPrintHtml(
      '<div class="p-a4-head"><div><h2>' + esc(tr('t_report_heading')) + '</h2><p>' + esc(tr('brand_name')) + ' • ' + today + '</p></div><img src="assets/genius-academy-logo.png" class="p-a4-logo" alt="Logo" /></div>' +
      '<h3>' + esc(st.name) + '</h3>' +
      '<p><strong>' + esc(tr('t_col_acc')) + ':</strong> ' + st.accuracy + '% | <strong>' + esc(tr('t_col_speed')) + ':</strong> ' + st.avgSpeedSec + 's | <strong>' + esc(tr('t_col_streak')) + ':</strong> ' + st.streak + ' | <strong>🪙:</strong> ' + st.coins + '</p>' +
      (st.teacherNote ? '<p style="margin-top:8px;padding:10px;border:1px solid #93c5fd;border-radius:8px;background:#eff6ff;"><strong>' + esc(tr('t_drw_note')) + ':</strong> ' + esc(st.teacherNote) + '</p>' : '') +
      '<table class="p-table"><thead><tr><th>' + esc(tr('col_op')) + '</th><th>' + esc(tr('col_attempts')) + '</th><th>' + esc(tr('col_acc')) + '</th><th>' + esc(tr('col_speed')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<h4 style="margin-top:16px;">' + esc(tr('t_drw_missed')) + '</h4><ul>' + (missedHtml || '<li>—</li>') + '</ul>'
    );
  }

  function printStudentCertificate(st) {
    if (!st) return;
    var today = new Date().toISOString().slice(0, 10);
    triggerPrintHtml(
      '<div class="p-cert-frame">' +
        '<img src="assets/genius-academy-logo.png" style="width:82px;height:82px;object-fit:contain;margin:0 auto;" alt="Logo" />' +
        '<div style="font-size:1.1rem;font-weight:800;color:#ca8a04;">' + esc(tr('brand_name')) + ' — Genius Academy</div>' +
        '<h1 style="font-size:2.2rem;color:#1e3a8a;">' + esc(tr('t_cert_heading')) + '</h1>' +
        '<p style="font-size:1.1rem;">' + esc(tr('t_cert_body')) + '</p>' +
        '<div class="p-cert-name">' + esc(st.name) + '</div>' +
        '<p style="font-size:1.05rem;">' + esc(tr('t_cert_ach_default')) + '</p>' +
        '<p style="font-weight:800;color:#059669;">' + esc(tr('t_col_acc')) + ': ' + st.accuracy + '% • ' + esc(tr('t_col_speed')) + ': ' + st.avgSpeedSec + 's • 🔥 ' + st.streak + '</p>' +
        '<div style="display:flex;justify-content:space-around;margin-top:28px;font-weight:800;"><div>' + esc(tr('cert_date_label')) + ': ' + today + '</div><div>' + esc(tr('cert_sign_label')) + ': ______________</div></div>' +
      '</div>'
    );
  }

  function printWorksheet(ops, tableVal, count, cols, showHeader, includeKey) {
    var probs = Analytics.generateWorksheetProblems(ops, tableVal, count);
    var gridCls = 'p-ws-grid cols-' + (String(cols) === '3' ? '3' : '2');
    var headerHtml = showHeader
      ? '<div style="display:flex;justify-content:space-between;margin:10px 0 6px;font-weight:800;"><span>' + esc(tr('t_ws_student_name')) + '</span><span>' + esc(tr('t_ws_date_lbl')) + '</span></div>'
      : '';
    var qHtml = probs.map(function (p, i) {
      return '<div class="p-ws-q">' + (i + 1) + ') ' + esc(p.q) + ' = ______</div>';
    }).join('');
    var keyHtml = '';
    if (includeKey) {
      keyHtml = '<div class="p-page-break"><h3>' + esc(tr('t_ws_answer_key')) + '</h3><div class="' + gridCls + '">' +
        probs.map(function (p, i) { return '<div class="p-ws-q">' + (i + 1) + ') ' + esc(p.q) + ' = <strong>' + p.ans + '</strong></div>'; }).join('') +
      '</div></div>';
    }
    triggerPrintHtml(
      '<div class="p-a4-head"><div><h2>' + esc(tr('t_ws_title')) + '</h2><p>' + esc(tr('brand_name')) + '</p></div><img src="assets/genius-academy-logo.png" class="p-a4-logo" alt="Logo" /></div>' +
      headerHtml +
      '<div class="' + gridCls + '">' + qHtml + '</div>' +
      keyHtml
    );
  }

  function printClassSummary() {
    var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
    var cls = getActiveClass();
    var today = new Date().toISOString().slice(0, 10);
    var rows = a.students.map(function (s) {
      return '<tr><td>' + esc(s.name) + '</td><td>' + s.accuracy + '%</td><td>' + s.avgSpeedSec + 's</td><td>' + s.opsStats.add.accuracy + '%</td><td>' + s.opsStats.sub.accuracy + '%</td><td>' + s.opsStats.mul.accuracy + '%</td><td>' + s.opsStats.div.accuracy + '%</td><td>' + s.streak + '</td></tr>';
    }).join('');
    triggerPrintHtml(
      '<div class="p-a4-head"><div><h2>' + esc(cls ? cls.name : '') + ' — ' + esc(tr('t_doc_title')) + '</h2><p>' + today + '</p></div><img src="assets/genius-academy-logo.png" class="p-a4-logo" alt="Logo" /></div>' +
      '<p><strong>' + esc(tr('t_kpi_active')) + ':</strong> ' + a.activeCount + '/' + a.totalCount + ' | <strong>' + esc(tr('t_kpi_accuracy')) + ':</strong> ' + a.avgAccuracy + '% | <strong>' + esc(tr('t_kpi_speed')) + ':</strong> ' + a.avgSpeedSec + 's | <strong>' + esc(tr('t_kpi_support')) + ':</strong> ' + a.supportCount + '</p>' +
      '<table class="p-table"><thead><tr><th>' + esc(tr('t_col_student')) + '</th><th>%</th><th>s</th><th>+</th><th>−</th><th>×</th><th>÷</th><th>🔥</th></tr></thead><tbody>' + rows + '</tbody></table>'
    );
  }

  /* ---------------- Render Tabs ---------------- */
  function renderOverview(a) {
    $('kpi-t-active').textContent = a.activeCount + ' / ' + a.totalCount;
    $('kpi-t-active-sub').textContent = a.totalCount ? Math.round((a.activeCount / a.totalCount) * 100) + '%' : '—';
    $('kpi-t-acc').textContent = a.avgAccuracy + '%';
    $('kpi-t-acc-delta').textContent = (a.accuracyDelta >= 0 ? '↑ +' : '↓ ') + a.accuracyDelta + '%';
    $('kpi-t-speed').textContent = a.avgSpeedSec + 's';
    $('kpi-t-fluency').textContent = a.avgSpeedSec > 0 && a.avgSpeedSec <= 2.8 ? tr('t_fluency_fast') : (a.avgSpeedSec <= 4.0 ? tr('t_fluency_ok') : tr('t_fluency_slow'));
    $('kpi-t-support').textContent = String(a.supportCount);

    // Movers & Inactive alerts
    var mWrap = $('t-movers-list');
    mWrap.innerHTML = a.topMovers.length
      ? a.topMovers.map(function (st) {
          return '<button type="button" class="t-mini-chip good" data-open-stu="' + esc(st.uid) + '">🌟 ' + esc(st.name) + ' (+' + Math.max(0, st.growthDelta) + '%)</button>';
        }).join('')
      : '<small style="color:var(--t-muted);">' + esc(tr('t_no_alerts')) + '</small>';

    var iWrap = $('t-inactive-list');
    iWrap.innerHTML = a.inactiveList.length
      ? a.inactiveList.map(function (st) {
          return '<button type="button" class="t-mini-chip warn" data-open-stu="' + esc(st.uid) + '">⏰ ' + esc(st.name) + '</button>';
        }).join('')
      : '<small style="color:var(--t-muted);">' + esc(tr('t_no_alerts')) + '</small>';

    // Multi-Class comparison bars
    var mcWrap = $('t-multiclass-bars');
    if (mcWrap) {
      mcWrap.innerHTML = classes.map(function (c) {
        var ca = Analytics.computeClassAnalytics(c.id === activeClassId ? a.students : (c.students || []));
        return '<div class="t-mc-bar-row"><span style="min-width:90px;">' + esc(c.name) + '</span><div class="t-mc-bar-track"><div class="t-mc-bar-fill" style="width:' + ca.avgAccuracy + '%"></div></div><span>' + ca.avgAccuracy + '%</span></div>';
      }).join('');
    }

    if (typeof global.Chart !== 'function') return;

    // 1. Speed vs Accuracy 4-Quadrant Scatter Plot
    destroyChart('quad');
    var qCanvas = $('chart-quadrant');
    if (qCanvas) {
      var quadColors = { master: '#10b981', deliberate: '#3b82f6', rushed: '#f59e0b', support: '#ef4444' };
      charts.quad = new global.Chart(qCanvas, {
        type: 'scatter',
        data: {
          datasets: [{
            label: tr('t_col_student'),
            data: a.students.map(function (s) {
              return { x: s.avgSpeedSec || 3, y: s.accuracy, name: s.name, uid: s.uid, quad: s.quadrant, weak: s.weakestTable ? ('×' + s.weakestTable.table) : '—' };
            }),
            backgroundColor: a.students.map(function (s) { return quadColors[s.quadrant] || '#2563eb'; }),
            pointRadius: 8,
            pointHoverRadius: 11
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          onClick: function (_evt, els) {
            if (els && els.length) {
              var idx = els[0].index;
              var stu = a.students[idx];
              if (stu) openStudentDrawer(stu.uid);
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  var d = ctx.raw;
                  return d.name + ' • ' + d.y + '% • ' + d.x + 's (' + d.weak + ')';
                }
              }
            }
          },
          scales: {
            x: { reverse: true, min: 1, max: 6.5, title: { display: true, text: tr('t_axis_speed') } },
            y: { min: 0, max: 100, title: { display: true, text: tr('t_axis_acc') } }
          }
        }
      });
    }

    // 2. 4-Operations Class Comparison Bar Chart
    destroyChart('ops');
    var oCanvas = $('chart-ops');
    if (oCanvas) {
      charts.ops = new global.Chart(oCanvas, {
        type: 'bar',
        data: {
          labels: [tr('op_name_add'), tr('op_name_sub'), tr('op_name_mul'), tr('op_name_div')],
          datasets: [{
            label: tr('t_axis_acc'),
            data: [a.opsComparison.add, a.opsComparison.sub, a.opsComparison.mul, a.opsComparison.div],
            backgroundColor: ['#10b981', '#f59e0b', '#3b82f6', '#8b5cf6'],
            borderRadius: 10
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { y: { min: 0, max: 100 } }
        }
      });
    }

    // 3. Weekly 8-Week Dual-Line Growth Chart
    destroyChart('growth');
    var gCanvas = $('chart-growth');
    if (gCanvas) {
      var labels = a.weeklyGrowth.map(function (w) { return w.label; });
      charts.growth = new global.Chart(gCanvas, {
        type: 'line',
        data: {
          labels: labels.length ? labels : ['W1'],
          datasets: [
            { label: tr('t_axis_acc'), data: a.weeklyGrowth.map(function (w) { return w.accuracy; }), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.14)', tension: 0.35, yAxisID: 'y', fill: true },
            { label: tr('t_axis_speed'), data: a.weeklyGrowth.map(function (w) { return w.avgSpeedSec; }), borderColor: '#f59e0b', tension: 0.35, yAxisID: 'y1' }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { min: 0, max: 100, position: 'left' },
            y1: { min: 0, max: 8, position: 'right', grid: { drawOnChartArea: false } }
          }
        }
      });
    }
  }

  function hmClass(acc, att) {
    if (!att) return 'hm-none';
    if (acc >= 85) return 'hm-green';
    if (acc >= 60) return 'hm-amber';
    return 'hm-red';
  }

  function renderHeatmapAndTiers(a) {
    var wrap = $('t-hm-container');
    if (wrap) {
      var cols = hmMode === 'ops'
        ? ['add', 'sub', 'mul', 'div'].map(function (op) { return { key: op, label: Analytics.OP_SYM[op] + ' ' + tr('op_short_' + op) }; })
        : [1,2,3,4,5,6,7,8,9,10].map(function (n) { return { key: String(n), label: '×' + n }; });

      var head = '<thead><tr><th>' + esc(tr('t_col_student')) + '</th>' + cols.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('') + '</tr></thead>';
      var body = a.students.map(function (st) {
        var cells = cols.map(function (c) {
          var d = hmMode === 'ops' ? st.opsStats[c.key] : st.tablesStats[c.key];
          var val = d.attempts > 0 ? (hmMetric === 'speed' ? (d.avgSpeedSec + 's') : (d.accuracy + '%')) : '—';
          return '<td class="' + hmClass(d.accuracy, d.attempts) + '">' + val + '</td>';
        }).join('');
        return '<tr><td class="t-hm-stu" data-open-stu="' + esc(st.uid) + '">' + esc(st.name) + '</td>' + cells + '</tr>';
      }).join('');

      var avgRow = '<tr class="t-hm-avg-row"><td>' + esc(tr('t_hm_col_avg')) + '</td>' + cols.map(function (c) {
        var avg = hmMode === 'ops' ? (a.columnAvgsOps[c.key] || { accuracy: 0, tested: 0 }) : (a.columnAvgsTables[c.key] || { accuracy: 0, tested: 0 });
        var acts = avg.tested > 0 && avg.accuracy < 75
          ? '<div class="hm-col-actions"><button type="button" data-col-ws="' + esc(c.key) + '">' + esc(tr('t_hm_ws_btn')) + '</button><button type="button" data-col-miss="' + esc(c.key) + '">' + esc(tr('t_hm_miss_btn')) + '</button></div>'
          : '';
        return '<td class="' + hmClass(avg.accuracy, avg.tested) + '">' + (avg.tested ? (avg.accuracy + '%') : '—') + acts + '</td>';
      }).join('') + '</tr>';

      wrap.innerHTML = '<table class="t-hm-table">' + head + '<tbody>' + body + avgRow + '</tbody></table>';
    }

    // 3 Differentiation Tier Cards
    var tGrid = $('t-tiers-grid');
    if (tGrid) {
      var specs = [
        { id: 'tier1', title: tr('t_tier1_title'), btn1: tr('t_tier_send_remedial'), btn2: tr('t_tier_print_ws') },
        { id: 'tier2', title: tr('t_tier2_title'), btn1: tr('t_tier_send_speed') },
        { id: 'tier3', title: tr('t_tier3_title'), btn1: tr('t_tier_send_genius') }
      ];
      tGrid.innerHTML = specs.map(function (sp) {
        var list = a.tierGroups[sp.id] || [];
        var chips = list.length
          ? list.map(function (st) { return '<button type="button" class="t-mini-chip" data-open-stu="' + esc(st.uid) + '">' + esc(st.name) + ' (' + st.accuracy + '%)</button>'; }).join('')
          : '<small style="color:var(--t-muted);">' + esc(tr('t_tier_empty')) + '</small>';
        var btn2Html = sp.btn2 ? '<button type="button" class="t-btn sm" data-tier-ws="' + sp.id + '">' + esc(sp.btn2) + '</button>' : '';
        var compBtn = '<button type="button" class="t-btn success sm" data-tier-comp="' + sp.id + '">' + esc(tr('t_tier_launch_comp')) + '</button>';
        return '<div class="t-tier-card ' + sp.id + '"><h4>' + esc(sp.title) + ' (' + list.length + ')</h4><div class="t-chip-list">' + chips + '</div><div class="t-tier-actions"><button type="button" class="t-btn primary sm" data-tier-mission="' + sp.id + '">' + esc(sp.btn1) + '</button>' + compBtn + btn2Html + '</div></div>';
      }).join('');
    }
  }

  var Cal = global.DhihniusCalendar;
  var calMode = 'month';
  var calAnchor = new Date();
  var calStudentFilter = 'all';
  var selectedCalDay = null;
  var calEvents = [];
  var calUnsub = null;
  var fairCalUsed = {};
  var threadsByStu = {};
  var threadsUnsub = null;
  var chatUnsub = null;
  var activeChatThread = null;

  function getCalLocalKey(clsId) {
    return scopedTeacherKey('calendar_' + (clsId || 'default'));
  }
  function loadLocalCalEvents(clsId) {
    try {
      var raw = localStorage.getItem(getCalLocalKey(clsId));
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }
  function saveLocalCalEvents(clsId, list) {
    try { localStorage.setItem(getCalLocalKey(clsId), JSON.stringify(list)); } catch (e) {}
  }
  function buildInviteText(stuName) {
    var base = global.location.href.split('/').slice(0, -1).join('/') + '/index.html';
    return tr('t_parent_invite_text', { name: stuName, url: base });
  }
  function parentBadgeHtml(st) {
    if (st.hasParent && st.primaryParentUid) {
      var unread = (threadsByStu[st.uid] && Number(threadsByStu[st.uid].unreadForTeacher || 0)) || 0;
      var tip = tr('t_parent_name_tip', { name: st.primaryParentName || tr('msg_role_parent') });
      return '<span class="tp-badge linked" title="' + esc(tip) + '">' + esc(tr('t_parent_linked')) + '</span> ' +
        '<button type="button" class="t-btn sm primary" data-msg-parent="' + esc(st.uid) + '">' + esc(tr('t_parent_msg_btn')) +
        (unread ? (' <span class="t-tab-badge">' + unread + '</span>') : '') + '</button>';
    }
    return '<span class="tp-badge unlinked">' + esc(tr('t_parent_none')) + '</span> ' +
      '<button type="button" class="t-btn sm" data-inv-parent="' + esc(st.uid) + '">' + esc(tr('t_parent_invite_btn')) + '</button>';
  }

  function renderRoster(a) {
    var tbody = $('t-roster-tbody');
    if (!tbody) return;
    var list = a.students.filter(function (st) {
      if (rosterSearch && st.name.toLowerCase().indexOf(rosterSearch.toLowerCase()) === -1) return false;
      if (rosterFilter === 'support') return st.tier === 'tier1';
      if (rosterFilter === 'master') return st.quadrant === 'master';
      if (rosterFilter === 'inactive') return st.isInactive7d;
      if (rosterFilter === 'cloud') return st.accountType === 'cloud';
      if (rosterFilter === 'local') return st.accountType === 'local';
      return true;
    });
    list.sort(function (x, y) {
      if (rosterSort === 'acc') return y.accuracy - x.accuracy;
      if (rosterSort === 'speed') return (x.avgSpeedSec || 99) - (y.avgSpeedSec || 99);
      if (rosterSort === 'streak') return y.streak - x.streak;
      if (rosterSort === 'last') return y.updatedAtMs - x.updatedAtMs;
      return x.name.localeCompare(y.name);
    });

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="padding:26px;color:var(--t-muted);font-weight:700;">' + esc(tr('t_empty_roster')) + '</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (st) {
      var accCls = st.accuracy >= 85 ? 'good' : (st.accuracy >= 65 ? 'amber' : 'red');
      var weakTxt = st.weakestTable ? ('×' + st.weakestTable.table + ' (' + st.weakestTable.accuracy + '%)') : (st.weakestOp ? tr('op_short_' + st.weakestOp.op) : '—');
      var trend = st.growthDelta >= 0 ? ('↑ +' + st.growthDelta + '%') : ('↓ ' + st.growthDelta + '%');
      var initial = st.name.slice(0, 1);
      var isLocalOnly = st.accountType !== 'cloud' && !st.linkedCloudUid && String(st.uid || '').indexOf('demo_') !== 0;
      var linkBtnHtml = isLocalOnly ? (' <button type="button" class="t-btn sm" data-link-cloud="' + esc(st.uid) + '">' + esc(tr('t_link_cloud_btn')) + '</button>') : '';
      var compChip = (st.lastCompScore !== null && st.lastCompScore !== undefined)
        ? (' <span class="t-badge amber" title="' + esc((st.lastCompDate || '') + (st.compCount > 1 ? (' • ×' + st.compCount) : '')) + '">🏆 ' + st.lastCompScore + '</span>')
        : '';
      return '<tr>' +
        '<td class="name-col" data-label="' + esc(tr('t_col_student')) + '"><span class="t-stu-cell" data-open-stu="' + esc(st.uid) + '"><span class="t-stu-dot" style="background:' + esc(st.avatarColor) + '">' + esc(initial) + '</span><span>' + esc(st.name) + compChip + '</span></span>' + (String(st.uid || '').indexOf('demo_') !== 0 ? (' <button type="button" class="t-inline-edit-btn" data-inline-rename-stu="' + esc(st.uid) + '" title="Rename">✏️</button>') : '') + '</td>' +
        '<td data-label="' + esc(tr('t_col_type')) + '"><span class="t-badge ' + (st.accountType === 'cloud' ? 'blue' : '') + '">' + (st.accountType === 'cloud' ? '☁️' : '💾') + '</span></td>' +
        '<td data-label="' + esc(tr('t_col_acc')) + '"><span class="t-badge ' + accCls + '">' + st.accuracy + '%</span></td>' +
        '<td data-label="' + esc(tr('t_col_speed')) + '">' + st.avgSpeedSec + 's</td>' +
        '<td data-label="' + esc(tr('t_col_weak')) + '">' + esc(weakTxt) + '</td>' +
        '<td data-label="' + esc(tr('t_col_streak')) + '">🔥 ' + st.streak + '</td>' +
        '<td data-label="' + esc(tr('t_col_trend')) + '">' + trend + '</td>' +
        '<td data-label="' + esc(tr('t_col_actions')) + '"><div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;"><button type="button" class="t-btn sm primary" data-open-stu="' + esc(st.uid) + '">' + esc(tr('t_btn_view_profile')) + '</button>' + linkBtnHtml + ' <button type="button" class="t-btn sm" data-cert-stu="' + esc(st.uid) + '">🏅</button> ' + parentBadgeHtml(st) + '</div></td>' +
      '</tr>';
    }).join('');
  }

  function launchCompetitionWithPayload(studentsList, suggestedOpOrOps, suggestedTable) {
    var cls = getActiveClass();
    var opsArr = Array.isArray(suggestedOpOrOps)
      ? suggestedOpOrOps.slice()
      : (suggestedOpOrOps === 'mixed' ? ['mul', 'add', 'sub', 'div'] : [suggestedOpOrOps || 'mul']);
    var payload = {
      classId: cls ? cls.id : 'local',
      className: cls ? cls.name : 'Class',
      students: (studentsList || []).slice(0, 30).map(function (s) { return { id: s.uid || s.id || ('stu_' + Math.random().toString(36).slice(2, 7)), name: s.name }; }),
      suggestedOp: opsArr.length === 4 ? 'mixed' : opsArr[0],
      suggestedOps: opsArr,
      suggestedTables: suggestedTable || 'all',
      launchedFromTeacher: true,
      originUid: (session && session.mode === 'solo-cloud' && session.uid) ? session.uid : null,
      originMode: (session && session.mode) || 'solo-local',
      ts: Date.now()
    };
    try {
      localStorage.setItem('dhihnius_class_competition_launch', JSON.stringify(payload));
      localStorage.setItem('dhihnius_session', JSON.stringify({
        mode: 'classroom',
        role: 'teacher',
        uid: payload.originUid,
        originMode: payload.originMode,
        displayName: (session && session.displayName) || 'Teacher',
        lang: I18n ? I18n.getLang() : 'ar',
        theme: Auth ? Auth.getSavedTheme() : 'light',
        createdAt: Date.now()
      }));
    } catch (e) {}
    global.location.href = 'game.html';
  }

  var assignFilter = 'all';
  var cloudAssignments = [];
  var assignUnsub = null;
  var editingAssignId = null;
  var editingCompId = null;
  var compsCache = [];

  function subscribeClassAssignmentsTeacher() {
    if (assignUnsub) { try { assignUnsub(); } catch (e) {} assignUnsub = null; }
    var cls = getActiveClass();
    if (!cls) { cloudAssignments = []; return; }
    if (!isCloudTeacherActive()) {
      cloudAssignments = (cls.missions || []).slice();
      renderMissionsAndClasses();
      return;
    }
    var db = getDb();
    if (!db) return;
    assignUnsub = db.collection('classes').doc(cls.id).collection('assignments')
      .orderBy('createdAt', 'desc')
      .onSnapshot(function (snap) {
        var list = [];
        if (snap && !snap.empty) {
          snap.forEach(function (d) {
            var item = d.data() || {};
            item.id = d.id;
            list.push(item);
          });
        }
        cloudAssignments = list;
        renderMissionsAndClasses();
      }, function (err) { console.warn('[TEACHER ASSIGN] snapshot error:', err); });
  }

  function renderPastCompetitions() {
    var tbody = $('t-comp-history-tbody');
    if (!tbody) return;
    var all = [];
    try {
      var raw = localStorage.getItem(getCompsKey());
      all = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(all)) all = [];
    } catch (e) { all = []; }
    compsCache = all;
    var cls = getActiveClass();
    var list = all.filter(function (c) { return !cls || !c.classId || c.classId === cls.id || demoMode; });
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="padding:16px;color:var(--t-muted);font-weight:700;">' + esc(tr('t_comp_history_empty')) + '</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(function (c, idx) {
      var champ = (c.rankings && c.rankings[0]) ? (c.rankings[0].name + ' (' + c.rankings[0].score + ')') : '—';
      var count = Array.isArray(c.rankings) ? c.rankings.length : 0;
      var titleTxt = c.title || (c.operation || 'mul') + (c.tables && c.tables !== 'all' ? (' ×' + c.tables) : '');
      var statusBadge = '<span class="t-badge ' + (c.status === 'active' ? 'blue' : 'good') + '">' + esc(tr(c.status === 'active' ? 'comp_status_active' : 'comp_status_done')) + '</span>';
      return '<tr>' +
        '<td>' + esc(c.date || '') + '</td>' +
        '<td><strong>' + esc(titleTxt) + '</strong> ' + statusBadge + '</td>' +
        '<td><strong>🥇 ' + esc(champ) + '</strong></td>' +
        '<td>' + count + '</td>' +
        '<td><div style="display:flex;gap:4px;flex-wrap:wrap;">' +
          '<button type="button" class="t-btn sm primary" data-view-comp="' + idx + '">' + esc(tr('comp_replay_btn')) + '</button>' +
          '<button type="button" class="t-btn sm" data-edit-comp="' + esc(c.id || String(idx)) + '" aria-label="Edit">✏️</button>' +
          '<button type="button" class="t-btn sm danger" data-del-comp="' + esc(c.id || String(idx)) + '" aria-label="Delete">🗑️</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
    tbody.querySelectorAll('[data-view-comp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var rec = list[Number(btn.getAttribute('data-view-comp'))];
        if (!rec) return;
        $('t-comp-detail-body').innerHTML = (rec.rankings || []).map(function (r) {
          var medal = r.rank === 1 ? '🥇' : (r.rank === 2 ? '🥈' : (r.rank === 3 ? '🥉' : ('#' + r.rank)));
          var meta = [];
          if (r.accuracy !== null && r.accuracy !== undefined) meta.push(r.accuracy + '%');
          if (r.avgSpeedSec !== null && r.avgSpeedSec !== undefined) meta.push(r.avgSpeedSec + 's');
          return '<div class="t-mission-item"><strong>' + medal + ' ' + esc(r.name) + (meta.length ? ' <small style="color:var(--t-muted);">(' + esc(meta.join(' • ')) + ')</small>' : '') + '</strong><span class="t-badge good">' + r.score + '</span></div>';
        }).join('');
        $('t-modal-comp-detail').classList.remove('hidden');
      });
    });
    tbody.querySelectorAll('[data-edit-comp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-edit-comp');
        var rec = all.find(function (x, i) { return String(x.id || i) === cid; });
        if (!rec) return;
        editingCompId = cid;
        if ($('t-ce-title')) $('t-ce-title').value = rec.title || (rec.operation || 'mul');
        if ($('t-ce-date')) $('t-ce-date').value = rec.date || '';
        if ($('t-modal-comp-edit')) $('t-modal-comp-edit').classList.remove('hidden');
      });
    });
    tbody.querySelectorAll('[data-del-comp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-del-comp');
        var rec = list.find(function (x, i) { return String(x.id || i) === cid; });
        openTConfirm({
          icon: '🏆',
          title: tr('t_cfm_del_comp_title'),
          message: tr('t_cfm_del_comp_msg'),
          itemName: rec ? (rec.title || (rec.date + ' — ' + (rec.className || ''))) : '',
          confirmLabel: tr('cfm_del_confirm'),
          onConfirm: function () {
            var next = all.filter(function (x, i) { return String(x.id || i) !== cid; });
            try { localStorage.setItem(getCompsKey(), JSON.stringify(next)); } catch (e) {}
            if (isCloudTeacherActive() && cls && rec && rec.id) {
              var db = getDb();
              if (db) db.collection('classes').doc(cls.id).collection('competitions').doc(rec.id).delete().catch(function () {});
            }
            toast(tr('comp_deleted_ok'), 'success');
            renderPastCompetitions();
          }
        });
      });
    });
  }

  function renderMissionsAndClasses() {
    var cls = getActiveClass();
    var mList = $('t-active-missions-list');
    var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
    var totalRoster = a.students.length;
    var todayIso = (Cal && Cal.toIso) ? Cal.toIso(new Date()) : new Date().toISOString().slice(0, 10);

    if (mList && cls) {
      var source = isCloudTeacherActive() ? cloudAssignments : (cls.missions || []);
      var filtered = source.filter(function (m) {
        var doneCount = Array.isArray(m.completedBy) ? m.completedBy.length : 0;
        var targetTotal = (!m.targetStudentUid || m.targetStudentUid === 'all') ? Math.max(1, totalRoster) : 1;
        var isDone = doneCount >= targetTotal && totalRoster > 0;
        var due = m.dueDate || m.due || '';
        var isExpired = Boolean(due && due < todayIso && !isDone);
        if (assignFilter === 'active') return !isDone && !isExpired;
        if (assignFilter === 'done') return isDone;
        if (assignFilter === 'expired') return isExpired;
        return true;
      });
      mList.innerHTML = filtered.length
        ? filtered.map(function (m) {
            var doneArr = Array.isArray(m.completedBy) ? m.completedBy : [];
            var targetTotal = (!m.targetStudentUid || m.targetStudentUid === 'all') ? totalRoster : 1;
            var pct = targetTotal > 0 ? Math.min(100, Math.round((doneArr.length / targetTotal) * 100)) : 0;
            var opsTxt = (Array.isArray(m.ops) && m.ops.length ? m.ops : [m.operation || 'mul']).join('+');
            var tblTxt = (m.table && m.table !== 'all') ? (' ×' + m.table) : '';
            var dueTxt = (m.dueDate || m.due) ? (' • 📅 ' + (m.dueDate || m.due)) : '';
            var durTxt = m.durationMin ? (m.durationMin + 'm') : ((m.duration || 60) + 's');
            return '<div class="tm-card">' +
              '<div class="tm-head">' +
                '<div><strong>' + esc(m.title || '') + '</strong><br />' +
                '<span class="tm-meta">' + esc(opsTxt + tblTxt + ' • ' + durTxt + dueTxt) + '</span></div>' +
                '<span class="t-badge ' + (pct === 100 && targetTotal > 0 ? 'good' : 'blue') + '">' + pct + '%</span>' +
              '</div>' +
              '<div class="tm-progress-track"><div class="tm-progress-fill" style="width:' + pct + '%;"></div></div>' +
              '<small style="font-weight:800;color:var(--t-muted);">' + esc(tr('assign_progress_txt', { done: doneArr.length, total: targetTotal })) + '</small>' +
              '<div class="tm-actions">' +
                '<button type="button" class="t-btn sm" data-who-assign="' + esc(m.id || '') + '">' + esc(tr('assign_who_btn')) + '</button>' +
                '<button type="button" class="t-btn sm" data-edit-assign="' + esc(m.id || '') + '">' + esc(tr('assign_edit_btn')) + '</button>' +
                '<button type="button" class="t-btn sm" data-dup-assign="' + esc(m.id || '') + '">' + esc(tr('assign_dup_btn')) + '</button>' +
                '<button type="button" class="t-btn sm danger" data-del-assign="' + esc(m.id || '') + '">' + esc(tr('assign_del_btn')) + '</button>' +
              '</div></div>';
          }).join('')
        : '<small style="color:var(--t-muted);">' + esc(tr('t_mc_empty')) + '</small>';

      mList.querySelectorAll('[data-who-assign]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var aid = btn.getAttribute('data-who-assign');
          var m = source.find(function (x) { return x.id === aid; });
          if (!m) return;
          var doneSet = {};
          (Array.isArray(m.completedBy) ? m.completedBy : []).forEach(function (u) { doneSet[u] = true; });
          var doneList = a.students.filter(function (s) { return doneSet[s.uid]; });
          var pendingList = a.students.filter(function (s) { return !doneSet[s.uid]; });
          $('t-assign-who-title').textContent = '👥 ' + m.title;
          $('t-assign-done-list').innerHTML = doneList.length
            ? doneList.map(function (s) { return '<div class="t-mission-item"><span>✅ ' + esc(s.name) + '</span></div>'; }).join('')
            : '<small style="color:var(--t-muted);">—</small>';
          $('t-assign-pending-list').innerHTML = pendingList.length
            ? pendingList.map(function (s) {
                var remBtn = (s.hasParent && s.primaryParentUid)
                  ? '<button type="button" class="t-btn sm primary" data-msg-parent="' + esc(s.uid) + '">' + esc(tr('assign_remind_parent_btn')) + '</button>'
                  : '';
                return '<div class="t-mission-item"><span>⏳ ' + esc(s.name) + '</span>' + remBtn + '</div>';
              }).join('')
            : '<small style="color:var(--t-muted);">—</small>';
          $('t-modal-assign-who').classList.remove('hidden');
        });
      });

      mList.querySelectorAll('[data-edit-assign]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var aid = btn.getAttribute('data-edit-assign');
          var m = source.find(function (x) { return x.id === aid; });
          if (!m) return;
          editingAssignId = aid;
          $('t-ae-title').value = m.title || '';
          $('t-ae-op').value = m.operation || ((Array.isArray(m.ops) && m.ops[0]) || 'mul');
          $('t-ae-table').value = m.table || 'all';
          $('t-ae-dur').value = m.durationMin || Math.max(1, Math.round((Number(m.duration) || 120) / 60));
          $('t-ae-due').value = m.dueDate || m.due || '';
          $('t-modal-assign-edit').classList.remove('hidden');
        });
      });

      mList.querySelectorAll('[data-dup-assign]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var aid = btn.getAttribute('data-dup-assign');
          var m = source.find(function (x) { return x.id === aid; });
          if (!m) return;
          var copy = Object.assign({}, m, {
            id: 'task_' + Date.now(),
            title: String(m.title || '') + ' (Copy)',
            completedBy: [],
            createdAt: Date.now()
          });
          assignMissionObj(copy);
          toast(tr('assign_dup_ok'), 'success');
        });
      });

      mList.querySelectorAll('[data-del-assign]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var aid = btn.getAttribute('data-del-assign');
          var m = source.find(function (x) { return x.id === aid; });
          openTConfirm({
            icon: '📋',
            title: tr('cfm_del_title'),
            message: tr('assign_del_msg'),
            itemName: m ? m.title : '',
            confirmLabel: tr('cfm_del_confirm'),
            onConfirm: function () {
              cls.missions = (cls.missions || []).filter(function (x) { return x.id !== aid; });
              saveLocalClasses();
              if (isCloudTeacherActive()) {
                var db = getDb();
                if (db) db.collection('classes').doc(cls.id).collection('assignments').doc(aid).delete().catch(function (err) { logSyncError('delAssign', err); });
              }
              toast(tr('assign_deleted_ok'), 'success');
              renderMissionsAndClasses();
            }
          });
        });
      });
    }
    var cList = $('t-classes-list');
    if (cList) {
      cList.innerHTML = classes.map(function (c) {
        var meta = (c.gradeLevel ? (esc(c.gradeLevel) + ' • ') : '') + esc(c.joinCode) + (c.description ? (' • ' + esc(c.description)) : '');
        return '<div class="t-mission-item">' +
          '<div><strong>' + esc(c.name) + '</strong> <span class="t-badge">' + ((c.students || []).length) + '</span><br /><small style="color:var(--t-muted);">' + meta + '</small></div>' +
          '<div class="t-class-item-actions">' +
            '<button type="button" class="t-btn sm" data-edit-cls="' + esc(c.id) + '" aria-label="Edit">✏️</button>' +
            '<button type="button" class="t-btn sm" data-copy-cls="' + esc(c.joinCode) + '" aria-label="Copy code">📋</button>' +
            '<button type="button" class="t-btn sm danger" data-del-cls="' + esc(c.id) + '"' + (classes.length <= 1 ? ' disabled' : '') + ' aria-label="Delete">🗑️</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }
    renderPastCompetitions();
  }

  function openStudentDrawer(uid) {
    var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
    var st = a.students.find(function (s) { return s.uid === uid; });
    if (!st) return;
    drawerStudentUid = uid;
    try { sessionStorage.setItem(scopedTeacherKey('open_overlay'), JSON.stringify({ type: 'drawer', uid: uid })); } catch (e) {}
    $('t-drawer-backdrop').classList.remove('hidden');
    $('t-student-drawer').classList.remove('hidden');

    $('drw-name').textContent = st.name;
    var drwComp = (st.lastCompScore !== null && st.lastCompScore !== undefined) ? (' • 🏆 ' + st.lastCompScore + (st.compCount > 1 ? (' (×' + st.compCount + ')') : '')) : '';
    $('drw-meta').textContent = tr('t_quad_' + st.quadrant) + ' • 🪙 ' + st.coins + ' • 🔥 ' + st.streak + ' • ' + st.accuracy + '% • ' + st.avgSpeedSec + 's' + drwComp;
    var weakLabel = st.weakestTable ? ('×' + st.weakestTable.table) : tr('op_name_mul');
    $('drw-diagnosis').textContent = tr('t_diag_' + st.quadrant, { weak: weakLabel });
    if ($('drw-parent-row')) $('drw-parent-row').innerHTML = parentBadgeHtml(st);
    $('drw-note-input').value = st.teacherNote || '';
    if ($('drw-remedial-focus')) $('drw-remedial-focus').value = st.remedialFocus || '';
    if ($('drw-edit-name')) $('drw-edit-name').value = st.name || '';
    if ($('drw-move-class')) {
      $('drw-move-class').innerHTML = classes.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === activeClassId ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('');
    }
    if ($('btn-drw-delete-stu')) $('btn-drw-delete-stu').disabled = demoMode;
    if ($('btn-drw-move-stu')) $('btn-drw-move-stu').disabled = demoMode || classes.length <= 1;
    if ($('btn-drw-link-cloud')) {
      var drwLocalOnly = st.accountType !== 'cloud' && !st.linkedCloudUid && String(st.uid || '').indexOf('demo_') !== 0;
      $('btn-drw-link-cloud').classList.toggle('hidden', !drwLocalOnly);
    }

    $('drw-tables-grid').innerHTML = [1,2,3,4,5,6,7,8,9,10].map(function (n) {
      var d = st.tablesStats[String(n)];
      return '<div class="t-tbl-tile ' + hmClass(d.accuracy, d.attempts) + '">×' + n + '<small>' + (d.attempts ? (d.accuracy + '% | ' + d.avgSpeedSec + 's') : '—') + '</small></div>';
    }).join('');

    $('drw-missed-list').innerHTML = st.missedFacts.length
      ? st.missedFacts.map(function (m) {
          var trick = SmartCoach ? SmartCoach.getTrick(m.op, m.a) : '';
          return '<div class="t-missed-item"><strong dir="ltr">' + esc(m.eq) + ' (×' + m.count + ')</strong><small>💡 ' + esc(trick) + '</small></div>';
        }).join('')
      : '<small style="color:var(--t-muted);">—</small>';

    $('drw-sessions-tbody').innerHTML = st.recentSessions.slice(0, 10).map(function (r) {
      return '<tr><td>' + esc(r.date || '') + '</td><td>' + esc(r.op || 'mul') + '</td><td>' + (r.accuracy || 0) + '%</td><td>' + (r.avgSpeedSec || 0) + 's</td></tr>';
    }).join('');

    if (typeof global.Chart === 'function') {
      destroyChart('drwRadar');
      charts.drwRadar = new global.Chart($('chart-drw-radar'), {
        type: 'radar',
        data: {
          labels: [tr('op_short_add'), tr('op_short_sub'), tr('op_short_mul'), tr('op_short_div')],
          datasets: [{ label: st.name, data: [st.opsStats.add.accuracy, st.opsStats.sub.accuracy, st.opsStats.mul.accuracy, st.opsStats.div.accuracy], backgroundColor: 'rgba(37,99,235,0.22)', borderColor: '#2563eb' }]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { r: { min: 0, max: 100 } }, plugins: { legend: { display: false } } }
      });

      destroyChart('drwTrend');
      var hist = st.recentSessions.slice(0, 15).reverse();
      charts.drwTrend = new global.Chart($('chart-drw-trend'), {
        type: 'line',
        data: {
          labels: hist.map(function (h, i) { return h.date ? h.date.slice(5) : ('#' + (i + 1)); }),
          datasets: [
            { label: '%', data: hist.map(function (h) { return h.accuracy || 0; }), borderColor: '#10b981', tension: 0.3, yAxisID: 'y' },
            { label: 's', data: hist.map(function (h) { return h.avgSpeedSec || 0; }), borderColor: '#f59e0b', tension: 0.3, yAxisID: 'y1' }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 100, position: 'left' }, y1: { min: 0, max: 8, position: 'right', grid: { drawOnChartArea: false } } } }
      });
    }
  }

  /* ---------------- Local -> Cloud Student Linking & Non-Destructive Merge ---------------- */
  var lcSourceUid = null;
  var lcTargetObj = null;
  var lcMerging = false;

  function computeMergedStudentData(cloudRaw, localRaw) {
    var c = cloudRaw || {};
    var l = localRaw || {};
    var merged = Object.assign({}, c);

    // Non-destructive competition accumulation
    var cCompCount = Number(c.compCount || 0);
    var lCompCount = Number(l.compCount || 0);
    merged.compCount = cCompCount + lCompCount;
    merged.compTotalScore = Number(c.compTotalScore || 0) + Number(l.compTotalScore || 0);

    // Keep whichever lastCompScore is more recent (or local if cloud has none)
    var cDate = String(c.lastCompDate || '');
    var lDate = String(l.lastCompDate || '');
    var cHasLast = c.lastCompScore !== undefined && c.lastCompScore !== null;
    var lHasLast = l.lastCompScore !== undefined && l.lastCompScore !== null;
    if (lHasLast && (!cHasLast || lDate >= cDate)) {
      merged.lastCompScore = Number(l.lastCompScore);
      merged.lastCompDate = l.lastCompDate || c.lastCompDate || null;
      if (l.lastCompAccuracy !== undefined) merged.lastCompAccuracy = l.lastCompAccuracy;
      if (l.lastCompAvgSpeedSec !== undefined) merged.lastCompAvgSpeedSec = l.lastCompAvgSpeedSec;
    }

    // Merge recentSessions deduplicating by timestamp or date+op+accuracy
    var seenSess = {};
    var combinedSess = [];
    var cSess = Array.isArray(c.recentSessions) ? c.recentSessions : [];
    var lSess = Array.isArray(l.recentSessions) ? l.recentSessions : [];
    cSess.concat(lSess).forEach(function (s) {
      if (!s) return;
      var k = s.timestamp ? ('ts_' + s.timestamp) : ((s.date || '') + '|' + (s.op || '') + '|' + (s.accuracy || 0));
      if (!seenSess[k]) { seenSess[k] = true; combinedSess.push(s); }
    });
    combinedSess.sort(function (a, b) { return (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0); });
    merged.recentSessions = combinedSess.slice(0, 30);

    // Merge missedFacts summing counts by op:a:b
    var mfMap = {};
    (Array.isArray(c.missedFacts) ? c.missedFacts : []).concat(Array.isArray(l.missedFacts) ? l.missedFacts : []).forEach(function (m) {
      if (!m) return;
      var mk = (m.op || 'mul') + ':' + (m.a || 0) + ':' + (m.b || 0);
      if (!mfMap[mk]) mfMap[mk] = Object.assign({}, m, { count: Number(m.count || 1) });
      else mfMap[mk].count += Number(m.count || 1);
    });
    merged.missedFacts = Object.keys(mfMap).map(function (k) { return mfMap[k]; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 5);

    // Merge opsStats & tablesStats safely without losing cloud history
    var mergedOps = Object.assign({}, c.opsStats || {});
    ['add', 'sub', 'mul', 'div'].forEach(function (op) {
      var co = (c.opsStats && c.opsStats[op]) || null;
      var lo = (l.opsStats && l.opsStats[op]) || null;
      if (lo && !co) mergedOps[op] = Object.assign({}, lo);
      else if (lo && co && Number(lo.attempts || 0) > 0) {
        var att = Number(co.attempts || 0) + Number(lo.attempts || 0);
        var cor = Number(co.correct || 0) + Number(lo.correct || 0);
        mergedOps[op] = {
          attempts: att,
          correct: cor,
          accuracy: att > 0 ? Math.round((cor / att) * 100) : Number(co.accuracy || lo.accuracy || 0),
          avgSpeedSec: Number(co.avgSpeedSec || lo.avgSpeedSec || 0)
        };
      }
    });
    merged.opsStats = mergedOps;

    var mergedTbl = Object.assign({}, c.tablesStats || {});
    for (var t = 1; t <= 10; t++) {
      var tk = String(t);
      var ct = (c.tablesStats && c.tablesStats[tk]) || null;
      var lt = (l.tablesStats && l.tablesStats[tk]) || null;
      if (lt && !ct) mergedTbl[tk] = Object.assign({}, lt);
      else if (lt && ct && Number(lt.attempts || 0) > 0) {
        var tatt = Number(ct.attempts || 0) + Number(lt.attempts || 0);
        var tcor = Number(ct.correct || 0) + Number(lt.correct || 0);
        mergedTbl[tk] = {
          attempts: tatt,
          correct: tcor,
          accuracy: tatt > 0 ? Math.round((tcor / tatt) * 100) : Number(ct.accuracy || lt.accuracy || 0),
          avgSpeedSec: Number(ct.avgSpeedSec || lt.avgSpeedSec || 0)
        };
      }
    }
    merged.tablesStats = mergedTbl;

    // Append local teacherNote with clear tag if present
    var lNote = String(l.teacherNote || '').trim();
    var cNote = String(c.teacherNote || '').trim();
    if (lNote) {
      var tagged = tr('t_merge_note_tag') + ' ' + lNote;
      merged.teacherNote = cNote ? (cNote.indexOf(lNote) !== -1 ? cNote : (cNote + '\n' + tagged)) : tagged;
    }

    merged.accountType = 'cloud';
    merged.isCloud = true;
    merged.linkedFromLocalId = l.uid || lcSourceUid || '';
    merged.linkedAt = Date.now();
    merged.updatedAt = Date.now();
    merged.lastActiveAt = Math.max(Number(c.lastActiveAt || 0), Number(l.lastActiveAt || 0), Date.now());
    return merged;
  }

  function renderLinkCloudPreview() {
    var wrap = $('lc-preview-wrap');
    var box = $('lc-preview-box');
    var confirmBtn = $('btn-lc-confirm-merge');
    var cls = getActiveClass();
    var localRaw = cls && (cls.students || []).find(function (s) { return s.uid === lcSourceUid; });
    if (!wrap || !box || !localRaw || !lcTargetObj) {
      if (wrap) wrap.classList.add('hidden');
      if (confirmBtn) confirmBtn.disabled = true;
      return;
    }
    var merged = computeMergedStudentData(lcTargetObj, localRaw);
    var lSessN = Array.isArray(localRaw.recentSessions) ? localRaw.recentSessions.length : 0;
    var mSessN = Array.isArray(merged.recentSessions) ? merged.recentSessions.length : 0;
    box.innerHTML =
      '<div class="t-lc-col">' +
        '<strong class="col-head">' + esc(tr('t_link_cloud_local_col')) + '</strong>' +
        '<div><strong>' + esc(localRaw.name) + '</strong></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_comp_lbl')) + '</span><span>' + Number(localRaw.compCount || 0) + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_total_lbl')) + '</span><span>' + Number(localRaw.compTotalScore || 0) + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_last_lbl')) + '</span><span>' + (localRaw.lastCompScore != null ? localRaw.lastCompScore : '—') + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_sessions_lbl')) + '</span><span>' + lSessN + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_notes_lbl')) + '</span><span>' + (localRaw.teacherNote ? '✓' : '—') + '</span></div>' +
      '</div>' +
      '<div class="t-lc-col cloud">' +
        '<strong class="col-head">' + esc(tr('t_link_cloud_target_col')) + '</strong>' +
        '<div><strong>☁️ ' + esc(lcTargetObj.name || lcTargetObj.displayName || 'Student') + '</strong></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_comp_lbl')) + '</span><span>' + Number(lcTargetObj.compCount || 0) + ' → ' + merged.compCount + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_total_lbl')) + '</span><span>' + Number(lcTargetObj.compTotalScore || 0) + ' → ' + merged.compTotalScore + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_last_lbl')) + '</span><span>' + (merged.lastCompScore != null ? merged.lastCompScore : '—') + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_sessions_lbl')) + '</span><span>' + mSessN + '</span></div>' +
        '<div class="t-lc-row"><span>' + esc(tr('t_link_cloud_notes_lbl')) + '</span><span>' + (merged.teacherNote ? '✓' : '—') + '</span></div>' +
      '</div>';
    wrap.classList.remove('hidden');
    if (confirmBtn) confirmBtn.disabled = false;
  }

  function renderLcCandidateList(container, items) {
    if (!container) return;
    if (!items.length) {
      container.innerHTML = '<small style="color:var(--t-muted);font-weight:700;">' + esc(tr('t_link_cloud_none')) + '</small>';
      return;
    }
    container.innerHTML = items.map(function (c) {
      var sel = lcTargetObj && lcTargetObj.uid === c.uid;
      var nm = c.name || c.displayName || c.uid;
      var sub = [c.email || '', c.lastCompScore != null ? ('🏆 ' + c.lastCompScore) : ''].filter(Boolean).join(' • ');
      return '<button type="button" class="t-lc-target-btn' + (sel ? ' selected' : '') + '" data-lc-pick="' + esc(c.uid) + '">' +
        '<span style="display:flex;align-items:center;gap:8px;"><span class="t-stu-dot" style="background:' + esc(c.avatarColor || '#2563eb') + '">' + esc(nm.slice(0, 1)) + '</span><span>' + esc(nm) + (sub ? ('<br /><small style="color:var(--t-muted);font-weight:600;">' + esc(sub) + '</small>') : '') + '</span></span>' +
        '<span>☁️</span>' +
      '</button>';
    }).join('');
    container.querySelectorAll('[data-lc-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pickedUid = btn.getAttribute('data-lc-pick');
        lcTargetObj = items.find(function (x) { return x.uid === pickedUid; }) || null;
        document.querySelectorAll('#link-cloud-student-modal .t-lc-target-btn').forEach(function (b) {
          b.classList.toggle('selected', b.getAttribute('data-lc-pick') === pickedUid);
        });
        renderLinkCloudPreview();
      });
    });
  }

  function openLinkCloudModal(localUid) {
    var cls = getActiveClass();
    if (!cls) return;
    var localStu = (cls.students || []).find(function (s) { return s.uid === localUid; });
    if (!localStu) return;
    lcSourceUid = localUid;
    lcTargetObj = null;
    if ($('lc-search-input')) $('lc-search-input').value = '';
    if ($('lc-search-result')) $('lc-search-result').innerHTML = '';
    if ($('lc-archive-local')) $('lc-archive-local').checked = true;
    if ($('lc-preview-wrap')) $('lc-preview-wrap').classList.add('hidden');
    if ($('btn-lc-confirm-merge')) $('btn-lc-confirm-merge').disabled = true;

    var cloudCandidates = (cls.students || []).filter(function (s) {
      return s.uid !== localUid && (s.accountType === 'cloud' || s.isCloud) && String(s.uid || '').indexOf('demo_') !== 0;
    });
    renderLcCandidateList($('lc-cloud-roster-list'), cloudCandidates);
    if ($('link-cloud-student-modal')) $('link-cloud-student-modal').classList.remove('hidden');
  }

  function closeLinkCloudModal() {
    if ($('link-cloud-student-modal')) $('link-cloud-student-modal').classList.add('hidden');
    lcSourceUid = null;
    lcTargetObj = null;
  }

  function lookupCloudStudentForMerge() {
    var q = ($('lc-search-input') && $('lc-search-input').value || '').trim();
    var resEl = $('lc-search-result');
    if (!q || !resEl) return;
    var qLower = q.toLowerCase();

    // 1. Check across all teacher classes first (zero extra Firestore reads)
    var found = [];
    var seen = {};
    classes.forEach(function (c) {
      (c.students || []).forEach(function (s) {
        if (s.uid === lcSourceUid || seen[s.uid]) return;
        if (s.accountType !== 'cloud' && !s.isCloud) return;
        var hit = (s.uid && s.uid === q)
          || (s.email && s.email.toLowerCase() === qLower)
          || (s.name && s.name.toLowerCase().indexOf(qLower) !== -1);
        if (hit) { seen[s.uid] = true; found.push(s); }
      });
    });

    if (found.length) {
      renderLcCandidateList(resEl, found);
      return;
    }

    // 2. Fallback: targeted Firestore lookup by email or UID
    var db = getDb();
    if (!db || !isCloudTeacherActive()) {
      resEl.innerHTML = '<small style="color:var(--t-muted);font-weight:700;">' + esc(tr('t_link_cloud_not_found')) + '</small>';
      return;
    }
    var lookupPromise = q.indexOf('@') !== -1
      ? db.collection('dhihnius_users').where('email', '==', qLower).limit(3).get().then(function (snap) {
          var arr = [];
          if (snap && !snap.empty) snap.forEach(function (d) { var x = d.data() || {}; x.uid = d.id; x.accountType = 'cloud'; x.isCloud = true; arr.push(x); });
          return arr;
        })
      : db.collection('dhihnius_users').doc(q).get().then(function (doc) {
          if (doc && doc.exists) { var x = doc.data() || {}; x.uid = doc.id; x.accountType = 'cloud'; x.isCloud = true; return [x]; }
          return [];
        });

    lookupPromise.then(function (arr) {
      var list = (arr || []).map(function (u) {
        return {
          uid: u.uid,
          name: u.name || u.displayName || (u.profile && u.profile.name) || u.email || u.uid,
          email: u.email || '',
          accountType: 'cloud',
          isCloud: true,
          avatarColor: (u.profile && u.profile.avatarColor) || '#2563eb',
          compCount: Number(u.compCount || 0),
          compTotalScore: Number(u.compTotalScore || 0),
          lastCompScore: u.lastCompScore != null ? Number(u.lastCompScore) : null
        };
      });
      if (!list.length) {
        resEl.innerHTML = '<small style="color:var(--t-muted);font-weight:700;">' + esc(tr('t_link_cloud_not_found')) + '</small>';
        return;
      }
      renderLcCandidateList(resEl, list);
    }).catch(function (err) {
      console.error('[LINK CLOUD MERGE] lookup failed:', err);
      resEl.innerHTML = '<small style="color:#b91c1c;font-weight:700;">' + esc(tr('t_link_cloud_not_found')) + '</small>';
    });
  }

  function executeLocalToCloudMerge() {
    if (lcMerging || !lcSourceUid || !lcTargetObj || !lcTargetObj.uid) return;
    var cls = getActiveClass();
    if (!cls) return;
    var localRaw = (cls.students || []).find(function (s) { return s.uid === lcSourceUid; });
    if (!localRaw) return;
    var db = getDb();
    if (!db || !isCloudTeacherActive()) {
      toast(tr('t_merge_need_cloud_teacher'), 'error');
      return;
    }

    lcMerging = true;
    var confirmBtn = $('btn-lc-confirm-merge');
    if (confirmBtn) confirmBtn.disabled = true;
    var archiveLocal = Boolean($('lc-archive-local') && $('lc-archive-local').checked);
    var targetUid = lcTargetObj.uid;
    var targetRef = db.collection('classes').doc(cls.id).collection('roster').doc(targetUid);

    targetRef.get()
      .then(function (snap) {
        var freshCloud = (snap && snap.exists) ? Object.assign({ uid: targetUid }, snap.data()) : Object.assign({}, lcTargetObj);
        var merged = computeMergedStudentData(freshCloud, localRaw);
        return targetRef.set(merged, { merge: true }).then(function () { return merged; });
      })
      .then(function (merged) {
        // ONLY after Firestore write succeeds: update local class list & archive/remove or mark local
        var existingCloudIdx = (cls.students || []).findIndex(function (s) { return s.uid === targetUid; });
        var mergedWithUid = Object.assign({ uid: targetUid }, merged);
        if (existingCloudIdx !== -1) cls.students[existingCloudIdx] = mergedWithUid;
        else cls.students.push(mergedWithUid);

        if (archiveLocal) {
          cls.students = (cls.students || []).filter(function (s) { return s.uid !== lcSourceUid; });
          if (lcSourceUid && lcSourceUid !== targetUid) {
            db.collection('classes').doc(cls.id).collection('roster').doc(lcSourceUid).delete().catch(function (err) {
              console.warn('[LINK CLOUD MERGE] cleanup local roster doc warning:', err);
            });
          }
        } else {
          var srcLocal = (cls.students || []).find(function (s) { return s.uid === lcSourceUid; });
          if (srcLocal) {
            srcLocal.linkedCloudUid = targetUid;
            srcLocal.linkedAt = Date.now();
            db.collection('classes').doc(cls.id).collection('roster').doc(lcSourceUid).set({
              linkedCloudUid: targetUid,
              linkedAt: Date.now()
            }, { merge: true }).catch(function () {});
          }
        }

        saveLocalClasses();
        closeLinkCloudModal();
        closeStudentDrawer();
        renderAll();
        toast(tr('t_merge_cloud_success'), 'success');
      })
      .catch(function (err) {
        console.error('[LINK CLOUD MERGE] merge aborted, local record untouched:', err);
        toast(tr('t_merge_cloud_fail'), 'error');
        if (confirmBtn) confirmBtn.disabled = false;
      })
      .finally(function () {
        lcMerging = false;
      });
  }

  function closeStudentDrawer() {
    try { sessionStorage.removeItem(scopedTeacherKey('open_overlay')); } catch (e) {}
    $('t-drawer-backdrop').classList.add('hidden');
    $('t-student-drawer').classList.add('hidden');
    drawerStudentUid = null;
  }

  function writeAssignmentDocToCloud(cls, missionObj) {
    var db = getDb();
    if (!db || !isCloudTeacherActive() || !cls || !missionObj) return;
    var taskId = String(missionObj.id || ('task_' + Date.now()));
    var opsList = (Array.isArray(missionObj.ops) && missionObj.ops.length) ? missionObj.ops : [missionObj.operation || 'mul'];
    var targetUid = missionObj.targetStudentUid || (missionObj.target && missionObj.target.indexOf('tier') !== 0 && missionObj.target !== 'all' ? missionObj.target : 'all');
    var docData = {
      title: String(missionObj.title || ''),
      type: (targetUid && targetUid !== 'all') ? 'student' : 'class',
      targetStudentUid: targetUid || 'all',
      operation: opsList.length === 1 ? opsList[0] : 'mixed',
      ops: opsList,
      table: missionObj.table || 'all',
      durationMin: missionObj.durationMin || Math.max(1, Math.round((Number(missionObj.duration) || 120) / 60)),
      dueDate: missionObj.due || missionObj.dueDate || '',
      teacherUid: session.uid,
      teacherName: session.displayName || 'Teacher',
      createdAt: Number(missionObj.createdAt || Date.now()),
      completedBy: Array.isArray(missionObj.completedBy) ? missionObj.completedBy : []
    };
    db.collection('classes').doc(cls.id).collection('assignments').doc(taskId).set(docData, { merge: true })
      .catch(function (err) { logSyncError('writeAssignment:' + taskId, err); });
  }

  function assignMissionObj(mission) {
    var cls = getActiveClass();
    if (!cls) return;
    if (!mission.id) mission.id = 'task_' + Date.now();
    if (!mission.createdAt) mission.createdAt = Date.now();
    cls.missions = cls.missions || [];
    cls.missions.unshift(mission);
    saveLocalClasses();
    // Save active teacher mission strictly inside this account's namespace
    try { localStorage.setItem(getMissionLatestKey(), JSON.stringify(mission)); } catch (e) {}
    syncClassToCloud(cls);
    // Write canonical Firestore assignment so students receive it IMMEDIATELY via onSnapshot!
    writeAssignmentDocToCloud(cls, mission);
    renderMissionsAndClasses();
    toast(tr('t_mc_sent'), 'success');
  }

  /* ---------------- Teacher <-> Parent Safe Messaging Modal ---------------- */
  function subscribeTeacherThreads() {
    if (threadsUnsub) { try { threadsUnsub(); } catch (e) {} threadsUnsub = null; }
    threadsByStu = {};
    var db = getDb();
    if (!db || !isCloudTeacherActive()) return;
    threadsUnsub = db.collection('teacher_parent_threads')
      .where('teacherUid', '==', session.uid)
      .onSnapshot(function (snap) {
        var map = {};
        var totalUnread = 0;
        if (snap && !snap.empty) {
          snap.forEach(function (d) {
            var data = d.data() || {};
            data.id = d.id;
            totalUnread += Number(data.unreadForTeacher || 0);
            if (data.studentUid) map[data.studentUid] = data;
          });
        }
        threadsByStu = map;
        var bdg = $('t-msg-unread-badge');
        if (bdg) { bdg.textContent = String(totalUnread); bdg.classList.toggle('hidden', totalUnread === 0); }
        if (cachedAnalytics) renderRoster(cachedAnalytics);
      }, function () {});
  }

  function openTeacherChatForStudent(stuUid) {
    if (!isCloudTeacherActive()) { toast(tr('msg_cloud_only'), 'error'); return; }
    var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
    var st = a.students.find(function (s) { return s.uid === stuUid; });
    var cls = getActiveClass();
    if (!st || !cls || !st.primaryParentUid) return;
    var db = getDb();
    if (!db) return;

    var threadId = cls.id + '_' + st.uid + '_' + st.primaryParentUid;
    activeChatThread = {
      id: threadId,
      classId: cls.id,
      studentUid: st.uid,
      studentName: st.name,
      parentUid: st.primaryParentUid,
      parentName: st.primaryParentName || tr('msg_role_parent'),
      weakTable: (st.weakestTable && st.weakestTable.table) || 7
    };

    $('t-chat-subtitle').textContent = '🧑‍🎓 ' + st.name + ' ↔ 👨‍👩‍👧 ' + activeChatThread.parentName;
    var tpls = [
      tr('msg_tpl_praise', { name: st.name }),
      tr('msg_tpl_review', { table: activeChatThread.weakTable }),
      tr('msg_tpl_acc')
    ];
    $('t-chat-templates').innerHTML = tpls.map(function (txt, idx) {
      return '<button type="button" class="tp-tpl-chip" data-tpl-idx="' + idx + '">' + esc(txt.slice(0, 42)) + (txt.length > 42 ? '…' : '') + '</button>';
    }).join('');
    $('t-chat-templates').querySelectorAll('[data-tpl-idx]').forEach(function (b) {
      b.addEventListener('click', function () {
        $('t-chat-input').value = tpls[Number(b.getAttribute('data-tpl-idx'))];
        $('t-chat-input').focus();
      });
    });

    var boxEl = $('t-chat-messages');
    if (boxEl) boxEl.innerHTML = '<small style="color:var(--t-muted);text-align:center;margin:auto;">⏳ …</small>';
    if (chatUnsub) { try { chatUnsub(); } catch (e) {} chatUnsub = null; }

    $('t-modal-chat').classList.remove('hidden');
    try { sessionStorage.setItem(scopedTeacherKey('open_overlay'), JSON.stringify({ type: 'chat', uid: st.uid })); } catch (e) {}

    function attachTeacherChatListener(thId) {
      if (!activeChatThread || activeChatThread.id !== thId) return;
      if (chatUnsub) { try { chatUnsub(); } catch (e) {} chatUnsub = null; }
      chatUnsub = db.collection('teacher_parent_threads').doc(thId).collection('messages')
        .orderBy('createdAt', 'asc')
        .onSnapshot(function (snap) {
          var box = $('t-chat-messages');
          if (!box || !activeChatThread || activeChatThread.id !== thId) return;
          if (!snap || snap.empty) {
            box.innerHTML = '<small style="color:var(--t-muted);text-align:center;margin:auto;">' + esc(tr('msg_empty')) + '</small>';
            return;
          }
          var myUid = session && session.uid;
          var Emoji = global.DhihniusEmoji;
          box.innerHTML = snap.docs.map(function (d) {
            var m = d.data() || {};
            var mine = m.senderRole === 'teacher';
            var dt = m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
            var rxHtml = (Emoji && Emoji.renderReactionsHtml) ? Emoji.renderReactionsHtml(d.id, m.reactions, myUid) : '';
            return '<div class="tp-bubble ' + (mine ? 'mine' : 'other') + '">' +
              '<span>' + esc(m.text || '') + '</span>' +
              '<div class="tp-bubble-meta"><small>' + esc(mine ? tr('msg_role_teacher') : tr('msg_role_parent')) + (dt ? (' • ' + dt) : '') + '</small>' +
              '<button type="button" class="tp-msg-del-btn" data-del-t-msg="' + esc(d.id) + '" title="' + esc(tr('msg_del_tip')) + '" aria-label="' + esc(tr('msg_del_tip')) + '">🗑️</button></div>' +
              rxHtml + '</div>';
          }).join('');
          box.querySelectorAll('[data-del-t-msg]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var mid = btn.getAttribute('data-del-t-msg');
              if (!mid || !isCloudTeacherActive()) return;
              openTConfirm({
                icon: '🗑️',
                title: tr('msg_del_confirm_title'),
                message: tr('msg_del_confirm_msg'),
                itemName: '',
                confirmLabel: tr('cfm_del_confirm'),
                onConfirm: function () {
                  db.collection('teacher_parent_threads').doc(thId).collection('messages').doc(mid).delete()
                    .then(function () {
                      toast(tr('msg_deleted_ok'), 'success');
                      return db.collection('teacher_parent_threads').doc(thId).collection('messages').orderBy('createdAt', 'desc').limit(1).get();
                    })
                    .then(function (latestSnap) {
                      var lastTxt = (latestSnap && !latestSnap.empty) ? String((latestSnap.docs[0].data() || {}).text || '').slice(0, 120) : '';
                      return db.collection('teacher_parent_threads').doc(thId).set({ lastMessage: lastTxt }, { merge: true });
                    })
                    .catch(function (err) {
                      console.error('[MSG DELETE] teacher err:', err);
                      toast(tr('msg_del_err'), 'error');
                    });
                }
              });
            });
          });
          box.querySelectorAll('[data-rx-msg]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var mid = btn.getAttribute('data-rx-msg');
              var em = btn.getAttribute('data-rx-em');
              if (!mid || !em || !isCloudTeacherActive() || !myUid) return;
              var rxPath = {};
              rxPath['reactions.' + myUid] = em;
              db.collection('teacher_parent_threads').doc(thId).collection('messages').doc(mid)
                .update(rxPath).catch(function (err) { console.warn('[MSG REACTION] teacher err:', err); });
            });
          });
          box.scrollTop = box.scrollHeight;
        }, function (err) {
          console.warn('[MSG SNAPSHOT] teacher err:', err);
          var box = $('t-chat-messages');
          if (box && !box.querySelector('.tp-bubble')) {
            box.innerHTML = '<small style="color:var(--t-muted);text-align:center;margin:auto;">' + esc(tr('msg_empty')) + '</small>';
          }
        });
    }

    // CRITICAL: Ensure thread metadata doc EXISTS on Firestore BEFORE subscribing to /messages!
    // Otherwise Firestore rules get(thread).data.teacherUid fails with permission-denied and kills onSnapshot permanently.
    db.collection('teacher_parent_threads').doc(threadId).set({
      classId: cls.id,
      studentUid: st.uid,
      studentName: st.name,
      teacherUid: session.uid,
      teacherName: session.displayName || 'Teacher',
      parentUid: st.primaryParentUid,
      parentName: activeChatThread.parentName,
      unreadForTeacher: 0
    }, { merge: true }).then(function () {
      attachTeacherChatListener(threadId);
    }).catch(function (err) {
      console.warn('[MSG THREAD INIT] teacher err:', err);
      attachTeacherChatListener(threadId);
    });
  }

  function sendTeacherChatMessage(text) {
    var clean = String(text || '').trim();
    if (!clean || !activeChatThread || !isCloudTeacherActive()) return;
    var db = getDb();
    var FV = global.firebase.firestore.FieldValue;
    if (!db) return;
    var thSnap = activeChatThread;
    var thRef = db.collection('teacher_parent_threads').doc(thSnap.id);
    var nowMs = Date.now();

    // Optimistic UI render so sent message appears INSTANTLY (0ms lag!)
    var box = $('t-chat-messages');
    if (box) {
      var emptyNote = box.querySelector('small:only-child');
      if (emptyNote && !box.querySelector('.tp-bubble')) box.innerHTML = '';
      var optEl = document.createElement('div');
      optEl.className = 'tp-bubble mine';
      optEl.setAttribute('data-pending-msg', String(nowMs));
      var dtStr = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      optEl.innerHTML = '<span>' + esc(clean.slice(0, 400)) + '</span><small>' + esc(tr('msg_role_teacher')) + ' • ' + dtStr + '</small>';
      box.appendChild(optEl);
      box.scrollTop = box.scrollHeight;
    }

    // Ensure thread doc exists FIRST, then write message & update metadata
    thRef.set({
      classId: thSnap.classId,
      studentUid: thSnap.studentUid,
      studentName: thSnap.studentName,
      teacherUid: session.uid,
      teacherName: session.displayName || 'Teacher',
      parentUid: thSnap.parentUid,
      parentName: thSnap.parentName,
      lastMessage: clean.slice(0, 120),
      unreadForParent: FV.increment(1),
      updatedAt: nowMs
    }, { merge: true }).then(function () {
      return thRef.collection('messages').add({
        senderRole: 'teacher',
        text: clean.slice(0, 400),
        reactions: {},
        createdAt: nowMs,
        read: false
      });
    }).catch(function (err) {
      logSyncError('sendTeacherChat', err);
      toast(tr('msg_err_send'), 'error');
      var pending = box && box.querySelector('[data-pending-msg="' + nowMs + '"]');
      if (pending) pending.remove();
    });
  }

  /* ---------------- Smart Weekly / Monthly Calendar ---------------- */
  function subscribeClassCalendar() {
    if (calUnsub) { try { calUnsub(); } catch (e) {} calUnsub = null; }
    var cls = getActiveClass();
    if (!cls) { calEvents = []; return; }
    if (!isCloudTeacherActive()) {
      calEvents = loadLocalCalEvents(cls.id);
      renderTeacherCalendar();
      return;
    }
    var db = getDb();
    if (!db) return;
    calUnsub = db.collection('classes').doc(cls.id).collection('calendar')
      .onSnapshot(function (snap) {
        var list = [];
        if (snap && !snap.empty) {
          snap.forEach(function (d) { var ev = d.data() || {}; ev.id = d.id; list.push(ev); });
        }
        calEvents = list;
        saveLocalCalEvents(cls.id, list);
        renderTeacherCalendar();
      }, function () {});
  }

  function buildClassDayStats(students) {
    var map = {}; // iso -> { activeSet, rounds, accSum }
    (students || []).forEach(function (st) {
      (st.recentSessions || []).forEach(function (h) {
        var dt = String((h && h.date) || '').slice(0, 10);
        if (!dt) return;
        if (!map[dt]) map[dt] = { active: {}, rounds: 0, accSum: 0 };
        map[dt].active[st.uid] = true;
        map[dt].rounds += 1;
        map[dt].accSum += Number(h.accuracy || 0);
      });
    });
    return map;
  }

  function renderTeacherCalendar() {
    if (!Cal || !$('t-cal-grid')) return;
    var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
    var lang = (I18n && I18n.getLang) ? I18n.getLang() : 'ar';

    var sel = $('t-cal-student-filter');
    if (sel) {
      sel.innerHTML = '<option value="all">' + esc(tr('cal_all_students')) + '</option>' +
        a.students.map(function (st) {
          return '<option value="' + esc(st.uid) + '"' + (st.uid === calStudentFilter ? ' selected' : '') + '>' + esc(st.name) + '</option>';
        }).join('');
    }

    $('t-cal-title').textContent = calMode === 'week' ? Cal.getWeekTitle(calAnchor, lang) : Cal.getMonthTitle(calAnchor, lang);
    $('t-cal-weekdays').innerHTML = Cal.getWeekdayLabels(lang).map(function (w) { return '<div>' + esc(w) + '</div>'; }).join('');

    var scopedStudents = calStudentFilter === 'all'
      ? a.students
      : a.students.filter(function (s) { return s.uid === calStudentFilter; });
    var totalCount = Math.max(1, scopedStudents.length);
    var dayStats = buildClassDayStats(scopedStudents);
    var cells = Cal.buildGridCells(calMode, calAnchor);

    $('t-cal-grid').innerHTML = cells.map(function (c) {
      var st = dayStats[c.iso];
      var activeCount = st ? Object.keys(st.active).length : 0;
      var ratio = activeCount / totalCount;
      var lvl = activeCount === 0 ? 'none' : (ratio >= 0.6 || (calStudentFilter !== 'all' && st.rounds >= 2) ? 'high' : 'partial');
      var statTxt = '';
      if (st) {
        statTxt = calStudentFilter === 'all'
          ? (activeCount + '/' + scopedStudents.length)
          : (st.rounds + ' ' + tr('cal_rounds_short') + ' • ' + Math.round(st.accSum / st.rounds) + '%');
      } else if (calStudentFilter !== 'all' && !c.isFuture && c.inMonth) {
        statTxt = tr('cal_missed_day');
      }
      var evs = calEvents.filter(function (e) {
        return e.date === c.iso && (calStudentFilter === 'all' || !e.studentUid || e.studentUid === calStudentFilter);
      });
      var pills = evs.slice(0, 2).map(function (e) {
        return '<div class="cal-ev-pill ' + (e.type === 'star' ? 'star' : 'task') + '">' + (e.type === 'star' ? '🌟 ' : '🎯 ') + esc(e.title) + '</div>';
      }).join('');
      return '<button type="button" class="cal-cell lvl-' + lvl + (c.inMonth ? '' : ' other-month') + (c.isToday ? ' today' : '') + '" data-t-day="' + c.iso + '">' +
        '<div class="cal-day-top"><span class="cal-day-num">' + c.day + '</span><span class="cal-day-dot ' + lvl + '"></span></div>' +
        (statTxt ? '<div class="cal-day-stat">' + esc(statTxt) + '</div>' : '') +
        pills + '</button>';
    }).join('');

    $('t-cal-grid').querySelectorAll('[data-t-day]').forEach(function (btn) {
      btn.addEventListener('click', function () { openTeacherDayModal(btn.getAttribute('data-t-day')); });
    });
  }

  function openTeacherDayModal(iso) {
    selectedCalDay = iso;
    var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
    var cls = getActiveClass();
    $('t-cal-day-title').textContent = '📅 ' + iso;
    var scopedStudents = calStudentFilter === 'all' ? a.students : a.students.filter(function (s) { return s.uid === calStudentFilter; });
    var st = buildClassDayStats(scopedStudents)[iso];
    $('t-cal-day-stats').textContent = tr('cal_day_stats_lbl') + ' ' + (st
      ? (st.rounds + ' ' + tr('cal_rounds_short') + ' • ' + Math.round(st.accSum / st.rounds) + '%')
      : tr('cal_none'));

    var evSel = $('t-cal-ev-student');
    if (evSel) {
      evSel.innerHTML = '<option value="">' + esc(tr('cal_ev_target_all')) + '</option>' +
        a.students.map(function (s) { return '<option value="' + esc(s.uid) + '">' + esc(s.name) + '</option>'; }).join('');
    }
    var evs = calEvents.filter(function (e) { return e.date === iso; });
    $('t-cal-day-events').innerHTML = evs.length
      ? evs.map(function (e) {
          return '<div class="t-mission-item"><span>' + (e.type === 'star' ? '🌟 ' : '🎯 ') + esc(e.title) + (e.studentName ? (' — ' + esc(e.studentName)) : '') + '</span>' +
            '<button type="button" class="t-btn sm danger" data-del-cev="' + esc(e.id) + '">🗑️</button></div>';
        }).join('')
      : '<small style="color:var(--t-muted);">' + esc(tr('cal_ev_none_day')) + '</small>';

    $('t-cal-day-events').querySelectorAll('[data-del-cev]').forEach(function (b) {
      b.addEventListener('click', function () {
        var eid = b.getAttribute('data-del-cev');
        openTConfirm({
          icon: '📅',
          title: tr('cfm_del_title'),
          message: tr('cal_ev_delete'),
          confirmLabel: tr('cfm_del_confirm'),
          onConfirm: function () {
            if (isCloudTeacherActive() && cls) {
              var db = getDb();
              if (db) db.collection('classes').doc(cls.id).collection('calendar').doc(eid).delete().catch(function () {});
            } else if (cls) {
              calEvents = calEvents.filter(function (x) { return x.id !== eid; });
              saveLocalCalEvents(cls.id, calEvents);
              renderTeacherCalendar();
            }
            toast(tr('cal_ev_deleted'), 'success');
            openTeacherDayModal(iso);
          }
        });
      });
    });
    $('t-cal-ev-title').value = '';
    $('t-modal-cal-day').classList.remove('hidden');
  }

  function renderAll() {
    syncClassHeader();
    cachedAnalytics = Analytics.computeClassAnalytics(getActiveRawStudents());
    renderOverview(cachedAnalytics);
    renderHeatmapAndTiers(cachedAnalytics);
    renderRoster(cachedAnalytics);
    renderMissionsAndClasses();
    renderTeacherCalendar();
  }

  function subscribeActiveClassRoster() {
    if (rosterUnsub) { try { rosterUnsub(); } catch (e) {} rosterUnsub = null; }
    var db = getDb();
    var cls = getActiveClass();
    if (!db || !cls || !session || session.mode !== 'solo-cloud' || !session.uid) return;
    rosterUnsub = db.collection('classes').doc(cls.id).collection('roster')
      .onSnapshot(function (snap) {
        if (!snap || demoMode) return;
        var list = [];
        snap.forEach(function (d) {
          var item = d.data() || {};
          item.uid = d.id;
          list.push(item);
        });
        cls.students = list;
        saveLocalClasses();
        renderAll();
      }, function (err) {
        console.warn('[TEACHER SYNC] roster snapshot error:', err);
      });
  }

  function switchTab(tabId) {
    activeTab = tabId;
    try { localStorage.setItem(scopedTeacherKey('teacher_active_tab'), tabId); } catch (e) {}
    if (StateRestore) StateRestore.save('teacher', { tab: tabId, entity: activeClassId });
    document.querySelectorAll('.t-tab-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-t-tab') === tabId); });
    document.querySelectorAll('.t-view').forEach(function (v) { v.classList.toggle('active', v.id === 't-view-' + tabId); });
    if (tabId === 'overview' && cachedAnalytics) renderOverview(cachedAnalytics);
    if (tabId === 'calendar') renderTeacherCalendar();
  }

  function wireEvents() {
    document.querySelectorAll('.t-tab-btn').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-t-tab')); });
    });
    if ($('btn-t-quick-add-stu')) $('btn-t-quick-add-stu').addEventListener('click', function () {
      if ($('t-modal-add-stu')) $('t-modal-add-stu').classList.remove('hidden');
      setTimeout(function () { if ($('t-add-stu-name')) $('t-add-stu-name').focus(); }, 60);
    });
    if ($('btn-t-quick-assign')) $('btn-t-quick-assign').addEventListener('click', function () {
      switchTab('missions');
      setTimeout(function () {
        var inp = document.querySelector('#t-view-missions input[type="text"], #t-mission-title');
        if (inp) inp.focus();
      }, 120);
    });
    if ($('btn-t-inline-rename-cls')) $('btn-t-inline-rename-cls').addEventListener('click', function () {
      var cls = getActiveClass();
      var sel = $('t-class-select');
      if (!cls || !sel) return;
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 't-inline-input';
      inp.maxLength = 40;
      inp.value = cls.name || '';
      sel.classList.add('hidden');
      sel.parentElement.insertBefore(inp, sel);
      inp.focus();
      inp.select();
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        var nextNm = inp.value.trim();
        inp.remove();
        sel.classList.remove('hidden');
        if (nextNm && nextNm !== cls.name) {
          cls.name = nextNm;
          saveLocalClasses();
          syncClassToCloud(cls);
          renderAll();
          toast('✅ ' + nextNm, 'success');
        }
      }
      inp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); finish(); }
        else if (ev.key === 'Escape') { done = true; inp.remove(); sel.classList.remove('hidden'); }
      });
      inp.addEventListener('blur', finish);
    });
    $('btn-kpi-support').addEventListener('click', function () {
      rosterFilter = 'support';
      document.querySelectorAll('#t-roster-filters .t-flt-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-rf') === 'support'); });
      switchTab('roster');
      renderRoster(cachedAnalytics);
    });
    $('t-class-select').addEventListener('change', function (e) {
      activeClassId = e.target.value;
      if (StateRestore) StateRestore.save('teacher', { tab: activeTab, entity: activeClassId });
      subscribeActiveClassRoster();
      subscribeClassCalendar();
      subscribeClassAssignmentsTeacher();
      renderAll();
    });
    $('btn-t-copy-code').addEventListener('click', function () {
      var cls = getActiveClass();
      if (cls) copyText(cls.joinCode, tr('t_code_copied', { code: cls.joinCode }));
    });
    $('btn-t-demo').addEventListener('click', function () {
      if (demoMode) {
        openTConfirm({
          icon: '🧪',
          title: tr('t_cfm_clear_demo_title'),
          message: tr('t_cfm_clear_demo_msg'),
          itemName: tr('t_demo_btn'),
          confirmLabel: tr('cfm_del_confirm'),
          onConfirm: function () {
            saveShowDemoPref(false);
            renderAll();
          }
        });
      } else {
        saveShowDemoPref(true);
        renderAll();
      }
    });
    if ($('btn-t-cfm-cancel')) $('btn-t-cfm-cancel').addEventListener('click', closeTConfirm);
    if ($('t-modal-confirm-delete')) $('t-modal-confirm-delete').addEventListener('click', function (e) { if (e.target === $('t-modal-confirm-delete')) closeTConfirm(); });
    if ($('btn-t-cfm-ok')) {
      $('btn-t-cfm-ok').addEventListener('click', function () {
        var cb = pendingTConfirmCb;
        closeTConfirm();
        if (typeof cb === 'function') cb();
      });
    }
    $('btn-t-refresh').addEventListener('click', refreshFromCloud);
    // Unified Header Controls (Menu Drawer, Language, Theme Popover, Fullscreen, Sound, 2D/3D)
    function toggleTDrawer(open) {
      var dr = $('teacher-menu-drawer'), bd = $('teacher-menu-backdrop');
      if (!dr || !bd) return;
      var willOpen = typeof open === 'boolean' ? open : dr.classList.contains('hidden');
      dr.classList.toggle('hidden', !willOpen);
      bd.classList.toggle('hidden', !willOpen);
      if ($('btn-main-menu')) $('btn-main-menu').setAttribute('aria-expanded', String(willOpen));
    }
    if ($('btn-main-menu')) $('btn-main-menu').addEventListener('click', function () { toggleTDrawer(); });
    if ($('btn-close-menu')) $('btn-close-menu').addEventListener('click', function () { toggleTDrawer(false); });
    if ($('teacher-menu-backdrop')) $('teacher-menu-backdrop').addEventListener('click', function () { toggleTDrawer(false); });
    if ($('btn-drawer-t-logout')) $('btn-drawer-t-logout').addEventListener('click', function () { if (Auth) Auth.logoutToEntry(); else global.location.href = 'index.html'; });
    document.querySelectorAll('[data-t-tab-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-t-tab-jump')); toggleTDrawer(false); });
    });

    function setTRender(mode) {
      try { localStorage.setItem('dhihnius_render_mode', mode); } catch (e) {}
      if ($('t-render-toggle')) $('t-render-toggle').setAttribute('data-mode', mode);
      if ($('btn-render-2d')) $('btn-render-2d').classList.toggle('active', mode === '2d');
      if ($('btn-render-3d')) $('btn-render-3d').classList.toggle('active', mode === '3d');
    }
    if ($('btn-render-2d')) $('btn-render-2d').addEventListener('click', function () { setTRender('2d'); });
    if ($('btn-render-3d')) $('btn-render-3d').addEventListener('click', function () { setTRender('3d'); });

    if ($('btn-theme-menu')) {
      $('btn-theme-menu').addEventListener('click', function (e) {
        e.stopPropagation();
        if (I18n && I18n.closeAllLangMenus) I18n.closeAllLangMenus();
        var pop = $('theme-popover');
        var willOpen = pop.classList.contains('hidden');
        pop.classList.toggle('hidden', !willOpen);
        $('btn-theme-menu').setAttribute('aria-expanded', String(willOpen));
      });
    }
    document.querySelectorAll('[data-ui-theme-pick]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var th = btn.getAttribute('data-ui-theme-pick');
        if (Auth) Auth.saveTheme(th);
        document.documentElement.setAttribute('data-ui-theme', th);
        if ($('theme-popover')) $('theme-popover').classList.add('hidden');
        syncClassHeader();
      });
    });
    document.addEventListener('click', function (e) {
      var pop = $('theme-popover');
      if (pop && !pop.classList.contains('hidden') && e.target && e.target.closest && !e.target.closest('.theme-switcher-wrap')) {
        pop.classList.add('hidden');
      }
    });

    if ($('btn-fullscreen')) {
      $('btn-fullscreen').addEventListener('click', function () {
        if (!document.fullscreenElement) { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {}); }
        else { document.exitFullscreen && document.exitFullscreen().catch(function () {}); }
      });
      document.addEventListener('fullscreenchange', function () {
        if ($('fullscreen-icon')) $('fullscreen-icon').textContent = document.fullscreenElement ? '🗗' : '⛶';
      });
    }
    if ($('btn-mute')) {
      $('btn-mute').addEventListener('click', function () {
        if (global.MulAcademy && global.MulAcademy.Sound) {
          global.MulAcademy.Sound.toggleMute();
          $('mute-icon').textContent = global.MulAcademy.Sound.isMuted() ? '🔇' : '🔊';
        }
      });
    }
    if ($('lang-switcher-btn') && I18n) {
      $('lang-switcher-btn').addEventListener('click', function (e) {
        if ($('theme-popover')) $('theme-popover').classList.add('hidden');
        I18n.toggleLangMenu('lang-switcher-menu', e);
      });
    }

    // Heatmap toggles
    document.querySelectorAll('#t-hm-mode-group .t-flt-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        hmMode = b.getAttribute('data-hm-mode');
        document.querySelectorAll('#t-hm-mode-group .t-flt-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderHeatmapAndTiers(cachedAnalytics);
      });
    });
    document.querySelectorAll('#t-hm-metric-group .t-flt-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        hmMetric = b.getAttribute('data-hm-metric');
        document.querySelectorAll('#t-hm-metric-group .t-flt-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderHeatmapAndTiers(cachedAnalytics);
      });
    });

    // Delegated clicks for student drawer, certs, heatmap weak columns, tiers, class & mission CRUD
    document.addEventListener('click', function (e) {
      var editCls = e.target.closest('[data-edit-cls]');
      if (editCls) { openEditClassModal(editCls.getAttribute('data-edit-cls')); return; }
      var copyCls = e.target.closest('[data-copy-cls]');
      if (copyCls) {
        var cd = copyCls.getAttribute('data-copy-cls');
        copyText(cd, tr('t_code_copied', { code: cd }));
        return;
      }
      var delCls = e.target.closest('[data-del-cls]');
      if (delCls) { deleteClassById(delCls.getAttribute('data-del-cls')); return; }
      var delMis = e.target.closest('[data-del-mission]');
      if (delMis) {
        var mid = delMis.getAttribute('data-del-mission');
        var clsM = getActiveClass();
        var mObj = clsM && (clsM.missions || []).find(function (m) { return String(m.id || '') === mid; });
        openTConfirm({
          icon: '🎯',
          title: tr('t_cfm_del_mission_title'),
          message: tr('t_cfm_del_mission_msg'),
          itemName: mObj ? mObj.title : '',
          confirmLabel: tr('cfm_del_confirm'),
          onConfirm: function () {
            if (!clsM) return;
            clsM.missions = (clsM.missions || []).filter(function (m) { return String(m.id || '') !== mid; });
            saveLocalClasses();
            syncClassToCloud(clsM);
            renderMissionsAndClasses();
          }
        });
        return;
      }
      var openEl = e.target.closest('[data-open-stu]');
      if (openEl) { openStudentDrawer(openEl.getAttribute('data-open-stu')); return; }
      var inRenEl = e.target.closest('[data-inline-rename-stu]');
      if (inRenEl) {
        e.stopPropagation();
        var rUid = inRenEl.getAttribute('data-inline-rename-stu');
        var clsR = getActiveClass();
        var targetStu = clsR && (clsR.students || []).find(function (s) { return s.uid === rUid; });
        if (!targetStu) return;
        var inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 't-inline-input';
        inp.maxLength = 40;
        inp.value = targetStu.name || '';
        var parentTd = inRenEl.parentElement;
        if (!parentTd) return;
        parentTd.innerHTML = '';
        parentTd.appendChild(inp);
        inp.focus();
        inp.select();
        var doneRen = false;
        function commitInlineStuName() {
          if (doneRen) return;
          doneRen = true;
          var nextName = inp.value.trim();
          if (nextName && nextName !== targetStu.name) {
            targetStu.name = nextName;
            targetStu.updatedAt = Date.now();
            saveLocalClasses();
            syncStudentToCloud(clsR.id, targetStu);
            toast(tr('t_stu_renamed_ok') !== 't_stu_renamed_ok' ? tr('t_stu_renamed_ok') : '✅', 'success');
          }
          renderAll();
        }
        inp.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') { ev.preventDefault(); commitInlineStuName(); }
          else if (ev.key === 'Escape') { doneRen = true; renderAll(); }
        });
        inp.addEventListener('blur', commitInlineStuName);
        return;
      }
      var linkEl = e.target.closest('[data-link-cloud]');
      if (linkEl) { openLinkCloudModal(linkEl.getAttribute('data-link-cloud')); return; }
      var msgEl = e.target.closest('[data-msg-parent]');
      if (msgEl) { openTeacherChatForStudent(msgEl.getAttribute('data-msg-parent')); return; }
      var invEl = e.target.closest('[data-inv-parent]');
      if (invEl) {
        var invSt = (cachedAnalytics && cachedAnalytics.students.find(function (s) { return s.uid === invEl.getAttribute('data-inv-parent'); })) || null;
        copyText(buildInviteText(invSt ? invSt.name : ''), tr('t_parent_invite_copied'));
        return;
      }
      var certEl = e.target.closest('[data-cert-stu]');
      if (certEl) {
        var st = cachedAnalytics.students.find(function (s) { return s.uid === certEl.getAttribute('data-cert-stu'); });
        if (st) printStudentCertificate(st);
        return;
      }
      var colWs = e.target.closest('[data-col-ws]');
      if (colWs) {
        var k = colWs.getAttribute('data-col-ws');
        printWorksheet(hmMode === 'ops' ? [k] : ['mul'], hmMode === 'ops' ? 'all' : k, 20, 2, true, true);
        return;
      }
      var colMiss = e.target.closest('[data-col-miss]');
      if (colMiss) {
        var mk = colMiss.getAttribute('data-col-miss');
        assignMissionObj({ id: 'm_' + Date.now(), title: tr('t_hm_title') + ' (' + mk + ')', target: 'all', ops: [hmMode === 'ops' ? mk : 'mul'], table: hmMode === 'ops' ? 'all' : mk, duration: 60 });
        return;
      }
      var tMiss = e.target.closest('[data-tier-mission]');
      if (tMiss) {
        var tid = tMiss.getAttribute('data-tier-mission');
        assignMissionObj({ id: 'm_' + Date.now(), title: tr('t_' + tid + '_title'), target: tid, ops: tid === 'tier3' ? ['add','sub','mul','div'] : ['mul'], table: tid === 'tier1' ? '7' : 'all', duration: tid === 'tier2' ? 180 : 60 });
        return;
      }
      var tWs = e.target.closest('[data-tier-ws]');
      if (tWs) { printWorksheet(['mul', 'div'], '7', 20, 2, true, true); return; }
      var tComp = e.target.closest('[data-tier-comp]');
      if (tComp) {
        var cTid = tComp.getAttribute('data-tier-comp');
        var groupStudents = (cachedAnalytics && cachedAnalytics.tierGroups[cTid]) || [];
        var weakOp = cTid === 'tier3' ? 'mixed' : 'mul';
        var weakTbl = 'all';
        if (groupStudents.length && cTid !== 'tier3') {
          var firstWeak = groupStudents.find(function (s) { return s.weakestTable; });
          if (firstWeak && firstWeak.weakestTable) weakTbl = String(firstWeak.weakestTable.table);
          var firstWeakOp = groupStudents.find(function (s) { return s.weakestOp; });
          if (firstWeakOp && firstWeakOp.weakestOp) weakOp = firstWeakOp.weakestOp.op;
        }
        launchCompetitionWithPayload(groupStudents, weakOp, weakTbl);
        return;
      }
    });

    // Roster controls
    $('t-roster-search').addEventListener('input', function (e) { rosterSearch = e.target.value; renderRoster(cachedAnalytics); });
    $('t-roster-sort').addEventListener('change', function (e) { rosterSort = e.target.value; renderRoster(cachedAnalytics); });
    document.querySelectorAll('#t-roster-filters .t-flt-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        rosterFilter = b.getAttribute('data-rf');
        document.querySelectorAll('#t-roster-filters .t-flt-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderRoster(cachedAnalytics);
      });
    });

    // Student Drawer actions
    if ($('btn-drw-link-cloud')) $('btn-drw-link-cloud').addEventListener('click', function () {
      if (drawerStudentUid) openLinkCloudModal(drawerStudentUid);
    });
    if ($('btn-close-link-cloud')) $('btn-close-link-cloud').addEventListener('click', closeLinkCloudModal);
    if ($('btn-lc-lookup')) $('btn-lc-lookup').addEventListener('click', lookupCloudStudentForMerge);
    if ($('lc-search-input')) $('lc-search-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); lookupCloudStudentForMerge(); }
    });
    if ($('btn-lc-confirm-merge')) $('btn-lc-confirm-merge').addEventListener('click', executeLocalToCloudMerge);
    if ($('link-cloud-student-modal')) {
      $('link-cloud-student-modal').addEventListener('click', function (e) {
        if (e.target === $('link-cloud-student-modal')) closeLinkCloudModal();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('link-cloud-student-modal') && !$('link-cloud-student-modal').classList.contains('hidden')) {
        closeLinkCloudModal();
      }
    });
    $('btn-drw-close').addEventListener('click', closeStudentDrawer);
    $('t-drawer-backdrop').addEventListener('click', closeStudentDrawer);
    $('btn-drw-report').addEventListener('click', function () {
      var st = cachedAnalytics.students.find(function (s) { return s.uid === drawerStudentUid; });
      if (st) printStudentReport(st);
    });
    $('btn-drw-cert').addEventListener('click', function () {
      var st = cachedAnalytics.students.find(function (s) { return s.uid === drawerStudentUid; });
      if (st) printStudentCertificate(st);
    });
    $('btn-drw-whatsapp').addEventListener('click', function () {
      var st = cachedAnalytics.students.find(function (s) { return s.uid === drawerStudentUid; });
      if (!st) return;
      var weakTxt = st.weakestTable ? ('×' + st.weakestTable.table) : '×7';
      var msg = '🌟 ' + tr('brand_name') + '\n' +
        '👨‍🎓 ' + st.name + '\n' +
        '🎯 ' + tr('t_col_acc') + ': ' + st.accuracy + '% | ⚡ ' + st.avgSpeedSec + 's | 🔥 ' + st.streak + '\n' +
        '📌 ' + tr('t_col_weak') + ': ' + weakTxt +
        (st.teacherNote ? ('\n📝 ' + st.teacherNote) : '');
      copyText(msg, tr('t_wa_copied'));
    });
    $('btn-drw-save-note').addEventListener('click', function () {
      var cls = getActiveClass();
      var note = $('drw-note-input').value.trim();
      var focus = $('drw-remedial-focus') ? $('drw-remedial-focus').value : '';
      if (cachedAnalytics) {
        var st = cachedAnalytics.students.find(function (s) { return s.uid === drawerStudentUid; });
        if (st) { st.teacherNote = note; st.remedialFocus = focus; }
      }
      if (cls && !demoMode) {
        var target = (cls.students || []).find(function (s) { return s.uid === drawerStudentUid; });
          if (target) {
            target.teacherNote = note;
            target.remedialFocus = focus;
            syncStudentToCloud(cls.id, target);
          }
        saveLocalClasses();
      }
      toast(tr('t_drw_note_saved'), 'success');
    });
    if ($('btn-drw-save-name')) {
      $('btn-drw-save-name').addEventListener('click', function () {
        var newName = ($('drw-edit-name') ? $('drw-edit-name').value : '').trim();
        if (!newName) return;
        var cls = getActiveClass();
        if (demoMode) { toast(tr('t_demo_readonly_warn'), 'error'); return; }
        if (cls) {
          var target = (cls.students || []).find(function (s) { return s.uid === drawerStudentUid; });
          if (target) {
            target.name = newName;
            target.displayName = newName;
            saveLocalClasses();
            syncStudentToCloud(cls.id, target);
          }
        }
        renderAll();
        if ($('drw-name')) $('drw-name').textContent = newName;
        toast(tr('t_stu_updated_ok'), 'success');
      });
    }
    if ($('btn-drw-move-stu')) {
      $('btn-drw-move-stu').addEventListener('click', function () {
        if (demoMode) { toast(tr('t_demo_readonly_warn'), 'error'); return; }
        var targetClassId = $('drw-move-class') ? $('drw-move-class').value : '';
        if (!targetClassId || targetClassId === activeClassId) return;
        var srcCls = getActiveClass();
        var dstCls = classes.find(function (c) { return c.id === targetClassId; });
        if (!srcCls || !dstCls) return;
        var stuObj = (srcCls.students || []).find(function (s) { return s.uid === drawerStudentUid; });
        if (!stuObj) return;
        srcCls.students = (srcCls.students || []).filter(function (s) { return s.uid !== drawerStudentUid; });
        dstCls.students = dstCls.students || [];
        dstCls.students.push(stuObj);
        saveLocalClasses();
        syncStudentToCloud(dstCls.id, stuObj);
        deleteStudentFromCloud(srcCls.id, drawerStudentUid);
        closeStudentDrawer();
        renderAll();
        toast(tr('t_stu_moved_ok', { name: dstCls.name }), 'success');
      });
    }
    if ($('btn-drw-delete-stu')) {
      $('btn-drw-delete-stu').addEventListener('click', function () {
        if (drawerStudentUid) removeStudentByUid(drawerStudentUid);
      });
    }
    $('btn-drw-mission').addEventListener('click', function () {
      var st = cachedAnalytics.students.find(function (s) { return s.uid === drawerStudentUid; });
      if (!st) return;
      var tbl = st.weakestTable ? String(st.weakestTable.table) : 'all';
      assignMissionObj({ id: 'm_' + Date.now(), title: st.name + ' — ' + tr('t_drw_mission'), target: st.uid, ops: ['mul'], table: tbl, duration: 60 });
    });

    // Multi-select op pills for Mission & Worksheet
    ['#t-mc-ops', '#t-ws-ops'].forEach(function (sel) {
      document.querySelectorAll(sel + ' .t-flt-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          var activeCount = document.querySelectorAll(sel + ' .t-flt-btn.active').length;
          if (b.classList.contains('active') && activeCount <= 1) return;
          b.classList.toggle('active');
        });
      });
    });

    $('t-mission-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var ops = Array.from(document.querySelectorAll('#t-mc-ops .t-flt-btn.active')).map(function (b) { return b.getAttribute('data-mcop'); });
      assignMissionObj({
        id: 'm_' + Date.now(),
        title: $('t-mc-title-input').value.trim(),
        target: $('t-mc-target').value,
        ops: ops.length ? ops : ['mul'],
        table: $('t-mc-table').value,
        duration: Number($('t-mc-duration').value) || 60,
        due: $('t-mc-due').value || ''
      });
      $('t-mc-title-input').value = '';
    });

    // Header Launch Competition, Edit Teacher Name & Teacher Logout
    if ($('btn-t-launch-cls-comp')) {
      $('btn-t-launch-cls-comp').addEventListener('click', function () {
        launchCompetitionWithPayload(cachedAnalytics ? cachedAnalytics.students : [], 'mul', 'all');
      });
    }
    if ($('btn-t-logout')) {
      $('btn-t-logout').addEventListener('click', function () {
        if (Auth && Auth.logoutToEntry) Auth.logoutToEntry();
        else global.location.href = 'index.html';
      });
    }
    function openTeacherSettingsModal() {
      if ($('t-edit-name-input')) $('t-edit-name-input').value = (session && session.displayName) || '';
      if ($('t-settings-acct-info')) {
        var modeTxt = (session && session.mode === 'solo-cloud') ? '☁️ ' + (session.email || 'Cloud') : '💾 ' + tr('sync_local_only');
        $('t-settings-acct-info').textContent = tr('role_teacher') + ' • ' + modeTxt;
      }
      var gOnly = Auth && Auth.isGoogleOnlyUser && Auth.isGoogleOnlyUser();
      if ($('t-google-pwd-note')) $('t-google-pwd-note').classList.toggle('hidden', !gOnly);
      if ($('t-chg-pwd-form')) $('t-chg-pwd-form').classList.toggle('hidden', gOnly);
      if ($('t-del-reauth-box')) $('t-del-reauth-box').classList.add('hidden');
      if ($('t-del-reauth-wrap')) $('t-del-reauth-wrap').classList.toggle('hidden', gOnly);
      $('t-modal-edit-name').classList.remove('hidden');
    }
    document.querySelectorAll('[data-toggle-eye]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var inp = $(btn.getAttribute('data-toggle-eye'));
        if (!inp) return;
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.textContent = show ? '🙈' : '👁️';
      });
    });
    if ($('t-chg-pwd-form') && Auth) {
      $('t-chg-pwd-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var cur = $('t-cpwd-cur').value, nw = $('t-cpwd-new').value, cfm = $('t-cpwd-cfm').value;
        if (nw !== cfm) { toast(tr('pwd_mismatch'), 'error'); return; }
        Auth.changeCloudPassword(cur, nw).then(function (res) {
          toast(res.message, res.ok ? 'success' : 'error');
          if (res.ok) $('t-chg-pwd-form').reset();
        });
      });
    }
    if ($('btn-t-del-account')) {
      $('btn-t-del-account').addEventListener('click', function () {
        if ($('t-del-reauth-box')) $('t-del-reauth-box').classList.toggle('hidden');
      });
    }
    if ($('btn-t-del-confirm') && Auth) {
      $('btn-t-del-confirm').addEventListener('click', function () {
        if (rosterUnsub) { try { rosterUnsub(); } catch (e) {} rosterUnsub = null; }
        var pw = $('t-del-reauth-pwd') ? $('t-del-reauth-pwd').value : '';
        Auth.deleteCurrentUserAccount(pw, null).then(function (res) {
          if (res && res.ok) global.location.href = res.redirectUrl || 'index.html?deleted=1';
          else toast((res && res.message) || tr('fb_err_requires_recent_login'), 'error');
        });
      });
    }
    global.addEventListener('beforeunload', function () {
      if (rosterUnsub) { try { rosterUnsub(); } catch (e) {} rosterUnsub = null; }
    });
    if ($('btn-t-avatar-settings')) {
      $('btn-t-avatar-settings').addEventListener('click', openTeacherSettingsModal);
    } else if ($('btn-t-edit-name')) {
      $('btn-t-edit-name').addEventListener('click', openTeacherSettingsModal);
    }
    if ($('btn-t-settings-logout')) {
      $('btn-t-settings-logout').addEventListener('click', function () {
        if (Auth && Auth.logoutToEntry) Auth.logoutToEntry();
        else global.location.href = 'index.html';
      });
    }
    if ($('btn-t-close-name-modal')) $('btn-t-close-name-modal').addEventListener('click', function () { $('t-modal-edit-name').classList.add('hidden'); });
    if ($('t-edit-name-form')) {
      $('t-edit-name-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var nm = $('t-edit-name-input').value.trim();
        if (!nm) return;
        if (Auth && Auth.updateDisplayName) {
          Auth.updateDisplayName(null, nm);
          session = Auth.getSession();
        } else if (session) {
          session.displayName = nm;
        }
        $('t-modal-edit-name').classList.add('hidden');
        syncClassHeader();
        toast(tr('t_name_saved'), 'success');
      });
    }
    if ($('btn-t-close-comp-modal')) $('btn-t-close-comp-modal').addEventListener('click', function () { $('t-modal-comp-detail').classList.add('hidden'); });

    // Smartboard Classroom Competition Launcher (Multi-Select Ops!)
    document.querySelectorAll('#t-sb-ops .t-flt-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var op = b.getAttribute('data-sbop');
        if (op === 'mixed') {
          sbIsMixed = true;
          sbSelectedOps = ['mul', 'add', 'sub', 'div'];
        } else {
          if (sbIsMixed) {
            sbIsMixed = false;
            sbSelectedOps = [op];
          } else {
            var idx = sbSelectedOps.indexOf(op);
            if (idx !== -1) {
              if (sbSelectedOps.length > 1) sbSelectedOps.splice(idx, 1);
            } else {
              sbSelectedOps.push(op);
            }
          }
        }
        syncSbOpPills();
      });
    });
    syncSbOpPills();
    $('btn-t-launch-sb').addEventListener('click', function () {
      var src = $('t-sb-source').value;
      var tbl = $('t-sb-table') ? $('t-sb-table').value : 'all';
      var pool = src === 'all' ? cachedAnalytics.students : (cachedAnalytics.tierGroups[src] || []);
      var opsPayload = sbIsMixed ? ['mul', 'add', 'sub', 'div'] : (sbSelectedOps.length ? sbSelectedOps.slice() : ['mul']);
      launchCompetitionWithPayload(pool, opsPayload, tbl);
    });

    // Fair Random Student Picker
    $('btn-t-pick').addEventListener('click', function () {
      var all = cachedAnalytics ? cachedAnalytics.students : [];
      if (!all.length) return;
      var exclude = $('t-pk-exclude').checked;
      var pool = exclude ? all.filter(function (s) { return !pickedSet[s.uid]; }) : all;
      if (!pool.length) { pickedSet = {}; pool = all; toast(tr('t_pk_done_all'), 'success'); }
      var ticks = 0;
      var iv = setInterval(function () {
        $('t-picker-name').textContent = pool[Math.floor(Math.random() * pool.length)].name;
        ticks++;
        if (ticks >= 12) {
          clearInterval(iv);
          var winner = pool[Math.floor(Math.random() * pool.length)];
          $('t-picker-name').textContent = '🎉 ' + winner.name;
          if (exclude) pickedSet[winner.uid] = true;
        }
      }, 65);
    });
    $('btn-t-pick-reset').addEventListener('click', function () { pickedSet = {}; $('t-picker-name').textContent = '—'; });

    // Printable Worksheet Generator
    $('btn-t-gen-ws').addEventListener('click', function () {
      var ops = Array.from(document.querySelectorAll('#t-ws-ops .t-flt-btn.active')).map(function (b) { return b.getAttribute('data-wsop'); });
      printWorksheet(ops, $('t-ws-table').value, $('t-ws-count').value, $('t-ws-cols').value, $('t-ws-header').checked, $('t-ws-key').checked);
    });

    // Create Class & Local Student modals
    $('btn-t-new-class').addEventListener('click', function () { $('t-modal-class').classList.remove('hidden'); });
    $('btn-t-close-class-modal').addEventListener('click', function () { $('t-modal-class').classList.add('hidden'); });
    $('t-create-class-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var nc = {
        id: 'cls_' + Date.now(),
        name: $('t-new-class-name').value.trim(),
        gradeLevel: $('t-new-class-grade').value.trim(),
        description: $('t-new-class-desc') ? $('t-new-class-desc').value.trim() : '',
        joinCode: genCode(),
        students: [],
        missions: [],
        createdAt: Date.now()
      };
      classes.push(nc); activeClassId = nc.id;
      if (demoMode) saveShowDemoPref(false);
      saveLocalClasses(); syncClassToCloud(nc);
      $('t-modal-class').classList.add('hidden');
      $('t-new-class-name').value = '';
      $('t-new-class-grade').value = '';
      if ($('t-new-class-desc')) $('t-new-class-desc').value = '';
      renderAll();
    });

    // Edit Class Modal handlers
    if ($('btn-t-edit-class')) $('btn-t-edit-class').addEventListener('click', function () { openEditClassModal(activeClassId); });
    if ($('btn-t-close-edit-class-modal')) $('btn-t-close-edit-class-modal').addEventListener('click', function () { $('t-modal-edit-class').classList.add('hidden'); editingClassId = null; });
    if ($('btn-t-modal-regen-code')) {
      $('btn-t-modal-regen-code').addEventListener('click', function () {
        var cls = classes.find(function (c) { return c.id === editingClassId; });
        if (!cls) return;
        var oldCode = cls.joinCode;
        cls.joinCode = genCode();
        if ($('t-edit-class-code')) $('t-edit-class-code').textContent = cls.joinCode;
        var db = getDb();
        if (db && session && session.mode === 'solo-cloud' && oldCode) {
          db.collection('classCodes').doc(oldCode).delete().catch(function () {});
        }
        saveLocalClasses(); syncClassToCloud(cls); renderAll();
        toast(tr('t_code_copied', { code: cls.joinCode }), 'success');
      });
    }
    if ($('t-edit-class-form')) {
      $('t-edit-class-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var cls = classes.find(function (c) { return c.id === editingClassId; });
        if (!cls) return;
        cls.name = $('t-edit-class-name').value.trim() || cls.name;
        cls.gradeLevel = $('t-edit-class-grade').value.trim();
        cls.description = $('t-edit-class-desc') ? $('t-edit-class-desc').value.trim() : '';
        saveLocalClasses(); syncClassToCloud(cls);
        $('t-modal-edit-class').classList.add('hidden');
        editingClassId = null;
        renderAll();
        toast(tr('t_cls_updated_ok'), 'success');
      });
    }

    $('btn-t-add-local-stu').addEventListener('click', function () { $('t-modal-add-stu').classList.remove('hidden'); });
    $('btn-t-close-stu-modal').addEventListener('click', function () { $('t-modal-add-stu').classList.add('hidden'); });
    $('t-add-stu-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var cls = getActiveClass(); if (!cls) return;
      cls.students = cls.students || [];
      var newStu = Analytics.normalizeStudent({ name: $('t-add-stu-name').value.trim(), accountType: 'local', avatarColor: '#2563eb', accuracy: 0, avgSpeedSec: 0, updatedAtMs: Date.now() });
      cls.students.push(newStu);
      if (demoMode) saveShowDemoPref(false);
      saveLocalClasses();
      syncStudentToCloud(cls.id, newStu);
      $('t-modal-add-stu').classList.add('hidden'); $('t-add-stu-name').value = '';
      renderAll();
    });

    // Class management buttons
    $('btn-t-copy-invite').addEventListener('click', function () {
      var cls = getActiveClass(); if (!cls) return;
      copyText(tr('t_cls_invite_tpl', { name: cls.name, code: cls.joinCode }), tr('t_cls_invite_copied', { code: cls.joinCode }));
    });
    $('btn-t-regen-code').addEventListener('click', function () {
      var cls = getActiveClass(); if (!cls) return;
      cls.joinCode = genCode(); saveLocalClasses(); syncClassToCloud(cls); renderAll();
      toast(tr('t_code_copied', { code: cls.joinCode }), 'success');
    });
    $('btn-t-del-class').addEventListener('click', function () {
      deleteClassById(activeClassId);
    });

    // .dns Vault Import/Export
    var dz = $('t-dns-drop-zone');
    var fi = $('t-dns-file-input');
    function handleDnsFile(file) {
      if (!file || !Vault) return;
      var reader = new FileReader();
      reader.onload = function () {
        var raw = String(reader.result || '');
        Vault.decryptFromDns(raw, '').then(function (dec) {
          var cls = getActiveClass(); if (!cls) return;
          cls.students = cls.students || [];
          var incoming = dec.type === 'bundle' && dec.data && Array.isArray(dec.data.profiles) ? dec.data.profiles : (dec.data && dec.data.profile ? [dec.data.profile] : []);
          incoming.forEach(function (p) {
            var entry = Analytics.convertLocalProfileToRosterEntry(p);
            if (entry) {
              cls.students.push(entry);
              syncStudentToCloud(cls.id, entry);
            }
          });
          if (demoMode) saveShowDemoPref(false);
          saveLocalClasses(); renderAll();
          toast(tr('dns_import_ok_many', { n: incoming.length }), 'success');
        }).catch(function () { toast(tr('dns_invalid_file'), 'error'); });
      };
      reader.readAsText(file, 'utf-8');
    }
    dz.addEventListener('click', function () { fi.value = ''; fi.click(); });
    fi.addEventListener('change', function (e) { handleDnsFile(e.target.files && e.target.files[0]); });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('drag-over'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('drag-over'); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('drag-over'); if (e.dataTransfer.files[0]) handleDnsFile(e.dataTransfer.files[0]); });

    $('btn-t-export-dns').addEventListener('click', function () {
      if (!Vault) return;
      var cls = getActiveClass();
      var payload = { classMeta: cls, profiles: getActiveRawStudents() };
      Vault.encryptToDns(payload, { type: 'bundle', summary: { count: payload.profiles.length } }).then(function (str) {
        var fn = Vault.downloadDnsFile(str, 'Dhihnius_Class_' + (cls ? cls.name : 'Backup'));
        toast(tr('dns_export_ok', { file: fn }), 'success');
      });
    });

    // UTF-8 BOM CSV Export
    $('btn-t-export-csv').addEventListener('click', function () {
      var csv = Analytics.buildCsvUtf8Bom(cachedAnalytics ? cachedAnalytics.students : [], tr);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = 'Dhihnius_Class_' + new Date().toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });

    $('btn-t-print-summary').addEventListener('click', printClassSummary);

    // Chat emoji picker & modal bindings
    if (global.DhihniusEmoji && $('btn-t-emoji') && $('t-chat-input')) {
      global.DhihniusEmoji.attachPicker($('btn-t-emoji'), $('t-chat-input'));
    }
    document.querySelectorAll('#t-assign-filters .t-flt-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        assignFilter = b.getAttribute('data-af') || 'all';
        document.querySelectorAll('#t-assign-filters .t-flt-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderMissionsAndClasses();
      });
    });
    if ($('btn-t-close-assign-who')) $('btn-t-close-assign-who').addEventListener('click', function () { $('t-modal-assign-who').classList.add('hidden'); });
    if ($('btn-t-close-assign-edit')) $('btn-t-close-assign-edit').addEventListener('click', function () { $('t-modal-assign-edit').classList.add('hidden'); editingAssignId = null; });
    if ($('t-assign-edit-form')) $('t-assign-edit-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var cls = getActiveClass();
      if (!cls || !editingAssignId) return;
      var opVal = $('t-ae-op').value || 'mul';
      var patch = {
        title: $('t-ae-title').value.trim(),
        operation: opVal,
        ops: opVal === 'mixed' ? ['mul', 'add', 'sub', 'div'] : [opVal],
        table: $('t-ae-table').value || 'all',
        durationMin: Math.max(1, Number($('t-ae-dur').value) || 5),
        dueDate: $('t-ae-due').value || ''
      };
      var loc = (cls.missions || []).find(function (x) { return x.id === editingAssignId; });
      if (loc) { Object.assign(loc, patch); saveLocalClasses(); }
      if (isCloudTeacherActive()) {
        var db = getDb();
        if (db) db.collection('classes').doc(cls.id).collection('assignments').doc(editingAssignId).set(patch, { merge: true }).catch(function (err) { logSyncError('editAssign', err); });
      }
      $('t-modal-assign-edit').classList.add('hidden');
      editingAssignId = null;
      toast(tr('assign_saved_ok'), 'success');
      renderMissionsAndClasses();
    });
    if ($('btn-t-close-comp-edit')) $('btn-t-close-comp-edit').addEventListener('click', function () { $('t-modal-comp-edit').classList.add('hidden'); editingCompId = null; });
    if ($('t-comp-edit-form')) $('t-comp-edit-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!editingCompId) return;
      var all = compsCache.slice();
      var rec = all.find(function (x, i) { return String(x.id || i) === editingCompId; });
      if (rec) {
        rec.title = $('t-ce-title').value.trim();
        rec.date = $('t-ce-date').value || rec.date;
        try { localStorage.setItem(getCompsKey(), JSON.stringify(all)); } catch (err) {}
        var cls = getActiveClass();
        if (isCloudTeacherActive() && cls && rec.id) {
          var db = getDb();
          if (db) db.collection('classes').doc(cls.id).collection('competitions').doc(rec.id).set({ title: rec.title, date: rec.date }, { merge: true }).catch(function () {});
        }
      }
      $('t-modal-comp-edit').classList.add('hidden');
      editingCompId = null;
      toast(tr('comp_saved_ok'), 'success');
      renderPastCompetitions();
    });
    if ($('btn-t-close-chat')) $('btn-t-close-chat').addEventListener('click', function () {
      $('t-modal-chat').classList.add('hidden');
      if (chatUnsub) { try { chatUnsub(); } catch (e) {} chatUnsub = null; }
      activeChatThread = null;
      try { sessionStorage.removeItem(scopedTeacherKey('open_overlay')); } catch (e) {}
    });
    if ($('t-chat-form')) {
      $('t-chat-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = $('t-chat-input').value.trim();
        if (!v) return;
        $('t-chat-input').value = '';
        sendTeacherChatMessage(v);
      });
    }

    // Calendar toolbar & scheduler bindings
    document.querySelectorAll('[data-t-cal-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        calMode = b.getAttribute('data-t-cal-mode');
        document.querySelectorAll('[data-t-cal-mode]').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderTeacherCalendar();
      });
    });
    if ($('t-cal-student-filter')) $('t-cal-student-filter').addEventListener('change', function (e) { calStudentFilter = e.target.value; renderTeacherCalendar(); });
    if ($('btn-t-cal-prev')) $('btn-t-cal-prev').addEventListener('click', function () {
      calAnchor = calMode === 'week' ? Cal.addDays(calAnchor, -7) : new Date(calAnchor.getFullYear(), calAnchor.getMonth() - 1, 1);
      renderTeacherCalendar();
    });
    if ($('btn-t-cal-next')) $('btn-t-cal-next').addEventListener('click', function () {
      calAnchor = calMode === 'week' ? Cal.addDays(calAnchor, 7) : new Date(calAnchor.getFullYear(), calAnchor.getMonth() + 1, 1);
      renderTeacherCalendar();
    });
    if ($('btn-t-cal-today')) $('btn-t-cal-today').addEventListener('click', function () { calAnchor = new Date(); renderTeacherCalendar(); });
    if ($('btn-t-close-cal-day')) $('btn-t-close-cal-day').addEventListener('click', function () { $('t-modal-cal-day').classList.add('hidden'); });
    if ($('btn-t-cal-fair-pick')) $('btn-t-cal-fair-pick').addEventListener('click', function () {
      var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
      var picked = Cal ? Cal.pickFairRandomStudent(a.students, fairCalUsed) : null;
      if (!picked) return;
      $('t-cal-ev-type').value = 'star';
      $('t-cal-ev-student').value = picked.uid;
      $('t-cal-ev-title').value = tr('cal_student_star_tag') + ': ' + picked.name;
    });
    if ($('t-cal-ev-form')) $('t-cal-ev-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var cls = getActiveClass();
      if (!cls || !selectedCalDay) return;
      var stuUid = $('t-cal-ev-student').value || null;
      var a = cachedAnalytics || Analytics.computeClassAnalytics(getActiveRawStudents());
      var stuObj = stuUid ? a.students.find(function (s) { return s.uid === stuUid; }) : null;
      var evObj = {
        id: 'ev_' + Date.now(),
        date: selectedCalDay,
        type: $('t-cal-ev-type').value || 'task',
        title: $('t-cal-ev-title').value.trim(),
        studentUid: stuUid,
        studentName: stuObj ? stuObj.name : '',
        createdAt: Date.now()
      };
      if (!evObj.title) return;
      if (isCloudTeacherActive()) {
        var db = getDb();
        if (db) {
          db.collection('classes').doc(cls.id).collection('calendar').doc(evObj.id).set(evObj, { merge: true }).catch(function (err) { logSyncError('saveCalEvent', err); });
          if (evObj.type === 'task') {
            writeAssignmentDocToCloud(cls, {
              id: evObj.id,
              title: evObj.title,
              targetStudentUid: evObj.studentUid || 'all',
              operation: 'mul',
              ops: ['mul'],
              table: 'all',
              durationMin: 5,
              dueDate: evObj.date,
              createdAt: evObj.createdAt
            });
          }
        }
      } else {
        calEvents.push(evObj);
        saveLocalCalEvents(cls.id, calEvents);
        renderTeacherCalendar();
      }
      toast(tr('cal_ev_saved'), 'success');
      openTeacherDayModal(selectedCalDay);
    });
  }

  function boot() {
    session = Auth ? Auth.getSession() : null;
    if (session && session.mode === 'classroom' && session.role === 'teacher' && session.originMode === 'solo-cloud' && session.uid) {
      session.mode = 'solo-cloud';
      try { localStorage.setItem('dhihnius_session', JSON.stringify(session)); } catch (e) {}
    }
    classes = loadLocalClasses();
    activeClassId = classes[0] ? classes[0].id : null;
    // Default for real accounts is ALWAYS hidden (false) — NEVER auto-re-enable sample demo data!
    try { demoMode = localStorage.getItem(getDemoKey()) === '1'; } catch (e) { demoMode = false; }
    // Restore remembered active tab cleanly so refresh keeps teacher in place
    try {
      var savedTab = localStorage.getItem(scopedTeacherKey('teacher_active_tab'));
      if (savedTab && ['overview', 'heatmap', 'roster', 'missions', 'calendar', 'data'].indexOf(savedTab) !== -1) {
        activeTab = savedTab;
        switchTab(savedTab);
      }
    } catch (e) {}
    function cleanupTeacherListeners() {
      if (rosterUnsub) { try { rosterUnsub(); } catch (e) {} rosterUnsub = null; }
      if (calUnsub) { try { calUnsub(); } catch (e) {} calUnsub = null; }
      if (assignUnsub) { try { assignUnsub(); } catch (e) {} assignUnsub = null; }
      if (threadsUnsub) { try { threadsUnsub(); } catch (e) {} threadsUnsub = null; }
      if (chatUnsub) { try { chatUnsub(); } catch (e) {} chatUnsub = null; }
    }
    global.addEventListener('beforeunload', cleanupTeacherListeners);
    if (Auth && typeof Auth.registerCleanupListener === 'function') {
      Auth.registerCleanupListener(cleanupTeacherListeners);
    }

    if (I18n) {
      I18n.applyTranslations(document);
      I18n.onChange(function () { renderAll(); });
    }
    if (StateRestore) StateRestore.bindScrollTracking('teacher');
    wireEvents();
    renderAll();

    function onTeacherVerified(verifiedSession) {
      if (verifiedSession) session = verifiedSession;
      if (!Auth || !session || session.mode !== 'solo-cloud' || !session.uid) return;
      if (typeof Auth.loadCloudProfile === 'function') {
        Auth.loadCloudProfile(session.uid).then(function (res) {
          if (res && res.ok) {
            var d = res.data || {};
            var savedName = d.name || d.displayName || (d.profile && d.profile.name) || session.displayName;
            if (savedName) session.displayName = savedName;
            // Restore persisted showDemoData preference from Firestore (overrides local cache!)
            if (d.settings && typeof d.settings.showDemoData === 'boolean') {
              demoMode = d.settings.showDemoData;
              try { localStorage.setItem(getDemoKey(), demoMode ? '1' : '0'); } catch (e) {}
            } else {
              // Real cloud teachers default to HIDDEN unless explicitly turned ON
              demoMode = false;
              try { localStorage.setItem(getDemoKey(), '0'); } catch (e) {}
            }
            if (res.exists) Auth.markCloudProfileLoaded(session.uid, Boolean(res.hasProgress));
            syncClassHeader();
          }
          hydrateAllClassesFromCloud(false).then(function () {
            if (StateRestore) {
              var st = StateRestore.load('teacher');
              if (st.entity && classes.some(function (c) { return c.id === st.entity; })) {
                activeClassId = st.entity;
                renderAll();
              }
              if (st.tab && ['overview', 'heatmap', 'roster', 'missions', 'calendar', 'data'].indexOf(st.tab) !== -1) {
                switchTab(st.tab);
              }
              StateRestore.restoreScroll(st.scrollY);
            }
            try {
              var ovRaw = sessionStorage.getItem(scopedTeacherKey('open_overlay'));
              var ov = ovRaw ? JSON.parse(ovRaw) : null;
              if (ov && ov.uid) {
                setTimeout(function () {
                  if (ov.type === 'chat' && isCloudTeacherActive()) openTeacherChatForStudent(ov.uid);
                  else if (ov.type === 'drawer') openStudentDrawer(ov.uid);
                }, 160);
              }
            } catch (e) {}
            subscribeActiveClassRoster();
            subscribeClassCalendar();
            subscribeClassAssignmentsTeacher();
            subscribeTeacherThreads();
          });
        }).catch(function (err) {
          logSyncError('loadCloudProfile', err);
          hydrateAllClassesFromCloud(false).then(function () {
            if (StateRestore) {
              var st = StateRestore.load('teacher');
              if (st.entity && classes.some(function (c) { return c.id === st.entity; })) {
                activeClassId = st.entity;
                renderAll();
              }
              if (st.tab && ['overview', 'heatmap', 'roster', 'missions', 'calendar', 'data'].indexOf(st.tab) !== -1) {
                switchTab(st.tab);
              }
              StateRestore.restoreScroll(st.scrollY);
            }
            try {
              var ovRaw = sessionStorage.getItem(scopedTeacherKey('open_overlay'));
              var ov = ovRaw ? JSON.parse(ovRaw) : null;
              if (ov && ov.uid) {
                setTimeout(function () {
                  if (ov.type === 'chat' && isCloudTeacherActive()) openTeacherChatForStudent(ov.uid);
                  else if (ov.type === 'drawer') openStudentDrawer(ov.uid);
                }, 160);
              }
            } catch (e) {}
            subscribeActiveClassRoster();
            subscribeClassCalendar();
            subscribeClassAssignmentsTeacher();
            subscribeTeacherThreads();
          });
        });
      } else {
        hydrateAllClassesFromCloud(false);
      }
    }

    // Strict Server-First Role Guard: wait for Auth ready, then hydrate classes from Firestore!
    if (Auth && typeof Auth.enforcePageRoleGuard === 'function') {
      Auth.enforcePageRoleGuard('teacher', onTeacherVerified);
    } else {
      onTeacherVerified(session);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
