/* Chess.com Bot Archive — Toolbar Popup */
'use strict';

const ext = globalThis.browser || globalThis.chrome;
const storage = globalThis.cbaStorage || {
  get: (keys) => ext.storage.local.get(keys),
  set: (items) => ext.storage.local.set(items),
};

function syncSubToggleState() {
  const bgChk = document.getElementById('chk-backgrounds');
  const pbChk = document.getElementById('chk-pieces-board');
  const pbRow = document.getElementById('row-pieces-board');
  const mainOn = bgChk ? Boolean(bgChk.checked) : true;
  if (pbChk) pbChk.disabled = !mainOn;
  if (pbRow) pbRow.classList.toggle('disabled', !mainOn);
}

async function refresh() {
  try {
    const [status, stored] = await Promise.all([
      ext.runtime.sendMessage({ type: 'GET_STATUS' }),
      storage.get({
        customBots: [],
        archivedBackgroundsEnabled: true,
        archivedPiecesAndBoardEnabled: true,
      }),
    ]);

    const bgChk = document.getElementById('chk-backgrounds');
    if (bgChk) {
      bgChk.checked =
        typeof stored.archivedBackgroundsEnabled === 'boolean'
          ? stored.archivedBackgroundsEnabled
          : true;
    }
    const pbChk = document.getElementById('chk-pieces-board');
    if (pbChk) {
      pbChk.checked =
        typeof stored.archivedPiecesAndBoardEnabled === 'boolean'
          ? stored.archivedPiecesAndBoardEnabled
          : true;
    }
    syncSubToggleState();

    const customBots = Array.isArray(stored.customBots) ? stored.customBots : [];
    const customSpeechCount = customBots.filter(
      (b) => b && (b._hasSpeech || b._inlineSpeech)
    ).length;

    const makerBtn = document.getElementById('btn-bot-maker');
    if (makerBtn) {
      makerBtn.textContent =
        customBots.length > 0
          ? `Custom Bot Maker (${customBots.length})`
          : 'Custom Bot Maker';
    }

    if (!status) return;

    const baseGroups = status.meta.groupCount;
    const baseBots = status.meta.botCount;
    const baseSpeech = status.meta.speechBotCount;
    const baseGroupSet = new Set(
      Array.isArray(status.baseGroupNames)
        ? status.baseGroupNames.map((n) => String(n || '').trim().toLowerCase())
        : []
    );
    const newCustomGroups = new Set();
    for (const bot of customBots) {
      if (!bot || !bot.username) continue;
      const gKey = String(bot._groupName || 'Custom').trim().toLowerCase() || 'custom';
      if (!baseGroupSet.has(gKey)) newCustomGroups.add(gKey);
    }

    document.getElementById('s-groups').textContent =
      typeof baseGroups === 'number' ? baseGroups + newCustomGroups.size : '-';
    document.getElementById('s-bots').textContent =
      typeof baseBots === 'number' ? baseBots + customBots.length : '-';
    document.getElementById('s-speech').textContent =
      typeof baseSpeech === 'number' ? baseSpeech + customSpeechCount : '-';

    document.getElementById('chk-enabled').checked = Boolean(status.settings.enabled);
    document.getElementById('chk-profile-only').checked = Boolean(
      status.settings.includeProfileOnly
    );

    const logEl = document.getElementById('rpc-log');
    if (status.lastIntercepts && status.lastIntercepts.length > 0) {
      logEl.textContent = status.lastIntercepts
        .map(
          (x) =>
            `[${x.time}] ${x.method} ${x.endpoint} (${x.bytes}B)\n  mode: ${x.mode}\n  keys: ${(x.keys || []).join(', ')}`
        )
        .join('\n\n');
    }
  } catch (err) {
    document.getElementById('rpc-log').textContent = 'Error reading status: ' + err.message;
  }
}

document.getElementById('chk-enabled').addEventListener('change', (e) => {
  storage.set({ enabled: e.target.checked });
});

document.getElementById('chk-profile-only').addEventListener('change', (e) => {
  storage.set({ includeProfileOnly: e.target.checked });
});

document.getElementById('chk-backgrounds').addEventListener('change', (e) => {
  syncSubToggleState();
  storage.set({ archivedBackgroundsEnabled: e.target.checked });
});

document.getElementById('chk-pieces-board').addEventListener('change', (e) => {
  storage.set({ archivedPiecesAndBoardEnabled: e.target.checked });
});

document.getElementById('btn-reload').addEventListener('click', async () => {
  const tabs = await ext.tabs.query({ active: true, currentWindow: true });
  if (tabs[0] && tabs[0].url && tabs[0].url.includes('chess.com/play/computer')) {
    await ext.tabs.reload(tabs[0].id, { bypassCache: true });
  } else {
    await ext.tabs.create({ url: 'https://www.chess.com/play/computer' });
  }
  window.close();
});

document.getElementById('btn-bot-maker').addEventListener('click', async () => {
  if (ext.runtime.openOptionsPage) {
    await ext.runtime.openOptionsPage();
  } else {
    await ext.tabs.create({ url: ext.runtime.getURL('options.html') });
  }
  window.close();
});

refresh();