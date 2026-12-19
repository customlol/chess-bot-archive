'use strict';

(() => {
  if (globalThis.cbaStorage && globalThis.cbaProgress) return;

  const FALLBACK_PREFIX = 'cba_store_';
  const memoryStore = new Map();
  const fallbackListeners = new Set();

  function hasFirefoxStorage() {
    return (
      typeof globalThis.browser !== 'undefined' &&
      globalThis.browser &&
      globalThis.browser.storage &&
      globalThis.browser.storage.local &&
      typeof globalThis.browser.storage.local.get === 'function'
    );
  }

  function hasChromeStorage() {
    return (
      typeof globalThis.chrome !== 'undefined' &&
      globalThis.chrome &&
      globalThis.chrome.storage &&
      globalThis.chrome.storage.local &&
      typeof globalThis.chrome.storage.local.get === 'function'
    );
  }

  function readFallbackKey(key) {
    try {
      const raw = globalThis.localStorage && globalThis.localStorage.getItem(FALLBACK_PREFIX + key);
      if (raw !== null && raw !== undefined) {
        return { found: true, value: JSON.parse(raw) };
      }
    } catch (_) {}
    if (memoryStore.has(key)) {
      return { found: true, value: memoryStore.get(key) };
    }
    return { found: false, value: undefined };
  }

  function writeFallbackKey(key, value) {
    memoryStore.set(key, value);
    try {
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(FALLBACK_PREFIX + key, JSON.stringify(value));
      }
    } catch (_) {}
  }

  function fallbackGet(keys) {
    const out = {};
    if (keys === null || keys === undefined) {
      for (const [k, v] of memoryStore.entries()) out[k] = v;
      try {
        if (globalThis.localStorage) {
          for (let i = 0; i < globalThis.localStorage.length; i++) {
            const k = globalThis.localStorage.key(i);
            if (!k || !k.startsWith(FALLBACK_PREFIX)) continue;
            const realKey = k.slice(FALLBACK_PREFIX.length);
            const raw = globalThis.localStorage.getItem(k);
            try {
              out[realKey] = JSON.parse(raw);
            } catch (_) {}
          }
        }
      } catch (_) {}
      return out;
    }

    if (typeof keys === 'string') {
      const hit = readFallbackKey(keys);
      if (hit.found) out[keys] = hit.value;
      return out;
    }

    if (Array.isArray(keys)) {
      for (const k of keys) {
        const hit = readFallbackKey(String(k));
        if (hit.found) out[k] = hit.value;
      }
      return out;
    }

    if (typeof keys === 'object') {
      for (const [k, defVal] of Object.entries(keys)) {
        const hit = readFallbackKey(k);
        out[k] = hit.found ? hit.value : defVal;
      }
    }
    return out;
  }

  function fallbackSet(items) {
    if (!items || typeof items !== 'object') return;
    const changes = {};
    for (const [k, newValue] of Object.entries(items)) {
      const prev = readFallbackKey(k);
      writeFallbackKey(k, newValue);
      changes[k] = { oldValue: prev.found ? prev.value : undefined, newValue };
    }
    for (const fn of fallbackListeners) {
      try {
        fn(changes, 'local');
      } catch (_) {}
    }
  }

  async function storageGet(keys) {
    if (hasFirefoxStorage()) {
      try {
        return (await globalThis.browser.storage.local.get(keys)) || {};
      } catch (_) {}
    }
    if (hasChromeStorage()) {
      try {
        return await new Promise((resolve, reject) => {
          globalThis.chrome.storage.local.get(keys, (res) => {
            const err = globalThis.chrome.runtime && globalThis.chrome.runtime.lastError;
            if (err) reject(err);
            else resolve(res || {});
          });
        });
      } catch (_) {}
    }
    return fallbackGet(keys);
  }

  async function storageSet(items) {
    if (!items || typeof items !== 'object') return;
    if (hasFirefoxStorage()) {
      try {
        await globalThis.browser.storage.local.set(items);
        return;
      } catch (_) {}
    }
    if (hasChromeStorage()) {
      try {
        await new Promise((resolve, reject) => {
          globalThis.chrome.storage.local.set(items, () => {
            const err = globalThis.chrome.runtime && globalThis.chrome.runtime.lastError;
            if (err) reject(err);
            else resolve();
          });
        });
        return;
      } catch (_) {}
    }
    fallbackSet(items);
  }

  function storageOnChanged(listener) {
    if (typeof listener !== 'function') return;
    const ext = globalThis.browser || globalThis.chrome;
    if (ext && ext.storage && ext.storage.onChanged && typeof ext.storage.onChanged.addListener === 'function') {
      ext.storage.onChanged.addListener((changes, area) => {
        if (area === 'local') listener(changes, area);
      });
    }
    fallbackListeners.add(listener);
  }

  const TIER_LABELS = {
    0: 'Beaten',
    1: 'Assisted',
    2: 'Friendly',
    3: 'Challenge',
  };

  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function sanitizeUsernameKey(raw) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean || clean.length > 100 || FORBIDDEN_KEYS.has(clean)) return '';
    return clean;
  }

  function sanitizeIsoDate(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 64) return '';
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toISOString();
  }

  function clampTier(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    return Math.min(3, Math.max(0, Math.round(n)));
  }

  function sanitizeBeatenEntry(raw) {
    if (raw === true) {
      return { beaten: true, beatDate: '', bestTier: 0, wins: 1 };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.beaten === false) return null;

    const beatDate = sanitizeIsoDate(raw.beatDate || raw.firstBeatDate || raw.date || '');
    const lastBeatDate = sanitizeIsoDate(raw.lastBeatDate || '') || beatDate;
    const bestTier = clampTier(raw.bestTier !== undefined ? raw.bestTier : raw.tier);
    const rawWins = Number(raw.wins);
    const wins = Number.isFinite(rawWins) && rawWins >= 1 ? Math.min(999999, Math.round(rawWins)) : 1;

    const out = {
      beaten: true,
      beatDate,
      bestTier,
      wins,
    };
    if (lastBeatDate && lastBeatDate !== beatDate) {
      out.lastBeatDate = lastBeatDate;
    }
    return out;
  }

  function normalizeBeatenMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;

    let source = raw;
    if (!Array.isArray(raw) && raw.beatenBots && typeof raw.beatenBots === 'object') {
      source = raw.beatenBots;
    }

    if (Array.isArray(source)) {
      for (const item of source) {
        if (typeof item === 'string') {
          const k = sanitizeUsernameKey(item);
          if (k) out[k] = { beaten: true, beatDate: '', bestTier: 0, wins: 1 };
        } else if (item && typeof item === 'object' && item.username) {
          const k = sanitizeUsernameKey(item.username);
          const entry = sanitizeBeatenEntry(item);
          if (k && entry) out[k] = entry;
        }
      }
      return out;
    }

    for (const [rawKey, rawVal] of Object.entries(source)) {
      const key = sanitizeUsernameKey(rawKey);
      if (!key) continue;
      const entry = sanitizeBeatenEntry(rawVal);
      if (entry) out[key] = entry;
    }
    return out;
  }

  function pickEarlierDate(a, b) {
    if (!a) return b || '';
    if (!b) return a || '';
    return Date.parse(a) <= Date.parse(b) ? a : b;
  }

  function pickLaterDate(a, b) {
    if (!a) return b || '';
    if (!b) return a || '';
    return Date.parse(a) >= Date.parse(b) ? a : b;
  }

  function mergeBeatenMaps(existingRaw, incomingRaw) {
    const base = normalizeBeatenMap(existingRaw);
    const inc = normalizeBeatenMap(incomingRaw);
    const merged = Object.assign({}, base);

    for (const [key, incEntry] of Object.entries(inc)) {
      const prev = merged[key];
      if (!prev) {
        merged[key] = incEntry;
      } else {
        const beatDate = pickEarlierDate(prev.beatDate, incEntry.beatDate);
        const lastBeatDate = pickLaterDate(
          prev.lastBeatDate || prev.beatDate,
          incEntry.lastBeatDate || incEntry.beatDate
        );
        const entry = {
          beaten: true,
          beatDate,
          bestTier: Math.max(prev.bestTier || 0, incEntry.bestTier || 0),
          wins: Math.max(prev.wins || 1, incEntry.wins || 1),
        };
        if (lastBeatDate && lastBeatDate !== beatDate) {
          entry.lastBeatDate = lastBeatDate;
        }
        merged[key] = entry;
      }
    }
    return merged;
  }

  function recordWin(existingRaw, username, tier = 0) {
    const key = sanitizeUsernameKey(username);
    if (!key) return { changed: false, map: normalizeBeatenMap(existingRaw), entry: null };

    const map = normalizeBeatenMap(existingRaw);
    const nowIso = new Date().toISOString();
    const prev = map[key];
    const nextTier = clampTier(tier);

    let entry;
    if (!prev) {
      entry = {
        beaten: true,
        beatDate: nowIso,
        bestTier: nextTier,
        wins: 1,
      };
    } else {
      entry = {
        beaten: true,
        beatDate: prev.beatDate || nowIso,
        bestTier: Math.max(prev.bestTier || 0, nextTier),
        wins: (prev.wins || 1) + 1,
        lastBeatDate: nowIso,
      };
    }

    map[key] = entry;
    return { changed: true, map, entry, key };
  }

  function formatBeatTooltip(entry) {
    if (!entry || !entry.beaten) return '';
    const parts = [];
    const tierLabel = TIER_LABELS[clampTier(entry.bestTier)] || 'Beaten';
    parts.push(entry.bestTier > 0 ? `Beaten (${tierLabel})` : 'Beaten');
    if (entry.wins > 1) {
      parts.push(`${entry.wins} wins`);
    }
    if (entry.beatDate) {
      try {
        const d = new Date(entry.beatDate);
        if (Number.isFinite(d.getTime())) {
          parts.push(
            d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
          );
        }
      } catch (_) {}
    }
    return parts.join(' \u2022 ');
  }

  globalThis.cbaStorage = {
    get: storageGet,
    set: storageSet,
    onChanged: storageOnChanged,
  };

  globalThis.cbaProgress = {
    TIER_LABELS,
    sanitizeUsernameKey,
    sanitizeBeatenEntry,
    normalizeBeatenMap,
    mergeBeatenMaps,
    recordWin,
    formatBeatTooltip,
  };
})();
