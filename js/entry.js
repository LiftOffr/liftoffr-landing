/* Anonymous arrival count by source (added 2026-12-01).
 *
 * One count per arrival from outside the site: POST {ping:'entry', s, c, m, r, p}.
 * The server (api/_funnel.js entryTag) reduces it to one fixed word such as
 * 'igbio' and forwards only that word, the page and the country. No cookie, no
 * identifier, nothing written to the device. Counts arrivals, not people: the
 * same person arriving twice is two. Moves between our own pages, reloads,
 * back/forward and operator QA sessions are not counted.
 */
(function () {
  try {
    if (window.__loEntry) return;
    window.__loEntry = true;
    if (new URL(location.href).searchParams.get('qa') === '1') return; // js/qa.js falls back to the URL when storage is blocked
    try { if (sessionStorage.getItem('liftoffr_qa') === '1') return; } catch (e) {}
    var bare = function (h) { return String(h || '').replace(/^www\./, '').toLowerCase(); };
    var ref = '';
    try { ref = bare(new URL(document.referrer).hostname); } catch (e) {}
    if (ref && ref === bare(location.hostname)) return;
    var q = new URL(location.href).searchParams;
    var g = function (k) { return (q.get(k) || '').slice(0, 40); };
    var arr = { s: g('utm_source'), m: g('utm_medium'), c: g('utm_content'), r: ref.slice(0, 60) };
    var nav = window.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav && (nav.type === 'reload' || nav.type === 'back_forward')) return;
    var body = JSON.stringify({ ping: 'entry', s: arr.s, m: arr.m, c: arr.c, r: arr.r, p: location.pathname });
    fetch('/api/subscribe', { method: 'POST', body: body, keepalive: true, credentials: 'omit', referrerPolicy: 'origin', /* not 'no-referrer': that sends Origin: null and the server drops the ping */ headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
  } catch (e) {}
})();
