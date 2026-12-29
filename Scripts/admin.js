/* ============================================================
   Content manager for the Supabase card system (admin.html).
   Sign in -> add, edit, publish/unpublish and delete cards, and
   edit the built-in cards that are hard-coded in index.html.
   Changes are live on index.html immediately (no redeploy needed).
   ============================================================ */
(function () {
  "use strict";

  var cfg = window.CARDS_CONFIG || {};
  var table = cfg.table || "cards";
  var overridesTable = cfg.overridesTable || "card_overrides";
  var bucket = cfg.bucket || "card-images";
  var client = null;

  /* Edit state */
  var editingKind = null; /* "dynamic" | "builtin" | null */
  var editingId = null;
  var editingKey = null;
  var originalImages = [];
  var existingImages = [];

  /* Built-in cards (the ones hard-coded in index.html) */
  var builtinCards = [];
  var builtinLoaded = false;
  var overridesByKey = {};
  var overridesError = null;

  /* Image editor state while a built-in card is being edited */
  var builtinImageItems = [];
  var builtinImageSeq = 0;

  /* Which signed-in user the lists are currently loaded for */
  var loadedFor = null;

  var els = {
    setup: document.getElementById("setup-panel"),
    login: document.getElementById("login-panel"),
    admin: document.getElementById("admin-panel"),
    listPanel: document.getElementById("list-panel"),
    loginForm: document.getElementById("login-form"),
    loginError: document.getElementById("login-error"),
    email: document.getElementById("email"),
    password: document.getElementById("password"),
    signOut: document.getElementById("signout-btn"),
    form: document.getElementById("card-form"),
    formTitle: document.getElementById("form-panel-title"),
    formHint: document.getElementById("card-form-hint"),
    title: document.getElementById("card-title"),
    body: document.getElementById("card-body"),
    imagesField: document.getElementById("card-images-field"),
    dynamicImagesAdd: document.getElementById("dynamic-images-add"),
    builtinImagesEditor: document.getElementById("builtin-images-editor"),
    builtinImagesList: document.getElementById("builtin-images-list"),
    builtinImagesFiles: document.getElementById("builtin-images-files"),
    builtinImageUrl: document.getElementById("builtin-image-url"),
    builtinImageCaption: document.getElementById("builtin-image-caption"),
    builtinImageAddUrl: document.getElementById("builtin-image-add-url"),
    linkFields: document.getElementById("card-link-fields"),
    link: document.getElementById("card-link"),
    linkLabel: document.getElementById("card-link-label"),
    sort: document.getElementById("card-sort"),
    sortHint: document.getElementById("card-sort-hint"),
    published: document.getElementById("card-published"),
    files: document.getElementById("card-images"),
    existing: document.getElementById("card-existing-images"),
    submit: document.getElementById("card-submit"),
    cancel: document.getElementById("card-cancel"),
    reset: document.getElementById("card-reset"),
    status: document.getElementById("form-status"),
    builtinList: document.getElementById("builtin-list"),
    list: document.getElementById("card-list"),
    emailLabel: document.getElementById("signed-in-as")
  };

  if (!window.supabase || !window.supabase.createClient) {
    showOnly("setup");
    setSetupText(
      "The Supabase library could not be loaded. Check your internet connection and reload this page."
    );
    return;
  }

  if (!isConfigured()) {
    showOnly("setup");
    return;
  }

  client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);

  client.auth.getSession().then(function (result) {
    var session = result && result.data && result.data.session;
    render(session);
  });

  client.auth.onAuthStateChange(function (_event, session) {
    render(session);
  });

  if (els.loginForm) els.loginForm.addEventListener("submit", onLogin);
  if (els.signOut) els.signOut.addEventListener("click", onSignOut);
  if (els.form) els.form.addEventListener("submit", onSubmit);
  if (els.cancel) els.cancel.addEventListener("click", onCancel);
  if (els.reset) els.reset.addEventListener("click", onResetBuiltin);
  if (els.builtinImagesFiles) els.builtinImagesFiles.addEventListener("change", onBuiltinFilesPicked);
  if (els.builtinImageAddUrl) els.builtinImageAddUrl.addEventListener("click", onBuiltinAddUrl);
  [els.builtinImageUrl, els.builtinImageCaption].forEach(function (input) {
    if (!input) return;
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        onBuiltinAddUrl();
      }
    });
  });

  function isConfigured() {
    var url = String(cfg.supabaseUrl || "");
    var key = String(cfg.supabaseAnonKey || "");
    return (
      url &&
      key &&
      url.indexOf("YOUR-PROJECT") === -1 &&
      key.indexOf("PASTE") === -1
    );
  }

  function setSetupText(message) {
    var slot = document.getElementById("setup-message");
    if (slot) slot.textContent = message;
  }

  function showOnly(name) {
    ["setup", "login", "admin"].forEach(function (key) {
      var el = els[key];
      if (el) el.hidden = key !== name;
    });
    if (els.listPanel) els.listPanel.hidden = name !== "admin";
    if (els.signOut) els.signOut.hidden = name !== "admin";
    var workspace = document.getElementById("admin-workspace");
    if (workspace) workspace.hidden = name !== "admin";
  }

  function render(session) {
    if (session && session.user) {
      showOnly("admin");
      if (els.emailLabel) els.emailLabel.textContent = session.user.email || "";
      var userKey = String(session.user.id || session.user.email || "admin");
      if (loadedFor !== userKey) {
        loadedFor = userKey;
        loadAll();
      }
    } else {
      loadedFor = null;
      showOnly("login");
      if (els.emailLabel) els.emailLabel.textContent = "";
    }
  }

  function loadAll() {
    return Promise.all([loadBuiltins(), loadCards()]);
  }

  function onLogin(event) {
    event.preventDefault();
    setLoginError("");
    var button = els.loginForm.querySelector("button[type=submit]");
    if (button) button.disabled = true;

    client.auth
      .signInWithPassword({
        email: els.email.value.trim(),
        password: els.password.value
      })
      .then(function (result) {
        if (result.error) throw result.error;
        els.loginForm.reset();
      })
      .catch(function (err) {
        setLoginError(err && err.message ? err.message : "Could not sign in.");
      })
      .then(function () {
        if (button) button.disabled = false;
      });
  }

  function onSignOut() {
    resetForm();
    client.auth.signOut();
  }

  function setLoginError(message) {
    if (!els.loginError) return;
    els.loginError.textContent = message;
    els.loginError.hidden = !message;
  }

  function setStatus(message, kind) {
    if (!els.status) return;
    els.status.textContent = message;
    els.status.className = "admin-status" + (kind ? " " + kind : "");
    els.status.hidden = !message;
  }

  function clearStatus() {
    setStatus("", "");
  }

  function errorMessage(err, fallback) {
    var msg = err && err.message ? err.message : fallback;
    if (/card_overrides/i.test(msg) && /(does not exist|schema cache|not find)/i.test(msg)) {
      msg += " — run supabase/setup.sql in the Supabase SQL Editor first.";
    }
    return msg;
  }

  function onSubmit(event) {
    event.preventDefault();
    handleSubmit();
  }

  async function handleSubmit() {
    if (editingKind === "builtin") {
      await handleBuiltinSubmit();
      return;
    }
    await handleDynamicSubmit();
  }

  /* ---------- cards added in the Content manager (Supabase table) ---------- */

  async function handleDynamicSubmit() {
    var title = els.title.value.trim();
    if (!title) {
      setStatus("A title is required.", "err");
      return;
    }

    var link = els.link.value.trim();
    var linkLabel = els.linkLabel.value.trim();
    if (link && !/^https?:\/\//i.test(link)) {
      setStatus("The link must start with http:// or https://", "err");
      return;
    }

    var files = els.files && els.files.files ? Array.prototype.slice.call(els.files.files) : [];
    var wasEditing = editingKind === "dynamic" && !!editingId;
    var newUrls = [];

    els.submit.disabled = true;
    setStatus(wasEditing ? "Saving changes…" : "Uploading images…", "info");

    try {
      newUrls = await uploadImages(files);

      var payload = {
        title: title,
        body: els.body.value.trim(),
        images: existingImages.concat(newUrls),
        link_url: link || null,
        link_label: linkLabel || null,
        sort_order: parseInt(els.sort.value, 10) || 100,
        published: !!els.published.checked
      };

      setStatus(wasEditing ? "Saving changes…" : "Saving card…", "info");

      var result;
      if (wasEditing) {
        result = await client.from(table).update(payload).eq("id", editingId);
      } else {
        result = await client.from(table).insert(payload);
      }
      if (result.error) throw result.error;

      if (wasEditing) await removeRemovedImages();

      resetForm();
      setStatus(
        wasEditing
          ? "Card updated. The changes are live on the site now."
          : "Card added. It is live on the site now.",
        "ok"
      );
      await loadCards();
    } catch (err) {
      /* Do not leave newly uploaded, unreferenced images behind on failure. */
      await removeStorageUrls(newUrls);
      setStatus(err && err.message ? err.message : "Could not save the card.", "err");
    } finally {
      els.submit.disabled = false;
    }
  }

  async function uploadImages(files) {
    var urls = [];
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      if (!/^image\//i.test(file.type)) continue;
      var ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      var path = Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
      var result = await client.storage
        .from(bucket)
        .upload(path, file, { cacheControl: "31536000", upsert: false, contentType: file.type });
      if (result.error) throw result.error;
      var pub = client.storage.from(bucket).getPublicUrl(path);
      urls.push(pub.data.publicUrl);
    }
    return urls;
  }

  /* ---------- built-in cards (overrides for index.html) ---------- */

  async function loadBuiltins() {
    if (!els.builtinList) return;
    if (!builtinCards.length) {
      els.builtinList.innerHTML = '<p class="admin-empty">Loading…</p>';
    }

    try {
      if (!builtinLoaded) {
        var response = await fetch("index.html", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load index.html (HTTP " + response.status + ").");
        var html = await response.text();
        var doc = new DOMParser().parseFromString(html, "text/html");
        var co = window.CardOverrides;
        if (!co) throw new Error("card-overrides.js did not load.");
        builtinCards = co.findSections(doc).map(function (section) {
          return co.extract(section);
        });
        builtinLoaded = true;
      }

      var result = await client.from(overridesTable).select("*");
      if (result.error) {
        overridesError = result.error;
        overridesByKey = {};
      } else {
        overridesError = null;
        overridesByKey = {};
        (result.data || []).forEach(function (row) {
          if (row && row.card_key) overridesByKey[row.card_key] = row;
        });
      }
      renderBuiltinList();
    } catch (err) {
      els.builtinList.innerHTML = "";
      var p = document.createElement("p");
      p.className = "admin-status err";
      p.textContent = errorMessage(err, "Could not load built-in cards.");
      els.builtinList.appendChild(p);
    }
  }

  function renderBuiltinList() {
    if (!els.builtinList) return;
    els.builtinList.innerHTML = "";

    if (overridesError) {
      var warn = document.createElement("p");
      warn.className = "admin-status err";
      warn.textContent =
        "Saved edits could not be loaded (" +
        errorMessage(overridesError, "unknown error") +
        "). Built-in cards are shown with their original content; editing will work after the table is created.";
      els.builtinList.appendChild(warn);
    }

    if (!builtinCards.length) {
      var empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "No built-in cards were found in index.html.";
      els.builtinList.appendChild(empty);
      return;
    }

    builtinCards.forEach(function (builtin) {
      var override = overridesByKey[builtin.key] || null;

      var row = document.createElement("article");
      row.className = "admin-card-row";
      row.setAttribute("data-card-id", builtin.key);

      var thumb = document.createElement("div");
      thumb.className = "admin-card-thumb";
      thumb.textContent = "built-in";

      var info = document.createElement("div");
      info.className = "admin-card-info";
      var h3 = document.createElement("h3");
      h3.textContent = (override && override.title) || builtin.title || builtin.key;

      var meta = document.createElement("p");
      meta.className = "meta";
      var parts = ["Built-in"];
      parts.push(override ? (override.published === false ? "Hidden" : "Visible") : "Visible");
      if (override && override.sort_order != null) parts.push("position " + override.sort_order);
      else parts.push("original position");
      if (override && Array.isArray(override.images)) parts.push("custom images");
      parts.push(override ? "edited" : "original");
      meta.textContent = parts.join(" · ");

      info.appendChild(h3);
      info.appendChild(meta);

      var actions = document.createElement("div");
      actions.className = "admin-card-actions";

      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "admin-btn small";
      edit.textContent = "Edit";
      edit.addEventListener("click", function () {
        startEditBuiltin(builtin, override);
      });
      actions.appendChild(edit);

      if (override) {
        var reset = document.createElement("button");
        reset.type = "button";
        reset.className = "admin-btn danger small";
        reset.textContent = "Reset";
        reset.title = "Restore the original title, text and images";
        reset.addEventListener("click", function () {
          resetBuiltin(builtin.key, reset);
        });
        actions.appendChild(reset);
      }

      row.appendChild(thumb);
      row.appendChild(info);
      row.appendChild(actions);
      els.builtinList.appendChild(row);
    });

    markEditingRow();
  }

  function startEditBuiltin(builtin, override) {
    editingKind = "builtin";
    editingId = null;
    editingKey = builtin.key;
    originalImages = [];
    existingImages = [];

    els.title.value = override && override.title != null ? override.title : builtin.title || "";
    els.body.value = override && override.body != null ? override.body : builtin.body || "";
    els.link.value = "";
    els.linkLabel.value = "";
    els.sort.value = override && override.sort_order != null ? String(override.sort_order) : "";
    els.published.checked = override ? override.published !== false : true;
    if (els.files) els.files.value = "";

    if (els.imagesField) els.imagesField.hidden = false;
    if (els.dynamicImagesAdd) els.dynamicImagesAdd.hidden = true;
    if (els.builtinImagesEditor) els.builtinImagesEditor.hidden = false;
    if (els.linkFields) els.linkFields.hidden = true;
    if (els.body) {
      els.body.disabled = !builtin.hasBody;
      els.body.placeholder = builtin.hasBody
        ? "Leave a blank line between paragraphs."
        : "This card has no paragraph text to edit.";
    }
    if (els.sort) els.sort.placeholder = "Original";
    if (els.sortHint) {
      els.sortHint.textContent = "Leave blank to keep its original place. Lower numbers come first.";
    }
    if (els.formHint) {
      els.formHint.hidden = false;
      els.formHint.textContent =
        "Built-in card: you can edit its title, paragraph text, images, visibility and position. " +
        "Images can be replaced, captioned, reordered, removed or added; replaced/added images are uploaded to Supabase Storage. " +
        "Edited paragraphs become plain text, untouched paragraphs keep their formatting, and Reset to original restores everything.";
    }
    if (els.reset) els.reset.hidden = !override;

    clearBuiltinImageItems();
    builtinImageItems = buildBuiltinImageItems(builtin, override);
    if (els.builtinImagesFiles) els.builtinImagesFiles.value = "";
    if (els.builtinImageUrl) els.builtinImageUrl.value = "";
    if (els.builtinImageCaption) els.builtinImageCaption.value = "";

    if (els.formTitle) els.formTitle.textContent = "Edit built-in card";
    els.submit.textContent = "Save changes";
    if (els.cancel) els.cancel.hidden = false;
    clearStatus();
    renderExistingImages();
    renderBuiltinImages();
    markEditingRow();
    scrollToForm();
  }

  function findBuiltin(key) {
    for (var i = 0; i < builtinCards.length; i++) {
      if (builtinCards[i].key === key) return builtinCards[i];
    }
    return null;
  }

  async function handleBuiltinSubmit() {
    if (!editingKey) return;
    var key = editingKey;
    var title = els.title.value.trim();
    if (!title) {
      setStatus("A title is required.", "err");
      return;
    }

    var sortRaw = els.sort.value.trim();
    var sortOrder = null;
    if (sortRaw !== "") {
      var parsed = Number(sortRaw);
      if (!isFinite(parsed) || Math.floor(parsed) !== parsed) {
        setStatus("Position must be a whole number, or left blank to keep the original place.", "err");
        return;
      }
      sortOrder = parsed;
    }

    var builtin = findBuiltin(key);
    var hasBody = builtin ? builtin.hasBody : true;
    var imagesChanged = builtin ? !builtinImagesMatchOriginal(builtin) : false;

    var payload = {
      card_key: key,
      title: title,
      body: hasBody ? els.body.value.trim() : null,
      images: null,
      published: !!els.published.checked,
      sort_order: sortOrder,
      updated_at: new Date().toISOString()
    };

    els.submit.disabled = true;
    setStatus(
      imagesChanged && builtinImageItems.some(function (item) { return item.file; })
        ? "Uploading images…"
        : "Saving changes…",
      "info"
    );

    var uploadedUrls = [];
    try {
      var entries = null;
      if (imagesChanged) {
        var uploadedByUid = {};
        for (var f = 0; f < builtinImageItems.length; f++) {
          var item = builtinImageItems[f];
          if (!item.file) continue;
          var urls = await uploadImages([item.file]);
          if (!urls.length) continue;
          uploadedByUid[item.uid] = urls[0];
          uploadedUrls.push(urls[0]);
        }
        entries = [];
        builtinImageItems.forEach(function (item) {
          var src = item.file ? uploadedByUid[item.uid] : String(item.src || "").trim();
          if (!src) return;
          if (item.ref != null) {
            entries.push({
              ref: item.ref,
              src: src,
              caption: item.caption || "",
              alt: item.alt || ""
            });
          } else {
            entries.push({
              src: src,
              caption: item.caption || "",
              alt: item.alt || ""
            });
          }
        });
        payload.images = entries;
        setStatus("Saving changes…", "info");
      }

      var result = await client
        .from(overridesTable)
        .upsert(payload, { onConflict: "card_key" });
      if (result.error) throw result.error;

      /* Clean up Supabase-hosted images that were used by the previous
         override but are no longer referenced after this save. */
      var oldOverride = overridesByKey[key] || null;
      var oldUrls = collectStorageUrls(oldOverride && oldOverride.images);
      var newUrls = collectStorageUrls(entries);
      var obsolete = oldUrls.filter(function (url) {
        return newUrls.indexOf(url) === -1;
      });
      if (obsolete.length) await removeStorageUrls(obsolete);

      resetForm();
      setStatus("Built-in card updated. The changes are live on the site now.", "ok");
      await loadBuiltins();
    } catch (err) {
      await removeStorageUrls(uploadedUrls);
      setStatus(errorMessage(err, "Could not save the built-in card."), "err");
    } finally {
      els.submit.disabled = false;
    }
  }

  async function onResetBuiltin() {
    if (editingKind !== "builtin" || !editingKey) return;
    await resetBuiltin(editingKey, els.reset);
  }

  async function resetBuiltin(key, button) {
    if (!window.confirm("Restore this built-in card to its original title, text and images?")) return;
    if (button) button.disabled = true;
    try {
      var oldOverride = overridesByKey[key] || null;
      var result = await client.from(overridesTable).delete().eq("card_key", key);
      if (result.error) throw result.error;

      var oldUrls = collectStorageUrls(oldOverride && oldOverride.images);
      if (oldUrls.length) await removeStorageUrls(oldUrls);

      if (editingKind === "builtin" && editingKey === key) resetForm();
      setStatus("Built-in card restored to its original content.", "ok");
      await loadBuiltins();
    } catch (err) {
      setStatus(errorMessage(err, "Could not reset the built-in card."), "err");
      if (button) button.disabled = false;
    }
  }

  /* ---------- form helpers ---------- */

  function startEdit(card) {
    editingKind = "dynamic";
    editingId = card.id;
    editingKey = null;
    originalImages = Array.isArray(card.images) ? card.images.filter(isString) : [];
    existingImages = originalImages.slice();

    els.title.value = card.title || "";
    els.body.value = card.body || "";
    els.link.value = card.link_url || "";
    els.linkLabel.value = card.link_label || "";
    els.sort.value = card.sort_order == null ? "100" : String(card.sort_order);
    els.published.checked = card.published !== false;
    if (els.files) els.files.value = "";

    if (els.imagesField) els.imagesField.hidden = false;
    if (els.dynamicImagesAdd) els.dynamicImagesAdd.hidden = false;
    if (els.builtinImagesEditor) els.builtinImagesEditor.hidden = true;
    clearBuiltinImageItems();
    if (els.linkFields) els.linkFields.hidden = false;
    if (els.body) {
      els.body.disabled = false;
      els.body.placeholder = "Leave a blank line between paragraphs.";
    }
    if (els.sort) els.sort.placeholder = "";
    if (els.sortHint) els.sortHint.textContent = "Lower numbers appear first.";
    if (els.formHint) {
      els.formHint.hidden = true;
      els.formHint.textContent = "";
    }
    if (els.reset) els.reset.hidden = true;

    if (els.formTitle) els.formTitle.textContent = "Edit card";
    els.submit.textContent = "Save changes";
    if (els.cancel) els.cancel.hidden = false;
    clearStatus();
    renderExistingImages();
    markEditingRow();
    scrollToForm();
  }

  function onCancel() {
    resetForm();
    clearStatus();
  }

  function resetForm() {
    editingKind = null;
    editingId = null;
    editingKey = null;
    originalImages = [];
    existingImages = [];
    if (els.form) els.form.reset();
    if (els.body) {
      els.body.disabled = false;
      els.body.placeholder = "Leave a blank line between paragraphs.";
    }
    if (els.imagesField) els.imagesField.hidden = false;
    if (els.dynamicImagesAdd) els.dynamicImagesAdd.hidden = false;
    if (els.builtinImagesEditor) els.builtinImagesEditor.hidden = true;
    clearBuiltinImageItems();
    if (els.linkFields) els.linkFields.hidden = false;
    if (els.sort) {
      els.sort.value = "100";
      els.sort.placeholder = "";
    }
    if (els.sortHint) els.sortHint.textContent = "Lower numbers appear first.";
    if (els.published) els.published.checked = true;
    if (els.files) els.files.value = "";
    if (els.formHint) {
      els.formHint.hidden = true;
      els.formHint.textContent = "";
    }
    if (els.reset) els.reset.hidden = true;
    if (els.formTitle) els.formTitle.textContent = "Add card";
    if (els.submit) els.submit.textContent = "Add card";
    if (els.cancel) els.cancel.hidden = true;
    renderExistingImages();
    markEditingRow();
  }

  function scrollToForm() {
    if (!els.title) return;
    if (els.title.scrollIntoView) {
      try {
        els.title.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) {
        els.title.scrollIntoView();
      }
    }
    if (els.title.focus) {
      try {
        els.title.focus({ preventScroll: true });
      } catch (err) {
        els.title.focus();
      }
    }
  }

  function renderExistingImages() {
    if (!els.existing) return;
    els.existing.innerHTML = "";
    if (!existingImages.length) {
      els.existing.hidden = true;
      return;
    }
    els.existing.hidden = false;

    existingImages.forEach(function (url) {
      var tile = document.createElement("div");
      tile.className = "admin-image";

      var img = document.createElement("img");
      img.src = url;
      img.alt = "Current image";
      img.loading = "lazy";

      var remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove this image");
      remove.title = "Remove this image (applies when you save)";
      remove.textContent = "×";
      remove.addEventListener("click", function () {
        existingImages = existingImages.filter(function (u) {
          return u !== url;
        });
        renderExistingImages();
      });

      tile.appendChild(img);
      tile.appendChild(remove);
      els.existing.appendChild(tile);
    });
  }

  async function removeRemovedImages() {
    var removed = originalImages.filter(function (url) {
      return existingImages.indexOf(url) === -1;
    });
    await removeStorageUrls(removed);
  }

  /* ---------- images for built-in cards ---------- */

  function clearBuiltinImageItems() {
    builtinImageItems.forEach(revokeBuiltinPreview);
    builtinImageItems = [];
  }

  function revokeBuiltinPreview(item) {
    if (!item || !item.previewUrl) return;
    try {
      URL.revokeObjectURL(item.previewUrl);
    } catch (err) {
      /* ignore */
    }
    item.previewUrl = null;
  }

  function makeBuiltinImageItem(fields) {
    return {
      uid: "bimg-" + ++builtinImageSeq,
      ref: fields.ref != null ? String(fields.ref) : null,
      kind: fields.kind || (fields.ref != null ? "tile" : "new"),
      src: fields.src || "",
      caption: fields.caption || "",
      alt: fields.alt || "",
      file: null,
      previewUrl: null
    };
  }

  function buildBuiltinImageItems(builtin, override) {
    var originals = Array.isArray(builtin.images) ? builtin.images : [];
    var saved = override && Array.isArray(override.images) ? override.images : null;
    var items = [];

    if (!saved) {
      originals.forEach(function (orig) {
        items.push(
          makeBuiltinImageItem({
            ref: orig.id,
            kind: orig.kind,
            src: orig.src,
            caption: orig.caption,
            alt: orig.alt
          })
        );
      });
      return items;
    }

    var byId = {};
    originals.forEach(function (orig) {
      byId[orig.id] = orig;
    });
    var used = {};

    saved.forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;
      if (entry.ref != null) {
        var orig = byId[String(entry.ref)];
        if (!orig || used[orig.id]) return;
        used[orig.id] = true;
        items.push(
          makeBuiltinImageItem({
            ref: orig.id,
            kind: orig.kind,
            src: entry.src != null && isSafeImageSrc(entry.src) ? String(entry.src).trim() : orig.src,
            caption: entry.caption != null ? String(entry.caption) : orig.caption,
            alt: entry.alt != null ? String(entry.alt) : orig.alt
          })
        );
      } else if (isSafeImageSrc(entry.src)) {
        items.push(
          makeBuiltinImageItem({
            ref: null,
            kind: "new",
            src: String(entry.src).trim(),
            caption: entry.caption != null ? String(entry.caption) : "",
            alt: entry.alt != null ? String(entry.alt) : ""
          })
        );
      }
    });

    return items;
  }

  function builtinImagesMatchOriginal(builtin) {
    var originals = Array.isArray(builtin.images) ? builtin.images : [];
    if (builtinImageItems.length !== originals.length) return false;
    for (var i = 0; i < originals.length; i++) {
      var item = builtinImageItems[i];
      var orig = originals[i];
      if (!item || item.file) return false;
      if (item.ref !== orig.id) return false;
      if (item.kind !== orig.kind) return false;
      if (String(item.src || "").trim() !== String(orig.src || "").trim()) return false;
      if (String(item.caption || "") !== String(orig.caption || "")) return false;
      if (String(item.alt || "") !== String(orig.alt || "")) return false;
    }
    return true;
  }

  function renderBuiltinImages() {
    if (!els.builtinImagesList) return;
    els.builtinImagesList.innerHTML = "";

    if (!builtinImageItems.length) {
      var empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "No images on this card yet. Add some below.";
      els.builtinImagesList.appendChild(empty);
      return;
    }

    builtinImageItems.forEach(function (item, index) {
      var row = document.createElement("div");
      row.className = "admin-image-item";
      row.setAttribute("data-image-uid", item.uid);

      var thumb = document.createElement("div");
      thumb.className = "admin-image-item-thumb";
      var img = document.createElement("img");
      img.src = item.previewUrl || item.src;
      img.alt = "";
      img.loading = "lazy";
      thumb.appendChild(img);

      var body = document.createElement("div");
      body.className = "admin-image-item-body";

      if (item.kind !== "avatar") {
        var captionInput = document.createElement("input");
        captionInput.type = "text";
        captionInput.value = item.caption || "";
        captionInput.placeholder = "Caption (shown in the lightbox)";
        captionInput.setAttribute("aria-label", "Caption for image " + (index + 1));
        captionInput.addEventListener("input", function () {
          item.caption = captionInput.value;
        });
        body.appendChild(captionInput);
      }

      var altInput = document.createElement("input");
      altInput.type = "text";
      altInput.value = item.alt || "";
      altInput.placeholder = item.kind === "avatar" ? "Alt text for the profile picture" : "Alt text (accessibility)";
      altInput.setAttribute("aria-label", "Alt text for image " + (index + 1));
      altInput.addEventListener("input", function () {
        item.alt = altInput.value;
      });
      body.appendChild(altInput);

      if (item.file) {
        var note = document.createElement("p");
        note.className = "admin-image-item-note";
        note.textContent = "Will upload on save: " + item.file.name;
        body.appendChild(note);
      } else if (item.kind === "avatar") {
        var avatarNote = document.createElement("p");
        avatarNote.className = "admin-image-item-note";
        avatarNote.textContent = "Profile picture";
        body.appendChild(avatarNote);
      }

      var actions = document.createElement("div");
      actions.className = "admin-image-item-actions";

      var up = document.createElement("button");
      up.type = "button";
      up.className = "admin-btn small";
      up.textContent = "↑";
      up.title = "Move earlier";
      up.setAttribute("aria-label", "Move image " + (index + 1) + " earlier");
      var prevItem = builtinImageItems[index - 1];
      up.disabled = index === 0 || item.kind === "avatar" || (prevItem && prevItem.kind === "avatar");
      up.addEventListener("click", function () {
        moveBuiltinImage(item.uid, -1);
      });
      actions.appendChild(up);

      var down = document.createElement("button");
      down.type = "button";
      down.className = "admin-btn small";
      down.textContent = "↓";
      down.title = "Move later";
      down.setAttribute("aria-label", "Move image " + (index + 1) + " later");
      var nextItem = builtinImageItems[index + 1];
      down.disabled = index === builtinImageItems.length - 1 || item.kind === "avatar" || (nextItem && nextItem.kind === "avatar");
      down.addEventListener("click", function () {
        moveBuiltinImage(item.uid, 1);
      });
      actions.appendChild(down);

      var replaceBtn = document.createElement("button");
      replaceBtn.type = "button";
      replaceBtn.className = "admin-btn small";
      replaceBtn.textContent = "Replace image…";
      var replaceFile = document.createElement("input");
      replaceFile.type = "file";
      replaceFile.accept = "image/*";
      replaceFile.hidden = true;
      replaceFile.addEventListener("change", function () {
        var file = replaceFile.files && replaceFile.files[0];
        if (!file) return;
        if (!/^image\//i.test(file.type)) {
          setStatus("Please choose an image file.", "err");
          return;
        }
        revokeBuiltinPreview(item);
        item.file = file;
        item.previewUrl = URL.createObjectURL(file);
        item.src = item.previewUrl;
        renderBuiltinImages();
      });
      replaceBtn.addEventListener("click", function () {
        replaceFile.click();
      });
      actions.appendChild(replaceBtn);
      actions.appendChild(replaceFile);

      var removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "admin-btn danger small";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", function () {
        removeBuiltinImage(item.uid);
      });
      actions.appendChild(removeBtn);

      body.appendChild(actions);
      row.appendChild(thumb);
      row.appendChild(body);
      els.builtinImagesList.appendChild(row);
    });
  }

  function onBuiltinFilesPicked() {
    if (!els.builtinImagesFiles) return;
    var files = Array.prototype.slice.call(els.builtinImagesFiles.files || []);
    var added = 0;
    files.forEach(function (file) {
      if (!/^image\//i.test(file.type)) return;
      var baseName = file.name.replace(/\.[^.]+$/, "");
      var item = makeBuiltinImageItem({
        ref: null,
        kind: "new",
        src: "",
        caption: "",
        alt: baseName
      });
      item.file = file;
      item.previewUrl = URL.createObjectURL(file);
      item.src = item.previewUrl;
      builtinImageItems.push(item);
      added++;
    });
    els.builtinImagesFiles.value = "";
    if (!added) {
      setStatus("Please choose image files.", "err");
      return;
    }
    clearStatus();
    renderBuiltinImages();
  }

  function onBuiltinAddUrl() {
    if (!els.builtinImageUrl) return;
    var src = els.builtinImageUrl.value.trim();
    if (!src) {
      setStatus("Paste an image URL or path first, or use the file picker above.", "err");
      return;
    }
    if (!isSafeImageSrc(src)) {
      setStatus("Enter a valid image URL or path (https://… or Images/file.webp).", "err");
      return;
    }
    var caption = els.builtinImageCaption ? els.builtinImageCaption.value.trim() : "";
    builtinImageItems.push(
      makeBuiltinImageItem({
        ref: null,
        kind: "new",
        src: src,
        caption: caption,
        alt: caption
      })
    );
    els.builtinImageUrl.value = "";
    if (els.builtinImageCaption) els.builtinImageCaption.value = "";
    clearStatus();
    renderBuiltinImages();
  }

  function moveBuiltinImage(uid, delta) {
    var index = -1;
    for (var i = 0; i < builtinImageItems.length; i++) {
      if (builtinImageItems[i].uid === uid) {
        index = i;
        break;
      }
    }
    if (index === -1) return;
    var next = index + delta;
    if (next < 0 || next >= builtinImageItems.length) return;
    var item = builtinImageItems[index];
    var other = builtinImageItems[next];
    if (item.kind === "avatar" || other.kind === "avatar") return;
    builtinImageItems[index] = other;
    builtinImageItems[next] = item;
    renderBuiltinImages();
  }

  function removeBuiltinImage(uid) {
    var next = [];
    builtinImageItems.forEach(function (item) {
      if (item.uid === uid) revokeBuiltinPreview(item);
      else next.push(item);
    });
    builtinImageItems = next;
    renderBuiltinImages();
  }

  function isSafeImageSrc(value) {
    if (typeof value !== "string") return false;
    var src = value.trim();
    if (!src) return false;
    if (/^(https?:)?\/\//i.test(src)) return true;
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return false;
    return true;
  }

  function collectStorageUrls(images) {
    var urls = [];
    if (!Array.isArray(images)) return urls;
    images.forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;
      if (typeof entry.src !== "string") return;
      if (storagePath(entry.src)) urls.push(entry.src);
    });
    return urls;
  }

  async function removeStorageUrls(urls) {
    if (!urls || !urls.length) return;
    var paths = urls.map(storagePath).filter(Boolean);
    if (!paths.length) return;
    try {
      await client.storage.from(bucket).remove(paths);
    } catch (err) {
      /* Cleanup is best effort; the card itself was already saved. */
    }
  }

  /* ---------- list of cards added in the Content manager ---------- */

  async function loadCards() {
    if (!els.list) return;
    if (!els.list.querySelector(".admin-card-row")) {
      els.list.innerHTML = '<p class="admin-empty">Loading…</p>';
    }

    try {
      var result = await client
        .from(table)
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      if (result.error) throw result.error;
      renderList(result.data || []);
    } catch (err) {
      els.list.innerHTML = "";
      var p = document.createElement("p");
      p.className = "admin-status err";
      p.textContent = err && err.message ? err.message : "Could not load cards.";
      els.list.appendChild(p);
    }
  }

  function renderList(cards) {
    els.list.innerHTML = "";
    if (!cards.length) {
      var empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "No cards yet. Add your first one.";
      els.list.appendChild(empty);
      return;
    }

    cards.forEach(function (card) {
      var row = document.createElement("article");
      row.className = "admin-card-row";
      row.setAttribute("data-card-id", String(card.id || ""));

      var thumb = document.createElement("div");
      thumb.className = "admin-card-thumb";
      var first = Array.isArray(card.images) ? card.images[0] : null;
      if (first) {
        var img = document.createElement("img");
        img.src = first;
        img.alt = "";
        img.loading = "lazy";
        thumb.appendChild(img);
      } else {
        thumb.textContent = "no image";
      }

      var info = document.createElement("div");
      info.className = "admin-card-info";
      var h3 = document.createElement("h3");
      h3.textContent = card.title || "Untitled";

      var imageCount = Array.isArray(card.images) ? card.images.length : 0;
      var meta = document.createElement("p");
      meta.className = "meta";
      meta.textContent =
        (card.published ? "Published" : "Draft") +
        " · position " +
        (card.sort_order == null ? 100 : card.sort_order) +
        " · " +
        imageCount +
        (imageCount === 1 ? " image" : " images");
      info.appendChild(h3);
      info.appendChild(meta);

      var actions = document.createElement("div");
      actions.className = "admin-card-actions";

      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "admin-btn small";
      edit.textContent = "Edit";
      edit.addEventListener("click", function () {
        startEdit(card);
      });

      var del = document.createElement("button");
      del.type = "button";
      del.className = "admin-btn danger small";
      del.textContent = "Delete";
      del.addEventListener("click", function () {
        if (!window.confirm('Delete "' + (card.title || "Untitled") + '"?')) return;
        del.disabled = true;
        deleteCard(card).then(function (ok) {
          if (ok) {
            if (editingKind === "dynamic" && editingId === card.id) resetForm();
            loadCards();
          } else {
            del.disabled = false;
          }
        });
      });

      actions.appendChild(edit);
      actions.appendChild(del);

      row.appendChild(thumb);
      row.appendChild(info);
      row.appendChild(actions);
      els.list.appendChild(row);
    });

    markEditingRow();
  }

  function markEditingRow() {
    var activeKey =
      editingKind === "builtin" && editingKey
        ? String(editingKey)
        : editingKind === "dynamic" && editingId
        ? String(editingId)
        : null;

    [els.builtinList, els.list].forEach(function (list) {
      if (!list) return;
      Array.prototype.forEach.call(list.querySelectorAll(".admin-card-row"), function (row) {
        row.classList.toggle("editing", !!activeKey && row.getAttribute("data-card-id") === activeKey);
      });
    });
  }

  async function deleteCard(card) {
    try {
      var result = await client.from(table).delete().eq("id", card.id);
      if (result.error) throw result.error;
      var paths = (Array.isArray(card.images) ? card.images : []).map(storagePath).filter(Boolean);
      if (paths.length) {
        try {
          await client.storage.from(bucket).remove(paths);
        } catch (err) {
          /* The card is gone even if an old image could not be cleaned up. */
        }
      }
      return true;
    } catch (err) {
      setStatus(err && err.message ? err.message : "Could not delete the card.", "err");
      return false;
    }
  }

  function storagePath(url) {
    var marker = "/storage/v1/object/public/" + bucket + "/";
    var index = String(url).indexOf(marker);
    return index === -1 ? null : String(url).slice(index + marker.length);
  }

  function isString(value) {
    return typeof value === "string" && value.length > 0;
  }
})();
