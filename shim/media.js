export function asset(path) {
  return String(path).replace(/^\/+/, '');
}

function loadOne(src) {
  return new Promise(function (resolve) {
    const el = new Audio();
    let settled = false;
    const finish = function () {
      if (settled) return;
      settled = true;
      let wanted = false;
      let retryBound = false;
      const retry = function () { if (wanted) { try { el.play().catch(function () {}); } catch (e) { /* ignore */ } } };
      const bindRetry = function () {
        if (retryBound) return;
        retryBound = true;
        window.addEventListener('pointerdown', retry);
        window.addEventListener('keydown', retry);
      };
      resolve({
        el: el,
        play: function (opts) {
          wanted = true;
          if (opts && typeof opts.loop === 'boolean') el.loop = opts.loop;
          try {
            el.currentTime = 0;
            const p = el.play();
            if (p && p.catch) p.catch(function () { bindRetry(); });
          } catch (e) { bindRetry(); }
          return Promise.resolve();
        },
        pause: function () { wanted = false; el.pause(); },
        stop: function () { wanted = false; el.pause(); try { el.currentTime = 0; } catch (e) {} },
        setVolume: function (v) { el.volume = Math.max(0, Math.min(1, v)); }
      });
    };
    el.preload = 'auto';
    el.src = asset(src);
    el.addEventListener('loadeddata', finish, { once: true });
    el.addEventListener('canplaythrough', finish, { once: true });
    el.addEventListener('error', finish, { once: true });
    try { el.load(); } catch (e) { /* ignore */ }
    setTimeout(finish, 4000);
  });
}

export function createAudio() {
  return {
    load: function (src) { return loadOne(src); }
  };
}
