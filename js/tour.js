// A guided tour of the how-to: each step of the About sheet's second page,
// in order, with the buttons it talks about lit up on the real screen.
const STEPS = [
  ['#icons-left [data-open="who"]', '#icons-right [data-open="live"]'],
  ['#timebar .group:first-child'],
  ['#viewbar'],
  ['#icons-left [data-open="people"]', '#icons-left [data-open="park"]', '#icons-left [data-open="robots"]'],
  ['#btn-seen'],
  ['#icons-right [data-open="live"]', '.map-cta'],
  ['#stage-rvp'],
  ['#btn-design'],
  ['#icons-right [data-open="status"]', '#icons-right [data-open="legend"]', '#icons-right [data-open="log"]'],
];
const PAD = 6;

export function setupTour({ cards, onOpen }) {
  const root = document.createElement('div');
  root.id = 'tour'; root.hidden = true;
  root.innerHTML = `<svg class="tour-dim" aria-hidden="true"><defs><mask id="tour-mask"><rect width="100%" height="100%" fill="white"/><g class="holes"></g></mask></defs><rect width="100%" height="100%" fill="rgba(14, 28, 19, 0.62)" mask="url(#tour-mask)"/></svg>
    <div class="tour-rings"></div>
    <div class="tour-bubble" role="dialog" aria-live="polite">
      <div class="tour-top"><span class="tour-n"></span><button class="tour-x" aria-label="End the tour">×</button></div>
      <h3></h3><p></p>
      <div class="tour-foot"><div class="tour-dots"></div><button class="tour-back">← Back</button><button class="tour-next primary">Next →</button></div>
    </div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  let i = 0;

  function rects() {
    return STEPS[i].flatMap((sel) => [...document.querySelectorAll(sel)])
      .filter((el) => el.offsetParent !== null || el.getClientRects().length)
      .map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height)
      .map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }))
      // Buttons next to each other share one ring.
      .reduce((out, r) => {
        const m = out.find((o) => r.left <= o.right + PAD * 2 && r.right >= o.left - PAD * 2 && r.top <= o.bottom + PAD * 2 && r.bottom >= o.top - PAD * 2);
        if (m) { m.left = Math.min(m.left, r.left); m.top = Math.min(m.top, r.top); m.right = Math.max(m.right, r.right); m.bottom = Math.max(m.bottom, r.bottom); }
        else out.push(r);
        return out;
      }, [])
      .map((r) => ({ ...r, width: r.right - r.left, height: r.bottom - r.top }));
  }
  function draw() {
    const card = cards[i];
    $('.tour-n').textContent = `Step ${i + 1} of ${STEPS.length}`;
    $('h3').textContent = card.title;
    $('p').innerHTML = card.html;
    $('.tour-back').disabled = i === 0;
    $('.tour-next').textContent = i === STEPS.length - 1 ? 'Done' : 'Next →';
    $('.tour-dots').innerHTML = STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    const rs = rects();
    $('.holes').innerHTML = rs.map((r) => `<rect x="${r.left - PAD}" y="${r.top - PAD}" width="${r.width + PAD * 2}" height="${r.height + PAD * 2}" rx="12" fill="black"/>`).join('');
    $('.tour-rings').innerHTML = rs.map((r, k) => `<div class="tour-ring" style="left:${r.left - PAD}px;top:${r.top - PAD}px;width:${r.width + PAD * 2}px;height:${r.height + PAD * 2}px"><b>${rs.length > 1 ? k + 1 : ''}</b></div>`).join('');
    // The bubble goes beside the lit area: below it, or above, or to the side.
    const b = $('.tour-bubble'), W = innerWidth, H = innerHeight;
    if (!rs.length) { b.style.left = `${W / 2 - 180}px`; b.style.top = `${H / 2 - 100}px`; return; }
    // Beside the first lit button (when a step lights buttons far apart,
    // the bubble stays with the first one rather than floating in the middle).
    const u0 = rs.reduce((a, r) => ({ l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) }), { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
    const u = u0.r - u0.l > W * 0.6 ? { l: rs[0].left, t: rs[0].top, r: rs[0].right, b: rs[0].bottom } : u0;
    const bw = b.offsetWidth || 360, bh = b.offsetHeight || 200;
    let x, y;
    const wide = u.r - u.l > W * 0.6;
    if (!wide && u.r + 24 + bw < W && u.l < W / 2) { x = u.r + 24; y = u.t; }            // to the right
    else if (!wide && u.l - 24 - bw > 0 && u.l >= W / 2) { x = u.l - 24 - bw; y = u.t; } // to the left
    else if (u.b + 20 + bh < H) { x = (u.l + u.r) / 2 - bw / 2; y = u.b + 20; }         // below
    else { x = (u.l + u.r) / 2 - bw / 2; y = u.t - 20 - bh; }                           // above
    b.style.left = `${Math.max(12, Math.min(W - bw - 12, x))}px`;
    b.style.top = `${Math.max(12, Math.min(H - bh - 12, y))}px`;
  }
  function go(k) { i = Math.max(0, Math.min(STEPS.length - 1, k)); onOpen && onOpen(i); requestAnimationFrame(() => { draw(); requestAnimationFrame(draw); }); }
  function start(k = 0) { root.hidden = false; go(k); }
  function end() { root.hidden = true; }
  $('.tour-next').addEventListener('click', () => (i === STEPS.length - 1 ? end() : go(i + 1)));
  $('.tour-back').addEventListener('click', () => go(i - 1));
  $('.tour-x').addEventListener('click', end);
  root.querySelector('.tour-dim').addEventListener('click', end);
  addEventListener('resize', () => { if (!root.hidden) draw(); });
  addEventListener('keydown', (ev) => {
    if (root.hidden) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); end(); }
    if (ev.key === 'ArrowRight') go(i + 1);
    if (ev.key === 'ArrowLeft') go(i - 1);
  }, true);
  return { start, end, get open() { return !root.hidden; } };
}
