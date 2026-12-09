const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const opencode = require('../backend/collectors/opencode');

test('opencode collector handles missing database gracefully', async () => {
  const data = await opencode.collect('/tmp/nonexistent-opencode-' + Date.now() + '.db');
  assert.equal(data.tool, 'opencode');
  assert.equal(data.label, 'OpenCode');
  assert.equal(data.confidence, 'idle');
  assert.equal(data.status, 'Inativo');
  assert.equal(data.totalSessions, 0);
  assert.equal(data.totalMessages, 0);
  assert.equal(data.totalTokens, 0);
  assert.ok(data.error);
});

test('opencode collector returns valid payload when database exists', async () => {
  const data = await opencode.collect();
  assert.equal(data.tool, 'opencode');
  assert.equal(data.label, 'OpenCode');
  assert.ok(['live', 'idle'].includes(data.confidence));
  assert.equal(typeof data.totalSessions, 'number');
  assert.equal(typeof data.totalMessages, 'number');
  assert.equal(typeof data.totalTokens, 'number');
  assert.equal(typeof data.inputTokens, 'number');
  assert.equal(typeof data.outputTokens, 'number');
  assert.equal(typeof data.cacheReadTokens, 'number');
  assert.ok(Array.isArray(data.historyPoints));
  assert.equal(data.historyPoints.length, 7);
  assert.ok(Array.isArray(data.topModels));
});

test('findOpencodeProcess only matches the OpenCode executable, not paths in other commands', () => {
  const { findOpencodeProcess } = require('../backend/collectors/opencode');
  // Shells, editors or this repo's collector file mention "opencode" but are not it.
  const unrelated = [
    '/bin/zsh /bin/zsh -c grep opencode backend/collectors/opencode.js',
    'cat cat /Users/me/.local/share/opencode/opencode',
    '/Applications/Code.app/Contents/MacOS/Electron /Applications/Code.app/Contents/MacOS/Electron --file opencode.json',
  ].join('\n');
  assert.deepEqual(findOpencodeProcess(unrelated), { running: false, model: null });

  assert.deepEqual(
    findOpencodeProcess('/opt/homebrew/bin/opencode /opt/homebrew/bin/opencode --model ollama/qwen3'),
    { running: true, model: 'ollama/qwen3' },
  );
  assert.equal(findOpencodeProcess('node node /usr/local/lib/node_modules/opencode-ai/bin/opencode').running, true);
  assert.equal(findOpencodeProcess('').running, false);
});

test('opencode collector reads v2 tables and detects active Free and Go cooldowns', async () => {
  const tmpDb = path.join(os.tmpdir(), `opencode-v2-test-${Date.now()}.db`);
  const now = Date.now();
  const freeErrTime = now - 60000;
  const goErrTime = now - 30000;
  const expiredErrTime = now - 7200000;

  try {
    const freePayload = JSON.stringify({
      model: { id: 'glm-5.3-flash-free', providerID: 'opencode' },
      error: { type: 'provider.free-limit', status: 429, retryAfterMs: 3600000 },
    }).replace(/'/g, "''");

    const goPayload = JSON.stringify({
      model: { id: 'deepseek-v4.1-flash', providerID: 'opencode-go' },
      error: {
        type: 'provider.go-limit',
        status: 429,
        retryAfterMs: 7200000,
        response: { body: JSON.stringify({ metadata: { limitName: '5 hour' } }) },
      },
    }).replace(/'/g, "''");

    const okGoPayload = JSON.stringify({
      model: { id: 'gemini-4-argon', providerID: 'opencode-go' },
      tokens: { input: 1000, output: 500 },
    }).replace(/'/g, "''");

    const sql = `
      CREATE TABLE session_v2 (
        id TEXT PRIMARY KEY, title TEXT, tokens_input INTEGER, tokens_output INTEGER,
        tokens_cache_read INTEGER, cost REAL, time_updated INTEGER
      );
      CREATE TABLE session_message (
        id TEXT PRIMARY KEY, session_id TEXT, type TEXT, seq INTEGER,
        time_created INTEGER, time_updated INTEGER, data TEXT
      );
      INSERT INTO session_v2 VALUES ('s1', 'Sessao Teste V2', 1200, 300, 500, 0.05, ${now});
      INSERT INTO session_message VALUES ('m1', 's1', 'assistant', 1, ${expiredErrTime}, ${expiredErrTime}, '${okGoPayload}');
      INSERT INTO session_message VALUES ('m2', 's1', 'assistant', 2, ${freeErrTime}, ${freeErrTime}, '${freePayload}');
      INSERT INTO session_message VALUES ('m3', 's1', 'assistant', 3, ${goErrTime}, ${goErrTime}, '${goPayload}');
    `;
    execSync(`sqlite3 "${tmpDb}"`, { input: sql });

    const data = await opencode.collect(tmpDb);
    assert.equal(data.totalSessions, 1);
    assert.equal(data.totalMessages, 3);
    assert.equal(data.totalTokens, 2000);
    assert.equal(data.cacheReadTokens, 500);
    assert.equal(data.activeSession, 'Sessao Teste V2');
    assert.equal(data.historyPoints[6], 3);
    assert.equal(data.quotas.free.status, 'limited');
    assert.ok(data.quotas.free.remainingMs > 3000000);
    assert.equal(data.quotas.go.status, 'limited');
    assert.equal(data.quotas.go.limitName, '5 hour');
    assert.equal(data.quotas.go.msgs5h, 1);
    assert.equal(data.quotas.go.tokens5h, 1500);
  } finally {
    if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
  }
});
