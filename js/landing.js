/* =========================================================
   js/landing.js — Standalone Entry Page Controller (index.html)
   Fast & lightweight: ZERO Three.js / MediaPipe Pose loaded here!
   ========================================================= */
(function (global) {
  'use strict';

  const I18n = global.DhihniusI18n;
  const Auth = global.DhihniusAuth;

  const THEME_META = [
    { id: 'light',  labelKey: 'theme_light',  swatch: 'sw-light' },
    { id: 'dark',   labelKey: 'theme_dark',   swatch: 'sw-dark' },
    { id: 'ocean',  labelKey: 'theme_ocean',  swatch: 'sw-ocean' },
    { id: 'forest', labelKey: 'theme_forest', swatch: 'sw-forest' },
    { id: 'sunset', labelKey: 'theme_sunset', swatch: 'sw-sunset' },
    { id: 'neon',   labelKey: 'theme_neon',   swatch: 'sw-neon' }
  ];

  let selectedProfileId = null;

  function $(id) { return document.getElementById(id); }

  function showToast(msg, type) {
    const wrap = $('toast-container');
    if (!wrap) return;
    const div = document.createElement('div');
    div.className = 'toast ' + (type || '');
    div.textContent = msg;
    wrap.appendChild(div);
    setTimeout(function () {
      div.style.opacity = '0';
      setTimeout(function () { div.remove(); }, 280);
    }, 3200);
  }

  function setStatusBanner(msg, type) {
    const box = $('auth-status-banner');
    if (!box) return;
    box.className = 'status-banner' + (type ? ' ' + type : '');
    box.textContent = msg;
  }

  function renderThemeMenu() {
    const menu = $('landing-theme-menu');
    const current = Auth.getSavedTheme();
    if (!menu) return;
    const isRtl = I18n.getDir() === 'rtl';
    menu.style.left = isRtl ? '0' : 'auto';
    menu.style.right = isRtl ? 'auto' : '0';

    menu.innerHTML = THEME_META.map(function (item) {
      const active = item.id === current;
      return '<button type="button" class="theme-menu-item' + (active ? ' active' : '') + '" data-pick-theme="' + item.id + '">' +
        '<span class="lang-menu-left"><span class="theme-swatch-dot ' + item.swatch + '"></span><span>' + I18n.t(item.labelKey) + '</span></span>' +
        (active ? '<span class="lang-check">✓</span>' : '') +
      '</button>';
    }).join('');

    menu.querySelectorAll('[data-pick-theme]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        Auth.saveTheme(btn.getAttribute('data-pick-theme'));
        menu.classList.add('hidden');
        renderThemeMenu();
      });
    });
  }

  function switchAuthMode(mode) {
    const isCloud = mode !== 'local';
    $('tab-cloud').classList.toggle('active', isCloud);
    $('tab-local').classList.toggle('active', !isCloud);
    $('panel-cloud').classList.toggle('hidden', !isCloud);
    $('panel-local').classList.toggle('hidden', isCloud);
    setStatusBanner(I18n.t('auth_status_ready'), '');
  }

  function renderLocalProfiles() {
    const profiles = Auth.getLocalProfiles();
    const sel = $('local-profile-select');
    const listWrap = $('local-profile-chips');
    if (!sel || !listWrap) return;

    if (!selectedProfileId || !profiles.some(function (p) { return p.id === selectedProfileId; })) {
      selectedProfileId = profiles[0] ? profiles[0].id : null;
    }

    sel.innerHTML = '';
    listWrap.innerHTML = '';

    if (profiles.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = I18n.t('local_no_profiles');
      sel.appendChild(opt);
      return;
    }

    profiles.forEach(function (p) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = I18n.t('local_profile_option', { name: p.name, coins: p.coins || 0 });
      if (p.id === selectedProfileId) opt.selected = true;
      sel.appendChild(opt);

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'profile-chip-btn' + (p.id === selectedProfileId ? ' active' : '');
      const dot = document.createElement('span');
      dot.className = 'profile-dot';
      dot.style.backgroundColor = p.avatarColor || '#2d8cff';
      const txt = document.createElement('span');
      txt.textContent = p.name;
      chip.append(dot, txt);
      chip.addEventListener('click', function () {
        selectedProfileId = p.id;
        renderLocalProfiles();
      });
      listWrap.appendChild(chip);
    });
  }

  function initEvents() {
    // Top bar theme dropdown
    $('landing-theme-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      I18n.closeAllLangMenus();
      const menu = $('landing-theme-menu');
      const willOpen = menu.classList.contains('hidden');
      if (willOpen) renderThemeMenu();
      menu.classList.toggle('hidden', !willOpen);
    });

    // Top bar 7-language dropdown
    $('landing-lang-btn').addEventListener('click', function (e) {
      $('landing-theme-menu').classList.add('hidden');
      I18n.toggleLangMenu('landing-lang-menu', e);
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.theme-switcher-wrap')) {
        $('landing-theme-menu').classList.add('hidden');
      }
    });

    // Segmented Cloud / Local Toggle
    $('tab-cloud').addEventListener('click', function () { switchAuthMode('cloud'); });
    $('tab-local').addEventListener('click', function () { switchAuthMode('local'); });

    // Cloud Google Sign-In
    $('btn-cloud-google').addEventListener('click', function () {
      Auth.cloudGoogleSignIn().then(function (res) {
        if (res.ok) {
          setStatusBanner(res.message, '');
          showToast(res.message, 'success');
          setTimeout(Auth.redirectToGame, 450);
        } else {
          setStatusBanner(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
          showToast(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
        }
      });
    });

    // Cloud Email Login
    $('cloud-auth-form').addEventListener('submit', function (e) {
      e.preventDefault();
      Auth.cloudEmailAuth('login', $('cloud-email').value, $('cloud-password').value).then(function (res) {
        if (res.ok) {
          setStatusBanner(res.message, '');
          showToast(res.message, 'success');
          setTimeout(Auth.redirectToGame, 450);
        } else {
          setStatusBanner(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
          showToast(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
        }
      });
    });

    // Cloud Email Sign Up
    $('btn-cloud-signup').addEventListener('click', function () {
      Auth.cloudEmailAuth('register', $('cloud-email').value, $('cloud-password').value).then(function (res) {
        if (res.ok) {
          setStatusBanner(res.message, '');
          showToast(res.message, 'success');
          setTimeout(Auth.redirectToGame, 450);
        } else {
          setStatusBanner(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
          showToast(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
        }
      });
    });

    // Local Profile Dropdown sync
    $('local-profile-select').addEventListener('change', function (e) {
      selectedProfileId = e.target.value;
      renderLocalProfiles();
    });

    // Enter Selected Local Profile
    $('btn-local-enter').addEventListener('click', function () {
      const targetId = $('local-profile-select').value || selectedProfileId;
      const profile = Auth.setActiveLocalProfile(targetId);
      if (!profile) return;
      Auth.saveSession({ mode: 'solo-local', profileId: profile.id, displayName: profile.name });
      const msg = I18n.t('local_enter_ok', { name: profile.name });
      setStatusBanner(msg, '');
      showToast(msg, 'success');
      setTimeout(Auth.redirectToGame, 320);
    });

    // Create New Local Profile & Enter
    $('btn-local-create').addEventListener('click', function () {
      const nameInput = $('local-new-name');
      const res = Auth.createLocalProfile(nameInput.value);
      if (!res.ok) {
        const err = I18n.t('local_name_required');
        setStatusBanner(err, 'warn');
        showToast(err, 'warn');
        nameInput.focus();
        return;
      }
      selectedProfileId = res.profile.id;
      nameInput.value = '';
      renderLocalProfiles();
      Auth.saveSession({ mode: 'solo-local', profileId: res.profile.id, displayName: res.profile.name });
      const msg = I18n.t('local_created_ok', { name: res.profile.name });
      setStatusBanner(msg, '');
      showToast(msg, 'success');
      setTimeout(Auth.redirectToGame, 450);
    });

    $('local-new-name').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('btn-local-create').click();
      }
    });

    // Classroom Quick Action (no login required!)
    $('btn-quick-classroom').addEventListener('click', function () {
      Auth.saveSession({ mode: 'classroom', displayName: I18n.t('mode_classroom_title') });
      Auth.redirectToGame();
    });

    // Re-render dynamic elements whenever language changes
    I18n.onChange(function () {
      renderThemeMenu();
      renderLocalProfiles();
      setStatusBanner(I18n.t('auth_status_ready'), '');
    });
  }

  function boot() {
    Auth.saveTheme(Auth.getSavedTheme());
    I18n.applyTranslations(document);
    renderThemeMenu();
    renderLocalProfiles();
    switchAuthMode('cloud');
    initEvents();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
