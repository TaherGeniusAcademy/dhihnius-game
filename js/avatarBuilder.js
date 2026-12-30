/* =========================================================
   js/avatarBuilder.js — Expanded Custom Avatar Studio Spec
   10 Standing Anthropomorphic Animals + 8 Upright Robots + Classic
   Shared seamlessly by BOTH 2D Canvas (4-angle turntable)
   and Three.js 3D (smooth 360° drag rotation)
   ========================================================= */
(function (global) {
  'use strict';

  const SPECIES_GROUPS = [
    {
      id: 'animals',
      label: 'حيوانات واقفة 🐾',
      items: [
        { id: 'cat',     label: 'قط واقف',     icon: '🐱', preset: { headShape: 'cat',   ears: 'cat',      eyes: 'cute',   headgear: 'none',  backProp: 'cat-tail',    skinColor: '#ffb703', outfitColor: '#2d8cff', secondaryColor: '#fff4e6', shoeColor: '#1e293b' } },
        { id: 'dog',     label: 'كلب واقف',    icon: '🐶', preset: { headShape: 'round', ears: 'human',    eyes: 'happy',  headgear: 'none',  backProp: 'cat-tail',    skinColor: '#d4a373', outfitColor: '#e85d04', secondaryColor: '#fef3c7', shoeColor: '#6c3430' } },
        { id: 'bunny',   label: 'أرنب واقف',   icon: '🐰', preset: { headShape: 'round', ears: 'bunny',    eyes: 'cute',   headgear: 'none',  backProp: 'bunny-tail',  skinColor: '#f8fafc', outfitColor: '#ff66a3', secondaryColor: '#ffe0f0', shoeColor: '#ff5470' } },
        { id: 'bear',    label: 'دب واقف',     icon: '🐻', preset: { headShape: 'bear',  ears: 'bear',     eyes: 'cute',   headgear: 'none',  backProp: 'bunny-tail',  skinColor: '#a47148', outfitColor: '#2b8a3e', secondaryColor: '#f3d5b5', shoeColor: '#583101' } },
        { id: 'panda',   label: 'باندا واقف',  icon: '🐼', preset: { headShape: 'bear',  ears: 'bear',     eyes: 'cute',   headgear: 'none',  backProp: 'bunny-tail',  skinColor: '#f8fafc', outfitColor: '#1e293b', secondaryColor: '#e2e8f0', shoeColor: '#111827' } },
        { id: 'fox',     label: 'ثعلب واقف',   icon: '🦊', preset: { headShape: 'cat',   ears: 'cat',      eyes: 'wink',   headgear: 'none',  backProp: 'fox-tail',    skinColor: '#ff7b29', outfitColor: '#0ca678', secondaryColor: '#fff4e6', shoeColor: '#4a3525' } },
        { id: 'lion',    label: 'أسد واقف',    icon: '🦁', preset: { headShape: 'bear',  ears: 'bear',     eyes: 'happy',  headgear: 'crown', backProp: 'cat-tail',    skinColor: '#f5b700', outfitColor: '#c92a2a', secondaryColor: '#b45309', shoeColor: '#5c3300' } },
        { id: 'penguin', label: 'بطريق واقف',  icon: '🐧', preset: { headShape: 'round', ears: 'none',     eyes: 'cute',   headgear: 'none',  backProp: 'none',        skinColor: '#1e293b', outfitColor: '#0f172a', secondaryColor: '#ffffff', shoeColor: '#ff9b26' } },
        { id: 'frog',    label: 'ضفدع واقف',   icon: '🐸', preset: { headShape: 'round', ears: 'none',     eyes: 'happy',  headgear: 'none',  backProp: 'none',        skinColor: '#40c057', outfitColor: '#2f9e44', secondaryColor: '#d3f9d8', shoeColor: '#ff9b26' } },
        { id: 'dino',    label: 'ديناصور واقف',icon: '🦖', preset: { headShape: 'round', ears: 'none',     eyes: 'stars',  headgear: 'none',  backProp: 'dragon-tail', skinColor: '#20c997', outfitColor: '#087f5b', secondaryColor: '#ffd43b', shoeColor: '#ff7b29' } }
      ]
    },
    {
      id: 'robots',
      label: 'روبوتات 🤖',
      items: [
        { id: 'bot-classic',  label: 'روبوت كلاسيكي', icon: '🤖', preset: { headShape: 'cube',  ears: 'antennas', eyes: 'visor',  headgear: 'none',  backProp: 'jetpack', skinColor: '#94a3b8', outfitColor: '#475569', secondaryColor: '#38bdf8', shoeColor: '#1e293b' } },
        { id: 'bot-astro',    label: 'روبوت فضائي',   icon: '👨‍🚀',preset:{ headShape: 'round', ears: 'antennas', eyes: 'visor',  headgear: 'none',  backProp: 'jetpack', skinColor: '#f1f5f9', outfitColor: '#e2e8f0', secondaryColor: '#22d3ee', shoeColor: '#6741d9' } },
        { id: 'bot-ninja',    label: 'روبوت نينجا',   icon: '🥷', preset: { headShape: 'cube',  ears: 'none',     eyes: 'visor',  headgear: 'none',  backProp: 'cape',    skinColor: '#1e293b', outfitColor: '#0f172a', secondaryColor: '#ec4899', shoeColor: '#3b0764' } },
        { id: 'bot-mecha',    label: 'روبوت ميكا',    icon: '🦾', preset: { headShape: 'cube',  ears: 'horns',    eyes: 'visor',  headgear: 'spiky', backProp: 'wings',   skinColor: '#cbd5e1', outfitColor: '#dc2626', secondaryColor: '#ffd43b', shoeColor: '#1e3a8a' } },
        { id: 'bot-orb',      label: 'روبوت كروي',    icon: '⚪', preset: { headShape: 'round', ears: 'antennas', eyes: 'happy',  headgear: 'none',  backProp: 'jetpack', skinColor: '#e0f2fe', outfitColor: '#38bdf8', secondaryColor: '#0284c7', shoeColor: '#0f172a' } },
        { id: 'bot-royal',    label: 'روبوت ملكي',    icon: '👑', preset: { headShape: 'cube',  ears: 'antennas', eyes: 'stars',  headgear: 'crown', backProp: 'cape',    skinColor: '#ffd43b', outfitColor: '#d97706', secondaryColor: '#7c3aed', shoeColor: '#451a03' } },
        { id: 'bot-explorer', label: 'روبوت مستكشف',  icon: '🔭', preset: { headShape: 'cube',  ears: 'human',    eyes: 'shades', headgear: 'cap',   backProp: 'jetpack', skinColor: '#a3e635', outfitColor: '#4d7c0f', secondaryColor: '#fde047', shoeColor: '#422006' } },
        { id: 'bot-neon',     label: 'روبوت نيون',    icon: '⚡', preset: { headShape: 'alien', ears: 'antennas', eyes: 'visor',  headgear: 'none',  backProp: 'wings',   skinColor: '#0f172a', outfitColor: '#1e1b4b', secondaryColor: '#06b6d4', shoeColor: '#ec4899' } }
      ]
    },
    {
      id: 'classic',
      label: 'كلاسيكي ⭐',
      items: [
        { id: 'classic', label: 'بطل كلاسيكي', icon: '🦸', preset: { headShape: 'round', ears: 'human', eyes: 'cute', headgear: 'crown', backProp: 'cape', skinColor: '#ffe4c4', outfitColor: '#2d8cff', secondaryColor: '#ffd43b', shoeColor: '#ff9b26' } }
      ]
    }
  ];

  const ALL_SPECIES = [];
  SPECIES_GROUPS.forEach(function (g) {
    g.items.forEach(function (it) { ALL_SPECIES.push(it); });
  });

  const OPTIONS = {
    headShape: [
      { id: 'round', label: 'دائري',      icon: '😊' },
      { id: 'cube',  label: 'روبوت مربع', icon: '🤖' },
      { id: 'cat',   label: 'قطة',        icon: '🐱' },
      { id: 'bear',  label: 'دب',         icon: '🐻' },
      { id: 'star',  label: 'نجمة',       icon: '⭐' },
      { id: 'alien', label: 'فضائي',      icon: '👽' }
    ],
    ears: [
      { id: 'none',     label: 'بدون',         icon: '🚫' },
      { id: 'human',    label: 'عادية',        icon: '👂' },
      { id: 'cat',      label: 'أذنا قطة',     icon: '🐱' },
      { id: 'bunny',    label: 'أرنب طويل',    icon: '🐰' },
      { id: 'bear',     label: 'أذنا دب',      icon: '🐻' },
      { id: 'elf',      label: 'أذنا جني',     icon: '🧝' },
      { id: 'antennas', label: 'هوائي روبوت',  icon: '📡' },
      { id: 'horns',    label: 'قرنان صغيران', icon: '😈' }
    ],
    eyes: [
      { id: 'cute',   label: 'لطيفة',       icon: '🙂' },
      { id: 'happy',  label: 'سعيدة',       icon: '😄' },
      { id: 'shades', label: 'نظارة شمسية', icon: '😎' },
      { id: 'stars',  label: 'عيون نجمية',  icon: '🤩' },
      { id: 'visor',  label: 'شاشة روبوت',  icon: '🥽' },
      { id: 'wink',   label: 'غمز',         icon: '😉' }
    ],
    headgear: [
      { id: 'none',       label: 'بدون',       icon: '🚫' },
      { id: 'smooth',     label: 'ناعم',       icon: '🧑' },
      { id: 'spiky',      label: 'شائك',       icon: '🦔' },
      { id: 'curly',      label: 'مجعد',       icon: '🌀' },
      { id: 'crown',      label: 'تاج ملكي',   icon: '👑' },
      { id: 'cap',        label: 'قبعة رياضية',icon: '🧢' },
      { id: 'wizard',     label: 'قبعة ساحر',  icon: '🧙' },
      { id: 'graduation', label: 'تخرج',       icon: '🎓' }
    ],
    legLength: [
      { id: 'short',  label: 'قصيرتان',  icon: 'S' },
      { id: 'medium', label: 'متوسطتان', icon: 'M' },
      { id: 'long',   label: 'طويلتان',  icon: 'L' }
    ],
    bodyStyle: [
      { id: 'slim',    label: 'نحيف',       icon: '🧍' },
      { id: 'classic', label: 'عادي',       icon: '🙂' },
      { id: 'chubby',  label: 'لطيف ممتلئ', icon: '🧸' }
    ],
    backProp: [
      { id: 'none',        label: 'بدون',          icon: '🚫' },
      { id: 'cat-tail',    label: 'ذيل قطة',       icon: '🐈' },
      { id: 'fox-tail',    label: 'ذيل ثعلب كثيف', icon: '🦊' },
      { id: 'bunny-tail',  label: 'ذيل أرنب كروي', icon: '🐇' },
      { id: 'dragon-tail', label: 'ذيل تنين',      icon: '🐉' },
      { id: 'wings',       label: 'أجنحة ملائكية', icon: '🪽' },
      { id: 'cape',        label: 'عباءة بطل',     icon: '🧣' },
      { id: 'jetpack',     label: 'حقيبة نفاثة',   icon: '🚀' }
    ]
  };

  const COLOR_SWATCHES = {
    skinColor:      ['#ffe4c4', '#f8d7b6', '#e0ac69', '#a47148', '#f8fafc', '#40c057', '#ffb703', '#94a3b8'],
    outfitColor:    ['#2d8cff', '#16c47f', '#ff5470', '#845ef7', '#ff9b26', '#1e293b', '#dc2626', '#0f172a'],
    secondaryColor: ['#ffd43b', '#38bdf8', '#ff66a3', '#ffffff', '#63e6be', '#ec4899', '#a855f7', '#06b6d4'],
    shoeColor:      ['#ff9b26', '#1e293b', '#c92a2a', '#2d8cff', '#0ca678', '#6741d9', '#f1f5f9', '#583101']
  };

  function pickRand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function findSpecies(id) {
    return ALL_SPECIES.find(function (s) { return s.id === id; }) || ALL_SPECIES[ALL_SPECIES.length - 1];
  }

  function createDefault() {
    return {
      species: 'classic',
      headShape: 'round',
      ears: 'human',
      eyes: 'cute',
      headgear: 'crown',
      legLength: 'medium',
      bodyStyle: 'classic',
      backProp: 'cape',
      skinColor: '#ffe4c4',
      outfitColor: '#2d8cff',
      secondaryColor: '#ffd43b',
      shoeColor: '#ff9b26'
    };
  }

  function normalize(obj) {
    const def = createDefault();
    if (!obj || typeof obj !== 'object') return def;
    const out = {};
    Object.keys(def).forEach(function (k) { out[k] = obj[k] || def[k]; });
    return out;
  }

  function applySpeciesPreset(draft, speciesId) {
    const sp = findSpecies(speciesId);
    const next = Object.assign({}, draft || createDefault(), sp.preset, { species: sp.id });
    return next;
  }

  function randomize() {
    const sp = pickRand(ALL_SPECIES);
    const base = applySpeciesPreset(createDefault(), sp.id);
    base.legLength = pickRand(OPTIONS.legLength).id;
    base.bodyStyle = pickRand(OPTIONS.bodyStyle).id;
    if (Math.random() > 0.45) base.headgear = pickRand(OPTIONS.headgear).id;
    if (Math.random() > 0.5) base.eyes = pickRand(OPTIONS.eyes).id;
    return base;
  }

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.AvatarBuilder = {
    SPECIES_GROUPS: SPECIES_GROUPS,
    ALL_SPECIES: ALL_SPECIES,
    OPTIONS: OPTIONS,
    COLOR_SWATCHES: COLOR_SWATCHES,
    findSpecies: findSpecies,
    createDefault: createDefault,
    normalize: normalize,
    applySpeciesPreset: applySpeciesPreset,
    randomize: randomize
  };
})(window);
