/* =========================================================
   js/shop.js — Mega Rewards Shop (80 Items: 20 × 4),
   Local Accounts + Delete, Daily Mini-Missions, UI Themes,
   Smart Mistake Recall, Mastery Badges & localStorage Persistence
   ========================================================= */
(function (global) {
  'use strict';

  const LEGACY_STORAGE_KEY = 'mulAcademy_state_v2';
  const LEGACY_KEY = 'mulAcademy_state_v1';

  function getAuthRef() {
    return global.DhihniusAuth || null;
  }

  function getStorageKey() {
    const auth = getAuthRef();
    if (auth && typeof auth.getScopedKey === 'function') {
      return auth.getScopedKey('state_v2');
    }
    return 'dhihnius_local_state_v2';
  }

  function isCloudSessionActive() {
    const auth = getAuthRef();
    return Boolean(auth && typeof auth.getSessionMode === 'function' && auth.getSessionMode() === 'cloud');
  }

  const RARITY_LABELS = {
    common: 'عادي',
    rare: 'نادر',
    legendary: 'أسطوري'
  };

  /* Helper to make color entries concise & uniform for 2D + 3D */
  function themeItem(id, name, desc, price, rarity, icon, style, primary, secondary, accent, face, belly, limb, shoe) {
    return {
      id: id, name: name, desc: desc, price: price, rarity: rarity, icon: icon,
      colors: { style: style, primary: primary, secondary: secondary, accent: accent, face: face, belly: belly, limb: limb, shoe: shoe }
    };
  }

  function stageItem(id, name, desc, price, rarity, icon, skyTop, skyBot, ground, platform, accent, motif) {
    return {
      id: id, name: name, desc: desc, price: price, rarity: rarity, icon: icon,
      palette: { skyTop: skyTop, skyBot: skyBot, ground: ground, platform: platform, accent: accent, motif: motif }
    };
  }

  /* ==================== 80-ITEM UNIFIED CATALOG (20 × 4) ==================== */
  const CATALOG = {
    /* ---------- 20 Character Models / Themes ---------- */
    themes: [
      themeItem('sky-hero',         'بطل السماء',      'سماوي مشرق مع نجمة ذهبية.',          0,   'common',    '🦸', 'hero',      '#2d8cff', '#ffd43b', '#ff6b6b', '#ffe4c4', '#ffffff', '#1d6ce0', '#ff9b26'),
      themeItem('golden-robot',     'الروبوت الذهبي',  'درع معدني ذهبي وهوائي ضوئي.',        35,  'common',    '🤖', 'robot',     '#f5b700', '#38bdf8', '#ff5470', '#24344d', '#ffe066', '#c98a00', '#334155'),
      themeItem('emerald-ninja',    'نينجا الزمرد',    'زي زمردي رشيق وعصابة بطل.',          40,  'common',    '🥷', 'ninja',     '#0ca678', '#1e293b', '#ff5470', '#f8d7b6', '#1f2937', '#087f5b', '#111827'),
      themeItem('candy-pop',        'حلوى البوب',      'ألوان وردية حلوة وبهجة كبيرة.',      40,  'common',    '🍬', 'hero',      '#ff66a3', '#ffe066', '#63e6be', '#ffe8d6', '#fff0f6', '#e64980', '#ffd43b'),
      themeItem('mint-slime',       'هلام النعناع',    'شخصية مرنة بلون النعناع المنعش.',    45,  'common',    '🫧', 'slime',     '#38d9a9', '#c3fae8', '#0ca678', '#e6fcf5', '#96f2d7', '#20c997', '#087f5b'),
      themeItem('desert-falcon',    'صقر الصحراء',     'ألوان رملية ذهبية وريش قوي.',        50,  'common',    '🦅', 'bird',      '#d99b26', '#7f4f24', '#ffbe0b', '#fff3d6', '#f4e4c1', '#b07d1e', '#5c3d1e'),
      themeItem('solar-panda',      'باندا الشمس',     'باندا لطيفة بلمسات ذهبية مشرقة.',    55,  'common',    '🐼', 'panda',     '#f8fafc', '#1e293b', '#ffd43b', '#ffffff', '#e2e8f0', '#1e293b', '#f59f00'),
      themeItem('ocean-diver',      'غواص المحيط',     'بدلة غوص فيروزية وقناع لامع.',       70,  'rare',      '🤿', 'astronaut', '#0096c7', '#ff9b26', '#90e0ef', '#023e8a', '#caf0f8', '#0077b6', '#f77f00'),
      themeItem('jungle-tiger',     'نمر الأدغال',     'برتقالي مخطط وشجاعة كبيرة.',         75,  'rare',      '🐯', 'fox',       '#ff8c1a', '#2b2d42', '#ffd43b', '#fff3e0', '#fff8e7', '#e07200', '#2b2d42'),
      themeItem('royal-guard',      'الحارس الملكي',   'أحمر ملكي مع أزرار ذهبية أنيقة.',    80,  'rare',      '💂', 'hero',      '#c92a2a', '#ffd43b', '#1c7ed6', '#ffe4c4', '#ffffff', '#991b1b', '#1f2937'),
      themeItem('ice-prince',       'أمير الجليد',     'بلورات زرقاء باردة وبريق ثلجي.',     85,  'rare',      '❄️', 'crystal',   '#74c0fc', '#e7f5ff', '#339af0', '#e7f5ff', '#ffffff', '#4dabf7', '#1971c2'),
      themeItem('cosmic-astronaut', 'رائد الفضاء',     'بدلة فضاء بيضاء وقناع سماوي.',       90,  'rare',      '👨‍🚀','astronaut', '#f1f5f9', '#845ef7', '#22d3ee', '#1e1b4b', '#cbd5e1', '#cbd5e1', '#6741d9'),
      themeItem('lava-knight',      'فارس الحمم',      'درع بركاني متوهج بلهب ناري.',        95,  'rare',      '🔥', 'knight',    '#343a40', '#ff5400', '#ffd43b', '#ff7b00', '#495057', '#212529', '#d00000'),
      themeItem('cyber-fox',        'الثعلب السيبراني','ثعلب نيون متطور بأضواء سماوية.',     120, 'legendary', '🦊', 'fox',       '#3b0764', '#22d3ee', '#f472b6', '#e0f2fe', '#1e1b4b', '#6d28d9', '#ec4899'),
      themeItem('galaxy-mage',      'ساحر المجرة',     'عباءة نجوم وسحر بنفسجي براق.',       130, 'legendary', '🔮', 'hero',      '#4c1d95', '#fde047', '#38bdf8', '#f5d0fe', '#312e81', '#6d28d9', '#f59e0b'),
      themeItem('sunset-phoenix',   'عنقاء الغروب',    'أجنحة نار ذهبية وريش قرمزي.',        140, 'legendary', '🐦‍🔥','bird',     '#ff4d00', '#ffd43b', '#ff006e', '#ffe8d6', '#ffd166', '#e85d04', '#9d0208'),
      themeItem('shadow-samurai',   'ساموراي الظل',    'درع أسود غامض وخطوط أرجوانية.',      150, 'legendary', '⚔️', 'ninja',     '#18181b', '#a855f7', '#e11d48', '#27272a', '#3f3f46', '#09090b', '#7e22ce'),
      themeItem('rainbow-star',     'نجمة قوس قزح',    'بطل مشع بألوان قوس قزح المبهجة.',    165, 'legendary', '🌈', 'hero',      '#ff5470', '#ffd43b', '#38bdf8', '#fff4e6', '#74c0fc', '#845ef7', '#16c47f'),
      themeItem('storm-dragon',     'تنين العاصفة',    'تنين سماوي بقرون وبريق رعدي.',       180, 'legendary', '🐉', 'dragon',    '#0ea5e9', '#fde047', '#38bdf8', '#e0f2fe', '#bae6fd', '#0369a1', '#1e3a8a'),
      themeItem('crystal-golem',    'عملاق الكريستال', 'هيكل ألماسي متوهج بقوة خارقة.',      200, 'legendary', '💎', 'crystal',   '#67e8f9', '#e879f9', '#ffffff', '#164e63', '#a5f3fc', '#0891b2', '#701a75'),
      themeItem('neon-cyber-hero',  'بطل النيون السيبراني','درع سيبراني متوهج بأضواء النيون.', 175, 'legendary', '⚡', 'robot',     '#0f172a', '#22d3ee', '#e879f9', '#0ea5e9', '#1e293b', '#06b6d4', '#f43f5e'),
      themeItem('desert-prince',    'أمير الصحراء الذهبي','رداء صحراوي فاخر بلمسات ذهبية.',   95,  'rare',      '👳', 'hero',      '#b45309', '#fde047', '#0284c7', '#f8d7b6', '#fffbeb', '#d97706', '#78350f'),
      themeItem('starlight-princess','أميرة النجوم',   'فستان نجمي متلألئ وبريق ملكي.',     185, 'legendary', '👸', 'hero',      '#ec4899', '#fde047', '#38bdf8', '#ffe8d6', '#fdf2f8', '#db2777', '#a855f7'),
      themeItem('solar-phoenix-gold','عنقاء الشمس الأسطورية','أجنحة شمسية ذهبية وتوهج ناري.',220, 'legendary', '🔥', 'bird',      '#ea580c', '#fde047', '#ef4444', '#ffedd5', '#fef08a', '#c2410c', '#7c2d12')
    ],

    /* ---------- 20 Celebratory Dances ---------- */
    dances: [
      { id: 'happy-hop',       name: 'قفزة الفرح',       desc: 'قفزات حماسية ورفع اليدين.',        price: 0,   rarity: 'common',    icon: '🦘' },
      { id: 'wave-party',      name: 'حفلة التلويح',     desc: 'تلويح مزدوج ونطات لطيفة.',         price: 0,   rarity: 'common',    icon: '👋' },
      { id: 'spin-twirl',      name: 'دوران النصر',      desc: 'دوران سريع متألق مع النجوم.',      price: 25,  rarity: 'common',    icon: '🌀' },
      { id: 'victory-fist',    name: 'قبضة البطولة',     desc: 'ضربتا فرح في الهواء بحماس.',       price: 30,  rarity: 'common',    icon: '✊' },
      { id: 'wiggle-dance',    name: 'رقصة الاهتزاز',    desc: 'تمايل مرح ومضحك يميناً ويساراً.',  price: 30,  rarity: 'common',    icon: '〰️' },
      { id: 'salute-march',    name: 'مسيرة التحية',     desc: 'تحية عسكرية مع مشية منظمة.',       price: 35,  rarity: 'common',    icon: '🫡' },
      { id: 'drum-beat',       name: 'إيقاع الطبول',     desc: 'حركة أيادٍ سريعة كعازف طبول.',     price: 40,  rarity: 'common',    icon: '🥁' },
      { id: 'disco-point',     name: 'إشارة الديسكو',    desc: 'تأشير قطري وإيقاع ديسكو رائع.',    price: 55,  rarity: 'rare',      icon: '🕺' },
      { id: 'star-jump',       name: 'قفزة النجمة',      desc: 'فتح اليدين والقدمين على شكل نجمة.',price: 60,  rarity: 'rare',      icon: '⭐' },
      { id: 'robot-groove',    name: 'إيقاع الروبوت',    desc: 'حركات ميكانيكية متقطعة وممتعة.',   price: 65,  rarity: 'rare',      icon: '🤖' },
      { id: 'butterfly-flutter',name:'رفرفة الفراشة',    desc: 'خفقات ناعمة وتحليق رشيق.',         price: 65,  rarity: 'rare',      icon: '🦋' },
      { id: 'karate-kick',     name: 'ركلة الكاراتيه',   desc: 'حركة دفاع وركلة بطل رشيقة.',       price: 70,  rarity: 'rare',      icon: '🥋' },
      { id: 'floss-swing',     name: 'رقصة الفلوس',      desc: 'أرجحة سريعة للذراعين والوركين.',   price: 75,  rarity: 'rare',      icon: '💫' },
      { id: 'dab-celebration', name: 'احتفال الداب',     desc: 'حركة الفوز الشهيرة والأنيقة.',     price: 95,  rarity: 'legendary', icon: '😎' },
      { id: 'superhero-pose',  name: 'وقفة البطل الخارق',desc: 'قبضة مرفوعة ووقفة شموخ بطولية.',   price: 100, rarity: 'legendary', icon: '🦸' },
      { id: 'moonwalk-slide',  name: 'انزلاق القمر',     desc: 'انزلاق سلس على المنصة كالنجوم.',   price: 110, rarity: 'legendary', icon: '🌙' },
      { id: 'backflip-bounce', name: 'شقلبة خلفية',      desc: 'شقلبة بهلوانية كاملة في الهواء!',  price: 125, rarity: 'legendary', icon: '🤸' },
      { id: 'rocket-launch',   name: 'انطلاقة الصاروخ',  desc: 'انطلاق عمودي قوي مع شعلة نارية.',  price: 130, rarity: 'legendary', icon: '🚀' },
      { id: 'rainbow-arc',     name: 'قوس قزح',          desc: 'قوس قفز ملون يعبر المسرح كله.',    price: 140, rarity: 'legendary', icon: '🌈' },
      { id: 'champion-bow',    name: 'انحناءة البطل',    desc: 'تحية ختامية فاخرة وتصفيق النجوم.', price: 150, rarity: 'legendary', icon: '🏆' },
      { id: 'victory-flip',    name: 'شقلبة النصر',      desc: 'شقلبة بهلوانية حماسية بعد الفوز!', price: 135, rarity: 'legendary', icon: '🤸‍♂️' },
      { id: 'confetti-aura',   name: 'هالة القصاصات الملونة',desc:'احتفال متألق بقصاصات ونجوم.',   price: 145, rarity: 'legendary', icon: '🎊' },
      { id: 'breakdance-spin', name: 'بريك دانس سريع',   desc: 'حركة دوران أرضية مذهلة.',          price: 85,  rarity: 'rare',      icon: '🕺' },
      { id: 'crown-shuffle',   name: 'خطوة التاج الملكي',desc: 'رقصة ملكية أنيقة على المنصة.',     price: 75,  rarity: 'rare',      icon: '👑' }
    ],

    /* ---------- 20 Background Stages ---------- */
    stages: [
      stageItem('sunny-classroom', 'الصف المشمس',        'سبورة خضراء ونوافذ مضيئة.',         0,   'common',    '🏫', '#fff3d6', '#e0f2fe', '#c8a179', '#ffd43b', '#2b8a3e', 'classroom'),
      stageItem('playful-forest',  'الغابة المرحة',      'تلال خضراء وسماء صافية وأشجار.',     0,   'common',    '🌳', '#5ec8ff', '#d9f6ff', '#4cd964', '#ffe066', '#2f9e44', 'forest'),
      stageItem('sports-stadium',  'الملعب الرياضي',     'أضواء كاشفة وأعلام وعشب أخضر.',     35,  'common',    '🏟️', '#1e88e5', '#b3e5fc', '#2eb85c', '#ff9b26', '#ffd43b', 'stadium'),
      stageItem('golden-desert',   'الصحراء الذهبية',    'كثبان ذهبية وشمس دافئة وأهرام.',     40,  'common',    '🏜️', '#f59e0b', '#fef3c7', '#e9c46a', '#f4a261', '#b45309', 'desert'),
      stageItem('autumn-park',     'حديقة الخريف',       'أوراق برتقالية متساقطة وأجواء دافئة.',40, 'common',    '🍂', '#ffbe76', '#ffeaa7', '#d97706', '#ffd166', '#c2410c', 'autumn'),
      stageItem('library-hall',    'قاعة المكتبة',       'رفوف كتب ملونة وضوء دافئ هادئ.',     45,  'common',    '📚', '#3b2f2f', '#785a46', '#6b4226', '#ffd43b', '#c28b4c', 'library'),
      stageItem('snowy-peak',      'القمة الثلجية',      'ثلوج متساقطة وجبال جليدية بيضاء.',  60,  'rare',      '🏔️', '#4dabf7', '#e7f5ff', '#f1f5f9', '#74c0fc', '#339af0', 'snow'),
      stageItem('deep-ocean',      'أعماق المحيط',       'أشعة شمس تحت الماء وفقاعات.',       65,  'rare',      '🌊', '#0077b6', '#48cae4', '#023e8a', '#ff8fa3', '#90e0ef', 'ocean'),
      stageItem('candy-land',      'أرض الحلوى',         'مصاصات ملونة وغيوم سكرية وردية.',   70,  'rare',      '🍭', '#ff9ebb', '#fff0f6', '#ffccd5', '#74c0fc', '#ffd43b', 'candy'),
      stageItem('pirate-island',   'جزيرة القراصنة',     'نخيل وبحر أزرق وصندوق كنز.',         75,  'rare',      '🏝️', '#00b4d8', '#caf0f8', '#f4d35e', '#8d5524', '#ee964b', 'island'),
      stageItem('coral-reef',      'الشعب المرجانية',    'شعاب زاهية وأسماك صغيرة سابحة.',    80,  'rare',      '🐠', '#0096c7', '#90e0ef', '#0077b6', '#ff758f', '#ffd166', 'ocean'),
      stageItem('sakura-garden',   'حديقة الساكورا',     'بتلات كرز وردية متطايرة برقة.',     85,  'rare',      '🌸', '#fbc2eb', '#fff0f6', '#86efac', '#f472b6', '#ec4899', 'sakura'),
      stageItem('cloud-kingdom',   'مملكة الغيوم',       'منصة ذهبية فوق سحب بيضاء ناعمة.',   90,  'rare',      '☁️', '#60a5fa', '#eff6ff', '#ffffff', '#fde047', '#38bdf8', 'clouds'),
      stageItem('outer-space',     'الفضاء الخارجي',     'نجوم متلألئة وكواكب مضيئة.',        110, 'legendary', '🌌', '#0f1035', '#36236e', '#2a2356', '#22d3ee', '#a855f7', 'space'),
      stageItem('neon-city',       'مدينة النيون',       'ناطحات سحاب متوهجة وأضواء ليلية.',  120, 'legendary', '🌃', '#09041c', '#2e1065', '#111827', '#06b6d4', '#ec4899', 'city'),
      stageItem('volcano-cave',    'كهف البركان',        'حمم برتقالية متوهجة وصخور داكنة.',  125, 'legendary', '🌋', '#2b0f0e', '#7f1d1d', '#3a2626', '#ff6b00', '#ffd43b', 'volcano'),
      stageItem('dino-jungle',     'غابة الديناصورات',   'سرخس عملاق وأجواء مغامرات قديمة.',  130, 'legendary', '🦕', '#1b4332', '#52b788', '#2d6a4f', '#d97706', '#95d5b2', 'forest'),
      stageItem('rainbow-meadow',  'مرج قوس قزح',        'قوس قزح عملاق وزهور متفتحة.',       140, 'legendary', '🌈', '#38bdf8', '#fef08a', '#4ade80', '#f472b6', '#a855f7', 'rainbow'),
      stageItem('midnight-castle', 'قلعة منتصف الليل',   'أبراج ساحرة وقمر مكتمل ساطع.',      150, 'legendary', '🏰', '#0f172a', '#312e81', '#1e293b', '#facc15', '#818cf8', 'castle'),
      stageItem('mars-base',       'قاعدة المريخ',       'تربة حمراء وقبة فضائية مستقبلية.',  165, 'legendary', '🪐', '#7c2d12', '#ea580c', '#9a3412', '#cbd5e1', '#38bdf8', 'mars'),
      stageItem('galaxy-nebula',   'مجرة السديم المتألقة','سدم بنفسجية ونجوم لامعة.',        170, 'legendary', '🌌', '#1e1b4b', '#581c87', '#312e81', '#e879f9', '#38bdf8', 'space'),
      stageItem('desert-palace',   'قصر الرمال الذهبي',  'قباب ذهبية وسماء شفق دافئة.',      90,  'rare',      '🕌', '#ea580c', '#fde68a', '#f59e0b', '#fef08a', '#7c2d12', 'desert'),
      stageItem('aurora-arctic',   'الشفق القطبي الساحر','أضواء خضراء وبنفسجية في السماء.',  160, 'legendary', '✨', '#064e3b', '#1e1b4b', '#e0f2fe', '#34d399', '#a78bfa', 'snow'),
      stageItem('confetti-arena',  'ساحة الاحتفال الكبرى','منصة بطولة مليئة بالأنوار.',       85,  'rare',      '🎉', '#2563eb', '#93c5fd', '#10b981', '#facc15', '#f43f5e', 'stadium')
    ],

    /* ---------- 20 Accessories ---------- */
    accessories: [
      { id: 'bow-tie',          name: 'ربطة فراشة',      desc: 'ربطة عنق أنيقة ومبهجة.',           price: 0,   rarity: 'common',    icon: '🎀' },
      { id: 'sunglasses',       name: 'نظارات شمسية',    desc: 'نظارات رياضية رائعة.',             price: 25,  rarity: 'common',    icon: '😎' },
      { id: 'party-hat',        name: 'قبعة الحفلة',     desc: 'قبعة احتفالية ملونة بكرة فوقها.',  price: 30,  rarity: 'common',    icon: '🥳' },
      { id: 'ninja-bandana',    name: 'عصابة النينجا',   desc: 'عصابة حمراء تتطاير مع الحركة.',    price: 30,  rarity: 'common',    icon: '🎗️' },
      { id: 'cat-ears',         name: 'أذنا قطة',        desc: 'أذنان لطيفان باللون الوردي.',      price: 35,  rarity: 'common',    icon: '🐱' },
      { id: 'bunny-ears',       name: 'أذنا أرنب',       desc: 'أذنان طويلتان مرنتان ومضحكتان.',   price: 35,  rarity: 'common',    icon: '🐰' },
      { id: 'headphones',       name: 'سماعات الرأس',    desc: 'سماعات موسيقية عصرية لامعة.',      price: 50,  rarity: 'rare',      icon: '🎧' },
      { id: 'graduation-cap',   name: 'قبعة التخرج',     desc: 'قبعة عباقرة الرياضيات والضرب!',    price: 55,  rarity: 'rare',      icon: '🎓' },
      { id: 'pirate-hat',       name: 'قبعة القرصان',    desc: 'قبعة قبطان بحري بشعار ذهبي.',      price: 60,  rarity: 'rare',      icon: '🏴‍☠️' },
      { id: 'shield-badge',     name: 'درع البطولة',     desc: 'درع نجمي ذهبي على الصدر.',         price: 60,  rarity: 'rare',      icon: '🛡️' },
      { id: 'royal-crown',      name: 'التاج الملكي',    desc: 'تاج ذهبي مرصع بالجواهر.',          price: 65,  rarity: 'rare',      icon: '👑' },
      { id: 'wizard-hat',       name: 'قبعة الساحر',     desc: 'قبعة زرقاء مزينة بالنجوم.',        price: 70,  rarity: 'rare',      icon: '🧙' },
      { id: 'superhero-cape',   name: 'عباءة البطل',     desc: 'عباءة حمراء ترفرف خلف الشخصية.',   price: 75,  rarity: 'rare',      icon: '🧣' },
      { id: 'halo-ring',        name: 'هالة النور',      desc: 'حلقة ذهبية مضيئة تحوم فوق الرأس.', price: 95,  rarity: 'legendary', icon: '😇' },
      { id: 'star-wand',        name: 'عصا النجمة',      desc: 'عصا سحرية متألقة في يد البطل.',    price: 100, rarity: 'legendary', icon: '🪄' },
      { id: 'viking-horns',     name: 'قرون الفايكنج',   desc: 'خوذة قوية بقرنين مائلين.',         price: 105, rarity: 'legendary', icon: '🛡️' },
      { id: 'astronaut-helmet', name: 'خوذة الفضاء',     desc: 'خوذة زجاجية شفافة لرواد النجوم.',  price: 115, rarity: 'legendary', icon: '👩‍🚀' },
      { id: 'angel-wings',      name: 'أجنحة الملاك',    desc: 'أجنحة بيضاء مضيئة ترفرف باستمرار.',price: 125, rarity: 'legendary', icon: '🪽' },
      { id: 'jet-pack',         name: 'الحقيبة النفاثة', desc: 'محرك نفاث بشعلة زرقاء مدهشة.',     price: 140, rarity: 'legendary', icon: '🚀' },
      { id: 'dragon-horns',     name: 'قرون التنين',     desc: 'قرون أسطورية نارية المظهر.',       price: 150, rarity: 'legendary', icon: '🐲' },
      { id: 'golden-crown-supreme', name: 'التاج الذهبي الأسطوري', desc: 'تاج ملكي فخم متوهج بالماس.', price: 145, rarity: 'legendary', icon: '👑' },
      { id: 'confetti-aura-ring',   name: 'هالة النجوم والقصاصات', desc: 'هالة مضيئة تدور فوق رأس البطل.', price: 130, rarity: 'legendary', icon: '🎊' },
      { id: 'cyber-visor-neon',     name: 'نظارة النيون السيبرانية', desc: 'قناع نيون مستقبلي لامع.',   price: 70,  rarity: 'rare',      icon: '🕶️' },
      { id: 'phoenix-wings-gold',   name: 'أجنحة العنقاء الذهبية',  desc: 'أجنحة نارية ذهبية متألقة.',  price: 165, rarity: 'legendary', icon: '🔥' }
    ],

    /* ---------- Effects & Sound Packs ---------- */
    effects: [
      { id: 'fx-sparkle',   name: 'بريق النجوم',      desc: 'شرارات ذهبية سريعة عند الإجابة الصحيحة.', price: 0,   rarity: 'common',    icon: '✨' },
      { id: 'fx-confetti',  name: 'انفجار القصاصات',  desc: 'مطر قصاصات ملون احتفالي.',                price: 35,  rarity: 'common',    icon: '🎊' },
      { id: 'fx-bubbles',   name: 'فقاعات الصابون',   desc: 'فقاعات لطيفة متصاعدة مع كل نجاح.',        price: 55,  rarity: 'common',    icon: '🫧' },
      { id: 'fx-lightning', name: 'صاعقة البرق',      desc: 'وميض سريع لطاقة الحساب الذهني.',          price: 120, rarity: 'rare',      icon: '⚡' },
      { id: 'fx-chime-pro', name: 'نغمة العبقري',     desc: 'مؤثر صوتي متألق عند السلاسل العالية.',    price: 180, rarity: 'rare',      icon: '🎵' },
      { id: 'fx-supernova', name: 'انفجار المستعر',   desc: 'هالة مجرة أسطورية مبهرة بعد كل إجابة!',   price: 450, rarity: 'legendary', icon: '💫' }
    ],

    /* ---------- Pedagogical Non-Cheat Consumable Boosters ---------- */
    boosters: [
      { id: 'freeze-time',   name: 'تجميد المؤقّت +5ث', desc: 'يضيف +5 ثوانٍ مرة واحدة في الجولة للتفكير بهدوء.', price: 35, rarity: 'common', icon: '❄️', consumable: true },
      { id: 'smart-hint',    name: 'تلميح ذكي',         desc: 'يزيل خياراً خاطئاً واحداً لمساعدتك على التركيز.',  price: 45, rarity: 'rare',   icon: '🎯', consumable: true },
      { id: 'streak-shield', name: 'درع السلسلة',       desc: 'يحمي سلسلة أيامك المتتالية تلقائياً لمرة واحدة.', price: 60, rarity: 'rare',   icon: '🛡️', consumable: true }
    ],

    /* ---------- Profile Frames & Titles ---------- */
    frames: [
      { id: 'frame-bronze',  name: 'بداية البطل',       desc: 'إطار برونزي أنيق للانطلاقة الأولى.',    price: 0,   rarity: 'common',    icon: '🥉' },
      { id: 'frame-silver',  name: 'فارس جدول الضرب',   desc: 'لقب مميز مع إطار فضي لامع.',            price: 60,  rarity: 'common',    icon: '⚔️' },
      { id: 'frame-bolt',    name: 'سريع البرق',        desc: 'لأبطال السرعة والدقة العالية.',         price: 140, rarity: 'rare',      icon: '⚡' },
      { id: 'frame-emerald', name: 'صائد النجوم',       desc: 'إطار زمردي متوهج للمجتهدين.',           price: 220, rarity: 'rare',      icon: '🌟' },
      { id: 'frame-gold',    name: 'بطل الحساب الذهني', desc: 'إطار ذهبي ملكي ولقب فخور.',             price: 420, rarity: 'legendary', icon: '👑' },
      { id: 'frame-galaxy',  name: 'عبقري المجرة',      desc: 'أرقى إطار أسطوري لعمالقة الرياضيات.',  price: 750, rarity: 'legendary', icon: '🌌' }
    ]
  };

  const PROFILE_COLORS = ['#2d8cff', '#16c47f', '#ff9b26', '#845ef7', '#ff5470', '#0ca678'];
  const UI_THEMES = ['light', 'dark', 'ocean', 'forest', 'sunset', 'neon'];

  function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function createDailyMissions() {
    const d = new Date();
    const focusTable = ((d.getDate() + d.getMonth()) % 8) + 2; // rotates tables 2..9 daily
    return {
      date: getTodayKey(),
      dancesTriedList: [],
      list: [
        { id: 'm_streak5', type: 'streak', target: 5, progress: 0, reward: 25, claimed: false, title: 'أجب عن 5 أسئلة صحيحة متتالية' },
        { id: 'm_table',   type: 'table',  table: focusTable, target: 1, progress: 0, reward: 20, claimed: false, title: 'أكمل جولة في جدول ' + focusTable },
        { id: 'm_dances3', type: 'dances', target: 3, progress: 0, reward: 15, claimed: false, title: 'جرّب 3 رقصات مختلفة في المتجر' }
      ]
    };
  }

  function tr(key, vars) {
    if (global.DhihniusI18n && typeof global.DhihniusI18n.t === 'function') {
      return global.DhihniusI18n.t(key, vars);
    }
    return key;
  }

  function isUntouchedStarterProfile(p) {
    return Boolean(
      p &&
      p.name === 'بطل الأكاديمية' &&
      (p.totalAnswered || 0) === 0 &&
      (p.bestStreak || 0) === 0 &&
      (p.coins === 60 || p.coins === undefined) &&
      !p.role
    );
  }

  function createVirtualProfile() {
    const vp = createDefaultProfile('', 0, 'student');
    vp.isVirtual = true;
    vp.id = '__virtual__';
    vp.coins = 0;
    return vp;
  }

  function createDefaultProfile(name, idx, role) {
    const tableStats = {};
    for (let i = 1; i <= 10; i++) {
      tableStats[String(i)] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
    }
    return {
      id: 'p_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      name: (name || '').trim(),
      role: role === 'teacher' ? 'teacher' : 'student',
      avatarColor: PROFILE_COLORS[(idx || 0) % PROFILE_COLORS.length],
      coins: 60,
      totalCorrect: 0,
      totalAnswered: 0,
      bestStreak: 0,
      owned: {
        themes: ['sky-hero'],
        dances: ['happy-hop', 'wave-party'],
        stages: ['sunny-classroom', 'playful-forest'],
        accessories: ['bow-tie']
      },
      equipped: {
        theme: 'sky-hero',
        dance: 'happy-hop',
        stage: 'playful-forest',
        accessory: 'none'
      },
      mistakes: {},
      tableStats: tableStats,
      daily: createDailyMissions(),
      customAvatar: global.MulAcademy.AvatarBuilder ? global.MulAcademy.AvatarBuilder.createDefault() : null,
      useCustomAvatar: false
    };
  }

  function normalizeProfile(p, i) {
    if (!p.owned) p.owned = {};
    if (!Array.isArray(p.owned.themes) || p.owned.themes.length === 0) p.owned.themes = ['sky-hero'];
    if (!Array.isArray(p.owned.dances) || p.owned.dances.length === 0) p.owned.dances = ['happy-hop', 'wave-party'];
    if (!Array.isArray(p.owned.stages) || p.owned.stages.length === 0) p.owned.stages = ['sunny-classroom', 'playful-forest'];
    if (!Array.isArray(p.owned.accessories)) p.owned.accessories = ['bow-tie'];
    if (!Array.isArray(p.owned.effects) || p.owned.effects.length === 0) p.owned.effects = ['fx-sparkle'];
    if (!Array.isArray(p.owned.frames) || p.owned.frames.length === 0) p.owned.frames = ['frame-bronze'];
    if (!p.boosters || typeof p.boosters !== 'object') p.boosters = {};

    // Ensure starter freebies exist cleanly if migrating from v1
    ['sky-hero'].forEach(function (id) { if (p.owned.themes.indexOf(id) === -1) p.owned.themes.push(id); });
    ['happy-hop', 'wave-party'].forEach(function (id) { if (p.owned.dances.indexOf(id) === -1) p.owned.dances.push(id); });
    ['sunny-classroom', 'playful-forest'].forEach(function (id) { if (p.owned.stages.indexOf(id) === -1) p.owned.stages.push(id); });

    if (!p.equipped) p.equipped = {};
    if (!findCatalogItem('themes', p.equipped.theme)) p.equipped.theme = 'sky-hero';
    if (!findCatalogItem('dances', p.equipped.dance)) p.equipped.dance = 'happy-hop';
    if (!findCatalogItem('stages', p.equipped.stage)) p.equipped.stage = 'playful-forest';
    if (!findCatalogItem('effects', p.equipped.effect)) p.equipped.effect = 'fx-sparkle';
    if (!findCatalogItem('frames', p.equipped.frame)) p.equipped.frame = 'frame-bronze';
    if (p.equipped.accessory !== 'none' && !findCatalogItem('accessories', p.equipped.accessory)) {
      p.equipped.accessory = 'none';
    }

    if (!p.mistakes) p.mistakes = {};
    if (!p.tableStats) p.tableStats = {};
    for (let t = 1; t <= 10; t++) {
      const k = String(t);
      if (!p.tableStats[k]) p.tableStats[k] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
    }
    if (!p.opStats) p.opStats = {};
    ['mul', 'add', 'sub', 'div'].forEach(function (op) {
      if (!p.opStats[op]) {
        p.opStats[op] = (op === 'mul') ? p.tableStats : {};
      }
      for (let t = 1; t <= 10; t++) {
        const k = String(t);
        if (!p.opStats[op][k]) p.opStats[op][k] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
      }
    });
    if (typeof p.coins !== 'number') p.coins = 60;
    if (typeof p.totalCorrect !== 'number') p.totalCorrect = 0;
    if (typeof p.totalAnswered !== 'number') p.totalAnswered = 0;
    if (typeof p.bestStreak !== 'number') p.bestStreak = 0;
    if (!p.avatarColor) p.avatarColor = PROFILE_COLORS[(i || 0) % PROFILE_COLORS.length];

    if (!p.daily || p.daily.date !== getTodayKey() || !Array.isArray(p.daily.list)) {
      p.daily = createDailyMissions();
    }
    if (global.MulAcademy.AvatarBuilder) {
      p.customAvatar = global.MulAcademy.AvatarBuilder.normalize(p.customAvatar);
    }
    if (typeof p.useCustomAvatar !== 'boolean') p.useCustomAvatar = false;
  }

  function createDefaultState() {
    return {
      version: 2,
      renderMode: '3d',
      uiTheme: 'light',
      activeProfileId: null,
      profiles: []
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const activeKey = getStorageKey();
      let raw = localStorage.getItem(activeKey);
      // One-time legacy read fallback ONLY for Local mode — NEVER leak Local data into Cloud mode!
      if (!raw && !isCloudSessionActive()) {
        raw = localStorage.getItem(LEGACY_STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
      }
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return createDefaultState();
      }
      if (!Array.isArray(parsed.profiles)) parsed.profiles = [];
      parsed.profiles = parsed.profiles.filter(function (p) { return !isUntouchedStarterProfile(p); });
      parsed.profiles.forEach(normalizeProfile);
      if (!parsed.activeProfileId || !parsed.profiles.some(function (p) { return p.id === parsed.activeProfileId; })) {
        parsed.activeProfileId = parsed.profiles[0] ? parsed.profiles[0].id : null;
      }
      if (parsed.renderMode !== '2d' && parsed.renderMode !== '3d') parsed.renderMode = '3d';
      if (UI_THEMES.indexOf(parsed.uiTheme) === -1) parsed.uiTheme = 'light';
      parsed.version = 2;
      return parsed;
    } catch (e) {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      const auth = getAuthRef();
      if (isCloudSessionActive() && (!auth || !auth.getActiveUid())) return;
      localStorage.setItem(getStorageKey(), JSON.stringify(state));
    } catch (e) {}
  }

  function reloadForSession() {
    state = createDefaultState();
    state = loadState();
    return state;
  }

  function getActiveProfile() {
    if (!state.profiles || state.profiles.length === 0) {
      return createVirtualProfile();
    }
    let found = state.profiles.find(function (p) { return p.id === state.activeProfileId; });
    if (!found) {
      found = state.profiles[0];
      state.activeProfileId = found.id;
    }
    if (!found.daily || found.daily.date !== getTodayKey()) {
      found.daily = createDailyMissions();
      saveState();
    }
    return found;
  }

  function findCatalogItem(category, id) {
    const list = CATALOG[category] || [];
    return list.find(function (item) { return item.id === id; }) || null;
  }

  function categoryToSingular(category) {
    if (category === 'themes') return 'theme';
    if (category === 'dances') return 'dance';
    if (category === 'stages') return 'stage';
    if (category === 'effects') return 'effect';
    if (category === 'frames') return 'frame';
    return 'accessory';
  }

  function canonicalFactKey(a, b) {
    return Math.min(a, b) + '×' + Math.max(a, b);
  }

  const Shop = {
    CATALOG: CATALOG,
    TOTAL_ITEMS: 111,
    UI_THEMES: UI_THEMES,

    getDailyFeaturedItem: function () {
      const p = getActiveProfile();
      const cats = ['themes', 'dances', 'stages', 'accessories', 'effects', 'frames'];
      const d = new Date();
      const seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
      const pool = [];
      cats.forEach(function (cat) {
        (CATALOG[cat] || []).forEach(function (item) {
          if (item.price > 0 && (!p.owned || !p.owned[cat] || p.owned[cat].indexOf(item.id) === -1)) {
            pool.push({ category: cat, item: item, discountPrice: Math.max(5, Math.round(item.price * 0.8)) });
          }
        });
      });
      if (pool.length === 0) {
        const cat = cats[seed % cats.length];
        const list = CATALOG[cat];
        const it = list[seed % list.length];
        return { category: cat, item: it, discountPrice: Math.max(0, Math.round(it.price * 0.8)) };
      }
      return pool[seed % pool.length];
    },

    getBoosterCount: function (boosterId) {
      const p = getActiveProfile();
      return (p.boosters && Number(p.boosters[boosterId])) || 0;
    },

    consumeBooster: function (boosterId) {
      const p = getActiveProfile();
      if (!p.boosters || Number(p.boosters[boosterId] || 0) <= 0) return false;
      p.boosters[boosterId] = Math.max(0, Number(p.boosters[boosterId]) - 1);
      saveState();
      return true;
    },

    getRarityLabel: function (rarity) {
      if (global.DhihniusI18n && typeof global.DhihniusI18n.rarityLabel === 'function') {
        return global.DhihniusI18n.rarityLabel(rarity);
      }
      return RARITY_LABELS[rarity] || tr('rarity_common');
    },

    findItem: findCatalogItem,

    getRenderMode: function () {
      try {
        const direct = localStorage.getItem('dhihnius_render_mode');
        if (direct === '2d' || direct === '3d') return direct;
      } catch (e) {}
      return state.renderMode || '3d';
    },
    setRenderMode: function (mode) {
      const clean = mode === '2d' ? '2d' : '3d';
      state.renderMode = clean;
      try { localStorage.setItem('dhihnius_render_mode', clean); } catch (e) {}
      saveState();
      return state.renderMode;
    },

    getUiTheme: function () { return state.uiTheme || 'light'; },
    setUiTheme: function (theme) {
      state.uiTheme = UI_THEMES.indexOf(theme) !== -1 ? theme : 'light';
      saveState();
      return state.uiTheme;
    },

    hasProfiles: function () { return state.profiles.length > 0; },
    getProfiles: function () { return state.profiles; },
    getActiveProfile: getActiveProfile,
    saveState: saveState,
    reloadForSession: reloadForSession,
    getStorageKey: getStorageKey,

    setActiveProfile: function (id) {
      if (state.profiles.some(function (p) { return p.id === id; })) {
        state.activeProfileId = id;
        saveState();
      }
      return getActiveProfile();
    },

    createProfile: function (name, role) {
      const clean = (name || '').trim();
      if (!clean) return { ok: false, reason: 'empty' };
      const profile = createDefaultProfile(clean, state.profiles.length, role);
      state.profiles.push(profile);
      state.activeProfileId = profile.id;
      saveState();
      return { ok: true, profile: profile };
    },

    deleteProfile: function (id) {
      const target = state.profiles.find(function (p) { return p.id === id; });
      if (!target) return { ok: false };
      state.profiles = state.profiles.filter(function (p) { return p.id !== id; });
      state.activeProfileId = state.profiles[0] ? state.profiles[0].id : null;
      saveState();
      return { ok: true, deletedName: target.name, activeProfile: getActiveProfile() };
    },

    /* Clean default appearance used for Classroom Competition Mode & Teacher Trial */
    getDefaultConfig: function () {
      return {
        theme: findCatalogItem('themes', 'sky-hero'),
        dance: findCatalogItem('dances', 'happy-hop'),
        stage: findCatalogItem('stages', 'playful-forest'),
        accessory: { id: 'none', name: tr('shop_no_acc'), icon: '🙂' }
      };
    },

    getEquippedConfig: function (previewOverride) {
      const p = getActiveProfile();
      const eq = p.equipped;
      const themeId = (previewOverride && previewOverride.theme) || eq.theme;
      const danceId = (previewOverride && previewOverride.dance) || eq.dance;
      const stageId = (previewOverride && previewOverride.stage) || eq.stage;
      const accId = (previewOverride && previewOverride.accessory !== undefined && previewOverride.accessory !== null)
        ? previewOverride.accessory
        : eq.accessory;

      // Custom avatar overrides theme/accessory when enabled (unless previewing a Shop theme!)
      let useCustom = p.useCustomAvatar && !!p.customAvatar;
      if (previewOverride && previewOverride.forceCustomAvatar) {
        useCustom = true;
      } else if (previewOverride && previewOverride.theme) {
        useCustom = false;
      }

      const customData = (previewOverride && previewOverride.forceCustomAvatar && previewOverride.customAvatar)
        ? previewOverride.customAvatar
        : (useCustom ? p.customAvatar : null);

      return {
        theme: findCatalogItem('themes', themeId) || CATALOG.themes[0],
        dance: findCatalogItem('dances', danceId) || CATALOG.dances[0],
        stage: findCatalogItem('stages', stageId) || CATALOG.stages[0],
        accessory: accId === 'none'
          ? { id: 'none', name: tr('shop_no_acc'), icon: '🙂' }
          : (findCatalogItem('accessories', accId) || { id: 'none', name: tr('shop_no_acc'), icon: '🙂' }),
        customAvatar: customData
      };
    },

    getCustomAvatar: function () {
      const p = getActiveProfile();
      return global.MulAcademy.AvatarBuilder
        ? global.MulAcademy.AvatarBuilder.normalize(p.customAvatar)
        : p.customAvatar;
    },

    isUsingCustomAvatar: function () {
      return !!getActiveProfile().useCustomAvatar;
    },

    saveCustomAvatar: function (avatarObj) {
      const p = getActiveProfile();
      p.customAvatar = global.MulAcademy.AvatarBuilder
        ? global.MulAcademy.AvatarBuilder.normalize(avatarObj)
        : Object.assign({}, avatarObj);
      p.useCustomAvatar = true;
      saveState();
      return p.customAvatar;
    },

    setUseCustomAvatar: function (flag) {
      const p = getActiveProfile();
      p.useCustomAvatar = !!flag;
      saveState();
    },

    recordSoloMathAnswer: function (op, tableKey, a, b, isCorrect, currentStreak) {
      if (op === 'mul') {
        return this.recordSoloAnswer(a, b, isCorrect, currentStreak);
      }
      const p = getActiveProfile();
      p.totalAnswered += 1;
      if (isCorrect) {
        p.totalCorrect += 1;
        if (currentStreak > p.bestStreak) p.bestStreak = currentStreak;
        const sm = p.daily.list.find(function (x) { return x.type === 'streak'; });
        if (sm && !sm.claimed && currentStreak > sm.progress) {
          sm.progress = Math.min(sm.target, currentStreak);
        }
      }

      const newlyMastered = [];
      const tk = Math.max(1, Math.min(10, Math.round(Number(tableKey) || 1)));
      if (!p.opStats) p.opStats = {};
      if (!p.opStats[op]) {
        p.opStats[op] = {};
        for (let i = 1; i <= 10; i++) p.opStats[op][String(i)] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
      }
      const stat = p.opStats[op][String(tk)];
      if (stat) {
        stat.attempts += 1;
        if (isCorrect) { stat.correct += 1; stat.streak += 1; } else { stat.streak = 0; }
        stat.recent.push(isCorrect);
        if (stat.recent.length > 10) stat.recent.shift();
        if (!stat.mastered) {
          const rc = stat.recent.filter(Boolean).length;
          const acc = stat.recent.length >= 8 ? (rc / stat.recent.length) : 0;
          if (stat.streak >= 6 || (stat.correct >= 8 && acc >= 0.85)) {
            stat.mastered = true;
            newlyMastered.push(tk);
          }
        }
      }
      saveState();
      return newlyMastered;
    },

    getOpMasteryStats: function (op) {
      const p = getActiveProfile();
      if (op === 'mul' || !op) return p.tableStats;
      if (!p.opStats || !p.opStats[op]) {
        const empty = {};
        for (let i = 1; i <= 10; i++) empty[String(i)] = { correct: 0, attempts: 0, streak: 0, mastered: false, recent: [] };
        return empty;
      }
      return p.opStats[op];
    },

    getOpMasteredCount: function (op) {
      const stats = this.getOpMasteryStats(op);
      let count = 0;
      for (let t = 1; t <= 10; t++) {
        if (stats[String(t)] && stats[String(t)].mastered) count++;
      }
      return count;
    },

    recordSoloOtherOp: function (isCorrect, currentStreak) {
      return this.recordSoloMathAnswer('add', 1, 1, 1, isCorrect, currentStreak);
    },

    getRandomDance: function () {
      const idx = Math.floor(Math.random() * CATALOG.dances.length);
      return CATALOG.dances[idx];
    },

    isOwned: function (category, itemId) {
      const p = getActiveProfile();
      return (p.owned[category] || []).indexOf(itemId) !== -1;
    },

    isEquipped: function (category, itemId) {
      return getActiveProfile().equipped[categoryToSingular(category)] === itemId;
    },

    unequipAccessory: function () {
      const p = getActiveProfile();
      p.equipped.accessory = 'none';
      saveState();
    },

    equipRandomOwned: function (category) {
      const p = getActiveProfile();
      const list = (p.owned[category] || []).filter(function (id) { return !!findCatalogItem(category, id); });
      if (list.length === 0) return null;
      const pickedId = list[Math.floor(Math.random() * list.length)];
      p.equipped[categoryToSingular(category)] = pickedId;
      saveState();
      return findCatalogItem(category, pickedId);
    },

    buyOrEquip: function (category, itemId, overridePrice) {
      const p = getActiveProfile();
      const item = findCatalogItem(category, itemId);
      if (!item) return { ok: false, reason: 'not-found' };

      const cost = (typeof overridePrice === 'number' && overridePrice >= 0) ? overridePrice : item.price;

      // Consumable smart boosters (stackable!)
      if (category === 'boosters' || item.consumable) {
        if (p.coins < cost) return { ok: false, reason: 'insufficient-coins', needed: cost - p.coins };
        p.coins -= cost;
        if (!p.boosters || typeof p.boosters !== 'object') p.boosters = {};
        p.boosters[itemId] = Number(p.boosters[itemId] || 0) + 1;
        saveState();
        return { ok: true, action: 'bought', item: item, count: p.boosters[itemId] };
      }

      if (!Array.isArray(p.owned[category])) p.owned[category] = [];
      const singular = categoryToSingular(category);
      if (this.isOwned(category, itemId)) {
        p.equipped[singular] = itemId;
        if (category === 'themes') p.useCustomAvatar = false;
        saveState();
        return { ok: true, action: 'equipped', item: item };
      }

      if (p.coins < cost) {
        return { ok: false, reason: 'insufficient-coins', needed: cost - p.coins };
      }

      p.coins -= cost;
      p.owned[category].push(itemId);
      p.equipped[singular] = itemId;
      if (category === 'themes') p.useCustomAvatar = false;
      saveState();
      return { ok: true, action: 'bought', item: item };
    },

    getTotalOwnedCount: function () {
      const p = getActiveProfile();
      return (p.owned.themes.length + p.owned.dances.length + p.owned.stages.length + p.owned.accessories.length);
    },

    getAffordableUnownedCount: function () {
      const p = getActiveProfile();
      let count = 0;
      ['themes', 'dances', 'stages', 'accessories'].forEach(function (cat) {
        CATALOG[cat].forEach(function (item) {
          if (p.owned[cat].indexOf(item.id) === -1 && p.coins >= item.price) {
            count++;
          }
        });
      });
      return count;
    },

    addCoins: function (amount) {
      const p = getActiveProfile();
      if (p.isVirtual) return 0;
      p.coins += Math.max(0, Math.floor(amount));
      saveState();
      return p.coins;
    },

    /* ---------------- Daily Mini-Missions ---------------- */
    getDailyMissions: function () {
      return getActiveProfile().daily;
    },

    trackDanceTried: function (danceId) {
      const p = getActiveProfile();
      if (!p.daily) p.daily = createDailyMissions();
      if (p.daily.dancesTriedList.indexOf(danceId) === -1) {
        p.daily.dancesTriedList.push(danceId);
      }
      const m = p.daily.list.find(function (x) { return x.type === 'dances'; });
      if (m && !m.claimed) {
        m.progress = Math.min(m.target, p.daily.dancesTriedList.length);
      }
      saveState();
    },

    trackSoloRoundFinished: function (tableVal) {
      const p = getActiveProfile();
      if (!p.daily) p.daily = createDailyMissions();
      const m = p.daily.list.find(function (x) { return x.type === 'table'; });
      if (m && !m.claimed && Number(tableVal) === m.table) {
        m.progress = m.target;
        saveState();
        return m;
      }
      return null;
    },

    claimMission: function (missionId) {
      const p = getActiveProfile();
      const m = p.daily.list.find(function (x) { return x.id === missionId; });
      if (!m || m.claimed || m.progress < m.target) return { ok: false };
      m.claimed = true;
      p.coins += m.reward;
      saveState();
      return { ok: true, reward: m.reward, title: m.title };
    },

    /* ---------------- Solo Answer / Mistakes / Mastery ---------------- */
    recordSoloAnswer: function (a, b, isCorrect, currentStreak) {
      const p = getActiveProfile();
      const key = canonicalFactKey(a, b);
      p.totalAnswered += 1;

      if (isCorrect) {
        p.totalCorrect += 1;
        if (currentStreak > p.bestStreak) p.bestStreak = currentStreak;

        // Update daily streak mission
        const sm = p.daily.list.find(function (x) { return x.type === 'streak'; });
        if (sm && !sm.claimed && currentStreak > sm.progress) {
          sm.progress = Math.min(sm.target, currentStreak);
        }

        if (p.mistakes[key]) {
          p.mistakes[key].correctStreak = (p.mistakes[key].correctStreak || 0) + 1;
          if (p.mistakes[key].correctStreak >= 2) {
            p.mistakes[key].count -= 1;
            p.mistakes[key].correctStreak = 0;
            if (p.mistakes[key].count <= 0) delete p.mistakes[key];
          }
        }
      } else {
        if (!p.mistakes[key]) {
          p.mistakes[key] = { a: Math.min(a, b), b: Math.max(a, b), count: 1, correctStreak: 0 };
        } else {
          p.mistakes[key].count = Math.min(8, (p.mistakes[key].count || 0) + 1);
          p.mistakes[key].correctStreak = 0;
        }
      }

      const newlyMastered = [];
      const tablesToUpdate = a === b ? [a] : [a, b];
      tablesToUpdate.forEach(function (t) {
        if (t < 1 || t > 10) return;
        const stat = p.tableStats[String(t)];
        stat.attempts += 1;
        if (isCorrect) {
          stat.correct += 1;
          stat.streak += 1;
        } else {
          stat.streak = 0;
        }
        stat.recent.push(isCorrect);
        if (stat.recent.length > 10) stat.recent.shift();

        if (!stat.mastered) {
          const recentCorrect = stat.recent.filter(Boolean).length;
          const recentAcc = stat.recent.length >= 8 ? (recentCorrect / stat.recent.length) : 0;
          if (stat.streak >= 6 || (stat.correct >= 8 && recentAcc >= 0.85)) {
            stat.mastered = true;
            newlyMastered.push(t);
          }
        }
      });

      saveState();
      return newlyMastered;
    },

    getMistakesList: function (tableFilter) {
      const p = getActiveProfile();
      const list = Object.keys(p.mistakes).map(function (k) { return p.mistakes[k]; });
      if (tableFilter && tableFilter !== 'all') {
        const t = Number(tableFilter);
        return list.filter(function (m) { return m.a === t || m.b === t; });
      }
      return list.sort(function (x, y) { return y.count - x.count; });
    },

    getMasteredCount: function () {
      const p = getActiveProfile();
      let count = 0;
      for (let t = 1; t <= 10; t++) {
        if (p.tableStats[String(t)] && p.tableStats[String(t)].mastered) count++;
      }
      return count;
    }
  };

  global.MulAcademy = global.MulAcademy || {};
  global.MulAcademy.Shop = Shop;
})(window);
