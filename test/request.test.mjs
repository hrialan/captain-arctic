import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson } from '../collector/request.mjs';

const server = (...statuses) => {
  const fetcher = async () => {
    const status = statuses[Math.min(fetcher.calls++, statuses.length - 1)];
    if (status === 'cut') throw new TypeError('fetch failed');
    return { status, ok: status === 200, json: async () => ({ fine: true }) };
  };
  fetcher.calls = 0;
  return fetcher;
};
const get = (fetcher) => requestJson('https://example.org/x', {}, { fetcher, pause: 1 });

test('a short breakdown of the server is retried', async () => {
  const fetcher = server(502, 'cut', 200);
  assert.deepEqual(await get(fetcher), { fine: true });
  assert.equal(fetcher.calls, 3);
});

test('gives up after three tries', async () => {
  const fetcher = server(502);
  await assert.rejects(get(fetcher), /HTTP 502 from example.org/);
  assert.equal(fetcher.calls, 3);
});

test('a refusal is not retried, and 404 means nothing found', async () => {
  const refused = server(401);
  await assert.rejects(get(refused), /HTTP 401/);
  assert.equal(refused.calls, 1);
  assert.equal(await get(server(404)), null);
});
