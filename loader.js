// Shows the splash screen first, then loads the game behind it while the bar fills.
(() => {
  const $id = id => document.getElementById(id);
  const splash = $id('splash'), text = $id('loadtext'), fill = $id('fill');
  const files = ['babylon.js', 'artifacts.js', 'icons.js', 'gltf-loader.js', 'robot.js', 'model.js', 'game.js', 'env.js', 'profile.js', 'tiers.js', 'home.js', 'supabase.js', 'cloud.js', 'live.js'];
  const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const shown = performance.now();
  let done = 0, ready = false;

  // Installed game: hide the phone's status and navigation bars. Browsers only allow this after a touch.
  function fullScreen() {
    if (!installed || document.fullscreenElement) return;
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
  addEventListener('pointerup', fullScreen); // also brings it back after leaving the app

  const paint = () => new Promise(next => requestAnimationFrame(() => setTimeout(next, 30)));
  const load = src => new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.body.append(s);
  });
  function enter() {
    if (!ready) return; // taps while loading are ignored
    fullScreen(); splash.classList.add('gone'); setTimeout(() => splash.remove(), 400);
  }
  splash.onclick = enter; splash.onkeydown = enter;

  (async () => {
    try {
      for (const src of files) {
        await paint(); // let the screen update before the next file takes over the phone
        await load(src);
        fill.style.width = Math.round(++done / files.length * 92) + '%';
      }
      // Do not hold the splash for a slow optional model. The game has a built-in
      // fallback runner and the model can finish loading after the menu appears.
      await Promise.race([window.runnerReady, new Promise(next => setTimeout(next, 1800))]);
      await paint();
      await new Promise(next => setTimeout(next, Math.max(0, 350 - (performance.now() - shown))));
      fill.style.width = '100%';
      ready = true; splash.classList.add('ready'); text.textContent = 'Tap to start'; splash.focus();
    } catch {
      text.textContent = 'Could not load. Tap to try again';
      splash.onclick = () => location.reload();
    }
  })();
})();
