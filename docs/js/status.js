// Health of the data collection, as told by the files it publishes.

const LATE_S = 8 * 3600, STOPPED_S = 24 * 3600; // GitHub often delays or skips scheduled runs

/**
 * checked, weatherAt: unix seconds of the last collection (null: file unreachable, undefined: not known yet);
 * sources: { name: state } written by the collector. Levels: 'ok', 'warn', 'bad', and 'off' for an unused source.
 */
export function collectionStatus({ checked, sources = {}, weatherAt }, now) {
  if (!checked) return { level: 'bad', reason: 'unreachable', sources: [], weather: 'off' };
  const list = Object.entries(sources).map(([name, state]) => [name, state === 'error' ? 'bad' : state === 'not configured' ? 'off' : 'ok']);
  const used = list.filter(([, level]) => level !== 'off'), down = used.filter(([, level]) => level === 'bad');
  const weather = weatherAt === undefined ? 'off' : weatherAt === null || now - weatherAt > STOPPED_S ? 'bad' : now - weatherAt > LATE_S ? 'warn' : 'ok';
  const age = now - checked;
  const [level, reason] = age > STOPPED_S ? ['bad', 'stopped']
    : used.length && down.length === used.length ? ['bad', 'sources']
      : down.length ? ['warn', 'source']
        : age > LATE_S ? ['warn', 'late']
          : weather === 'bad' || weather === 'warn' ? ['warn', 'weather']
            : ['ok', 'fine'];
  return { level, reason, sources: list, weather };
}
