/* =========================================================
   js/quick_dock.js — Universal Context-Aware Quick-Control Dock
   Shared cleanly across index.html, game.html, teacher.html, parent.html
   Reuses existing page handlers/controls (ZERO duplicated state!)
   ========================================================= */
(function (global) {
  'use strict';

  function detectPage() {
    var p = (global.location.pathname || '').toLowerCase();
    if (p.indexOf('teacher.html') !== -1) return 'teacher';
    if (p.indexOf('parent.html') !== -1) return 'parent';
    if (p.indexOf('game.html') !== -1) return 'game';
    return 'landing';
  }

  function tr(key, fallback) {
    if (global.DhihniusI18n && global.DhihniusI18n.t) {
      var val = global.DhihniusI18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function getRoleEmoji() {
    var page = detectPage();
    if (page === 'teacher') return '👨‍🏫';
    if (page === 'parent') return '👨‍👩‍👧';
    try {
      var raw = localStorage.getItem('dhihnius_session');
      var sess = raw ? JSON.parse(raw) : null;
      if (sess && sess.role === 'teacher') return '👨‍🏫';
      if (sess && sess.role === 'parent') return '👨‍👩‍👧';
    } catch (e) {}
    return '🧑‍🎓';
  }

  function isDarkTheme() {
    var t = document.documentElement.getAttribute('data-ui-theme') || 'light';
    return t === 'dark' || t === 'neon';
  }

  function mountDock() {
    if (document.getElementById('dhihnius-quick-dock')) return;
    var page = detectPage();
    var I18n = global.DhihniusI18n;
    var Auth = global.DhihniusAuth;

    var root = document.createElement('div');
    root.id = 'dhihnius-quick-dock';
    root.className = 'qd-root';
    root.innerHTML =
      '<div id="qd-popover" class="qd-popover hidden" role="dialog" aria-label="Quick Settings"></div>' +
      '<button type="button" id="qd-fab-btn" class="qd-fab" aria-expanded="false" aria-controls="qd-popover">' +
        '<span class="qd-fab-role" id="qd-fab-role">' + getRoleEmoji() + '</span>' +
        '<span aria-hidden="true">⚙️</span>' +
      '</button>';
    document.body.appendChild(root);

    var pop = document.getElementById('qd-popover');
    var fab = document.getElementById('qd-fab-btn');
    var open = false;

    function syncPlayState() {
      var playScr = document.getElementById('screen-play');
      var inPlay = Boolean(page === 'game' && playScr && playScr.classList.contains('active'));
      document.body.classList.toggle('qd-in-play', inPlay);
    }

    function renderPopover() {
      var curLang = (I18n && I18n.getLang) ? I18n.getLang() : 'ar';
      var langs = ['ar', 'en', 'fr', 'de', 'ja', 'zh', 'tr'];
      var dark = isDarkTheme();
      var Sound = global.MulAcademy && global.MulAcademy.Sound;
      var muted = Sound && typeof Sound.isMuted === 'function' ? Sound.isMuted() : false;

      var roleEmojiEl = document.getElementById('qd-fab-role');
      if (roleEmojiEl) roleEmojiEl.textContent = getRoleEmoji();
      fab.title = tr('qd_quick_ctrl_tip', 'Quick Controls');

      var contextHtml = '';
      if (page === 'game') {
        var hideAv = document.documentElement.classList.contains('hide-avatar');
        var hideCam = document.documentElement.classList.contains('hide-camera');
        contextHtml =
          '<div class="qd-sec-lbl">' + tr('qd_context_game', 'Game Controls') + '</div>' +
          '<div class="qd-row">' +
            '<button type="button" class="qd-chip' + (!hideAv ? ' active' : '') + '" data-qd-click="btn-toggle-show-avatar">🤖 ' + tr('toggle_avatar_show', 'Avatar') + '</button>' +
            '<button type="button" class="qd-chip' + (!hideCam ? ' active' : '') + '" data-qd-click="btn-toggle-show-camera">📷 ' + tr('toggle_camera_show', 'Camera') + '</button>' +
          '</div>' +
          '<div class="qd-row">' +
            '<button type="button" class="qd-chip" data-qd-click="btn-render-2d">2D</button>' +
            '<button type="button" class="qd-chip" data-qd-click="btn-render-3d">3D</button>' +
            '<button type="button" class="qd-chip" data-qd-click="btn-fullscreen">⛶</button>' +
          '</div>';
      } else if (page === 'teacher') {
        var sel = document.getElementById('t-class-select');
        var optsHtml = '';
        if (sel && sel.options && sel.options.length) {
          for (var i = 0; i < sel.options.length; i++) {
            var o = sel.options[i];
            optsHtml += '<option value="' + o.value.replace(/"/g, '&quot;') + '"' + (o.selected ? ' selected' : '') + '>' + o.textContent + '</option>';
          }
        }
        contextHtml =
          '<div class="qd-sec-lbl">' + tr('qd_context_teacher', 'Class & Quick Actions') + '</div>' +
          (optsHtml ? ('<select id="qd-t-class-sel" class="qd-select">' + optsHtml + '</select>') : '') +
          '<div class="qd-row">' +
            '<button type="button" class="qd-chip primary" data-qd-click="btn-t-quick-add-stu">' + tr('qd_quick_add_stu', '➕ Add Student') + '</button>' +
            '<button type="button" class="qd-chip" data-qd-click="btn-t-quick-assign">' + tr('qd_quick_assign', '🎯 Assign Task') + '</button>' +
          '</div>';
      } else if (page === 'parent') {
        var pPills = document.querySelectorAll('#p-child-pills [data-pick-child]');
        var kidsHtml = '';
        pPills.forEach(function (el) {
          var isAct = el.classList.contains('active');
          kidsHtml += '<button type="button" class="qd-chip' + (isAct ? ' active' : '') + '" data-qd-child="' + el.getAttribute('data-pick-child') + '">' + el.textContent.trim() + '</button>';
        });
        contextHtml =
          '<div class="qd-sec-lbl">' + tr('qd_context_parent', 'Child & Praise') + '</div>' +
          (kidsHtml ? ('<div class="qd-row">' + kidsHtml + '</div>') : '') +
          '<button type="button" class="qd-chip primary" data-qd-click="btn-p-quick-praise">' + tr('qd_quick_praise', '🌟 Send Praise') + '</button>';
      }

      var navHtml = '';
      if (page !== 'landing') {
        navHtml = '<a href="index.html" class="qd-chip">🏠 ' + tr('qd_home', 'Home') + '</a>';
      }

      pop.innerHTML =
        '<div class="qd-head">' +
          '<span class="qd-title"><span>' + getRoleEmoji() + '</span><span>' + tr('qd_title', 'Quick Controls') + '</span></span>' +
          '<button type="button" id="qd-close-btn" class="qd-close" aria-label="Close">×</button>' +
        '</div>' +
        '<div class="qd-langs">' +
          langs.map(function (lg) {
            return '<button type="button" class="qd-lang-btn' + (curLang === lg ? ' active' : '') + '" data-qd-lang="' + lg + '">' + lg.toUpperCase() + '</button>';
          }).join('') +
        '</div>' +
        '<div class="qd-row">' +
          '<button type="button" id="qd-theme-btn" class="qd-chip">' + (dark ? ('☀️ ' + tr('qd_theme_light', 'Light')) : ('🌙 ' + tr('qd_theme_dark', 'Dark'))) + '</button>' +
          (Sound ? ('<button type="button" id="qd-sound-btn" class="qd-chip">' + (muted ? ('🔇 ' + tr('qd_sound_off', 'Muted')) : ('🔊 ' + tr('qd_sound_on', 'Sound'))) + '</button>') : '') +
          navHtml +
        '</div>' +
        contextHtml;

      var closeBtn = document.getElementById('qd-close-btn');
      if (closeBtn) closeBtn.addEventListener('click', closeDock);

      pop.querySelectorAll('[data-qd-lang]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var code = btn.getAttribute('data-qd-lang');
          if (I18n && I18n.setLanguage) I18n.setLanguage(code, true);
          renderPopover();
        });
      });

      var themeBtn = document.getElementById('qd-theme-btn');
      if (themeBtn) themeBtn.addEventListener('click', function () {
        var next = isDarkTheme() ? 'light' : 'dark';
        if (Auth && Auth.saveTheme) Auth.saveTheme(next);
        else {
          document.documentElement.setAttribute('data-ui-theme', next);
          try { localStorage.setItem('dhihnius_theme', next); } catch (e) {}
        }
        renderPopover();
      });

      var sndBtn = document.getElementById('qd-sound-btn');
      if (sndBtn && Sound) sndBtn.addEventListener('click', function () {
        if (Sound.toggleMute) Sound.toggleMute();
        if (document.getElementById('mute-icon')) {
          document.getElementById('mute-icon').textContent = Sound.isMuted() ? '🔇' : '🔊';
        }
        renderPopover();
      });

      var clsSel = document.getElementById('qd-t-class-sel');
      if (clsSel) clsSel.addEventListener('change', function () {
        var realSel = document.getElementById('t-class-select');
        if (realSel) {
          realSel.value = clsSel.value;
          realSel.dispatchEvent(new Event('change'));
        }
      });

      pop.querySelectorAll('[data-qd-child]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cid = btn.getAttribute('data-qd-child');
          var target = document.querySelector('#p-child-pills [data-pick-child="' + cid + '"]');
          if (target) target.click();
          renderPopover();
        });
      });

      pop.querySelectorAll('[data-qd-click]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetId = btn.getAttribute('data-qd-click');
          var el = document.getElementById(targetId);
          if (el) el.click();
          if (targetId === 'btn-t-quick-add-stu' || targetId === 'btn-t-quick-assign' || targetId === 'btn-p-quick-praise' || targetId === 'btn-fullscreen') {
            closeDock();
          } else {
            setTimeout(renderPopover, 60);
          }
        });
      });
    }

    function openDock() {
      open = true;
      root.classList.add('open');
      fab.setAttribute('aria-expanded', 'true');
      renderPopover();
      pop.classList.remove('hidden');
    }

    function closeDock() {
      open = false;
      root.classList.remove('open');
      fab.setAttribute('aria-expanded', 'false');
      pop.classList.add('hidden');
    }

    fab.addEventListener('click', function (e) {
      e.stopPropagation();
      if (open) closeDock();
      else openDock();
    });

    document.addEventListener('click', function (e) {
      if (open && !root.contains(e.target)) closeDock();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && open) closeDock();
    });

    if (I18n && I18n.onChange) {
      I18n.onChange(function () { if (open) renderPopover(); });
    }

    if (page === 'game') {
      var obs = new MutationObserver(syncPlayState);
      var playScr = document.getElementById('screen-play');
      if (playScr) obs.observe(playScr, { attributes: true, attributeFilter: ['class'] });
      syncPlayState();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountDock);
  else mountDock();
})(window);
