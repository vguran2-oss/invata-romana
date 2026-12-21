// Minimaler Test-Harness, läuft in Node und im Browser.
const tests = [];
export const test = (name, fn) => tests.push({ name, fn });

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]));
}

export const assert = {
  ok(v, msg = 'erwartet: truthy') {
    if (!v) throw new Error(msg);
  },
  equal(a, b, msg) {
    if (a !== b) throw new Error(msg || `erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`);
  },
  deepEqual(a, b, msg) {
    if (!deepEqual(a, b)) throw new Error(msg || `nicht gleich:\n${JSON.stringify(a)}\n${JSON.stringify(b)}`);
  },
  async rejects(promiseOrFn, code) {
    try {
      await (typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn);
    } catch (e) {
      if (code && e.code !== code) throw new Error(`falscher Fehlercode: ${e.code}`);
      return;
    }
    throw new Error('erwartet: Fehler, aber keiner wurde geworfen');
  },
  throws(fn, code) {
    try {
      fn();
    } catch (e) {
      if (code && e.code !== code) throw new Error(`falscher Fehlercode: ${e.code}`);
      return;
    }
    throw new Error('erwartet: Fehler, aber keiner wurde geworfen');
  },
};

export async function runAll(log = console.log) {
  let passed = 0;
  const failed = [];
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      log(`  ✓ ${t.name}`);
    } catch (e) {
      failed.push({ name: t.name, error: e });
      log(`  ✗ ${t.name}\n      ${e.message}`);
    }
  }
  log(`\n${passed} bestanden, ${failed.length} fehlgeschlagen (${tests.length} gesamt)`);
  return { passed, failed, total: tests.length };
}
