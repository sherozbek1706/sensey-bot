// Telegram TGS stickers. Load the canvas player only when an animated gift becomes visible.
window.giftArt = (() => {
  let player;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const sheet = document.getElementById('giftSheet');
  const cards = new Map();

  function loadPlayer() {
    if (!player) {
      player = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = '/vendor/gift-player.js';
        script.onload = () => resolve(window.lottie);
        script.onerror = () => { player = null; reject(new Error('player')); };
        document.head.append(script);
      });
    }
    return player;
  }

  function active(card) {
    return card.visible && !document.hidden && sheet.open === card.large;
  }

  function sync(card) {
    const animation = card.animation;
    if (!animation) return;
    clearTimeout(card.timer);
    if (!active(card) || reduced.matches) {
      animation.pause();
    } else if (card.large || !card.played) {
      animation.play();
    } else {
      // Stagger replays rather than keeping the entire grid running at 60 fps.
      card.timer = setTimeout(() => animation.goToAndPlay(0, true), 4000 + Math.random() * 5200);
    }
  }

  function syncAll() {
    cards.forEach(sync);
  }

  function fallback(card) {
    if (!cards.has(card.art)) return;
    card.animation?.destroy();
    card.animation = null;
    card.art.textContent = card.gift.emoji;
    if (card.gift.preview) {
      const image = new Image();
      image.alt = '';
      image.onload = () => card.art.replaceChildren(image);
      image.src = card.url + 'preview';
    }
  }

  async function init(card) {
    card.started = true;
    if (!card.gift.animated) return fallback(card);
    try {
      const [lottie, data] = await Promise.all([
        loadPlayer(),
        fetch(card.url + 'animation').then(r => {
          if (!r.ok) throw new Error('sticker');
          return r.json();
        })
      ]);
      if (!cards.has(card.art)) return;
      if (!data.layers?.length) throw new Error('empty sticker');
      card.art.replaceChildren();
      const animation = card.animation = lottie.loadAnimation({
        container: card.art, renderer: 'canvas', autoplay: false, loop: card.large,
        animationData: data, rendererSettings: { dpr: Math.min(devicePixelRatio, 2) }
      });
      animation.setSubframe(false);
      animation.addEventListener('error', () => fallback(card));
      animation.addEventListener('complete', () => {
        card.played = true;
        sync(card);
      });
      sync(card);
    } catch {
      fallback(card);
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const card = cards.get(entry.target);
      if (!card) continue;
      card.visible = entry.isIntersecting;
      if (card.visible && !card.started) init(card);
      else sync(card);
    }
  });

  function mount(parent, gift, large = false) {
    const art = document.createElement('span');
    art.className = 'gift-art';
    art.setAttribute('aria-hidden', 'true');
    art.textContent = gift.emoji;
    parent.append(art);
    const card = { art, gift, large, url: '/api/webapp/gifts/' + encodeURIComponent(gift.id) + '/' };
    cards.set(art, card);
    observer.observe(art);
    if (!large) parent.onpointerenter = e => {
      if (e.pointerType === 'mouse' && active(card) && !reduced.matches && card.animation?.isPaused) {
        clearTimeout(card.timer);
        card.animation.goToAndPlay(0, true);
      }
    };
  }

  function clear(parent) {
    for (const art of parent.querySelectorAll('.gift-art')) {
      const card = cards.get(art);
      if (!card) continue;
      observer.unobserve(art);
      cards.delete(art);
      clearTimeout(card.timer);
      card.animation?.destroy();
    }
    parent.replaceChildren();
  }

  reduced.addEventListener('change', syncAll);
  document.addEventListener('visibilitychange', syncAll);
  return { mount, clear, syncAll };
})();
