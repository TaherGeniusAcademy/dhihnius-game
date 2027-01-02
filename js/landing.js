/* =========================================================
   js/landing.js — Standalone Entry Page Controller (index.html)
   Fast & lightweight: ZERO Three.js / MediaPipe Pose loaded here!
   ========================================================= */
(function (global) {
  'use strict';

  const I18n = global.DhihniusI18n;
  const Auth = global.DhihniusAuth;
  const Vault = global.DnsVault;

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
  let pendingUnlockProfile = null;
  let pendingRoleMismatch = null;

  function showRoleMismatchModal(info) {
    pendingRoleMismatch = info;
    const ar = info.actualRole;
    const msgKey = ar === 'teacher' ? 'role_mismatch_is_teacher' : (ar === 'parent' ? 'role_mismatch_is_parent' : 'role_mismatch_is_student');
    const goKey = ar === 'teacher' ? 'role_mismatch_go_teacher' : (ar === 'parent' ? 'role_mismatch_go_parent' : 'role_mismatch_go_student');
    if ($('role-mm-msg')) $('role-mm-msg').textContent = info.message || I18n.t(msgKey);
    if ($('btn-role-mm-go')) $('btn-role-mm-go').textContent = I18n.t(goKey);
    if ($('modal-role-mismatch')) $('modal-role-mismatch').classList.remove('hidden');
  }
  let pendingDnsRaw = null;
  let pendingDnsDecrypted = null;
  let latestGlobalVisitors = [];

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function triggerShake(el) {
    if (!el) return;
    el.classList.remove('shake-error');
    void el.offsetWidth;
    el.classList.add('shake-error');
  }

  function setInlineErr(el, msg) {
    if (!el) return;
    if (!msg) { el.textContent = ''; el.classList.add('hidden'); }
    else { el.textContent = msg; el.classList.remove('hidden'); }
  }

  function enterProfileDirect(profile) {
    if (!profile) return;
    const pRole = profile.role === 'teacher' ? 'teacher' : 'student';
    // Keep local accounts isolated strictly to their role portal!
    if (selectedRole && pRole !== selectedRole) {
      showRoleMismatchModal({
        mode: 'solo-local',
        actualRole: pRole,
        attemptedRole: selectedRole,
        profileId: profile.id,
        displayName: profile.name,
        message: I18n.t(pRole === 'teacher' ? 'role_mismatch_is_teacher' : 'role_mismatch_is_student')
      });
      return;
    }
    const saved = Auth.setActiveLocalProfile(profile.id, pRole);
    if (!saved) return;
    Auth.saveSession({ mode: 'solo-local', role: saved.role, profileId: saved.id, displayName: saved.name });
    const msg = I18n.t('local_enter_ok', { name: saved.name });
    setStatusBanner(msg, '');
    showToast(msg, 'success');
    setTimeout(function () { Auth.redirectToGame(saved.role); }, 320);
  }

  function requestProfileEntry(profile) {
    if (!profile) return;
    if (profile.hasPassword && profile.passwordHash) {
      pendingUnlockProfile = profile;
      const roleIcon = profile.role === 'teacher' ? '👨‍🏫' : '🧑‍🎓';
      if ($('unlock-avatar-dot')) {
        $('unlock-avatar-dot').textContent = roleIcon;
        $('unlock-avatar-dot').style.backgroundColor = profile.avatarColor || '#0284c7';
      }
      if ($('unlock-player-name')) $('unlock-player-name').textContent = profile.name;
      if ($('unlock-pwd-input')) { $('unlock-pwd-input').value = ''; $('unlock-pwd-input').type = 'password'; }
      setInlineErr($('unlock-pwd-error'), '');
      if ($('modal-unlock-local')) $('modal-unlock-local').classList.remove('hidden');
      setTimeout(function () { if ($('unlock-pwd-input')) $('unlock-pwd-input').focus(); }, 60);
    } else {
      enterProfileDirect(profile);
    }
  }

  function syncRoleButtons() {
    document.querySelectorAll('[data-role-pick]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-role-pick') === selectedRole);
    });
    var badge = $('auth-role-badge');
    if (badge) {
      var badgeKey = selectedRole === 'teacher' ? 'role_entry_teacher' : (selectedRole === 'parent' ? 'role_badge_parent' : 'role_entry_student');
      badge.setAttribute('data-i18n', badgeKey);
      badge.textContent = I18n.t(badgeKey);
    }
    var cloudOnlyRole = (selectedRole === 'teacher' || selectedRole === 'parent');
    var segWrap = $('auth-seg-toggle-wrap');
    if (segWrap) segWrap.classList.toggle('hidden', cloudOnlyRole);
    var cmpWrap = $('auth-mode-compare');
    if (cmpWrap) cmpWrap.classList.toggle('hidden', cloudOnlyRole);
    if (cloudOnlyRole) switchAuthMode('cloud');
  }

  function showRoleStep(stepNum, rolePick) {
    if (rolePick) selectedRole = (rolePick === 'teacher' || rolePick === 'parent') ? rolePick : 'student';
    var s1 = $('auth-step-role');
    var s2 = $('auth-step-login');
    if (stepNum === 2) {
      if (s1) s1.classList.add('hidden');
      if (s2) s2.classList.remove('hidden');
      syncRoleButtons();
      if (selectedRole === 'teacher') switchAuthMode('cloud');
    } else {
      if (s2) s2.classList.add('hidden');
      if (s1) s1.classList.remove('hidden');
    }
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
    if (!msg) {
      box.textContent = '';
      box.className = 'status-banner hidden';
      return;
    }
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
    if (!wrap || !I18n) return;
    if (Array.isArray(list)) latestGlobalVisitors = list;
    const items = latestGlobalVisitors;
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
    setStatusBanner('', '');
  }

  function renderLocalProfiles() {
    const profiles = Auth.getLocalProfiles();
    const sel = $('local-profile-select');
    const listWrap = $('local-profile-chips');
    const emptyHint = $('local-empty-hint');
    const enterBtn = $('btn-local-enter');
    const expAllBtn = $('btn-dns-export-all');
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
      if (expAllBtn) expAllBtn.classList.add('hidden');
      if (emptyHint) emptyHint.classList.remove('hidden');
      return;
    }

    sel.disabled = false;
    if (enterBtn) enterBtn.disabled = false;
    if (expAllBtn) expAllBtn.classList.remove('hidden');
    if (emptyHint) emptyHint.classList.add('hidden');

    if (!selectedProfileId || !profiles.some(function (p) { return p.id === selectedProfileId; })) {
      selectedProfileId = profiles[0].id;
    }

    profiles.forEach(function (p) {
      const pRole = p.role === 'teacher' ? 'teacher' : 'student';
      const roleIcon = pRole === 'teacher' ? '👨‍🏫' : '🧑‍🎓';
      const lockStr = (p.hasPassword && p.passwordHash) ? ' 🔒' : '';
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = roleIcon + ' ' + I18n.t('local_profile_option', { name: p.name, coins: p.coins || 0 }) + lockStr;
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
      if (p.hasPassword && p.passwordHash) {
        const lk = document.createElement('span');
        lk.className = 'profile-lock-icon';
        lk.textContent = '🔒';
        chip.appendChild(lk);
      }
      chip.addEventListener('click', function () {
        selectedProfileId = p.id;
        selectedRole = pRole;
        syncRoleButtons();
        renderLocalProfiles();
        if (p.hasPassword && p.passwordHash) requestProfileEntry(p);
      });
      listWrap.appendChild(chip);
    });
  }

  function showDnsImportPreview(decrypted) {
    pendingDnsDecrypted = decrypted;
    const isBundle = decrypted.type === 'bundle' && decrypted.data && Array.isArray(decrypted.data.profiles);
    const profiles = isBundle
      ? decrypted.data.profiles
      : (decrypted.data && decrypted.data.profile ? [decrypted.data.profile] : [decrypted.data]);

    const summaries = profiles.map(function (p) { return Auth.summarizeProfile(p); });
    const hasConflict = profiles.some(function (p) { return Boolean(Auth.findConflictingLocalProfile(p)); });
    const totalCoins = summaries.reduce(function (s, x) { return s + x.coins; }, 0);
    const avgAcc = summaries.length ? Math.round(summaries.reduce(function (s, x) { return s + x.accuracy; }, 0) / summaries.length) : 0;
    const totalBadges = summaries.reduce(function (s, x) { return s + x.badges; }, 0);
    const dateStr = decrypted.exportedAt ? String(decrypted.exportedAt).slice(0, 10) : '';
    const typeLabel = isBundle ? I18n.t('dns_type_bundle', { n: profiles.length }) : I18n.t('dns_type_profile');
    const namesText = summaries.map(function (x) { return (x.hasPassword ? '🔒 ' : '') + x.name; }).slice(0, 8).join(', ') + (summaries.length > 8 ? '…' : '');

    if ($('dns-imp-summary')) {
      $('dns-imp-summary').innerHTML =
        '<div class="dns-preview-type">' + escHtml(typeLabel) + '</div>' +
        '<div class="dns-preview-names">' + escHtml(namesText) + '</div>' +
        '<div class="dns-preview-stats">' +
          '<span class="dns-stat-pill">🪙 ' + escHtml(I18n.t('dns_meta_coins')) + ': ' + totalCoins + '</span>' +
          '<span class="dns-stat-pill">📊 ' + escHtml(I18n.t('dns_meta_mastery')) + ': ' + avgAcc + '%</span>' +
          '<span class="dns-stat-pill">🏅 ' + escHtml(I18n.t('dns_meta_badges')) + ': ' + totalBadges + '</span>' +
          (dateStr ? '<span class="dns-stat-pill">📅 ' + escHtml(I18n.t('dns_meta_date')) + ': ' + escHtml(dateStr) + '</span>' : '') +
        '</div>';
    }
    if ($('dns-conflict-box')) $('dns-conflict-box').classList.toggle('hidden', !hasConflict);
    document.querySelectorAll('.dns-strategy-opt').forEach(function (lbl) {
      const inp = lbl.querySelector('input[type="radio"]');
      if (inp) { inp.checked = inp.value === 'smart'; lbl.classList.toggle('active', inp.checked); }
    });
    if ($('modal-dns-import-preview')) $('modal-dns-import-preview').classList.remove('hidden');
  }

  function handleDnsRawText(rawText) {
    if (!Vault) return;
    let info;
    try {
      info = Vault.inspectDnsFile(rawText);
    } catch (e) {
      showToast(I18n.t('dns_invalid_file'), 'error');
      return;
    }
    pendingDnsRaw = rawText;
    if (info.locked) {
      if ($('dns-pass-input')) { $('dns-pass-input').value = ''; $('dns-pass-input').type = 'password'; }
      setInlineErr($('dns-pass-error'), '');
      if ($('modal-dns-passphrase')) $('modal-dns-passphrase').classList.remove('hidden');
      setTimeout(function () { if ($('dns-pass-input')) $('dns-pass-input').focus(); }, 60);
    } else {
      Vault.decryptFromDns(rawText, '').then(function (decrypted) {
        showDnsImportPreview(decrypted);
      }).catch(function (err) {
        const msg = err && err.message === 'WEBCRYPTO_REQUIRED'
          ? I18n.t('dns_webcrypto_req')
          : I18n.t('dns_tampered_file');
        showToast(msg, 'error');
      });
    }
  }

  function readDnsFileObj(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () { handleDnsRawText(String(reader.result || '')); };
    reader.onerror = function () { showToast(I18n.t('dns_invalid_file'), 'error'); };
    reader.readAsText(file, 'utf-8');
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

    // Step 1 -> Step 2 Big Role Selection Cards (Student / Teacher / Parent)
    document.querySelectorAll('[data-enter-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showRoleStep(2, btn.getAttribute('data-enter-role'));
      });
    });
    if ($('btn-forgot-pwd')) {
      $('btn-forgot-pwd').addEventListener('click', function () {
        const em = $('cloud-email') ? $('cloud-email').value.trim() : '';
        Auth.sendPasswordReset(em).then(function (res) {
          setStatusBanner(res.message, res.ok ? '' : 'warn');
          showToast(res.message, res.ok ? 'success' : 'warn');
        });
      });
    }
    if ($('btn-change-role')) {
      $('btn-change-role').addEventListener('click', function () { showRoleStep(1); });
    }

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

    // Cloud Google Sign-In (STRICT isolation — ZERO implicit local-to-cloud auto-merge!)
    $('btn-cloud-google').addEventListener('click', function () {
      setStatusBanner(I18n.t('role_checking_msg'), '');
      Auth.cloudGoogleSignIn(selectedRole).then(function (res) {
        if (res.ok && res.role === selectedRole) {
          setStatusBanner(res.message, '');
          showToast(res.message, 'success');
          setTimeout(function () { Auth.redirectToGame(res.role); }, 350);
        } else if (res.reason === 'role-mismatch') {
          setStatusBanner(res.message, 'error');
          showRoleMismatchModal(res);
        } else {
          setStatusBanner(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
          showToast(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
        }
      });
    });

    // Cloud Email Login (STRICT isolation — ZERO implicit local-to-cloud auto-merge!)
    $('cloud-auth-form').addEventListener('submit', function (e) {
      e.preventDefault();
      setStatusBanner(I18n.t('role_checking_msg'), '');
      Auth.cloudEmailAuth('login', $('cloud-email').value, $('cloud-password').value, selectedRole).then(function (res) {
        if (res.ok && res.role === selectedRole) {
          setStatusBanner(res.message, '');
          showToast(res.message, 'success');
          setTimeout(function () { Auth.redirectToGame(res.role); }, 350);
        } else if (res.reason === 'role-mismatch') {
          setStatusBanner(res.message, 'error');
          showRoleMismatchModal(res);
        } else {
          setStatusBanner(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
          showToast(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
        }
      });
    });

    // Cloud Email Sign Up (STRICT isolation — ZERO implicit local-to-cloud auto-merge!)
    $('btn-cloud-signup').addEventListener('click', function () {
      setStatusBanner(I18n.t('role_checking_msg'), '');
      Auth.cloudEmailAuth('register', $('cloud-email').value, $('cloud-password').value, selectedRole).then(function (res) {
        if (res.ok && res.role === selectedRole) {
          setStatusBanner(res.message, '');
          showToast(res.message, 'success');
          setTimeout(function () { Auth.redirectToGame(res.role); }, 350);
        } else if (res.reason === 'role-mismatch') {
          setStatusBanner(res.message, 'error');
          showRoleMismatchModal(res);
        } else {
          setStatusBanner(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
          showToast(res.message, res.reason === 'not-configured' ? 'warn' : 'error');
        }
      });
    });

    // Role Mismatch Guard Modal actions (user was ALREADY signed out for cloud mismatch!)
    if ($('btn-role-mm-go')) {
      $('btn-role-mm-go').addEventListener('click', function () {
        if (!pendingRoleMismatch) return;
        const info = pendingRoleMismatch;
        pendingRoleMismatch = null;
        $('modal-role-mismatch').classList.add('hidden');
        if (info.mode === 'solo-local' && info.profileId) {
          showRoleStep(2, info.actualRole);
          switchAuthMode('local');
          return;
        }
        // Switch cleanly to the correct login tab so the user signs in on the right portal!
        showRoleStep(2, info.actualRole);
        switchAuthMode('cloud');
        setStatusBanner('', '');
      });
    }
    if ($('btn-role-mm-signout')) {
      $('btn-role-mm-signout').addEventListener('click', function () {
        pendingRoleMismatch = null;
        $('modal-role-mismatch').classList.add('hidden');
        Auth.clearSession();
        if (Auth.signOutFirebaseSilent) Auth.signOutFirebaseSilent();
        showRoleStep(1);
      });
    }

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

    // Optional Password toggle on Create Local Account
    const pwdToggle = $('local-pwd-toggle');
    if (pwdToggle) {
      pwdToggle.addEventListener('change', function () {
        const fields = $('local-pwd-fields');
        if (fields) fields.classList.toggle('hidden', !pwdToggle.checked);
        setInlineErr($('local-pwd-error'), '');
      });
    }

    // Enter Selected Local Profile (prompts unlock modal if protected!)
    $('btn-local-enter').addEventListener('click', function () {
      const targetId = $('local-profile-select').value || selectedProfileId;
      if (!targetId) {
        const msg = I18n.t('local_select_first');
        setStatusBanner(msg, 'warn');
        showToast(msg, 'warn');
        return;
      }
      const profile = Auth.getLocalProfileById ? Auth.getLocalProfileById(targetId) : Auth.getLocalProfiles().find(function (p) { return p.id === targetId; });
      if (!profile) return;
      requestProfileEntry(profile);
    });

    // Create New Local Profile (optional password hashed via DnsVault!)
    $('btn-local-create').addEventListener('click', function () {
      const nameInput = $('local-new-name');
      const rawName = String(nameInput.value || '').trim();
      if (!rawName) {
        const err = I18n.t('local_name_required');
        setStatusBanner(err, 'warn');
        showToast(err, 'warn');
        nameInput.focus();
        return;
      }

      const wantPwd = Boolean(pwdToggle && pwdToggle.checked);
      const finalizeCreate = function (secOpts) {
        const res = Auth.createLocalProfile(rawName, selectedRole, secOpts);
        if (!res.ok) return;
        selectedProfileId = res.profile.id;
        nameInput.value = '';
        if (pwdToggle) pwdToggle.checked = false;
        if ($('local-pwd-fields')) $('local-pwd-fields').classList.add('hidden');
        if ($('local-new-pwd')) $('local-new-pwd').value = '';
        if ($('local-new-pwd-confirm')) $('local-new-pwd-confirm').value = '';
        setInlineErr($('local-pwd-error'), '');
        renderLocalProfiles();
        Auth.saveSession({ mode: 'solo-local', role: res.profile.role, profileId: res.profile.id, displayName: res.profile.name });
        const msg = I18n.t('local_created_ok', { name: res.profile.name });
        setStatusBanner(msg, '');
        showToast(msg, 'success');
        setTimeout(function () { Auth.redirectToGame(res.profile.role); }, 420);
      };

      if (wantPwd && Vault) {
        const p1 = $('local-new-pwd') ? $('local-new-pwd').value : '';
        const p2 = $('local-new-pwd-confirm') ? $('local-new-pwd-confirm').value : '';
        if (p1.length < 4) {
          setInlineErr($('local-pwd-error'), I18n.t('pwd_too_short'));
          if ($('local-new-pwd')) $('local-new-pwd').focus();
          return;
        }
        if (p1 !== p2) {
          setInlineErr($('local-pwd-error'), I18n.t('pwd_mismatch'));
          if ($('local-new-pwd-confirm')) $('local-new-pwd-confirm').focus();
          return;
        }
        setInlineErr($('local-pwd-error'), '');
        Vault.hashPassword(p1).then(function (hashed) {
          finalizeCreate({ passwordSalt: hashed.salt, passwordHash: hashed.hash });
        });
      } else {
        finalizeCreate(null);
      }
    });

    // Unlock Local Account Modal
    if ($('btn-close-unlock')) $('btn-close-unlock').addEventListener('click', function () { $('modal-unlock-local').classList.add('hidden'); pendingUnlockProfile = null; });
    if ($('modal-unlock-local')) $('modal-unlock-local').addEventListener('click', function (e) { if (e.target === $('modal-unlock-local')) { $('modal-unlock-local').classList.add('hidden'); pendingUnlockProfile = null; } });
    if ($('unlock-local-form')) {
      $('unlock-local-form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!pendingUnlockProfile || !Vault) return;
        const entered = $('unlock-pwd-input').value;
        Vault.verifyPassword(entered, pendingUnlockProfile.passwordSalt, pendingUnlockProfile.passwordHash).then(function (ok) {
          if (ok) {
            const target = pendingUnlockProfile;
            pendingUnlockProfile = null;
            $('modal-unlock-local').classList.add('hidden');
            enterProfileDirect(target);
          } else {
            setInlineErr($('unlock-pwd-error'), I18n.t('pwd_wrong'));
            triggerShake($('unlock-modal-card'));
            $('unlock-pwd-input').select();
          }
        });
      });
    }

    // Encrypted .dns Import/Export & Drag-Drop on Local Accounts Card
    if ($('btn-dns-import') && $('dns-file-input')) {
      $('btn-dns-import').addEventListener('click', function () { $('dns-file-input').value = ''; $('dns-file-input').click(); });
      $('dns-file-input').addEventListener('change', function (e) { readDnsFileObj(e.target.files && e.target.files[0]); });
    }
    const dropTargets = [$('dns-drop-zone'), $('panel-local')].filter(Boolean);
    dropTargets.forEach(function (zone) {
      zone.addEventListener('dragover', function (e) {
        e.preventDefault();
        if ($('dns-drop-zone')) $('dns-drop-zone').classList.add('drag-over');
      });
      zone.addEventListener('dragleave', function (e) {
        if (!zone.contains(e.relatedTarget) && $('dns-drop-zone')) $('dns-drop-zone').classList.remove('drag-over');
      });
      zone.addEventListener('drop', function (e) {
        e.preventDefault();
        if ($('dns-drop-zone')) $('dns-drop-zone').classList.remove('drag-over');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) readDnsFileObj(file);
      });
    });

    if ($('btn-dns-export-all')) {
      $('btn-dns-export-all').addEventListener('click', function () {
        if (Auth.getLocalProfiles().length === 0) { showToast(I18n.t('dns_no_accounts_export'), 'warn'); return; }
        if ($('dns-export-pass')) { $('dns-export-pass').value = ''; $('dns-export-pass').type = 'password'; }
        $('modal-dns-export').classList.remove('hidden');
      });
    }
    if ($('btn-close-dns-export')) $('btn-close-dns-export').addEventListener('click', function () { $('modal-dns-export').classList.add('hidden'); });
    if ($('dns-export-form')) {
      $('dns-export-form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!Vault) return;
        const pass = $('dns-export-pass') ? $('dns-export-pass').value : '';
        const payload = Auth.buildBundleExportPayload();
        Vault.encryptToDns(payload, { type: 'bundle', passphrase: pass, summary: { count: payload.profiles.length } })
          .then(function (dnsStr) {
            const fname = Vault.downloadDnsFile(dnsStr, 'Dhihnius_Classroom_Backup');
            $('modal-dns-export').classList.add('hidden');
            showToast(I18n.t('dns_export_ok', { file: fname }), 'success');
          })
          .catch(function () { showToast(I18n.t('dns_export_err'), 'error'); });
      });
    }

    if ($('btn-close-dns-pass')) $('btn-close-dns-pass').addEventListener('click', function () { $('modal-dns-passphrase').classList.add('hidden'); });
    if ($('dns-pass-form')) {
      $('dns-pass-form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!Vault || !pendingDnsRaw) return;
        const pass = $('dns-pass-input').value;
        Vault.decryptFromDns(pendingDnsRaw, pass).then(function (decrypted) {
          $('modal-dns-passphrase').classList.add('hidden');
          showDnsImportPreview(decrypted);
        }).catch(function (err) {
          const msg = err && err.message === 'WEBCRYPTO_REQUIRED'
            ? I18n.t('dns_webcrypto_req')
            : (err && err.message === 'WRONG_PASSPHRASE' ? I18n.t('dns_wrong_pass') : I18n.t('dns_tampered_file'));
          setInlineErr($('dns-pass-error'), msg);
          triggerShake($('dns-pass-card'));
        });
      });
    }

    if ($('btn-close-dns-imp')) $('btn-close-dns-imp').addEventListener('click', function () { $('modal-dns-import-preview').classList.add('hidden'); pendingDnsDecrypted = null; });
    document.querySelectorAll('.dns-strategy-opt input[type="radio"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        document.querySelectorAll('.dns-strategy-opt').forEach(function (lbl) {
          const inp = lbl.querySelector('input[type="radio"]');
          lbl.classList.toggle('active', Boolean(inp && inp.checked));
        });
      });
    });
    if ($('btn-dns-confirm-import')) {
      $('btn-dns-confirm-import').addEventListener('click', function () {
        if (!pendingDnsDecrypted) return;
        const picked = document.querySelector('input[name="dns-strategy"]:checked');
        const strategy = picked ? picked.value : 'smart';
        const res = Auth.importDnsProfiles(pendingDnsDecrypted, strategy);
        $('modal-dns-import-preview').classList.add('hidden');
        pendingDnsDecrypted = null;
        if (res.activeProfileId) selectedProfileId = res.activeProfileId;
        renderLocalProfiles();
        const msg = res.count === 1
          ? I18n.t('dns_import_ok_one', { name: res.importedNames[0] || '' })
          : I18n.t('dns_import_ok_many', { n: res.count });
        showToast(msg, 'success');
      });
    }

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

    // About Seraidi Info Modal (open, close X, outside click, Escape)
    const seraidiModal = $('modal-about-seraidi');
    const seraidiOpenBtn = $('btn-about-seraidi');
    const seraidiCloseBtn = $('btn-close-seraidi');
    function openSeraidiModal() {
      if (!seraidiModal) return;
      seraidiModal.classList.remove('hidden');
      if (seraidiCloseBtn) seraidiCloseBtn.focus();
    }
    function closeSeraidiModal() {
      if (!seraidiModal || seraidiModal.classList.contains('hidden')) return;
      seraidiModal.classList.add('hidden');
      if (seraidiOpenBtn) seraidiOpenBtn.focus();
    }
    if (seraidiOpenBtn) seraidiOpenBtn.addEventListener('click', openSeraidiModal);
    if (seraidiCloseBtn) seraidiCloseBtn.addEventListener('click', closeSeraidiModal);
    if (seraidiModal) {
      seraidiModal.addEventListener('click', function (e) {
        if (e.target === seraidiModal) closeSeraidiModal();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && seraidiModal && !seraidiModal.classList.contains('hidden')) {
        closeSeraidiModal();
      }
    });

    // Re-render dynamic elements whenever language changes
    I18n.onChange(function () {
      syncRoleButtons();
      renderThemeMenu();
      renderLocalProfiles();
      renderVisitedCountries();
      setStatusBanner('', '');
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
    showRoleStep(1);
    initEvents();

    // Show confirmation toast if redirected after cascading account deletion
    try {
      if (global.location.search && global.location.search.indexOf('deleted=1') !== -1) {
        showToast(I18n.t('account_deleted_ok'), 'success');
        if (global.history && global.history.replaceState) {
          global.history.replaceState(null, '', global.location.pathname);
        }
      }
    } catch (e) {}

    // Live Shared Global Visitor Country Counter (Firestore stats/visitors via onSnapshot!)
    if (Auth && typeof Auth.subscribeVisitorStats === 'function') {
      Auth.subscribeVisitorStats(function (globalList) {
        renderVisitedCountries(globalList);
      });
    }

    // Non-blocking single geo-IP lookup: increments shared Firestore stats/visitors (single source of truth!)
    if (I18n.detectGeoAndLanguage) {
      I18n.detectGeoAndLanguage(function (updatedCountries, detectedCode) {
        if (detectedCode && Auth && typeof Auth.incrementGlobalVisitorCountry === 'function') {
          Auth.incrementGlobalVisitorCountry(detectedCode);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
