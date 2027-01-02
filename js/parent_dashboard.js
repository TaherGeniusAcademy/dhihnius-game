/* =========================================================
   js/parent_dashboard.js — Enriched Live Parent Portal
   - Multi-Child Avatar Switcher + Smart Daily Digest
   - 5-Minute Challenge + 3-Day Weekly Checklist
   - 1-10 Table Diagnostic Grid + "How to explain?" Trick Modal
   - Praise Badge sender (+10 coins inside game.html)
   - 7-Day Activity Bar Chart + Printable Weekly Certificate
   - Weekly/Monthly Calendar (Practice + Teacher Events + Reminders)
   - Safe Teacher <-> Parent Messaging Notebook (onSnapshot)
   ========================================================= */
(function (global) {
  'use strict';

  var Auth = global.DhihniusAuth;
  var I18n = global.DhihniusI18n;
  var StateRestore = global.DhihniusStateRestore;
  var Cal = global.DhihniusCalendar;

  function $(id) { return document.getElementById(id); }
  function tr(k, v) { return (I18n && I18n.t) ? I18n.t(k, v) : k; }
  function getLang() { return (I18n && I18n.getLang) ? I18n.getLang() : 'ar'; }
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
  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg, 'success'); }).catch(function () { toast(okMsg, 'success'); });
    } else {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove(); toast(okMsg, 'success');
    }
  }
  function isCloudReady() {
    return Boolean(session && session.mode === 'solo-cloud' && session.uid && Auth && Auth.hasActiveFirebaseUser && Auth.hasActiveFirebaseUser());
  }
  function scopedKey(base) {
    return (Auth && Auth.getScopedKey) ? Auth.getScopedKey(base) : ('dhihnius_local_' + base);
  }

  var session = null;
  var unsubs = [];
  var childUnsubs = [];
  var calUnsubs = [];
  var msgUnsub = null;
  var childrenData = {};
  var childGoals = {};
  var pendingUnlinkUid = null;
  var activeChildUid = null;
  var activeTab = 'overview';
  var calMode = 'month';
  var calAnchor = new Date();
  var selectedCalDay = null;
  var teacherCalEvents = [];
  var threadsList = [];
  var activeThreadId = null;
  var chart7 = null;
  var linkCardManualOpen = false;

  function clearAllListeners() {
    unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    childUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    calUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    if (msgUnsub) { try { msgUnsub(); } catch (e) {} msgUnsub = null; }
    unsubs = []; childUnsubs = []; calUnsubs = [];
  }

  function destroyChart7() {
    if (chart7 && typeof chart7.destroy === 'function') chart7.destroy();
    chart7 = null;
  }

  /* ---------------- Data Analytics Helper for One Child ---------------- */
  function analyzeChild(d) {
    var p = d.profile || d || {};
    var name = d.name || d.displayName || p.name || 'Student';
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

    // Table stats 1..10
    var tables = [];
    var weakestTable = null;
    var tStats = p.tableStats || {};
    for (var n = 1; n <= 10; n++) {
      var tk = tStats[String(n)] || {};
      var ta = Number(tk.attempts || 0), tc = Number(tk.correct || 0);
      var tAcc = ta > 0 ? Math.round((tc / ta) * 100) : (tk.mastered ? 92 : 0);
      tables.push({ table: n, attempts: ta, correct: tc, accuracy: tAcc, mastered: Boolean(tk.mastered) });
      if (ta > 0 && (!weakestTable || tAcc < weakestTable.accuracy)) {
        weakestTable = { table: n, accuracy: tAcc };
      }
    }
    var targetTable = weakestTable ? weakestTable.table : 7;
    var targetOp = weakestOp ? weakestOp.op : 'mul';

    // Top 5 missed facts
    var missedMap = p.mistakes || {};
    var missed = Object.keys(missedMap).map(function (k) {
      var m = missedMap[k] || {};
      return { key: k, a: m.a || targetTable, b: m.b || 6, count: Number(m.count || 1), op: 'mul' };
    }).sort(function (x, y) { return y.count - x.count; }).slice(0, 5);

    // History -> per-day map & last 7 days
    var history = (p.stats && Array.isArray(p.stats.history)) ? p.stats.history : [];
    var byDay = {};
    var latestDate = null;
    history.forEach(function (h) {
      var dt = String((h && h.date) || '').slice(0, 10);
      if (!dt) return;
      if (!byDay[dt]) byDay[dt] = { rounds: 0, accSum: 0, attempts: 0 };
      byDay[dt].rounds += 1;
      byDay[dt].accSum += Number(h.accuracy || 0);
      byDay[dt].attempts += Number(h.attempts || 0);
      if (!latestDate || dt > latestDate) latestDate = dt;
    });
    var last7Keys = Cal ? Cal.getLast7Days() : [];
    var weeklyRounds = last7Keys.reduce(function (sum, k) { return sum + ((byDay[k] && byDay[k].rounds) || 0); }, 0);
    var inactiveDays = latestDate && Cal ? Cal.daysSince(latestDate) : (d.lastActiveAt && Cal ? Cal.daysSince(Number(d.lastActiveAt)) : 999);

    return {
      name: name,
      color: p.avatarColor || '#2563eb',
      coins: Number(p.coins || 0),
      classId: d.classId || null,
      className: d.className || '',
      teacherNote: d.teacherNote || '',
      acc: acc,
      avgSpd: avgSpd,
      streak: streak,
      tables: tables,
      targetTable: targetTable,
      targetOp: targetOp,
      missed: missed,
      byDay: byDay,
      last7Keys: last7Keys,
      weeklyRounds: weeklyRounds,
      inactiveDays: inactiveDays,
      weakestTable: weakestTable
    };
  }

  function buildChallengeUrl(info) {
    var base = global.location.href.split('/').slice(0, -1).join('/') + '/game.html';
    return base + '?challenge=5min&op=' + encodeURIComponent(info.targetOp) + '&table=' + encodeURIComponent(String(info.targetTable)) + '&dur=300';
  }

  function getChecklistKey(uid) {
    var wk = Cal ? Cal.getWeekKey(new Date()) : 'wk';
    return scopedKey('p_plan_' + uid + '_' + wk);
  }
  function loadChecklist(uid) {
    try {
      var raw = localStorage.getItem(getChecklistKey(uid));
      return raw ? JSON.parse(raw) : [false, false, false];
    } catch (e) { return [false, false, false]; }
  }
  function saveChecklist(uid, arr) {
    try { localStorage.setItem(getChecklistKey(uid), JSON.stringify(arr)); } catch (e) {}
  }

  function getParentRemKey(uid) { return scopedKey('p_cal_rem_' + uid); }
  function loadParentReminders(uid) {
    try {
      var raw = localStorage.getItem(getParentRemKey(uid));
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }
  function saveParentReminders(uid, list) {
    try { localStorage.setItem(getParentRemKey(uid), JSON.stringify(list)); } catch (e) {}
  }

  /* ---------------- Render Overview Tab ---------------- */
  function openTrickModal(op, table, factLabel) {
    if ($('p-trick-fact')) $('p-trick-fact').textContent = factLabel || ('×' + table);
    var trick = (Cal && Cal.getTrickSafe) ? Cal.getTrickSafe(op, table) : '';
    if ($('p-trick-body')) $('p-trick-body').textContent = trick || tr('p_trick_modal_sub');
    if ($('btn-p-trick-try')) {
      $('btn-p-trick-try').href = 'game.html?challenge=5min&op=' + encodeURIComponent(op || 'mul') + '&table=' + encodeURIComponent(String(table)) + '&dur=300';
    }
    if ($('p-modal-trick')) $('p-modal-trick').classList.remove('hidden');
  }

  function renderSwitcherAndEmpty() {
    var uids = Object.keys(childrenData);
    var hasKids = uids.length > 0;
    if (hasKids && (!activeChildUid || !childrenData[activeChildUid])) {
      var savedChild = StateRestore ? StateRestore.load('parent').entity : null;
      activeChildUid = (savedChild && childrenData[savedChild]) ? savedChild : uids[0];
    }
    if ($('p-empty-state')) $('p-empty-state').classList.toggle('hidden', hasKids);
    if ($('p-link-card')) $('p-link-card').classList.toggle('hidden', hasKids && !linkCardManualOpen);
    if ($('btn-p-hide-link')) $('btn-p-hide-link').classList.toggle('hidden', !hasKids);

    var sw = $('p-child-switcher');
    var pills = $('p-child-pills');
    if (sw && pills) {
      sw.classList.toggle('hidden', !hasKids);
      pills.innerHTML = uids.map(function (uid) {
        var d = childrenData[uid] || {};
        var nm = d.name || d.displayName || (d.profile && d.profile.name) || 'Child';
        var col = (d.profile && d.profile.avatarColor) || '#2563eb';
        return '<button type="button" class="p-child-pill' + (uid === activeChildUid ? ' active' : '') + '" data-pick-child="' + esc(uid) + '">' +
          '<span class="p-child-dot" style="background:' + esc(col) + '">' + esc(nm.slice(0, 1)) + '</span>' +
          '<span>' + esc(nm) + '</span></button>';
      }).join('');
      pills.querySelectorAll('[data-pick-child]').forEach(function (b) {
        b.addEventListener('click', function () {
          activeChildUid = b.getAttribute('data-pick-child');
          if (StateRestore) StateRestore.save('parent', { tab: activeTab, entity: activeChildUid });
          subscribeActiveChildCalendar();
          renderOverview();
          renderCalendar();
        });
      });
    }
  }

  function renderOverview() {
    renderSwitcherAndEmpty();
    var ov = $('p-view-overview');
    if (!activeChildUid || !childrenData[activeChildUid]) {
      if (ov && activeTab === 'overview') {
        $('p-digest-card').classList.add('hidden');
        if ($('p-inactive-banner')) $('p-inactive-banner').classList.add('hidden');
      }
      return;
    }
    $('p-digest-card').classList.remove('hidden');
    var info = analyzeChild(childrenData[activeChildUid]);

    // Gentle inactive reminder (>=4 days)
    var remEl = $('p-inactive-banner');
    if (remEl) {
      if (info.inactiveDays >= 4 && info.inactiveDays < 900) {
        remEl.textContent = tr('p_inactive_reminder', { days: info.inactiveDays });
        remEl.classList.remove('hidden');
      } else {
        remEl.classList.add('hidden');
      }
    }

    // Smart Daily Digest
    var opName = tr('op_short_' + info.targetOp);
    var digestTxt;
    if (info.weeklyRounds === 0) {
      digestTxt = tr('p_digest_msg_empty', { name: info.name });
    } else if (info.acc >= 85 && (!info.weakestTable || info.weakestTable.accuracy >= 85)) {
      digestTxt = tr('p_digest_msg_great', { name: info.name, rounds: info.weeklyRounds, acc: info.acc, speed: info.avgSpd });
    } else {
      digestTxt = tr('p_digest_msg', { name: info.name, rounds: info.weeklyRounds, speed: info.avgSpd, table: info.targetTable, op: opName });
    }
    $('p-digest-text').textContent = digestTxt;
    $('p-kpi-acc-val').textContent = info.acc + '%';
    $('p-kpi-spd-val').textContent = info.avgSpd + 's';
    $('p-kpi-str-val').textContent = '🔥 ' + info.streak;

    var noteBox = $('p-teacher-note-box');
    if (noteBox) {
      if (info.teacherNote) {
        noteBox.innerHTML = '<strong>' + esc(tr('p_teacher_note_lbl')) + '</strong> ' + esc(info.teacherNote);
        noteBox.classList.remove('hidden');
      } else noteBox.classList.add('hidden');
    }

    var latestMsgPill = $('p-latest-msg-pill');
    var latestMsgTxt = $('p-latest-msg-text');
    if (latestMsgPill && latestMsgTxt) {
      var childThread = threadsList.find(function (t) { return t.studentUid === activeChildUid && t.lastMessage; }) || threadsList.find(function (t) { return t.lastMessage; });
      if (childThread && childThread.lastMessage) {
        latestMsgTxt.textContent = tr('qd_latest_msg_lbl') + ' ' + childThread.lastMessage;
        latestMsgPill.classList.remove('hidden');
      } else {
        latestMsgPill.classList.add('hidden');
      }
    }

    // 5-Min challenge links
    var chUrl = buildChallengeUrl(info);
    if ($('btn-p-ch5-launch')) $('btn-p-ch5-launch').href = chUrl;

    // 3-Day Weekly Checklist
    var cl = loadChecklist(activeChildUid);
    var clWrap = $('p-weekly-checklist');
    if (clWrap) {
      clWrap.innerHTML = [0, 1, 2].map(function (idx) {
        return '<button type="button" class="p-check-day' + (cl[idx] ? ' done' : '') + '" data-cl-idx="' + idx + '">' +
          '<span>' + (cl[idx] ? '✅' : '⬜') + '</span><span>' + esc(tr('p_plan_day' + (idx + 1))) + '</span></button>';
      }).join('');
      clWrap.querySelectorAll('[data-cl-idx]').forEach(function (b) {
        b.addEventListener('click', function () {
          var i = Number(b.getAttribute('data-cl-idx'));
          cl[i] = !cl[i];
          saveChecklist(activeChildUid, cl);
          renderOverview();
        });
      });
    }

    // 1-10 Table Diagnostic Grid
    var dg = $('p-diag-grid');
    if (dg) {
      dg.innerHTML = info.tables.map(function (t) {
        var cls = (t.attempts === 0 && !t.mastered) ? 'none' : (t.accuracy >= 85 ? 'good' : (t.accuracy >= 60 ? 'warn' : 'bad'));
        return '<button type="button" class="p-diag-tile ' + cls + '" data-trick-tbl="' + t.table + '">' +
          '×' + t.table + '<small>' + ((t.attempts === 0 && !t.mastered) ? '—' : (t.accuracy + '%')) + '</small></button>';
      }).join('');
      dg.querySelectorAll('[data-trick-tbl]').forEach(function (b) {
        b.addEventListener('click', function () {
          var tbl = Number(b.getAttribute('data-trick-tbl'));
          openTrickModal('mul', tbl, tr('op_short_mul') + ' ×' + tbl);
        });
      });
    }

    // Top 5 Missed Facts
    var ml = $('p-missed-list');
    if (ml) {
      ml.innerHTML = info.missed.length
        ? info.missed.map(function (m) {
            return '<button type="button" class="p-missed-btn" data-miss-a="' + m.a + '" data-miss-b="' + m.b + '">' +
              '<span dir="ltr">' + m.a + ' × ' + m.b + ' = ' + (m.a * m.b) + '</span>' +
              '<span class="t-badge red">×' + m.count + ' • 💡</span></button>';
          }).join('')
        : '<small style="color:var(--t-muted);font-weight:700;">' + esc(tr('p_diag_missed_empty')) + '</small>';
      ml.querySelectorAll('[data-miss-a]').forEach(function (b) {
        b.addEventListener('click', function () {
          var a = Number(b.getAttribute('data-miss-a')), bv = Number(b.getAttribute('data-miss-b'));
          openTrickModal('mul', a, a + ' × ' + bv + ' = ' + (a * bv));
        });
      });
    }

    // 7-Day Activity Bar Chart
    if (typeof global.Chart === 'function' && $('p-chart-7days')) {
      destroyChart7();
      var labels = info.last7Keys.map(function (iso) { return iso.slice(5); });
      var dataVals = info.last7Keys.map(function (iso) { return (info.byDay[iso] && info.byDay[iso].rounds) || 0; });
      chart7 = new global.Chart($('p-chart-7days'), {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [{
            label: tr('cal_rounds_short'),
            data: dataVals,
            backgroundColor: dataVals.map(function (v) { return v > 0 ? '#10b981' : 'rgba(148,163,184,0.35)'; }),
            borderRadius: 8
          }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
      });
    }
  }

  function printWeeklyCertificate() {
    if (!activeChildUid || !childrenData[activeChildUid]) return;
    var info = analyzeChild(childrenData[activeChildUid]);
    var rank = info.acc >= 90 ? tr('p_cert_rank_star') : (info.weeklyRounds >= 5 ? tr('p_cert_rank_hero') : tr('p_cert_rank_champ'));
    var html = '<div class="p-cert-sheet">' +
      '<div style="font-size:3rem;">🏆</div>' +
      '<h1 style="color:#1d4ed8;font-size:1.9rem;">' + esc(tr('p_cert_title')) + '</h1>' +
      '<p style="font-size:1rem;font-weight:700;color:#475569;">' + esc(tr('p_cert_sub')) + '</p>' +
      '<div style="font-size:2.3rem;font-weight:900;color:#0f172a;">' + esc(info.name) + '</div>' +
      '<div style="display:inline-block;margin:0 auto;padding:6px 18px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:900;">🌟 ' + esc(rank) + '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px;">' +
        '<div style="padding:14px;border:2px solid #e2e8f0;border-radius:14px;"><strong style="font-size:1.6rem;color:#059669;">' + info.acc + '%</strong><div>' + esc(tr('p_kpi_acc')) + '</div></div>' +
        '<div style="padding:14px;border:2px solid #e2e8f0;border-radius:14px;"><strong style="font-size:1.6rem;color:#2563eb;">' + info.weeklyRounds + '</strong><div>' + esc(tr('p_cert_rounds')) + '</div></div>' +
        '<div style="padding:14px;border:2px solid #e2e8f0;border-radius:14px;"><strong style="font-size:1.6rem;color:#d97706;">🔥 ' + info.streak + '</strong><div>' + esc(tr('p_kpi_streak')) + '</div></div>' +
      '</div>' +
      '<p style="margin-top:18px;font-weight:700;color:#64748b;">Dhihnius | ذِهْنيوس — ' + esc(Cal ? Cal.toIso(new Date()) : '') + '</p>' +
    '</div>';
    $('p-print-area').innerHTML = html;
    setTimeout(function () { window.print(); }, 100);
  }

  /* ---------------- Parent Calendar Tab ---------------- */
  function subscribeActiveChildCalendar() {
    calUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    calUnsubs = [];
    teacherCalEvents = [];
    if (!isCloudReady() || !activeChildUid || !childrenData[activeChildUid]) return;
    var classId = childrenData[activeChildUid].classId;
    var db = global.firebase && global.firebase.firestore ? global.firebase.firestore() : null;
    if (!db || !classId) return;
    var u = db.collection('classes').doc(classId).collection('calendar')
      .onSnapshot(function (snap) {
        var list = [];
        if (snap && !snap.empty) {
          snap.forEach(function (d) {
            var ev = d.data() || {};
            ev.id = d.id;
            if (!ev.studentUid || ev.studentUid === activeChildUid) list.push(ev);
          });
        }
        teacherCalEvents = list;
        renderCalendar();
      }, function () {});
    calUnsubs.push(u);
  }

  function renderCalendar() {
    if (!Cal || !$('p-cal-grid')) return;
    var lang = getLang();
    $('p-cal-title').textContent = calMode === 'week' ? Cal.getWeekTitle(calAnchor, lang) : Cal.getMonthTitle(calAnchor, lang);
    $('p-cal-weekdays').innerHTML = Cal.getWeekdayLabels(lang).map(function (w) { return '<div>' + esc(w) + '</div>'; }).join('');

    var info = (activeChildUid && childrenData[activeChildUid]) ? analyzeChild(childrenData[activeChildUid]) : { byDay: {} };
    var reminders = activeChildUid ? loadParentReminders(activeChildUid) : [];
    var cells = Cal.buildGridCells(calMode, calAnchor);

    $('p-cal-grid').innerHTML = cells.map(function (c) {
      var st = info.byDay[c.iso];
      var rounds = st ? st.rounds : 0;
      var lvl = rounds >= 2 ? 'high' : (rounds === 1 ? 'partial' : 'none');
      var evs = teacherCalEvents.filter(function (e) { return e.date === c.iso; })
        .concat(reminders.filter(function (r) { return r.date === c.iso; }));
      var pills = evs.slice(0, 2).map(function (e) {
        var tp = e.type === 'star' ? 'star' : (e.type === 'reminder' ? 'reminder' : 'task');
        return '<div class="cal-ev-pill ' + tp + '">' + esc(e.title) + '</div>';
      }).join('');
      return '<button type="button" class="cal-cell lvl-' + lvl + (c.inMonth ? '' : ' other-month') + (c.isToday ? ' today' : '') + '" data-p-day="' + c.iso + '">' +
        '<div class="cal-day-top"><span class="cal-day-num">' + c.day + '</span><span class="cal-day-dot ' + lvl + '"></span></div>' +
        (rounds ? '<div class="cal-day-stat">✅ ' + rounds + ' ' + esc(tr('cal_rounds_short')) + '</div>' : '') +
        pills + '</button>';
    }).join('');

    $('p-cal-grid').querySelectorAll('[data-p-day]').forEach(function (btn) {
      btn.addEventListener('click', function () { openParentDayModal(btn.getAttribute('data-p-day')); });
    });
  }

  function openParentDayModal(iso) {
    selectedCalDay = iso;
    $('p-cal-day-title').textContent = '📅 ' + iso;
    var info = (activeChildUid && childrenData[activeChildUid]) ? analyzeChild(childrenData[activeChildUid]) : { byDay: {} };
    var st = info.byDay[iso];
    $('p-cal-day-stats').textContent = tr('cal_day_stats_lbl') + ' ' + (st ? (st.rounds + ' ' + tr('cal_rounds_short') + ' • ' + Math.round(st.accSum / st.rounds) + '%') : tr('cal_none'));

    var reminders = activeChildUid ? loadParentReminders(activeChildUid) : [];
    var tEvs = teacherCalEvents.filter(function (e) { return e.date === iso; });
    var rEvs = reminders.filter(function (r) { return r.date === iso; });
    var html = tEvs.map(function (e) {
      return '<div class="t-mission-item"><span><strong>[' + esc(tr('cal_teacher_tag')) + ']</strong> ' + esc(e.title) + '</span></div>';
    }).join('') + rEvs.map(function (r) {
      return '<div class="t-mission-item"><span>⏰ ' + esc(r.title) + '</span><button type="button" class="t-btn sm danger" data-del-prem="' + esc(r.id) + '">🗑️</button></div>';
    }).join('');
    $('p-cal-day-events').innerHTML = html || '<small style="color:var(--t-muted);">' + esc(tr('cal_ev_none_day')) + '</small>';
    $('p-cal-day-events').querySelectorAll('[data-del-prem]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-del-prem');
        var next = loadParentReminders(activeChildUid).filter(function (x) { return x.id !== id; });
        saveParentReminders(activeChildUid, next);
        openParentDayModal(iso);
        renderCalendar();
      });
    });
    $('p-cal-rem-input').value = '';
    $('p-modal-cal-day').classList.remove('hidden');
  }

  /* ---------------- Safe Teacher <-> Parent Messaging Tab ---------------- */
  function subscribeThreads(uid) {
    var db = global.firebase && global.firebase.firestore ? global.firebase.firestore() : null;
    if (!db || !uid) return;
    var tu = db.collection('teacher_parent_threads')
      .where('parentUid', '==', uid)
      .onSnapshot(function (snap) {
        var list = [];
        var totalUnread = 0;
        if (snap && !snap.empty) {
          snap.forEach(function (d) {
            var item = d.data() || {};
            item.id = d.id;
            totalUnread += Number(item.unreadForParent || 0);
            list.push(item);
          });
        }
        list.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
        threadsList = list;
        var bdg = $('p-msg-unread-badge');
        if (bdg) {
          bdg.textContent = String(totalUnread);
          bdg.classList.toggle('hidden', totalUnread === 0);
        }
        renderThreadsList();
        renderOverview();
        if (!activeThreadId && list.length) selectThread(list[0].id);
      }, function () {});
    unsubs.push(tu);
  }

  function renderThreadsList() {
    var wrap = $('p-thread-list');
    if (!wrap) return;
    if (!threadsList.length) {
      wrap.innerHTML = '<small style="color:var(--t-muted);font-weight:700;padding:12px;">' + esc(tr('msg_no_threads')) + '</small>';
      $('p-chat-messages').innerHTML = '';
      $('p-chat-head-title').textContent = '—';
      $('btn-p-msg-ack').classList.add('hidden');
      return;
    }
    wrap.innerHTML = threadsList.map(function (t) {
      var u = Number(t.unreadForParent || 0);
      return '<button type="button" class="tp-thread-item' + (t.id === activeThreadId ? ' active' : '') + '" data-pick-th="' + esc(t.id) + '">' +
        '<div class="tp-thread-top"><span>👨‍🏫 ' + esc(t.teacherName || tr('msg_role_teacher')) + '</span>' + (u ? ('<span class="t-tab-badge">' + u + '</span>') : '') + '</div>' +
        '<div class="tp-thread-preview">' + esc(t.studentName || '') + (t.lastMessage ? (' • ' + esc(t.lastMessage)) : '') + '</div></button>';
    }).join('');
    wrap.querySelectorAll('[data-pick-th]').forEach(function (b) {
      b.addEventListener('click', function () { selectThread(b.getAttribute('data-pick-th')); });
    });
  }

  function selectThread(threadId) {
    activeThreadId = threadId;
    var th = threadsList.find(function (t) { return t.id === threadId; });
    if (!th) return;
    renderThreadsList();
    $('p-chat-head-title').textContent = '👨‍🏫 ' + (th.teacherName || tr('msg_role_teacher')) + ' — ' + (th.studentName || '');
    $('btn-p-msg-ack').classList.remove('hidden');

    if (msgUnsub) { try { msgUnsub(); } catch (e) {} msgUnsub = null; }
    var db = global.firebase && global.firebase.firestore ? global.firebase.firestore() : null;
    if (!db || !isCloudReady()) return;

    // Reset unread counter for parent
    if (Number(th.unreadForParent || 0) > 0) {
      db.collection('teacher_parent_threads').doc(threadId).set({ unreadForParent: 0 }, { merge: true }).catch(function () {});
    }

    msgUnsub = db.collection('teacher_parent_threads').doc(threadId).collection('messages')
      .orderBy('createdAt', 'asc')
      .onSnapshot(function (snap) {
        var box = $('p-chat-messages');
        if (!box) return;
        if (!snap || snap.empty) {
          box.innerHTML = '<small style="color:var(--t-muted);text-align:center;margin:auto;">' + esc(tr('msg_empty')) + '</small>';
          return;
        }
        var myUid = session && session.uid;
        var Emoji = global.DhihniusEmoji;
        box.innerHTML = snap.docs.map(function (d) {
          var m = d.data() || {};
          var mine = m.senderRole === 'parent';
          var dt = m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
          var rxHtml = (Emoji && Emoji.renderReactionsHtml) ? Emoji.renderReactionsHtml(d.id, m.reactions, myUid) : '';
          return '<div class="tp-bubble ' + (mine ? 'mine' : 'other') + '">' +
            '<span>' + esc(m.text || '') + '</span>' +
            '<div class="tp-bubble-meta"><small>' + esc(mine ? tr('msg_role_parent') : tr('msg_role_teacher')) + (dt ? (' • ' + dt) : '') + '</small>' +
            (mine ? ('<button type="button" class="tp-msg-del-btn" data-del-p-msg="' + esc(d.id) + '" title="' + esc(tr('msg_del_tip')) + '" aria-label="' + esc(tr('msg_del_tip')) + '">🗑️</button>') : '') +
            '</div>' + rxHtml + '</div>';
        }).join('');
        box.querySelectorAll('[data-del-p-msg]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var mid = btn.getAttribute('data-del-p-msg');
            if (!mid || !isCloudReady()) return;
            // Two-tap inline confirmation (zero browser confirm()!)
            if (!btn.classList.contains('confirming')) {
              btn.classList.add('confirming');
              btn.textContent = '✓';
              setTimeout(function () {
                if (btn.isConnected) { btn.classList.remove('confirming'); btn.textContent = '🗑️'; }
              }, 3000);
              return;
            }
            btn.disabled = true;
            db.collection('teacher_parent_threads').doc(threadId).collection('messages').doc(mid).delete()
              .then(function () {
                toast(tr('msg_deleted_ok'), 'success');
                return db.collection('teacher_parent_threads').doc(threadId).collection('messages').orderBy('createdAt', 'desc').limit(1).get();
              })
              .then(function (latestSnap) {
                var lastTxt = (latestSnap && !latestSnap.empty) ? String((latestSnap.docs[0].data() || {}).text || '').slice(0, 120) : '';
                return db.collection('teacher_parent_threads').doc(threadId).set({ lastMessage: lastTxt }, { merge: true });
              })
              .catch(function (err) {
                console.error('[MSG DELETE] parent err:', err);
                toast(tr('msg_del_err'), 'error');
                btn.disabled = false;
                btn.classList.remove('confirming');
                btn.textContent = '🗑️';
              });
          });
        });
        box.querySelectorAll('[data-rx-msg]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var mid = btn.getAttribute('data-rx-msg');
            var em = btn.getAttribute('data-rx-em');
            if (!mid || !em || !isCloudReady() || !myUid) return;
            var rxPath = {};
            rxPath['reactions.' + myUid] = em;
            db.collection('teacher_parent_threads').doc(threadId).collection('messages').doc(mid)
              .update(rxPath).catch(function (err) { console.warn('[MSG REACTION] parent err:', err); });
          });
        });
        box.scrollTop = box.scrollHeight;
      }, function (err) { console.warn('[MSG SNAPSHOT] parent err:', err); });
  }

  function sendParentChatMessage(text) {
    var clean = String(text || '').trim();
    if (!clean || !activeThreadId || !isCloudReady()) return;
    var db = global.firebase && global.firebase.firestore ? global.firebase.firestore() : null;
    var FV = global.firebase.firestore.FieldValue;
    if (!db) return;
    var thId = activeThreadId;
    var thRef = db.collection('teacher_parent_threads').doc(thId);
    var nowMs = Date.now();

    // Optimistic UI render so sent message appears INSTANTLY (0ms lag!)
    var box = $('p-chat-messages');
    if (box) {
      var emptyNote = box.querySelector('small:only-child');
      if (emptyNote && !box.querySelector('.tp-bubble')) box.innerHTML = '';
      var optEl = document.createElement('div');
      optEl.className = 'tp-bubble mine';
      optEl.setAttribute('data-pending-msg', String(nowMs));
      var dtStr = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      optEl.innerHTML = '<span>' + esc(clean.slice(0, 400)) + '</span><small>' + esc(tr('msg_role_parent')) + ' • ' + dtStr + '</small>';
      box.appendChild(optEl);
      box.scrollTop = box.scrollHeight;
    }

    thRef.set({
      lastMessage: clean.slice(0, 120),
      unreadForTeacher: FV.increment(1),
      updatedAt: nowMs
    }, { merge: true }).then(function () {
      return thRef.collection('messages').add({
        senderRole: 'parent',
        text: clean.slice(0, 400),
        reactions: {},
        createdAt: nowMs,
        read: false
      });
    }).catch(function (err) {
      console.error('[MSG SEND] parent err:', err);
      toast(tr('msg_err_send'), 'error');
      var pending = box && box.querySelector('[data-pending-msg="' + nowMs + '"]');
      if (pending) pending.remove();
    });
  }

  function renderManageChildrenList() {
    var list = $('p-manage-children-list');
    if (!list) return;
    var uids = Object.keys(childrenData);
    if (!uids.length) {
      list.innerHTML = '<small style="color:var(--t-muted);font-weight:700;">' + esc(tr('p_children_empty')) + '</small>';
      return;
    }
    list.innerHTML = uids.map(function (uid) {
      var d = childrenData[uid] || {};
      var nm = d.name || d.displayName || (d.profile && d.profile.name) || 'Child';
      var col = (d.profile && d.profile.avatarColor) || '#2563eb';
      var curGoal = Number(childGoals[uid] || 10);
      var goalPills = [5, 10, 15].map(function (m) {
        return '<button type="button" class="p-goal-pill' + (curGoal === m ? ' active' : '') + '" data-goal-uid="' + esc(uid) + '" data-goal-min="' + m + '">' + esc(tr('p_goal_min', { n: m })) + '</button>';
      }).join('');
      return '<div class="p-manage-row">' +
        '<div class="p-manage-top">' +
          '<span style="display:inline-flex;align-items:center;gap:8px;font-weight:900;"><span class="p-child-dot" style="background:' + esc(col) + '">' + esc(nm.slice(0, 1)) + '</span>' + esc(nm) + '</span>' +
          '<button type="button" class="t-btn danger sm" data-unlink-uid="' + esc(uid) + '">' + esc(tr('p_unlink_btn')) + '</button>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<small style="color:var(--t-muted);font-weight:800;">' + esc(tr('p_goal_lbl')) + '</small>' +
          '<div class="p-goal-pills">' + goalPills + '</div>' +
        '</div></div>';
    }).join('');

    list.querySelectorAll('[data-goal-uid]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-goal-uid');
        var min = Number(btn.getAttribute('data-goal-min'));
        if (!Auth || !Auth.saveParentChildGoal) return;
        childGoals[uid] = min;
        renderManageChildrenList();
        Auth.saveParentChildGoal(uid, min).then(function (res) {
          toast(res.message, res.ok ? 'success' : 'error');
        });
      });
    });
    list.querySelectorAll('[data-unlink-uid]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-unlink-uid');
        var d = childrenData[uid] || {};
        pendingUnlinkUid = uid;
        if ($('p-unlink-child-name')) $('p-unlink-child-name').textContent = d.name || d.displayName || 'Child';
        if ($('p-modal-unlink')) $('p-modal-unlink').classList.remove('hidden');
      });
    });
  }

  function openParentSettingsModal(scrollToManage) {
    if ($('p-name-input')) $('p-name-input').value = (session && session.displayName) || '';
    var gOnly = Auth && Auth.isGoogleOnlyUser && Auth.isGoogleOnlyUser();
    if ($('p-pwd-google-note')) $('p-pwd-google-note').classList.toggle('hidden', !gOnly);
    if ($('p-pwd-form')) $('p-pwd-form').classList.toggle('hidden', gOnly);
    if ($('p-reauth-box')) $('p-reauth-box').classList.add('hidden');
    if ($('p-reauth-pwd-wrap')) $('p-reauth-pwd-wrap').classList.toggle('hidden', gOnly);
    renderManageChildrenList();
    $('p-modal-settings').classList.remove('hidden');
    if (scrollToManage && $('p-manage-section')) {
      setTimeout(function () { $('p-manage-section').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    }
  }

  /* ---------------- Live Listeners ---------------- */
  function startLiveListeners(uid) {
    clearAllListeners();
    var db = global.firebase && global.firebase.firestore ? global.firebase.firestore() : null;
    if (!db || !uid) return;

    // 1. Parent doc -> children listeners
    var u1 = db.collection('dhihnius_users').doc(uid).onSnapshot(function (snap) {
      var data = (snap && snap.exists) ? (snap.data() || {}) : {};
      if (data.displayName || data.name) {
        session.displayName = data.displayName || data.name;
        if ($('p-parent-name')) $('p-parent-name').textContent = session.displayName;
      }
      childGoals = (data.childGoals && typeof data.childGoals === 'object') ? data.childGoals : {};
      childUnsubs.forEach(function (cu) { try { cu(); } catch (e) {} });
      childUnsubs = [];
      childrenData = {};
      var kids = Array.isArray(data.children) ? data.children : [];
      if (!kids.length) { activeChildUid = null; renderOverview(); renderCalendar(); return; }
      kids.forEach(function (kidUid) {
        var cu = db.collection('dhihnius_users').doc(kidUid).onSnapshot(function (ksnap) {
          if (ksnap && ksnap.exists) {
            var prevCls = childrenData[kidUid] && childrenData[kidUid].classId;
            childrenData[kidUid] = ksnap.data() || {};
            if (!activeChildUid) activeChildUid = kidUid;
            if (kidUid === activeChildUid && prevCls !== childrenData[kidUid].classId) subscribeActiveChildCalendar();
          }
          renderOverview();
          renderCalendar();
        }, function () {});
        childUnsubs.push(cu);
      });
    }, function () {});
    unsubs.push(u1);

    // 2. Pending link requests
    var u2 = db.collection('parent_requests').where('parentUid', '==', uid)
      .onSnapshot(function (snap) {
        var pending = [];
        if (snap && !snap.empty) {
          snap.forEach(function (d) {
            var rd = d.data() || {};
            if (rd.status === 'pending') pending.push(rd);
          });
        }
        var wrap = $('p-pending-wrap'), list = $('p-pending-list');
        if (!wrap || !list) return;
        wrap.classList.toggle('hidden', pending.length === 0);
        list.innerHTML = pending.map(function (r) {
          return '<div class="t-mission-item"><span dir="ltr">' + esc(r.childEmail) + '</span><span class="t-badge amber">⏳</span></div>';
        }).join('');
      }, function () {});
    unsubs.push(u2);

    // 3. Safe Teacher <-> Parent threads
    subscribeThreads(uid);
  }

  function switchTab(tabId) {
    activeTab = tabId;
    if (StateRestore) StateRestore.save('parent', { tab: tabId, entity: activeChildUid });
    document.querySelectorAll('[data-p-tab]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-p-tab') === tabId); });
    document.querySelectorAll('.p-view').forEach(function (v) { v.classList.toggle('active', v.id === 'p-view-' + tabId); });
    if (tabId === 'calendar') renderCalendar();
    if (tabId === 'overview') renderOverview();
  }

  function wireUI() {
    document.querySelectorAll('[data-p-tab]').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-p-tab')); });
    });
    if ($('btn-p-toggle-link')) $('btn-p-toggle-link').addEventListener('click', function () { linkCardManualOpen = !linkCardManualOpen; renderSwitcherAndEmpty(); });
    if ($('btn-p-hide-link')) $('btn-p-hide-link').addEventListener('click', function () { linkCardManualOpen = false; renderSwitcherAndEmpty(); });

    // 5-Min challenge copy link
    if ($('btn-p-ch5-share')) {
      $('btn-p-ch5-share').addEventListener('click', function () {
        if (!activeChildUid || !childrenData[activeChildUid]) return;
        copyText(buildChallengeUrl(analyzeChild(childrenData[activeChildUid])), tr('p_ch5_copied'));
      });
    }
    // Print weekly certificate
    if ($('btn-p-print-cert')) $('btn-p-print-cert').addEventListener('click', printWeeklyCertificate);
    // Praise badges
    document.querySelectorAll('[data-praise-key]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!activeChildUid || !Auth) return;
        var msg = tr(btn.getAttribute('data-praise-key'));
        Auth.sendPraiseBadgeToChild(activeChildUid, msg).then(function (res) {
          toast(res.message, res.ok ? 'success' : 'error');
        });
      });
    });
    // Trick modal close
    if ($('btn-p-close-trick')) $('btn-p-close-trick').addEventListener('click', function () { $('p-modal-trick').classList.add('hidden'); });
    if ($('p-modal-trick')) $('p-modal-trick').addEventListener('click', function (e) { if (e.target === $('p-modal-trick')) $('p-modal-trick').classList.add('hidden'); });

    // Calendar toolbar
    document.querySelectorAll('[data-p-cal-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        calMode = b.getAttribute('data-p-cal-mode');
        document.querySelectorAll('[data-p-cal-mode]').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderCalendar();
      });
    });
    if ($('btn-p-cal-prev')) $('btn-p-cal-prev').addEventListener('click', function () {
      calAnchor = calMode === 'week' ? Cal.addDays(calAnchor, -7) : new Date(calAnchor.getFullYear(), calAnchor.getMonth() - 1, 1);
      renderCalendar();
    });
    if ($('btn-p-cal-next')) $('btn-p-cal-next').addEventListener('click', function () {
      calAnchor = calMode === 'week' ? Cal.addDays(calAnchor, 7) : new Date(calAnchor.getFullYear(), calAnchor.getMonth() + 1, 1);
      renderCalendar();
    });
    if ($('btn-p-cal-today')) $('btn-p-cal-today').addEventListener('click', function () { calAnchor = new Date(); renderCalendar(); });
    if ($('btn-p-close-cal-day')) $('btn-p-close-cal-day').addEventListener('click', function () { $('p-modal-cal-day').classList.add('hidden'); });
    if ($('p-cal-rem-form')) {
      $('p-cal-rem-form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!selectedCalDay || !activeChildUid) return;
        var val = $('p-cal-rem-input').value.trim();
        if (!val) return;
        var list = loadParentReminders(activeChildUid);
        list.push({ id: 'rem_' + Date.now(), date: selectedCalDay, type: 'reminder', title: val });
        saveParentReminders(activeChildUid, list);
        toast(tr('cal_ev_saved'), 'success');
        openParentDayModal(selectedCalDay);
        renderCalendar();
      });
    }

    // Messaging form, emoji picker & ack
    if (global.DhihniusEmoji && $('btn-p-emoji') && $('p-chat-input')) {
      global.DhihniusEmoji.attachPicker($('btn-p-emoji'), $('p-chat-input'));
    }
    if ($('p-chat-form')) {
      $('p-chat-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var val = $('p-chat-input').value.trim();
        if (!val) return;
        $('p-chat-input').value = '';
        sendParentChatMessage(val);
      });
    }
    if ($('btn-p-msg-ack')) {
      $('btn-p-msg-ack').addEventListener('click', function () { sendParentChatMessage(tr('msg_ack_text')); });
    }

    // Password eye toggles, lang/theme/logout/link/settings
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
      $('btn-p-logout').addEventListener('click', function () { clearAllListeners(); if (Auth) Auth.logoutToEntry(); });
    }
    if ($('btn-p-modal-logout')) {
      $('btn-p-modal-logout').addEventListener('click', function () { clearAllListeners(); if (Auth) Auth.logoutToEntry(); });
    }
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
    if ($('btn-p-settings')) $('btn-p-settings').addEventListener('click', function () { openParentSettingsModal(false); });
    if ($('btn-p-quick-praise')) $('btn-p-quick-praise').addEventListener('click', function () {
      switchTab('overview');
      setTimeout(function () {
        var box = document.querySelector('.p-praise-grid');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
    });
    if ($('btn-p-open-latest-msg')) $('btn-p-open-latest-msg').addEventListener('click', function () {
      switchTab('messages');
      var th = threadsList.find(function (t) { return t.studentUid === activeChildUid; }) || threadsList[0];
      if (th) selectThread(th.id);
    });
    if ($('btn-p-manage-children')) $('btn-p-manage-children').addEventListener('click', function () { openParentSettingsModal(true); });
    if ($('btn-p-close-settings')) $('btn-p-close-settings').addEventListener('click', function () { $('p-modal-settings').classList.add('hidden'); });
    if ($('p-modal-settings')) $('p-modal-settings').addEventListener('click', function (e) { if (e.target === $('p-modal-settings')) $('p-modal-settings').classList.add('hidden'); });
    if ($('btn-p-unlink-cancel')) $('btn-p-unlink-cancel').addEventListener('click', function () { pendingUnlinkUid = null; $('p-modal-unlink').classList.add('hidden'); });
    if ($('p-modal-unlink')) $('p-modal-unlink').addEventListener('click', function (e) { if (e.target === $('p-modal-unlink')) { pendingUnlinkUid = null; $('p-modal-unlink').classList.add('hidden'); } });
    if ($('btn-p-unlink-confirm')) {
      $('btn-p-unlink-confirm').addEventListener('click', function () {
        if (!pendingUnlinkUid || !Auth || !Auth.unlinkChildFromParent) return;
        var uidToUnlink = pendingUnlinkUid;
        pendingUnlinkUid = null;
        $('p-modal-unlink').classList.add('hidden');
        Auth.unlinkChildFromParent(uidToUnlink).then(function (res) {
          toast(res.message, res.ok ? 'success' : 'error');
          if (res.ok) {
            delete childrenData[uidToUnlink];
            if (activeChildUid === uidToUnlink) activeChildUid = Object.keys(childrenData)[0] || null;
            renderManageChildrenList();
            renderOverview();
            renderCalendar();
          }
        });
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        ['p-modal-settings', 'p-modal-unlink', 'p-modal-trick', 'p-modal-cal-day'].forEach(function (mid) {
          if ($(mid) && !$(mid).classList.contains('hidden')) $(mid).classList.add('hidden');
        });
        pendingUnlinkUid = null;
      }
    });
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
    if (Auth && typeof Auth.registerCleanupListener === 'function') Auth.registerCleanupListener(clearAllListeners);
  }

  function boot() {
    session = Auth ? Auth.getSession() : null;
    if (I18n) {
      I18n.applyTranslations(document);
      I18n.onChange(function () {
        renderOverview();
        renderCalendar();
        renderThreadsList();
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
          if (st.tab && ['overview', 'calendar', 'messages'].indexOf(st.tab) !== -1) switchTab(st.tab);
          StateRestore.restoreScroll(st.scrollY);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
