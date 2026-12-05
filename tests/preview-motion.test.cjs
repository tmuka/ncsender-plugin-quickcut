// The previews' animations stop once they have played: looping SMIL kept
// ncSender's window at a whole core of the Pi with the dialog idle. Runs
// config.html's wakePreviews / stillPreviewsWhenDone with the page stubbed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'config.html'), 'utf8');
const fn = (name) => {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  let i = html.indexOf('{', start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) break;
  }
  return html.slice(start, i + 1);
};

function page(durs) {
  const timers = [], redraws = [], svg = { paused: false, pauseAnimations() { this.paused = true; }, unpauseAnimations() { this.paused = false; } };
  const classes = new Set();
  const anims = durs.map((d) => ({ getAttribute: () => d }));
  const env = {
    now: 0,
    ROOT: {
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
      querySelector: () => ({ querySelectorAll: () => anims }),
      querySelectorAll: (sel) => (sel === 'svg' ? [svg] : anims),
    },
    state: { currentTab: 'circle' },
  };
  const src = 'var REDUCED_MOTION = false, CUT_REDUCED = false, MOTION_MIN_MS = 12000, MOTION_MAX_MS = 45000, motionTimer = null, motionSince = 0;' +
    'var Date = { now: function() { return env.now; } };' +
    'function rootAlive() { return true; }' +
    'function setTimeout(f, ms) { timers.push({ f: f, at: env.now + ms }); return timers.length; }' +
    'function clearTimeout(id) { if (id) timers[id - 1].f = null; }' +
    'function redrawTabPreviews(t) { redraws.push([t, CUT_REDUCED]); }' +
    'var ROOT = env.ROOT, state = env.state;' +
    fn('wakePreviews') + fn('motionLoopMs') + fn('stillPreviewsWhenDone') +
    'return { wake: wakePreviews, still: function() { return CUT_REDUCED; } };';
  const api = new Function('env', 'timers', 'redraws', src)(env, timers, redraws);
  // Runs the timers due by time t.
  api.run = (t) => {
    for (let k = 0; k < timers.length; k++) {
      const tm = timers[k];
      if (tm.f && tm.at <= t) { env.now = tm.at; const f = tm.f; tm.f = null; f(); }
    }
    env.now = t;
  };
  return Object.assign(api, { svg, classes, redraws });
}

test('previews go still after one loop of the longest animation, at least 12 s', () => {
  const p = page(['4.00s', '20.50s']);
  p.wake(false);
  p.run(12000);
  assert.strictEqual(p.still(), false, 'still moving at 12 s: the loop is 20.5 s');
  p.run(20600);
  assert.strictEqual(p.still(), true);
  assert.deepStrictEqual(p.redraws, [['circle', true]], 'drawn again still');
  assert.ok(p.svg.paused, 'other tabs\' figures paused');
  assert.ok(p.classes.has('qc-still'));
});

test('short loops still move for 12 s; long ones stop by 45 s', () => {
  const a = page(['3s']);
  a.wake(false);
  a.run(11000);
  assert.strictEqual(a.still(), false);
  a.run(12000);
  assert.strictEqual(a.still(), true);
  const b = page(['300s']);
  b.wake(false);
  b.run(45000);
  assert.strictEqual(b.still(), true);
});

test('an edit after they went still draws them moving again', () => {
  const p = page(['3s']);
  p.wake(false);
  p.run(12000);
  p.wake(true);
  assert.strictEqual(p.still(), false);
  assert.deepStrictEqual(p.redraws[1], ['circle', false]);
  assert.ok(!p.svg.paused);
  assert.ok(!p.classes.has('qc-still'));
});

test('fields and tabs wake the previews; reduced motion keeps them still', () => {
  assert.match(html, /ROOT\.addEventListener\('input', function\(\) \{ wakePreviews\(true\); \}, true\)/);
  assert.match(html, /ROOT\.addEventListener\('change', function\(\) \{ wakePreviews\(true\); \}, true\)/);
  assert.match(fn('switchTab'), /wakePreviews\(false\);\s*redrawTabPreviews\(target\)/);
  assert.match(fn('wakePreviews'), /if \(REDUCED_MOTION/);
});
