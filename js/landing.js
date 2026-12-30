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
  let selectedRole = 'student';

  function syncRoleButtons() {
    document.querySelectorAll('[data-role-pick]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-role-pick') === selectedRole);
    });
  }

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
    const lbl = $('landing-theme-label');
    const current = Auth.getSavedTheme();
    const activeMeta = THEME_META.find(function (m) { return m.id === current; }) || THEME_META[0];
    if (lbl && activeMeta) lbl.textContent = I18n.t(activeMeta.labelKey);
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

  function renderVisitedCountries(list) {
    const wrap = $('visited-countries-list');
    if (!wrap || !I18n.getVisitedCountries) return;
    const items = (Array.isArray(list) && list.length > 0) ? list : I18n.getVisitedCountries();
    wrap.innerHTML = items.map(function (entry) {
      const code = String(entry.code || '').toUpperCase();
      const lower = code.toLowerCase();
      const emoji = I18n.countryCodeToEmoji ? I18n.countryCodeToEmoji(code) : '🌍';
      const name = I18n.getCountryDisplayName ? I18n.getCountryDisplayName(code) : code;
      const count = entry.count || 1;
      return '<span class="country-pill-chip" title="' + name + '">' +
        '<img src="https://flagcdn.com/w40/' + lower + '.png" alt="' + code + '" class="country-flag-img" onerror="this.outerHTML=\'<span>' + emoji + '</span>\'" />' +
        '<span class="country-pill-name">' + name + '</span>' +
        '<span class="country-pill-count">' + count + '</span>' +
      '</span>';
    }).join('');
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
    const emptyHint = $('local-empty-hint');
    const enterBtn = $('btn-local-enter');
    if (!sel || !listWrap) return;

    sel.innerHTML = '';
    listWrap.innerHTML = '';

    if (profiles.length === 0) {
      selectedProfileId = null;
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = I18n.t('local_empty_state');
      sel.appendChild(opt);
      sel.disabled = true;
      if (enterBtn) enterBtn.disabled = true;
      if (emptyHint) emptyHint.classList.remove('hidden');
      return;
    }

    sel.disabled = false;
    if (enterBtn) enterBtn.disabled = false;
    if (emptyHint) emptyHint.classList.add('hidden');

    if (!selectedProfileId || !profiles.some(function (p) { return p.id === selectedProfileId; })) {
      selectedProfileId = profiles[0].id;
    }

    profiles.forEach(function (p) {
      const pRole = p.role === 'teacher' ? 'teacher' : 'student';
      const roleIcon = pRole === 'teacher' ? '👨‍🏫' : '🧑‍🎓';
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = roleIcon + ' ' + I18n.t('local_profile_option', { name: p.name, coins: p.coins || 0 });
      if (p.id === selectedProfileId) opt.selected = true;
      sel.appendChild(opt);

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'profile-chip-btn' + (p.id === selectedProfileId ? ' active' : '');
      const dot = document.createElement('span');
      dot.className = 'profile-dot';
      dot.style.backgroundColor = p.avatarColor || '#2d8cff';
      const txt = document.createElement('span');
      txt.textContent = roleIcon + ' ' + p.name;
      chip.append(dot, txt);
      chip.addEventListener('click', function () {
        selectedProfileId = p.id;
        selectedRole = pRole;
        syncRoleButtons();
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

    // Role Selector (Teacher / Student) synced across Cloud & Local tabs
    document.querySelectorAll('[data-role-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedRole = btn.getAttribute('data-role-pick') === 'teacher' ? 'teacher' : 'student';
        syncRoleButtons();
      });
    });

    // Segmented Cloud / Local Toggle
    $('tab-cloud').addEventListener('click', function () { switchAuthMode('cloud'); });
    $('tab-local').addEventListener('click', function () { switchAuthMode('local'); });

    // Cloud Google Sign-In
    $('btn-cloud-google').addEventListener('click', function () {
      Auth.cloudGoogleSignIn(selectedRole).then(function (res) {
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
      Auth.cloudEmailAuth('login', $('cloud-email').value, $('cloud-password').value, selectedRole).then(function (res) {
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
      Auth.cloudEmailAuth('register', $('cloud-email').value, $('cloud-password').value, selectedRole).then(function (res) {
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
      const found = Auth.getLocalProfiles().find(function (p) { return p.id === selectedProfileId; });
      if (found && found.role) {
        selectedRole = found.role === 'teacher' ? 'teacher' : 'student';
        syncRoleButtons();
      }
      renderLocalProfiles();
    });

    // Enter Selected Local Profile
    $('btn-local-enter').addEventListener('click', function () {
      const targetId = $('local-profile-select').value || selectedProfileId;
      if (!targetId) {
        const msg = I18n.t('local_select_first');
        setStatusBanner(msg, 'warn');
        showToast(msg, 'warn');
        return;
      }
      const profile = Auth.setActiveLocalProfile(targetId, selectedRole);
      if (!profile) return;
      Auth.saveSession({ mode: 'solo-local', role: profile.role, profileId: profile.id, displayName: profile.name });
      const msg = I18n.t('local_enter_ok', { name: profile.name });
      setStatusBanner(msg, '');
      showToast(msg, 'success');
      setTimeout(Auth.redirectToGame, 320);
    });

    // Create New Local Profile & Enter
    $('btn-local-create').addEventListener('click', function () {
      const nameInput = $('local-new-name');
      const res = Auth.createLocalProfile(nameInput.value, selectedRole);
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
      Auth.saveSession({ mode: 'solo-local', role: res.profile.role, profileId: res.profile.id, displayName: res.profile.name });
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

    // Classroom Quick Action (no login required — goes STRAIGHT to Classroom Setup!)
    $('btn-quick-classroom').addEventListener('click', function () {
      Auth.saveSession({ mode: 'classroom', role: 'teacher', displayName: I18n.t('mode_classroom_title') });
      Auth.redirectToGame();
    });

    // Re-render dynamic elements whenever language changes
    I18n.onChange(function () {
      renderThemeMenu();
      renderLocalProfiles();
      renderVisitedCountries();
      setStatusBanner(I18n.t('auth_status_ready'), '');
    });
  }

  function boot() {
    Auth.saveTheme(Auth.getSavedTheme());
    I18n.applyTranslations(document);
    syncRoleButtons();
    renderThemeMenu();
    renderLocalProfiles();
    renderVisitedCountries();
    switchAuthMode('cloud');
    initEvents();

    // Non-blocking single geo-IP lookup: updates Visited Countries + auto-selects language on first visit
    if (I18n.detectGeoAndLanguage) {
      I18n.detectGeoAndLanguage(function (updatedCountries) {
        renderVisitedCountries(updatedCountries);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
