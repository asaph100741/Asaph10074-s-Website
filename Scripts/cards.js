/* ============================================================
   Loads cards stored in Supabase and renders them on index.html.

   - Dynamic cards (table "cards") are inserted before the social
     card inside .project-grid.
   - Edits for the hard-coded built-in cards (table "card_overrides")
     are applied on top of the original markup by card-overrides.js.

   Reads public (published) rows only, using the anon/publishable key.
   ============================================================ */
(function () {
  "use strict";

  var cfg = window.CARDS_CONFIG || {};
  var grid = document.querySelector(".project-grid");
  var url = String(cfg.supabaseUrl || "").replace(/\/+$/, "");
  var key = String(cfg.supabaseAnonKey || "");

  if (!grid) return;
  if (!url || !key) return;
  if (url.indexOf("YOUR-PROJECT") !== -1 || key.indexOf("PASTE") !== -1) {
    console.info("[cards] cards-config.js is not filled in yet; skipping Supabase cards.");
    return;
  }

  var table = cfg.table || "cards";
  var overridesTable = cfg.overridesTable || "card_overrides";
  var headers = { apikey: key, Authorization: "Bearer " + key };

  function request(target) {
    return fetch(target, { headers: headers }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }

  /* Dynamic cards added in the admin page. */
  var cardsRequest = request(
    url +
      "/rest/v1/" +
      encodeURIComponent(table) +
      "?select=id,title,body,images,link_url,link_label,sort_order,created_at" +
      "&published=eq.true" +
      "&order=sort_order.asc,created_at.desc"
  ).catch(function (err) {
    console.warn("[cards] Could not load cards from Supabase:", err);
    return [];
  });

  /* Edits for the built-in cards that are hard-coded in index.html.
     If the table has not been created yet this fails quietly and the
     built-in cards simply keep their original content. */
  var overridesRequest = request(
    url +
      "/rest/v1/" +
      encodeURIComponent(overridesTable) +
      "?select=card_key,title,body,images,published,sort_order"
  ).catch(function (err) {
    console.info(
      "[cards] Built-in card edits were not loaded (run supabase/setup.sql if this persists):",
      err
    );
    return [];
  });

  Promise.all([cardsRequest, overridesRequest]).then(function (results) {
    var cards = results[0];
    var overrides = results[1];

    /* Run after script.js has initialised the lightbox on the original
       gallery tiles, so newly added tiles are wired up once (by us). */
    whenPageReady(function () {
      applyLoadedCards(cards, overrides);
    });
  });

  function pageReady() {
    var tile = document.querySelector(".gallery-item-enhanced");
    if (!tile) return document.readyState === "complete" || document.readyState === "interactive";
    return !!tile.querySelector(".gallery-skeleton");
  }

  function whenPageReady(fn) {
    if (pageReady()) {
      fn();
      return;
    }
    if (document.readyState === "complete") {
      fn();
      return;
    }
    document.addEventListener("DOMContentLoaded", fn, { once: true });
  }

  function applyLoadedCards(cards, overrides) {
    if (window.CardOverrides && Array.isArray(overrides) && overrides.length) {
      try {
        window.CardOverrides.applyAll(overrides);
      } catch (err) {
        console.warn("[cards] Could not apply built-in card edits:", err);
      }
    }

    if (!Array.isArray(cards) || !cards.length) return;

    /* Dynamic cards are inserted directly before the social section's
       wrapper inside .project-grid. */
    var social = document.getElementById("social-media");
    var anchor = social ? social.parentNode : null;
    var container = anchor && anchor.parentNode ? anchor.parentNode : grid;

    cards.forEach(function (card) {
      var node = renderCard(card);
      if (anchor && anchor.parentNode === container) container.insertBefore(node, anchor);
      else container.appendChild(node);
    });

    /* Let the rest of the page know the cards are ready. */
    try {
      document.dispatchEvent(new CustomEvent("cards:loaded", { detail: { count: cards.length } }));
    } catch (err) {
      /* CustomEvent is not required for the cards to work. */
    }
  }

  function renderCard(card) {
    var wrap = document.createElement("div");
    wrap.className = "win7 dynamic-card";

    var section = document.createElement("section");
    section.className = "card wide-card window";
    section.id = "card-" + String(card.id || "").replace(/[^a-zA-Z0-9_-]/g, "");

    var body = document.createElement("div");
    body.className = "window-body has-space";

    var title = document.createElement("h2");
    title.className = "section-title";
    title.textContent = card.title || "Untitled";
    body.appendChild(title);

    String(card.body || "")
      .split(/\n\s*\n/)
      .forEach(function (chunk) {
        var text = chunk.trim();
        if (!text) return;
        var p = document.createElement("p");
        p.className = "about-bio";
        p.textContent = text;
        body.appendChild(p);
      });

    var images = Array.isArray(card.images) ? card.images.filter(isImageUrl) : [];
    if (images.length) body.appendChild(renderGallery(images, card.title));

    if (isHttpUrl(card.link_url)) {
      var row = document.createElement("div");
      row.className = "windows-iso-buttons";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "win-iso-btn win-iso-btn-primary";
      btn.textContent = card.link_label || "Open link";
      btn.addEventListener("click", function () {
        window.open(card.link_url, "_blank", "noopener");
      });
      row.appendChild(btn);
      body.appendChild(row);
    }

    section.appendChild(body);
    wrap.appendChild(section);
    return wrap;
  }

  function renderGallery(images, cardTitle) {
    var gallery = document.createElement("div");
    gallery.className = "image-gallery-enhanced";
    var captions = images.map(function (_, i) {
      return (cardTitle || "Card") + " — image " + (i + 1);
    });

    images.forEach(function (src, index) {
      var item = document.createElement("div");
      item.className = "gallery-item-enhanced";
      item.setAttribute("data-caption", captions[index]);
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.setAttribute("aria-label", "View " + captions[index]);

      var img = document.createElement("img");
      img.src = src;
      img.alt = captions[index];
      img.loading = "lazy";
      img.decoding = "async";

      var skeleton = document.createElement("div");
      skeleton.className = "gallery-skeleton";
      item.appendChild(img);
      item.appendChild(skeleton);

      function markLoaded() {
        skeleton.classList.add("loaded");
      }
      if (img.complete) markLoaded();
      else {
        img.addEventListener("load", markLoaded);
        img.addEventListener("error", markLoaded);
      }

      function open() {
        openCardGallery(images, captions, index);
      }
      item.addEventListener("click", open);
      item.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });

      gallery.appendChild(item);
    });

    return gallery;
  }

  /* Reuses the site's existing lightbox (script.js) by pointing its
     "active" image list at this card's images. Falls back to opening
     the image in a new tab if the lightbox is unavailable. */
  function openCardGallery(images, captions, index) {
    try {
      if (typeof window.openModal !== "function") throw new Error("no lightbox");
      activeImages = images;
      activeCaptions = captions;
      var caption = document.getElementById("modal-caption");
      if (caption) caption.style.display = "";
      window.openModal(index);
    } catch (err) {
      window.open(images[index], "_blank", "noopener");
    }
  }

  function isHttpUrl(value) {
    return typeof value === "string" && /^https?:\/\//i.test(value);
  }

  function isImageUrl(value) {
    return isHttpUrl(value);
  }
})();
