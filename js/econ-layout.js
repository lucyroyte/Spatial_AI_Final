// Inside the main site (economics.html?embed=1) only: the same content,
// arranged in three chapters (the answer, the evidence, the method) with a
// bar to jump between them, the answer first and the long parts folded.
// Nothing here computes anything; econ-page.js fills the same elements.
(function () {
  if (!document.documentElement.classList.contains('embed')) return;
  const $ = (s, r = document) => r.querySelector(s);
  const main = $('main');
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  const intro = $('.intro'), controls = $('.controls'), live = $('.live'), results = $('.results'),
    spatial = $('.spatial'), design = $('.design'), method = $('#method');
  const trialsCard = $('#trials').closest('.card');

  // Chapters and the bar.
  const CH = [['answer', 'The answer', 'What a week costs, and who keeps the park better'], ['evidence', 'The evidence', 'The two parks side by side, each trial, each parcel'], ['method', 'The method', 'A park designed for the winner, how it works, assumptions']];
  const nav = el('nav', 'chap-nav');
  nav.innerHTML = CH.map(([id, t], i) => `<a href="#ch-${id}" data-ch="${id}"><b>${i + 1}</b>${t}</a>`).join('');
  const chapters = Object.fromEntries(CH.map(([id, t, sub], i) => {
    const s = el('section', 'chapter');
    s.id = `ch-${id}`;
    s.appendChild(el('div', 'chap-head', `<span>${i + 1}</span><div><h2 class="chap-title">${t}</h2><p>${sub}</p></div>`));
    return [id, s];
  }));

  // 1. The answer: the question, the one-line verdict, the averages, the money.
  const lead = intro.querySelector('p:not(.muted)'), fair = intro.querySelector('p.muted');
  const A = chapters.answer;
  A.append(intro.querySelector('h1'), lead);
  const pay = $('#payback');
  pay.classList.add('verdict');
  A.appendChild(pay);
  if (fair) { const d = el('details', 'fold-note'); d.appendChild(el('summary', null, 'Why the comparison is fair')); d.appendChild(fair); A.appendChild(d); }
  const resHead = results.querySelector('h2');
  A.append(resHead, $('#res-note'), $('#tiles'), results.querySelector('.two'));

  // 2. The evidence: run it, watch it, each trial, each parcel.
  const E = chapters.evidence;
  E.append(controls, live, trialsCard, ...Array.from(spatial.childNodes));
  // The parcel table: the first ten rows, the rest on request.
  const pc = E.querySelector('#parcels').closest('.card');
  pc.classList.add('rows-folded');
  const more = el('button', 'show-all fold-btn', 'Show all parcels ▾');
  more.addEventListener('click', () => { const f = pc.classList.toggle('rows-folded'); more.textContent = f ? 'Show all parcels ▾' : 'Show the first ten ▴'; });
  pc.appendChild(more);

  // 3. The method: the redesign, how it works, the assumptions (folded).
  const M = chapters.method;
  M.append(...Array.from(design.childNodes), ...Array.from(method.childNodes));
  M.id = 'ch-method';
  const anchor = el('span'); anchor.id = 'method'; M.prepend(anchor); method.removeAttribute('id');
  for (const card of M.querySelectorAll('.card')) {
    const h = card.querySelector(':scope > h3');
    if (!h || !/^(Assumptions|Prices of the changes)/.test(h.textContent.trim())) continue;
    card.classList.add('foldable', 'folded');
    const t = el('button', 'fold-btn', 'Show ▾');
    h.appendChild(t);
    const flip = () => { const f = card.classList.toggle('folded'); t.textContent = f ? 'Show ▾' : 'Hide ▴'; };
    t.addEventListener('click', (ev) => { ev.stopPropagation(); flip(); });
    // The whole title opens it too.
    h.style.cursor = 'pointer';
    h.addEventListener('click', (ev) => { if (!ev.target.closest('button')) flip(); });
  }

  for (const s of [intro, results, spatial, design, method]) s.remove();
  main.prepend(nav, chapters.answer, chapters.evidence, chapters.method);

  // The bar marks the chapter in view.
  const links = [...nav.querySelectorAll('a')];
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) for (const a of links) a.classList.toggle('on', a.dataset.ch === e.target.id.slice(3));
  }, { rootMargin: '-45% 0px -50% 0px' });
  for (const c of Object.values(chapters)) io.observe(c);
  links[0].classList.add('on');
})();
