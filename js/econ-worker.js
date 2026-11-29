// Runs one park, with a human crew or a robot fleet, off the page's thread.
// Posts what the park looks like a few times a second (for the live maps),
// a ledger snapshot at the end of each day, and the final snapshot.
import { loadLayout } from './layout.js';
import { Model } from './model.js';
import { frame } from './econ-frame.js';
import { withSigns } from './econ-plan.js';

const ready = loadLayout(new URL('../data/park.json', import.meta.url).href).then((L) => new Model(L));
self.onmessage = async (ev) => {
  const { id, env, steps, live } = ev.data;
  try {
    const m = await ready;
    m.reset(withSigns(env, m));
    let last = 0, lastSnap = 0, days = 0;
    for (let i = 0; i < steps; i++) {
      m.advance();
      if (m.econ.days.length > days) { days = m.econ.days.length; self.postMessage({ id, type: 'day', snap: m.econ.days[days - 1] }); }
      const now = performance.now();
      if (live && now - last > 60) {
        last = now;
        self.postMessage({ id, type: 'frame', frame: frame(m), snap: now - lastSnap > 400 ? ((lastSnap = now), m.econSnapshot()) : null, progress: (i + 1) / steps });
      }
    }
    self.postMessage({ id, type: 'done', snap: m.econSnapshot(), frame: frame(m) });
  } catch (err) {
    self.postMessage({ id, type: 'error', error: String((err && err.stack) || err) });
  }
};
