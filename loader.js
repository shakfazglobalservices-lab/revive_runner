// Bounded startup loader: a slow optional asset must never trap the player on the splash.
(() => {
  const $id = id => document.getElementById(id);
  const splash = $id('splash'), text = $id('loadtext'), fill = $id('fill');
  const files = ['babylon.js', 'artifacts.js', 'icons.js', 'gltf-loader.js', 'robot.js', 'model.js', 'game.js', 'env.js', 'profile.js', 'tiers.js', 'home.js', 'supabase.js', 'cloud.js', 'live.js'];
  const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const shown = performance.now(), BOOT_LIMIT = 18000;
  let done = 0, ready = false, entered = false, bootTimer;

  function fullScreen() {
    if (!installed || document.fullscreenElement) return;
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
  addEventListener('pointerup', fullScreen);
  const paint = () => new Promise(next => requestAnimationFrame(() => setTimeout(next, 20)));
  const load = src => new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src;
    const timer = setTimeout(() => fail(new Error(`Timed out loading ${src}`)), 4500);
    s.onload = () => { clearTimeout(timer); ok(); };
    s.onerror = () => { clearTimeout(timer); fail(new Error(`Could not load ${src}`)); };
    document.body.append(s);
  });
  function enter() {
    if (!ready || entered) return;
    entered = true; clearTimeout(bootTimer); fullScreen();
    splash.classList.add('gone'); setTimeout(() => splash.remove(), 400);
  }
  splash.onclick = enter; splash.onkeydown = enter;
  function failStartup() {
    clearTimeout(bootTimer); text.textContent = 'Tap to retry'; splash.classList.add('ready');
    splash.onclick = () => location.reload();
  }

  (async () => {
    bootTimer = setTimeout(() => {
      if (window.BABYLON && $id('panel')) {
        fill.style.width = '100%'; ready = true; text.textContent = 'LOADING'; enter();
      } else failStartup();
    }, BOOT_LIMIT);
    try {
      for (const src of files) {
        if (performance.now() - shown >= BOOT_LIMIT - 500) break;
        await paint();
        try { await load(src); }
        catch (error) { console.warn('Startup asset skipped:', src, error); }
        fill.style.width = Math.round(++done / files.length * 92) + '%';
      }
      await paint(); fill.style.width = '100%'; ready = true; text.textContent = 'LOADING'; enter();
    } catch (error) {
      console.warn('Startup failed:', error); failStartup();
    }
  })();
})();
