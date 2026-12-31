/* =========================================================
   js/emoji_picker.js — Lightweight Zero-Dependency Emoji Picker
   + Message Reactions helper shared by Teacher & Parent messaging
   ========================================================= */
(function (global) {
  'use strict';

  var EMOJIS = [
    '😊', '👏', '🌟', '💪', '🎉', '❤️',
    '👍', '🥇', '🏆', '🧠', '📚', '✅',
    '⏰', '🙏', '😍', '🤝', '⚡', '🔥',
    '🎯', '❓', '✍️', '✨', '🌈', '🥳'
  ];

  var QUICK_REACTIONS = ['👍', '❤️', '🌟', '👏'];
  var openPop = null;

  function closeOpen() {
    if (openPop) {
      openPop.classList.add('hidden');
      openPop = null;
    }
  }

  function insertAtCursor(inputEl, text) {
    if (!inputEl) return;
    inputEl.focus();
    var start = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : inputEl.value.length;
    var end = typeof inputEl.selectionEnd === 'number' ? inputEl.selectionEnd : inputEl.value.length;
    var before = inputEl.value.slice(0, start);
    var after = inputEl.value.slice(end);
    inputEl.value = before + text + after;
    var nextPos = start + text.length;
    try { inputEl.setSelectionRange(nextPos, nextPos); } catch (e) {}
  }

  function attachPicker(btnEl, inputEl) {
    if (!btnEl || !inputEl) return;
    var wrap = btnEl.closest('.tp-composer-wrap') || btnEl.parentElement;
    if (!wrap) return;
    wrap.style.position = 'relative';

    var pop = document.createElement('div');
    pop.className = 'tp-emoji-pop hidden';
    pop.setAttribute('role', 'listbox');
    pop.innerHTML = EMOJIS.map(function (em) {
      return '<button type="button" class="tp-emoji-cell" data-em="' + em + '">' + em + '</button>';
    }).join('');
    wrap.appendChild(pop);

    pop.addEventListener('click', function (e) {
      var cell = e.target && e.target.closest ? e.target.closest('.tp-emoji-cell') : null;
      if (!cell) return;
      e.preventDefault();
      e.stopPropagation();
      insertAtCursor(inputEl, cell.getAttribute('data-em'));
      closeOpen();
    });

    btnEl.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var willOpen = pop.classList.contains('hidden');
      closeOpen();
      if (willOpen) {
        pop.classList.remove('hidden');
        openPop = pop;
      }
    });
  }

  function renderReactionsHtml(msgId, reactionsMap, myUid) {
    var map = (reactionsMap && typeof reactionsMap === 'object') ? reactionsMap : {};
    var counts = {};
    Object.keys(map).forEach(function (uid) {
      var em = map[uid];
      if (!em) return;
      counts[em] = (counts[em] || 0) + 1;
    });
    var pills = Object.keys(counts).map(function (em) {
      var mine = myUid && map[myUid] === em;
      return '<span class="tp-rx-pill' + (mine ? ' mine' : '') + '">' + em + (counts[em] > 1 ? (' ' + counts[em]) : '') + '</span>';
    }).join('');
    var bar = QUICK_REACTIONS.map(function (em) {
      return '<button type="button" class="tp-rx-btn" data-rx-msg="' + msgId + '" data-rx-em="' + em + '" aria-label="' + em + '">' + em + '</button>';
    }).join('');
    return '<div class="tp-rx-row">' +
      (pills ? ('<span class="tp-rx-pills">' + pills + '</span>') : '') +
      '<span class="tp-rx-bar">' + bar + '</span>' +
    '</div>';
  }

  document.addEventListener('click', function (e) {
    if (openPop && !e.target.closest('.tp-emoji-pop') && !e.target.closest('.tp-emoji-trigger')) {
      closeOpen();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeOpen();
  });

  global.DhihniusEmoji = {
    EMOJIS: EMOJIS,
    QUICK_REACTIONS: QUICK_REACTIONS,
    attachPicker: attachPicker,
    renderReactionsHtml: renderReactionsHtml,
    closeOpen: closeOpen
  };
})(window);
