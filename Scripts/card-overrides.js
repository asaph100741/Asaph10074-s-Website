/* ============================================================
   Edits for the built-in cards that live in index.html.

   The built-in cards keep their original markup (images, music
   player, skill bars, popups ...). An admin edit is stored as an
   override row in Supabase (table card_overrides) and applied on
   top of the existing card when the page loads:

     - title       replaces the text in the card heading (icons stay)
     - body        replaces / adds / removes the paragraph text
     - elements    edits / removes / adds lists, code snippets, videos,
                   buttons, tags, skill bars, nested headings and
                   music-player text; also stores the card heading (h2)
                   icon + colors as an entry with type "heading-appearance"
     - images      replaces / removes / reorders / adds content images
     - published   false hides the card
     - sort_order  moves the card among its built-in siblings

   The site header is stored as the special override row with
   card_key "site-header" (title, motto in body, header images, and
   an optional elements object with a custom header icon + colors).

   Loaded by index.html (before cards.js) and by admin.html.
   ============================================================ */
(function () {
  "use strict";

  var SLOT_BASE = 1000000;

  window.CardOverrides = {
    findSections: findSections,
    extract: extract,
    extractHeader: extractHeader,
    applyTitle: applyTitle,
    applyBody: applyBody,
    applyElements: applyElements,
    applyImages: applyImages,
    applyHeader: applyHeader,
    applyHeadingAppearance: applyHeadingAppearance,
    clearHeadingAppearance: clearHeadingAppearance,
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
      }),
      elements: elementSlots(section).map(publicElement)
    };
  }

  function extractHeader(root) {
    var scope = root || document;
    var header = scope.querySelector("header.site-header");
    if (!header) return null;
    var h1 = header.querySelector("h1");
    var motto = header.querySelector(".header-motto");
    return {
      key: "site-header",
      title: h1 ? normalizeText(h1.textContent) : "",
      body: motto ? normalizeText(motto.textContent) : "",
      hasBody: !!motto,
      isHeader: true,
      images: headerImageSlots(header).map(function (slot) {
        return {
          id: slot.id,
          kind: slot.kind,
          src: slot.src,
          caption: slot.caption,
          alt: slot.alt
        };
      }),
      elements: []
    };
  }

  function applyAll(overrides) {
    if (!Array.isArray(overrides) || !overrides.length) return 0;

    var applied = 0;
    var sortRows = [];

    overrides.forEach(function (row) {
      if (!row || !row.card_key) return;

      if (String(row.card_key) === "site-header") {
        applied += applyHeader(row);
        return;
      }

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

      if (Array.isArray(row.elements) && applyElements(section, row.elements)) {
        applied++;
      }

      if (Array.isArray(row.elements)) {
        var headingSettings = headingAppearanceFromElements(row.elements);
        var headingEl = getTitleEl(section);
        if (headingEl && applyHeadingAppearance(headingEl, headingSettings)) {
          applied++;
        }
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
      appendParagraphsAtEnd(section, incoming.slice(existing.length));
      changed = true;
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
    appendParagraphsAtEnd(section, incoming);
  }

  /* New paragraphs are added at the end of the card's text area, never inside
     nested blocks (the MSERT quote, the ExplorerPatcher registry column ...). */
  function appendParagraphsAtEnd(section, texts) {
    var body = getWindowBody(section);
    var container = body.querySelector(".gallery-description") || body;
    var isGallery = container.classList.contains("gallery-description");
    texts.forEach(function (text) {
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
      /* Keep script.js updateProfilePicture() from overwriting a custom
         header/about image when the theme is switched. */
      slot.img.setAttribute("data-image-override", "true");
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
    if (slot.kind === "header") {
      if (slot.img && slot.img.parentNode) slot.img.parentNode.removeChild(slot.img);
      return;
    }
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

  /* ---------- card elements (lists, snippets, videos, buttons, ...) ---------- */

  function isOverrideAdded(node) {
    if (!node) return false;
    if (node.nodeType !== 1) return false;
    if (node.hasAttribute && node.hasAttribute("data-card-override-added")) return true;
    return !!(node.closest && node.closest("[data-card-override-added]"));
  }

  function nextElementId(slots) {
    return "el-" + slots.length;
  }

  function elementSlots(section) {
    var body = getWindowBody(section);
    var mainTitle = getTitleEl(section);
    var slots = [];
    var nodes = body.querySelectorAll(
      "h2.section-title, ul, pre.reg-snippet, iframe, .win-iso-btn, .about-tags, .skills-list, .music-info"
    );

    Array.prototype.forEach.call(nodes, function (node) {
      if (isOverrideAdded(node)) return;

      if (node.tagName === "H2") {
        if (node === mainTitle) return;
        slots.push({
          id: nextElementId(slots),
          type: "heading",
          node: node,
          text: graphicText(node)
        });
        return;
      }

      if (node.tagName === "UL") {
        slots.push({
          id: nextElementId(slots),
          type: "list",
          node: node,
          items: listItemTexts(node)
        });
        return;
      }

      if (node.tagName === "PRE") {
        slots.push({
          id: nextElementId(slots),
          type: "snippet",
          node: node,
          text: normalizeSnippetText(node.textContent)
        });
        return;
      }

      if (node.tagName === "IFRAME") {
        var wrap = node.closest ? node.closest(".nxt-video") : null;
        slots.push({
          id: nextElementId(slots),
          type: "video",
          node: node,
          container: wrap || node,
          iframe: node,
          src: normalizeVideoSrc(node.getAttribute("src") || "")
        });
        return;
      }

      if (node.classList.contains("win-iso-btn")) {
        slots.push({
          id: nextElementId(slots),
          type: "button",
          node: node,
          label: normalizeText(node.textContent),
          url: String(node.getAttribute("data-card-button-url") || "").trim()
        });
        return;
      }

      if (node.classList.contains("about-tags")) {
        slots.push({
          id: nextElementId(slots),
          type: "tags",
          node: node,
          items: tagTexts(node)
        });
        return;
      }

      if (node.classList.contains("skills-list")) {
        slots.push({
          id: nextElementId(slots),
          type: "skills",
          node: node,
          items: extractSkillItems(node)
        });
        return;
      }

      if (node.classList.contains("music-info")) {
        var labelEl = node.querySelector(".song-title");
        var artistEl = node.querySelector(".artist");
        slots.push({
          id: nextElementId(slots),
          type: "music",
          node: node,
          label: labelEl ? normalizeText(labelEl.textContent) : "",
          artist: artistEl ? normalizeText(artistEl.textContent) : ""
        });
      }
    });

    return slots;
  }

  function publicElement(slot) {
    var out = { id: slot.id, type: slot.type };
    if (slot.type === "list" || slot.type === "tags") {
      out.items = slot.items.slice();
    } else if (slot.type === "snippet" || slot.type === "heading") {
      out.text = slot.text;
    } else if (slot.type === "video") {
      out.src = slot.src;
    } else if (slot.type === "button") {
      out.label = slot.label;
      out.url = slot.url;
    } else if (slot.type === "skills") {
      out.items = slot.items.map(function (item) {
        return { title: item.title, level: item.level };
      });
    } else if (slot.type === "music") {
      out.label = slot.label;
      out.artist = slot.artist;
    }
    return out;
  }

  function graphicText(el) {
    var out = "";
    Array.prototype.forEach.call(el.childNodes, function (child) {
      if (child.nodeType === 3) {
        out += child.nodeValue;
      } else if (child.nodeType === 1) {
        var tag = child.tagName;
        if (tag === "IMG" || tag === "SVG" || tag === "PICTURE") return;
        if (child.querySelector && child.querySelector("img,svg,picture")) out += graphicText(child);
        else out += child.textContent;
      }
    });
    return normalizeText(out);
  }

  function setTextPreservingGraphics(el, text) {
    var keep = [];
    Array.prototype.forEach.call(el.childNodes, function (node) {
      if (node.nodeType === 1 && (node.tagName === "IMG" || node.tagName === "SVG" || node.tagName === "PICTURE")) {
        keep.push(node);
      }
    });
    el.textContent = "";
    keep.forEach(function (node) {
      el.appendChild(node);
    });
    if (text) {
      el.appendChild(document.createTextNode((keep.length ? " " : "") + text));
    }
  }

  function listItemText(li) {
    var clone = li.cloneNode(true);
    var junk = clone.querySelectorAll(
      ".msdos-shots, .gallery-item-enhanced, .gallery-item, .gallery-overlay, img, svg, picture"
    );
    Array.prototype.forEach.call(junk, function (node) {
      if (node.parentNode) node.parentNode.removeChild(node);
    });
    return normalizeText(clone.textContent);
  }

  function listItemTexts(ul) {
    var out = [];
    Array.prototype.forEach.call(ul.children, function (child) {
      if (child.tagName !== "LI") return;
      var text = listItemText(child);
      if (text) out.push(text);
    });
    return out;
  }

  function setListItemText(li, text) {
    /* Keep embedded screenshots in place. The text of the item stays in front
       of them, where it originally was. */
    var keepSelector = ".msdos-shots, .gallery-item-enhanced, .gallery-item, .gallery-overlay, img, svg, picture";
    var firstKeep = null;
    Array.prototype.slice.call(li.childNodes).forEach(function (node) {
      if (node.nodeType === 1 && node.matches && node.matches(keepSelector)) {
        if (!firstKeep) firstKeep = node;
        return;
      }
      li.removeChild(node);
    });
    if (text) {
      var textNode = document.createTextNode(text);
      if (firstKeep && firstKeep.parentNode === li) li.insertBefore(textNode, firstKeep);
      else li.appendChild(textNode);
    }
  }

  function applyListItems(ul, requestedItems, originalItems) {
    var next = cleanStringArray(requestedItems);
    if (arraysEqual(next, originalItems)) return false;

    var items = [];
    Array.prototype.forEach.call(ul.children, function (child) {
      if (child.tagName === "LI") items.push(child);
    });

    if (!next.length) {
      if (ul.parentNode) ul.parentNode.removeChild(ul);
      return true;
    }

    var shared = Math.min(items.length, next.length);
    for (var i = 0; i < shared; i++) {
      if (normalizeText(listItemText(items[i])) !== next[i]) setListItemText(items[i], next[i]);
    }
    for (var r = items.length - 1; r >= next.length; r--) {
      if (items[r].parentNode) items[r].parentNode.removeChild(items[r]);
    }
    for (var a = items.length; a < next.length; a++) {
      var li = document.createElement("li");
      li.textContent = next[a];
      ul.appendChild(li);
    }
    return true;
  }

  function tagTexts(container) {
    var out = [];
    Array.prototype.forEach.call(container.children, function (child) {
      if (!child.classList || !child.classList.contains("about-tag")) return;
      var text = normalizeText(child.textContent);
      if (text) out.push(text);
    });
    return out;
  }

  function setTagText(span, text) {
    var keep = [];
    Array.prototype.forEach.call(span.childNodes, function (node) {
      if (node.nodeType === 1 && (node.tagName === "IMG" || node.tagName === "SVG" || node.tagName === "PICTURE")) {
        keep.push(node);
      }
    });
    span.textContent = "";
    keep.forEach(function (node) {
      span.appendChild(node);
    });
    if (text) span.appendChild(document.createTextNode(text));
  }

  function applyTagItems(container, requestedItems, originalItems) {
    var next = cleanStringArray(requestedItems);
    if (arraysEqual(next, originalItems)) return false;

    var tags = [];
    Array.prototype.forEach.call(container.children, function (child) {
      if (child.classList && child.classList.contains("about-tag")) tags.push(child);
      else if (child.tagName === "SPAN") tags.push(child);
    });

    if (!next.length) {
      if (container.parentNode) container.parentNode.removeChild(container);
      return true;
    }

    var shared = Math.min(tags.length, next.length);
    for (var i = 0; i < shared; i++) {
      if (normalizeText(tags[i].textContent) !== next[i]) setTagText(tags[i], next[i]);
    }
    for (var r = tags.length - 1; r >= next.length; r--) {
      if (tags[r].parentNode) tags[r].parentNode.removeChild(tags[r]);
    }
    for (var a = tags.length; a < next.length; a++) {
      var span = document.createElement("span");
      span.className = "about-tag";
      span.textContent = next[a];
      container.appendChild(span);
    }
    return true;
  }

  function skillTitleSpan(item) {
    var header = item.querySelector(".skill-header");
    if (!header) return null;
    for (var i = 0; i < header.children.length; i++) {
      var child = header.children[i];
      if (child.tagName !== "SPAN") continue;
      if (child.classList.contains("skill-level")) continue;
      return child;
    }
    return null;
  }

  function clampPercent(value) {
    var num = Number(value);
    if (!isFinite(num)) num = 0;
    return Math.max(0, Math.min(100, Math.round(num)));
  }

  function extractSkillItems(container) {
    var out = [];
    Array.prototype.forEach.call(container.children, function (child) {
      if (!child.classList || !child.classList.contains("skill-item")) return;
      var titleSpan = skillTitleSpan(child);
      var levelSpan = child.querySelector(".skill-level");
      var title = titleSpan ? graphicText(titleSpan) : "";
      var level = levelSpan ? clampPercent(String(levelSpan.textContent).replace(/[^0-9.-]/g, "")) : 0;
      out.push({ title: title, level: level });
    });
    return out;
  }

  function normalizeSkillItems(list) {
    if (!Array.isArray(list)) return null;
    var out = [];
    list.forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var title = normalizeText(item.title);
      if (!title) return;
      out.push({ title: title, level: clampPercent(item.level) });
    });
    return out;
  }

  function skillItemsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (normalizeText(a[i].title) !== normalizeText(b[i].title)) return false;
      if (clampPercent(a[i].level) !== clampPercent(b[i].level)) return false;
    }
    return true;
  }

  function updateSkillItem(item, data) {
    var titleSpan = skillTitleSpan(item);
    if (titleSpan && graphicText(titleSpan) !== data.title) {
      setTextPreservingGraphics(titleSpan, data.title);
    }
    var levelSpan = item.querySelector(".skill-level");
    if (levelSpan) levelSpan.textContent = data.level + "%";
    var bar = item.querySelector('[role="progressbar"]');
    if (bar) {
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", "100");
      bar.setAttribute("aria-valuenow", String(data.level));
      var fill = bar.querySelector("div");
      if (fill) fill.style.width = data.level + "%";
    }
  }

  function buildSkillItem(template, data) {
    var item;
    if (template) {
      item = template.cloneNode(true);
    } else {
      item = document.createElement("div");
      item.className = "skill-item";
      item.innerHTML =
        '<div class="skill-header"><span class="skill-title-text"></span>' +
        '<span class="skill-level chroma-text sparkle-rgb" style="--chroma-1: #00b894; --chroma-2: #00a381;"></span></div>' +
        '<div class="win7"><div role="progressbar" class="animate" aria-valuemin="0" aria-valuemax="100">' +
        "<div></div></div></div>";
    }
    var titleSpan = skillTitleSpan(item);
    if (titleSpan) {
      Array.prototype.forEach.call(titleSpan.querySelectorAll("img, svg, picture"), function (node) {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
      titleSpan.textContent = data.title;
    }
    var levelSpan = item.querySelector(".skill-level");
    if (levelSpan) levelSpan.textContent = data.level + "%";
    var bar = item.querySelector('[role="progressbar"]');
    if (bar) {
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", "100");
      bar.setAttribute("aria-valuenow", String(data.level));
      var fill = bar.querySelector("div");
      if (fill) fill.style.width = data.level + "%";
    }
    return item;
  }

  function applySkillItems(container, requestedItems, originalItems) {
    var next = normalizeSkillItems(requestedItems);
    if (!next || skillItemsEqual(next, originalItems)) return false;

    var items = [];
    Array.prototype.forEach.call(container.children, function (child) {
      if (child.classList && child.classList.contains("skill-item")) items.push(child);
    });

    if (!next.length) {
      if (container.parentNode) container.parentNode.removeChild(container);
      return true;
    }

    var template = items.length ? items[0].cloneNode(true) : null;
    var shared = Math.min(items.length, next.length);
    for (var i = 0; i < shared; i++) updateSkillItem(items[i], next[i]);
    for (var r = items.length - 1; r >= next.length; r--) {
      if (items[r].parentNode) items[r].parentNode.removeChild(items[r]);
    }
    for (var a = items.length; a < next.length; a++) {
      container.appendChild(buildSkillItem(template, next[a]));
    }
    return true;
  }

  function applyElements(section, entries) {
    if (!Array.isArray(entries)) return false;

    var slots = elementSlots(section);
    var byId = {};
    slots.forEach(function (slot) {
      byId[slot.id] = slot;
    });

    var used = {};
    var added = [];
    var changed = false;

    entries.forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;
      if (entry.type === "heading-appearance") return;

      if (entry.ref != null) {
        var slot = byId[String(entry.ref)];
        if (!slot || used[slot.id]) return;
        used[slot.id] = true;
        if (applyElementChanges(slot, entry, section)) changed = true;
        return;
      }

      var node = createAddedElement(entry, section);
      if (node) {
        added.push(node);
        changed = true;
      }
    });

    slots.forEach(function (slot) {
      if (used[slot.id]) return;
      removeElementSlot(slot);
      changed = true;
    });

    if (added.length) {
      var body = getWindowBody(section);
      var host = body.querySelector(".card-override-added-elements");
      if (!host) {
        host = document.createElement("div");
        host.className = "card-override-added-elements";
        host.setAttribute("data-card-override-added", "true");
        body.appendChild(host);
      }
      added.forEach(function (node) {
        host.appendChild(node);
      });
    }

    if (changed) section.setAttribute("data-card-elements-applied", "true");
    return changed;
  }

  function applyElementChanges(slot, entry, section) {
    if (slot.type === "list") {
      var listItems = Array.isArray(entry.items) ? entry.items : slot.items;
      return applyListItems(slot.node, listItems, slot.items);
    }

    if (slot.type === "snippet") {
      var snippet = entry.text != null ? normalizeSnippetText(entry.text) : slot.text;
      if (snippet === slot.text) return false;
      if (!snippet) {
        if (slot.node.parentNode) slot.node.parentNode.removeChild(slot.node);
        return true;
      }
      slot.node.textContent = snippet;
      return true;
    }

    if (slot.type === "video") {
      var src = normalizeVideoSrc(entry.src);
      if (src === slot.src) return false;
      if (!src) {
        if (slot.container && slot.container.parentNode) slot.container.parentNode.removeChild(slot.container);
        return true;
      }
      slot.iframe.setAttribute("src", src);
      return true;
    }

    if (slot.type === "heading") {
      var text = entry.text != null ? normalizeText(entry.text) : slot.text;
      if (text === slot.text) return false;
      if (!text) {
        if (slot.node.parentNode) slot.node.parentNode.removeChild(slot.node);
        return true;
      }
      setTextPreservingGraphics(slot.node, text);
      return true;
    }

    if (slot.type === "button") {
      var currentLabel = normalizeText(slot.node.textContent);
      var nextLabel = entry.label != null ? normalizeText(entry.label) : slot.label;
      var nextUrl = entry.url != null ? sanitizeHttpUrl(entry.url) : slot.url;
      var changed = false;
      if (nextLabel && nextLabel !== currentLabel) {
        setButtonLabel(slot.node, nextLabel);
        changed = true;
      }
      if (nextUrl !== slot.url) {
        if (nextUrl) {
          var replacement = createButton(nextLabel || "Open link", nextUrl, slot.node.className);
          if (slot.node.id) replacement.id = slot.node.id;
          if (slot.node.parentNode) slot.node.parentNode.replaceChild(replacement, slot.node);
          slot.node = replacement;
          slot.url = nextUrl;
          changed = true;
        } else if (slot.url) {
          slot.node.removeAttribute("data-card-button-url");
          slot.url = "";
          changed = true;
        }
      }
      return changed;
    }

    if (slot.type === "tags") {
      var tagItems = Array.isArray(entry.items) ? entry.items : slot.items;
      return applyTagItems(slot.node, tagItems, slot.items);
    }

    if (slot.type === "skills") {
      var skillItems = Array.isArray(entry.items) ? entry.items : slot.items;
      return applySkillItems(slot.node, skillItems, slot.items);
    }

    if (slot.type === "music") {
      var changedMusic = false;
      var nextMusicLabel = entry.label != null ? normalizeText(entry.label) : slot.label;
      var nextArtist = entry.artist != null ? normalizeText(entry.artist) : slot.artist;
      var labelEl = slot.node.querySelector(".song-title");
      var artistEl = slot.node.querySelector(".artist");
      if (labelEl && nextMusicLabel !== slot.label) {
        labelEl.textContent = nextMusicLabel;
        changedMusic = true;
      }
      if (artistEl && nextArtist !== slot.artist) {
        artistEl.textContent = nextArtist;
        changedMusic = true;
      }
      return changedMusic;
    }

    return false;
  }

  function removeElementSlot(slot) {
    if (slot.type === "video") {
      if (slot.container && slot.container.parentNode) slot.container.parentNode.removeChild(slot.container);
      return;
    }
    if (slot.type === "button") {
      var parent = slot.node.parentNode;
      if (parent) {
        parent.removeChild(slot.node);
        if (
          parent.classList &&
          parent.classList.contains("windows-iso-buttons") &&
          !parent.querySelector("button")
        ) {
          if (parent.parentNode) parent.parentNode.removeChild(parent);
        }
      }
      return;
    }
    if (slot.node && slot.node.parentNode) slot.node.parentNode.removeChild(slot.node);
  }

  function createAddedElement(entry, section) {
    var type = String(entry.type || "");
    var wrapper = null;

    if (type === "list") {
      var items = cleanStringArray(entry.items);
      if (!items.length) return null;
      var ul = document.createElement("ul");
      ul.className = "about-bio card-override-added-list";
      ul.style.margin = "8px 0";
      ul.style.paddingLeft = "24px";
      items.forEach(function (text) {
        var li = document.createElement("li");
        li.textContent = text;
        ul.appendChild(li);
      });
      wrapper = ul;
    } else if (type === "snippet") {
      var snippet = normalizeSnippetText(entry.text);
      if (!snippet) return null;
      var pre = document.createElement("pre");
      pre.className = "reg-snippet";
      pre.textContent = snippet;
      wrapper = pre;
    } else if (type === "heading") {
      var headingText = normalizeText(entry.text);
      if (!headingText) return null;
      var h2 = document.createElement("h2");
      h2.className = "section-title card-override-heading";
      h2.textContent = headingText;
      wrapper = h2;
    } else if (type === "video") {
      var videoSrc = normalizeVideoSrc(entry.src);
      if (!videoSrc) return null;
      var videoWrap = document.createElement("div");
      videoWrap.className = "nxt-video";
      var iframe = document.createElement("iframe");
      iframe.setAttribute("src", videoSrc);
      iframe.setAttribute("title", "Embedded video");
      iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
      iframe.setAttribute("allowfullscreen", "");
      iframe.setAttribute("loading", "lazy");
      iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      videoWrap.appendChild(iframe);
      wrapper = videoWrap;
    } else if (type === "button") {
      var label = normalizeText(entry.label);
      var url = sanitizeHttpUrl(entry.url);
      if (!label) label = "Open link";
      if (!url) return null;
      var row = document.createElement("div");
      row.className = "windows-iso-buttons";
      row.appendChild(createButton(label, url, "win-iso-btn win-iso-btn-primary"));
      wrapper = row;
    } else if (type === "tags") {
      var tagItems = cleanStringArray(entry.items);
      if (!tagItems.length) return null;
      var tags = document.createElement("div");
      tags.className = "about-tags";
      tagItems.forEach(function (text) {
        var span = document.createElement("span");
        span.className = "about-tag";
        span.textContent = text;
        tags.appendChild(span);
      });
      wrapper = tags;
    } else if (type === "skills") {
      var skillItems = normalizeSkillItems(entry.items);
      if (!skillItems || !skillItems.length) return null;
      var existingList = section ? getWindowBody(section).querySelector(".skills-list .skill-item") : null;
      var template = existingList ? existingList.cloneNode(true) : null;
      var list = document.createElement("div");
      list.className = "skills-list";
      skillItems.forEach(function (data) {
        list.appendChild(buildSkillItem(template, data));
      });
      wrapper = list;
    }

    if (wrapper) wrapper.setAttribute("data-card-override-added", "true");
    return wrapper;
  }

  function setButtonLabel(node, label) {
    node.textContent = label;
  }

  function createButton(label, url, className) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = className || "win-iso-btn win-iso-btn-primary";
    button.textContent = label || "Open link";
    button.setAttribute("data-card-button-url", url);
    button.addEventListener("click", function (event) {
      event.preventDefault();
      window.open(url, "_blank", "noopener");
    });
    return button;
  }

  function normalizeSnippetText(value) {
    return String(value == null ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/^\s+|\s+$/g, "");
  }

  function normalizeVideoSrc(value) {
    var src = String(value == null ? "" : value).trim();
    if (!src || !/^https?:\/\//i.test(src)) return "";
    var match = src.match(
      /(?:youtube\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i
    );
    if (match) return "https://www.youtube.com/embed/" + match[1];
    return src;
  }

  function sanitizeHttpUrl(value) {
    var src = String(value == null ? "" : value).trim();
    if (!src) return "";
    return /^https?:\/\//i.test(src) ? src : "";
  }

  function cleanStringArray(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (value) {
      var text = normalizeText(value);
      if (text) out.push(text);
    });
    return out;
  }

  function arraysEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  /* ---------- card heading (h2) appearance ---------- */

  function headingAppearanceFromElements(entries) {
    if (!Array.isArray(entries)) return null;
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      if (entry && typeof entry === "object" && entry.type === "heading-appearance") {
        return entry;
      }
    }
    return null;
  }

  function headingIconRadius(shape) {
    if (shape === "circle") return "50%";
    if (shape === "square") return "0";
    return "6px";
  }

  function clampHeadingIconSize(value) {
    var num = Number(value);
    if (!isFinite(num)) num = 30;
    return Math.max(16, Math.min(96, Math.round(num)));
  }

  function restoreHiddenHeadingGraphics(h2) {
    var hidden = h2.querySelectorAll('[data-card-heading-icon-hidden="true"]');
    Array.prototype.forEach.call(hidden, function (node) {
      var prev = node.getAttribute("data-card-heading-icon-prev-display");
      var prevPriority = node.getAttribute("data-card-heading-icon-prev-priority") || "";
      if (prev) node.style.setProperty("display", prev, prevPriority);
      else node.style.removeProperty("display");
      node.removeAttribute("data-card-heading-icon-hidden");
      node.removeAttribute("data-card-heading-icon-prev-display");
      node.removeAttribute("data-card-heading-icon-prev-priority");
    });
  }

  function clearHeadingAppearance(h2) {
    if (!h2) return false;
    var had = false;

    var icons = h2.querySelectorAll('img.card-heading-icon[data-card-heading-icon="true"]');
    Array.prototype.forEach.call(icons, function (node) {
      if (node.parentNode) node.parentNode.removeChild(node);
      had = true;
    });

    if (h2.hasAttribute("data-card-heading-appearance")) {
      h2.removeAttribute("data-card-heading-appearance");
      had = true;
    }
    if (h2.hasAttribute("data-card-heading-custom-icon")) {
      h2.removeAttribute("data-card-heading-custom-icon");
      had = true;
    }

    restoreHiddenHeadingGraphics(h2);

    h2.style.removeProperty("background");
    h2.style.removeProperty("border-color");
    h2.style.removeProperty("color");
    return had;
  }

  function applyHeadingAppearance(h2, settings) {
    if (!h2) return false;
    clearHeadingAppearance(h2);

    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return false;
    var applied = false;

    var colors = settings.colors;
    if (colors && typeof colors === "object" && !Array.isArray(colors)) {
      var bgTop = normalizeHexColor(colors.bgTop);
      var bgBottom = normalizeHexColor(colors.bgBottom);
      if (bgTop || bgBottom) {
        var top = bgTop || bgBottom;
        var bottom = bgBottom || bgTop;
        h2.style.setProperty(
          "background",
          top === bottom ? top : "linear-gradient(180deg, " + top + " 0%, " + bottom + " 100%)",
          "important"
        );
        applied = true;
      }

      var border = normalizeHexColor(colors.border);
      if (border) {
        h2.style.setProperty("border-color", border, "important");
        applied = true;
      }

      var titleColor = normalizeHexColor(colors.title);
      if (titleColor) {
        h2.style.setProperty("color", titleColor, "important");
        applied = true;
      }
    }

    var icon = settings.icon;
    if (icon && typeof icon === "object" && isSafeImageSrc(icon.src)) {
      /* Hide the theme's own heading icon(s) while the custom icon is active. */
      Array.prototype.forEach.call(h2.children, function (child) {
        if (child.classList && child.classList.contains("card-heading-icon")) return;
        var isGraphic =
          child.tagName === "IMG" || child.tagName === "SVG" || child.tagName === "PICTURE";
        var isGraphicWrapper =
          !isGraphic &&
          child.querySelector &&
          child.querySelector("img,svg,picture") &&
          !normalizeText(child.textContent);
        if (!isGraphic && !isGraphicWrapper) return;
        if (child.getAttribute("data-card-heading-icon-hidden") === "true") return;
        child.setAttribute(
          "data-card-heading-icon-prev-display",
          child.style.getPropertyValue("display")
        );
        child.setAttribute(
          "data-card-heading-icon-prev-priority",
          child.style.getPropertyPriority("display")
        );
        child.setAttribute("data-card-heading-icon-hidden", "true");
        child.style.setProperty("display", "none", "important");
      });

      var img = document.createElement("img");
      img.className = "card-heading-icon";
      img.src = String(icon.src).trim();
      img.alt =
        icon.alt != null && String(icon.alt).trim()
          ? String(icon.alt).trim()
          : "";
      var size = clampHeadingIconSize(icon.size);
      img.width = size;
      img.height = size;
      img.style.setProperty("width", size + "px", "important");
      img.style.setProperty("height", size + "px", "important");
      img.style.setProperty("margin-left", "0", "important");
      img.style.setProperty("margin-right", "6px", "important");
      img.style.setProperty("vertical-align", "middle");
      img.style.setProperty("flex", "0 0 auto");
      img.style.setProperty("object-fit", "cover");
      img.style.setProperty("border-radius", headingIconRadius(icon.shape));
      img.loading = "eager";
      img.decoding = "async";
      img.setAttribute("data-card-override-added", "true");
      img.setAttribute("data-card-heading-icon", "true");
      h2.setAttribute("data-card-heading-custom-icon", "true");
      if (h2.firstChild) h2.insertBefore(img, h2.firstChild);
      else h2.appendChild(img);
      applied = true;
    }

    if (applied) h2.setAttribute("data-card-heading-appearance", "true");
    return applied;
  }

  /* ---------- site header ---------- */

  function headerRoot() {
    return document.querySelector("header.site-header");
  }

  function headerImageSlots(header) {
    var root = header || headerRoot();
    if (!root) return [];
    var slots = [];
    var img = root.querySelector("#header-avatar, img.site-avatar");
    if (img && !isOverrideAdded(img)) {
      slots.push({
        id: "header-avatar",
        kind: "header",
        src: img.getAttribute("src") || "",
        caption: "",
        alt: img.getAttribute("alt") || "",
        img: img
      });
    }
    return slots;
  }

  function applyHeader(override) {
    var header = headerRoot();
    if (!header || !override) return 0;
    var applied = 0;

    if (override.title != null) {
      var h1 = header.querySelector("h1");
      var title = normalizeText(override.title);
      if (h1 && title && normalizeText(h1.textContent) !== title) {
        h1.textContent = title;
        applied++;
      }
    }

    if (override.body != null) {
      var motto = header.querySelector(".header-motto");
      if (motto) {
        var text = normalizeText(override.body);
        if (normalizeText(motto.textContent) !== text) {
          motto.textContent = text;
          motto.style.display = text ? "" : "none";
          applied++;
        }
      }
    }

    if (Array.isArray(override.images) && applyHeaderImages(header, override.images)) {
      applied++;
    }

    if (applyHeaderAppearance(header, override.elements)) {
      applied++;
    }

    return applied;
  }

  function normalizeHexColor(value) {
    if (typeof value !== "string") return "";
    var v = value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
    if (/^#[0-9a-fA-F]{3}$/.test(v)) {
      return ("#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toLowerCase();
    }
    return "";
  }

  function clampHeaderIconSize(value) {
    var num = Number(value);
    if (!isFinite(num)) num = 60;
    return Math.max(20, Math.min(120, Math.round(num)));
  }

  function headerIconRadius(shape) {
    if (shape === "circle") return "50%";
    if (shape === "square") return "0";
    return "8px";
  }

  function clearHeaderAppearance(header) {
    var icons = header.querySelectorAll('img.site-header-icon[data-header-icon="true"]');
    Array.prototype.forEach.call(icons, function (node) {
      if (node.parentNode) node.parentNode.removeChild(node);
    });

    header.style.removeProperty("background");
    header.style.removeProperty("border-color");

    var titleEls = header.querySelectorAll("h1, .header-title-text");
    Array.prototype.forEach.call(titleEls, function (node) {
      node.style.removeProperty("color");
    });

    var mottoEls = header.querySelectorAll(".header-motto, .header-motto-text");
    Array.prototype.forEach.call(mottoEls, function (node) {
      node.style.removeProperty("color");
    });

    header.removeAttribute("data-card-appearance");
  }

  function applyHeaderAppearance(header, settings) {
    /* The override row always carries the full appearance, so start from
       the theme's original header and apply only what is saved now. */
    clearHeaderAppearance(header);

    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return false;
    var applied = false;

    var colors = settings.colors;
    if (colors && typeof colors === "object" && !Array.isArray(colors)) {
      var bgTop = normalizeHexColor(colors.bgTop);
      var bgBottom = normalizeHexColor(colors.bgBottom);
      if (bgTop || bgBottom) {
        var top = bgTop || bgBottom;
        var bottom = bgBottom || bgTop;
        header.style.setProperty(
          "background",
          top === bottom ? top : "linear-gradient(180deg, " + top + " 0%, " + bottom + " 100%)",
          "important"
        );
        applied = true;
      }

      var border = normalizeHexColor(colors.border);
      if (border) {
        header.style.setProperty("border-color", border, "important");
        applied = true;
      }

      var titleColor = normalizeHexColor(colors.title);
      if (titleColor) {
        var titleEls = header.querySelectorAll("h1, .header-title-text");
        Array.prototype.forEach.call(titleEls, function (node) {
          node.style.setProperty("color", titleColor, "important");
        });
        applied = true;
      }

      var mottoColor = normalizeHexColor(colors.motto);
      if (mottoColor) {
        var mottoEls = header.querySelectorAll(".header-motto, .header-motto-text");
        Array.prototype.forEach.call(mottoEls, function (node) {
          node.style.setProperty("color", mottoColor, "important");
        });
        applied = true;
      }
    }

    var icon = settings.icon;
    if (icon && typeof icon === "object" && isSafeImageSrc(icon.src)) {
      var logo = header.querySelector(".header-logo-text") || header;
      var img = document.createElement("img");
      img.className = "site-header-icon";
      img.src = String(icon.src).trim();
      img.alt =
        icon.alt != null && String(icon.alt).trim()
          ? String(icon.alt).trim()
          : "Website icon";
      var size = clampHeaderIconSize(icon.size);
      img.width = size;
      img.height = size;
      img.style.width = size + "px";
      img.style.height = size + "px";
      img.style.borderRadius = headerIconRadius(icon.shape);
      img.loading = "eager";
      img.decoding = "async";
      img.setAttribute("data-card-override-added", "true");
      img.setAttribute("data-header-icon", "true");
      if (logo.firstChild) logo.insertBefore(img, logo.firstChild);
      else logo.appendChild(img);
      applied = true;
    }

    if (applied) header.setAttribute("data-card-appearance", "true");
    return applied;
  }

  function applyHeaderImages(header, entries) {
    if (!Array.isArray(entries)) return false;

    var slots = headerImageSlots(header);
    var byId = {};
    slots.forEach(function (slot) {
      byId[slot.id] = slot;
    });

    var used = {};
    var sequence = [];
    var changed = false;

    entries.forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;

      if (entry.ref != null) {
        var slot = byId[String(entry.ref)];
        if (!slot || used[slot.id]) return;
        used[slot.id] = true;
        if (applySlotChanges(slot, entry)) changed = true;
        sequence.push(slot.img);
        return;
      }

      if (isSafeImageSrc(entry.src)) {
        sequence.push(createAddedHeaderImage(entry));
        changed = true;
      }
    });

    slots.forEach(function (slot) {
      if (used[slot.id]) return;
      removeSlot(slot);
      changed = true;
    });

    placeHeaderSequence(header, slots, used, sequence);
    return changed;
  }

  function createAddedHeaderImage(entry) {
    var img = document.createElement("img");
    img.className = "site-header-image site-header-added-image";
    img.src = String(entry.src).trim();
    img.alt =
      entry.alt != null && String(entry.alt).trim() ? String(entry.alt).trim() : "Header image";
    img.loading = "lazy";
    img.decoding = "async";
    img.setAttribute("data-card-override-added", "true");
    return img;
  }

  function placeHeaderSequence(header, slots, used, sequence) {
    if (!sequence.length) return;
    var logo = header.querySelector(".header-logo-text") || header;
    var placeholders = [];

    slots.forEach(function (slot) {
      if (!slot.img || !used[slot.id]) return;
      var parent = slot.img.parentNode;
      if (!parent) return;
      var placeholder = document.createComment("header-image-slot");
      parent.insertBefore(placeholder, slot.img);
      placeholders.push(placeholder);
    });

    var anchor = null;
    sequence.forEach(function (node, index) {
      if (index < placeholders.length) {
        var placeholder = placeholders[index];
        if (placeholder.parentNode) placeholder.parentNode.insertBefore(node, placeholder);
      } else if (anchor && anchor.parentNode === logo) {
        logo.insertBefore(node, anchor.nextSibling);
      } else {
        var text = logo.querySelector(".header-text");
        if (text && text.parentNode === logo) logo.insertBefore(node, text);
        else logo.appendChild(node);
      }
      anchor = node;
    });

    placeholders.forEach(function (placeholder) {
      if (placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
    });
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
