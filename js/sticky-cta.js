/* Mobile sticky buy bar (see SITE_PLAYBOOK.md). Shows once the hero button has
 * scrolled off the top, hides while a buy block or the footer is on screen.
 * Markup: <div class="lo-sticky" id="stickyBuy" data-after="..." data-hide="...">
 * Clicks are recorded by the page's existing cta_clicked listener. */
(function () {
  var bar = document.getElementById('stickyBuy');
  if (!bar) return;
  var after = document.querySelector(bar.getAttribute('data-after'));
  if (!after) return;
  var hide = Array.prototype.slice.call(document.querySelectorAll(bar.getAttribute('data-hide') || 'footer'));
  var queued = false;
  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  }
  function draw() {
    queued = false;
    bar.classList.toggle('on', after.getBoundingClientRect().bottom < 0 && !hide.some(onScreen));
  }
  function queue() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(draw);
  }
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue, { passive: true });
  draw();
})();
