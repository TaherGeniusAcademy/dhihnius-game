/* =========================================================
   js/i18n_catalog.js — 7-Language Catalog & Avatar Translations
   Covers ALL 80 Shop Items (20x4), Rarity Labels, Daily Missions,
   Avatar Studio Groups, Models (19), and Part Options
   Loaded on game.html right after js/i18n.js
   ========================================================= */
(function (global) {
  'use strict';

  const I18N = global.DhihniusI18n;
  if (!I18N) return;

  function lang() { return I18N.getLang() || 'ar'; }

  /* Format: [en, fr, de, ja, zh, tr]  (ar uses the original item text!) */
  const SHOP_NAMES = {
    // 20 Themes / Models
    'sky-hero':         ['Sky Hero', 'Héros du Ciel', 'Himmelsheld', 'スカイヒーロー', '天空英雄', 'Gökyüzü Kahramanı'],
    'golden-robot':     ['Golden Robot', 'Robot Doré', 'Goldroboter', 'ゴールデンロボ', '黄金机器人', 'Altın Robot'],
    'emerald-ninja':    ['Emerald Ninja', 'Ninja Émeraude', 'Smaragd-Ninja', 'エメラルド忍者', '翡翠忍者', 'Zümrüt Ninja'],
    'candy-pop':        ['Candy Pop', 'Bonbon Pop', 'Candy Pop', 'キャンディポップ', '糖果甜心', 'Şeker Pop'],
    'mint-slime':       ['Mint Slime', 'Slime Menthe', 'Minz-Schleim', 'ミントスライム', '薄荷史莱姆', 'Nane Slime'],
    'desert-falcon':    ['Desert Falcon', 'Faucon du Désert', 'Wüstenfalke', '砂漠のハヤブサ', '沙漠猎鹰', 'Çöl Şahini'],
    'solar-panda':      ['Solar Panda', 'Panda Solaire', 'Sonnenpanda', 'ソーラーパンダ', '太阳熊猫', 'Güneş Pandası'],
    'ocean-diver':      ['Ocean Diver', 'Plongeur Océan', 'Ozeantaucher', 'オーシャンダイバー', '海洋潜水员', 'Okyanus Dalgıcı'],
    'jungle-tiger':     ['Jungle Tiger', 'Tigre Jungle', 'Dschungeltiger', 'ジャングルトラ', '丛林猛虎', 'Orman Kaplanı'],
    'royal-guard':      ['Royal Guard', 'Garde Royal', 'Königsgarde', 'ロイヤルガード', '皇家卫士', 'Kraliyet Muhafızı'],
    'ice-prince':       ['Ice Prince', 'Prince de Glace', 'Eisprinz', 'アイスプリンス', '冰霜王子', 'Buz Prensi'],
    'cosmic-astronaut': ['Cosmic Astronaut', 'Astronaute Cosmique', 'Kosmos-Astronaut', '宇宙飛行士', '星际宇航员', 'Uzay Astronotu'],
    'lava-knight':      ['Lava Knight', 'Chevalier de Lave', 'Lavaritter', '溶岩ナイト', '熔岩骑士', 'Lav Şövalyesi'],
    'cyber-fox':        ['Cyber Fox', 'Renard Cyber', 'Cyber-Fuchs', 'サイバーフォックス', '赛博狐狸', 'Siber Tilki'],
    'galaxy-mage':      ['Galaxy Mage', 'Mage Galactique', 'Galaxie-Magier', 'ギャラクシー魔導士', '星系法师', 'Galaksi Büyücüsü'],
    'sunset-phoenix':   ['Sunset Phoenix', 'Phénix Couchant', 'Sonnenphönix', 'サンセットフェニックス', '日落凤凰', 'Gün Batımı Ankası'],
    'shadow-samurai':   ['Shadow Samurai', 'Samouraï Ombre', 'Schattensamurai', 'シャドウ侍', '暗影武士', 'Gölge Samuray'],
    'rainbow-star':     ['Rainbow Star', 'Étoile Arc-en-Ciel', 'Regenbogenstern', 'レインボースター', '彩虹之星', 'Gökkuşağı Yıldızı'],
    'storm-dragon':     ['Storm Dragon', 'Dragon Tempête', 'Sturmdrache', 'ストームドラゴン', '风暴巨龙', 'Fırtına Ejderhası'],
    'crystal-golem':    ['Crystal Golem', 'Golem Cristal', 'Kristall-Golem', 'クリスタルゴーレム', '水晶巨人', 'Kristal Golem'],
    'neon-cyber-hero':  ['Neon Cyber Hero', 'Héros Cyber Néon', 'Neon-Cyber-Held', 'ネオンサイバー', '霓虹赛博英雄', 'Neon Siber Kahraman'],
    'desert-prince':    ['Golden Desert Prince', 'Prince du Désert', 'Wüstenprinz', '砂漠の王子', '黄金沙漠王子', 'Altın Çöl Prensi'],
    'starlight-princess':['Starlight Princess', 'Princesse des Étoiles', 'Sternenprinzessin', '星光の王女', '星光公主', 'Yıldız Işığı Prensesi'],
    'solar-phoenix-gold':['Solar Phoenix Legend', 'Phénix Solaire', 'Sonnenphönix Legende', '太陽の伝説鳳凰', '烈日传奇凤凰', 'Güneş Ankası Efsanesi'],

    // 20 Dances
    'happy-hop':        ['Happy Hop', 'Saut Joyeux', 'Freudensprung', 'ハッピーホップ', '快乐跳跃', 'Neşeli Zıplama'],
    'wave-party':       ['Wave Party', 'Fête Coucou', 'Winkeparty', 'ウェーブダンス', '挥手派对', 'El Sallama'],
    'spin-twirl':       ['Spin Twirl', 'Toupie Victoire', 'Siegesdrehung', 'スピンターン', '胜利旋转', 'Zafer Dönüşü'],
    'victory-fist':     ['Victory Fist', 'Poing Victoire', 'Siegesfaust', 'ビクトリー拳', '胜利挥拳', 'Zafer Yumruğu'],
    'wiggle-dance':     ['Wiggle Dance', 'Danse Rigolote', 'Wackeltanz', 'ウィグルダンス', '摇摆舞', 'Sallanma Dansı'],
    'salute-march':     ['Salute March', 'Marche Salut', 'Salut-Marsch', '敬礼マーチ', '敬礼踏步', 'Selam Yürüyüşü'],
    'drum-beat':        ['Drum Beat', 'Rythme Tambour', 'Trommelschlag', 'ドラムビート', '鼓点节奏', 'Davul Ritmi'],
    'disco-point':      ['Disco Point', 'Pose Disco', 'Disco-Pose', 'ディスコポーズ', '迪斯科指舞', 'Disko İşareti'],
    'star-jump':        ['Star Jump', 'Saut Étoile', 'Sternsprung', 'スタージャンプ', '星形跳跃', 'Yıldız Zıplaması'],
    'robot-groove':     ['Robot Groove', 'Groove Robot', 'Roboter-Groove', 'ロボットダンス', '机械舞', 'Robot Dansı'],
    'butterfly-flutter':['Butterfly Flutter', 'Vol Papillon', 'Schmetterling', 'バタフライ', '蝴蝶飞舞', 'Kelebek Çırpışı'],
    'karate-kick':      ['Karate Kick', 'Coup Karaté', 'Karate-Kick', 'カラテキック', '空手道踢', 'Karate Tekmesi'],
    'floss-swing':      ['Floss Swing', 'Danse Floss', 'Floss-Tanz', 'フロスダンス', '甩手舞', 'Floss Dansı'],
    'dab-celebration':  ['Dab Celebration', 'Célébration Dab', 'Dab-Jubel', 'ダブセレブ', 'Dab庆祝', 'Dab Kutlaması'],
    'superhero-pose':   ['Superhero Pose', 'Pose Super-Héros', 'Heldenpose', 'ヒーローポーズ', '超人姿势', 'Süper Kahraman Pozu'],
    'moonwalk-slide':   ['Moonwalk Slide', 'Glisse Lune', 'Moonwalk', 'ムーンウォーク', '太空步', 'Ay Yürüyüşü'],
    'backflip-bounce':  ['Backflip Bounce', 'Salto Arrière', 'Rückwärtssalto', 'バク宙ジャンプ', '后空翻', 'Ters Takla'],
    'rocket-launch':    ['Rocket Launch', 'Décollage Fusée', 'Raketenstart', 'ロケット発射', '火箭发射', 'Roket Fırlatışı'],
    'rainbow-arc':      ['Rainbow Arc', 'Arc-en-Ciel', 'Regenbogen', 'レインボーアーク', '彩虹弧跃', 'Gökkuşağı Yayı'],
    'champion-bow':     ['Champion Bow', 'Salut Champion', 'Meistergruß', '王者の礼', '冠军鞠躬', 'Şampiyon Selamı'],
    'victory-flip':     ['Victory Flip', 'Salto Victoire', 'Siegessalto', 'ビクトリーフリップ', '胜利空翻', 'Zafer Taklası'],
    'confetti-aura':    ['Confetti Aura', 'Aura Confettis', 'Konfetti-Aura', '紙吹雪オーラ', '彩带光环舞', 'Konfeti Aurası'],
    'breakdance-spin':  ['Breakdance Spin', 'Breakdance', 'Breakdance-Drehung', 'ブレイクスピン', '街舞旋转', 'Breakdance Dönüşü'],
    'crown-shuffle':    ['Crown Shuffle', 'Pas Royal', 'Kronen-Shuffle', 'クラウンステップ', '皇冠滑步', 'Taç Adımı'],

    // 20 Stages
    'sunny-classroom':  ['Sunny Classroom', 'Classe Ensoleillée', 'Sonniges Klassenzimmer', '明るい教室', '阳光教室', 'Güneşli Sınıf'],
    'playful-forest':   ['Playful Forest', 'Forêt Joyeuse', 'Fröhlicher Wald', '楽しい森', '欢乐森林', 'Neşeli Orman'],
    'sports-stadium':   ['Sports Stadium', 'Stade Sportif', 'Sportstadion', 'スタジアム', '运动场', 'Stadyum'],
    'golden-desert':    ['Golden Desert', 'Désert Doré', 'Goldene Wüste', '黄金の砂漠', '金色沙漠', 'Altın Çöl'],
    'autumn-park':      ['Autumn Park', 'Parc d’Automne', 'Herbstpark', '秋の公園', '秋日公园', 'Sonbahar Parkı'],
    'library-hall':     ['Library Hall', 'Bibliothèque', 'Bibliothek', '図書館', '图书馆大厅', 'Kütüphane'],
    'snowy-peak':       ['Snowy Peak', 'Sommet Enneigé', 'Schneegipfel', '雪山の頂', '雪山之巅', 'Karlı Zirve'],
    'deep-ocean':       ['Deep Ocean', 'Océan Profond', 'Tiefer Ozean', '深海', '深海世界', 'Derin Okyanus'],
    'candy-land':       ['Candy Land', 'Pays Bonbons', 'Zuckerland', 'キャンディランド', '糖果乐园', 'Şeker Diyarı'],
    'pirate-island':    ['Pirate Island', 'Île Pirate', 'Pirateninsel', '海賊島', '海盗岛', 'Korsan Adası'],
    'coral-reef':       ['Coral Reef', 'Récif Corallien', 'Korallenriff', 'サンゴ礁', '珊瑚礁', 'Mercan Resifi'],
    'sakura-garden':    ['Sakura Garden', 'Jardin Sakura', 'Sakura-Garten', '桜ガーデン', '樱花园', 'Sakura Bahçesi'],
    'cloud-kingdom':    ['Cloud Kingdom', 'Royaume Nuages', 'Wolkenreich', '雲の王国', '云端王国', 'Bulut Krallığı'],
    'outer-space':      ['Outer Space', 'Espace', 'Weltraum', '宇宙空間', '外太空', 'Dış Uzay'],
    'neon-city':        ['Neon City', 'Ville Néon', 'Neonstadt', 'ネオンシティ', '霓虹都市', 'Neon Şehir'],
    'volcano-cave':     ['Volcano Cave', 'Grotte Volcan', 'Vulkanhöhle', '火山洞窟', '火山洞穴', 'Volkan Mağarası'],
    'dino-jungle':      ['Dino Jungle', 'Jungle Dino', 'Dino-Dschungel', '恐竜の森', '恐龙丛林', 'Dinozor Ormanı'],
    'rainbow-meadow':   ['Rainbow Meadow', 'Prairie Arc-en-Ciel', 'Regenbogenwiese', '虹の草原', '彩虹草地', 'Gökkuşağı Çayırı'],
    'midnight-castle':  ['Midnight Castle', 'Château Minuit', 'Mitternachtsschloss', '真夜中の城', '午夜城堡', 'Gece Yarısı Kalesi'],
    'mars-base':        ['Mars Base', 'Base Mars', 'Mars-Basis', '火星基地', '火星基地', 'Mars Üssü'],
    'galaxy-nebula':    ['Galaxy Nebula', 'Nébuleuse Galactique', 'Galaxie-Nebel', '星雲ギャラクシー', '星云银河', 'Galaksi Bulutsusu'],
    'desert-palace':    ['Golden Desert Palace', 'Palais des Sables', 'Wüstenpalast', '黄金の砂宮殿', '黄金沙宫', 'Altın Çöl Sarayı'],
    'aurora-arctic':    ['Arctic Aurora', 'Aurore Boréale', 'Nordlicht-Arktis', 'オーロラ氷原', '极光冰原', 'Kutup Işıkları'],
    'confetti-arena':   ['Confetti Arena', 'Arène Festive', 'Konfetti-Arena', 'フェスティバル会場', '盛典竞技场', 'Kutlama Arenası'],

    // 20 Accessories
    'bow-tie':          ['Bow Tie', 'Nœud Papillon', 'Fliege', '蝶ネクタイ', '蝴蝶结', 'Papyon'],
    'sunglasses':       ['Sunglasses', 'Lunettes Soleil', 'Sonnenbrille', 'サングラス', '太阳镜', 'Güneş Gözlüğü'],
    'party-hat':        ['Party Hat', 'Chapeau Fête', 'Partyhut', 'パーティー帽', '派对帽', 'Parti Şapkası'],
    'ninja-bandana':    ['Ninja Bandana', 'Bandeau Ninja', 'Ninjaband', '忍者バンダナ', '忍者头带', 'Ninja Bandanası'],
    'cat-ears':         ['Cat Ears', 'Oreilles Chat', 'Katzenohren', 'ネコ耳', '猫耳', 'Kedi Kulakları'],
    'bunny-ears':       ['Bunny Ears', 'Oreilles Lapin', 'Hasenohren', 'ウサ耳', '兔耳', 'Tavşan Kulakları'],
    'headphones':       ['Headphones', 'Casque Audio', 'Kopfhörer', 'ヘッドホン', '耳机', 'Kulaklık'],
    'graduation-cap':   ['Graduation Cap', 'Toque Diplômé', 'Doktorhut', '卒業帽', '学士帽', 'Mezuniyet Kepi'],
    'pirate-hat':       ['Pirate Hat', 'Chapeau Pirate', 'Piratenhut', '海賊帽', '海盗帽', 'Korsan Şapkası'],
    'shield-badge':     ['Shield Badge', 'Blason Bouclier', 'Schildabzeichen', '勇者の盾', '冠军盾徽', 'Kalkan Rozeti'],
    'royal-crown':      ['Royal Crown', 'Couronne Royale', 'Königskrone', '王冠', '皇冠', 'Kral Tacı'],
    'wizard-hat':       ['Wizard Hat', 'Chapeau Sorcier', 'Zauberhut', '魔法の帽子', '巫师帽', 'Büyücü Şapkası'],
    'superhero-cape':   ['Superhero Cape', 'Cape Héros', 'Helden-Umhang', 'ヒーローマント', '超人披风', 'Kahraman Pelerini'],
    'halo-ring':        ['Halo Ring', 'Auréole', 'Heiligenschein', '天使の輪', '光环', 'Işık Halesi'],
    'star-wand':        ['Star Wand', 'Baguette Étoile', 'Sternstab', '星のステッキ', '星星魔杖', 'Yıldız Asası'],
    'viking-horns':     ['Viking Horns', 'Cornes Viking', 'Wikingerhörner', 'バイキング兜', '维京角盔', 'Viking Boynuzları'],
    'astronaut-helmet': ['Astronaut Helmet', 'Casque Spatial', 'Astronautenhelm', '宇宙ヘルメット', '宇航头盔', 'Astronot Kaskı'],
    'angel-wings':      ['Angel Wings', 'Ailes d’Ange', 'Engelsflügel', '天使の羽', '天使之翼', 'Melek Kanatları'],
    'jet-pack':         ['Jet Pack', 'Jetpack', 'Jetpack', 'ジェットパック', '喷气背包', 'Jetpack'],
    'dragon-horns':     ['Dragon Horns', 'Cornes Dragon', 'Drachenhörner', 'ドラゴンの角', '巨龙之角', 'Ejderha Boynuzları'],
    'golden-crown-supreme': ['Supreme Golden Crown', 'Couronne Suprême', 'Meisterkrone', '究極の黄金冠', '至尊金皇冠', 'Efsanevi Altın Taç'],
    'confetti-aura-ring':   ['Confetti Star Halo', 'Auréole Confettis', 'Konfetti-Heiligenschein', 'スター紙吹雪輪', '星光彩带环', 'Konfeti Yıldız Halesi'],
    'cyber-visor-neon':     ['Cyber Neon Visor', 'Visière Néon', 'Cyber-Neon-Visier', 'サイバーバイザー', '赛博霓虹目镜', 'Siber Neon Vizör'],
    'phoenix-wings-gold':   ['Golden Phoenix Wings', 'Ailes Phénix Or', 'Goldphönix-Flügel', '黄金鳳凰の翼', '黄金凤凰之翼', 'Altın Anka Kanatları']
  };

  const AVATAR_GROUPS = {
    animals: ['Standing Animals 🐾', 'Animaux debout 🐾', 'Tiere 🐾', '動物キャラ 🐾', '直立动物 🐾', 'Hayvanlar 🐾'],
    robots:  ['Robots 🤖', 'Robots 🤖', 'Roboter 🤖', 'ロボット 🤖', '机器人 🤖', 'Robotlar 🤖'],
    classic: ['Classic ⭐', 'Classique ⭐', 'Klassisch ⭐', 'クラシック ⭐', '经典 ⭐', 'Klasik ⭐']
  };

  const AVATAR_SPECIES = {
    'cat':          ['Cat', 'Chat', 'Katze', 'ネコ', '猫咪', 'Kedi'],
    'dog':          ['Dog', 'Chien', 'Hund', 'イヌ', '小狗', 'Köpek'],
    'bunny':        ['Bunny', 'Lapin', 'Hase', 'ウサギ', '兔子', 'Tavşan'],
    'bear':         ['Bear', 'Ours', 'Bär', 'クマ', '小熊', 'Ayı'],
    'panda':        ['Panda', 'Panda', 'Panda', 'パンダ', '熊猫', 'Panda'],
    'fox':          ['Fox', 'Renard', 'Fuchs', 'キツネ', '狐狸', 'Tilki'],
    'lion':         ['Lion', 'Lion', 'Löwe', 'ライオン', '狮子', 'Aslan'],
    'penguin':      ['Penguin', 'Pingouin', 'Pinguin', 'ペンギン', '企鹅', 'Penguen'],
    'frog':         ['Frog', 'Grenouille', 'Frosch', 'カエル', '青蛙', 'Kurbağa'],
    'dino':         ['Dino', 'Dino', 'Dino', '恐竜', '恐龙', 'Dinozor'],
    'bot-classic':  ['Classic Bot', 'Robot Classique', 'Klassik-Bot', 'クラシックロボ', '经典机器人', 'Klasik Robot'],
    'bot-astro':    ['Astro Bot', 'Robot Spatial', 'Astro-Bot', '宇宙ロボ', '太空机器人', 'Uzay Robotu'],
    'bot-ninja':    ['Ninja Bot', 'Robot Ninja', 'Ninja-Bot', '忍者ロボ', '忍者机器人', 'Ninja Robot'],
    'bot-mecha':    ['Mecha Bot', 'Robot Mecha', 'Mecha-Bot', 'メカロボ', '机甲机器人', 'Meka Robot'],
    'bot-orb':      ['Orb Bot', 'Robot Orbe', 'Orb-Bot', 'スフィアロボ', '球形机器人', 'Küre Robot'],
    'bot-royal':    ['Royal Bot', 'Robot Royal', 'Royal-Bot', 'ロイヤルロボ', '皇家机器人', 'Kraliyet Robotu'],
    'bot-explorer': ['Explorer Bot', 'Robot Explorateur', 'Forscher-Bot', '探検ロボ', '探险机器人', 'Kaşif Robot'],
    'bot-neon':     ['Neon Bot', 'Robot Néon', 'Neon-Bot', 'ネオンロボ', '霓虹机器人', 'Neon Robot'],
    'classic':      ['Classic Hero', 'Héros Classique', 'Klassischer Held', 'クラシックヒーロー', '经典英雄', 'Klasik Kahraman']
  };

  const AVATAR_PARTS = {
    'headShape:round':      ['Round', 'Rond', 'Rund', '丸い', '圆形', 'Yuvarlak'],
    'headShape:cube':       ['Robot Cube', 'Robot Carré', 'Würfel-Bot', '四角ロボ', '方块机器人', 'Kare Robot'],
    'headShape:cat':        ['Cat', 'Chat', 'Katze', 'ネコ', '猫形', 'Kedi'],
    'headShape:bear':       ['Bear', 'Ours', 'Bär', 'クマ', '熊形', 'Ayı'],
    'headShape:star':       ['Star', 'Étoile', 'Stern', '星形', '星形', 'Yıldız'],
    'headShape:alien':      ['Alien', 'Alien', 'Alien', 'エイリアン', '外星人', 'Uzaylı'],
    'ears:none':            ['None', 'Aucune', 'Keine', 'なし', '无', 'Yok'],
    'ears:human':           ['Classic', 'Normales', 'Normal', 'ノーマル', '常规', 'Normal'],
    'ears:cat':             ['Cat Ears', 'Oreilles Chat', 'Katzenohren', 'ネコ耳', '猫耳', 'Kedi'],
    'ears:bunny':           ['Bunny Ears', 'Oreilles Lapin', 'Hasenohren', 'ウサ耳', '兔耳', 'Tavşan'],
    'ears:bear':            ['Bear Ears', 'Oreilles Ours', 'Bärenohren', 'クマ耳', '熊耳', 'Ayı'],
    'ears:elf':             ['Elf Ears', 'Oreilles Elfe', 'Elfenohren', 'エルフ耳', '精灵耳', 'Elf'],
    'ears:antennas':        ['Antennas', 'Antennes', 'Antennen', 'アンテナ', '天线', 'Anten'],
    'ears:horns':           ['Mini Horns', 'Petites Cornes', 'Hörnchen', 'ミニ角', '小角', 'Küçük Boynuz'],
    'eyes:cute':            ['Cute', 'Mignons', 'Niedlich', 'キュート', '可爱', 'Sevimli'],
    'eyes:happy':           ['Happy', 'Joyeux', 'Fröhlich', 'ハッピー', '开心', 'Mutlu'],
    'eyes:shades':          ['Sunglasses', 'Lunettes', 'Sonnenbrille', 'サングラス', '墨镜', 'Gözlük'],
    'eyes:stars':           ['Star Eyes', 'Yeux Étoiles', 'Sternaugen', 'スター目', '星星眼', 'Yıldız Göz'],
    'eyes:visor':           ['Robot Visor', 'Visière Robot', 'Visier', 'バイザー', '护目镜', 'Vizör'],
    'eyes:wink':            ['Wink', 'Clin d’œil', 'Zwinkern', 'ウインク', '眨眼', 'Göz Kırpma'],
    'headgear:none':        ['None', 'Aucun', 'Keine', 'なし', '无', 'Yok'],
    'headgear:smooth':      ['Smooth Hair', 'Lisse', 'Glatt', 'ストレート', '顺滑', 'Düz Saç'],
    'headgear:spiky':       ['Spiky Hair', 'Hérissé', 'Stachelig', 'ツンツン', '刺猬头', 'Dikenli'],
    'headgear:curly':       ['Curly Hair', 'Bouclé', 'Lockig', 'カーリー', '卷发', 'Kıvırcık'],
    'headgear:crown':       ['Crown', 'Couronne', 'Krone', '王冠', '皇冠', 'Taç'],
    'headgear:cap':         ['Sport Cap', 'Casquette', 'Kappe', 'キャップ', '鸭舌帽', 'Şapka'],
    'headgear:wizard':      ['Wizard Hat', 'Sorcier', 'Zauberhut', '魔法帽', '巫师帽', 'Büyücü'],
    'headgear:graduation':  ['Graduation', 'Diplômé', 'Doktorhut', '卒業帽', '学士帽', 'Mezuniyet'],
    'legLength:short':      ['Short', 'Courtes', 'Kurz', '短い', '短', 'Kısa'],
    'legLength:medium':     ['Medium', 'Moyennes', 'Mittel', '普通', '中', 'Orta'],
    'legLength:long':       ['Long', 'Longues', 'Lang', '長い', '长', 'Uzun'],
    'bodyStyle:slim':       ['Slim', 'Mince', 'Schlank', 'スリム', '纤瘦', 'İnce'],
    'bodyStyle:classic':    ['Classic', 'Classique', 'Klassisch', '標準', '标准', 'Klasik'],
    'bodyStyle:chubby':     ['Cute Chubby', 'Rondouillet', 'Knuddelig', 'ぷっくり', '圆润', 'Tombul'],
    'backProp:none':        ['None', 'Aucun', 'Keine', 'なし', '无', 'Yok'],
    'backProp:cat-tail':    ['Cat Tail', 'Queue Chat', 'Katzenschwanz', 'ネコのしっぽ', '猫尾', 'Kedi Kuyruğu'],
    'backProp:fox-tail':    ['Fox Tail', 'Queue Renard', 'Fuchsschwanz', 'キツネのしっぽ', '狐尾', 'Tilki Kuyruğu'],
    'backProp:bunny-tail':  ['Bunny Tail', 'Queue Lapin', 'Hasenschwanz', 'ウサギのしっぽ', '兔尾', 'Tavşan Kuyruğu'],
    'backProp:dragon-tail': ['Dragon Tail', 'Queue Dragon', 'Drachenschwanz', 'ドラゴンのしっぽ', '龙尾', 'Ejderha Kuyruğu'],
    'backProp:wings':       ['Angel Wings', 'Ailes d’Ange', 'Flügel', '天使の羽', '天使翅膀', 'Melek Kanatları'],
    'backProp:cape':        ['Hero Cape', 'Cape Héros', 'Umhang', 'マント', '披风', 'Pelerin'],
    'backProp:jetpack':     ['Jetpack', 'Jetpack', 'Jetpack', 'ジェットパック', '喷气背包', 'Jetpack']
  };

  function pick(map, key, fallback) {
    const l = lang();
    if (l === 'ar') return fallback;
    const idx = ['en', 'fr', 'de', 'ja', 'zh', 'tr'].indexOf(l);
    if (idx === -1) return fallback;
    const arr = map[key];
    return (arr && arr[idx]) ? arr[idx] : fallback;
  }

  I18N.itemName = function (id, fallback) { return pick(SHOP_NAMES, id, fallback); };
  I18N.itemDesc = function (item) {
    if (!item) return '';
    if (lang() === 'ar') return item.desc || '';
    const r = I18N.rarityLabel(item.rarity);
    return I18N.t('shop_item_desc_generic', { rarity: r });
  };
  I18N.rarityLabel = function (rarity) {
    const k = 'rarity_' + (rarity || 'common');
    return I18N.t(k);
  };
  I18N.missionTitle = function (m) {
    if (!m) return '';
    if (m.type === 'streak') return I18N.t('mission_streak', { n: m.target || 5 });
    if (m.type === 'table') return I18N.t('mission_table', { tbl: m.table || 2 });
    if (m.type === 'dances') return I18N.t('mission_dances', { n: m.target || 3 });
    return m.title || '';
  };
  I18N.avatarGroupLabel = function (id, fallback) { return pick(AVATAR_GROUPS, id, fallback); };
  I18N.avatarSpeciesLabel = function (id, fallback) { return pick(AVATAR_SPECIES, id, fallback); };
  I18N.avatarPartLabel = function (prop, id, fallback) { return pick(AVATAR_PARTS, prop + ':' + id, fallback); };
})(window);
