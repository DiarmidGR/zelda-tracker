/* Zelda Tracker — the cursor fairy.
 *
 * A small winged light that keeps the mouse pointer company, ported from
 * triforceproject.com. It flies a step behind the pointer on a spring,
 * circles the pointer once it rests, perches above whatever can be pressed
 * (turning gold there), and sheds sparks as it flies and on click. Mouse
 * only — a finger has no place to hover — and never even created under
 * prefers-reduced-motion. Everything is drawn in code (SVG wings, gradient
 * glow, CSS spark particles); there are no image files. Styling lives in
 * the "cursor fairy" section of style.css.
 */
(function () {
  "use strict";

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  /* What the fairy perches on: links, buttons, summaries, and anything
   * that announces itself as a button. */
  var PRESS = 'a[href], button, summary, [role="button"]';
  var BLUE = "150,215,255", GOLD = "255,212,120";

  /* One wing pair (a long upper wing and a shorter lower one) over a
   * white-to-colour gradient; the second pair is mirrored with scale(-1 1). */
  function side(k, flip) {
    return '<g' + (flip ? ' transform="scale(-1 1)"' : '') + '>' +
      '<g class="flap"><path d="M2 -1C8 -14 22 -27 36 -28C37 -17 24 -5 2 -1Z" fill="url(#fw' + k + ')"/></g>' +
      '<g class="flap lo"><path d="M2 1C9 3 20 11 25 21C15 19 6 10 2 1Z" fill="url(#fw' + k + ')"/></g>' +
      '</g>';
  }

  /* One body: glow, wings, glint streak, and a bright core. The blue and
   * gold bodies lie on each other and cross-fade via the .hot class. */
  function body(k, c) {
    return '<div class="b b' + k + '" style="--c:' + c + '">' +
      '<i class="glow"></i>' +
      '<svg viewBox="-42 -34 84 64" width="84" height="64"><defs>' +
      '<linearGradient id="fw' + k + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="36" y2="0">' +
      '<stop offset="0" stop-color="#fff" stop-opacity=".95"/>' +
      '<stop offset=".5" stop-color="rgb(' + c + ')" stop-opacity=".6"/>' +
      '<stop offset="1" stop-color="rgb(' + c + ')" stop-opacity=".1"/></linearGradient></defs>' +
      side(k, false) + side(k, true) + '</svg>' +
      '<i class="glint"></i><i class="core"></i></div>';
  }

  var el = document.createElement("div");
  var trail = document.createElement("div");
  el.className = "fay";
  trail.className = "fay-trail";
  el.setAttribute("aria-hidden", "true");
  trail.setAttribute("aria-hidden", "true");
  el.innerHTML = body(1, BLUE) + body(2, GOLD);
  document.body.appendChild(trail);
  document.body.appendChild(el);

  /* px/py: pointer. x/y, vx/vy: fairy position and velocity. on: visible.
   * run: the animation loop is live. last: previous frame time. moved: when
   * the pointer last moved. hot: the pressable element it is perching on.
   * sparkAt: last spark shed. alive: sparks currently in flight. */
  var px = 0, py = 0, x = 0, y = 0, vx = 0, vy = 0;
  var on = false, run = false, last = 0, moved = 0;
  var hot = null, sparkAt = 0, alive = 0;
  /* Cached rect of the perched pressable. Reading it every frame would force
   * a synchronous layout on every animation frame — costly while the grid is
   * being rebuilt on a game switch. The rect only moves when the page layout
   * changes (scroll, resize, re-render), so refresh it at most every 180ms
   * and immediately whenever the perch target changes or the page scrolls. */
  var perchRect = null, perchAt = 0;

  /* A spark: a tiny glowing dot that drifts out (--dx/--dy) and fades.
   * Bursts (a click) fly further and do not sag; ordinary shed sparks fall
   * a little. Capped at 40 alive so fast swiping cannot pile them up. */
  function spark(sx, sy, burst) {
    if (alive >= 40) return;
    var s = document.createElement("i");
    var d = 2 + Math.random() * 3;
    var a = Math.random() * 6.283;
    var r = burst ? 18 + Math.random() * 28 : 3 + Math.random() * 8;
    s.style.cssText = "left:" + sx.toFixed(1) + "px;top:" + sy.toFixed(1) +
      "px;width:" + d.toFixed(1) + "px;height:" + d.toFixed(1) +
      "px;--dx:" + (Math.cos(a) * r).toFixed(1) +
      "px;--dy:" + (Math.sin(a) * r + (burst ? 0 : 14 + Math.random() * 18)).toFixed(1) +
      "px;--t:" + (0.55 + Math.random() * 0.6).toFixed(2) +
      "s;--c:" + (hot ? GOLD : BLUE);
    alive++;
    s.addEventListener("animationend", function () { s.remove(); alive--; });
    trail.appendChild(s);
  }

  /* Gold while over something pressable, blue otherwise. */
  function aim(h) {
    if (h !== hot) {
      hot = h;
      perchAt = 0; /* new perch target: refetch its rect on the next frame */
      el.classList.toggle("hot", !!h);
    }
  }

  function step(t) {
    if (!on) { run = false; return; }
    var dt = last ? Math.min(0.034, (t - last) / 1000) : 0.016;
    last = t;
    var a = t * 0.0021; /* slow oscillation phase for the idle bobbing */
    var gx, gy;
    /* This tracker re-renders its grid on filter/search, so the pressable
     * under the fairy can vanish; drop the gold state once it is gone. */
    if (hot && !hot.isConnected) aim(null);
    if (hot && hot.isConnected) {
      /* perching: above the pressable (under it, when it sits at the very
       * top of the window), hovering within its width, gently bobbing */
      if (t - perchAt > 180) { perchRect = hot.getBoundingClientRect(); perchAt = t; }
      var r = perchRect;
      gx = Math.max(r.left + 6, Math.min(r.right - 6, px)) + Math.cos(a * 1.6) * 12;
      gy = (r.top < 40 ? r.bottom + 13 : r.top - 13) + Math.sin(a * 3.2) * 4;
    } else if (t - moved > 900) {
      /* the pointer rests: circle it */
      gx = px + Math.cos(a) * 36;
      gy = py - 6 + Math.sin(a) * 22;
    } else {
      /* in flight: at the pointer's shoulder, a step behind and above */
      gx = px + 26 + Math.cos(a * 1.3) * 5;
      gy = py - 28 + Math.sin(a * 2.1) * 6;
    }
    /* spring: stiffness 120 towards the goal, damping 15 on velocity */
    vx += ((gx - x) * 120 - vx * 15) * dt;
    vy += ((gy - y) * 120 - vy * 15) * dt;
    x += vx * dt;
    y += vy * dt;
    /* bank into the horizontal motion, up to 24 degrees */
    el.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) rotate(" +
      Math.max(-24, Math.min(24, vx * 0.035)).toFixed(1) + "deg)";
    /* shed sparks while moving fast enough, at most every 42ms */
    if (Math.sqrt(vx * vx + vy * vy) > 150 && t - sparkAt > 42) {
      sparkAt = t;
      spark(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8, false);
    }
    requestAnimationFrame(step);
  }

  window.addEventListener("pointermove", function (e) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    px = e.clientX;
    py = e.clientY;
    moved = performance.now();
    aim(e.target && e.target.closest ? e.target.closest(PRESS) : null);
    if (!on) {
      /* it flies in from up and to the left of the pointer */
      on = true;
      x = px - 90;
      y = py - 70;
      vx = 0;
      vy = 0;
      last = 0;
      el.classList.add("on");
    }
    if (!run) { run = true; requestAnimationFrame(step); }
  }, { passive: true });

  /* scrolling under a resting pointer changes what is under it: re-aim */
  window.addEventListener("scroll", function () {
    if (on) {
      perchAt = 0; /* layout moved: the cached perch rect is stale */
      var u = document.elementFromPoint(px, py);
      aim(u && u.closest ? u.closest(PRESS) : null);
    }
  }, { passive: true });

  /* a click sheds a burst of nine sparks from the fairy */
  window.addEventListener("pointerdown", function (e) {
    if (on && (!e.pointerType || e.pointerType === "mouse")) {
      for (var i = 0; i < 9; i++) spark(x, y, true);
    }
  }, { passive: true });

  /* the pointer left the window: fade the fairy away (it flies in again on
   * the next pointermove) */
  document.documentElement.addEventListener("mouseleave", function () {
    on = false;
    el.classList.remove("on");
  });
})();