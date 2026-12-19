'use strict';

(() => {
  if (window.__cbaSaveGuardInstalled) return;
  window.__cbaSaveGuardInstalled = true;

  const TARGET_PATH = '/computer/callback/save-finished-game';

  let GUARD_STATE = {
    enabled: true,
    ready: false,
    activeBot: null,
    archivedUsernames: new Set(),
    archivedNames: new Set(),
    archivedIds: new Set(),
    archivedUserIds: new Set(),
    nativeLiveUsernames: new Set(),
    inlineSpeechMap: {},
  };

  let resolveGuardReady = null;
  const guardReadyPromise = new Promise((resolve) => {
    resolveGuardReady = resolve;
    setTimeout(() => resolve(GUARD_STATE), 4000);
  });

  function generateUuid() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch (_) {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function makeSyntheticSaveBody() {
    return JSON.stringify({
      id: 0,
      uuid: generateUuid(),
    });
  }

  function reportBlockedSave(method, matchedInfo) {
    try {
      window.postMessage(
        {
          __cba: true,
          type: 'CBA_RECORD_INTERCEPT',
          payload: {
            endpoint: 'callback/save-finished-game',
            method: method || 'POST',
            bytes: 0,
            keys: ['id', 'uuid'],
            mode: `blocked-save (${matchedInfo || 'archived/custom bot'})`,
            injectedCount: 1,
          },
        },
        window.location.origin
      );
    } catch (_) {}
  }

  function reportInlineSpeechServed(slug, method, bytes) {
    try {
      window.postMessage(
        {
          __cba: true,
          type: 'CBA_RECORD_INTERCEPT',
          payload: {
            endpoint: `speech/${slug}`,
            method: method || 'GET',
            bytes: bytes || 0,
            keys: ['inline_custom_speech'],
            mode: `inline-speech -> ${slug}`,
            injectedCount: 1,
          },
        },
        window.location.origin
      );
    } catch (_) {}
  }

  function applyGuardState(payload) {
    if (!payload || typeof payload !== 'object') return;
    GUARD_STATE = {
      enabled: payload.enabled !== false,
      ready: true,
      activeBot: payload.activeBot || null,
      archivedUsernames: new Set(Array.isArray(payload.archivedUsernames) ? payload.archivedUsernames : []),
      archivedNames: new Set(Array.isArray(payload.archivedNames) ? payload.archivedNames : []),
      archivedIds: new Set(Array.isArray(payload.archivedIds) ? payload.archivedIds : []),
      archivedUserIds: new Set(Array.isArray(payload.archivedUserIds) ? payload.archivedUserIds : []),
      nativeLiveUsernames: new Set(
        Array.isArray(payload.nativeLiveUsernames) ? payload.nativeLiveUsernames : []
      ),
      inlineSpeechMap:
        payload.inlineSpeechMap && typeof payload.inlineSpeechMap === 'object'
          ? payload.inlineSpeechMap
          : {},
    };
    if (resolveGuardReady) {
      const fn = resolveGuardReady;
      resolveGuardReady = null;
      fn(GUARD_STATE);
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.__cba !== true) return;
    if (event.data.type === 'CBA_GUARD_STATE' && event.data.payload) {
      applyGuardState(event.data.payload);
    }
  });

  try {
    window.postMessage({ __cba: true, type: 'CBA_GUARD_REQUEST_STATE' }, window.location.origin);
  } catch (_) {}

  function resolveAbsUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      return new URL(rawUrl, window.location.href).href;
    } catch (_) {
      return rawUrl;
    }
  }

  function isSaveFinishedGameUrl(rawUrl) {
    const abs = resolveAbsUrl(rawUrl);
    if (!abs) return false;
    try {
      const u = new URL(abs);
      return u.pathname.toLowerCase().includes(TARGET_PATH);
    } catch (_) {
      return abs.toLowerCase().includes(TARGET_PATH);
    }
  }

  function extractSpeechSlug(rawUrl) {
    const abs = resolveAbsUrl(rawUrl);
    if (!abs) return null;
    const m = abs.match(
      /https?:\/\/speech-assets\.chess\.com\/(?:encrypted|v2)\/([^/?#]+)(?:\/|$)/i
    );
    if (!m) return null;
    let slug = m[1];
    try {
      slug = decodeURIComponent(slug);
    } catch (_) {}
    return slug.replace(/\.(txt|json)$/i, '').toLowerCase();
  }

  function collectPayloadTokens(obj, depth, tokens, pgnStrings) {
    if (!obj || depth > 4) return;
    if (typeof obj === 'string') {
      const s = obj.trim();
      if (!s) return;
      if (s.includes('[White "') || s.includes('[Black "')) {
        pgnStrings.push(s);
      } else if (s.length <= 120) {
        tokens.push(s.toLowerCase());
      }
      return;
    }
    if (typeof obj === 'number' && Number.isFinite(obj) && obj > 0) {
      tokens.push(String(Math.round(obj)));
      return;
    }
    if (Array.isArray(obj)) {
      for (let i = 0; i < Math.min(obj.length, 30); i++) {
        collectPayloadTokens(obj[i], depth + 1, tokens, pgnStrings);
      }
      return;
    }
    if (typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        const keyLow = k.toLowerCase();
        if (keyLow === 'pgn' && typeof v === 'string') {
          pgnStrings.push(v);
        } else if (
          typeof v === 'object' ||
          /bot|opp|user|name|player|white|black|person|id|uuid|slug/.test(keyLow)
        ) {
          collectPayloadTokens(v, depth + 1, tokens, pgnStrings);
        }
      }
    }
  }

  function extractPgnPlayers(pgnStrings) {
    const out = [];
    for (const pgn of pgnStrings) {
      const re = /\[(White|Black)\s+"([^"]+)"\]/gi;
      let m;
      while ((m = re.exec(pgn)) !== null) {
        const val = (m[2] || '').trim().toLowerCase();
        if (val) out.push(val);
      }
    }
    return out;
  }

  function parseRequestBodyTokens(rawBody) {
    const tokens = [];
    const pgnStrings = [];
    if (!rawBody) return { tokens, pgnPlayers: [] };

    try {
      if (typeof rawBody === 'string') {
        const trimmed = rawBody.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            collectPayloadTokens(JSON.parse(trimmed), 0, tokens, pgnStrings);
          } catch (_) {
            if (trimmed.includes('[White "') || trimmed.includes('[Black "')) {
              pgnStrings.push(trimmed);
            }
          }
        } else if (trimmed.includes('=')) {
          const params = new URLSearchParams(trimmed);
          for (const [k, v] of params.entries()) {
            collectPayloadTokens({ [k]: v }, 0, tokens, pgnStrings);
          }
        }
      } else if (typeof URLSearchParams !== 'undefined' && rawBody instanceof URLSearchParams) {
        for (const [k, v] of rawBody.entries()) {
          collectPayloadTokens({ [k]: v }, 0, tokens, pgnStrings);
        }
      } else if (typeof FormData !== 'undefined' && rawBody instanceof FormData) {
        for (const [k, v] of rawBody.entries()) {
          if (typeof v === 'string') {
            collectPayloadTokens({ [k]: v }, 0, tokens, pgnStrings);
          }
        }
      } else if (rawBody instanceof ArrayBuffer || ArrayBuffer.isView(rawBody)) {
        const bytes =
          rawBody instanceof ArrayBuffer
            ? new Uint8Array(rawBody)
            : new Uint8Array(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
        const text = new TextDecoder('utf-8').decode(bytes);
        return parseRequestBodyTokens(text);
      }
    } catch (_) {}

    return { tokens, pgnPlayers: extractPgnPlayers(pgnStrings) };
  }

  function shouldBlockSaveRequest(rawBody) {
    if (!GUARD_STATE.enabled) {
      return { block: false, reason: 'disabled' };
    }

    const { tokens, pgnPlayers } = parseRequestBodyTokens(rawBody);
    const allCandidates = [...tokens, ...pgnPlayers];

    let matchedArchived = '';
    let matchedNativeLive = '';

    for (const cand of allCandidates) {
      if (!cand) continue;
      if (
        GUARD_STATE.archivedUsernames.has(cand) ||
        GUARD_STATE.archivedIds.has(cand) ||
        GUARD_STATE.archivedUserIds.has(cand)
      ) {
        matchedArchived = cand;
        break;
      }
      if (!matchedNativeLive && GUARD_STATE.nativeLiveUsernames.has(cand)) {
        matchedNativeLive = cand;
      }
    }

    if (!matchedArchived) {
      for (const p of pgnPlayers) {
        if (GUARD_STATE.archivedNames.has(p)) {
          matchedArchived = p;
          break;
        }
      }
    }

    // Explicit payload match for archived/custom bot -> always block
    if (matchedArchived) {
      return { block: true, reason: `payload:${matchedArchived}` };
    }

    // Explicit payload match for a native Live bot -> never block
    if (matchedNativeLive) {
      return { block: false, reason: `live:${matchedNativeLive}` };
    }

    // Fallback to live tracked active opponent state from content.js
    if (GUARD_STATE.activeBot && GUARD_STATE.activeBot.isArchivedOrCustom === true) {
      return {
        block: true,
        reason: `active:${GUARD_STATE.activeBot.username || GUARD_STATE.activeBot.name || 'bot'}`,
      };
    }

    return { block: false, reason: 'not-archived' };
  }

  // 1. Intercept window.fetch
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

    if (method !== 'OPTIONS') {
      const speechSlug = extractSpeechSlug(reqUrl);
      if (speechSlug) {
        const state = GUARD_STATE.ready ? GUARD_STATE : await guardReadyPromise;
        if (state && state.enabled && state.inlineSpeechMap && state.inlineSpeechMap[speechSlug]) {
          const text = state.inlineSpeechMap[speechSlug];
          reportInlineSpeechServed(speechSlug, method, text.length);
          return new Response(text, {
            status: 200,
            statusText: 'OK',
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
            },
          });
        }
      }
    }

    if (method === 'POST' && isSaveFinishedGameUrl(reqUrl)) {
      let rawBody = init && init.body !== undefined ? init.body : null;
      if (rawBody === null && input && typeof Request !== 'undefined' && input instanceof Request) {
        try {
          rawBody = await input.clone().text();
        } catch (_) {}
      } else if (typeof Blob !== 'undefined' && rawBody instanceof Blob) {
        try {
          rawBody = await rawBody.text();
        } catch (_) {}
      }

      const decision = shouldBlockSaveRequest(rawBody);
      if (decision.block) {
        const bodyText = makeSyntheticSaveBody();
        reportBlockedSave(method, decision.reason);
        return new Response(bodyText, {
          status: 200,
          statusText: 'OK',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
          },
        });
      }
    }

    return origFetch(input, init);
  };

  // 2. Intercept XMLHttpRequest
  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  const origXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origXhrGetRespHeader = XMLHttpRequest.prototype.getResponseHeader;
  const origXhrGetAllRespHeaders = XMLHttpRequest.prototype.getAllResponseHeaders;

  XMLHttpRequest.prototype.open = function (method, url) {
    this._cbaSaveGuardMethod = String(method || 'GET').toUpperCase();
    this._cbaSaveGuardUrl = typeof url === 'string' ? url : String(url || '');
    this._cbaSaveGuardBlocked = false;
    return origXhrOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.setRequestHeader = function () {
    if (this._cbaSaveGuardBlocked) return;
    return origXhrSetRequestHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.getResponseHeader = function (name) {
    if (this._cbaSaveGuardBlocked) {
      const low = String(name || '').toLowerCase();
      if (low === 'content-type') return this._cbaSaveGuardContentType || 'application/json; charset=utf-8';
      if (low === 'content-length') return String((this._cbaSaveGuardBody || '').length);
      return null;
    }
    return origXhrGetRespHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.getAllResponseHeaders = function () {
    if (this._cbaSaveGuardBlocked) {
      const ct = this._cbaSaveGuardContentType || 'application/json; charset=utf-8';
      return `content-type: ${ct}\r\ncontent-length: ${(this._cbaSaveGuardBody || '').length}\r\n`;
    }
    return origXhrGetAllRespHeaders.apply(this, arguments);
  };

  function fulfillSyntheticXhr(xhr, bodyText, contentType, resolvedUrl) {
    const isJson = contentType.includes('application/json');
    let bodyObj = null;
    if (isJson) {
      try {
        bodyObj = JSON.parse(bodyText);
      } catch (_) {}
    }

    xhr._cbaSaveGuardBlocked = true;
    xhr._cbaSaveGuardBody = bodyText;
    xhr._cbaSaveGuardContentType = contentType;
    xhr._cbaSaveGuardReadyState = 1;

    Object.defineProperty(xhr, 'readyState', {
      configurable: true,
      get: () => xhr._cbaSaveGuardReadyState,
    });
    Object.defineProperty(xhr, 'status', { configurable: true, get: () => 200 });
    Object.defineProperty(xhr, 'statusText', { configurable: true, get: () => 'OK' });
    Object.defineProperty(xhr, 'responseURL', { configurable: true, get: () => resolvedUrl });
    Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => bodyText });
    Object.defineProperty(xhr, 'response', {
      configurable: true,
      get: () => {
        if (xhr.responseType === 'json' && isJson) return bodyObj;
        if (xhr.responseType === 'arraybuffer') {
          return new TextEncoder().encode(bodyText).buffer;
        }
        if (xhr.responseType === 'blob') {
          return new Blob([bodyText], { type: contentType });
        }
        return bodyText;
      },
    });

    Promise.resolve().then(() => {
      xhr._cbaSaveGuardReadyState = 4;
      xhr.dispatchEvent(new Event('readystatechange'));
      xhr.dispatchEvent(
        new ProgressEvent('load', { loaded: bodyText.length, total: bodyText.length })
      );
      xhr.dispatchEvent(
        new ProgressEvent('loadend', { loaded: bodyText.length, total: bodyText.length })
      );
    });
  }

  XMLHttpRequest.prototype.send = function (body) {
    if (this._cbaSaveGuardMethod !== 'OPTIONS') {
      const speechSlug = extractSpeechSlug(this._cbaSaveGuardUrl);
      if (speechSlug) {
        const serveIfMatched = (state) => {
          const text =
            state && state.enabled && state.inlineSpeechMap && state.inlineSpeechMap[speechSlug];
          if (text) {
            reportInlineSpeechServed(speechSlug, `${this._cbaSaveGuardMethod} (xhr)`, text.length);
            fulfillSyntheticXhr(
              this,
              text,
              'text/plain; charset=utf-8',
              resolveAbsUrl(this._cbaSaveGuardUrl)
            );
            return true;
          }
          return false;
        };

        if (GUARD_STATE.ready) {
          if (serveIfMatched(GUARD_STATE)) return;
        } else {
          const self = this;
          const sendArgs = arguments;
          guardReadyPromise.then((state) => {
            if (!serveIfMatched(state)) {
              origXhrSend.apply(self, sendArgs);
            }
          });
          return;
        }
      }
    }

    if (this._cbaSaveGuardMethod === 'POST' && isSaveFinishedGameUrl(this._cbaSaveGuardUrl)) {
      const decision = shouldBlockSaveRequest(body);
      if (decision.block) {
        const bodyText = makeSyntheticSaveBody();
        reportBlockedSave(this._cbaSaveGuardMethod, decision.reason);
        fulfillSyntheticXhr(
          this,
          bodyText,
          'application/json; charset=utf-8',
          resolveAbsUrl(this._cbaSaveGuardUrl)
        );
        return;
      }
    }

    return origXhrSend.apply(this, arguments);
  };
})();
