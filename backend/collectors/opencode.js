// Coletor do OpenCode local — extrai métricas de sessões, mensagens, tokens e modelos do SQLite local.
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const OPENCODE_DIR = path.join(os.homedir(), '.local', 'share', 'opencode');
const OPENCODE_DB = path.join(OPENCODE_DIR, 'opencode.db');
const OPENCODE_CONFIG = path.join(os.homedir(), '.config', 'opencode', 'opencode.json');
const GO_USAGE_URL = 'https://opencode.ai/zen/go/v1/usage';
const CACHE_TTL_MS = 15000; // 15s cache para SQLite local
const GO_API_MIN_INTERVAL = 180000; // 180s gate para não bater 429 na API do OpenCode Go
const GO_API_TIMEOUT_MS = 7000;

let cache = { at: 0, data: null };
let goApiCache = { at: 0, lastAttempt: 0, data: null };

// Finds a running OpenCode process from `ps -axo comm=,args=` output. Only the
// executable name counts: matching "opencode" anywhere in the command line also
// caught editors, shells or this very collector's file path.
function findOpencodeProcess(psOutput) {
  for (const line of String(psOutput || '').split('\n')) {
    const tokens = line.trim().split(/\s+/);
    if (!tokens[0]) continue;
    // comm is the executable; under a JS runtime (`node .../bin/opencode`) the
    // script is argv[1].
    const exe = path.basename(tokens[0]);
    const script = /^(node|bun|deno)$/.test(exe) && tokens[2] ? path.basename(tokens[2]) : '';
    if ([exe, script].some((name) => name === 'opencode' || name === '.opencode')) {
      const matchModel = line.match(/--model\s+(\S+)/);
      return { running: true, model: matchModel ? matchModel[1] : null };
    }
  }
  return { running: false, model: null };
}

function checkProcessRunning() {
  try {
    return findOpencodeProcess(execSync('ps -axo comm=,args=', { encoding: 'utf8', timeout: 800 }));
  } catch {
    return { running: false, model: null };
  }
}

function readLocalConfig() {
  try {
    if (fs.existsSync(OPENCODE_CONFIG)) {
      return JSON.parse(fs.readFileSync(OPENCODE_CONFIG, 'utf8'));
    }
  } catch {}
  return null;
}

function querySql(dbPath, sql) {
  const sanitized = sql.replace(/"/g, '\\"');
  return execSync(`sqlite3 "${dbPath}" "${sanitized}"`, { encoding: 'utf8', timeout: 1500 }).trim();
}

function querySqlJson(dbPath, sql) {
  const sanitized = sql.replace(/"/g, '\\"');
  return execSync(`sqlite3 -json "${dbPath}" "${sanitized}"`, { encoding: 'utf8', timeout: 1500 }).trim();
}

function hasV2Tables(dbPath) {
  try {
    const exists = parseInt(
      querySql(dbPath, "SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('session_v2', 'session_message');"),
      10
    );
    if (exists < 2) return false;
    const count = parseInt(querySql(dbPath, 'SELECT count(*) FROM session_v2;'), 10) || 0;
    return count > 0;
  } catch {
    return false;
  }
}

function parseLimitErrorRow(row) {
  if (!row) return null;
  let data;
  try {
    data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
  } catch {
    return null;
  }
  const err = data && data.error;
  if (!err) return null;
  const errTime = Number(row.time_created || (data.time && data.time.created) || 0);
  const retryAfterMs = Number(err.retryAfterMs || 0);
  let limitName = null;
  try {
    if (err.response && err.response.body) {
      const bodyObj = JSON.parse(err.response.body);
      limitName = (bodyObj.metadata && bodyObj.metadata.limitName) || null;
    }
  } catch {}
  return { errTime, retryAfterMs, limitName };
}

function extractQuotas(dbPath, useV2, now) {
  const dayStart = new Date(now).setHours(0, 0, 0, 0);
  const fiveHoursAgo = now - 5 * 3600 * 1000;
  const msgTable = useV2 ? 'session_message' : 'message';
  const typeFilter = useV2 ? "type = 'assistant' AND " : '';
  const modelProviderPath = useV2 ? '$.model.providerID' : '$.providerID';
  const modelIdPath = useV2 ? '$.model.id' : '$.modelID';

  const result = {
    free: { status: 'ok', resetsAt: null, remainingMs: 0, msgsToday: 0, tokensToday: 0 },
    go: { status: 'ok', resetsAt: null, remainingMs: 0, limitName: null, msgs5h: 0, tokens5h: 0 },
  };

  try {
    // 1. Free tier rolling daily counts
    const freeUsageRaw = querySql(dbPath, `
      SELECT
        count(*),
        coalesce(sum(coalesce(json_extract(data, '$.tokens.input'), 0) + coalesce(json_extract(data, '$.tokens.output'), 0)), 0)
      FROM ${msgTable}
      WHERE ${typeFilter} time_created >= ${dayStart}
        AND json_extract(data, '${modelIdPath}') LIKE '%-free'
        AND json_extract(data, '$.error') IS NULL;
    `);
    if (freeUsageRaw) {
      const [m, t] = freeUsageRaw.split('|').map((v) => Number(v) || 0);
      result.free.msgsToday = m;
      result.free.tokensToday = t;
    }
  } catch {}

  try {
    // 2. OpenCode Go 5h rolling counts
    const goUsageRaw = querySql(dbPath, `
      SELECT
        count(*),
        coalesce(sum(coalesce(json_extract(data, '$.tokens.input'), 0) + coalesce(json_extract(data, '$.tokens.output'), 0)), 0)
      FROM ${msgTable}
      WHERE ${typeFilter} time_created >= ${fiveHoursAgo}
        AND json_extract(data, '${modelProviderPath}') = 'opencode-go'
        AND json_extract(data, '$.error') IS NULL;
    `);
    if (goUsageRaw) {
      const [m, t] = goUsageRaw.split('|').map((v) => Number(v) || 0);
      result.go.msgs5h = m;
      result.go.tokens5h = t;
    }
  } catch {}

  try {
    // 3. Latest Free Limit Error
    const freeErrJson = querySqlJson(dbPath, `
      SELECT time_created, data FROM ${msgTable}
      WHERE json_extract(data, '$.error.type') = 'provider.free-limit'
      ORDER BY time_created DESC LIMIT 1;
    `);
    const freeRows = freeErrJson ? JSON.parse(freeErrJson) : [];
    const parsedFree = parseLimitErrorRow(freeRows[0]);
    if (parsedFree && parsedFree.errTime > 0) {
      const newerSuccess = parseInt(querySql(dbPath, `
        SELECT count(*) FROM ${msgTable}
        WHERE ${typeFilter} time_created > ${parsedFree.errTime}
          AND json_extract(data, '${modelIdPath}') LIKE '%-free'
          AND json_extract(data, '$.error') IS NULL;
      `), 10) || 0;

      if (newerSuccess === 0) {
        const fallbackUtcReset = Date.UTC(
          new Date(parsedFree.errTime).getUTCFullYear(),
          new Date(parsedFree.errTime).getUTCMonth(),
          new Date(parsedFree.errTime).getUTCDate() + 1,
          0, 0, 0, 0
        );
        const resetsAtMs = parsedFree.retryAfterMs > 0
          ? parsedFree.errTime + parsedFree.retryAfterMs
          : fallbackUtcReset;
        result.free.resetsAt = new Date(resetsAtMs).toISOString();
        if (now < resetsAtMs) {
          result.free.status = 'limited';
          result.free.remainingMs = resetsAtMs - now;
        } else {
          result.free.status = 'ready';
        }
      }
    }
  } catch {}

  try {
    // 4. Latest OpenCode Go Limit Error
    const goErrJson = querySqlJson(dbPath, `
      SELECT time_created, data FROM ${msgTable}
      WHERE json_extract(data, '$.error.type') = 'provider.go-limit'
      ORDER BY time_created DESC LIMIT 1;
    `);
    const goRows = goErrJson ? JSON.parse(goErrJson) : [];
    const parsedGo = parseLimitErrorRow(goRows[0]);
    if (parsedGo && parsedGo.errTime > 0) {
      const newerSuccess = parseInt(querySql(dbPath, `
        SELECT count(*) FROM ${msgTable}
        WHERE ${typeFilter} time_created > ${parsedGo.errTime}
          AND json_extract(data, '${modelProviderPath}') = 'opencode-go'
          AND json_extract(data, '$.error') IS NULL;
      `), 10) || 0;

      if (newerSuccess === 0) {
        const resetsAtMs = parsedGo.retryAfterMs > 0
          ? parsedGo.errTime + parsedGo.retryAfterMs
          : parsedGo.errTime + 5 * 3600 * 1000;
        result.go.resetsAt = new Date(resetsAtMs).toISOString();
        result.go.limitName = parsedGo.limitName;
        if (now < resetsAtMs) {
          result.go.status = 'limited';
          result.go.remainingMs = resetsAtMs - now;
        } else {
          result.go.status = 'ready';
        }
      }
    }
  } catch {}

  return result;
}

function readOAuthCredential(dbPath) {
  try {
    const raw = querySqlJson(dbPath, "SELECT value FROM credential WHERE integration_id = 'opencode' LIMIT 1;");
    const rows = raw ? JSON.parse(raw) : [];
    if (!rows.length || !rows[0].value) return null;
    const cred = JSON.parse(rows[0].value);
    if (!cred.access || (cred.expires && Date.now() >= Number(cred.expires))) return null;
    return cred;
  } catch {
    return null;
  }
}

async function fetchGoConsoleUsage(dbPath, now) {
  if (goApiCache.data && (now - goApiCache.at < GO_API_MIN_INTERVAL)) {
    return { ...goApiCache.data, source: 'cached' };
  }
  if (now - goApiCache.lastAttempt < GO_API_MIN_INTERVAL) {
    return goApiCache.data ? { ...goApiCache.data, source: 'stale' } : null;
  }
  const cred = readOAuthCredential(dbPath);
  if (!cred) return null;

  goApiCache.lastAttempt = now;
  try {
    const headers = {
      Authorization: `Bearer ${cred.access}`,
      Accept: 'application/json',
    };
    if (cred.metadata && cred.metadata.orgID) {
      headers['x-opencode-workspace'] = cred.metadata.orgID;
    }
    const res = await fetch(GO_USAGE_URL, {
      signal: AbortSignal.timeout(GO_API_TIMEOUT_MS),
      headers,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (!json || !json.usage) return null;
    const data = {
      source: 'live',
      rolling: json.usage.rolling || null,
      weekly: json.usage.weekly || null,
      monthly: json.usage.monthly || null,
    };
    goApiCache = { at: now, lastAttempt: now, data };
    return data;
  } catch {
    return goApiCache.data ? { ...goApiCache.data, source: 'stale' } : null;
  }
}

async function collect(customDbPath) {
  const now = Date.now();
  if (!customDbPath && cache.data && (now - cache.at < CACHE_TTL_MS)) {
    return cache.data;
  }

  const dbPath = customDbPath || OPENCODE_DB;

  if (!fs.existsSync(dbPath)) {
    return {
      tool: 'opencode',
      label: 'OpenCode',
      confidence: 'idle',
      status: 'Inativo',
      model: 'Não instalado',
      totalSessions: 0,
      totalMessages: 0,
      totalTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      totalCost: 0,
      activeSession: null,
      historyPoints: [0, 0, 0, 0, 0, 0, 0],
      topModels: [],
      error: 'Base do OpenCode não encontrada (~/.local/share/opencode/opencode.db)',
    };
  }

  try {
    const procInfo = checkProcessRunning();
    const configData = readLocalConfig();
    const useV2 = hasV2Tables(dbPath);
    const sessTable = useV2 ? 'session_v2' : 'session';
    const msgTable = useV2 ? 'session_message' : 'message';
    const modelIdPath = useV2 ? '$.model.id' : '$.modelID';

    let defaultModel = configData?.model || 'Ollama Local';
    if (procInfo.running && procInfo.model) {
      defaultModel = procInfo.model;
    }

    // 1. Contagens gerais
    let sessCount = 0;
    try {
      sessCount = parseInt(querySql(dbPath, `SELECT count(*) FROM ${sessTable};`), 10) || 0;
    } catch {}

    let msgCount = 0;
    try {
      msgCount = parseInt(querySql(dbPath, `SELECT count(*) FROM ${msgTable};`), 10) || 0;
    } catch {}

    // 2. Tokens & custo
    let inp = 0;
    let out = 0;
    let cacheTokens = 0;
    let cost = 0;

    try {
      const tokensSql = useV2
        ? `SELECT coalesce(sum(tokens_input), 0), coalesce(sum(tokens_output), 0), coalesce(sum(tokens_cache_read), 0), coalesce(sum(cost), 0) FROM session_v2;`
        : `SELECT coalesce(sum(json_extract(data, '$.tokens.input')), 0), coalesce(sum(json_extract(data, '$.tokens.output')), 0), coalesce(sum(json_extract(data, '$.tokens.cache.read')), 0), coalesce(sum(json_extract(data, '$.cost')), 0) FROM message;`;
      const tokensRaw = querySql(dbPath, tokensSql);
      if (tokensRaw) {
        const parts = tokensRaw.split('|').map((v) => Number(v) || 0);
        inp = parts[0] || 0;
        out = parts[1] || 0;
        cacheTokens = parts[2] || 0;
        cost = parts[3] || 0;
      }
    } catch {}

    // 3. Última sessão
    let latestSessTitle = null;
    try {
      latestSessTitle = querySql(dbPath, `SELECT title FROM ${sessTable} ORDER BY time_updated DESC LIMIT 1;`) || null;
    } catch {}

    // 4. Histórico 7 dias (mensagens criadas por dia)
    const historyPoints = [0, 0, 0, 0, 0, 0, 0];
    const todayStart = new Date(now).setHours(0, 0, 0, 0);
    const dayMs = 24 * 3600 * 1000;

    for (let idx = 0; idx < 7; idx++) {
      const dayStart = todayStart - (6 - idx) * dayMs;
      const dayEnd = dayStart + dayMs;
      try {
        const dayRes = querySql(dbPath, `SELECT count(*) FROM ${msgTable} WHERE time_created >= ${dayStart} AND time_created < ${dayEnd};`);
        historyPoints[idx] = parseInt(dayRes || '0', 10) || 0;
      } catch {}
    }

    // 5. Modelos mais usados
    const topModels = [];
    try {
      const modelsRaw = querySql(dbPath, `
        SELECT json_extract(data, '${modelIdPath}') as m, count(*) as cnt 
        FROM ${msgTable} 
        WHERE json_extract(data, '${modelIdPath}') IS NOT NULL 
        GROUP BY m 
        ORDER BY cnt DESC 
        LIMIT 3;
      `);
      if (modelsRaw) {
        for (const line of modelsRaw.split('\n').filter(Boolean)) {
          const [mName, cnt] = line.split('|');
          if (mName) {
            topModels.push({ name: mName, count: parseInt(cnt || '0', 10) });
          }
        }
      }
    } catch {}

    // 6. Status e reset de cotas (Free Tier & OpenCode Go)
    const quotas = extractQuotas(dbPath, useV2, now);
    if (!customDbPath) {
      const goConsole = await fetchGoConsoleUsage(dbPath, now);
      if (goConsole) {
        quotas.go.windows = {
          rolling: goConsole.rolling,
          weekly: goConsole.weekly,
          monthly: goConsole.monthly,
        };
        quotas.go.source = goConsole.source;
        const limitedEntry = ['rolling', 'weekly', 'monthly']
          .map((k) => ({ key: k, w: goConsole[k] }))
          .find(({ w }) => w && (w.status === 'rate-limited' || Number(w.percent) >= 100));
        if (limitedEntry) {
          quotas.go.status = 'limited';
          quotas.go.limitName = limitedEntry.key;
          if (limitedEntry.w.resetsAt) {
            quotas.go.resetsAt = limitedEntry.w.resetsAt;
            const rMs = new Date(limitedEntry.w.resetsAt).getTime();
            if (!Number.isNaN(rMs)) {
              quotas.go.remainingMs = Math.max(0, rMs - now);
            }
          }
        } else {
          quotas.go.status = 'ok';
          quotas.go.remainingMs = 0;
        }
      }
    }
    const isLimited = quotas.free.status === 'limited' || quotas.go.status === 'limited';

    const totalTokens = inp + out + cacheTokens;
    const status = procInfo.running ? 'Ativo' : (isLimited ? 'Limite' : 'Ocioso');

    const result = {
      tool: 'opencode',
      label: 'OpenCode',
      confidence: 'live',
      status,
      model: defaultModel,
      totalSessions: sessCount,
      totalMessages: msgCount,
      totalTokens,
      inputTokens: inp,
      outputTokens: out,
      cacheReadTokens: cacheTokens,
      totalCost: cost,
      activeSession: latestSessTitle,
      historyPoints,
      topModels,
      quotas,
    };

    if (!customDbPath) {
      cache = { at: now, data: result };
    }
    return result;
  } catch (error) {
    return {
      tool: 'opencode',
      label: 'OpenCode',
      confidence: 'error',
      status: 'Erro',
      model: 'Desconhecido',
      totalSessions: 0,
      totalMessages: 0,
      totalTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      totalCost: 0,
      activeSession: null,
      historyPoints: [0, 0, 0, 0, 0, 0, 0],
      topModels: [],
      error: String(error.message || error),
    };
  }
}

module.exports = {
  findOpencodeProcess,
  collect,
  querySql,
  OPENCODE_DB,
  OPENCODE_CONFIG,
};
