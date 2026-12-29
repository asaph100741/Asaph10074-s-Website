(function() {
  "use strict";
  var f = document.getElementById("music-card"), r = document.getElementById("music-player-audio");
  if (!f || !r) return;
  var e = f.querySelector('[role="progressbar"]');
  if (!e) return;
  var d = e.firstElementChild, l = f.querySelector(".current-time"), i = false, s = null, a = null;
  function u() {
    return isFinite(r.duration) && !isNaN(r.duration) && r.duration > 0;
  }
  function g(t) {
    return !isFinite(t) || isNaN(t) || t <= 0 ? "0:00" : Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
  }
  function y(t) {
    var n = e.getBoundingClientRect();
    if (!n.width) return 0;
    var v = (t - n.left) / n.width;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function o(t) {
    var n = (t * 100).toFixed(2) + "%";
    d && (d.style.width = n), e.style.setProperty("--mp-progress", n), e.setAttribute("aria-valuenow", String(Math.round(t * 100))), l && u() && (l.textContent = g(t * r.duration));
  }
  function m() {
    if (!(u() || !r.src))
      try {
        r.load();
      } catch {
      }
  }
  function b(t) {
    var n = y(t);
    if (s = n, o(n), !u()) {
      a = n;
      return;
    }
    a = null, r.currentTime = n * r.duration;
  }
  function E(t) {
    if (!t.button) {
      if (i = true, e.classList.add("mp-scrubbing"), e.setPointerCapture)
        try {
          e.setPointerCapture(t.pointerId);
        } catch {
        }
      e.focus && e.focus(), m(), b(t.clientX);
    }
  }
  function h(t) {
    i && (t.preventDefault(), b(t.clientX));
  }
  function p(t) {
    i && (i = false, e.classList.remove("mp-scrubbing"), e.releasePointerCapture && e.hasPointerCapture && e.hasPointerCapture(t.pointerId) && e.releasePointerCapture(t.pointerId), m());
  }
  e.addEventListener("pointerdown", E), e.addEventListener("pointermove", h), e.addEventListener("pointerup", p), e.addEventListener("pointercancel", p), e.addEventListener("lostpointercapture", p), r.addEventListener("timeupdate", function() {
    if (i) {
      s !== null && o(s);
      return;
    }
    u() && o(r.currentTime / r.duration);
  }), r.addEventListener("loadedmetadata", function() {
    if (a !== null && u()) {
      var t = a;
      a = null, r.currentTime = t * r.duration, o(t);
      return;
    }
    u() && !r.paused && o(r.currentTime / r.duration);
  });
  function c() {
    i || a !== null || (s = null, e.style.setProperty("--mp-progress", "0%"), d && (d.style.width = "0%"), e.setAttribute("aria-valuenow", "0"), l && (l.textContent = "0:00"));
  }
  r.addEventListener("loadstart", c), r.addEventListener("emptied", c), r.addEventListener("loadedmetadata", c), c();
})();
