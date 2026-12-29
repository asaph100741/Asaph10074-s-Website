(function() {
  "use strict";
  var f = "The Ultimate Microsoft Windows Builds Of The Whole History list/The Ultimate Microsoft Windows Build Of The Whole History list.md", h = encodeURI(f), I = 2e3, s = null, c = null;
  function u(e) {
    return e.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function a(e) {
    return e = e.replace(/`([^`]+)`/g, function(n, t) {
      return "<code>" + t + "</code>";
    }), e = e.replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, function(n, t, i) {
      return '<a href="' + i + '" target="_blank" rel="noopener noreferrer">' + t + "</a>";
    }), e = e.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>"), e = e.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>"), e;
  }
  function y(e) {
    var n = String(e).replace(
      /\r\n/g,
      `
`
    ).split(`
`), t = [], i = null, B = 0, v = 0;
    function l() {
      i && (t.push("</" + i + ">"), i = null);
    }
    for (var g = 0; g < n.length; g++) {
      var r = n[g].trim(), o;
      if (!r) {
        l();
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(r)) {
        l(), t.push("<hr>");
        continue;
      }
      if (o = r.match(/^(#{1,6})\s+(.*)$/), o) {
        l();
        var k = Math.min(o[1].length + 1, 6);
        t.push("<h" + k + ">" + a(u(o[2])) + "</h" + k + ">");
        continue;
      }
      if (r.charAt(0) === ">") {
        l(), t.push("<blockquote>" + a(u(r.replace(/^>\s?/, ""))) + "</blockquote>");
        continue;
      }
      if (o = r.match(/^[-*+]\s+(.*)$/), o) {
        i !== "ul" && (l(), t.push("<ul>"), i = "ul"), v++, t.push("<li>" + a(u(o[1])) + "</li>");
        continue;
      }
      if (o = r.match(/^\d+[.)]\s+(.*)$/), o) {
        i !== "ol" && (l(), t.push("<ol>"), i = "ol"), v++, t.push("<li>" + a(u(o[1])) + "</li>");
        continue;
      }
      l(), B++, t.push('<p class="md-line">' + a(u(r)) + "</p>");
    }
    return l(), {
      html: t.join(`
`),
      lines: B,
      items: v
    };
  }
  function b() {
    return fetch(h, { cache: "no-cache" }).then(function(e) {
      if (!e.ok) throw new Error("HTTP " + e.status);
      return e.text();
    });
  }
  function p() {
    return document.getElementById("builds-modal");
  }
  function C() {
    return document.getElementById("builds-modal-body");
  }
  function m() {
    return document.getElementById("builds-list");
  }
  function w() {
    return document.getElementById("builds-count");
  }
  function L() {
    return document.getElementById("builds-raw-link");
  }
  function E(e) {
    var n = w();
    if (n) {
      var t = e.lines + e.items;
      n.textContent = t + (t === 1 ? " build" : " builds") + " listed";
    }
    var i = L();
    i && (i.href = h, i.title = f);
  }
  function T() {
    var e = p();
    return e ? (e.style.display = "flex", e.setAttribute("aria-hidden", "false"), document.body.style.overflow = "hidden", document.body.classList.add("modal-open"), true) : false;
  }
  function x(e) {
    var n = m();
    return !n || !T() ? false : (n.innerHTML = e.html, E(e), true);
  }
  function H(e) {
    var n = m();
    if (!(!n || !T())) {
      n.innerHTML = "<p><strong>Could not load the list.</strong></p><p>" + u(String(e && e.message ? e.message : e)) + '</p><p class="md-line">Tip: the list needs the site served over http(s) &mdash; if index.html was opened straight from disk (file://), browsers block reading it. Run a local server (e.g. <code>npx serve</code> or the VS Code Live Server).</p>';
      var t = w();
      t && (t.textContent = "List unavailable");
      var i = L();
      i && (i.href = h, i.title = f);
    }
  }
  window.closeBuildsModal = function() {
    d(), s = null;
    var e = p();
    if (e) {
      e.style.display = "none", e.setAttribute("aria-hidden", "true"), document.body.style.overflow = "";
      var n = document.getElementById("modal-box");
      (!n || !n.style.display || n.style.display === "none") && document.body.classList.remove("modal-open");
    }
  };
  function P(e) {
    var n = C(), t = m();
    if (!(!n || !t)) {
      var i = n.scrollTop;
      t.innerHTML = e.html, E(e), n.scrollTop = i;
    }
  }
  function S() {
    var e = p();
    if (!e || e.style.display === "none") {
      d();
      return;
    }
    document.hidden || b().then(function(n) {
      if (n !== s) {
        var t = y(n);
        s = n, P(t);
      }
    }).catch(function() {
    });
  }
  function _() {
    d(), c = setInterval(S, I);
  }
  function d() {
    c && (clearInterval(c), c = null);
  }
  function $() {
    var e = document.getElementById("open-builds-list-btn"), n = e ? e.textContent : "";
    e && (e.disabled = true, e.textContent = "⏳ Loading…"), b().then(function(t) {
      if (s = t, !x(y(t))) {
        d();
        return;
      }
      _();
    }).catch(H).finally(function() {
      e && (e.disabled = false, e.textContent = n);
    });
  }
  document.addEventListener("keydown", function(e) {
    e.key === "Escape" && window.closeBuildsModal();
  });
  function M() {
    var e = document.getElementById("open-builds-list-btn");
    e && e.addEventListener("click", $);
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", M) : M();
})();
