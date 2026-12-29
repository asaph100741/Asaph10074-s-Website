/* ============================================================
   Edits for the built-in cards that live in index.html.

   The built-in cards keep their original markup (images, music
   player, skill bars, popups ...). An admin edit is stored as an
   override row in Supabase (table card_overrides) and applied on
   top of the existing card when the page loads:

     - title       replaces the text in the card heading (icons stay)
     - body        replaces the card's paragraph text
     - images      replaces / removes / reorders / adds content images
     - published   false hides the card
     - sort_order  moves the card among its built-in siblings

   Loaded by index.html (before cards.js) and by admin.html.
   ============================================================ */
(function () {
  "use strict";

  var SLOT_BASE = 1000000;

  window.CardOverrides = {
    findSections: findSections,
    extract: extract,
    applyTitle: applyTitle,
    applyBody: applyBody,
    applyImages: applyImages,
    applyAll: applyAll
  };

  /* ---------- public API ---------- */

  function findSections(root) {
    var scope = root || document;
    var nodes = scope.querySelectorAll("section.card[id]");
    var out = [];
    Array.prototype.forEach.call(nodes, function (section) {
      if (isBuiltIn(section)) out.push(section);
    });
    return out;
  }

  function extract(section) {
    var titleEl = getTitleEl(section);
    var paragraphs = getParagraphs(section);
    return {
      key: section.id,
      title: titleEl ? normalizeText(titleText(titleEl)) : "",
      body: paragraphs
        .map(function (p) {
          return normalizeText(p.textContent);
        })
        .join("\n\n"),
      hasBody: paragraphs.length > 0,
      images: imageSlots(section).map(function (slot) {
        return {
          id: slot.id,
          kind: slot.kind,
          src: slot.src,
          caption: slot.caption,
          alt: slot.alt
        };
      })
    };
  }

  function applyAll(overrides) {
    if (!Array.isArray(overrides) || !overrides.length) return 0;

    var applied = 0;
    var sortRows = [];

    overrides.forEach(function (row) {
      if (!row || !row.card_key) return;
      var section = document.getElementById(String(row.card_key));
      if (!section || !isBuiltIn(section)) return;

      if (row.title != null) {
        var nextTitle = String(row.title);
        var titleEl = getTitleEl(section);
        if (titleEl && normalizeText(nextTitle) && normalizeText(titleText(titleEl)) !== normalizeText(nextTitle)) {
          setTitle(section, nextTitle);
          applied++;
        }
      }

      if (row.body != null && applyBody(section, row.body)) {
        applied++;
      }

      if (Array.isArray(row.images) && applyImages(section, row.images)) {
        applied++;
      }

      if (row.published === false) {
        var wrap = wrapperFor(section);
        if (wrap && wrap.style.display !== "none") {
          wrap.style.display = "none";
          wrap.setAttribute("data-card-hidden", "true");
          applied++;
        }
      }

      if (row.sort_order != null && isFinite(Number(row.sort_order))) {
        sortRows.push({ section: section, order: Number(row.sort_order) });
      }
    });

    if (sortRows.length) reorder(sortRows);

    try {
      document.dispatchEvent(new CustomEvent("card-overrides:applied", { detail: { count: applied } }));
    } catch (err) {
      /* CustomEvent is optional. */
    }

    return applied;
  }

  /* ---------- built-in card detection ---------- */

  function isBuiltIn(section) {
    if (!section || section.tagName !== "SECTION" || !section.classList.contains("card")) return false;
    if (!section.id) return false;
    if (section.id === "social-media") return false;
    if (section.id.indexOf("card-") === 0) return false;
    if (section.closest && section.closest(".dynamic-card")) return false;
    return true;
  }

  function wrapperFor(section) {
    if (section.parentElement && section.parentElement.classList.contains("win7")) {
      return section.parentElement;
    }
    return section;
  }

  function sectionForWrapper(wrapper) {
    for (var i = 0; i < wrapper.children.length; i++) {
      var child = wrapper.children[i];
      if (child.tagName === "SECTION" && isBuiltIn(child)) return child;
    }
    return null;
  }

  /* ---------- title ---------- */

  function getWindowBody(section) {
    for (var i = 0; i < section.children.length; i++) {
      if (section.children[i].classList.contains("window-body")) return section.children[i];
    }
    return section.querySelector(".window-body") || section;
  }

  function getTitleEl(section) {
    var body = getWindowBody(section);
    for (var i = 0; i < body.children.length; i++) {
      var child = body.children[i];
      if (child.tagName === "H2" && child.classList.contains("section-title")) return child;
    }
    return body.querySelector("h2.section-title");
  }

  function titleText(h2) {
    var out = "";
    for (var i = 0; i < h2.childNodes.length; i++) {
      var child = h2.childNodes[i];
      if (child.nodeType === 3) {
        out += child.nodeValue;
      } else if (child.nodeType === 1) {
        var tag = child.tagName;
        if (tag === "IMG" || tag === "SVG" || tag === "PICTURE") continue;
        if (child.querySelector && child.querySelector("img,svg,picture")) {
          out += titleText(child);
        } else {
          out += child.textContent;
        }
      }
    }
    return out;
  }

  function applyTitle(section, title) {
    var h2 = getTitleEl(section);
    if (!h2) return false;
    var clean = normalizeText(title);
    if (!clean || normalizeText(titleText(h2)) === clean) return false;
    setTitle(section, clean);
    return true;
  }

  function setTitle(section, title) {
    var h2 = getTitleEl(section);
    if (!h2) return false;
    var clean = normalizeText(title);
    if (!clean) return false;

    /* Keep every icon (img/svg and wrappers that contain them) and only
       replace the text next to it. */
    Array.prototype.slice.call(h2.childNodes).forEach(function (child) {
      if (child.nodeType === 3) {
        h2.removeChild(child);
      } else if (child.nodeType === 1) {
        var tag = child.tagName;
        var graphic =
          tag === "IMG" ||
          tag === "SVG" ||
          tag === "PICTURE" ||
          !!(child.querySelector && child.querySelector("img,svg,picture"));
        if (!graphic && normalizeText(child.textContent)) h2.removeChild(child);
      }
    });

    var hasIcon = !!h2.querySelector("img,svg,picture");
    h2.appendChild(document.createTextNode((hasIcon ? " " : "") + clean));
    return true;
  }

  /* ---------- body paragraphs ---------- */

  function getParagraphs(section) {
    var body = getWindowBody(section);
    var nodes = body.querySelectorAll("p.about-bio, .gallery-description p");
    var out = [];
    Array.prototype.forEach.call(nodes, function (node) {
      if (out.indexOf(node) !== -1) return;
      if (!normalizeText(node.textContent)) return;
      out.push(node);
    });
    return out;
  }

  function splitParagraphs(text) {
    return String(text == null ? "" : text)
      .replace(/\r\n?/g, "\n")
      .split(/\n[ \t]*\n+/)
      .map(function (part) {
        return normalizeText(part);
      })
      .filter(Boolean);
  }

  function applyBody(section, bodyText) {
    var incoming = splitParagraphs(bodyText);
    var existing = getParagraphs(section);
    var changed = false;

    if (!existing.length) {
      if (!incoming.length) return false;
      appendNewParagraphs(section, incoming);
      return true;
    }

    var shared = Math.min(existing.length, incoming.length);
    for (var i = 0; i < shared; i++) {
      if (normalizeText(existing[i].textContent) !== incoming[i]) {
        existing[i].textContent = incoming[i];
        changed = true;
      }
    }

    if (incoming.length > existing.length) {
      var last = existing[existing.length - 1];
      var template = last;
      for (var n = existing.length; n < incoming.length; n++) {
        var p = makeParagraph(template, incoming[n]);
        last.parentNode.insertBefore(p, last.nextSibling);
        last = p;
        changed = true;
      }
    } else if (incoming.length < existing.length) {
      for (var r = incoming.length; r < existing.length; r++) {
        if (existing[r].parentNode) existing[r].parentNode.removeChild(existing[r]);
      }
      changed = true;
    }

    return changed;
  }

  function makeParagraph(template, text) {
    var p = document.createElement("p");
    if (template) {
      if (template.className) p.className = template.className;
      else if (!(template.closest && template.closest(".gallery-description"))) p.className = "about-bio";
    } else {
      p.className = "about-bio";
    }
    p.textContent = text;
    return p;
  }

  function appendNewParagraphs(section, incoming) {
    var body = getWindowBody(section);
    var container = body.querySelector(".gallery-description") || body;
    var isGallery = container.classList.contains("gallery-description");
    incoming.forEach(function (text) {
      var p = makeParagraph(null, text);
      if (isGallery) p.className = "";
      container.appendChild(p);
    });
  }

  /* ---------- images ---------- */

  /* Content images of a built-in card: gallery tiles and the About avatar.
     Title icons, music controls and other UI icons are never touched. */
  function imageSlots(section) {
    var body = getWindowBody(section);
    var slots = [];
    var usedIds = {};
    var tiles = body.querySelectorAll(".gallery-item-enhanced, .gallery-item");

    Array.prototype.forEach.call(tiles, function (tile, index) {
      if (tile.hasAttribute("data-card-override-added")) return;
      var img = tile.querySelector("img");
      if (!img) return;

      var base = "pos-" + index;
      var dataIndex = tile.getAttribute("data-index");
      if (dataIndex != null && /^[A-Za-z0-9_-]+$/.test(dataIndex)) {
        base = "idx-" + dataIndex;
      }
      var id = base;
      var suffix = 2;
      while (usedIds[id]) {
        id = base + "-" + suffix;
        suffix++;
      }
      usedIds[id] = true;

      slots.push({
        id: id,
        kind: "tile",
        src: img.getAttribute("src") || "",
        caption: tile.getAttribute("data-caption") || "",
        alt: img.getAttribute("alt") || "",
        tile: tile,
        img: img
      });
    });

    var avatar = body.querySelector("img.about-avatar");
    if (avatar) {
      var avatarId = "avatar";
      var n = 2;
      while (usedIds[avatarId]) {
        avatarId = "avatar-" + n;
        n++;
      }
      usedIds[avatarId] = true;
      slots.push({
        id: avatarId,
        kind: "avatar",
        src: avatar.getAttribute("src") || "",
        caption: "",
        alt: avatar.getAttribute("alt") || "",
        img: avatar
      });
    }

    return slots;
  }

  /* Applies an override.images array. Each entry either references an
     original slot (by id, keeping its place and styling - optionally with a
     new src/caption/alt) or is a newly added image (with its own src).
     Original slots that are not referenced are removed. Null/undefined
     means "keep all original images" and is handled before calling this. */
  function applyImages(section, entries) {
    if (!Array.isArray(entries)) return false;

    var slots = imageSlots(section);
    var byId = {};
    slots.forEach(function (slot) {
      byId[slot.id] = slot;
    });

    var used = {};
    var tileSequence = [];
    var templateTile = null;
    for (var t = 0; t < slots.length; t++) {
      if (slots[t].tile) {
        templateTile = slots[t].tile;
        break;
      }
    }
    var changed = false;

    entries.forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;

      if (entry.ref != null) {
        var slot = byId[String(entry.ref)];
        if (!slot || used[slot.id]) return;
        used[slot.id] = true;
        if (applySlotChanges(slot, entry)) changed = true;
        if (slot.tile) tileSequence.push(slot.tile);
        return;
      }

      if (isSafeImageSrc(entry.src)) {
        tileSequence.push(createAddedTile(entry, templateTile));
        changed = true;
      }
    });

    /* Drop the images that were removed in the admin page. Removing the
       nodes (instead of hiding them) keeps the site's lightbox grouping
       correct, because it counts every gallery tile inside a container. */
    slots.forEach(function (slot) {
      if (used[slot.id]) return;
      removeSlot(slot);
      changed = true;
    });

    placeTileSequence(section, slots, used, tileSequence);

    if (changed) section.setAttribute("data-card-images-applied", "true");
    return changed;
  }

  /* Reorders the tile nodes (kept originals and newly added images) into
     the chosen order, using temporary placeholders at the original tile
     positions. This also works for cards whose tiles live in separate
     containers (the MS-DOS icon list, the two MSERT shot groups) and for
     single-screenshot cards where an extra image is appended after the
     original. Extra tiles beyond the original slot count go after the
     last original slot (or into the card's gallery when all originals
     were removed). */
  function placeTileSequence(section, slots, used, tileSequence) {
    if (!slots.length && !tileSequence.length) return;

    var placeholders = [];
    slots.forEach(function (slot) {
      if (!slot.tile || !used[slot.id]) return;
      var parent = slot.tile.parentNode;
      if (!parent) return;
      var placeholder = document.createComment("card-image-slot");
      parent.insertBefore(placeholder, slot.tile);
      placeholders.push(placeholder);
    });

    tileSequence.forEach(function (node, index) {
      if (index < placeholders.length) {
        var placeholder = placeholders[index];
        if (placeholder.parentNode) placeholder.parentNode.insertBefore(node, placeholder);
      }
    });

    if (tileSequence.length > placeholders.length) {
      var extras = tileSequence.slice(placeholders.length);
      if (placeholders.length) {
        var anchor = placeholders[placeholders.length - 1];
        if (anchor.parentNode) {
          extras.forEach(function (node) {
            anchor.parentNode.insertBefore(node, anchor.nextSibling);
            anchor = node;
          });
        }
      } else {
        var host = addedImageHost(section, slots);
        extras.forEach(function (node) {
          host.appendChild(node);
        });
      }
    }

    placeholders.forEach(function (placeholder) {
      if (placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
    });
  }

  function applySlotChanges(slot, entry) {
    var changed = false;

    if (isSafeImageSrc(entry.src) && String(entry.src).trim() !== slot.src) {
      setImageSource(slot.img, String(entry.src).trim());
      changed = true;
    }

    if (entry.alt != null && String(entry.alt) !== slot.alt) {
      slot.img.setAttribute("alt", String(entry.alt));
      changed = true;
    }

    if (slot.kind === "tile" && entry.caption != null) {
      var caption = String(entry.caption);
      if (caption !== slot.caption) {
        slot.tile.setAttribute("data-caption", caption);
        slot.tile.setAttribute("aria-label", "View " + (caption || "gallery image"));
        var overlay = slot.tile.querySelector(".gallery-caption");
        if (overlay) overlay.textContent = caption;
        changed = true;
      }
    }

    return changed;
  }

  function setImageSource(img, src) {
    img.setAttribute("src", src);
    img.removeAttribute("srcset");
    img.removeAttribute("sizes");
  }

  function removeSlot(slot) {
    if (slot.kind === "avatar") {
      var wrap = slot.img.closest ? slot.img.closest(".about-profile") : null;
      if (wrap && !normalizeText(wrap.textContent) && wrap.querySelectorAll("img").length === 1) {
        wrap.parentNode.removeChild(wrap);
      } else if (slot.img.parentNode) {
        slot.img.parentNode.removeChild(slot.img);
      }
      return;
    }
    if (slot.tile && slot.tile.parentNode) {
      slot.tile.parentNode.removeChild(slot.tile);
    }
  }

  function createAddedTile(entry, templateTile) {
    var caption = entry.caption != null ? String(entry.caption) : "";
    var alt =
      entry.alt != null && String(entry.alt).trim()
        ? String(entry.alt)
        : caption || "Image";

    var tile = document.createElement("div");
    tile.className = "gallery-item-enhanced card-override-added";
    /* Reuse the card's own tile class (ep-shot, msert-shot, msdos-shot ...)
       so the theme CSS styles the new image like its neighbours. */
    if (templateTile && templateTile.classList) {
      Array.prototype.forEach.call(templateTile.classList, function (name) {
        if (name === "gallery-item-enhanced" || name === "gallery-item") return;
        if (name === "card-override-added") return;
        tile.classList.add(name);
      });
    }
    tile.setAttribute("data-card-override-added", "true");
    tile.setAttribute("role", "button");
    tile.setAttribute("tabindex", "0");
    tile.setAttribute("data-caption", caption);
    tile.setAttribute("aria-label", "View " + (caption || "gallery image"));

    var img = document.createElement("img");
    img.src = String(entry.src).trim();
    img.alt = alt;
    img.loading = "lazy";
    img.decoding = "async";
    tile.appendChild(img);

    if (templateTile && templateTile.querySelector(".gallery-overlay")) {
      var overlay = document.createElement("div");
      overlay.className = "gallery-overlay";
      var overlayCaption = document.createElement("span");
      overlayCaption.className = "gallery-caption";
      overlayCaption.textContent = caption;
      overlay.appendChild(overlayCaption);
      tile.appendChild(overlay);
    }

    var skeleton = document.createElement("div");
    skeleton.className = "gallery-skeleton";
    tile.appendChild(skeleton);

    function markLoaded() {
      skeleton.classList.add("loaded");
    }
    if (img.complete) markLoaded();
    else {
      img.addEventListener("load", markLoaded);
      img.addEventListener("error", markLoaded);
    }

    function activate() {
      openAddedTile(tile);
    }
    tile.addEventListener("click", activate);
    tile.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });

    return tile;
  }

  /* Uses the page's own lightbox implementation (script.js), which groups
     tiles by their container at click time, so added tiles participate in
     the same gallery as the original ones. */
  function openAddedTile(tile) {
    try {
      if (typeof window.openGalleryItem === "function") {
        window.openGalleryItem(tile);
        return;
      }
    } catch (err) {
      /* fall through */
    }
    var img = tile.querySelector("img");
    if (img && img.src) window.open(img.src, "_blank", "noopener");
  }

  /* Where newly added images should be placed: the card's existing gallery
     if it has one, otherwise the container of its existing image tiles
     (ep-shots, uwp-shots, msert-shots ...), otherwise a new gallery at the
     end of the card body (About avatar, single screenshot cards, cards that
     had no images at all). */
  function addedImageHost(section, slots) {
    var body = getWindowBody(section);
    var existing = body.querySelector(".image-gallery-enhanced");
    if (existing) return existing;

    for (var i = slots.length - 1; i >= 0; i--) {
      var tile = slots[i].tile;
      var parent = tile && tile.parentNode;
      if (!parent || parent.nodeType !== 1) continue;
      if (parent === body || parent.classList.contains("window-body")) return body;
      return parent;
    }

    var gallery = body.querySelector(".card-override-added-gallery");
    if (gallery) return gallery;
    gallery = document.createElement("div");
    gallery.className = "image-gallery-enhanced card-override-gallery card-override-added-gallery";
    body.appendChild(gallery);
    return gallery;
  }

  /* Uploaded Supabase URLs are http(s); relative paths are also allowed so
     an existing card image can be referenced. Other schemes are rejected. */
  function isSafeImageSrc(value) {
    if (typeof value !== "string") return false;
    var src = value.trim();
    if (!src) return false;
    if (/^(https?:)?\/\//i.test(src)) return true;
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return false;
    return true;
  }

  /* ---------- ordering ---------- */

  function reorder(sortRows) {
    var groups = new Map();
    sortRows.forEach(function (row) {
      var wrapper = wrapperFor(row.section);
      var parent = wrapper.parentNode;
      if (!parent) return;
      if (!groups.has(parent)) groups.set(parent, new Map());
      groups.get(parent).set(row.section.id, row.order);
    });

    groups.forEach(function (orders, parent) {
      var wrappers = Array.prototype.slice.call(parent.children).filter(function (el) {
        if (el.nodeType !== 1) return false;
        if (el.classList.contains("win7") && sectionForWrapper(el)) return true;
        return isBuiltIn(el);
      });
      if (wrappers.length < 2) return;

      var entries = wrappers.map(function (wrapper, index) {
        var section = isBuiltIn(wrapper) ? wrapper : sectionForWrapper(wrapper);
        var order = orders.get(section.id);
        return {
          wrapper: wrapper,
          originalIndex: index,
          key: order != null ? order : SLOT_BASE + index
        };
      });

      entries.sort(function (a, b) {
        return a.key - b.key || a.originalIndex - b.originalIndex;
      });

      var slots = wrappers.map(function (wrapper) {
        var placeholder = document.createComment("card-order-slot");
        parent.insertBefore(placeholder, wrapper);
        parent.removeChild(wrapper);
        return placeholder;
      });

      entries.forEach(function (entry, index) {
        parent.insertBefore(entry.wrapper, slots[index]);
      });

      slots.forEach(function (placeholder) {
        if (placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
      });
    });
  }

  /* ---------- helpers ---------- */

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .replace(/\s+/g, " ")
      .trim();
  }
})();
