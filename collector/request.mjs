// JSON requests that survive a short breakdown of the server.

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Returns the JSON, or null on 404. Tries three times unless the server refuses the request itself. */
export async function requestJson(url, options = {}, { fetcher = fetch, timeout = 45000, pause = 5000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let error, final = false;
    try {
      const res = await fetcher(url, { ...options, signal: AbortSignal.timeout(timeout) });
      if (res.status === 404) return null;
      if (res.ok) return await res.json();
      // Never print the body: an authentication error may echo what was sent.
      error = new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      final = res.status < 500 && res.status !== 429;
    } catch (e) {
      error = e;
    }
    if (final || attempt === 3) throw error;
    await wait(attempt * pause);
  }
}
