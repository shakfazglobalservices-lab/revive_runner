// Offers to add the game to the home screen: once per launch, and never again once it is installed
(() => {
  const box = document.getElementById('install'), why = document.getElementById('why');
  const yes = document.getElementById('yes'), later = document.getElementById('later');
  const get = (store, key) => { try { return window[store].getItem(key); } catch { return null; } };
  const set = (store, key) => { try { window[store].setItem(key, '1'); } catch {} };
  const installed = () => set('localStorage', 'ne-installed');
  const hide = () => { box.hidden = true; };
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && !document.fullscreenElement || navigator.standalone === true;
  if (standalone) return installed(); // opened from the home screen
  if (window.top !== window) return; // inside a preview frame, where installing is not possible
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let event = null;
  function offer() {
    if (get('sessionStorage', 'ne-asked') || get('localStorage', 'ne-installed')) return;
    set('sessionStorage', 'ne-asked');
    why.textContent = ios ? 'Install Revived Runner: tap Share, then “Add to Home Screen”.' : 'Install Revived Runner for full screen and offline play.';
    yes.textContent = ios ? 'I added it' : 'Install';
    box.hidden = false;
  }
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); event = e;
    try { localStorage.removeItem('ne-installed'); } catch {} // the browser only offers this when it is not installed
    offer();
  });
  addEventListener('appinstalled', () => { installed(); hide(); });
  later.onclick = hide;
  yes.onclick = async () => {
    hide();
    if (ios) return installed();
    if (!event) return;
    event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') installed();
    event = null;
  };
  document.getElementById('go').addEventListener('click', hide); // never cover the race
  if (ios) offer();
})();
