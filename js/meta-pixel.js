/* Meta Pixel for paid-ad visitors only (added 2026-11-29; Torin: "yes to pixel").
 *
 * Loads ONLY when the visitor arrived from one of our paid Meta ads
 * (utm_source=meta & utm_medium=paid), remembered for this tab so /map/thanks
 * can report the sign-up. It never loads for organic visitors, on any page that
 * does not include this file (today /map and /map/thanks only), when the browser
 * sends Global Privacy Control, or after the visitor has declined analytics.
 * Paid ads run in US/CA/AU only. Do not include this file on other pages or
 * widen the gate without updating /privacy ("Meta Pixel, paid-ad visitors only").
 *
 * Events: PageView on both pages; Lead once on /map/thanks after a sign-up made
 * in this tab (flag lo_map_signup, set by the form handler in /map/index.html).
 * No email or form data is sent: no advanced matching, autoConfig off.
 * Dataset "LiftOffr site"; the ID below is public, not a secret.
 */
(function () {
  var ID = '1473075334935245';
  var ss;
  try {
    ss = window.sessionStorage;
    var q = new URLSearchParams(location.search);
    if (q.get('utm_source') === 'meta' && q.get('utm_medium') === 'paid') ss.setItem('lo_meta_ad', '1');
    if (ss.getItem('lo_meta_ad') !== '1') return;
  } catch (e) { return; }
  if (navigator.globalPrivacyControl) return;
  if (window.__loConsent && window.__loConsent.state === 'denied') return;
  if (window.fbq) return;
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  window.fbq('set', 'autoConfig', false, ID);
  window.fbq('init', ID);
  window.fbq('track', 'PageView');
  try {
    if (/^\/map\/thanks\/?$/.test(location.pathname) && ss.getItem('lo_map_signup') === '1') {
      ss.removeItem('lo_map_signup');
      window.fbq('track', 'Lead', { content_name: 'bitcoin_cycle_map' });
    }
  } catch (e) {}
})();
