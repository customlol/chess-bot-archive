/* Chess.com Bot Archive — Background Request Interceptor (Firefox) */
'use strict';

let BASE_ARCHIVE_DATA = { meta: {}, botGroups: [] };
let ARCHIVE_DATA = { meta: {}, botGroups: [] };
let CUSTOM_BOTS = [];
let SETTINGS = {
  enabled: true,
  includeProfileOnly: true,
};
let AVATAR_CACHE = {};
let BEATEN_BOTS = {};
let LIVE_CATALOG = [];
let LAST_INTERCEPTS = [];
let ARCHIVE_READY = false;

const LOCAL_SPEECH_DEFAULTS = {
  zotez: 'data/speech/Zotez.txt',
  zombianobot: 'data/speech/ZombianoBot.txt',
  zombiachtchi: 'data/speech/Zombiachtchi.txt',
  zombaru: 'data/speech/Zombaru.txt',
};

let LOCAL_SPEECH_FILES = Object.assign({}, LOCAL_SPEECH_DEFAULTS);
let INLINE_SPEECH_MAP = {};

function rebuildArchiveState() {
  const merged = BASE_ARCHIVE_DATA
    ? JSON.parse(JSON.stringify(BASE_ARCHIVE_DATA))
    : { meta: {}, botGroups: [] };
  if (!Array.isArray(merged.botGroups)) merged.botGroups = [];

  if (Array.isArray(CUSTOM_BOTS) && CUSTOM_BOTS.length > 0) {
    for (const rawBot of CUSTOM_BOTS) {
      if (!rawBot || !rawBot.username) continue;

      const groupName = String(rawBot._groupName || 'Custom').trim() || 'Custom';
      const tabName = String(rawBot._tab || 'Custom').trim() || 'Custom';
      const groupKey = groupName.toLowerCase();

      let targetGroup = merged.botGroups.find(
        (g) => (g.name || '').trim().toLowerCase() === groupKey
      );
      if (!targetGroup) {
        const slug =
          groupKey.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom';
        targetGroup = {
          uuid: `cba-custom-group-${slug}`,
          name: groupName,
          year: tabName,
          clubUuid: '',
          avatar: '',
          configurationKey: `cba-custom-${slug}`,
          botPersonalities: [],
        };
        merged.botGroups.unshift(targetGroup);
      } else if (
        rawBot._tab &&
        String(targetGroup.uuid || '').startsWith('cba-custom-group-')
      ) {
        targetGroup.year = tabName;
      }

      if (!Array.isArray(targetGroup.botPersonalities)) {
        targetGroup.botPersonalities = [];
      }

      const botSlug = String(rawBot.username).toLowerCase();
      const idx = targetGroup.botPersonalities.findIndex(
        (b) => b && String(b.username || '').toLowerCase() === botSlug
      );
      if (idx >= 0) {
        targetGroup.botPersonalities[idx] = rawBot;
      } else {
        targetGroup.botPersonalities.push(rawBot);
      }
    }
  }

  const nextLocalSpeech = Object.assign({}, LOCAL_SPEECH_DEFAULTS);
  const nextInlineSpeech = {};
  let localSpeechCount = 0;

  for (const g of merged.botGroups) {
    for (const b of g.botPersonalities || []) {
      if (!b || !b.username) continue;
      const slug = String(b.username).toLowerCase();
      if (b._inlineSpeech) {
        nextInlineSpeech[slug] = b._inlineSpeech;
      } else if (b._localSpeech) {
        nextLocalSpeech[slug] = b._localSpeech;
        localSpeechCount++;
      }
    }
  }

  ARCHIVE_DATA = merged;
  LOCAL_SPEECH_FILES = nextLocalSpeech;
  INLINE_SPEECH_MAP = nextInlineSpeech;

  return {
    groupCount: ARCHIVE_DATA.botGroups.length,
    customCount: CUSTOM_BOTS.length,
    localSpeechCount,
    inlineSpeechCount: Object.keys(INLINE_SPEECH_MAP).length,
  };
}

const ARCHIVE_LOAD_PROMISE = (async () => {
  try {
    const resp = await fetch(browser.runtime.getURL('data/archived_bots.json'));
    BASE_ARCHIVE_DATA = await resp.json();
  } catch (err) {
    console.error('[Bot Archive] Failed to load data/archived_bots.json:', err);
  }

  try {
    const stored = await browser.storage.local.get([
      'enabled',
      'includeProfileOnly',
      'avatarCache',
      'customBots',
      'beatenBots',
    ]);
    if (typeof stored.enabled === 'boolean') SETTINGS.enabled = stored.enabled;
    if (typeof stored.includeProfileOnly === 'boolean') {
      SETTINGS.includeProfileOnly = stored.includeProfileOnly;
    }
    if (stored.avatarCache && typeof stored.avatarCache === 'object') {
      AVATAR_CACHE = stored.avatarCache;
    }
    if (Array.isArray(stored.customBots)) {
      CUSTOM_BOTS = stored.customBots;
    }
    if (stored.beatenBots && typeof stored.beatenBots === 'object') {
      BEATEN_BOTS = stored.beatenBots;
    }
  } catch (err) {
    console.warn('[Bot Archive] Could not read storage settings:', err);
  }

  const stats = rebuildArchiveState();
  ARCHIVE_READY = true;
  console.log(
    `[Bot Archive] Loaded ${stats.groupCount} groups (${(BASE_ARCHIVE_DATA.meta && BASE_ARCHIVE_DATA.meta.botCount) || 0} archived + ${stats.customCount} custom bots, ${stats.localSpeechCount} local + ${stats.inlineSpeechCount} inline speech).`
  );

  hydrateMissingAvatars().catch(() => {});
})();

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) SETTINGS.enabled = Boolean(changes.enabled.newValue);
  if (changes.includeProfileOnly) {
    SETTINGS.includeProfileOnly = Boolean(changes.includeProfileOnly.newValue);
  }
  if (changes.avatarCache && changes.avatarCache.newValue) {
    AVATAR_CACHE = changes.avatarCache.newValue;
  }
  if (changes.beatenBots) {
    BEATEN_BOTS =
      changes.beatenBots.newValue && typeof changes.beatenBots.newValue === 'object'
        ? changes.beatenBots.newValue
        : {};
  }
  if (changes.customBots) {
    CUSTOM_BOTS = Array.isArray(changes.customBots.newValue)
      ? changes.customBots.newValue
      : [];
    ARCHIVE_LOAD_PROMISE.then(() => {
      rebuildArchiveState();
    });
  }
});

const EMPTY_PHRASE_LIST = {
  won: '',
  lost: '',
  draw: '',
  winning: '',
  losing: '',
  givingCheck: '',
  beingChecked: '',
  capturingQueen: '',
  queenCaptured: '',
  promotingPawn: '',
  playerPawnPromote: '',
  firstCapture: '',
  threatening: '',
  computerHasMateInX: '',
  playerHasMateInX: '',
  random: '',
  openingE4: '',
  openingD4: '',
  openingC4English: '',
  openingNf3: '',
  openingE4E5KingsPawn: '',
  openingE4C5Sicilian: '',
  openingE4C6Carokann: '',
  openingE4E6French: '',
  openingD4Nf6Indian: '',
  openingD4D5QueensGambit: '',
  openingOther: '',
  userSpendsMoreThan15SecondsOnAMove: '',
  userSpendsMoreThan1MinuteOnAMove: '',
  userSpendsMoreThan3MinutesOnMove: '',
};

function makeDeterministicUserId(username) {
  const s = String(username || 'custom').toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 900000000 + ((h >>> 0) % 90000000);
}

function normalizePersonalityEnum(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'PERSONALITY_UNSPECIFIED_DEFAULT';
  if (s.startsWith('PERSONALITY_')) return s;
  const map = {
    default: 'PERSONALITY_UNSPECIFIED_DEFAULT',
    aggressive: 'PERSONALITY_UNSPECIFIED_AGGRESSIVE',
    defensive: 'PERSONALITY_UNSPECIFIED_DEFENSIVE',
    positional: 'PERSONALITY_UNSPECIFIED_POSITIONAL',
    beginner: 'PERSONALITY_UNSPECIFIED_BEGINNER',
    endgame: 'PERSONALITY_UNSPECIFIED_DEFAULT',
  };
  return map[s.toLowerCase()] || s;
}

function sanitizeBotForChessCom(bot) {
  const clean = Object.assign({}, bot);
  const slug = (clean.username || '').toLowerCase();
  const cachedAv = AVATAR_CACHE[slug];
  if (cachedAv && (!clean.imageUrl || clean.imageUrl.includes('noavatar'))) {
    clean.imageUrl = cachedAv;
    if (!clean.avatarWithoutBackground) clean.avatarWithoutBackground = cachedAv;
  }
  if (clean._isCustom) {
    if ((!clean.id || String(clean.id).startsWith('custom-')) && clean.uuid) {
      clean.id = clean.uuid;
    }
    delete clean.uuid;
    if (!clean.userId) clean.userId = makeDeterministicUserId(slug);
    if (clean.sortOrder === undefined) clean.sortOrder = 0;
    if (!clean.classification) clean.classification = clean._groupName || 'Custom';
    if (clean.premium === undefined) clean.premium = false;
    if (clean.adapt === undefined) clean.adapt = false;
    clean.personality = normalizePersonalityEnum(clean.personality);
    if (clean.ratingText === undefined) clean.ratingText = '';
    if (clean.themeUuid === undefined) clean.themeUuid = '';
    if (clean.crownEarned === undefined) clean.crownEarned = 0;
    if (clean.imageUrlOverride === undefined) clean.imageUrlOverride = '';
    if (!clean.phraseList || typeof clean.phraseList !== 'object') {
      clean.phraseList = Object.assign({}, EMPTY_PHRASE_LIST);
    }
    if (clean.fenAsBlack === undefined) clean.fenAsBlack = '';
    if (clean.fenAsWhite === undefined) clean.fenAsWhite = '';
    if (clean.hasCustomModal === undefined) clean.hasCustomModal = false;
    if (clean.customModalRequiresAccountActivation === undefined) {
      clean.customModalRequiresAccountActivation = false;
    }
    clean.v2 = Boolean(clean._hasSpeech || clean._inlineSpeech || clean._localSpeech || clean.v2);
  }
  const beatenEntry = BEATEN_BOTS && BEATEN_BOTS[slug];
  if (beatenEntry && (beatenEntry === true || beatenEntry.beaten)) {
    const tier = typeof beatenEntry === 'object' ? Number(beatenEntry.bestTier) || 0 : 0;
    const earned = tier > 0 ? Math.min(3, Math.max(1, Math.round(tier))) : 1;
    clean.crownEarned = Math.max(Number(clean.crownEarned) || 0, earned);
  }
  for (const k of Object.keys(clean)) {
    if (k.startsWith('_')) delete clean[k];
  }
  return clean;
}

async function hydrateMissingAvatars() {
  const targets = [];
  for (const g of ARCHIVE_DATA.botGroups || []) {
    for (const b of g.botPersonalities || []) {
      const key = (b.username || '').toLowerCase();
      if (
        Array.isArray(b._avatarProfiles) &&
        b._avatarProfiles.length > 0 &&
        !AVATAR_CACHE[key] &&
        (!b.imageUrl || b.imageUrl.includes('noavatar'))
      ) {
        targets.push({ key, candidates: b._avatarProfiles });
      }
    }
  }
  if (targets.length === 0) return;

  let changed = false;
  for (const t of targets) {
    for (const cand of t.candidates) {
      try {
        const resp = await fetch(
          `https://api.chess.com/pub/player/${encodeURIComponent(cand.toLowerCase())}`
        );
        if (resp.ok) {
          const p = await resp.json();
          if (p && p.avatar) {
            AVATAR_CACHE[t.key] = p.avatar;
            changed = true;
            console.log(`[Bot Archive] Hydrated avatar for ${t.key} from ${cand}`);
            break;
          }
        }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  if (changed) {
    browser.storage.local.set({ avatarCache: AVATAR_CACHE }).catch(() => {});
  }
}

function buildInjectedGroups(includePersonalities, existingNamesLower, existingUuids) {
  const out = [];
  for (const g of ARCHIVE_DATA.botGroups || []) {
    const nameKey = (g.name || '').trim().toLowerCase();
    if (existingNamesLower.has(nameKey) || existingUuids.has(g.uuid)) {
      continue;
    }

    const filteredBots = (g.botPersonalities || [])
      .filter((b) => SETTINGS.includeProfileOnly || b._hasSpeech || b._isCustom)
      .map(sanitizeBotForChessCom);

    if (filteredBots.length === 0) continue;

    if (includePersonalities) {
      out.push({
        uuid: g.uuid,
        name: g.name,
        clubUuid: g.clubUuid || '',
        avatar: g.avatar || '',
        configurationKey: g.configurationKey || '',
        botPersonalities: filteredBots,
      });
    } else {
      out.push({
        uuid: g.uuid,
        name: g.name,
        avatar: g.avatar || '',
        configurationKey: g.configurationKey || '',
      });
    }
  }
  return out;
}

function buildInjectedPersonalitiesFlat(existingUsernamesLower, requestedGroupUuid) {
  const out = [];
  for (const g of ARCHIVE_DATA.botGroups || []) {
    if (requestedGroupUuid && g.uuid !== requestedGroupUuid) continue;
    for (const b of g.botPersonalities || []) {
      if (!SETTINGS.includeProfileOnly && !b._hasSpeech && !b._isCustom) continue;
      if (existingUsernamesLower.has((b.username || '').toLowerCase())) continue;
      const clean = sanitizeBotForChessCom(b);
      clean.groupUuid = g.uuid;
      out.push(clean);
    }
  }
  return out;
}

function extractLiveCatalog(botGroups) {
  const out = [];
  for (const g of botGroups || []) {
    if (!g || !Array.isArray(g.botPersonalities) || g.botPersonalities.length === 0) continue;
    const name = String(g.name || '').trim();
    if (!name) continue;
    out.push({
      name,
      configurationKey: String(g.configurationKey || ''),
      bots: g.botPersonalities
        .filter((b) => b && (b.username || b.name))
        .map((b) => ({
          username: String(b.username || b.name || ''),
          name: String(b.name || b.username || ''),
          rating: Number(b.rating) || 0,
          imageUrl: String(b.imageUrl || ''),
        })),
    });
  }
  return out;
}

function recordIntercept(info) {
  LAST_INTERCEPTS.unshift(Object.assign({ time: new Date().toLocaleTimeString() }, info));
  if (LAST_INTERCEPTS.length > 15) LAST_INTERCEPTS.length = 15;
  browser.storage.local.set({ lastIntercepts: LAST_INTERCEPTS }).catch(() => {});
}

function concatChunks(chunks) {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

function parseRequestBodyJson(details) {
  try {
    const raw = details.requestBody && details.requestBody.raw;
    if (!raw || !raw.length || !raw[0].bytes) return null;
    const text = new TextDecoder('utf-8').decode(new Uint8Array(raw[0].bytes));
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (!SETTINGS.enabled) return;
    // Never touch CORS preflight OPTIONS requests
    if (details.method === 'OPTIONS') return;

    const reqBodyJson = parseRequestBodyJson(details);
    const filter = browser.webRequest.filterResponseData(details.requestId);
    const chunks = [];

    filter.ondata = (event) => {
      chunks.push(new Uint8Array(event.data));
    };

    filter.onstop = async () => {
      const rawBytes = concatChunks(chunks);
      const endpoint = details.url.split('?')[0].split('/').slice(-2).join('/');

      try {
        await ARCHIVE_LOAD_PROMISE;

        if (!SETTINGS.enabled || rawBytes.byteLength === 0) {
          filter.write(rawBytes);
          filter.close();
          return;
        }

        const text = new TextDecoder('utf-8').decode(rawBytes);
        const data = JSON.parse(text);
        let modified = false;
        let injectedCount = 0;
        let mode = 'passthrough';

        // 1. ListBotGroups (new RPC) or legacy /callback/bot-personalities
        if (data && Array.isArray(data.botGroups)) {
          const hasInlinePersonalities = data.botGroups.some(
            (g) => Array.isArray(g.botPersonalities) && g.botPersonalities.length > 0
          );
          if (hasInlinePersonalities) {
            LIVE_CATALOG = extractLiveCatalog(data.botGroups);
            if (typeof details.tabId === 'number' && details.tabId >= 0) {
              browser.tabs
                .sendMessage(details.tabId, {
                  type: 'CBA_LIVE_CATALOG',
                  groups: LIVE_CATALOG,
                })
                .catch(() => {});
            }
          }
          const existingNames = new Set(
            data.botGroups.map((g) => (g.name || '').trim().toLowerCase())
          );
          const existingUuids = new Set(data.botGroups.map((g) => g.uuid).filter(Boolean));
          let mergedIntoExistingCount = 0;

          if (hasInlinePersonalities) {
            const liveByName = new Map();
            for (const lg of data.botGroups) {
              const nk = (lg.name || '').trim().toLowerCase();
              if (nk && Array.isArray(lg.botPersonalities)) liveByName.set(nk, lg);
            }
            for (const ag of ARCHIVE_DATA.botGroups || []) {
              const nk = (ag.name || '').trim().toLowerCase();
              const liveGroup = liveByName.get(nk);
              if (!liveGroup) continue;
              const liveUsers = new Set(
                liveGroup.botPersonalities.map((b) => (b.username || '').toLowerCase())
              );
              for (const b of ag.botPersonalities || []) {
                if (!b || !b._isCustom) continue;
                const u = (b.username || '').toLowerCase();
                if (!u || liveUsers.has(u)) continue;
                liveGroup.botPersonalities.push(sanitizeBotForChessCom(b));
                liveUsers.add(u);
                mergedIntoExistingCount++;
              }
            }
          }

          const extraGroups = buildInjectedGroups(
            hasInlinePersonalities,
            existingNames,
            existingUuids
          );

          if (extraGroups.length > 0 || mergedIntoExistingCount > 0) {
            if (extraGroups.length > 0) {
              data.botGroups = data.botGroups.concat(extraGroups);
            }
            modified = true;
            injectedCount = extraGroups.length + mergedIntoExistingCount;
            mode = hasInlinePersonalities
              ? `groups+bots (+${extraGroups.length} groups${mergedIntoExistingCount ? `, +${mergedIntoExistingCount} custom` : ''})`
              : `group-headers (+${extraGroups.length} groups)`;
          }
        }
        // 2. Separate BotPersonalityService / ListBotPersonalities / GetBotGroup RPC (if split)
        else if (data && Array.isArray(data.botPersonalities)) {
          const existingUsers = new Set(
            data.botPersonalities.map((b) => (b.username || '').toLowerCase())
          );
          const requestedGroupUuid =
            (reqBodyJson &&
              (reqBodyJson.botGroupUuid || reqBodyJson.groupUuid || reqBodyJson.uuid)) ||
            null;
          const extraBots = buildInjectedPersonalitiesFlat(existingUsers, requestedGroupUuid);
          if (extraBots.length > 0) {
            data.botPersonalities = data.botPersonalities.concat(extraBots);
            modified = true;
            injectedCount = extraBots.length;
            mode = `personalities (+${extraBots.length} bots)`;
          }
        }
        // 3. Single-group fetch returning { botGroup: { uuid, botPersonalities: [...] } }
        else if (data && data.botGroup && Array.isArray(data.botGroup.botPersonalities)) {
          const targetUuid = data.botGroup.uuid;
          const matched = (ARCHIVE_DATA.botGroups || []).find((g) => g.uuid === targetUuid);
          if (matched && data.botGroup.botPersonalities.length === 0) {
            data.botGroup.botPersonalities = matched.botPersonalities
              .filter((b) => SETTINGS.includeProfileOnly || b._hasSpeech || b._isCustom)
              .map(sanitizeBotForChessCom);
            modified = true;
            injectedCount = data.botGroup.botPersonalities.length;
            mode = `single-group (+${injectedCount} bots)`;
          }
        }

        recordIntercept({
          endpoint,
          method: details.method,
          bytes: rawBytes.byteLength,
          keys: data && typeof data === 'object' ? Object.keys(data).slice(0, 6) : [],
          mode,
          injectedCount,
        });

        if (modified) {
          const outBytes = new TextEncoder().encode(JSON.stringify(data));
          filter.write(outBytes);
        } else {
          filter.write(rawBytes);
        }
      } catch (err) {
        console.warn('[Bot Archive] Passthrough after error on', endpoint, err);
        recordIntercept({
          endpoint,
          method: details.method,
          bytes: rawBytes.byteLength,
          keys: [],
          mode: `error: ${err.message}`,
          injectedCount: 0,
        });
        filter.write(rawBytes);
      }

      filter.close();
    };

    filter.onerror = () => {
      try {
        filter.close();
      } catch (_) {}
    };
  },
  {
    urls: [
      '*://api.chess.com/rpc/chesscom.bots.v1.*',
      '*://api.chess.com/rpc/*Bot*',
      '*://www.chess.com/callback/bot-personalities*',
    ],
  },
  ['blocking', 'requestBody']
);

browser.runtime.onMessage.addListener((msg) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'GET_STATUS') {
    return ARCHIVE_LOAD_PROMISE.then(() => ({
      settings: SETTINGS,
      meta: BASE_ARCHIVE_DATA.meta || {},
      baseGroupNames: (BASE_ARCHIVE_DATA.botGroups || []).map((g) =>
        (g.name || '').trim().toLowerCase()
      ),
      lastIntercepts: LAST_INTERCEPTS,
    }));
  }
  if (msg.type === 'GET_LIVE_CATALOG') {
    return Promise.resolve({ groups: LIVE_CATALOG });
  }
  if (msg.type === 'RECORD_INTERCEPT' && msg.info) {
    recordIntercept(msg.info);
    return Promise.resolve({ ok: true });
  }
});

function resolveSpeechRedirect(details) {
  if (!SETTINGS.enabled || details.method === 'OPTIONS') return;
  const m = details.url.match(/\/encrypted\/([^/?#]+)(?:\/|$)/i);
  if (!m) return;
  let slugLower;
  try {
    slugLower = decodeURIComponent(m[1]).toLowerCase();
  } catch (_) {
    slugLower = m[1].toLowerCase();
  }

  // Inline custom bot speech is served in-page via save_game_guard.js (200 OK fetch/XHR)
  // because Firefox blocks cross-origin webRequest redirects to data: URIs.
  const localPath = LOCAL_SPEECH_FILES[slugLower];
  if (!localPath) return;
  recordIntercept({
    endpoint: `speech/${m[1]}`,
    method: details.method,
    bytes: 0,
    keys: ['local_v2_speech'],
    mode: `local-speech -> ${localPath}`,
    injectedCount: 1,
  });
  return { redirectUrl: browser.runtime.getURL(localPath) };
}

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (ARCHIVE_READY) return resolveSpeechRedirect(details);
    return ARCHIVE_LOAD_PROMISE.then(() => resolveSpeechRedirect(details));
  },
  { urls: ['*://speech-assets.chess.com/encrypted/*'] },
  ['blocking']
);
