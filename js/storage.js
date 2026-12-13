// Local-first persistence with debounced writes and a memory fallback.

export const KEYS = Object.freeze({
  states: 'wc:v1:states',
  settings: 'wc:v1:settings',
  daily: 'wc:v1:daily',
});

export const DATA_VERSION = 1;
export const DEFAULT_SETTINGS = Object.freeze({
  newPerDay: 20,
  sessionMinutes: 15,
  excludeStar: false,
  tts: true,
  units: [],
});

export function createMemoryBackend() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

export function createLocalBackend(storage) {
  try {
    if (!storage) return null;
    const probe = '__wc_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

export function createStore({ backend = null, debounceMs = 200, onError = null } = {}) {
  const cache = new Map();
  const pending = new Map();
  let timer = null;
  let failed = false;

  const usable = backend || null;

  function schedule() {
    if (timer) return;
    timer = setTimeout(flush, debounceMs);
  }

  function get(key, fallback = null) {
    if (cache.has(key)) return cache.get(key);
    if (!usable) return fallback;
    try {
      const raw = usable.getItem(key);
      if (raw == null) return fallback;
      const value = JSON.parse(raw);
      cache.set(key, value);
      return value;
    } catch {
      return fallback;
    }
  }

  function set(key, value) {
    cache.set(key, value);
    if (!usable) {
      failed = true;
      return;
    }
    pending.set(key, value);
    schedule();
  }

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!usable) return;
    for (const [key, value] of pending) {
      try {
        usable.setItem(key, JSON.stringify(value));
      } catch (error) {
        failed = true;
        if (onError) onError(error);
      }
    }
    pending.clear();
  }

  return {
    get,
    set,
    flush,
    get available() {
      return Boolean(usable);
    },
    get failed() {
      return failed;
    },
  };
}

export function makeExport({ states, settings, daily }, now = new Date()) {
  return {
    app: 'word-cards',
    version: DATA_VERSION,
    exportedAt: now.toISOString(),
    states: states || {},
    settings: settings || {},
    daily: daily || {},
  };
}

export function parseExport(text) {
  let payload;
  try {
    payload = JSON.parse(String(text));
  } catch {
    throw new Error('不是有效的 JSON 文件');
  }
  if (!payload || typeof payload !== 'object') throw new Error('文件内容为空');
  if (payload.version !== DATA_VERSION) {
    throw new Error(`不支持的备份版本：${payload.version ?? '未知'}`);
  }
  if (!payload.states || typeof payload.states !== 'object') throw new Error('缺少卡片状态');
  if (!payload.settings || typeof payload.settings !== 'object') throw new Error('缺少设置');
  return payload;
}

export function mergeStates(current = {}, incoming = {}) {
  const merged = { ...incoming };
  for (const [id, state] of Object.entries(current)) {
    const other = merged[id];
    if (!other) {
      merged[id] = state;
      continue;
    }
    const a = Number(state.lastReview || 0);
    const b = Number(other.lastReview || 0);
    if (a > b) merged[id] = state;
    else if (a === b && Number(state.reps || 0) > Number(other.reps || 0)) merged[id] = state;
  }
  return merged;
}
