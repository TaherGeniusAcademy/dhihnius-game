/* =========================================================
   js/parent_dashboard.js — Live Parent Portal Controller
   - Real-time onSnapshot listeners (cleaned up on unload!)
   - Link child by email via parent_requests
   - Password change, eye toggles & cascading account deletion
   ========================================================= */
(function (global) {
  'use strict';

  var Auth = global.DhihniusAuth;
  var I18n = global.DhihniusI18n;
  var StateRestore = global.DhihniusStateRestore;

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
    setTimeout(function () { el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 260); }, 3000);
  }

  var session = null;
  var unsubs = [];
  var childUnsubs = [];
  var childrenData = {};

  function clearAllListeners() {
    unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    childUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    unsubs = []; childUnsubs = [];
  }

  function renderChildrenGrid() {
    var grid = $('p-children-grid');
    if (!grid) return;
    var uids = Object.keys(childrenData);
    if (!uids.length) {
      grid.innerHTML = '<div class="t-card" style="grid-column:1/-1;text-align:center;color:var(--t-muted);font-weight:800;">' + esc(tr('p_children_empty')) + '</div>';
      return;
    }
    grid.innerHTML = uids.map(function (uid) {
      var d = childrenData[uid] || {};
      var p = d.profile || d;
      var name = d.name || d.displayName || p.name || 'Student';
      var initial = name.slice(0, 1);
      var color = p.avatarColor || '#2563eb';
      var att = Number(p.totalAnswered || 0);
      var cor = Number(p.totalCorrect || 0);
      var acc = att > 0 ? Math.round((cor / att) * 100) : 0;
      var ops = (p.stats && p.stats.operations) || {};
      var totalMs = 0, totalOpsAtt = 0;
      var weakestOp = null;
      ['add', 'sub', 'mul', 'div'].forEach(function (op) {
        var o = ops[op] || {};
        var oa = Number(o.attempts || 0), oc = Number(o.correct || 0);
        totalMs += Number(o.totalTimeMs || 0); totalOpsAtt += oa;
        if (oa > 0) {
          var oAcc = Math.round((oc / oa) * 100);
          if (!weakestOp || oAcc < weakestOp.acc) weakestOp = { op: op, acc: oAcc };
        }
      });
      var avgSpd = totalOpsAtt > 0 && totalMs > 0 ? Math.round((totalMs / totalOpsAtt) / 100) / 10 : 0;
      var streak = Math.max(Number(p.bestStreak || 0), Number((p.stats && p.stats.daily && p.stats.daily.streak) || 0));
      var weakTxt = weakestOp ? (tr('op_short_' + weakestOp.op) + ' (' + weakestOp.acc + '%)') : '—';
      var history = (p.stats && Array.isArray(p.stats.history)) ? p.stats.history.slice(0, 5) : [];
      var histHtml = history.map(function (h) {
        return '<div class="t-mission-item"><span>' + esc(h.date || '') + ' • ' + esc(h.op || '') + '</span><span class="t-badge good">' + (h.accuracy || 0) + '% • ' + (h.avgSpeedSec || 0) + 's</span></div>';
      }).join('');
      var noteHtml = d.teacherNote ? ('<div class="t-diag-box"><strong>' + esc(tr('p_teacher_note_lbl')) + '</strong> ' + esc(d.teacherNote) + '</div>') : '';

      return '<div class="p-child-card">' +
        '<div class="p-child-head">' +
          '<span class="p-child-avatar" style="background:' + esc(color) + '">' + esc(initial) + '</span>' +
          '<div><strong style="font-size:1.05rem;">' + esc(name) + '</strong><br /><small style="color:var(--t-muted);">🪙 ' + (p.coins || 0) + '</small></div>' +
        '</div>' +
        '<div class="p-mini-kpis">' +
          '<div class="p-mini-kpi"><strong>' + acc + '%</strong><small>' + esc(tr('p_stat_acc')) + '</small></div>' +
          '<div class="p-mini-kpi"><strong>' + avgSpd + 's</strong><small>' + esc(tr('p_stat_speed')) + '</small></div>' +
          '<div class="p-mini-kpi"><strong>🔥 ' + streak + '</strong><small>' + esc(tr('p_stat_streak')) + '</small></div>' +
          '<div class="p-mini-kpi"><strong>' + esc(weakTxt) + '</strong><small>' + esc(tr('p_stat_weak')) + '</small></div>' +
        '</div>' +
        noteHtml +
        (histHtml ? ('<div style="display:flex;flex-direction:column;gap:6px;"><strong style="font-size:0.82rem;">' + esc(tr('p_recent_sessions')) + '</strong>' + histHtml + '</div>') : '') +
      '</div>';
    }).join('');
  }

  function startLiveListeners(uid) {
    clearAllListeners();
    var db = global.firebase && global.firebase.firestore ? global.firebase.firestore() : null;
    if (!db || !uid) return;

    // 1. Live parent document listener -> subscribes to each linked child doc!
    var u1 = db.collection('dhihnius_users').doc(uid).onSnapshot(function (snap) {
      var data = (snap && snap.exists) ? (snap.data() || {}) : {};
      if (data.displayName || data.name) {
        session.displayName = data.displayName || data.name;
        if ($('p-parent-name')) $('p-parent-name').textContent = session.displayName;
      }
      childUnsubs.forEach(function (cu) { try { cu(); } catch (e) {} });
      childUnsubs = [];
      childrenData = {};
      var kids = Array.isArray(data.children) ? data.children : [];
      if (!kids.length) { renderChildrenGrid(); return; }
      kids.forEach(function (kidUid) {
        var cu = db.collection('dhihnius_users').doc(kidUid).onSnapshot(function (ksnap) {
          if (ksnap && ksnap.exists) {
            childrenData[kidUid] = ksnap.data() || {};
          }
          renderChildrenGrid();
        }, function () {});
        childUnsubs.push(cu);
      });
    }, function () {});
    unsubs.push(u1);

    // 2. Live pending link requests listener
    var u2 = db.collection('parent_requests')
      .where('parentUid', '==', uid)
      .onSnapshot(function (snap) {
        var pending = [];
        if (snap && !snap.empty) {
          snap.forEach(function (d) {
            var rd = d.data() || {};
            if (rd.status === 'pending') pending.push(rd);
          });
        }
        var wrap = $('p-pending-wrap');
        var list = $('p-pending-list');
        if (!wrap || !list) return;
        wrap.classList.toggle('hidden', pending.length === 0);
        list.innerHTML = pending.map(function (r) {
          return '<div class="t-mission-item"><span dir="ltr">' + esc(r.childEmail) + '</span><span class="t-badge amber">⏳</span></div>';
        }).join('');
      }, function () {});
    unsubs.push(u2);
  }

  function wireUI() {
    document.querySelectorAll('[data-toggle-eye]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var inp = $(btn.getAttribute('data-toggle-eye'));
        if (!inp) return;
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.textContent = show ? '🙈' : '👁️';
      });
    });

    if ($('lang-switcher-btn') && I18n) {
      $('lang-switcher-btn').addEventListener('click', function (e) {
        if ($('theme-popover')) $('theme-popover').classList.add('hidden');
        I18n.toggleLangMenu('lang-switcher-menu', e);
      });
    }
    if ($('btn-theme-menu')) {
      $('btn-theme-menu').addEventListener('click', function (e) {
        e.stopPropagation();
        if (I18n && I18n.closeAllLangMenus) I18n.closeAllLangMenus();
        $('theme-popover').classList.toggle('hidden');
      });
    }
    document.querySelectorAll('[data-ui-theme-pick]').forEach(function (b) {
      b.addEventListener('click', function () {
        var th = b.getAttribute('data-ui-theme-pick');
        if (Auth) Auth.saveTheme(th);
        document.documentElement.setAttribute('data-ui-theme', th);
        $('theme-popover').classList.add('hidden');
        if ($('p-theme-label')) $('p-theme-label').textContent = tr('theme_' + th);
      });
    });
    if ($('btn-p-logout')) {
      $('btn-p-logout').addEventListener('click', function () {
        clearAllListeners();
        if (Auth) Auth.logoutToEntry();
      });
    }

    // Send child link request
    if ($('p-link-form')) {
      $('p-link-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var em = $('p-link-email').value.trim().toLowerCase();
        Auth.sendParentLinkRequest(em).then(function (res) {
          toast(res.message, res.ok ? 'success' : 'error');
          if (res.ok) $('p-link-email').value = '';
        });
      });
    }

    // Settings Modal
    if ($('btn-p-settings')) {
      $('btn-p-settings').addEventListener('click', function () {
        if ($('p-name-input')) $('p-name-input').value = (session && session.displayName) || '';
        var gOnly = Auth && Auth.isGoogleOnlyUser && Auth.isGoogleOnlyUser();
        if ($('p-pwd-google-note')) $('p-pwd-google-note').classList.toggle('hidden', !gOnly);
        if ($('p-pwd-form')) $('p-pwd-form').classList.toggle('hidden', gOnly);
        if ($('p-reauth-box')) $('p-reauth-box').classList.add('hidden');
        if ($('p-reauth-pwd-wrap')) $('p-reauth-pwd-wrap').classList.toggle('hidden', gOnly);
        $('p-modal-settings').classList.remove('hidden');
      });
    }
    if ($('btn-p-close-settings')) $('btn-p-close-settings').addEventListener('click', function () { $('p-modal-settings').classList.add('hidden'); });
    if ($('p-name-form')) {
      $('p-name-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var nm = $('p-name-input').value.trim();
        if (!nm) return;
        Auth.updateDisplayName(null, nm);
        session = Auth.getSession();
        if ($('p-parent-name')) $('p-parent-name').textContent = nm;
        toast(tr('t_name_saved'), 'success');
      });
    }
    if ($('p-pwd-form')) {
      $('p-pwd-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var cur = $('p-pwd-cur').value, nw = $('p-pwd-new').value, cfm = $('p-pwd-cfm').value;
        if (nw !== cfm) { toast(tr('pwd_mismatch'), 'error'); return; }
        Auth.changeCloudPassword(cur, nw).then(function (res) {
          toast(res.message, res.ok ? 'success' : 'error');
          if (res.ok) $('p-pwd-form').reset();
        });
      });
    }
    if ($('btn-p-del-acct')) $('btn-p-del-acct').addEventListener('click', function () { $('p-reauth-box').classList.toggle('hidden'); });
    if ($('btn-p-del-confirm')) {
      $('btn-p-del-confirm').addEventListener('click', function () {
        var pw = $('p-reauth-pwd') ? $('p-reauth-pwd').value : '';
        clearAllListeners();
        Auth.deleteCurrentUserAccount(pw, null).then(function (res) {
          if (res.ok) global.location.href = res.redirectUrl || 'index.html?deleted=1';
          else toast(res.message, 'error');
        });
      });
    }

    global.addEventListener('beforeunload', clearAllListeners);
    if (Auth && typeof Auth.registerCleanupListener === 'function') {
      Auth.registerCleanupListener(clearAllListeners);
    }
  }

  function boot() {
    session = Auth ? Auth.getSession() : null;
    if (I18n) {
      I18n.applyTranslations(document);
      I18n.onChange(function () {
        renderChildrenGrid();
        if ($('p-theme-label')) $('p-theme-label').textContent = tr('theme_' + (Auth ? Auth.getSavedTheme() : 'light'));
      });
    }
    wireUI();
    if (StateRestore) StateRestore.bindScrollTracking('parent');
    if (Auth && typeof Auth.enforcePageRoleGuard === 'function') {
      Auth.enforcePageRoleGuard('parent', function (verified) {
        session = verified;
        if ($('p-parent-name')) $('p-parent-name').textContent = session.displayName || session.email || 'Parent';
        if ($('p-theme-label')) $('p-theme-label').textContent = tr('theme_' + Auth.getSavedTheme());
        startLiveListeners(session.uid);
        if (StateRestore) {
          var st = StateRestore.load('parent');
          StateRestore.restoreScroll(st.scrollY);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
