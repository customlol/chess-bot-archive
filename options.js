'use strict';

const ext = globalThis.browser || globalThis.chrome;
const storage = globalThis.cbaStorage || {
  get: (keys) => ext.storage.local.get(keys),
  set: (items) => ext.storage.local.set(items),
  onChanged: (fn) => ext.storage.onChanged.addListener((c, a) => a === 'local' && fn(c, a)),
};
const progressApi = globalThis.cbaProgress;
const XOR_KEY = 'cH3$sWh1$p3rER';
const DEFAULT_AVATAR =
  'https://images.chesscomfiles.com/uploads/v1/user/86372808.f93673f8.200x200o.3fbbc6d3beb4.png';
const DEFAULT_TABS = ['Custom', 'Extras', '2026', '2025', '2024', '2023', '2022', '2021'];

const PHRASE_KEY_TO_SPEECH_MAP = {
  won: ['botchat-computer_win_by_checkmate-1'],
  lost: ['botchat-player_win_by_checkmate-1'],
  draw: ['botchat-computer_gameover_draw-1', 'botchat-player_gameover_draw-1'],
  winning: ['botchat-computer_strong_advantage-1'],
  losing: ['botchat-player_strong_advantage-1'],
  givingCheck: ['botchat-computer_gives_check-1'],
  beingChecked: ['botchat-player_gives_check-1'],
  capturingQueen: ['botchat-computer_captures_queen-1'],
  queenCaptured: ['botchat-player_captures_queen-1'],
  promotingPawn: ['botchat-computer_promotes-1'],
  playerPawnPromote: ['botchat-player_promotes-1'],
  firstCapture: ['botchat-computer_first_capture-1', 'botchat-player_first_capture-1'],
  threatening: ['botchat-computer_threat-1'],
  computerHasMateInX: ['botchat-computer_has_mate_in_x-1'],
  playerHasMateInX: ['botchat-player_has_mate_in_x-1'],
  random: [
    'botchat-computer_idle_banter-1',
    'botchat-computer_starts-1',
    'botchat-player_starts-1',
  ],
  openingE4: ['botchat-computer_opening_e4-1', 'botchat-player_opening_e4-1'],
  openingD4: ['botchat-computer_opening_d4-1', 'botchat-player_opening_d4-1'],
  openingC4English: [
    'botchat-computer_opening_c4_english-1',
    'botchat-player_opening_c4_english-1',
  ],
  openingNf3: ['botchat-computer_opening_nf3-1', 'botchat-player_opening_nf3-1'],
  openingE4E5KingsPawn: [
    'botchat-computer_opening_e4_e5_kings_pawn-1',
    'botchat-player_opening_e4_e5_kings_pawn-1',
  ],
  openingE4C5Sicilian: [
    'botchat-computer_opening_e4_c5_sicilian-1',
    'botchat-player_opening_e4_c5_sicilian-1',
  ],
  openingE4C6Carokann: [
    'botchat-computer_opening_e4_c6_caro_kann-1',
    'botchat-player_opening_e4_c6_caro_kann-1',
  ],
  openingE4E6French: [
    'botchat-computer_opening_e4_e6_french-1',
    'botchat-player_opening_e4_e6_french-1',
  ],
  openingD4Nf6Indian: [
    'botchat-computer_opening_d4_nf6_indian-1',
    'botchat-player_opening_d4_nf6_indian-1',
  ],
  openingD4D5QueensGambit: [
    'botchat-computer_opening_d4_d5_queens_gambit-1',
    'botchat-player_opening_d4_d5_queens_gambit-1',
  ],
  openingOther: ['botchat-computer_opening_other-1', 'botchat-player_opening_other-1'],
  userSpendsMoreThan15SecondsOnAMove: ['botchat-player_idle_15s-1'],
  userSpendsMoreThan1MinuteOnAMove: ['botchat-player_idle_1m-1'],
  userSpendsMoreThan3MinutesOnMove: ['botchat-player_idle_3m-1'],
};

const V2_SPEECH_TEMPLATE_KEYS = [
  'botchat-computer_captures-1',
  'botchat-computer_captures-2',
  'botchat-computer_captures-3',
  'botchat-computer_captures-4',
  'botchat-computer_captures-5',
  'botchat-computer_captures-6',
  'botchat-computer_captures-7',
  'botchat-computer_captures_knight-1',
  'botchat-computer_captures_pawn-1',
  'botchat-computer_captures_queen-1',
  'botchat-computer_captures_rook-1',
  'botchat-computer_castles-1',
  'botchat-computer_classification_best-1',
  'botchat-computer_classification_best-2',
  'botchat-computer_classification_best-3',
  'botchat-computer_classification_best-4',
  'botchat-computer_classification_best-5',
  'botchat-computer_classification_best-6',
  'botchat-computer_classification_blunder-1',
  'botchat-computer_classification_blunder-2',
  'botchat-computer_classification_blunder-3',
  'botchat-computer_classification_blunder-4',
  'botchat-computer_classification_blunder-5',
  'botchat-computer_classification_book-1',
  'botchat-computer_classification_book-2',
  'botchat-computer_classification_book-3',
  'botchat-computer_classification_excellent-1',
  'botchat-computer_classification_excellent-2',
  'botchat-computer_classification_excellent-3',
  'botchat-computer_classification_excellent-4',
  'botchat-computer_classification_excellent-5',
  'botchat-computer_classification_good-1',
  'botchat-computer_classification_good-2',
  'botchat-computer_classification_good-3',
  'botchat-computer_classification_good-4',
  'botchat-computer_classification_inaccuracy-1',
  'botchat-computer_classification_inaccuracy-2',
  'botchat-computer_classification_inaccuracy-3',
  'botchat-computer_classification_missed-1',
  'botchat-computer_classification_missed-2',
  'botchat-computer_classification_missed-3',
  'botchat-computer_classification_mistake-1',
  'botchat-computer_classification_mistake-2',
  'botchat-computer_creates_critical_position-1',
  'botchat-computer_defends_piece-1',
  'botchat-computer_defends_piece-2',
  'botchat-computer_defends_piece-3',
  'botchat-computer_develops_knight-1',
  'botchat-computer_develops_knight-2',
  'botchat-computer_develops_knight-3',
  'botchat-computer_develops_knight-4',
  'botchat-computer_develops_knight-5',
  'botchat-computer_develops_rook-1',
  'botchat-computer_draw_by_stalemate_blunder_mating-1',
  'botchat-computer_draw_by_stalemate_blunder_winning-1',
  'botchat-computer_draws-1',
  'botchat-computer_fifteen_ply_no_capture-1',
  'botchat-computer_first_capture-1',
  'botchat-computer_first_move-1',
  'botchat-computer_idle_banter-1',
  'botchat-computer_idle_banter-10',
  'botchat-computer_idle_banter-2',
  'botchat-computer_idle_banter-3',
  'botchat-computer_idle_banter-4',
  'botchat-computer_idle_banter-5',
  'botchat-computer_idle_banter-6',
  'botchat-computer_idle_banter-7',
  'botchat-computer_idle_banter-8',
  'botchat-computer_idle_banter-9',
  'botchat-computer_midgame_advantage-1',
  'botchat-computer_moves_queen-1',
  'botchat-computer_opponent_resignation-1',
  'botchat-computer_retreat-1',
  'botchat-computer_retreat-2',
  'botchat-computer_retreat-3',
  'botchat-computer_second_move-1',
  'botchat-computer_starts-1',
  'botchat-computer_third_move-1',
  'botchat-computer_threat-1',
  'botchat-computer_threat-2',
  'botchat-computer_timeout-1',
  'botchat-computer_trade_offer_accepted-1',
  'botchat-computer_win_by_checkmate-1',
  'botchat-player_captures-1',
  'botchat-player_captures-2',
  'botchat-player_captures-3',
  'botchat-player_captures-4',
  'botchat-player_captures-5',
  'botchat-player_captures-6',
  'botchat-player_captures-7',
  'botchat-player_captures_queen-1',
  'botchat-player_castles-1',
  'botchat-player_classification_best-1',
  'botchat-player_classification_best-2',
  'botchat-player_classification_best-3',
  'botchat-player_classification_best-4',
  'botchat-player_classification_best-5',
  'botchat-player_classification_best-6',
  'botchat-player_classification_best-7',
  'botchat-player_classification_brilliant-1',
  'botchat-player_draw_by_stalemate_blunder_mating-1',
  'botchat-player_draw_by_stalemate_blunder_winning-1',
  'botchat-player_draws-1',
  'botchat-player_first_capture-1',
  'botchat-player_first_move-1',
  'botchat-player_midgame_advantage-1',
  'botchat-player_opponent_resignation-1',
  'botchat-player_second_move-1',
  'botchat-player_starts-1',
  'botchat-player_third_move-1',
  'botchat-player_threat-1',
  'botchat-player_timeout-1',
  'botchat-player_trade_offer_accepted-1',
  'botchat-player_win_by_checkmate-1',
];

const SHARE_PREFIX = 'CBA1:';
const SHARE_MAX_INPUT_CHARS = 512 * 1024;
const SHARE_WARN_THRESHOLD = 4000;
const RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_TOKEN_RE = /^[a-z0-9_-]{1,64}$/i;
const FORBIDDEN_OBJ_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

let archiveTabs = [];
let archiveBotUsernames = new Set();
let currentBeatenBots = {};
let currentCustomBots = [];
let pendingImportBot = null;
let activeShareBot = null;
let cachedCompressedAvatar = null;
let cachedCompressedSource = '';

function showStatus(msg, isError = false) {
  const el = document.getElementById('status-msg');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('error', Boolean(isError));
}

function showProgressStatus(msg, isError = false) {
  const el = document.getElementById('progress-status-msg');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('error', Boolean(isError));
}

function makeDeterministicUserId(username) {
  const s = String(username || 'custom').toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 900000000 + ((h >>> 0) % 90000000);
}

function buildPhraseListFromSpeechMap(speechMap) {
  const pl = {};
  for (const k of Object.keys(PHRASE_KEY_TO_SPEECH_MAP)) {
    pl[k] = '';
  }
  if (!speechMap || typeof speechMap !== 'object') return pl;
  for (const [phraseKey, mappedKeys] of Object.entries(PHRASE_KEY_TO_SPEECH_MAP)) {
    for (const mk of mappedKeys) {
      if (typeof speechMap[mk] === 'string' && speechMap[mk].trim()) {
        pl[phraseKey] = speechMap[mk].trim();
        break;
      }
    }
  }
  return pl;
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'cba-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function sanitizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

function jsonStringifyAscii(obj) {
  return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (ch) =>
    '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')
  );
}

function normalizeSpeechPayload(parsed, fallbackIntro) {
  const sourceMap =
    parsed && typeof parsed.speech_map === 'object' && parsed.speech_map !== null && !Array.isArray(parsed.speech_map)
      ? parsed.speech_map
      : parsed;

  const speechMap = {};
  for (const [key, val] of Object.entries(sourceMap)) {
    if (typeof val !== 'string') continue;
    const cleanVal = val.replace(/\*/g, '\u2217').trim();
    if (!cleanVal) continue;

    if (PHRASE_KEY_TO_SPEECH_MAP[key]) {
      for (const mappedKey of PHRASE_KEY_TO_SPEECH_MAP[key]) {
        if (!speechMap[mappedKey]) speechMap[mappedKey] = cleanVal;
      }
    } else {
      speechMap[key] = cleanVal;
    }
  }

  if (Object.keys(speechMap).length === 0) return null;

  const intro = String(fallbackIntro || '').replace(/\*/g, '\u2217').trim();
  if (!speechMap['botchat-player_starts-1']) {
    if (speechMap['botchat-computer_starts-1']) {
      speechMap['botchat-player_starts-1'] = speechMap['botchat-computer_starts-1'];
    } else if (intro) {
      speechMap['botchat-player_starts-1'] = intro;
    }
  }
  if (!speechMap['botchat-computer_starts-1']) {
    if (speechMap['botchat-player_starts-1']) {
      speechMap['botchat-computer_starts-1'] = speechMap['botchat-player_starts-1'];
    } else if (intro) {
      speechMap['botchat-computer_starts-1'] = intro;
    }
  }

  return speechMap;
}

function encodeSpeech(speechMap) {
  const jsonStr = jsonStringifyAscii({ bot_actions: {}, speech_map: speechMap });
  const raw = new TextEncoder().encode(jsonStr);
  const key = new TextEncoder().encode(XOR_KEY);
  let bin = '';
  for (let i = 0; i < raw.length; i++) {
    bin += String.fromCharCode(raw[i] ^ key[i % key.length]);
  }
  return btoa(bin);
}

function decodeSpeech(encodedStr) {
  if (!encodedStr || typeof encodedStr !== 'string') return null;
  try {
    const bin = atob(encodedStr.trim());
    const key = new TextEncoder().encode(XOR_KEY);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) ^ key[i % key.length];
    }
    const jsonStr = new TextDecoder('utf-8').decode(out);
    const parsed = JSON.parse(jsonStr);
    if (
      parsed &&
      typeof parsed.speech_map === 'object' &&
      parsed.speech_map !== null &&
      !Array.isArray(parsed.speech_map)
    ) {
      return parsed.speech_map;
    }
    return null;
  } catch (_) {
    return null;
  }
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) {
    throw new Error('Malformed Base64 data.');
  }
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function sanitizeAvatarUrl(raw, strict = false) {
  const val = String(raw || '').trim();
  if (!val) return DEFAULT_AVATAR;

  if (/^data:/i.test(val)) {
    const compact = val.replace(/\s+/g, '');
    if (compact.length > 380 * 1024) {
      if (strict) throw new Error('Avatar data URI is too large (max ~380 KB).');
      return DEFAULT_AVATAR;
    }
    if (!RASTER_DATA_URI_RE.test(compact)) {
      if (strict) {
        throw new Error('Blocked unsafe avatar data URI (only PNG, JPEG, WebP, or GIF allowed).');
      }
      return DEFAULT_AVATAR;
    }
    return compact;
  }

  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      if (strict) {
        throw new Error(`Blocked unsafe avatar protocol "${parsed.protocol}" (only http/https allowed).`);
      }
      return DEFAULT_AVATAR;
    }
    if (parsed.href.length > 2048) {
      if (strict) throw new Error('Avatar URL exceeds maximum length.');
      return DEFAULT_AVATAR;
    }
    return parsed.href;
  } catch (err) {
    if (strict) {
      throw err instanceof Error && err.message.startsWith('Blocked')
        ? err
        : new Error('Invalid avatar URL.');
    }
    return DEFAULT_AVATAR;
  }
}

function sanitizeToken(raw, fallback) {
  const s = String(raw || '').trim();
  return SAFE_TOKEN_RE.test(s) ? s : fallback;
}

function sanitizeTextField(raw, maxLen, fallback) {
  const s = String(raw || '').trim().slice(0, maxLen);
  return s || fallback;
}

function sanitizeSpeechObject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source =
    raw.speech_map && typeof raw.speech_map === 'object' && !Array.isArray(raw.speech_map)
      ? raw.speech_map
      : raw;
  const clean = {};
  let count = 0;
  for (const [k, v] of Object.entries(source)) {
    if (count >= 300) break;
    if (!k || k.length > 96 || FORBIDDEN_OBJ_KEYS.has(k)) continue;
    if (typeof v !== 'string') continue;
    const text = v.trim().slice(0, 500);
    if (!text) continue;
    clean[k] = text;
    count++;
  }
  return count > 0 ? clean : null;
}

function serializeBotToShareCode(bot, options = {}) {
  const omitAvatar = Boolean(options.omitAvatar);
  const avatarSource =
    options.avatarOverride !== undefined
      ? options.avatarOverride
      : bot.imageUrl || bot.avatarWithoutBackground || '';
  const avatarClean = omitAvatar ? '' : sanitizeAvatarUrl(avatarSource, false);

  const payload = {
    v: 1,
    u: sanitizeUsername(bot.username).slice(0, 60),
    n: sanitizeTextField(bot.name, 80, bot.username),
    r: clampNumber(bot.rating, 100, 3500, 1400),
    k: clampNumber(bot.komodoSkillLevel, 1, 25, 12),
    p: sanitizeToken(bot.personality, 'default'),
    b: sanitizeToken(bot.book, 'balanced'),
  };

  const desc = sanitizeTextField(bot.description, 400, '');
  if (desc && desc !== 'A custom bot.') payload.d = desc;

  const groupName = sanitizeTextField(bot._groupName, 60, 'Custom');
  if (groupName && groupName !== 'Custom') payload.g = groupName;

  const tab = sanitizeTextField(bot._tab, 30, 'Custom');
  if (tab && tab !== 'Custom') payload.t = tab;

  const cc = typeof bot.countryCode === 'string' ? bot.countryCode.trim().toLowerCase() : 'us';
  if (/^[a-z]{2}$/.test(cc) && cc !== 'us') payload.c = cc;

  if (!omitAvatar && avatarClean && avatarClean !== DEFAULT_AVATAR) {
    payload.a = avatarClean;
  }

  let speechObj = null;
  if (bot._rawSpeech && typeof bot._rawSpeech === 'object') {
    speechObj = sanitizeSpeechObject(bot._rawSpeech);
  } else if (bot._inlineSpeech) {
    speechObj = sanitizeSpeechObject(decodeSpeech(bot._inlineSpeech));
  }
  if (speechObj) payload.s = speechObj;

  return SHARE_PREFIX + utf8ToBase64(JSON.stringify(payload));
}

function decodeShareCode(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Paste a CBA1: share code to preview.');
  }
  if (trimmed.length > SHARE_MAX_INPUT_CHARS) {
    throw new Error('Share code is too large (exceeds 512 KB limit).');
  }
  if (!trimmed.startsWith(SHARE_PREFIX)) {
    throw new Error('Share code must start with "CBA1:".');
  }

  const encodedBody = trimmed.slice(SHARE_PREFIX.length);
  const jsonStr = base64ToUtf8(encodedBody);

  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new Error('Share code contains malformed JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Share code payload must be a JSON object.');
  }
  if (parsed.v !== undefined && parsed.v !== 1) {
    throw new Error(`Unsupported share code version (v${String(parsed.v)}).`);
  }

  const rawUsername = parsed.u !== undefined ? parsed.u : parsed.username;
  const username = sanitizeUsername(rawUsername).slice(0, 60);
  if (!username) {
    throw new Error('Share code is missing a valid bot username.');
  }

  const rawName = parsed.n !== undefined ? parsed.n : parsed.name;
  const name = sanitizeTextField(rawName, 80, '');
  if (!name) {
    throw new Error('Share code is missing a valid bot name.');
  }

  const rawAvatar = parsed.a !== undefined ? parsed.a : parsed.imageUrl || parsed.avatar;
  const avatarUrl = rawAvatar ? sanitizeAvatarUrl(rawAvatar, true) : DEFAULT_AVATAR;

  const description = sanitizeTextField(
    parsed.d !== undefined ? parsed.d : parsed.description,
    400,
    'A custom bot.'
  );
  const groupName = sanitizeTextField(
    parsed.g !== undefined ? parsed.g : parsed._groupName || parsed.groupName,
    60,
    'Custom'
  );
  const tab = sanitizeTextField(
    parsed.t !== undefined ? parsed.t : parsed._tab || parsed.tab,
    30,
    'Custom'
  );
  const rawCc = String(parsed.c !== undefined ? parsed.c : parsed.countryCode || 'us')
    .trim()
    .toLowerCase();
  const countryCode = /^[a-z]{2}$/.test(rawCc) ? rawCc : 'us';

  const rating = clampNumber(
    parsed.r !== undefined ? parsed.r : parsed.rating,
    100,
    3500,
    1400
  );
  const komodoSkillLevel = clampNumber(
    parsed.k !== undefined ? parsed.k : parsed.komodoSkillLevel,
    1,
    25,
    12
  );
  const personality = sanitizeToken(
    parsed.p !== undefined ? parsed.p : parsed.personality,
    'default'
  );
  const book = sanitizeToken(parsed.b !== undefined ? parsed.b : parsed.book, 'balanced');

  const rawSpeech = parsed.s !== undefined ? parsed.s : parsed.speech;
  let encodedSpeech = null;
  let speechLineCount = 0;
  if (rawSpeech !== undefined && rawSpeech !== null) {
    if (typeof rawSpeech !== 'object' || Array.isArray(rawSpeech)) {
      throw new Error('Share code speech phrases must be a JSON object.');
    }
    const cleanSpeech = sanitizeSpeechObject(rawSpeech);
    if (cleanSpeech) {
      speechLineCount = Object.keys(cleanSpeech).length;
      const speechMap = normalizeSpeechPayload(cleanSpeech, description);
      if (speechMap) encodedSpeech = encodeSpeech(speechMap);
    }
  }

  const botId = makeUuid();
  const decodedSpeechMap = encodedSpeech ? decodeSpeech(encodedSpeech) : null;
  const bot = {
    id: botId,
    sortOrder: 0,
    username,
    classification: groupName,
    name,
    userId: makeDeterministicUserId(username),
    premium: false,
    komodoSkillLevel,
    adapt: false,
    personality,
    book,
    countryCode,
    rating,
    ratingText: '',
    description,
    v2: true,
    themeUuid: '',
    crownEarned: 0,
    imageUrl: avatarUrl,
    imageUrlOverride: '',
    phraseList: buildPhraseListFromSpeechMap(decodedSpeechMap),
    fenAsBlack: '',
    fenAsWhite: '',
    avatarWithoutBackground: avatarUrl,
    hasCustomModal: false,
    customModalRequiresAccountActivation: false,
    _isCustom: true,
    _groupName: groupName,
    _tab: tab,
    _hasSpeech: Boolean(encodedSpeech),
    _inlineSpeech: encodedSpeech,
  };

  return { bot, speechLineCount };
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}

function compressDataUriAvatar(dataUri) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 128;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxDim) * scale));
        const h = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUri);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        let best = dataUri;
        for (const [mime, quality] of [
          ['image/webp', 0.72],
          ['image/jpeg', 0.72],
          ['image/webp', 0.5],
          ['image/jpeg', 0.55],
        ]) {
          try {
            const candidate = canvas.toDataURL(mime, quality);
            if (candidate && candidate.startsWith(`data:${mime};base64,`) && candidate.length < best.length) {
              best = candidate;
            }
          } catch (_) {}
        }
        resolve(best);
      } catch (_) {
        resolve(dataUri);
      }
    };
    img.onerror = () => resolve(dataUri);
    img.src = dataUri;
  });
}

function normalizeCustomBot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const username = sanitizeUsername(raw.username);
  if (!username) return null;

  const name = String(raw.name || username).trim() || username;
  const groupName = String(raw._groupName || 'Custom').trim() || 'Custom';
  const tab = String(raw._tab || 'Custom').trim() || 'Custom';
  const avatarUrl = sanitizeAvatarUrl(raw.imageUrl || raw.avatarWithoutBackground || DEFAULT_AVATAR, false);
  const inlineSpeech = typeof raw._inlineSpeech === 'string' && raw._inlineSpeech.trim()
    ? raw._inlineSpeech.trim()
    : null;

  const decodedSpeechMap = inlineSpeech ? decodeSpeech(inlineSpeech) : null;
  const rawId =
    typeof raw.id === 'string' && raw.id.trim() && !raw.id.trim().startsWith('custom-')
      ? raw.id.trim()
      : typeof raw.uuid === 'string' && raw.uuid.trim()
        ? raw.uuid.trim()
        : makeUuid();

  return {
    id: rawId,
    sortOrder: Number.isFinite(Number(raw.sortOrder)) ? Number(raw.sortOrder) : 0,
    username,
    classification: groupName,
    name,
    userId:
      Number.isFinite(Number(raw.userId)) && Number(raw.userId) > 0
        ? Math.round(Number(raw.userId))
        : makeDeterministicUserId(username),
    premium: false,
    komodoSkillLevel: clampNumber(raw.komodoSkillLevel, 1, 25, 12),
    adapt: false,
    personality: String(raw.personality || 'default').trim() || 'default',
    book: String(raw.book || 'balanced').trim() || 'balanced',
    countryCode: typeof raw.countryCode === 'string' && raw.countryCode.trim()
      ? raw.countryCode.trim().toLowerCase().slice(0, 2)
      : 'us',
    rating: clampNumber(raw.rating, 100, 3500, 1400),
    ratingText: typeof raw.ratingText === 'string' ? raw.ratingText : '',
    description: String(raw.description || '').trim() || 'A custom bot.',
    v2: true,
    themeUuid: typeof raw.themeUuid === 'string' ? raw.themeUuid : '',
    crownEarned: Number.isFinite(Number(raw.crownEarned)) ? Number(raw.crownEarned) : 0,
    imageUrl: avatarUrl,
    imageUrlOverride: '',
    phraseList:
      raw.phraseList && typeof raw.phraseList === 'object' && !Array.isArray(raw.phraseList)
        ? raw.phraseList
        : buildPhraseListFromSpeechMap(decodedSpeechMap),
    fenAsBlack: '',
    fenAsWhite: '',
    avatarWithoutBackground: String(raw.avatarWithoutBackground || avatarUrl).trim() || avatarUrl,
    hasCustomModal: false,
    customModalRequiresAccountActivation: false,
    _isCustom: true,
    _groupName: groupName,
    _tab: tab,
    _hasSpeech: Boolean(inlineSpeech || raw._hasSpeech),
    _inlineSpeech: inlineSpeech,
  };
}

async function getBots() {
  const res = await storage.get({ customBots: [] });
  return Array.isArray(res.customBots) ? res.customBots : [];
}

async function getBeatenBots() {
  const res = await storage.get({ beatenBots: {} });
  return progressApi
    ? progressApi.normalizeBeatenMap(res.beatenBots)
    : res.beatenBots && typeof res.beatenBots === 'object'
      ? res.beatenBots
      : {};
}

function renderProgressSummary() {
  const summaryEl = document.getElementById('progress-summary');
  const barEl = document.getElementById('progress-bar-fill');
  if (!summaryEl) return;

  const knownUsernames = new Set(archiveBotUsernames);
  for (const b of currentCustomBots) {
    if (b && b.username) knownUsernames.add(String(b.username).toLowerCase());
  }

  const beatenKeys = Object.keys(currentBeatenBots);
  let matchedBeaten = 0;
  for (const k of beatenKeys) {
    if (knownUsernames.has(k)) matchedBeaten++;
  }

  const totalKnown = knownUsernames.size;
  const totalBeaten = beatenKeys.length;
  const pct = totalKnown > 0 ? Math.min(100, Math.round((matchedBeaten / totalKnown) * 100)) : 0;

  summaryEl.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = `${matchedBeaten} / ${totalKnown}`;
  summaryEl.appendChild(strong);
  summaryEl.appendChild(
    document.createTextNode(
      ` archived & custom bots beaten (${pct}%)` +
        (totalBeaten > matchedBeaten ? ` • ${totalBeaten} total crowns stored` : '')
    )
  );

  if (barEl) {
    barEl.style.width = `${pct}%`;
  }
}

function syncTabDatalist(bots) {
  const datalist = document.getElementById('tab-options');
  if (!datalist) return;

  const seen = new Map();
  const candidates = [
    ...DEFAULT_TABS,
    ...archiveTabs,
    ...(Array.isArray(bots) ? bots.map((b) => b && b._tab) : []),
  ];

  for (const raw of candidates) {
    const label = String(raw || '').trim();
    if (!label) continue;
    const low = label.toLowerCase();
    if (!seen.has(low)) seen.set(low, label);
  }

  datalist.textContent = '';
  for (const label of seen.values()) {
    const opt = document.createElement('option');
    opt.value = label;
    datalist.appendChild(opt);
  }
}

async function loadArchiveTabs() {
  try {
    const resp = await fetch(ext.runtime.getURL('data/archived_bots.json'));
    const data = await resp.json();
    const tabs = [];
    const usernames = new Set();
    for (const g of data.botGroups || []) {
      const y = String(g && g.year !== undefined ? g.year : '').trim();
      if (y) tabs.push(y);
      for (const b of (g && g.botPersonalities) || []) {
        if (b && b.username) usernames.add(String(b.username).toLowerCase());
      }
    }
    archiveTabs = tabs;
    archiveBotUsernames = usernames;
  } catch (_) {
    archiveTabs = [];
    archiveBotUsernames = new Set();
  }
}

async function saveBots(bots) {
  currentCustomBots = bots;
  await storage.set({ customBots: bots });
  syncTabDatalist(bots);
  renderList(bots);
  renderProgressSummary();
}

function renderList(bots) {
  const list = document.getElementById('bot-list');
  if (!list) return;
  list.textContent = '';

  if (!bots.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No custom bots yet.';
    list.appendChild(empty);
    return;
  }

  bots.forEach((bot) => {
    const card = document.createElement('div');
    card.className = 'bot-card';

    const info = document.createElement('div');
    const title = document.createElement('span');
    const nameEl = document.createElement('b');
    nameEl.textContent = bot.name;
    title.appendChild(nameEl);
    title.appendChild(document.createTextNode(` (${bot.rating}) — @${bot.username}`));

    const meta = document.createElement('span');
    meta.className = 'bot-meta';
    const decodedLines = bot._inlineSpeech ? decodeSpeech(bot._inlineSpeech) : null;
    const lineCount = decodedLines ? Object.keys(decodedLines).length : 0;
    const speechTag = lineCount > 0
      ? `  •  Has speech (${lineCount} lines)`
      : bot._hasSpeech || bot._inlineSpeech
        ? '  •  Has speech'
        : '';
    meta.textContent = `Group: ${bot._groupName || 'Custom'}  •  Tab: ${bot._tab || 'Custom'}${speechTag}`;

    info.appendChild(title);
    info.appendChild(meta);

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'bot-card-actions';

    const shareBtn = document.createElement('button');
    shareBtn.className = 'secondary';
    shareBtn.type = 'button';
    shareBtn.textContent = 'Copy Share Code';
    shareBtn.addEventListener('click', () => {
      handleCopyShareCodeForBot(bot);
    });

    const del = document.createElement('button');
    del.className = 'danger';
    del.type = 'button';
    del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      const targetUser = String(bot.username || '').toLowerCase();
      const updated = (await getBots()).filter(
        (b) => String(b && b.username ? b.username : '').toLowerCase() !== targetUser
      );
      await saveBots(updated);
      showStatus(`Deleted custom bot @${bot.username}.`);
    });

    actionsWrap.appendChild(shareBtn);
    actionsWrap.appendChild(del);

    card.appendChild(info);
    card.appendChild(actionsWrap);
    list.appendChild(card);
  });
}

function buildBotFromForm() {
  const username = sanitizeUsername(document.getElementById('username')?.value).slice(0, 60);
  if (!username) {
    showStatus('Please enter a valid username (letters, numbers, _ or -).', true);
    return null;
  }

  const name = sanitizeTextField(document.getElementById('name')?.value, 80, '');
  if (!name) {
    showStatus('Please enter a bot name.', true);
    return null;
  }

  const groupName = sanitizeTextField(document.getElementById('groupName')?.value, 60, 'Custom');
  const tab = sanitizeTextField(document.getElementById('tab')?.value, 30, 'Custom');
  const description = sanitizeTextField(
    document.getElementById('description')?.value,
    400,
    'A custom bot.'
  );
  const rating = clampNumber(document.getElementById('rating')?.value, 100, 3500, 1400);
  const komodoSkillLevel = clampNumber(document.getElementById('skill')?.value, 1, 25, 12);
  const speechRaw = (document.getElementById('speech')?.value || '').trim();
  const rawAvatar = (document.getElementById('avatar')?.value || '').trim();

  let avatarUrl;
  try {
    avatarUrl = rawAvatar ? sanitizeAvatarUrl(rawAvatar, true) : DEFAULT_AVATAR;
  } catch (err) {
    showStatus(err.message || 'Invalid avatar URL.', true);
    return null;
  }

  let encodedSpeech = null;
  let rawSpeechObj = null;
  let normalizedSpeechMap = null;
  if (speechRaw) {
    try {
      const parsed = JSON.parse(speechRaw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Chat Lines must be a JSON object.');
      }
      rawSpeechObj = sanitizeSpeechObject(parsed);
      normalizedSpeechMap = normalizeSpeechPayload(parsed, description);
      if (normalizedSpeechMap) encodedSpeech = encodeSpeech(normalizedSpeechMap);
    } catch {
      showStatus(
        'Invalid JSON in Chat Lines. Provide a JSON object like {"won": "Haha!", "lost": "No way!"}.',
        true
      );
      return null;
    }
  }

  return {
    id: makeUuid(),
    sortOrder: 0,
    username,
    classification: groupName,
    name,
    userId: makeDeterministicUserId(username),
    premium: false,
    komodoSkillLevel,
    adapt: false,
    personality: sanitizeToken(document.getElementById('personality')?.value, 'default'),
    book: sanitizeToken(document.getElementById('book')?.value, 'balanced'),
    countryCode: 'us',
    rating,
    ratingText: '',
    description,
    v2: true,
    themeUuid: '',
    crownEarned: 0,
    imageUrl: avatarUrl,
    imageUrlOverride: '',
    phraseList: buildPhraseListFromSpeechMap(normalizedSpeechMap),
    fenAsBlack: '',
    fenAsWhite: '',
    avatarWithoutBackground: avatarUrl,
    hasCustomModal: false,
    customModalRequiresAccountActivation: false,
    _isCustom: true,
    _groupName: groupName,
    _tab: tab,
    _hasSpeech: Boolean(encodedSpeech),
    _inlineSpeech: encodedSpeech,
    _rawSpeech: rawSpeechObj,
    _hadBlankSpeechInput: Boolean(speechRaw && !encodedSpeech),
  };
}

async function refreshShareWarnPreview() {
  if (!activeShareBot) return;
  const omitEl = document.getElementById('share-omit-avatar');
  const compressEl = document.getElementById('share-compress-avatar');
  const outputEl = document.getElementById('share-warn-output');
  const summaryEl = document.getElementById('share-warn-summary');
  const statusEl = document.getElementById('share-warn-status');

  const omit = Boolean(omitEl && omitEl.checked);
  const compress = Boolean(!omit && compressEl && compressEl.checked);
  if (compressEl) {
    compressEl.disabled = omit;
    if (omit) compressEl.checked = false;
  }

  const rawAvatar = activeShareBot.imageUrl || activeShareBot.avatarWithoutBackground || '';
  const isDataUri = /^data:image\//i.test(rawAvatar);
  if (compressEl && !isDataUri) {
    compressEl.disabled = true;
    compressEl.checked = false;
  }

  let avatarOverride = rawAvatar;
  if (omit) {
    avatarOverride = '';
  } else if (compress && isDataUri) {
    if (cachedCompressedSource !== rawAvatar) {
      if (statusEl) {
        statusEl.classList.remove('error');
        statusEl.textContent = 'Compressing embedded avatar...';
      }
      cachedCompressedAvatar = await compressDataUriAvatar(rawAvatar);
      cachedCompressedSource = rawAvatar;
    }
    avatarOverride = cachedCompressedAvatar || rawAvatar;
  }

  const fullCode = serializeBotToShareCode(activeShareBot, { omitAvatar: false });
  const currentCode = serializeBotToShareCode(activeShareBot, {
    omitAvatar: omit,
    avatarOverride,
  });

  if (outputEl) outputEl.value = currentCode;
  if (summaryEl) {
    const fullLen = fullCode.length.toLocaleString();
    const curLen = currentCode.length.toLocaleString();
    summaryEl.textContent =
      `This bot uses an embedded local image avatar, making the full share code ${fullLen} characters long. ` +
      `Current share code size: ${curLen} characters. You can compress or omit the avatar below for easier sharing in chat or Discord.`;
  }
  if (statusEl && statusEl.textContent === 'Compressing embedded avatar...') {
    statusEl.textContent = '';
  }
}

function openShareWarnModal(bot) {
  activeShareBot = bot;
  cachedCompressedAvatar = null;
  cachedCompressedSource = '';
  const modal = document.getElementById('share-warn-modal');
  const omitEl = document.getElementById('share-omit-avatar');
  const compressEl = document.getElementById('share-compress-avatar');
  const statusEl = document.getElementById('share-warn-status');
  if (omitEl) omitEl.checked = false;
  if (compressEl) {
    compressEl.disabled = false;
    compressEl.checked = /^data:image\//i.test(bot.imageUrl || bot.avatarWithoutBackground || '');
  }
  if (statusEl) statusEl.textContent = '';
  if (modal) modal.classList.remove('hidden');
  refreshShareWarnPreview();
}

function closeShareWarnModal() {
  activeShareBot = null;
  const modal = document.getElementById('share-warn-modal');
  if (modal) modal.classList.add('hidden');
}

async function handleCopyShareCodeForBot(bot) {
  if (!bot) return;
  const fullCode = serializeBotToShareCode(bot, { omitAvatar: false });
  const rawAvatar = bot.imageUrl || bot.avatarWithoutBackground || '';
  const hasLargeEmbeddedAvatar = /^data:image\//i.test(rawAvatar) && fullCode.length > SHARE_WARN_THRESHOLD;

  if (hasLargeEmbeddedAvatar || fullCode.length > SHARE_WARN_THRESHOLD * 3) {
    openShareWarnModal(bot);
    return;
  }

  const copied = await copyTextToClipboard(fullCode);
  if (copied) {
    showStatus(
      `Copied share code for "${bot.name}" (${fullCode.length.toLocaleString()} chars)!`
    );
  } else {
    openShareWarnModal(bot);
  }
}

function renderImportPreview() {
  const inputEl = document.getElementById('import-code-input');
  const errEl = document.getElementById('import-code-error');
  const cardEl = document.getElementById('import-preview-card');
  const warnEl = document.getElementById('import-overwrite-warn');
  const saveBtn = document.getElementById('import-code-save');

  pendingImportBot = null;
  if (saveBtn) saveBtn.disabled = true;
  if (cardEl) cardEl.classList.add('hidden');
  if (warnEl) warnEl.classList.add('hidden');
  if (errEl) errEl.textContent = '';

  const raw = (inputEl ? inputEl.value : '').trim();
  if (!raw) return;

  try {
    const { bot, speechLineCount } = decodeShareCode(raw);
    pendingImportBot = bot;

    const imgEl = document.getElementById('preview-avatar');
    if (imgEl) {
      imgEl.referrerPolicy = 'no-referrer';
      imgEl.onerror = () => {
        imgEl.onerror = null;
        imgEl.src = DEFAULT_AVATAR;
      };
      imgEl.src = bot.imageUrl || DEFAULT_AVATAR;
    }

    const titleEl = document.getElementById('preview-title');
    if (titleEl) titleEl.textContent = `${bot.name} (${bot.rating})`;

    const subEl = document.getElementById('preview-sub');
    if (subEl) subEl.textContent = `@${bot.username}  •  Group: ${bot._groupName}  •  Tab: ${bot._tab}`;

    const descEl = document.getElementById('preview-desc');
    if (descEl) descEl.textContent = bot.description;

    const pillsEl = document.getElementById('preview-pills');
    if (pillsEl) {
      pillsEl.textContent = '';
      const pills = [
        `Skill ${bot.komodoSkillLevel}/25`,
        `Style: ${bot.personality}`,
        `Book: ${bot.book}`,
        speechLineCount > 0
          ? `${speechLineCount} custom phrase${speechLineCount === 1 ? '' : 's'}`
          : 'No custom speech',
      ];
      for (const label of pills) {
        const span = document.createElement('span');
        span.className = 'bot-preview-pill';
        span.textContent = label;
        pillsEl.appendChild(span);
      }
    }

    const exists = currentCustomBots.some(
      (b) => b && String(b.username || '').toLowerCase() === bot.username.toLowerCase()
    );
    if (warnEl && exists) {
      warnEl.textContent = `A custom bot with username @${bot.username} already exists. Saving will replace it.`;
      warnEl.classList.remove('hidden');
    }

    if (cardEl) cardEl.classList.remove('hidden');
    if (saveBtn) saveBtn.disabled = false;
  } catch (err) {
    if (errEl) errEl.textContent = err.message || 'Invalid share code.';
  }
}

function openImportCodeModal() {
  const modal = document.getElementById('import-code-modal');
  const inputEl = document.getElementById('import-code-input');
  if (inputEl) inputEl.value = '';
  renderImportPreview();
  if (modal) modal.classList.remove('hidden');
  if (inputEl) inputEl.focus();
}

function closeImportCodeModal() {
  pendingImportBot = null;
  const modal = document.getElementById('import-code-modal');
  if (modal) modal.classList.add('hidden');
}

function buildBlankSpeechTemplateJson() {
  const template = {};
  for (const key of Object.keys(PHRASE_KEY_TO_SPEECH_MAP)) {
    template[key] = '';
  }
  return JSON.stringify(template, null, 2);
}

function buildFullV2SpeechTemplateJson() {
  const speechMap = {};
  for (const key of V2_SPEECH_TEMPLATE_KEYS) {
    speechMap[key] = '';
  }
  return JSON.stringify({ bot_actions: {}, speech_map: speechMap }, null, 2);
}

function insertSpeechTemplate(templateJson, label, keyCount) {
  const speechEl = document.getElementById('speech');
  if (!speechEl) return;
  const current = speechEl.value.trim();
  const isBlankSimple = current === buildBlankSpeechTemplateJson().trim();
  const isBlankV2 = current === buildFullV2SpeechTemplateJson().trim();
  if (
    current &&
    !isBlankSimple &&
    !isBlankV2 &&
    !window.confirm(`Replace the current text in Chat Lines with the ${label}?`)
  ) {
    return;
  }
  speechEl.value = templateJson;
  if (speechEl.rows < 14) speechEl.rows = 14;
  speechEl.focus();
  showStatus(
    `Inserted ${label} (${keyCount} keys). Fill in any lines you want and leave unused keys blank.`
  );
}

document.getElementById('speech-template-btn').addEventListener('click', () => {
  insertSpeechTemplate(
    buildBlankSpeechTemplateJson(),
    'simple speech template',
    Object.keys(PHRASE_KEY_TO_SPEECH_MAP).length
  );
});

document.getElementById('speech-v2-template-btn').addEventListener('click', () => {
  insertSpeechTemplate(
    buildFullV2SpeechTemplateJson(),
    'full v2 speech_map template',
    V2_SPEECH_TEMPLATE_KEYS.length
  );
});

document.getElementById('avatar-upload-btn').addEventListener('click', () => {
  document.getElementById('avatar-file').click();
});

document.getElementById('avatar-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
    showStatus('Please choose a PNG, JPEG, WebP, or GIF image.', true);
    e.target.value = '';
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showStatus('Image file is too large (max 2 MB).', true);
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    let rawUri = typeof reader.result === 'string' ? reader.result : '';
    const avatarInput = document.getElementById('avatar');
    if (avatarInput && rawUri) {
      if (rawUri.length > 220 * 1024) {
        rawUri = await compressDataUriAvatar(rawUri);
      }
      avatarInput.value = rawUri;
      showStatus(
        `Loaded local avatar (${Math.max(1, Math.round(rawUri.length / 1024))} KB data URI). Tip: Share Code will offer compression or omission.`
      );
    }
    e.target.value = '';
  };
  reader.onerror = () => {
    showStatus('Failed to read image file.', true);
    e.target.value = '';
  };
  reader.readAsDataURL(file);
});

document.getElementById('copy-form-code-btn').addEventListener('click', () => {
  const bot = buildBotFromForm();
  if (!bot) return;
  handleCopyShareCodeForBot(bot);
});

document.getElementById('import-code-btn').addEventListener('click', openImportCodeModal);
document.getElementById('import-code-close').addEventListener('click', closeImportCodeModal);
document.getElementById('import-code-cancel').addEventListener('click', closeImportCodeModal);
document.getElementById('import-code-input').addEventListener('input', renderImportPreview);

document.getElementById('import-code-save').addEventListener('click', async () => {
  if (!pendingImportBot) return;
  const bot = pendingImportBot;
  const bots = (await getBots()).filter(
    (b) => String(b && b.username ? b.username : '').toLowerCase() !== bot.username.toLowerCase()
  );
  bots.push(bot);
  await saveBots(bots);
  closeImportCodeModal();
  showStatus(
    `Imported shared bot "${bot.name}" (@${bot.username}). Reload chess.com/play/computer to play!`
  );
});

document.getElementById('share-omit-avatar').addEventListener('change', refreshShareWarnPreview);
document.getElementById('share-compress-avatar').addEventListener('change', refreshShareWarnPreview);
document.getElementById('share-warn-close').addEventListener('click', closeShareWarnModal);
document.getElementById('share-warn-cancel').addEventListener('click', closeShareWarnModal);

document.getElementById('share-warn-copy').addEventListener('click', async () => {
  const outputEl = document.getElementById('share-warn-output');
  const statusEl = document.getElementById('share-warn-status');
  const code = outputEl ? outputEl.value.trim() : '';
  if (!code) return;
  const copied = await copyTextToClipboard(code);
  if (statusEl) {
    statusEl.classList.toggle('error', !copied);
    statusEl.textContent = copied
      ? `Copied share code (${code.length.toLocaleString()} chars)!`
      : 'Clipboard blocked — select and copy the code above manually.';
  }
});

for (const modalId of ['import-code-modal', 'share-warn-modal']) {
  const backdrop = document.getElementById(modalId);
  if (!backdrop) continue;
  backdrop.addEventListener('click', (e) => {
    if (e.target !== backdrop) return;
    if (modalId === 'import-code-modal') closeImportCodeModal();
    else closeShareWarnModal();
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeImportCodeModal();
  closeShareWarnModal();
});

document.getElementById('bot-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const bot = buildBotFromForm();
  if (!bot) return;
  const hadBlankSpeech = Boolean(bot._hadBlankSpeechInput);
  delete bot._rawSpeech;
  delete bot._hadBlankSpeechInput;

  const bots = (await getBots()).filter(
    (b) => String(b && b.username ? b.username : '').toLowerCase() !== bot.username
  );
  bots.push(bot);
  await saveBots(bots);
  e.target.reset();
  const note = hadBlankSpeech
    ? ' (Note: Chat Lines had no filled-in phrases, so this bot has no speech yet.)'
    : bot._hasSpeech
      ? ' Speech encoded & ready!'
      : '';
  showStatus(
    `Saved custom bot "${bot.name}" (@${bot.username}).${note} Reload chess.com/play/computer to play!`
  );
});

document.getElementById('export-btn').addEventListener('click', async () => {
  const bots = await getBots();
  const blob = new Blob([JSON.stringify(bots, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'my-custom-bots.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showStatus(`Exported ${bots.length} custom bot${bots.length === 1 ? '' : 's'}.`);
});

document.getElementById('import-btn').addEventListener('click', () => {
  document.getElementById('import-file').click();
});

document.getElementById('import-file').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed)) throw new Error('Expected JSON array');

    const normalized = parsed.map(normalizeCustomBot).filter(Boolean);
    if (parsed.length > 0 && normalized.length === 0) {
      throw new Error('No valid bot objects found');
    }

    const existing = await getBots();
    const importedUsernames = new Set(normalized.map((b) => b.username.toLowerCase()));
    const merged = [
      ...existing.filter(
        (b) => !importedUsernames.has(String(b && b.username ? b.username : '').toLowerCase())
      ),
      ...normalized,
    ];
    await saveBots(merged);
    showStatus(`Imported ${normalized.length} custom bot${normalized.length === 1 ? '' : 's'}.`);
  } catch {
    showStatus('Invalid custom bots JSON file.', true);
  } finally {
    e.target.value = '';
  }
});

document.getElementById('export-progress-btn').addEventListener('click', async () => {
  const beaten = await getBeatenBots();
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    beatenBots: beaten,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'chess-bot-archive-progress.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const count = Object.keys(beaten).length;
  showProgressStatus(`Exported ${count} beaten bot crown${count === 1 ? '' : 's'}.`);
});

document.getElementById('import-progress-btn').addEventListener('click', () => {
  document.getElementById('import-progress-file').click();
});

document.getElementById('import-progress-file').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Expected JSON object or array');
    }
    const incoming = progressApi ? progressApi.normalizeBeatenMap(parsed) : {};
    const incomingCount = Object.keys(incoming).length;
    const rawHasBeatenField =
      !Array.isArray(parsed) &&
      Object.prototype.hasOwnProperty.call(parsed, 'beatenBots') &&
      parsed.beatenBots &&
      typeof parsed.beatenBots === 'object';
    if (incomingCount === 0 && !rawHasBeatenField) {
      throw new Error('No valid beaten bot entries found');
    }

    const existing = await getBeatenBots();
    const merged = progressApi ? progressApi.mergeBeatenMaps(existing, incoming) : Object.assign({}, existing, incoming);
    currentBeatenBots = merged;
    await storage.set({ beatenBots: merged });
    renderProgressSummary();
    const totalCount = Object.keys(merged).length;
    showProgressStatus(
      `Imported ${incomingCount} crown${incomingCount === 1 ? '' : 's'} (${totalCount} total stored).`
    );
  } catch {
    showProgressStatus('Invalid progress JSON file.', true);
  } finally {
    e.target.value = '';
  }
});

async function loadBackgroundConfigSummary() {
  const el = document.getElementById('bg-config-summary');
  if (!el) return;
  try {
    const resp = await fetch(ext.runtime.getURL('data/group_themes.json'));
    const data = await resp.json();
    const groups = data && data.groups && typeof data.groups === 'object' ? data.groups : data || {};
    let total = 0;
    let mappedGroups = 0;
    let bgCount = 0;
    let boardCount = 0;
    let pieceCount = 0;

    for (const [k, v] of Object.entries(groups)) {
      if (k.startsWith('_')) continue;
      total++;
      if (typeof v === 'string') {
        if (v.trim()) {
          mappedGroups++;
          bgCount++;
        }
      } else if (v && typeof v === 'object') {
        const hasBg = Boolean(String(v.background || v.url || '').trim());
        const hasBoard = Boolean(String(v.board || '').trim());
        const hasPieces = Boolean(String(v.piecesBaseUrl || '').trim());
        if (hasBg) bgCount++;
        if (hasBoard) boardCount++;
        if (hasPieces) pieceCount++;
        if (hasBg || hasBoard || hasPieces) mappedGroups++;
      }
    }
    el.textContent =
      `${mappedGroups} of ${total} groups mapped in data/group_themes.json ` +
      `(${bgCount} backgrounds, ${boardCount} boards, ${pieceCount} piece sets). ` +
      `Unmapped groups & Live bots keep Chess.com's default theme.`;
  } catch (_) {}
}

function syncSubToggleVisualState() {
  const mainChk = document.getElementById('chk-archived-backgrounds');
  const subChk = document.getElementById('chk-custom-pieces-board');
  const subRow = document.getElementById('custom-pieces-board-row');
  const mainOn = mainChk ? Boolean(mainChk.checked) : true;
  if (subChk) subChk.disabled = !mainOn;
  if (subRow) subRow.classList.toggle('disabled', !mainOn);
}

async function loadBackgroundSetting() {
  const res = await storage.get({
    archivedBackgroundsEnabled: true,
    archivedPiecesAndBoardEnabled: true,
  });
  const chk = document.getElementById('chk-archived-backgrounds');
  if (chk) {
    chk.checked =
      typeof res.archivedBackgroundsEnabled === 'boolean' ? res.archivedBackgroundsEnabled : true;
  }
  const subChk = document.getElementById('chk-custom-pieces-board');
  if (subChk) {
    subChk.checked =
      typeof res.archivedPiecesAndBoardEnabled === 'boolean'
        ? res.archivedPiecesAndBoardEnabled
        : true;
  }
  syncSubToggleVisualState();
}

document.getElementById('chk-archived-backgrounds').addEventListener('change', async (e) => {
  syncSubToggleVisualState();
  await storage.set({ archivedBackgroundsEnabled: Boolean(e.target.checked) });
});

document.getElementById('chk-custom-pieces-board').addEventListener('change', async (e) => {
  await storage.set({ archivedPiecesAndBoardEnabled: Boolean(e.target.checked) });
});

storage.onChanged((changes) => {
  if (changes.archivedBackgroundsEnabled) {
    const chk = document.getElementById('chk-archived-backgrounds');
    if (chk) chk.checked = Boolean(changes.archivedBackgroundsEnabled.newValue);
    syncSubToggleVisualState();
  }
  if (changes.archivedPiecesAndBoardEnabled) {
    const subChk = document.getElementById('chk-custom-pieces-board');
    if (subChk) subChk.checked = Boolean(changes.archivedPiecesAndBoardEnabled.newValue);
  }
  if (changes.beatenBots) {
    currentBeatenBots = progressApi
      ? progressApi.normalizeBeatenMap(changes.beatenBots.newValue)
      : changes.beatenBots.newValue || {};
    renderProgressSummary();
  }
  if (changes.customBots) {
    currentCustomBots = Array.isArray(changes.customBots.newValue)
      ? changes.customBots.newValue
      : [];
    syncTabDatalist(currentCustomBots);
    renderList(currentCustomBots);
    renderProgressSummary();
  }
});

Promise.all([
  loadArchiveTabs(),
  getBots(),
  getBeatenBots(),
  loadBackgroundSetting(),
  loadBackgroundConfigSummary(),
]).then(([, bots, beaten]) => {
  currentCustomBots = bots;
  currentBeatenBots = beaten;
  syncTabDatalist(bots);
  renderList(bots);
  renderProgressSummary();
});
