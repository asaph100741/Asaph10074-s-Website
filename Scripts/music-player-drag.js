(function() {
  "use strict";
  var a = 80, o = 12, n = document.getElementById("music-card");
  if (!n) return;
  var e = n.querySelector(".section-title");
  if (!e) return;
  var r = 0, i = 0, v = 0, h = 0, g = 0, x = 0, s = false;
  function P() {
    return { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
  }
  function I(t, m) {
    var u = n.offsetWidth, X = n.offsetHeight, L = P(), c, d, l, f;
    return c = a - u - o, d = L.w - a - o, l = a - X - o, f = L.h - a - o, c > d && (c = d = 0), l > f && (l = f = 0), { x: Math.min(d, Math.max(c, t)), y: Math.min(f, Math.max(l, m)) };
  }
  function E(t, m) {
    var u = I(t, m);
    r = u.x, i = u.y, n.style.transform = "translate3d(" + r + "px," + i + "px,0)";
  }
  function C(t) {
    return !!(t && t.closest && t.closest("button, a, input, select, textarea, label"));
  }
  function M(t) {
    t.button || C(t.target) || (s = true, v = t.clientX, h = t.clientY, g = r, x = i, n.classList.add("mp-dragging"), e.setPointerCapture && e.setPointerCapture(t.pointerId), t.preventDefault());
  }
  function y(t) {
    s && (t.preventDefault(), E(g + (t.clientX - v), x + (t.clientY - h)));
  }
  function p(t) {
    s && (s = false, n.classList.remove("mp-dragging"), e.releasePointerCapture && e.hasPointerCapture && e.hasPointerCapture(t.pointerId) && e.releasePointerCapture(t.pointerId));
  }
  e.addEventListener("pointerdown", M), e.addEventListener("pointermove", y), e.addEventListener("pointerup", p), e.addEventListener("pointercancel", p), e.addEventListener("lostpointercapture", p);
  function w() {
    (r || i) && E(r, i);
  }
  window.addEventListener("resize", w), window.addEventListener("orientationchange", w);
})();
