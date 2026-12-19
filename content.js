'use strict';

(() => {
  const ext = globalThis.browser || globalThis.chrome;
  const storage = globalThis.cbaStorage || {
    get: (keys) => ext.storage.local.get(keys),
    set: (items) => ext.storage.local.set(items),
    onChanged: (fn) => ext.storage.onChanged.addListener((c, a) => a === 'local' && fn(c, a)),
  };
  const progressApi = globalThis.cbaProgress;
  const DEFAULT_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', 'Extras'];
  const ELO_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'lt800', label: '<800' },
    { id: '800-1500', label: '800\u20131500' },
    { id: '1500-2200', label: '1500\u20132200' },
    { id: '2200+', label: '2200+' },
  ];
  const PIECE_CODES = ['wp', 'wn', 'wb', 'wr', 'wq', 'wk', 'bp', 'bn', 'bb', 'br', 'bq', 'bk'];
  const THEME_STYLE_ID = 'cba-theme-override';
  const LIVE_DUAL_YEAR_GROUPS = new Set(['endgame heroes']);
  const LOCAL_SPEECH_DEFAULTS = {
    zotez: 'data/speech/Zotez.txt',
    zombianobot: 'data/speech/ZombianoBot.txt',
    zombiachtchi: 'data/speech/Zombiachtchi.txt',
    zombaru: 'data/speech/Zombaru.txt',
  };

  let enabled = true;
  let includeProfileOnly = true;
  let archivedBackgroundsEnabled = true;
  let archivedPiecesAndBoardEnabled = true;
  let avatarCache = {};
  let customBots = [];
  let beatenBots = {};
  let groupThemes = {};
  let activeThemeAppliedSig = '';
  let baseArchiveData = null;
  let archiveData = null;
  let localSpeechUrls = {};
  let inlineSpeechMap = {};
  let configReady = false;

  let availableTabs = DEFAULT_YEARS.slice();
  let activeTab = sessionStorage.getItem('cba_active_tab') || 'live';
  let activeElo = sessionStorage.getItem('cba_elo_filter') || 'all';
  if (!ELO_FILTERS.some((f) => f.id === activeElo)) activeElo = 'all';
  let searchQuery = '';
  let groupYearMap = new Map();
  let groupMetaMap = new Map();
  let liveGroupBotsMap = new Map();
  let botByUsername = new Map();
  let botByName = new Map();
  let botByGroupAndName = new Map();
  let botByImageUrl = new Map();
  let activeBotUsername = sessionStorage.getItem('cba_active_bot_username') || '';
  let activeAssistTier = Number(sessionStorage.getItem('cba_active_assist_tier') || '0') || 0;
  let lastRandomPickedSlug = '';
  let lastGuardStateSig = '';
  const handledGameOverModals = new WeakSet();
  let lastMoveListWinSig = '';
  let modalRecordedForCurrentBoard = false;
  let toastTimer = null;
  let observer = null;
  let rafScheduled = false;

  function clearStaleBotSessionCache() {
    try {
      const toRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (!k) continue;
        const low = k.toLowerCase();
        if (
          low.includes('bot-personalities') ||
          low.includes('bot-groups') ||
          low.includes('listbotgroups')
        ) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) sessionStorage.removeItem(k);
    } catch (_) {}
  }

  clearStaleBotSessionCache();

  function injectSaveGuardIfFirefox() {
    try {
      const baseUrl = ext && ext.runtime && ext.runtime.getURL ? ext.runtime.getURL('') : '';
      if (!baseUrl.startsWith('moz-extension://')) return;
      if (document.getElementById('cba-save-guard-loader')) return;
      const script = document.createElement('script');
      script.id = 'cba-save-guard-loader';
      script.src = ext.runtime.getURL('save_game_guard.js');
      script.onload = () => script.remove();
      script.onerror = () => script.remove();
      (document.head || document.documentElement).appendChild(script);
    } catch (_) {}
  }

  injectSaveGuardIfFirefox();

  function postGuardStateToPage(force = false) {
    if (!configReady) return;
    try {
      const nativeLiveUsernames = new Set();
      const nativeLiveNames = new Set();
      for (const bots of liveGroupBotsMap.values()) {
        for (const b of bots) {
          if (!b) continue;
          const u = b.usernameLower;
          const existing = u ? botByUsername.get(u) : null;
          if (existing && existing.isCustom) continue;
          if (u) nativeLiveUsernames.add(u);
          if (b.nameLower) nativeLiveNames.add(b.nameLower);
        }
      }

      const archivedUsernames = [];
      const archivedNames = [];
      const archivedIds = [];
      const archivedUserIds = [];

      for (const rec of botByUsername.values()) {
        if (!rec || !rec.usernameLower) continue;
        if (!rec.isCustom && nativeLiveUsernames.has(rec.usernameLower)) continue;
        archivedUsernames.push(rec.usernameLower);
        if (rec.nameLower && !nativeLiveNames.has(rec.nameLower)) {
          archivedNames.push(rec.nameLower);
        }
        if (rec.id) archivedIds.push(rec.id.toLowerCase());
        if (rec.uuid) archivedIds.push(rec.uuid.toLowerCase());
        if (rec.userId) archivedUserIds.push(String(rec.userId));
      }

      const currentBot = resolveCurrentlySelectedBotForTheme();
      const isCurrentArchivedOrCustom = Boolean(
        currentBot &&
          currentBot.usernameLower &&
          (currentBot.isCustom || !nativeLiveUsernames.has(currentBot.usernameLower))
      );

      const activeBotPayload = isCurrentArchivedOrCustom
        ? {
            isArchivedOrCustom: true,
            username: currentBot.usernameLower,
            name: currentBot.nameLower,
            id: currentBot.id || '',
            userId: currentBot.userId ? String(currentBot.userId) : '',
          }
        : null;

      const inlineSpeechKeys = Object.keys(inlineSpeechMap || {});
      const sig = [
        enabled ? 1 : 0,
        activeBotPayload ? activeBotPayload.username : '',
        archivedUsernames.length,
        nativeLiveUsernames.size,
        inlineSpeechKeys.length,
        inlineSpeechKeys.map((k) => `${k}:${(inlineSpeechMap[k] || '').length}`).join(','),
      ].join('|');

      if (!force && sig === lastGuardStateSig) return;
      lastGuardStateSig = sig;

      window.postMessage(
        {
          __cba: true,
          type: 'CBA_GUARD_STATE',
          payload: {
            enabled,
            activeBot: activeBotPayload,
            archivedUsernames,
            archivedNames,
            archivedIds,
            archivedUserIds,
            nativeLiveUsernames: Array.from(nativeLiveUsernames),
            inlineSpeechMap,
          },
        },
        window.location.origin
      );
    } catch (_) {}
  }

  function postConfigToPageHook() {
    if (!configReady) return;
    try {
      window.postMessage(
        {
          __cba: true,
          type: 'CBA_CONFIG',
          payload: {
            enabled,
            includeProfileOnly,
            avatarCache,
            beatenBots,
            archiveData,
            localSpeechUrls,
            inlineSpeechMap,
          },
        },
        window.location.origin
      );
    } catch (_) {}
  }

  function ingestLiveCatalog(groups) {
    if (!Array.isArray(groups) || groups.length === 0) return;
    let changed = false;
    for (const g of groups) {
      if (!g || !g.name || !Array.isArray(g.bots)) continue;
      const gKey = String(g.name).trim().toLowerCase();
      if (!gKey) continue;
      const records = [];
      for (const b of g.bots) {
        if (!b || (!b.username && !b.name)) continue;
        const username = String(b.username || b.name);
        const name = String(b.name || b.username).trim();
        records.push({
          username,
          usernameLower: username.toLowerCase(),
          name,
          nameLower: name.toLowerCase(),
          rating: Number(b.rating) || 0,
          groupName: String(g.name).trim(),
          groupKey: gKey,
          configurationKey: String(g.configurationKey || ''),
          imageUrl: String(b.imageUrl || '').trim(),
          avatarWithoutBackground: '',
          isLive: true,
        });
      }
      if (records.length > 0) {
        liveGroupBotsMap.set(gKey, records);
        changed = true;
      }
    }
    if (changed) {
      postGuardStateToPage(true);
      scheduleApply();
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.__cba !== true) return;
    if (event.data.type === 'CBA_REQUEST_CONFIG') {
      postConfigToPageHook();
    } else if (event.data.type === 'CBA_GUARD_REQUEST_STATE') {
      postGuardStateToPage(true);
    } else if (event.data.type === 'CBA_RECORD_INTERCEPT' && event.data.payload) {
      try {
        const res = ext.runtime.sendMessage({
          type: 'RECORD_INTERCEPT',
          info: event.data.payload,
        });
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch (_) {}
    } else if (event.data.type === 'CBA_LIVE_CATALOG' && event.data.payload) {
      ingestLiveCatalog(event.data.payload.groups);
    }
  });

  if (ext && ext.runtime && ext.runtime.onMessage && typeof ext.runtime.onMessage.addListener === 'function') {
    ext.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'CBA_LIVE_CATALOG' && Array.isArray(msg.groups)) {
        ingestLiveCatalog(msg.groups);
      }
    });
  }

  function sortTabLabels(labels) {
    const unique = new Map();
    for (const raw of labels) {
      const s = String(raw || '').trim();
      if (!s) continue;
      const low = s.toLowerCase();
      if (!unique.has(low)) unique.set(low, s);
    }
    return Array.from(unique.values()).sort((a, b) => {
      const aNum = /^\d{1,4}$/.test(a);
      const bNum = /^\d{1,4}$/.test(b);
      if (aNum && bNum) return Number(b) - Number(a);
      if (aNum) return -1;
      if (bNum) return 1;
      if (a.toLowerCase() === 'extras') return -1;
      if (b.toLowerCase() === 'extras') return 1;
      return a.localeCompare(b);
    });
  }

  function rebuildArchiveState() {
    groupYearMap.clear();
    groupMetaMap.clear();
    botByUsername.clear();
    botByName.clear();
    botByGroupAndName.clear();
    botByImageUrl.clear();

    const speechMap = {};
    const inlineMap = {};
    for (const [slug, relPath] of Object.entries(LOCAL_SPEECH_DEFAULTS)) {
      speechMap[slug] = ext.runtime.getURL(relPath);
    }

    const merged = baseArchiveData
      ? JSON.parse(JSON.stringify(baseArchiveData))
      : { botGroups: [] };
    if (!Array.isArray(merged.botGroups)) merged.botGroups = [];

    if (Array.isArray(customBots) && customBots.length > 0) {
      for (const rawBot of customBots) {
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

    const foundYears = [];
    for (const g of merged.botGroups) {
      const key = (g.name || '').trim().toLowerCase();
      const yearStr = String(g.year || '').trim();
      if (yearStr) foundYears.push(yearStr);
      groupYearMap.set(key, yearStr);

      const visibleBots = [];
      for (const b of g.botPersonalities || []) {
        if (!b || !b.username) continue;
        const slug = String(b.username).toLowerCase();
        if (b._inlineSpeech) {
          inlineMap[slug] = b._inlineSpeech;
        } else if (b._localSpeech) {
          speechMap[slug] = ext.runtime.getURL(b._localSpeech);
        }

        const nameStr = String(b.name || b.username).trim();
        const nameLower = nameStr.toLowerCase();
        const cachedAv = avatarCache && avatarCache[slug];
        const imgUrl =
          cachedAv && (!b.imageUrl || b.imageUrl.includes('noavatar'))
            ? cachedAv
            : String(b.imageUrl || '').trim();
        const altImgUrl = String(b.avatarWithoutBackground || '').trim();

        const record = {
          id: String(b.id || '').trim(),
          uuid: String(b.uuid || '').trim(),
          userId: Number(b.userId) > 0 ? Math.round(Number(b.userId)) : 0,
          isCustom: Boolean(b._isCustom),
          username: String(b.username),
          usernameLower: slug,
          name: nameStr,
          nameLower,
          rating: Number(b.rating) || 0,
          groupName: g.name || '',
          groupKey: key,
          configurationKey: g.configurationKey || '',
          imageUrl: imgUrl,
          avatarWithoutBackground: altImgUrl,
          isVisible: Boolean(includeProfileOnly || b._hasSpeech || b._isCustom),
        };

        if (record.isVisible) {
          visibleBots.push(record);
        }

        botByUsername.set(slug, record);
        botByGroupAndName.set(`${key}::${nameLower}`, record);
        if (!botByName.has(nameLower)) botByName.set(nameLower, []);
        botByName.get(nameLower).push(record);
        if (imgUrl && !imgUrl.includes('noavatar')) {
          botByImageUrl.set(imgUrl, record);
        }
        if (altImgUrl && !altImgUrl.includes('noavatar')) {
          botByImageUrl.set(altImgUrl, record);
        }
      }

      groupMetaMap.set(key, {
        year: yearStr,
        name: g.name || '',
        configurationKey: g.configurationKey || '',
        count: visibleBots.length,
        totalCount: (g.botPersonalities || []).length,
        visibleBots,
        speechCount: (g.botPersonalities || []).filter((b) => b._hasSpeech || b._inlineSpeech).length,
        botNames: (g.botPersonalities || []).flatMap((b) => [
          (b.name || '').toLowerCase(),
          (b.username || '').toLowerCase(),
        ]),
      });
    }

    archiveData = merged;
    localSpeechUrls = speechMap;
    inlineSpeechMap = inlineMap;

    if (foundYears.length > 0) {
      availableTabs = sortTabLabels(foundYears);
      const validTab =
        isTabSelected('live') ||
        isTabSelected('all') ||
        availableTabs.some((t) => isTabSelected(t));
      if (!validTab) {
        activeTab = 'live';
        sessionStorage.setItem('cba_active_tab', activeTab);
      }
      const tabsRow = document.querySelector('#cba-toolbar .cba-tabs');
      if (tabsRow) renderTabs(tabsRow);
    }
  }

  function resolveSafeThemeUrl(rawUrl, stripTrailingSlash = false) {
    if (typeof rawUrl !== 'string') return '';
    let trimmed = rawUrl.trim();
    if (stripTrailingSlash) trimmed = trimmed.replace(/\/+$/, '');
    if (!trimmed || /["'()\\\r\n<>]/.test(trimmed)) return '';

    if (/^data\/[A-Za-z0-9_./ -]+$/.test(trimmed) && !trimmed.includes('..')) {
      try {
        const resolved = ext.runtime.getURL(trimmed);
        return stripTrailingSlash ? resolved.replace(/\/+$/, '') : resolved;
      } catch (_) {
        return '';
      }
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
      if (/["'()\\\r\n<>]/.test(parsed.href)) return '';
      return stripTrailingSlash ? parsed.href.replace(/\/+$/, '') : parsed.href;
    } catch (_) {
      return '';
    }
  }

  function sanitizeBgPosition(rawPos) {
    if (typeof rawPos !== 'string') return 'center center';
    const trimmed = rawPos.trim();
    if (!trimmed || trimmed.length > 40) return 'center center';
    return /^[a-z0-9%.\s-]+$/i.test(trimmed) ? trimmed : 'center center';
  }

  function parseGroupThemesConfig(rawJson) {
    const out = {};
    if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) return out;
    const source =
      rawJson.groups && typeof rawJson.groups === 'object' && !Array.isArray(rawJson.groups)
        ? rawJson.groups
        : rawJson;

    for (const [rawKey, rawVal] of Object.entries(source)) {
      if (!rawKey || rawKey.startsWith('_')) continue;
      const key = String(rawKey).trim().toLowerCase();
      if (!key) continue;

      if (typeof rawVal === 'string') {
        const background = resolveSafeThemeUrl(rawVal, false);
        if (background) {
          out[key] = {
            background,
            board: '',
            piecesBaseUrl: '',
            position: 'center center',
            scrim: 0.52,
          };
        }
      } else if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
        const background = resolveSafeThemeUrl(rawVal.background || rawVal.url || '', false);
        const board = resolveSafeThemeUrl(rawVal.board || '', false);
        const piecesBaseUrl = resolveSafeThemeUrl(rawVal.piecesBaseUrl || '', true);
        if (!background && !board && !piecesBaseUrl) continue;

        const rawOpacity = Number(rawVal.opacity !== undefined ? rawVal.opacity : rawVal.scrim);
        const scrim = Number.isFinite(rawOpacity)
          ? Math.min(0.92, Math.max(0, rawOpacity))
          : 0.52;
        out[key] = {
          background,
          board,
          piecesBaseUrl,
          position: sanitizeBgPosition(rawVal.position),
          scrim,
        };
      }
    }
    return out;
  }

  function clearEventTheme() {
    const existing = document.getElementById(THEME_STYLE_ID);
    if (existing) existing.remove();
    activeThemeAppliedSig = '';
  }

  function buildEventThemeCss(theme, includePiecesAndBoard) {
    if (!theme) return '';
    const rules = [];

    if (theme.background) {
      const scrim = Number.isFinite(theme.scrim) ? theme.scrim : 0.52;
      const pos = theme.position || 'center center';
      rules.push(
        `body, .theme-bg, .layout-chess-bg {\n` +
          `  background-image: linear-gradient(rgba(18, 17, 15, ${scrim}), rgba(18, 17, 15, ${scrim})), url("${theme.background}") !important;\n` +
          `  background-size: cover !important;\n` +
          `  background-position: ${pos} !important;\n` +
          `  background-repeat: no-repeat !important;\n` +
          `  background-attachment: fixed !important;\n` +
          `}\n` +
          `@media (max-width: 600px) {\n` +
          `  body, .theme-bg, .layout-chess-bg {\n` +
          `    background-attachment: scroll !important;\n` +
          `  }\n` +
          `}`
      );
    }

    if (includePiecesAndBoard && theme.board) {
      rules.push(
        `wc-chess-board, chess-board, .board, .board-layout-chessboard wc-chess-board {\n` +
          `  background-image: url("${theme.board}") !important;\n` +
          `  background-size: 100% 100% !important;\n` +
          `  background-repeat: no-repeat !important;\n` +
          `}`
      );
    }

    if (includePiecesAndBoard && theme.piecesBaseUrl) {
      for (const code of PIECE_CODES) {
        const pieceUrl = `${theme.piecesBaseUrl}/${code}.png`;
        rules.push(
          `.piece.${code}, wc-chess-board .piece.${code}, .promotion-piece.${code}, .promotion-window .${code}, [class*="promotion-piece"].${code} {\n` +
            `  background-image: url("${pieceUrl}") !important;\n` +
            `}`
        );
      }
    }

    return rules.join('\n');
  }

  function applyEventTheme(theme, sig) {
    const cssText = buildEventThemeCss(theme, archivedPiecesAndBoardEnabled);
    if (!cssText) {
      clearEventTheme();
      return;
    }

    let styleEl = document.getElementById(THEME_STYLE_ID);
    if (styleEl && activeThemeAppliedSig === sig) return;

    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = THEME_STYLE_ID;
      styleEl.setAttribute('data-cba-injected', '1');
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = cssText;
    activeThemeAppliedSig = sig;
  }

  function resolveCurrentlySelectedBotForTheme() {
    const opp = resolveOpponentFromBoardDom();
    if (opp.foundBoardPlayer) {
      return opp.bot || null;
    }

    if (activeBotUsername) {
      return botByUsername.get(activeBotUsername) || null;
    }

    const selectedTile = document.querySelector(
      '[data-bot-selection-name][aria-selected="true"], [aria-selected="true"] [data-bot-selection-name], [class*="selected"] > [data-bot-selection-name]'
    );
    if (selectedTile) {
      const acc = selectedTile.closest('.bot-group-accordion-component');
      const gKey = acc ? getAccordionTitle(acc).toLowerCase() : '';
      return resolveBotFromTile(selectedTile, gKey);
    }

    return null;
  }

  function syncEventTheme() {
    if (!enabled || !archivedBackgroundsEnabled) {
      clearEventTheme();
      return;
    }

    const bot = resolveCurrentlySelectedBotForTheme();
    if (!bot) {
      clearEventTheme();
      return;
    }

    const meta = bot.groupKey ? groupMetaMap.get(bot.groupKey) : null;
    const cfgKey = String(bot.configurationKey || (meta && meta.configurationKey) || '')
      .trim()
      .toLowerCase();
    const theme = cfgKey ? groupThemes[cfgKey] : null;
    if (!theme) {
      clearEventTheme();
      return;
    }

    const sig = `${cfgKey}|${archivedPiecesAndBoardEnabled ? 1 : 0}|${theme.background}|${theme.board}|${theme.piecesBaseUrl}`;
    applyEventTheme(theme, sig);
  }

  async function initData() {
    const [storedRes, dataRes, themeRes] = await Promise.allSettled([
      storage.get([
        'enabled',
        'includeProfileOnly',
        'archivedBackgroundsEnabled',
        'archivedPiecesAndBoardEnabled',
        'avatarCache',
        'customBots',
        'beatenBots',
      ]),
      fetch(ext.runtime.getURL('data/archived_bots.json')).then((r) => r.json()),
      fetch(ext.runtime.getURL('data/group_themes.json')).then((r) => r.json()),
    ]);

    if (storedRes.status === 'fulfilled' && storedRes.value) {
      const stored = storedRes.value;
      if (typeof stored.enabled === 'boolean') enabled = stored.enabled;
      if (typeof stored.includeProfileOnly === 'boolean') {
        includeProfileOnly = stored.includeProfileOnly;
      }
      if (typeof stored.archivedBackgroundsEnabled === 'boolean') {
        archivedBackgroundsEnabled = stored.archivedBackgroundsEnabled;
      }
      if (typeof stored.archivedPiecesAndBoardEnabled === 'boolean') {
        archivedPiecesAndBoardEnabled = stored.archivedPiecesAndBoardEnabled;
      }
      if (stored.avatarCache && typeof stored.avatarCache === 'object') {
        avatarCache = stored.avatarCache;
      }
      if (Array.isArray(stored.customBots)) {
        customBots = stored.customBots;
      }
      if (stored.beatenBots && typeof stored.beatenBots === 'object') {
        beatenBots = progressApi
          ? progressApi.normalizeBeatenMap(stored.beatenBots)
          : stored.beatenBots;
      }
    }

    if (dataRes.status === 'fulfilled' && dataRes.value) {
      baseArchiveData = dataRes.value;
    } else if (dataRes.status === 'rejected') {
      console.error('[Bot Archive] Failed to load archived_bots.json:', dataRes.reason);
    }

    if (themeRes.status === 'fulfilled' && themeRes.value) {
      groupThemes = parseGroupThemesConfig(themeRes.value);
    }

    rebuildArchiveState();
    configReady = true;
    postConfigToPageHook();
    postGuardStateToPage(true);
    try {
      const liveRes = ext.runtime.sendMessage({ type: 'GET_LIVE_CATALOG' });
      if (liveRes && typeof liveRes.then === 'function') {
        liveRes
          .then((r) => {
            if (r && Array.isArray(r.groups)) ingestLiveCatalog(r.groups);
          })
          .catch(() => {});
      }
    } catch (_) {}
    scheduleApply();
  }

  function findAccordionContainer() {
    const firstAcc = document.querySelector('.bot-group-accordion-component');
    if (firstAcc && firstAcc.parentElement) return firstAcc.parentElement;
    return document.querySelector('.bot-group-list-scroll');
  }

  function getAccordionTitle(acc) {
    const titleEl = acc.querySelector('.bot-group-accordion-sectionTitle');
    if (!titleEl) return '';
    let text = '';
    for (const node of titleEl.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent;
      } else if (
        node.nodeType === Node.ELEMENT_NODE &&
        !node.hasAttribute('data-cba-injected') &&
        !node.classList.contains('cba-year-pill')
      ) {
        text += node.textContent;
      }
    }
    return text.trim();
  }

  function isTabSelected(tabId) {
    return String(activeTab).toLowerCase() === String(tabId).toLowerCase();
  }

  function renderTabs(tabsRow) {
    tabsRow.textContent = '';
    const tabs = [
      { id: 'live', label: 'Live' },
      { id: 'all', label: 'All' },
      ...availableTabs.map((y) => ({ id: y, label: y })),
    ];

    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cba-tab' + (isTabSelected(t.id) ? ' cba-tab-active' : '');
      btn.dataset.tab = t.id;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        activeTab = t.id;
        sessionStorage.setItem('cba_active_tab', activeTab);
        for (const el of tabsRow.querySelectorAll('.cba-tab')) {
          el.classList.toggle('cba-tab-active', isTabSelected(el.dataset.tab));
        }
        applyFilter();
      });
      tabsRow.appendChild(btn);
    }
  }

  function createSearchIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.25');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('cba-search-icon');

    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '11');
    circle.setAttribute('cy', '11');
    circle.setAttribute('r', '7');

    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', '16.65');
    line.setAttribute('y1', '16.65');
    line.setAttribute('x2', '21');
    line.setAttribute('y2', '21');

    svg.appendChild(circle);
    svg.appendChild(line);
    return svg;
  }

  function createDiceIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('cba-random-icon');

    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '3');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '3');
    svg.appendChild(rect);

    for (const [cx, cy] of [
      ['8.5', '8.5'],
      ['15.5', '8.5'],
      ['12', '12'],
      ['8.5', '15.5'],
      ['15.5', '15.5'],
    ]) {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', cy);
      dot.setAttribute('r', '1.15');
      dot.setAttribute('fill', 'currentColor');
      dot.setAttribute('stroke', 'none');
      svg.appendChild(dot);
    }
    return svg;
  }

  function renderEloPills(eloRow) {
    eloRow.textContent = '';
    for (const f of ELO_FILTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cba-elo-pill' + (activeElo === f.id ? ' cba-elo-pill-active' : '');
      btn.dataset.elo = f.id;
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        activeElo = f.id;
        try {
          sessionStorage.setItem('cba_elo_filter', activeElo);
        } catch (_) {}
        for (const el of eloRow.querySelectorAll('.cba-elo-pill')) {
          el.classList.toggle('cba-elo-pill-active', el.dataset.elo === activeElo);
        }
        applyFilter();
      });
      eloRow.appendChild(btn);
    }
  }

  function matchesEloFilter(rating, filterId) {
    if (!filterId || filterId === 'all') return true;
    const r = Number(rating);
    if (!Number.isFinite(r) || r <= 0) return false;
    if (filterId === 'lt800') return r < 800;
    if (filterId === '800-1500') return r >= 800 && r < 1500;
    if (filterId === '1500-2200') return r >= 1500 && r < 2200;
    if (filterId === '2200+') return r >= 2200;
    return true;
  }

  function ensureToolbar(container) {
    if (!enabled) {
      const old = document.getElementById('cba-toolbar');
      if (old) old.remove();
      return null;
    }

    let toolbar = document.getElementById('cba-toolbar');
    if (toolbar && toolbar.isConnected) return toolbar;

    toolbar = document.createElement('div');
    toolbar.id = 'cba-toolbar';

    const headerRow = document.createElement('div');
    headerRow.className = 'cba-header-row';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'cba-brand';
    titleSpan.textContent = 'Bot Archive';

    const countSpan = document.createElement('span');
    countSpan.id = 'cba-count-badge';
    countSpan.className = 'cba-count';
    countSpan.textContent = '';

    headerRow.appendChild(titleSpan);
    headerRow.appendChild(countSpan);

    const tabsRow = document.createElement('div');
    tabsRow.className = 'cba-tabs';
    renderTabs(tabsRow);

    const searchRow = document.createElement('div');
    searchRow.className = 'cba-search-row';

    const searchWrap = document.createElement('div');
    searchWrap.className = 'cba-search-wrap';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'cba-search';
    searchInput.className = 'cba-search';
    searchInput.placeholder = 'Search bots or groups...';
    searchInput.value = searchQuery;

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'cba-search-clear' + (searchQuery ? '' : ' cba-hidden');
    clearBtn.setAttribute('aria-label', 'Clear search');
    clearBtn.textContent = '\u00d7';

    const syncClearBtn = () => {
      clearBtn.classList.toggle('cba-hidden', !searchInput.value);
    };

    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      syncClearBtn();
      applyFilter();
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInput.value) {
        searchInput.value = '';
        searchQuery = '';
        syncClearBtn();
        applyFilter();
      }
    });

    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchQuery = '';
      syncClearBtn();
      applyFilter();
      searchInput.focus();
    });

    searchWrap.appendChild(createSearchIcon());
    searchWrap.appendChild(searchInput);
    searchWrap.appendChild(clearBtn);

    const randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.id = 'cba-random-btn';
    randomBtn.className = 'cba-random-btn';
    randomBtn.title = 'Pick a random bot from the current filter (prefers unbeaten)';
    randomBtn.setAttribute('aria-label', 'Pick a random bot');
    randomBtn.appendChild(createDiceIcon());
    const randomLabel = document.createElement('span');
    randomLabel.className = 'cba-random-label';
    randomLabel.textContent = 'Random';
    randomBtn.appendChild(randomLabel);
    randomBtn.addEventListener('click', () => {
      pickRandomBot();
    });

    searchRow.appendChild(searchWrap);
    searchRow.appendChild(randomBtn);

    const eloRow = document.createElement('div');
    eloRow.className = 'cba-elo-pills';
    eloRow.setAttribute('role', 'group');
    eloRow.setAttribute('aria-label', 'Filter bots by rating');
    renderEloPills(eloRow);

    toolbar.appendChild(headerRow);
    toolbar.appendChild(tabsRow);
    toolbar.appendChild(searchRow);
    toolbar.appendChild(eloRow);

    const scrollParent = container.closest('.bot-group-list-scroll') || container.parentElement;
    if (scrollParent && scrollParent.parentElement) {
      scrollParent.parentElement.insertBefore(toolbar, scrollParent);
    } else {
      container.insertBefore(toolbar, container.firstChild);
    }

    return toolbar;
  }

  function createCrownIcon(className) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.classList.add(className);

    const path = document.createElementNS(ns, 'path');
    path.setAttribute(
      'd',
      'M3 18h18v2H3v-2zm0-2L2 7l5.5 4L12 4l4.5 7L22 7l-1 9H3z'
    );
    svg.appendChild(path);
    return svg;
  }

  function resolveBotFromTile(tileEl, groupKey) {
    if (!tileEl) return null;
    const rawCandidates = [
      tileEl.getAttribute && tileEl.getAttribute('data-bot-selection-name'),
      tileEl.getAttribute && tileEl.getAttribute('alt'),
      tileEl.getAttribute && tileEl.getAttribute('title'),
      tileEl.getAttribute && tileEl.getAttribute('aria-label'),
    ];
    const img = tileEl.tagName === 'IMG' ? tileEl : tileEl.querySelector('img');
    const imgSrc = img ? (img.getAttribute('src') || '').trim() : '';
    if (img) {
      rawCandidates.push(img.getAttribute('alt'), img.getAttribute('title'));
    }

    for (const raw of rawCandidates) {
      if (!raw) continue;
      const trimmed = String(raw).trim().toLowerCase();
      const stripped = trimmed.replace(/\s*\(\d+\)\s*$/, '').replace(/^@/, '').trim();
      for (const cand of [trimmed, stripped]) {
        if (!cand) continue;
        if (botByUsername.has(cand)) return botByUsername.get(cand);
        if (groupKey && botByGroupAndName.has(`${groupKey}::${cand}`)) {
          return botByGroupAndName.get(`${groupKey}::${cand}`);
        }
        const byName = botByName.get(cand);
        if (byName && byName.length === 1) return byName[0];
        if (byName && byName.length > 1 && imgSrc) {
          const hit = byName.find(
            (b) => b.imageUrl === imgSrc || b.avatarWithoutBackground === imgSrc
          );
          if (hit) return hit;
        }
        if (byName && byName.length > 0) return byName[0];
      }
    }

    if (imgSrc && botByImageUrl.has(imgSrc)) {
      return botByImageUrl.get(imgSrc);
    }
    return null;
  }

  function getCrownHostForTile(tileEl) {
    if (!tileEl) return null;
    if (tileEl.tagName === 'IMG' || tileEl.tagName === 'INPUT') {
      return tileEl.parentElement || null;
    }
    return tileEl;
  }

  function hasNativeCrowns(hostEl) {
    if (!hostEl) return false;
    const nativeIcons = hostEl.querySelectorAll(
      '[class*="crown"] svg, [class*="crown"] img, svg[class*="crown"], img[class*="crown"], [class*="crown-icon"]:not(.cba-crown-icon), [class*="icon-font-chess"][class*="crown"]'
    );
    for (const el of nativeIcons) {
      if (el.closest('[data-cba-injected]')) continue;
      const style = window.getComputedStyle(el);
      if (
        !style ||
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0'
      ) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width >= 6 && rect.height >= 6) return true;
    }
    return false;
  }

  function setActiveBot(bot) {
    activeBotUsername = bot && bot.usernameLower ? bot.usernameLower : '';
    try {
      if (activeBotUsername) {
        sessionStorage.setItem('cba_active_bot_username', activeBotUsername);
      } else {
        sessionStorage.removeItem('cba_active_bot_username');
      }
    } catch (_) {}
    syncEventTheme();
    postGuardStateToPage();
  }

  function setActiveAssistTier(tier) {
    const clean = Number.isFinite(Number(tier)) ? Math.min(3, Math.max(0, Math.round(Number(tier)))) : 0;
    activeAssistTier = clean;
    try {
      sessionStorage.setItem('cba_active_assist_tier', String(clean));
    } catch (_) {}
  }

  function parseTierFromText(text) {
    const low = String(text || '').toLowerCase();
    if (!low) return 0;
    if (/\bchallenge\b/.test(low)) return 3;
    if (/\bfriendly\b/.test(low)) return 2;
    if (/\bassisted\b/.test(low)) return 1;
    return 0;
  }

  function detectAssistTierFromDom() {
    const selectedModeEls = document.querySelectorAll(
      '[class*="selection-mode"][class*="selected"], [class*="difficulty"][class*="selected"], [class*="mode"][class*="active"], [aria-pressed="true"], [aria-checked="true"]'
    );
    for (const el of selectedModeEls) {
      const t = parseTierFromText(el.textContent || el.getAttribute('aria-label') || '');
      if (t > 0) return t;
    }
    return activeAssistTier;
  }

  function resolveOpponentFromBoardDom() {
    const topPlayer = document.querySelector(
      '#board-layout-player-top, [data-test-element="player-top"], .player-top'
    );
    if (!topPlayer) {
      return { foundBoardPlayer: false, bot: activeBotUsername ? botByUsername.get(activeBotUsername) || null : null };
    }

    const imgEl = topPlayer.querySelector('img');
    const imgSrc = imgEl ? (imgEl.getAttribute('src') || '').trim() : '';
    if (imgSrc && botByImageUrl.has(imgSrc)) {
      return { foundBoardPlayer: true, bot: botByImageUrl.get(imgSrc) };
    }

    const nameEl = topPlayer.querySelector(
      '[data-test-element="user-tagline-username"], .user-username-component, .cc-user-username-component, [class*="user-tagline-username"], [class*="username"]'
    );
    const rawName = (nameEl ? nameEl.textContent : '').trim();
    const cleanLower = rawName.toLowerCase();

    if (cleanLower) {
      if (botByUsername.has(cleanLower)) {
        return { foundBoardPlayer: true, bot: botByUsername.get(cleanLower) };
      }
      const byName = botByName.get(cleanLower);
      if (byName && byName.length > 0) {
        if (byName.length === 1) return { foundBoardPlayer: true, bot: byName[0] };
        if (activeBotUsername) {
          const preferred = byName.find((b) => b.usernameLower === activeBotUsername);
          if (preferred) return { foundBoardPlayer: true, bot: preferred };
        }
        return { foundBoardPlayer: true, bot: byName[0] };
      }
      // Top player clearly shows a non-archived (live) opponent name.
      return { foundBoardPlayer: true, bot: null };
    }

    return {
      foundBoardPlayer: false,
      bot: activeBotUsername ? botByUsername.get(activeBotUsername) || null : null,
    };
  }

  function detectPlayerColor() {
    const board = document.querySelector('wc-chess-board, chess-board, .board, [class*="chess-board"]');
    if (board) {
      const cls = String(board.className || '');
      if (/\bflipped\b/i.test(cls)) return 'black';
      const coords = board.querySelectorAll('text, .coordinate-light, .coordinate-dark');
      if (coords.length > 0) {
        const firstText = (coords[0].textContent || '').trim();
        if (firstText === '1') return 'black';
        if (firstText === '8') return 'white';
      }
    }
    return 'white';
  }

  function evaluateOutcomeFromText(headerText, fullText, opponentBot, playerColor) {
    const header = String(headerText || '').trim();
    const full = String(fullText || '').trim();
    const headerLow = header.toLowerCase();
    const fullLow = full.toLowerCase();

    // 1. Explicit draw / abort signals
    if (
      /\b(draw|stalemate|aborted|agreement|repetition|insufficient\s+material|50-move)\b/i.test(headerLow) ||
      /½\s*[-–]\s*½|1\/2\s*[-–]\s*1\/2/.test(fullLow)
    ) {
      return 'draw';
    }

    // 2. Explicit player win text
    if (/\b(you\s+won|you\s+win|you\s+beat|victory)\b/i.test(headerLow)) {
      return 'win';
    }

    // 3. Explicit player loss text
    if (/\b(you\s+lost|defeat)\b/i.test(headerLow)) {
      return 'loss';
    }
    if (opponentBot) {
      const oppName = opponentBot.nameLower;
      const oppUser = opponentBot.usernameLower;
      if (
        (oppName && headerLow.includes(oppName) && /\b(won|wins)\b/.test(headerLow)) ||
        (oppUser && headerLow.includes(oppUser) && /\b(won|wins)\b/.test(headerLow))
      ) {
        return 'loss';
      }
    }

    // 4. Side-color header text ("White Won" / "Black Won")
    if (/\bwhite\s+won\b/i.test(headerLow)) {
      return playerColor === 'white' ? 'win' : 'loss';
    }
    if (/\bblack\s+won\b/i.test(headerLow)) {
      return playerColor === 'black' ? 'win' : 'loss';
    }

    // 5. Numeric score ("1-0" or "0-1", avoiding castling "0-0")
    const scoreMatch = full.match(/(?:^|\s)([01])\s*[-–]\s*([01])(?:\s|$)/);
    if (scoreMatch && scoreMatch[1] !== scoreMatch[2]) {
      const whiteWon = scoreMatch[1] === '1';
      if (whiteWon) return playerColor === 'white' ? 'win' : 'loss';
      return playerColor === 'black' ? 'win' : 'loss';
    }

    return 'unknown';
  }

  function evaluateGameOverModal(modalEl, opponentBot) {
    if (!modalEl) return 'unknown';
    const playerColor = detectPlayerColor();
    const headerEl = modalEl.querySelector(
      '.game-over-header-component, [class*="game-over-header"], [class*="header-title"], h1, h2, h3'
    );
    const headerText = headerEl ? headerEl.textContent || '' : '';
    const fullText = modalEl.innerText || modalEl.textContent || '';

    const textOutcome = evaluateOutcomeFromText(headerText, fullText, opponentBot, playerColor);
    if (textOutcome !== 'unknown') return textOutcome;

    // Fallback: inspect highlighted winner player card in modal
    const winnerEl = modalEl.querySelector('[class*="winner"]');
    if (winnerEl && opponentBot) {
      const winText = (winnerEl.textContent || '').toLowerCase();
      const winImg = winnerEl.querySelector('img');
      const winSrc = winImg ? (winImg.getAttribute('src') || '').trim() : '';
      const isBotWinner =
        (winSrc && (winSrc === opponentBot.imageUrl || winSrc === opponentBot.avatarWithoutBackground)) ||
        (opponentBot.nameLower && winText.includes(opponentBot.nameLower)) ||
        (opponentBot.usernameLower && winText.includes(opponentBot.usernameLower));
      return isBotWinner ? 'loss' : 'win';
    }

    return 'unknown';
  }

  function parseRatingFromElement(el) {
    if (!el) return 0;
    const text =
      (el.getAttribute &&
        (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-bot-selection-name'))) ||
      '';
    const combined = `${text} ${el.textContent || ''}`;
    const m = combined.match(/\b([1-9]\d{1,3})\b/);
    if (!m) return 0;
    const num = Number(m[1]);
    return num >= 100 && num <= 4000 ? num : 0;
  }

  function resolveAnyBotFromTile(tileEl, groupKey) {
    const archiveHit = resolveBotFromTile(tileEl, groupKey);
    if (archiveHit) return archiveHit;

    const liveBots = groupKey ? liveGroupBotsMap.get(groupKey) : null;
    const img = tileEl.tagName === 'IMG' ? tileEl : tileEl.querySelector('img');
    const imgSrc = img ? (img.getAttribute('src') || '').trim() : '';
    const rawCandidates = [
      tileEl.getAttribute && tileEl.getAttribute('data-bot-selection-name'),
      tileEl.getAttribute && tileEl.getAttribute('alt'),
      tileEl.getAttribute && tileEl.getAttribute('title'),
      tileEl.getAttribute && tileEl.getAttribute('aria-label'),
      img && img.getAttribute('alt'),
    ];

    if (liveBots && liveBots.length > 0) {
      for (const raw of rawCandidates) {
        if (!raw) continue;
        const trimmed = String(raw).trim().toLowerCase();
        const stripped = trimmed.replace(/\s*\(\d+\)\s*$/, '').replace(/^@/, '').trim();
        for (const cand of [trimmed, stripped]) {
          if (!cand) continue;
          const hit = liveBots.find((b) => b.usernameLower === cand || b.nameLower === cand);
          if (hit) return hit;
        }
      }
      if (imgSrc) {
        const imgHit = liveBots.find((b) => b.imageUrl && b.imageUrl === imgSrc);
        if (imgHit) return imgHit;
      }
    }

    const fallbackName = String(
      (tileEl.getAttribute && tileEl.getAttribute('data-bot-selection-name')) ||
        (img && img.getAttribute('alt')) ||
        ''
    ).trim();
    if (!fallbackName) return null;
    const cleanName = fallbackName.replace(/\s*\(\d+\)\s*$/, '').trim();
    return {
      username: cleanName,
      usernameLower: cleanName.toLowerCase(),
      name: cleanName,
      nameLower: cleanName.toLowerCase(),
      rating: parseRatingFromElement(tileEl),
      groupName: groupKey,
      groupKey,
      imageUrl: imgSrc,
      isLive: true,
    };
  }

  function getAccordionBotTiles(acc) {
    let tiles = Array.from(acc.querySelectorAll('[data-bot-selection-name]'));
    if (tiles.length === 0) {
      const body = acc.querySelector(
        '.bot-group-accordion-content, .bot-group-accordion-body, [class*="accordion-content"], ul, [class*="bot-list"]'
      );
      if (body) {
        tiles = Array.from(body.querySelectorAll('img'));
      }
    }
    return tiles;
  }

  function getTileWrapperForHiding(tileEl, acc) {
    if (!tileEl) return null;
    const li = tileEl.closest('li');
    if (li && acc && acc.contains(li) && li !== acc) return li;

    const useAttrSelector = tileEl.hasAttribute && tileEl.hasAttribute('data-bot-selection-name');
    let cur = tileEl;
    while (cur && cur.parentElement && cur.parentElement !== acc) {
      const parent = cur.parentElement;
      const siblingTiles = useAttrSelector
        ? parent.querySelectorAll('[data-bot-selection-name]').length
        : parent.querySelectorAll('img').length;
      if (siblingTiles > 1) return cur;
      cur = parent;
    }

    const semantic = tileEl.closest(
      'button, [role="button"], [class*="bot-selection-item"], [class*="bot-card"], [class*="bot-item"]'
    );
    if (semantic && acc && acc.contains(semantic) && semantic !== acc) return semantic;
    if (tileEl.tagName === 'IMG' && tileEl.parentElement && tileEl.parentElement !== acc) {
      return tileEl.parentElement;
    }
    return tileEl;
  }

  function getKnownBotsForGroup(groupKey, acc) {
    const meta = groupMetaMap.get(groupKey);
    const live = liveGroupBotsMap.get(groupKey);
    const out = [];
    const seen = new Set();

    if (meta && Array.isArray(meta.visibleBots)) {
      for (const b of meta.visibleBots) {
        if (!seen.has(b.usernameLower)) {
          seen.add(b.usernameLower);
          out.push(b);
        }
      }
    }
    if (Array.isArray(live)) {
      for (const b of live) {
        if (!seen.has(b.usernameLower)) {
          seen.add(b.usernameLower);
          out.push(b);
        }
      }
    }
    if (out.length > 0) return out;

    if (acc) {
      for (const tile of getAccordionBotTiles(acc)) {
        const b = resolveAnyBotFromTile(tile, groupKey);
        if (b && b.usernameLower && !seen.has(b.usernameLower)) {
          seen.add(b.usernameLower);
          out.push(b);
        }
      }
    }
    return out;
  }

  function doesBotMatchFilter(bot, groupKey) {
    if (!bot) return false;
    if (!matchesEloFilter(bot.rating, activeElo)) return false;
    if (searchQuery) {
      if (groupKey && groupKey.includes(searchQuery)) return true;
      const nameHit = bot.nameLower && bot.nameLower.includes(searchQuery);
      const userHit = bot.usernameLower && bot.usernameLower.includes(searchQuery);
      return Boolean(nameHit || userHit);
    }
    return true;
  }

  function showToastMessage(message, isCrown = false) {
    if (!message || !document.body) return;
    let toast = document.getElementById('cba-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'cba-toast';
      toast.className = 'cba-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }

    toast.textContent = '';
    toast.classList.toggle('cba-toast-info', !isCrown);
    if (isCrown) {
      toast.appendChild(createCrownIcon('cba-toast-crown'));
    } else {
      toast.appendChild(createDiceIcon());
    }
    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    toast.appendChild(msgSpan);

    toast.classList.add('cba-toast-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('cba-toast-visible');
    }, isCrown ? 4500 : 3200);
  }

  function showCrownToast(bot) {
    if (!bot) return;
    const meta = groupMetaMap.get(bot.groupKey);
    let progressSuffix = '';
    if (meta && meta.visibleBots.length > 0) {
      const done = meta.visibleBots.filter((b) => Boolean(beatenBots[b.usernameLower])).length;
      progressSuffix = ` (${done}/${meta.visibleBots.length} in ${meta.name})`;
    }
    showToastMessage(`Crown earned! Beat ${bot.name}${progressSuffix}`, true);
  }

  function findRenderedTileForBot(acc, targetBot) {
    if (!acc || !targetBot) return null;
    const tiles = getAccordionBotTiles(acc);
    for (const tile of tiles) {
      const resolved = resolveAnyBotFromTile(tile, targetBot.groupKey);
      if (!resolved) continue;
      if (resolved.usernameLower === targetBot.usernameLower) return tile;
      if (targetBot.imageUrl && resolved.imageUrl && resolved.imageUrl === targetBot.imageUrl) {
        return tile;
      }
      if (resolved.nameLower && targetBot.nameLower && resolved.nameLower === targetBot.nameLower) {
        return tile;
      }
    }
    return null;
  }

  function selectFoundBotTile(tile, acc, bot, isUnbeaten) {
    applyFilter();
    const wrapper = getTileWrapperForHiding(tile, acc) || tile;
    wrapper.classList.remove('cba-hidden');
    try {
      wrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (_) {}

    const clickTarget = tile.closest('button, [role="button"]') || tile;
    try {
      clickTarget.click();
    } catch (_) {
      try {
        tile.click();
      } catch (__) {}
    }

    wrapper.classList.remove('cba-random-picked');
    void wrapper.offsetWidth;
    wrapper.classList.add('cba-random-picked');
    setTimeout(() => {
      wrapper.classList.remove('cba-random-picked');
    }, 1800);

    const ratingPart = bot.rating ? ` (${bot.rating})` : '';
    const groupPart = bot.groupName ? ` \u2022 ${bot.groupName}` : '';
    const unbeatenTag = isUnbeaten ? ' [Unbeaten]' : '';
    showToastMessage(`Picked ${bot.name}${ratingPart}${groupPart}${unbeatenTag}`, false);
  }

  function getAccordionToggleCandidates(acc) {
    if (!acc) return [];
    const seen = new Set();
    const out = [];
    const add = (el) => {
      if (!el || seen.has(el) || !acc.contains(el)) return;
      if (el.closest && el.closest('[data-bot-selection-name]')) return;
      seen.add(el);
      out.push(el);
    };

    const titleEl = acc.querySelector('.bot-group-accordion-sectionTitle');

    // 1. Explicit aria-expanded="false" toggle (standard accessible accordion)
    add(acc.querySelector('[aria-expanded="false"]'));

    // 2. Chess.com accordion toggle / click-area / chevron controls
    for (const sel of [
      '[class*="toggleClickArea"]',
      '[class*="toggle-click"]',
      '[class*="accordion-toggle"]',
      '[class*="chevron"]',
      '[class*="arrow"]',
      '[class*="sectionHeader"]',
      '[class*="section-header"]',
      '[class*="accordion-header"]',
    ]) {
      add(acc.querySelector(sel));
    }

    // 3. Button / role="button" / clickable ancestor of the section title inside the accordion
    if (titleEl) {
      const btnAncestor = titleEl.closest('button, [role="button"], [tabindex]');
      if (btnAncestor && acc.contains(btnAncestor)) add(btnAncestor);
    }

    // 4. First non-bot button or header wrapper in the accordion
    for (const btn of acc.querySelectorAll('button, [role="button"]')) {
      if (!btn.closest('[data-bot-selection-name]')) {
        add(btn);
        break;
      }
    }

    // 5. Title parent / firstElementChild / title itself
    if (titleEl && titleEl.parentElement && titleEl.parentElement !== acc) {
      add(titleEl.parentElement);
    }
    if (acc.firstElementChild && !acc.firstElementChild.querySelector('[data-bot-selection-name]')) {
      add(acc.firstElementChild);
    }
    add(titleEl);

    return out;
  }

  function hasVisibleBotTiles(acc) {
    if (!acc) return false;
    const tiles = getAccordionBotTiles(acc);
    for (const t of tiles) {
      const rect = t.getBoundingClientRect();
      if (rect.width > 8 && rect.height > 8) return true;
    }
    return false;
  }

  function triggerElementClick(el) {
    if (!el) return;
    try {
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
    } catch (_) {}
    try {
      el.click();
    } catch (_) {
      try {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      } catch (__) {}
    }
  }

  function pickRandomBot() {
    if (!enabled) return;
    applyFilter();

    const accordions = Array.from(document.querySelectorAll('.bot-group-accordion-component'));
    const candidates = [];

    for (const acc of accordions) {
      const rowWrapper = acc.closest('[data-group-uuid]') || acc.parentElement || acc;
      if (acc.classList.contains('cba-hidden') || rowWrapper.classList.contains('cba-hidden')) {
        continue;
      }
      const rawTitle = getAccordionTitle(acc);
      const key = rawTitle.toLowerCase();
      const knownBots = getKnownBotsForGroup(key, acc);
      for (const bot of knownBots) {
        if (!doesBotMatchFilter(bot, key)) continue;
        candidates.push({
          bot: Object.assign({ groupName: rawTitle || bot.groupName }, bot),
          acc,
          groupKey: key,
        });
      }
    }

    if (candidates.length === 0) {
      showToastMessage('No bots match the current filter.', false);
      return;
    }

    const unbeaten = candidates.filter((c) => !beatenBots[c.bot.usernameLower]);
    let pool = unbeaten.length > 0 ? unbeaten : candidates;
    const isUnbeatenPool = unbeaten.length > 0;

    if (pool.length > 1) {
      const nonRepeat = pool.filter(
        (c) =>
          c.bot.usernameLower !== activeBotUsername &&
          c.bot.usernameLower !== lastRandomPickedSlug
      );
      if (nonRepeat.length > 0) pool = nonRepeat;
    }

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    lastRandomPickedSlug = chosen.bot.usernameLower;

    const existingTile = findRenderedTileForBot(chosen.acc, chosen.bot);
    if (existingTile && existingTile.getBoundingClientRect().height > 0) {
      selectFoundBotTile(existingTile, chosen.acc, chosen.bot, isUnbeatenPool);
      return;
    }

    // Accordion is collapsed — scroll to it and try distinct toggle candidates until it expands
    try {
      chosen.acc.scrollIntoView({ behavior: 'auto', block: 'center' });
    } catch (_) {}

    const toggleCandidates = getAccordionToggleCandidates(chosen.acc);
    let candIdx = 0;

    const tryNextToggle = () => {
      const alreadyTile = findRenderedTileForBot(chosen.acc, chosen.bot);
      if (alreadyTile && alreadyTile.getBoundingClientRect().height > 0) {
        selectFoundBotTile(alreadyTile, chosen.acc, chosen.bot, isUnbeatenPool);
        return;
      }

      if (candIdx >= toggleCandidates.length) {
        showToastMessage(
          `Picked ${chosen.bot.name} (${chosen.bot.rating || '?'}) in ${chosen.bot.groupName}`,
          false
        );
        return;
      }

      const targetToggle = toggleCandidates[candIdx++];
      triggerElementClick(targetToggle);

      let pollCount = 0;
      const pollExpanded = () => {
        pollCount++;
        const tile = findRenderedTileForBot(chosen.acc, chosen.bot);
        if (tile && tile.getBoundingClientRect().height > 0) {
          selectFoundBotTile(tile, chosen.acc, chosen.bot, isUnbeatenPool);
          return;
        }
        if (hasVisibleBotTiles(chosen.acc)) {
          // Accordion opened — give Vue one more tick if tiles are still hydrating
          if (pollCount < 8) {
            setTimeout(pollExpanded, 50);
          } else {
            const retryTile = findRenderedTileForBot(chosen.acc, chosen.bot);
            if (retryTile) {
              selectFoundBotTile(retryTile, chosen.acc, chosen.bot, isUnbeatenPool);
            } else {
              showToastMessage(
                `Picked ${chosen.bot.name} (${chosen.bot.rating || '?'}) in ${chosen.bot.groupName}`,
                false
              );
            }
          }
          return;
        }
        if (pollCount < 5) {
          setTimeout(pollExpanded, 50);
        } else {
          // Still collapsed — try next candidate toggle element
          tryNextToggle();
        }
      };

      setTimeout(pollExpanded, 50);
    };

    tryNextToggle();
  }

  async function recordBotWin(bot) {
    if (!bot || !bot.usernameLower) return;
    const tier = detectAssistTierFromDom();
    let updatedMap;
    if (progressApi) {
      const res = progressApi.recordWin(beatenBots, bot.usernameLower, tier);
      if (!res.changed) return;
      updatedMap = res.map;
    } else {
      updatedMap = Object.assign({}, beatenBots);
      const prev = updatedMap[bot.usernameLower];
      const nowIso = new Date().toISOString();
      updatedMap[bot.usernameLower] = {
        beaten: true,
        beatDate: (prev && prev.beatDate) || nowIso,
        bestTier: Math.max((prev && prev.bestTier) || 0, tier),
        wins: ((prev && prev.wins) || 0) + 1,
      };
    }

    beatenBots = updatedMap;
    clearStaleBotSessionCache();
    postConfigToPageHook();
    showCrownToast(bot);
    scheduleApply();
    try {
      await storage.set({ beatenBots });
    } catch (err) {
      console.warn('[Bot Archive] Failed saving beatenBots:', err);
    }
  }

  function checkGameOverSignals() {
    if (!enabled || !configReady) return;

    // 1. Primary signal: Game-Over modal
    const modal = document.querySelector(
      '.game-over-modal-content, .game-over-modal-container, [data-cy="game-over-modal"], .board-modal-container-container [class*="game-over"], [class*="game-over-modal"]'
    );
    if (modal && !handledGameOverModals.has(modal)) {
      const style = window.getComputedStyle(modal);
      const isVisible =
        style && style.display !== 'none' && style.visibility !== 'hidden' && modal.getBoundingClientRect().height > 20;
      if (isVisible) {
        const opp = resolveOpponentFromBoardDom();
        if (opp.bot) {
          const outcome = evaluateGameOverModal(modal, opp.bot);
          if (outcome !== 'unknown') {
            handledGameOverModals.add(modal);
            modalRecordedForCurrentBoard = true;
            if (outcome === 'win') {
              recordBotWin(opp.bot);
            }
          }
        } else if (opp.foundBoardPlayer) {
          handledGameOverModals.add(modal);
          modalRecordedForCurrentBoard = true;
        }
      }
    }

    // 2. Backup signal: Move-list result row (only when actual moves exist)
    const resultRow = document.querySelector(
      'wc-simple-move-list .result-row, .move-list .result-row, [class*="move-list"] [class*="result-row"]'
    );
    if (!resultRow) {
      lastMoveListWinSig = '';
      if (!modal) modalRecordedForCurrentBoard = false;
      return;
    }
    const moveListContainer = resultRow.closest('wc-simple-move-list, .move-list, [class*="move-list"]');
    const moveCount = moveListContainer
      ? moveListContainer.querySelectorAll('[data-ply], .node, [class*="move-node"]').length
      : 0;
    if (moveCount < 2) {
      if (!modal) modalRecordedForCurrentBoard = false;
      return;
    }

    const resultText = (resultRow.textContent || '').trim();
    const sig = `${activeBotUsername}|${moveCount}|${resultText}`;
    if (sig === lastMoveListWinSig) return;

    const opp = resolveOpponentFromBoardDom();
    if (!opp.bot) {
      if (opp.foundBoardPlayer) lastMoveListWinSig = sig;
      return;
    }
    const outcome = evaluateOutcomeFromText('', resultText, opp.bot, detectPlayerColor());
    if (outcome !== 'unknown') {
      lastMoveListWinSig = sig;
      if (outcome === 'win' && !modal && !modalRecordedForCurrentBoard) {
        recordBotWin(opp.bot);
      }
    }
  }

  function decorateGroupBadge(acc, year) {
    const titleEl = acc.querySelector('.bot-group-accordion-sectionTitle');
    if (!titleEl || !year) return;

    const isCustomTab = !/^\d{1,4}$/.test(String(year));
    const existing = titleEl.querySelector('.cba-year-pill');
    if (existing) {
      if (existing.textContent !== year) {
        existing.textContent = year;
        existing.className = 'cba-year-pill' + (isCustomTab ? ' cba-year-pill-custom' : '');
      }
      return;
    }

    const pill = document.createElement('span');
    pill.className = 'cba-year-pill' + (isCustomTab ? ' cba-year-pill-custom' : '');
    pill.setAttribute('data-cba-injected', '1');
    pill.textContent = year;
    titleEl.appendChild(pill);
  }

  function decorateBotTiles(acc, groupKey, filterTiles) {
    const tiles = getAccordionBotTiles(acc);
    if (!tiles.length) return;

    for (const tile of tiles) {
      const wrapper = getTileWrapperForHiding(tile, acc);
      if (wrapper) {
        if (!enabled || !filterTiles) {
          wrapper.classList.remove('cba-hidden');
        } else {
          const anyBot = resolveAnyBotFromTile(tile, groupKey);
          const match = anyBot ? doesBotMatchFilter(anyBot, groupKey) : true;
          wrapper.classList.toggle('cba-hidden', !match);
        }
      }

      const host = getCrownHostForTile(tile);
      if (!host) continue;

      const bot = resolveBotFromTile(tile, groupKey);
      const entry = bot ? beatenBots[bot.usernameLower] : null;
      const existingRow = host.querySelector(':scope > .cba-crowns-row');

      if (!enabled || !entry || !entry.beaten || hasNativeCrowns(host)) {
        if (existingRow) existingRow.remove();
        host.classList.remove('cba-tile-anchor');
        continue;
      }

      const crownCount = entry.bestTier > 0 ? Math.min(3, Math.max(1, entry.bestTier)) : 1;
      const tooltip = progressApi ? progressApi.formatBeatTooltip(entry) : 'Beaten';
      const countStr = String(crownCount);

      if (existingRow) {
        if (existingRow.title !== tooltip) existingRow.title = tooltip;
        if (existingRow.dataset.cbaCount === countStr) continue;
        existingRow.remove();
      }

      host.classList.add('cba-tile-anchor');
      const row = document.createElement('span');
      row.className = 'cba-crowns-row';
      row.setAttribute('data-cba-injected', '1');
      row.dataset.cbaCount = countStr;
      row.title = tooltip;
      row.setAttribute('aria-label', tooltip);
      for (let i = 0; i < crownCount; i++) {
        row.appendChild(createCrownIcon('cba-crown-icon'));
      }
      host.appendChild(row);
    }
  }

  function applyFilter() {
    const container = findAccordionContainer();
    if (!container) return;

    ensureToolbar(container);

    const accordions = Array.from(document.querySelectorAll('.bot-group-accordion-component'));
    const isFiltered = Boolean(searchQuery) || activeElo !== 'all';
    let visibleGroups = 0;
    let visibleBotsTotal = 0;
    let archiveGroupsFound = 0;

    for (const acc of accordions) {
      const rowWrapper = acc.closest('[data-group-uuid]') || acc.parentElement || acc;
      if (!enabled) {
        rowWrapper.classList.remove('cba-hidden');
        acc.classList.remove('cba-hidden');
        for (const el of acc.querySelectorAll('[data-cba-injected]')) el.remove();
        for (const t of acc.querySelectorAll('.cba-tile-anchor')) t.classList.remove('cba-tile-anchor');
        for (const h of acc.querySelectorAll('.cba-hidden')) h.classList.remove('cba-hidden');
        continue;
      }

      const rawTitle = getAccordionTitle(acc);
      const key = rawTitle.toLowerCase();
      const archiveYear = groupYearMap.get(key) || null;
      const isDualLive = LIVE_DUAL_YEAR_GROUPS.has(key);
      const isArchiveOnly = Boolean(archiveYear) && !isDualLive;

      if (archiveYear) {
        archiveGroupsFound++;
        if (isArchiveOnly) decorateGroupBadge(acc, archiveYear);
      }

      let tabMatch = true;
      if (isTabSelected('live')) {
        tabMatch = !isArchiveOnly;
      } else if (isTabSelected('all')) {
        tabMatch = true;
      } else {
        tabMatch = Boolean(archiveYear) && archiveYear.toLowerCase() === String(activeTab).toLowerCase();
      }

      // Search spans all years while still respecting the active Elo pill.
      const effectiveTabMatch = searchQuery ? true : tabMatch;
      const knownBots = getKnownBotsForGroup(key, acc);

      let botMatchCount = 0;
      let groupMatchesBots = true;

      if (knownBots.length > 0) {
        for (const b of knownBots) {
          if (doesBotMatchFilter(b, key)) botMatchCount++;
        }
        groupMatchesBots = botMatchCount > 0;
      } else if (searchQuery) {
        const meta = groupMetaMap.get(key);
        const domBotNames = Array.from(acc.querySelectorAll('[data-bot-selection-name]')).map(
          (el) => (el.getAttribute('data-bot-selection-name') || '').toLowerCase()
        );
        const allText = [key, ...(meta ? meta.botNames : []), ...domBotNames].join(' ');
        groupMatchesBots = allText.includes(searchQuery);
      } else {
        groupMatchesBots = true;
      }

      const show = effectiveTabMatch && groupMatchesBots;
      rowWrapper.classList.toggle('cba-hidden', !show);
      acc.classList.toggle('cba-hidden', !show);

      decorateBotTiles(acc, key, isFiltered);

      if (show) {
        visibleGroups++;
        visibleBotsTotal += botMatchCount;
      }
    }

    const featuredCard = document.querySelector(
      '.bot-group-list-event-group, .featured-bot-group-bot-selection-container'
    );
    if (featuredCard && featuredCard.parentElement) {
      const hideFeatured =
        enabled && (!isTabSelected('live') && !isTabSelected('all') && !searchQuery || activeElo !== 'all');
      featuredCard.classList.toggle('cba-hidden', hideFeatured);
    }

    const badge = document.getElementById('cba-count-badge');
    if (badge) {
      if (isFiltered) {
        if (visibleGroups === 0) {
          badge.textContent = '0 matches';
        } else if (visibleBotsTotal > 0) {
          badge.textContent = `${visibleGroups} group${visibleGroups === 1 ? '' : 's'} \u00b7 ${visibleBotsTotal} bot${visibleBotsTotal === 1 ? '' : 's'}`;
        } else {
          badge.textContent = `${visibleGroups} match${visibleGroups === 1 ? '' : 'es'}`;
        }
      } else if (archiveGroupsFound === 0) {
        badge.textContent = 'Reload to sync';
      } else {
        badge.textContent = `${visibleGroups} group${visibleGroups === 1 ? '' : 's'}`;
      }
    }
  }

  function scheduleApply() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      applyFilter();
      checkGameOverSignals();
      syncEventTheme();
      postGuardStateToPage();
    });
  }

  function installInteractionListeners() {
    document.addEventListener(
      'click',
      (e) => {
        if (!enabled) return;
        const target = e.target;
        if (!target || typeof target.closest !== 'function') return;

        const botTile = target.closest('[data-bot-selection-name]');
        if (botTile) {
          const acc = botTile.closest('.bot-group-accordion-component');
          const groupKey = acc ? getAccordionTitle(acc).toLowerCase() : '';
          const bot = resolveBotFromTile(botTile, groupKey);
          setActiveBot(bot);
          return;
        }

        const modeEl = target.closest(
          'button, [role="button"], [role="radio"], [class*="selection-mode"], [class*="difficulty"], [class*="mode"]'
        );
        if (modeEl) {
          const tier = parseTierFromText(
            modeEl.textContent || modeEl.getAttribute('aria-label') || ''
          );
          if (tier > 0) {
            setActiveAssistTier(tier);
          }
        }
      },
      true
    );
  }

  function startObserver() {
    if (observer) return;
    installInteractionListeners();
    observer = new MutationObserver(() => {
      scheduleApply();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    scheduleApply();
  }

  storage.onChanged((changes) => {
    let push = false;
    if (changes.enabled) {
      enabled = Boolean(changes.enabled.newValue);
      push = true;
      syncEventTheme();
      postGuardStateToPage(true);
      scheduleApply();
    }
    if (changes.archivedBackgroundsEnabled) {
      archivedBackgroundsEnabled = Boolean(changes.archivedBackgroundsEnabled.newValue);
      syncEventTheme();
    }
    if (changes.archivedPiecesAndBoardEnabled) {
      archivedPiecesAndBoardEnabled = Boolean(changes.archivedPiecesAndBoardEnabled.newValue);
      syncEventTheme();
    }
    if (changes.includeProfileOnly) {
      includeProfileOnly = Boolean(changes.includeProfileOnly.newValue);
      rebuildArchiveState();
      push = true;
      scheduleApply();
    }
    if (changes.avatarCache && changes.avatarCache.newValue) {
      avatarCache = changes.avatarCache.newValue;
      rebuildArchiveState();
      push = true;
    }
    if (changes.customBots) {
      customBots = Array.isArray(changes.customBots.newValue)
        ? changes.customBots.newValue
        : [];
      clearStaleBotSessionCache();
      rebuildArchiveState();
      push = true;
      postGuardStateToPage(true);
      scheduleApply();
    }
    if (changes.beatenBots) {
      const nextRaw = changes.beatenBots.newValue;
      beatenBots =
        nextRaw && typeof nextRaw === 'object'
          ? progressApi
            ? progressApi.normalizeBeatenMap(nextRaw)
            : nextRaw
          : {};
      clearStaleBotSessionCache();
      push = true;
      scheduleApply();
    }
    if (push) postConfigToPageHook();
  });

  initData();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }
})();