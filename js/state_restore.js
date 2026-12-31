/* =========================================================
   js/state_restore.js — Preserves Exact View, Active Tab,
   Selected Entity (Class/Child ID) & Scroll Position on Reload
   ========================================================= */
(function (global) {
  'use strict';

  function keyFor(pageId) {
    return 'dhihnius_view_state_v1_' + (pageId || (global.location && global.location.pathname) || 'page');
  }

  function readHashParams() {
    var out = {};
    try {
      var h = (global.location && global.location.hash) ? global.location.hash.replace(/^#/, '') : '';
      if (!h) return out;
      h.split('&').forEach(function (pair) {
        var idx = pair.indexOf('=');
        if (idx === -1) return;
        var k = decodeURIComponent(pair.slice(0, idx));
        var v = decodeURIComponent(pair.slice(idx + 1));
        if (k) out[k] = v;
      });
    } catch (e) {}
    return out;
  }

  function writeHashParams(obj) {
    try {
      var parts = [];
      if (obj.tab) parts.push('tab=' + encodeURIComponent(String(obj.tab)));
      if (obj.entity) parts.push('entity=' + encodeURIComponent(String(obj.entity)));
      var nextHash = parts.length ? ('#' + parts.join('&')) : '';
      if (global.history && global.history.replaceState) {
        var base = global.location.pathname + global.location.search;
        global.history.replaceState(null, '', base + nextHash);
      }
    } catch (e) {}
  }

  var StateRestore = {
    load: function (pageId) {
      var saved = { tab: null, entity: null, scrollY: 0 };
      try {
        var raw = sessionStorage.getItem(keyFor(pageId));
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            saved.tab = parsed.tab || null;
            saved.entity = parsed.entity || null;
            saved.scrollY = Number(parsed.scrollY || 0) || 0;
          }
        }
      } catch (e) {}
      var h = readHashParams();
      if (h.tab) saved.tab = h.tab;
      if (h.entity) saved.entity = h.entity;
      return saved;
    },

    save: function (pageId, patch) {
      var cur = this.load(pageId);
      var next = {
        tab: (patch && patch.tab !== undefined) ? patch.tab : cur.tab,
        entity: (patch && patch.entity !== undefined) ? patch.entity : cur.entity,
        scrollY: (patch && patch.scrollY !== undefined) ? Number(patch.scrollY || 0) : Number(global.scrollY || cur.scrollY || 0)
      };
      try { sessionStorage.setItem(keyFor(pageId), JSON.stringify(next)); } catch (e) {}
      writeHashParams(next);
      return next;
    },

    bindScrollTracking: function (pageId) {
      var self = this;
      var timer = null;
      var saveScroll = function () {
        try {
          var cur = self.load(pageId);
          cur.scrollY = Number(global.scrollY || 0);
          sessionStorage.setItem(keyFor(pageId), JSON.stringify(cur));
        } catch (e) {}
      };
      global.addEventListener('scroll', function () {
        clearTimeout(timer);
        timer = setTimeout(saveScroll, 180);
      }, { passive: true });
      global.addEventListener('beforeunload', saveScroll);
    },

    restoreScroll: function (scrollY) {
      var y = Number(scrollY || 0);
      if (y <= 10) return;
      requestAnimationFrame(function () {
        setTimeout(function () {
          try { global.scrollTo({ top: y, behavior: 'auto' }); } catch (e) { global.scrollTo(0, y); }
        }, 120);
      });
    },

    clear: function (pageId) {
      try { sessionStorage.removeItem(keyFor(pageId)); } catch (e) {}
    }
  };

  global.DhihniusStateRestore = StateRestore;
})(window);
