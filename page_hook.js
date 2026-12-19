'use strict';

(() => {
  if (window.__cbaPageHookInstalled) return;
  window.__cbaPageHookInstalled = true;

  let CONFIG = null;
  let resolveConfigReady = null;
  const configReadyPromise = new Promise((resolve) => {
    resolveConfigReady = resolve;
    setTimeout(() => resolve(CONFIG), 5000);
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.__cba !== true) return;
    if (event.data.type === 'CBA_CONFIG' && event.data.payload) {
      CONFIG = event.data.payload;
      if (resolveConfigReady) {
        const fn = resolveConfigReady;
        resolveConfigReady = null;
        fn(CONFIG);
      }
    }
  });

  try {
    window.postMessage({ __cba: true, type: 'CBA_REQUEST_CONFIG' }, window.location.origin);
  } catch (_) {}

  function reportIntercept(info) {
    try {
      window.postMessage(
        { __cba: true, type: 'CBA_RECORD_INTERCEPT', payload: info },
        window.location.origin
      );
    } catch (_) {}
  }

  function postLiveCatalog(botGroups) {
    try {
      const groups = [];
      for (const g of botGroups || []) {
        if (!g || !Array.isArray(g.botPersonalities) || g.botPersonalities.length === 0) continue;
        const name = String(g.name || '').trim();
        if (!name) continue;
        groups.push({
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
      if (groups.length > 0) {
        window.postMessage(
          { __cba: true, type: 'CBA_LIVE_CATALOG', payload: { groups } },
          window.location.origin
        );
      }
    } catch (_) {}
  }

  function resolveAbsUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      return new URL(rawUrl, window.location.href).href;
    } catch (_) {
      return rawUrl;
    }
  }

  function isBotCatalogUrl(rawUrl) {
    const abs = resolveAbsUrl(rawUrl);
    if (!abs) return false;
    return (
      /https?:\/\/api\.chess\.com\/rpc\/chesscom\.bots\.v1\./i.test(abs) ||
      /https?:\/\/api\.chess\.com\/rpc\/[^?#]*Bot/i.test(abs) ||
      /https?:\/\/www\.chess\.com\/callback\/bot-personalities/i.test(abs)
    );
  }

  function extractSpeechSlug(rawUrl) {
    const abs = resolveAbsUrl(rawUrl);
    if (!abs) return null;
    const m = abs.match(/https?:\/\/speech-assets\.chess\.com\/encrypted\/([^/?#]+)(?:\/|$)/i);
    if (!m) return null;
    try {
      return decodeURIComponent(m[1]).toLowerCase();
    } catch (_) {
      return m[1].toLowerCase();
    }
  }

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

  function sanitizeBotForChessCom(bot, avatarCache, beatenBots) {
    const clean = Object.assign({}, bot);
    const slug = (clean.username || '').toLowerCase();
    const cachedAv = avatarCache && avatarCache[slug];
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
    const beatenEntry = beatenBots && beatenBots[slug];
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

  function buildInjectedGroups(cfg, includePersonalities, existingNamesLower, existingUuids) {
    const out = [];
    const groups = (cfg.archiveData && cfg.archiveData.botGroups) || [];
    for (const g of groups) {
      const nameKey = (g.name || '').trim().toLowerCase();
      if (existingNamesLower.has(nameKey) || existingUuids.has(g.uuid)) continue;

      const filteredBots = (g.botPersonalities || [])
        .filter((b) => cfg.includeProfileOnly || b._hasSpeech || b._isCustom)
        .map((b) => sanitizeBotForChessCom(b, cfg.avatarCache, cfg.beatenBots));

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

  function buildInjectedPersonalitiesFlat(cfg, existingUsernamesLower, requestedGroupUuid) {
    const out = [];
    const groups = (cfg.archiveData && cfg.archiveData.botGroups) || [];
    for (const g of groups) {
      if (requestedGroupUuid && g.uuid !== requestedGroupUuid) continue;
      for (const b of g.botPersonalities || []) {
        if (!cfg.includeProfileOnly && !b._hasSpeech && !b._isCustom) continue;
        if (existingUsernamesLower.has((b.username || '').toLowerCase())) continue;
        const clean = sanitizeBotForChessCom(b, cfg.avatarCache, cfg.beatenBots);
        clean.groupUuid = g.uuid;
        out.push(clean);
      }
    }
    return out;
  }

  function parseJsonSafe(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function mergeCatalogText(rawText, url, method, reqBodyStr, cfg) {
    if (!cfg || !cfg.enabled || !cfg.archiveData || !rawText) {
      return { modified: false, text: rawText };
    }
    const endpoint = String(url).split('?')[0].split('/').slice(-2).join('/');
    const reqBodyJson = parseJsonSafe(reqBodyStr);

    try {
      const data = JSON.parse(rawText);
      let modified = false;
      let injectedCount = 0;
      let mode = 'passthrough';

      if (data && Array.isArray(data.botGroups)) {
        const hasInlinePersonalities = data.botGroups.some(
          (g) => Array.isArray(g.botPersonalities) && g.botPersonalities.length > 0
        );
        if (hasInlinePersonalities) {
          postLiveCatalog(data.botGroups);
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
          for (const ag of (cfg.archiveData && cfg.archiveData.botGroups) || []) {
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
              liveGroup.botPersonalities.push(
                sanitizeBotForChessCom(b, cfg.avatarCache, cfg.beatenBots)
              );
              liveUsers.add(u);
              mergedIntoExistingCount++;
            }
          }
        }

        const extraGroups = buildInjectedGroups(
          cfg,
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
      } else if (data && Array.isArray(data.botPersonalities)) {
        const existingUsers = new Set(
          data.botPersonalities.map((b) => (b.username || '').toLowerCase())
        );
        const requestedGroupUuid =
          (reqBodyJson && (reqBodyJson.botGroupUuid || reqBodyJson.groupUuid || reqBodyJson.uuid)) ||
          null;
        const extraBots = buildInjectedPersonalitiesFlat(cfg, existingUsers, requestedGroupUuid);
        if (extraBots.length > 0) {
          data.botPersonalities = data.botPersonalities.concat(extraBots);
          modified = true;
          injectedCount = extraBots.length;
          mode = `personalities (+${extraBots.length} bots)`;
        }
      } else if (data && data.botGroup && Array.isArray(data.botGroup.botPersonalities)) {
        const targetUuid = data.botGroup.uuid;
        const matched = ((cfg.archiveData && cfg.archiveData.botGroups) || []).find(
          (g) => g.uuid === targetUuid
        );
        if (matched && data.botGroup.botPersonalities.length === 0) {
          data.botGroup.botPersonalities = matched.botPersonalities
            .filter((b) => cfg.includeProfileOnly || b._hasSpeech || b._isCustom)
            .map((b) => sanitizeBotForChessCom(b, cfg.avatarCache, cfg.beatenBots));
          modified = true;
          injectedCount = data.botGroup.botPersonalities.length;
          mode = `single-group (+${injectedCount} bots)`;
        }
      }

      reportIntercept({
        endpoint,
        method: method || 'GET',
        bytes: rawText.length,
        keys: data && typeof data === 'object' ? Object.keys(data).slice(0, 6) : [],
        mode,
        injectedCount,
      });

      if (modified) {
        return { modified: true, text: JSON.stringify(data), data };
      }
      return { modified: false, text: rawText, data };
    } catch (err) {
      reportIntercept({
        endpoint,
        method: method || 'GET',
        bytes: rawText.length,
        keys: [],
        mode: `error: ${err.message}`,
        injectedCount: 0,
      });
      return { modified: false, text: rawText };
    }
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const reqUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input && typeof input.url === 'string'
            ? input.url
            : '';
    const method = (
      (init && init.method) ||
      (input && typeof input === 'object' && input.method) ||
      'GET'
    ).toUpperCase();

    if (method === 'OPTIONS') {
      return origFetch(input, init);
    }

    const speechSlug = extractSpeechSlug(reqUrl);
    if (speechSlug) {
      const cfg = CONFIG || (await configReadyPromise);
      if (cfg && cfg.enabled) {
        const inlineSpeech = cfg.inlineSpeechMap && cfg.inlineSpeechMap[speechSlug];
        if (inlineSpeech) {
          reportIntercept({
            endpoint: `speech/${speechSlug}`,
            method,
            bytes: inlineSpeech.length,
            keys: ['inline_custom_speech'],
            mode: `inline-speech -> ${speechSlug}`,
            injectedCount: 1,
          });
          return new Response(inlineSpeech, {
            status: 200,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
        const localUrl = cfg.localSpeechUrls && cfg.localSpeechUrls[speechSlug];
        if (localUrl) {
          reportIntercept({
            endpoint: `speech/${speechSlug}`,
            method,
            bytes: 0,
            keys: ['local_v2_speech'],
            mode: `local-speech -> ${speechSlug}.txt`,
            injectedCount: 1,
          });
          return origFetch(localUrl);
        }
      }
      return origFetch(input, init);
    }

    if (!isBotCatalogUrl(reqUrl)) {
      return origFetch(input, init);
    }

    const reqBodyStr = init && typeof init.body === 'string' ? init.body : '';
    const [resp, cfg] = await Promise.all([
      origFetch(input, init),
      CONFIG ? Promise.resolve(CONFIG) : configReadyPromise,
    ]);

    if (!cfg || !cfg.enabled || !resp.ok) {
      return resp;
    }

    try {
      const rawText = await resp.clone().text();
      const merged = mergeCatalogText(rawText, reqUrl, method, reqBodyStr, cfg);
      if (!merged.modified) return resp;

      const headers = new Headers(resp.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      return new Response(merged.text, {
        status: resp.status,
        statusText: resp.statusText,
        headers,
      });
    } catch (_) {
      return resp;
    }
  };

  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  const origXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origXhrGetRespHeader = XMLHttpRequest.prototype.getResponseHeader;
  const origXhrGetAllRespHeaders = XMLHttpRequest.prototype.getAllResponseHeaders;
  const readyStateDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'readyState');
  const respTextDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
  const respDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response');

  XMLHttpRequest.prototype.open = function (method, url, async, user, password) {
    this._cbaMethod = String(method || 'GET').toUpperCase();
    this._cbaUrl = typeof url === 'string' ? url : String(url || '');
    this._cbaPatched = null;
    this._cbaInlineSpeech = null;
    this._cbaSpeechSlug = null;

    const speechSlug = extractSpeechSlug(this._cbaUrl);
    if (speechSlug && CONFIG && CONFIG.enabled) {
      const inlineSpeech = CONFIG.inlineSpeechMap && CONFIG.inlineSpeechMap[speechSlug];
      if (inlineSpeech) {
        this._cbaInlineSpeech = inlineSpeech;
        this._cbaSpeechSlug = speechSlug;
        this._cbaReadyState = 1;
        Object.defineProperty(this, 'readyState', {
          configurable: true,
          get: () =>
            this._cbaInlineSpeech !== null
              ? this._cbaReadyState
              : readyStateDesc
                ? readyStateDesc.get.call(this)
                : 0,
        });
        return;
      }
      const localUrl = CONFIG.localSpeechUrls && CONFIG.localSpeechUrls[speechSlug];
      if (localUrl) {
        reportIntercept({
          endpoint: `speech/${speechSlug}`,
          method: this._cbaMethod,
          bytes: 0,
          keys: ['local_v2_speech'],
          mode: `local-speech (xhr) -> ${speechSlug}.txt`,
          injectedCount: 1,
        });
        return origXhrOpen.call(this, method, localUrl, async !== false, user, password);
      }
    }

    return origXhrOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.setRequestHeader = function () {
    if (this._cbaInlineSpeech !== null && this._cbaInlineSpeech !== undefined) return;
    return origXhrSetRequestHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.getResponseHeader = function (name) {
    if (this._cbaInlineSpeech !== null && this._cbaInlineSpeech !== undefined) {
      const low = String(name || '').toLowerCase();
      if (low === 'content-type') return 'text/plain; charset=utf-8';
      if (low === 'content-length') return String(this._cbaInlineSpeech.length);
      return null;
    }
    return origXhrGetRespHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.getAllResponseHeaders = function () {
    if (this._cbaInlineSpeech !== null && this._cbaInlineSpeech !== undefined) {
      return `content-type: text/plain; charset=utf-8\r\ncontent-length: ${this._cbaInlineSpeech.length}\r\n`;
    }
    return origXhrGetAllRespHeaders.apply(this, arguments);
  };

  function getPatchedXhrResult(xhr) {
    if (xhr._cbaPatched !== null) return xhr._cbaPatched;
    if (xhr.readyState !== 4 || xhr.status < 200 || xhr.status >= 300) return null;

    let rawText = '';
    if (xhr.responseType === '' || xhr.responseType === 'text') {
      rawText = respTextDesc ? respTextDesc.get.call(xhr) : '';
    } else if (xhr.responseType === 'json') {
      const rawObj = respDesc ? respDesc.get.call(xhr) : null;
      if (rawObj) rawText = JSON.stringify(rawObj);
    } else {
      return null;
    }

    xhr._cbaPatched = mergeCatalogText(
      rawText,
      xhr._cbaUrl,
      xhr._cbaMethod,
      xhr._cbaReqBody || '',
      CONFIG
    );
    return xhr._cbaPatched;
  }

  XMLHttpRequest.prototype.send = function (body) {
    if (this._cbaInlineSpeech !== null && this._cbaInlineSpeech !== undefined) {
      const text = this._cbaInlineSpeech;
      const slug = this._cbaSpeechSlug;
      reportIntercept({
        endpoint: `speech/${slug}`,
        method: this._cbaMethod,
        bytes: text.length,
        keys: ['inline_custom_speech'],
        mode: `inline-speech (xhr) -> ${slug}`,
        injectedCount: 1,
      });

      Promise.resolve().then(() => {
        this._cbaReadyState = 4;
        const resolvedUrl = resolveAbsUrl(this._cbaUrl);
        Object.defineProperty(this, 'status', { configurable: true, get: () => 200 });
        Object.defineProperty(this, 'statusText', { configurable: true, get: () => 'OK' });
        Object.defineProperty(this, 'responseURL', { configurable: true, get: () => resolvedUrl });
        Object.defineProperty(this, 'responseText', { configurable: true, get: () => text });
        Object.defineProperty(this, 'response', {
          configurable: true,
          get: () => {
            if (this.responseType === 'arraybuffer') {
              return new TextEncoder().encode(text).buffer;
            }
            if (this.responseType === 'blob') {
              return new Blob([text], { type: 'text/plain; charset=utf-8' });
            }
            return text;
          },
        });
        this.dispatchEvent(new Event('readystatechange'));
        this.dispatchEvent(new ProgressEvent('load', { loaded: text.length, total: text.length }));
        this.dispatchEvent(new ProgressEvent('loadend', { loaded: text.length, total: text.length }));
      });
      return;
    }

    if (this._cbaMethod !== 'OPTIONS' && isBotCatalogUrl(this._cbaUrl)) {
      this._cbaReqBody = typeof body === 'string' ? body : '';

      if (respTextDesc) {
        Object.defineProperty(this, 'responseText', {
          configurable: true,
          get: () => {
            const patched = getPatchedXhrResult(this);
            if (patched && patched.modified) return patched.text;
            return respTextDesc.get.call(this);
          },
        });
      }
      if (respDesc) {
        Object.defineProperty(this, 'response', {
          configurable: true,
          get: () => {
            const patched = getPatchedXhrResult(this);
            if (patched && patched.modified) {
              return this.responseType === 'json' ? patched.data : patched.text;
            }
            return respDesc.get.call(this);
          },
        });
      }

      if (!CONFIG) {
        const self = this;
        const sendArgs = arguments;
        configReadyPromise.then(() => {
          origXhrSend.apply(self, sendArgs);
        });
        return;
      }
    }
    return origXhrSend.apply(this, arguments);
  };
})();