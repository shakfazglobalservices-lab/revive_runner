// Shows players which android their rank wears and what they are chasing next.
(() => {
  if (!window.RunnerModel) return;
  const { TIERS, tierFor } = RunnerModel, SEEN = 'rr-android-seen';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const fmt = n => n.toLocaleString('en-US');
  const needs = t => RANKS[t.from][0];
  const range = i => `${RANKS[TIERS[i].from][1]} to ${RANKS[(TIERS[i + 1]?.from ?? RANKS.length) - 1][1]}`;

  const style = el('style');
  style.textContent = `
#tierchip{position:absolute;left:30.5cqw;right:36.5cqw;top:2cqh;justify-self:center;margin:0 auto;width:max-content;max-width:33cqw;display:flex;align-items:center;gap:8px;padding:4px 12px 4px 4px;border:1px solid #4feaff77;border-radius:14px;background:#08132de8;color:#edf7ff;text-align:left;font:inherit;z-index:2}
#tierchip img{width:30px;height:38px;border-radius:9px;object-fit:cover}
#tierchip div{min-width:0}#tierchip b{display:block;font-size:11px;white-space:nowrap}#tierchip small{display:block;font-size:10px;color:#8fe9ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#androids{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:10px max(10px,env(safe-area-inset-right)) 10px max(10px,env(safe-area-inset-left));box-sizing:border-box;background:#040a1cf2;color:#edf7ff;text-align:center;overflow:auto}
#androids[hidden]{display:none}
#androids h2{margin:0;font:900 italic clamp(16px,6vh,26px) system-ui;letter-spacing:1px}
#androids p{margin:0;font-size:11px;color:#9db8d8}
.tiers{display:flex;gap:10px;justify-content:center;width:min(560px,100%)}
.tier{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;align-items:center;padding:7px;border-radius:16px;border:1px solid #ffffff22;background:#0b1636}
.tier img{width:100%;height:min(46vh,230px);object-fit:cover;border-radius:11px}
.tier b{font-size:13px}.tier small{font-size:10px;color:#9db8d8}.tier em{font:800 11px system-ui;color:#ffd84a}
.tier.open em{color:#4dffb0}.tier.on{border-color:#2ee6ff;box-shadow:0 0 22px #2ee6ff55}
.tier:not(.open) img{filter:brightness(.35) saturate(.3)}
#androids button{padding:8px 28px;border-radius:12px;border:1px solid #2ee6ff;background:#123a6b;color:#fff;font-weight:800}`;
  document.head.append(style);

  const chip = el('button'); chip.id = 'tierchip'; chip.type = 'button';
  const thumb = el('img'); thumb.alt = '';
  const words = el('div'), title = el('b'), sub = el('small'); words.append(title, sub); chip.append(thumb, words);
  document.getElementById('panel').append(chip);
  const sheet = el('section'); sheet.id = 'androids'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Androids');
  document.getElementById('app').append(sheet);

  function open(unlocked) {
    const current = tierFor(rank());
    const cards = el('div', 'tiers');
    TIERS.forEach((t, i) => {
      const have = i <= current, card = el('div', `tier${have ? ' open' : ''}${i === current ? ' on' : ''}`);
      const img = el('img'); img.src = `models/thumb-${i + 1}.jpg`; img.alt = `${t.name} android`;
      card.append(img, el('b', '', `${t.name} Android`), el('small', '', range(i)),
        el('em', '', i === current ? 'Your runner' : have ? 'Unlocked' : `🔒 ${fmt(needs(t) - profile.total)} gems to go`));
      cards.append(card);
    });
    const close = el('button', '', unlocked ? "Let's run" : 'Back'); close.type = 'button'; close.onclick = () => { sheet.hidden = true; };
    sheet.replaceChildren(el('h2', '', unlocked ? `NEW ANDROID: ${TIERS[current].name.toUpperCase()}!` : 'ANDROIDS'),
      el('p', '', 'Collect gems to climb the ranks. Each rank range unlocks a more advanced android.'), cards, close);
    sheet.hidden = false;
  }
  chip.onclick = () => open(false);

  let shown = '';
  function refresh() {
    if (document.getElementById('panel').hidden) return;
    const i = tierFor(rank()), next = TIERS[i + 1], key = `${i}|${profile.total}`;
    if (key !== shown) {
      shown = key; thumb.src = `models/thumb-${i + 1}.jpg`; title.textContent = `${TIERS[i].name} Android ›`;
      sub.textContent = next ? `${next.name} unlocks in ${fmt(needs(next) - profile.total)} gems` : 'Top android unlocked';
    }
    // Celebrate a new android once, the next time the ready screen is up
    let seen = 0; try { seen = +localStorage.getItem(SEEN) || 0; } catch {}
    if (i > seen && !document.getElementById('splash')) { try { localStorage.setItem(SEEN, i); } catch {} open(true); }
  }
  setInterval(refresh, 500); refresh();
})();
