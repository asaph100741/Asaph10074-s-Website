(function() {
  "use strict";
  var i = document.querySelector("#music-card .song-title-row"), a = document.getElementById("mp-carousel-dots"), s = document.querySelector("#music-card .now-playing"), c = document.getElementById("volume-slider");
  if (!i || !s) return;
  function m(t, e) {
    if (e = e || 0, window.__mp) {
      t();
      return;
    }
    e > 80 || setTimeout(function() {
      m(t, e + 1);
    }, 50);
  }
  function v() {
    if (!a) return 0;
    var t = window.__mp.list();
    return a.childElementCount === t.length && a.dataset.count === String(t.length) || (a.textContent = "", a.dataset.count = String(t.length), t.forEach(function(e, n) {
      var r = document.createElement("button");
      r.type = "button", r.className = "mp-carousel-dot", r.setAttribute("role", "tab"), r.setAttribute("aria-selected", "false"), r.setAttribute("aria-label", e.title || "Track " + (n + 1)), r.title = e.title || "", r.addEventListener("click", function() {
        var d = n - window.__mp.index();
        d ? window.__mp.step(d) : i.focus();
      }), a.appendChild(r);
    })), t.length;
  }
  function _() {
    if (!(!a || !window.__mp)) {
      for (var t = window.__mp.index(), e = a.children, n = 0; n < e.length; n++) {
        var r = n === t;
        e[n].setAttribute("aria-selected", r ? "true" : "false"), e[n].tabIndex = r ? 0 : -1;
      }
      var d = e[t];
      d && d.scrollIntoView && d.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  var x = 0.55, b = 0.28, E = 55, l = false, g = 0, h = 0, o = 0, u = null, p = null;
  function L(t) {
    return !!(t && t.closest && t.closest("button, a, input, select, textarea, label"));
  }
  function I() {
    var t = window.__mp ? window.__mp.index() : 0, e = window.__mp ? window.__mp.count() : 1, n = o;
    e > 0 && (t === 0 && o > 0 || t === e - 1 && o < 0) && (n = o * b), s.style.transform = "translate3d(" + (n * x).toFixed(2) + "px,0,0)", i.classList.toggle("mp-swiping", l);
  }
  function y() {
    l = false, o = 0, u = null, s.style.transform = "", i.classList.remove("mp-swiping");
  }
  function M(t) {
    if (!(!window.__mp || L(t.target) || t.button) && (l = true, u = null, o = 0, g = t.clientX, h = t.clientY, p = t.pointerId, s.setPointerCapture))
      try {
        s.setPointerCapture(t.pointerId);
      } catch {
      }
  }
  function C(t) {
    if (l) {
      var e = t.clientX - g, n = t.clientY - h;
      if (u === null) {
        if (Math.abs(e) < 6 && Math.abs(n) < 6) return;
        if (u = Math.abs(e) > Math.abs(n) ? "x" : "y", u === "y") {
          l = false;
          return;
        }
        if (s.setPointerCapture && p !== null)
          try {
            s.setPointerCapture(p);
          } catch {
          }
      }
      u === "x" && (t.preventDefault(), o = e, I());
    }
  }
  function f() {
    if (!l) {
      y();
      return;
    }
    var t = o;
    y(), Math.abs(t) >= E && window.__mp.step(t < 0 ? 1 : -1);
  }
  if (i.addEventListener("pointerdown", M), i.addEventListener("pointermove", C), i.addEventListener("pointerup", f), i.addEventListener("pointercancel", f), i.addEventListener("lostpointercapture", f), i.tabIndex = 0, i.addEventListener("keydown", function(t) {
    if (window.__mp) {
      var e = window.__mp.count(), n = window.__mp.index(), r = true;
      t.key === "ArrowRight" ? window.__mp.step(1) : t.key === "ArrowLeft" ? window.__mp.step(-1) : t.key === "Home" ? window.__mp.step(-n) : t.key === "End" ? window.__mp.step(e - 1 - n) : r = false, r && (t.preventDefault(), t.stopPropagation());
    }
  }), window.MutationObserver && new MutationObserver(function() {
    v(), _();
  }).observe(s, { childList: true, characterData: true, subtree: true }), m(function() {
    v(), _();
  }), c) {
    var w = function() {
      c.style.setProperty("--mp-vol", String(c.value));
    };
    c.addEventListener("input", w), c.addEventListener("change", w), w();
  }
})();
