/* ============================================================
   Content manager for the Supabase card system (admin.html).
   Sign in -> add, edit, publish/unpublish and delete cards, and
   edit the built-in cards that are hard-coded in index.html
   (title, paragraphs, elements, images, heading icon/colors).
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
  var editingKind = null; /* "dynamic" | "builtin" | null (null = new dynamic card) */
  var editingId = null;
  var editingKey = null;
  var editingBuiltin = null;
  var editingDynamicCard = null;

  /* Built-in cards (the ones hard-coded in index.html) */
  var builtinCards = [];
  var builtinLoaded = false;
  var overridesByKey = {};
  var overridesError = null;
  var dynamicCards = [];

  /* Image editor state (used for built-in cards and dynamic cards) */
  var imageItems = [];
  var imageSeq = 0;

  /* Element editor state (built-in cards only) */
  var elementItems = [];
  var elementSeq = 0;

  /* Card heading (h2) appearance state (icon + colors) */
  var HEADING_ICON_DEFAULT_SIZE = 30;
  var HEADING_COLOR_DEFAULTS = {
    bgTop: "#474747",
    bgBottom: "#070707",
    title: "#ffffff",
    border: "#4e4e4e"
  };
  var headingAppearance = null;

  /* Which signed-in user the lists are currently loaded for */
  var loadedFor = null;

  var els = {
    setup: document.getElementById("setup-panel"),
    login: document.getElementById("login-panel"),
    admin: document.getElementById("admin-panel"),
    listPanel: document.getElementById("list-panel"),
    workspace: document.getElementById("admin-workspace"),
    loginForm: document.getElementById("login-form"),
    loginError: document.getElementById("login-error"),
    email: document.getElementById("email"),
    password: document.getElementById("password"),
    signOut: document.getElementById("signout-btn"),
    form: document.getElementById("card-form"),
    formTitle: document.getElementById("form-panel-title"),
    formHint: document.getElementById("card-form-hint"),
    titleLabel: document.getElementById("card-title-label"),
    title: document.getElementById("card-title"),
    bodyLabel: document.getElementById("card-body-label"),
    body: document.getElementById("card-body"),
    elementsEditor: document.getElementById("builtin-elements-editor"),
    elementsHint: document.getElementById("builtin-elements-hint"),
    elementsList: document.getElementById("builtin-elements-list"),
    elementType: document.getElementById("builtin-element-type"),
    elementAdd: document.getElementById("builtin-element-add"),
    imagesField: document.getElementById("card-images-field"),
    imagesLabel: document.getElementById("card-images-label"),
    imagesEditor: document.getElementById("builtin-images-editor"),
    imagesList: document.getElementById("builtin-images-list"),
    imagesFiles: document.getElementById("builtin-images-files"),
    imageUrl: document.getElementById("builtin-image-url"),
    imageCaption: document.getElementById("builtin-image-caption"),
    imageAddUrl: document.getElementById("builtin-image-add-url"),
    headingAppearanceEditor: document.getElementById("heading-appearance-editor"),
    headingPreview: document.getElementById("heading-preview"),
    headingPreviewIcon: document.getElementById("heading-preview-icon"),
    headingPreviewTitle: document.getElementById("heading-preview-title"),
    headingIconThumb: document.getElementById("heading-icon-thumb"),
    headingIconThumbImg: document.getElementById("heading-icon-thumb-img"),
    headingIconThumbEmpty: document.getElementById("heading-icon-thumb-empty"),
    headingIconFiles: document.getElementById("heading-icon-files"),
    headingIconUrl: document.getElementById("heading-icon-url"),
    headingIconUrlApply: document.getElementById("heading-icon-url-apply"),
    headingIconRemove: document.getElementById("heading-icon-remove"),
    headingIconAlt: document.getElementById("heading-icon-alt"),
    headingIconNote: document.getElementById("heading-icon-note"),
    headingIconSize: document.getElementById("heading-icon-size"),
    headingIconSizeValue: document.getElementById("heading-icon-size-value"),
    headingIconShape: document.getElementById("heading-icon-shape"),
    headingColorsEnabled: document.getElementById("heading-colors-enabled"),
    headingColorGrid: document.getElementById("heading-color-grid"),
    headingColorBgTop: document.getElementById("heading-color-bg-top"),
    headingColorBgBottom: document.getElementById("heading-color-bg-bottom"),
    headingColorTitle: document.getElementById("heading-color-title"),
    headingColorBorder: document.getElementById("heading-color-border"),
    headingColorsReset: document.getElementById("heading-colors-reset"),
    linkFields: document.getElementById("card-link-fields"),
    link: document.getElementById("card-link"),
    linkLabel: document.getElementById("card-link-label"),
    sortRow: document.getElementById("card-sort-row"),
    sort: document.getElementById("card-sort"),
    sortHint: document.getElementById("card-sort-hint"),
    publishedField: document.getElementById("card-published-field"),
    published: document.getElementById("card-published"),
    publishedLabel: document.getElementById("card-published-label"),
    submit: document.getElementById("card-submit"),
    cancel: document.getElementById("card-cancel"),
    reset: document.getElementById("card-reset"),
    remove: document.getElementById("card-remove"),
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
  if (els.remove) els.remove.addEventListener("click", onRemoveCard);
  if (els.imagesFiles) els.imagesFiles.addEventListener("change", onImageFilesPicked);
  if (els.imageAddUrl) els.imageAddUrl.addEventListener("click", onImageAddUrl);
  [els.imageUrl, els.imageCaption].forEach(function (input) {
    if (!input) return;
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        onImageAddUrl();
      }
    });
  });
  if (els.elementAdd) els.elementAdd.addEventListener("click", onAddElement);


  if (els.headingIconFiles) els.headingIconFiles.addEventListener("change", onHeadingIconFilePicked);
  if (els.headingIconUrlApply) els.headingIconUrlApply.addEventListener("click", onHeadingIconUrlApply);
  if (els.headingIconUrl) {
    els.headingIconUrl.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        onHeadingIconUrlApply();
      }
    });
  }
  if (els.headingIconRemove) els.headingIconRemove.addEventListener("click", onHeadingIconRemove);
  if (els.headingIconAlt) {
    els.headingIconAlt.addEventListener("input", function () {
      if (headingAppearance && headingAppearance.icon) {
        headingAppearance.icon.alt = els.headingIconAlt.value;
      }
    });
  }
  if (els.headingIconSize) {
    els.headingIconSize.addEventListener("input", function () {
      if (!headingAppearance || !headingAppearance.icon) return;
      headingAppearance.icon.size = clampHeadingIconSize(els.headingIconSize.value);
      if (els.headingIconSizeValue) els.headingIconSizeValue.textContent = headingAppearance.icon.size + "px";
      updateHeadingPreview();
    });
  }
  if (els.headingIconShape) {
    els.headingIconShape.addEventListener("change", function () {
      if (!headingAppearance || !headingAppearance.icon) return;
      headingAppearance.icon.shape = normalizeHeadingIconShape(els.headingIconShape.value);
      renderHeadingAppearanceUI();
    });
  }
  if (els.headingColorsEnabled) {
    els.headingColorsEnabled.addEventListener("change", function () {
      if (!headingAppearance) return;
      headingAppearance.colors.enabled = !!els.headingColorsEnabled.checked;
      syncHeadingColorControls();
      updateHeadingPreview();
    });
  }
  headingColorFields().forEach(function (pair) {
    var key = pair[0];
    var input = pair[1];
    if (!input) return;
    input.addEventListener("input", function () {
      if (!headingAppearance) return;
      headingAppearance.colors[key] = normalizeHexColor(input.value) || HEADING_COLOR_DEFAULTS[key];
      updateHeadingPreview();
    });
  });
  if (els.headingColorsReset) els.headingColorsReset.addEventListener("click", onHeadingColorsReset);
  if (els.title) els.title.addEventListener("input", updateHeadingPreview);

  resetForm();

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
    if (els.workspace) els.workspace.hidden = name !== "admin";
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
    if (/card_overrides/i.test(msg) && /(does not exist|schema cache|not find|column)/i.test(msg)) {
      msg += " — run the latest supabase/setup.sql in the Supabase SQL Editor first.";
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
        builtinCards = [];
        co.findSections(doc).forEach(function (section) {
          builtinCards.push(co.extract(section));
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
        "). Built-in cards are shown with their original content; editing will work after the table is updated.";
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
      var hidden = override && override.published === false;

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
      parts.push(hidden ? "Removed" : "Visible");
      if (override && override.sort_order != null) parts.push("position " + override.sort_order);
      else parts.push("original position");
      if (override && Array.isArray(override.elements)) {
        parts.push("custom elements");
        if (headingAppearanceFromElements(override.elements)) parts.push("custom heading");
      }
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
        reset.textContent = hidden ? "Restore" : "Reset";
        reset.title = hidden
          ? "Show this card on the website again"
          : "Restore the original title, text, elements, images and visibility";
        reset.addEventListener("click", function () {
          if (hidden) restoreBuiltin(builtin.key, reset);
          else resetBuiltin(builtin.key, reset);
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

  function findBuiltin(key) {
    for (var i = 0; i < builtinCards.length; i++) {
      if (builtinCards[i].key === key) return builtinCards[i];
    }
    return null;
  }

  function startEditBuiltin(builtin, override) {
    editingKind = "builtin";
    editingId = null;
    editingKey = builtin.key;
    editingBuiltin = builtin;
    editingDynamicCard = null;
    clearImageItems();
    clearElementItems();
    clearHeadingAppearanceState();

    imageItems = buildImageItemsForBuiltin(builtin, override);
    elementItems = buildElementItems(builtin, override);
    headingAppearance = headingAppearanceFromOverride(override);

    els.title.value = override && override.title != null ? override.title : builtin.title || "";
    els.body.value = override && override.body != null ? override.body : builtin.body || "";
    els.link.value = "";
    els.linkLabel.value = "";
    els.sort.value = override && override.sort_order != null ? String(override.sort_order) : "";
    els.published.checked = override ? override.published !== false : true;
    if (els.imagesFiles) els.imagesFiles.value = "";
    if (els.imageUrl) els.imageUrl.value = "";
    if (els.imageCaption) els.imageCaption.value = "";

    els.linkFields.hidden = true;
    if (els.headingAppearanceEditor) els.headingAppearanceEditor.hidden = false;
    if (els.elementsEditor) els.elementsEditor.hidden = false;
    if (els.sortRow) els.sortRow.hidden = false;
    if (els.publishedField) els.publishedField.hidden = false;
    els.reset.hidden = !override;
    els.remove.hidden = false;
    els.remove.textContent = "Remove card";

    els.titleLabel.textContent = "Title";
    els.title.placeholder = "Card title";
    els.bodyLabel.textContent = "Text / paragraphs";
    els.body.disabled = false;
    els.body.placeholder = "Leave a blank line between paragraphs. Add or remove paragraphs by editing this text.";
    els.imagesLabel.textContent = "Images";
    if (els.imageCaption) {
      els.imageCaption.placeholder = "Caption for the URL image (optional)";
    }

    if (els.sort) els.sort.placeholder = "Original";
    if (els.sortHint) {
      els.sortHint.textContent = "Leave blank to keep its original place. Lower numbers come first.";
    }
    els.publishedLabel.textContent = "Visible on the site";
    if (els.formHint) {
      els.formHint.hidden = false;
      els.formHint.textContent = "Built-in card: edit its title, heading (h2) icon and colors, paragraphs, elements (lists, code snippets, videos, buttons, tags, skill bars, headings), images, visibility and position. Remove card hides it from the site; Reset to original restores everything.";
    }

    if (els.formTitle) els.formTitle.textContent = "Edit built-in card";
    els.submit.textContent = "Save changes";
    if (els.cancel) els.cancel.hidden = false;
    clearStatus();
    renderHeadingAppearanceUI();
    renderImages();
    renderElements();
    markEditingRow();
    scrollToForm();
  }

  function startEditDynamic(card) {
    editingKind = "dynamic";
    editingId = card.id;
    editingKey = null;
    editingBuiltin = null;
    editingDynamicCard = card;
    clearImageItems();
    clearElementItems();
    clearHeadingAppearanceState();
    imageItems = buildImageItemsForDynamic(card);
    elementItems = [];
    headingAppearance = headingAppearanceFromCard(card);

    els.title.value = card.title || "";
    els.body.value = card.body || "";
    els.link.value = card.link_url || "";
    els.linkLabel.value = card.link_label || "";
    els.sort.value = card.sort_order == null ? "100" : String(card.sort_order);
    els.published.checked = card.published !== false;
    if (els.imagesFiles) els.imagesFiles.value = "";
    if (els.imageUrl) els.imageUrl.value = "";
    if (els.imageCaption) els.imageCaption.value = "";

    els.linkFields.hidden = false;
    if (els.headingAppearanceEditor) els.headingAppearanceEditor.hidden = false;
    els.elementsEditor.hidden = true;
    els.sortRow.hidden = false;
    els.publishedField.hidden = false;
    els.reset.hidden = true;
    els.remove.hidden = false;
    els.remove.textContent = "Remove card";

    els.titleLabel.textContent = "Title";
    els.title.placeholder = "Card title";
    els.bodyLabel.textContent = "Text / paragraphs";
    els.body.disabled = false;
    els.body.placeholder = "Leave a blank line between paragraphs.";
    els.imagesLabel.textContent = "Images";
    if (els.imageCaption) els.imageCaption.placeholder = "Caption for the URL image (optional)";
    if (els.sort) els.sort.placeholder = "";
    if (els.sortHint) els.sortHint.textContent = "Lower numbers appear first.";
    els.publishedLabel.textContent = "Published";
    if (els.formHint) {
      els.formHint.hidden = true;
      els.formHint.textContent = "";
    }

    if (els.formTitle) els.formTitle.textContent = "Edit card";
    els.submit.textContent = "Save changes";
    if (els.cancel) els.cancel.hidden = false;
    clearStatus();
    renderHeadingAppearanceUI();
    renderImages();
    renderElements();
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
    editingBuiltin = null;
    editingDynamicCard = null;
    clearImageItems();
    clearElementItems();
    clearHeadingAppearanceState();
    imageItems = [];
    elementItems = [];
    headingAppearance = defaultHeadingAppearance();
    if (els.form) els.form.reset();
    if (els.titleLabel) els.titleLabel.textContent = "Title";
    if (els.title) els.title.placeholder = "My new card";
    if (els.bodyLabel) els.bodyLabel.textContent = "Text / paragraphs";
    if (els.body) {
      els.body.disabled = false;
      els.body.placeholder = "Leave a blank line between paragraphs.";
    }
    if (els.imagesLabel) els.imagesLabel.textContent = "Images";
    if (els.imageCaption) els.imageCaption.placeholder = "Caption for the URL image (optional)";
    if (els.linkFields) els.linkFields.hidden = false;
    if (els.headingAppearanceEditor) els.headingAppearanceEditor.hidden = false;
    if (els.elementsEditor) els.elementsEditor.hidden = true;
    if (els.sortRow) els.sortRow.hidden = false;
    if (els.publishedField) els.publishedField.hidden = false;
    if (els.sort) {
      els.sort.value = "100";
      els.sort.placeholder = "";
    }
    if (els.sortHint) els.sortHint.textContent = "Lower numbers appear first.";
    if (els.published) els.published.checked = true;
    if (els.publishedLabel) els.publishedLabel.textContent = "Published";
    if (els.imagesFiles) els.imagesFiles.value = "";
    if (els.imageUrl) els.imageUrl.value = "";
    if (els.imageCaption) els.imageCaption.value = "";
    if (els.formHint) {
      els.formHint.hidden = true;
      els.formHint.textContent = "";
    }
    if (els.reset) els.reset.hidden = true;
    if (els.remove) {
      els.remove.hidden = true;
      els.remove.textContent = "Remove card";
      els.remove.disabled = false;
    }
    if (els.formTitle) els.formTitle.textContent = "Add card";
    if (els.submit) els.submit.textContent = "Add card";
    if (els.cancel) els.cancel.hidden = true;
    renderHeadingAppearanceUI();
    renderImages();
    renderElements();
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

  async function handleBuiltinSubmit() {
    if (!editingKey) return;
    var key = editingKey;
    var builtin = editingBuiltin || findBuiltin(key);

    var title = els.title.value.trim();
    if (!title) {
      setStatus("A title is required.", "err");
      return;
    }

    var sortOrder = null;
    var sortRaw = els.sort.value.trim();
    if (sortRaw !== "") {
      var parsed = Number(sortRaw);
      if (!isFinite(parsed) || Math.floor(parsed) !== parsed) {
        setStatus("Position must be a whole number, or left blank to keep the original place.", "err");
        return;
      }
      sortOrder = parsed;
    }

    var payload = {
      card_key: key,
      title: title,
      body: els.body.value.trim(),
      elements: null,
      images: null,
      published: !!els.published.checked,
      sort_order: sortOrder,
      updated_at: new Date().toISOString()
    };

    var elementEntries = null;
    if (builtin && !elementsMatchOriginal(builtin)) {
      try {
        elementEntries = buildElementEntries();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), "err");
        return;
      }
    }

    var imagesDiffer = !builtin || !imagesMatchOriginal(builtin);
    var pendingImages = imagesDiffer
      ? imageItems.filter(function (item) {
          return !!item.file;
        }).length
      : 0;
    var pendingHeadingIcon =
      headingAppearance && headingAppearance.icon && headingAppearance.icon.file ? 1 : 0;

    els.submit.disabled = true;
    setStatus(
      pendingImages || pendingHeadingIcon ? "Uploading images…" : "Saving changes…",
      "info"
    );

    var uploadedUrls = [];
    try {
      var headingIconUploadUrl = "";
      if (pendingHeadingIcon) {
        var headingIconUrls = await uploadImages([headingAppearance.icon.file]);
        if (!headingIconUrls.length) {
          throw new Error("The heading icon could not be uploaded. Choose an image file and try again.");
        }
        headingIconUploadUrl = headingIconUrls[0];
        uploadedUrls.push(headingIconUploadUrl);
      }
      var headingSettings = buildHeadingAppearanceSettings(headingIconUploadUrl);
      if (elementEntries || headingSettings) {
        var combinedElements = elementEntries ? elementEntries.slice() : [];
        if (headingSettings) {
          var headingEntry = { type: "heading-appearance" };
          if (headingSettings.icon) headingEntry.icon = headingSettings.icon;
          if (headingSettings.colors) headingEntry.colors = headingSettings.colors;
          combinedElements.push(headingEntry);
        }
        payload.elements = combinedElements;
      }

      if (imagesDiffer) {
        var uploadedByUid = {};
        for (var f = 0; f < imageItems.length; f++) {
          var item = imageItems[f];
          if (!item.file) continue;
          var urls = await uploadImages([item.file]);
          if (!urls.length) continue;
          uploadedByUid[item.uid] = urls[0];
          uploadedUrls.push(urls[0]);
        }
        var entries = [];
        imageItems.forEach(function (imageItem) {
          var src = imageItem.file
            ? uploadedByUid[imageItem.uid]
            : String(imageItem.src || "").trim();
          if (!src || !isSafeImageSrc(src)) return;
          if (imageItem.ref != null) {
            entries.push({
              ref: imageItem.ref,
              src: src,
              caption: imageItem.caption || "",
              alt: imageItem.alt || ""
            });
          } else {
            entries.push({
              src: src,
              caption: imageItem.caption || "",
              alt: imageItem.alt || ""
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

      var oldOverride = overridesByKey[key] || null;
      var oldUrls = collectStorageUrls(oldOverride && oldOverride.images).concat(
        collectAppearanceUrls(oldOverride && oldOverride.elements)
      );
      var newUrls = (Array.isArray(payload.images) ? collectStorageUrls(payload.images) : []).concat(
        collectAppearanceUrls(payload.elements)
      );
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

    var sortRaw = els.sort.value.trim();
    var sortOrder = 100;
    if (sortRaw !== "") {
      var parsedSort = Number(sortRaw);
      if (!isFinite(parsedSort) || Math.floor(parsedSort) !== parsedSort) {
        setStatus("Position must be a whole number.", "err");
        return;
      }
      sortOrder = parsedSort;
    }

    var wasEditing = editingKind === "dynamic" && !!editingId;
    var pendingCount = imageItems.filter(function (item) {
      return !!item.file;
    }).length;
    var pendingHeadingIcon =
      headingAppearance && headingAppearance.icon && headingAppearance.icon.file ? 1 : 0;

    els.submit.disabled = true;
    setStatus(pendingCount || pendingHeadingIcon ? "Uploading images…" : "Saving changes…", "info");

    var uploadedUrls = [];
    try {
      var headingIconUploadUrl = "";
      if (pendingHeadingIcon) {
        var headingIconUrls = await uploadImages([headingAppearance.icon.file]);
        if (!headingIconUrls.length) {
          throw new Error("The heading icon could not be uploaded. Choose an image file and try again.");
        }
        headingIconUploadUrl = headingIconUrls[0];
        uploadedUrls.push(headingIconUploadUrl);
      }

      var uploadedByUid = {};
      for (var i = 0; i < imageItems.length; i++) {
        var item = imageItems[i];
        if (!item.file) continue;
        var urls = await uploadImages([item.file]);
        if (!urls.length) continue;
        uploadedByUid[item.uid] = urls[0];
        uploadedUrls.push(urls[0]);
      }

      var images = [];
      imageItems.forEach(function (imageItem) {
        var src = imageItem.file
          ? uploadedByUid[imageItem.uid]
          : String(imageItem.src || "").trim();
        if (!src || !isSafeImageSrc(src)) return;
        images.push({
          src: src,
          caption: imageItem.caption || "",
          alt: imageItem.alt || ""
        });
      });

      var headingSettings = buildHeadingAppearanceSettings(headingIconUploadUrl);
      var payload = {
        title: title,
        body: els.body.value.trim(),
        images: images,
        elements: headingSettings ? { heading: headingSettings } : null,
        link_url: link || null,
        link_label: linkLabel || null,
        sort_order: sortOrder,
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

      if (wasEditing) {
        var oldCard = editingDynamicCard || findDynamicCard(editingId);
        var oldUrls = collectStorageUrls(oldCard && oldCard.images).concat(
          collectAppearanceUrls(oldCard && oldCard.elements)
        );
        var newUrls = collectStorageUrls(images).concat(
          collectAppearanceUrls(payload.elements)
        );
        var obsolete = oldUrls.filter(function (url) {
          return newUrls.indexOf(url) === -1;
        });
        if (obsolete.length) await removeStorageUrls(obsolete);
      }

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
      await removeStorageUrls(uploadedUrls);
      setStatus(errorMessage(err, "Could not save the card."), "err");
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

  async function onResetBuiltin() {
    if (editingKind !== "builtin" || !editingKey) return;
    await resetBuiltin(editingKey, els.reset);
  }

  /* Bring back a card that was hidden with "Remove card". Saved edits stay. */
  async function restoreBuiltin(key, button) {
    var override = overridesByKey[key];
    if (!override) return;
    if (button) button.disabled = true;
    try {
      var hasOtherEdits =
        override.title != null ||
        override.body != null ||
        override.elements != null ||
        override.images != null ||
        override.sort_order != null;
      var result;
      if (hasOtherEdits) {
        result = await client
          .from(overridesTable)
          .upsert(
            { card_key: key, published: true, updated_at: new Date().toISOString() },
            { onConflict: "card_key" }
          );
      } else {
        /* Only the hidden flag existed, so removing the row is the same as
           showing the original card again. */
        result = await client.from(overridesTable).delete().eq("card_key", key);
      }
      if (result.error) throw result.error;

      if (editingKind === "builtin" && editingKey === key) resetForm();
      setStatus("Card shown on the website again.", "ok");
      await loadBuiltins();
    } catch (err) {
      setStatus(errorMessage(err, "Could not restore the card."), "err");
      if (button) button.disabled = false;
    }
  }

  async function resetBuiltin(key, button) {
    var message = "Restore this built-in card to its original title, text, elements, images and visibility?";
    if (!window.confirm(message)) return;
    if (button) button.disabled = true;
    try {
      var oldOverride = overridesByKey[key] || null;
      var result = await client.from(overridesTable).delete().eq("card_key", key);
      if (result.error) throw result.error;

      var oldUrls = collectStorageUrls(oldOverride && oldOverride.images).concat(
        collectAppearanceUrls(oldOverride && oldOverride.elements)
      );
      if (oldUrls.length) await removeStorageUrls(oldUrls);

      if (editingKind === "builtin" && editingKey === key) resetForm();
      setStatus("Built-in card restored to its original content.", "ok");
      await loadBuiltins();
    } catch (err) {
      setStatus(errorMessage(err, "Could not reset the built-in card."), "err");
      if (button) button.disabled = false;
    }
  }
  async function onRemoveCard() {
    if (editingKind === "dynamic" && editingId) {
      var card = editingDynamicCard || findDynamicCard(editingId);
      var title = card && card.title ? card.title : "this card";
      if (!window.confirm('Remove "' + title + '" permanently? Its images will be deleted too.')) return;
      els.remove.disabled = true;
      try {
        var deleted = await deleteCard(card);
        if (!deleted) return;
        resetForm();
        setStatus("Card removed from the site.", "ok");
        await loadCards();
      } finally {
        if (els.remove) els.remove.disabled = false;
      }
      return;
    }

    if (editingKind === "builtin" && editingKey) {
      var builtin = editingBuiltin || findBuiltin(editingKey);
      var name = builtin && builtin.title ? builtin.title : editingKey;
      if (
        !window.confirm(
          'Remove the "' + name + '" card from the website? You can restore it later with Reset to original.'
        )
      ) {
        return;
      }
      els.remove.disabled = true;
      try {
        var result = await client
          .from(overridesTable)
          .upsert(
            { card_key: editingKey, published: false, updated_at: new Date().toISOString() },
            { onConflict: "card_key" }
          );
        if (result.error) throw result.error;
        resetForm();
        setStatus(
          "Card removed from the website. Use Restore or Reset to original to bring it back.",
          "ok"
        );
        await loadBuiltins();
      } catch (err) {
        setStatus(errorMessage(err, "Could not remove the card."), "err");
      } finally {
        if (els.remove) els.remove.disabled = false;
      }
    }
  }

  /* ---------- site heading appearance (icon + colors) ---------- */

  function defaultHeadingAppearance() {
    return {
      icon: null,
      colors: {
        enabled: false,
        bgTop: HEADING_COLOR_DEFAULTS.bgTop,
        bgBottom: HEADING_COLOR_DEFAULTS.bgBottom,
        title: HEADING_COLOR_DEFAULTS.title,
        border: HEADING_COLOR_DEFAULTS.border
      }
    };
  }

  function headingAppearanceFromElements(entries) {
    if (!Array.isArray(entries)) return null;
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && typeof entries[i] === "object" && entries[i].type === "heading-appearance") return entries[i];
    }
    return null;
  }

  function applyHeadingAppearanceState(target, settings) {
    if (settings && settings.icon && typeof settings.icon === "object" && isSafeImageSrc(settings.icon.src)) {
      target.icon = {
        src: String(settings.icon.src).trim(),
        file: null,
        previewUrl: null,
        alt: settings.icon.alt != null ? String(settings.icon.alt) : "",
        size: clampHeadingIconSize(settings.icon.size),
        shape: normalizeHeadingIconShape(settings.icon.shape)
      };
    }
    if (settings && settings.colors && typeof settings.colors === "object") {
      target.colors = {
        enabled: true,
        bgTop: normalizeHexColor(settings.colors.bgTop) || HEADING_COLOR_DEFAULTS.bgTop,
        bgBottom: normalizeHexColor(settings.colors.bgBottom) || HEADING_COLOR_DEFAULTS.bgBottom,
        title: normalizeHexColor(settings.colors.title) || HEADING_COLOR_DEFAULTS.title,
        border: normalizeHexColor(settings.colors.border) || HEADING_COLOR_DEFAULTS.border
      };
    }
    return target;
  }

  function headingAppearanceFromCard(card) {
    var result = defaultHeadingAppearance();
    if (card && card.elements && typeof card.elements === "object" && !Array.isArray(card.elements)) {
      var heading = card.elements.heading;
      if (heading && typeof heading === "object") applyHeadingAppearanceState(result, heading);
    }
    return result;
  }

  function buildHeadingAppearanceSettings(iconUploadUrl) {
    if (!headingAppearance) return null;
    var settings = {};
    var icon = headingAppearance.icon;
    if (icon) {
      var src = icon.file ? iconUploadUrl : String(icon.src || "").trim();
      if (src && isSafeImageSrc(src)) {
        settings.icon = {
          src: src,
          alt: icon.alt != null ? String(icon.alt) : "",
          size: clampHeadingIconSize(icon.size),
          shape: normalizeHeadingIconShape(icon.shape)
        };
      }
    }
    var colors = headingAppearance.colors;
    if (colors && colors.enabled) {
      settings.colors = {
        bgTop: normalizeHexColor(colors.bgTop) || HEADING_COLOR_DEFAULTS.bgTop,
        bgBottom: normalizeHexColor(colors.bgBottom) || HEADING_COLOR_DEFAULTS.bgBottom,
        title: normalizeHexColor(colors.title) || HEADING_COLOR_DEFAULTS.title,
        border: normalizeHexColor(colors.border) || HEADING_COLOR_DEFAULTS.border
      };
    }
    if (!settings.icon && !settings.colors) return null;
    return settings;
  }

  function collectAppearanceUrls(elements) {
    var urls = [];
    if (!elements) return urls;
    if (Array.isArray(elements)) {
      var entry = headingAppearanceFromElements(elements);
      if (entry && entry.icon && typeof entry.icon === "object") {
        var src = String(entry.icon.src || "").trim();
        if (src && storagePath(src)) urls.push(src);
      }
      return urls;
    }
    if (typeof elements === "object") {
      var heading = elements.heading;
      if (heading && heading.icon && typeof heading.icon === "object") {
        var src2 = String(heading.icon.src || "").trim();
        if (src2 && storagePath(src2)) urls.push(src2);
      }
    }
    return urls;
  }

  function headingColorFields() {
    return [
      ["bgTop", els.headingColorBgTop],
      ["bgBottom", els.headingColorBgBottom],
      ["title", els.headingColorTitle],
      ["border", els.headingColorBorder]
    ];
  }

  function normalizeHexColor(value) {
    if (typeof value !== "string") return "";
    var v = value.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) return v;
    if (/^#[0-9a-f]{3}$/.test(v)) {
      return "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    }
    return "";
  }

  function clampHeadingIconSize(value) {
    var num = Number(value);
    if (!isFinite(num)) num = HEADING_ICON_DEFAULT_SIZE;
    return Math.max(16, Math.min(96, Math.round(num)));
  }

  function normalizeHeadingIconShape(value) {
    var shape = String(value || "").toLowerCase();
    if (shape === "circle" || shape === "square") return shape;
    return "rounded";
  }

  function defaultHeadingColors() {
    return {
      enabled: false,
      bgTop: HEADING_COLOR_DEFAULTS.bgTop,
      bgBottom: HEADING_COLOR_DEFAULTS.bgBottom,
      title: HEADING_COLOR_DEFAULTS.title,
      border: HEADING_COLOR_DEFAULTS.border
    };
  }

  function revokeHeadingIconPreview(icon) {
    if (!icon || !icon.previewUrl) return;
    try {
      URL.revokeObjectURL(icon.previewUrl);
    } catch (err) {
      /* ignore */
    }
    icon.previewUrl = null;
  }

  function clearHeadingAppearanceState() {
    if (headingAppearance) revokeHeadingIconPreview(headingAppearance.icon);
    headingAppearance = null;
    if (els.headingIconFiles) els.headingIconFiles.value = "";
    if (els.headingIconNote) {
      els.headingIconNote.textContent = "";
      els.headingIconNote.hidden = true;
    }
  }

  function headingAppearanceFromOverride(override) {
    var result = defaultHeadingAppearance();
    if (override && Array.isArray(override.elements)) {
      var saved = headingAppearanceFromElements(override.elements);
      if (saved) applyHeadingAppearanceState(result, saved);
    }
    return result;
  }

  function updateHeadingPreview() {
    if (!els.headingPreview) return;
    var title = els.title ? els.title.value.trim() : "";
    if (els.headingPreviewTitle) {
      els.headingPreviewTitle.textContent = title || "Card heading";
    }

    var colors =
      headingAppearance && headingAppearance.colors
        ? headingAppearance.colors
        : defaultHeadingColors();
    var enabled = !!colors.enabled;
    var bgTop = enabled
      ? normalizeHexColor(colors.bgTop) || HEADING_COLOR_DEFAULTS.bgTop
      : HEADING_COLOR_DEFAULTS.bgTop;
    var bgBottom = enabled
      ? normalizeHexColor(colors.bgBottom) || HEADING_COLOR_DEFAULTS.bgBottom
      : HEADING_COLOR_DEFAULTS.bgBottom;
    var border = enabled
      ? normalizeHexColor(colors.border) || HEADING_COLOR_DEFAULTS.border
      : HEADING_COLOR_DEFAULTS.border;
    var titleColor = enabled
      ? normalizeHexColor(colors.title) || HEADING_COLOR_DEFAULTS.title
      : HEADING_COLOR_DEFAULTS.title;

    els.headingPreview.style.background =
      bgTop === bgBottom ? bgTop : "linear-gradient(180deg, " + bgTop + " 0%, " + bgBottom + " 100%)";
    els.headingPreview.style.borderColor = border;
    if (els.headingPreviewTitle) els.headingPreviewTitle.style.color = titleColor;

    var icon = headingAppearance && headingAppearance.icon;
    if (els.headingPreviewIcon) {
      var iconSrc = icon
        ? icon.previewUrl || (isSafeImageSrc(icon.src) ? icon.src : "")
        : "";
      if (iconSrc) {
        els.headingPreviewIcon.src = iconSrc;
        els.headingPreviewIcon.hidden = false;
        var previewSize = Math.max(
          22,
          Math.min(64, Math.round(clampHeadingIconSize(icon.size) * 0.7))
        );
        els.headingPreviewIcon.style.width = previewSize + "px";
        els.headingPreviewIcon.style.height = previewSize + "px";
        var shape = normalizeHeadingIconShape(icon.shape);
        els.headingPreviewIcon.style.borderRadius =
          shape === "circle" ? "50%" : shape === "square" ? "0" : "8px";
      } else {
        els.headingPreviewIcon.hidden = true;
        els.headingPreviewIcon.removeAttribute("src");
      }
    }
  }

  function syncHeadingColorControls() {
    var colors =
      headingAppearance && headingAppearance.colors
        ? headingAppearance.colors
        : defaultHeadingColors();
    var enabled = !!colors.enabled;
    if (els.headingColorsEnabled) els.headingColorsEnabled.checked = enabled;
    if (els.headingColorGrid) els.headingColorGrid.classList.toggle("is-disabled", !enabled);
    headingColorFields().forEach(function (pair) {
      var key = pair[0];
      var input = pair[1];
      if (!input) return;
      input.disabled = !enabled;
      input.value = normalizeHexColor(colors[key]) || HEADING_COLOR_DEFAULTS[key];
    });
  }

  function renderHeadingAppearanceUI() {
    var icon = headingAppearance && headingAppearance.icon ? headingAppearance.icon : null;
    var iconSrc = icon ? icon.previewUrl || (isSafeImageSrc(icon.src) ? icon.src : "") : "";

    if (els.headingIconThumbImg) {
      if (iconSrc) {
        els.headingIconThumbImg.src = iconSrc;
        els.headingIconThumbImg.hidden = false;
      } else {
        els.headingIconThumbImg.hidden = true;
        els.headingIconThumbImg.removeAttribute("src");
      }
    }
    if (els.headingIconThumbEmpty) els.headingIconThumbEmpty.hidden = !!iconSrc;
    if (els.headingIconRemove) els.headingIconRemove.hidden = !icon;
    if (els.headingIconAlt) {
      els.headingIconAlt.disabled = !icon;
      els.headingIconAlt.value = icon ? icon.alt : "";
    }
    if (els.headingIconShape) {
      els.headingIconShape.disabled = !icon;
      els.headingIconShape.value = icon ? normalizeHeadingIconShape(icon.shape) : "rounded";
    }
    if (els.headingIconSize) {
      els.headingIconSize.disabled = !icon;
      els.headingIconSize.value = String(
        icon ? clampHeadingIconSize(icon.size) : HEADING_ICON_DEFAULT_SIZE
      );
    }
    if (els.headingIconSizeValue) {
      els.headingIconSizeValue.textContent =
        (icon ? clampHeadingIconSize(icon.size) : HEADING_ICON_DEFAULT_SIZE) + "px";
    }
    if (els.headingIconUrl) {
      els.headingIconUrl.value = icon && icon.src ? icon.src : "";
    }
    if (els.headingIconNote) {
      if (icon && icon.file) {
        els.headingIconNote.textContent =
          'New icon "' +
          icon.file.name +
          '" will upload to Supabase Storage when you save.';
        els.headingIconNote.hidden = false;
      } else {
        els.headingIconNote.textContent = "";
        els.headingIconNote.hidden = true;
      }
    }

    syncHeadingColorControls();
    updateHeadingPreview();
  }

  function onHeadingIconFilePicked() {
    if (!els.headingIconFiles) return;
    var file = els.headingIconFiles.files && els.headingIconFiles.files[0];
    els.headingIconFiles.value = "";
    if (!file) return;
    if (!headingAppearance) return;
    if (!/^image\//i.test(file.type)) {
      setStatus("Choose an image file for the heading icon.", "err");
      return;
    }

    var existing = headingAppearance.icon;
    if (existing) revokeHeadingIconPreview(existing);
    headingAppearance.icon = {
      src: "",
      file: file,
      previewUrl: URL.createObjectURL(file),
      alt: existing && existing.alt ? existing.alt : "",
      size: existing ? clampHeadingIconSize(existing.size) : HEADING_ICON_DEFAULT_SIZE,
      shape: existing ? normalizeHeadingIconShape(existing.shape) : "rounded"
    };
    clearStatus();
    renderHeadingAppearanceUI();
  }

  function onHeadingIconUrlApply() {
    if (!headingAppearance) return;
    var url = els.headingIconUrl ? els.headingIconUrl.value.trim() : "";
    if (!url) {
      setStatus("Enter an image URL or path for the heading icon.", "err");
      return;
    }
    if (!isSafeImageSrc(url)) {
      setStatus(
        "The heading icon must be an http(s) URL or a local path like Images/icon.webp.",
        "err"
      );
      return;
    }

    var existing = headingAppearance.icon;
    if (existing) revokeHeadingIconPreview(existing);
    headingAppearance.icon = {
      src: url,
      file: null,
      previewUrl: null,
      alt: existing && existing.alt ? existing.alt : "",
      size: existing ? clampHeadingIconSize(existing.size) : HEADING_ICON_DEFAULT_SIZE,
      shape: existing ? normalizeHeadingIconShape(existing.shape) : "rounded"
    };
    clearStatus();
    renderHeadingAppearanceUI();
  }

  function onHeadingIconRemove() {
    if (!headingAppearance || !headingAppearance.icon) return;
    revokeHeadingIconPreview(headingAppearance.icon);
    headingAppearance.icon = null;
    clearStatus();
    renderHeadingAppearanceUI();
  }

  function onHeadingColorsReset() {
    if (!headingAppearance) return;
    headingAppearance.colors = defaultHeadingColors();
    clearStatus();
    syncHeadingColorControls();
    updateHeadingPreview();
  }

  /* ---------- shared image editor (built-in and dynamic cards) ---------- */

  function clearImageItems() {
    imageItems.forEach(revokeImagePreview);
    imageItems = [];
  }

  function revokeImagePreview(item) {
    if (!item || !item.previewUrl) return;
    try {
      URL.revokeObjectURL(item.previewUrl);
    } catch (err) {
      /* ignore */
    }
    item.previewUrl = null;
  }

  function makeImageItem(fields) {
    return {
      uid: "img-" + ++imageSeq,
      ref: fields.ref != null ? String(fields.ref) : null,
      kind: fields.kind || (fields.ref != null ? "tile" : "new"),
      src: fields.src || "",
      caption: fields.caption || "",
      alt: fields.alt || "",
      file: null,
      previewUrl: null
    };
  }

  function buildImageItemsForBuiltin(builtin, override) {
    var originals = Array.isArray(builtin.images) ? builtin.images : [];
    var saved = override && Array.isArray(override.images) ? override.images : null;
    var items = [];

    if (!saved) {
      originals.forEach(function (orig) {
        items.push(
          makeImageItem({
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
          makeImageItem({
            ref: orig.id,
            kind: orig.kind,
            src: entry.src != null && isSafeImageSrc(entry.src) ? String(entry.src).trim() : orig.src,
            caption: entry.caption != null ? String(entry.caption) : orig.caption,
            alt: entry.alt != null ? String(entry.alt) : orig.alt
          })
        );
      } else if (isSafeImageSrc(entry.src)) {
        items.push(
          makeImageItem({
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

  function buildImageItemsForDynamic(card) {
    var raw = Array.isArray(card && card.images) ? card.images : [];
    var items = [];
    raw.forEach(function (entry) {
      if (typeof entry === "string") {
        if (!isSafeImageSrc(entry)) return;
        items.push(makeImageItem({ ref: null, kind: "dynamic", src: entry, caption: "", alt: "" }));
        return;
      }
      if (!entry || typeof entry !== "object") return;
      if (!isSafeImageSrc(entry.src)) return;
      items.push(
        makeImageItem({
          ref: null,
          kind: "dynamic",
          src: String(entry.src).trim(),
          caption: entry.caption != null ? String(entry.caption) : "",
          alt: entry.alt != null ? String(entry.alt) : ""
        })
      );
    });
    return items;
  }

  function imagesMatchOriginal(builtin) {
    var originals = Array.isArray(builtin.images) ? builtin.images : [];
    if (imageItems.length !== originals.length) return false;
    for (var i = 0; i < originals.length; i++) {
      var item = imageItems[i];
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

  function newImageKind() {
    return editingKind === "builtin" ? "new" : "dynamic";
  }

  function renderImages() {
    if (!els.imagesList) return;
    els.imagesList.innerHTML = "";

    if (!imageItems.length) {
      var empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "No images on this card yet. Add some below.";
      els.imagesList.appendChild(empty);
      return;
    }

    imageItems.forEach(function (item, index) {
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

      var canCaption = item.kind !== "avatar";

      if (canCaption) {
        var captionInput = document.createElement("input");
        captionInput.type = "text";
        captionInput.value = item.caption || "";
        captionInput.placeholder =
          item.kind === "dynamic"
            ? "Caption shown in the lightbox (optional)"
            : "Caption (shown in the lightbox)";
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
        avatarNote.textContent = "Original profile picture";
        body.appendChild(avatarNote);
      } else if (item.ref == null) {
        var addedNote = document.createElement("p");
        addedNote.className = "admin-image-item-note";
        addedNote.textContent = item.kind === "dynamic" ? "Card image" : "Added image";
        body.appendChild(addedNote);
      } else {
        var origNote = document.createElement("p");
        origNote.className = "admin-image-item-note";
        origNote.textContent = "Original image";
        body.appendChild(origNote);
      }

      var actions = document.createElement("div");
      actions.className = "admin-image-item-actions";

      var up = document.createElement("button");
      up.type = "button";
      up.className = "admin-btn small";
      up.textContent = "↑";
      up.title = "Move earlier";
      up.setAttribute("aria-label", "Move image " + (index + 1) + " earlier");
      var prevItem = imageItems[index - 1];
      up.disabled =
        index === 0 ||
        item.kind === "avatar" ||
        (prevItem && prevItem.kind === "avatar");
      up.addEventListener("click", function () {
        moveImageItem(item.uid, -1);
      });
      actions.appendChild(up);

      var down = document.createElement("button");
      down.type = "button";
      down.className = "admin-btn small";
      down.textContent = "↓";
      down.title = "Move later";
      down.setAttribute("aria-label", "Move image " + (index + 1) + " later");
      var nextItem = imageItems[index + 1];
      down.disabled =
        index === imageItems.length - 1 ||
        item.kind === "avatar" ||
        (nextItem && nextItem.kind === "avatar");
      down.addEventListener("click", function () {
        moveImageItem(item.uid, 1);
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
        revokeImagePreview(item);
        item.file = file;
        item.previewUrl = URL.createObjectURL(file);
        renderImages();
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
      removeBtn.setAttribute("aria-label", "Remove image " + (index + 1));
      removeBtn.addEventListener("click", function () {
        removeImageItem(item.uid);
      });
      actions.appendChild(removeBtn);

      body.appendChild(actions);
      row.appendChild(thumb);
      row.appendChild(body);
      els.imagesList.appendChild(row);
    });
  }

  function onImageFilesPicked() {
    if (!els.imagesFiles) return;
    var files = Array.prototype.slice.call(els.imagesFiles.files || []);
    var added = 0;
    files.forEach(function (file) {
      if (!/^image\//i.test(file.type)) return;
      var baseName = file.name.replace(/\.[^.]+$/, "");
      var item = makeImageItem({
        ref: null,
        kind: newImageKind(),
        src: "",
        caption: "",
        alt: baseName
      });
      item.file = file;
      item.previewUrl = URL.createObjectURL(file);
      imageItems.push(item);
      added++;
    });
    els.imagesFiles.value = "";
    if (!added) {
      setStatus("Please choose image files.", "err");
      return;
    }
    clearStatus();
    renderImages();
  }

  function onImageAddUrl() {
    if (!els.imageUrl) return;
    var src = els.imageUrl.value.trim();
    if (!src) {
      setStatus("Paste an image URL or path first, or use the file picker above.", "err");
      return;
    }
    if (!isSafeImageSrc(src)) {
      setStatus("Enter a valid image URL or path (https://… or Images/file.webp).", "err");
      return;
    }
    var caption = els.imageCaption ? els.imageCaption.value.trim() : "";
    imageItems.push(
      makeImageItem({
        ref: null,
        kind: newImageKind(),
        src: src,
        caption: caption,
        alt: caption
      })
    );
    els.imageUrl.value = "";
    if (els.imageCaption) els.imageCaption.value = "";
    clearStatus();
    renderImages();
  }

  function moveImageItem(uid, delta) {
    var index = -1;
    for (var i = 0; i < imageItems.length; i++) {
      if (imageItems[i].uid === uid) {
        index = i;
        break;
      }
    }
    if (index === -1) return;
    var next = index + delta;
    if (next < 0 || next >= imageItems.length) return;
    var item = imageItems[index];
    var other = imageItems[next];
    if (item.kind === "avatar" || other.kind === "avatar") return;
    imageItems[index] = other;
    imageItems[next] = item;
    renderImages();
  }

  function removeImageItem(uid) {
    var next = [];
    imageItems.forEach(function (item) {
      if (item.uid === uid) revokeImagePreview(item);
      else next.push(item);
    });
    imageItems = next;
    renderImages();
  }

  /* ---------- card element editor (built-in cards) ---------- */

  var ELEMENT_LABELS = {
    list: "Bulleted list",
    snippet: "Code snippet",
    heading: "Heading",
    video: "Video embed",
    button: "Button",
    tags: "Tags",
    skills: "Skill bars",
    music: "Music player text"
  };

  function clearElementItems() {
    elementItems = [];
  }

  function makeElementItem(fields) {
    var type = fields && fields.type ? String(fields.type) : "list";
    var item = {
      uid: "el-" + ++elementSeq,
      ref:
        fields && fields.ref != null
          ? String(fields.ref)
          : fields && fields.id != null
          ? String(fields.id)
          : null,
      type: type,
      text: fields && fields.text != null ? String(fields.text) : "",
      lines: fields && fields.lines != null ? String(fields.lines) : "",
      src: fields && fields.src != null ? String(fields.src) : "",
      label: fields && fields.label != null ? String(fields.label) : "",
      url: fields && fields.url != null ? String(fields.url) : "",
      artist: fields && fields.artist != null ? String(fields.artist) : "",
      items: []
    };

    if (type === "list" || type === "tags") {
      if (fields && fields.lines == null && Array.isArray(fields.items)) {
        item.lines = fields.items.join("\n");
      }
      item.items = [];
    } else if (type === "skills") {
      var rows = fields && Array.isArray(fields.items) ? fields.items : [];
      item.items = rows.map(function (row) {
        return {
          title: row && row.title != null ? String(row.title) : "",
          level: row && row.level != null && isFinite(Number(row.level)) ? Number(row.level) : 0
        };
      });
    }

    return item;
  }

  function copyElementFields(dest, src) {
    var type = src.type;
    if (type === "list" || type === "tags") {
      dest.lines = Array.isArray(src.items) ? src.items.join("\n") : "";
    } else if (type === "snippet" || type === "heading") {
      dest.text = src.text != null ? String(src.text) : "";
    } else if (type === "video") {
      dest.src = src.src != null ? String(src.src) : "";
    } else if (type === "button") {
      dest.label = src.label != null ? String(src.label) : "";
      dest.url = src.url != null ? String(src.url) : "";
    } else if (type === "skills") {
      dest.items = (Array.isArray(src.items) ? src.items : []).map(function (row) {
        return {
          title: row && row.title != null ? String(row.title) : "",
          level: row && row.level != null && isFinite(Number(row.level)) ? Number(row.level) : 0
        };
      });
    } else if (type === "music") {
      dest.label = src.label != null ? String(src.label) : "";
      dest.artist = src.artist != null ? String(src.artist) : "";
    }
  }

  function overlayElementFields(dest, entry) {
    var type = dest.type;
    if (type === "list" || type === "tags") {
      if (Array.isArray(entry.items)) dest.items = entry.items.slice();
    } else if (type === "snippet" || type === "heading") {
      if (entry.text != null) dest.text = String(entry.text);
    } else if (type === "video") {
      if (entry.src != null) dest.src = String(entry.src);
    } else if (type === "button") {
      if (entry.label != null) dest.label = String(entry.label);
      if (entry.url != null) dest.url = String(entry.url);
    } else if (type === "skills") {
      if (Array.isArray(entry.items)) {
        dest.items = entry.items.map(function (row) {
          return {
            title: row && row.title != null ? String(row.title) : "",
            level: row && row.level != null && isFinite(Number(row.level)) ? Number(row.level) : 0
          };
        });
      }
    } else if (type === "music") {
      if (entry.label != null) dest.label = String(entry.label);
      if (entry.artist != null) dest.artist = String(entry.artist);
    }
  }

  function buildElementItems(builtin, override) {
    var originals = builtin && Array.isArray(builtin.elements) ? builtin.elements : [];
    var items = [];
    var saved = override && Array.isArray(override.elements) ? override.elements : null;

    if (!saved) {
      originals.forEach(function (orig) {
        items.push(makeElementItem(orig));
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
        var merged = makeElementItem(orig);
        merged.ref = orig.id;
        overlayElementFields(merged, entry);
        items.push(merged);
        return;
      }
      if (!entry.type) return;
      var added = makeElementItem(entry);
      overlayedAddedFields(added, entry);
      items.push(added);
    });

    /* Originals missing from an override array were removed in the admin
       page; they stay hidden and are not shown in the editor. */
    return items;
  }

  function overlayedAddedFields(item, entry) {
    if (item.type === "list" || item.type === "tags") {
      item.lines = Array.isArray(entry.items) ? entry.items.join("\n") : "";
    } else if (item.type === "skills") {
      /* makeElementItem already copied skills items. */
    } else if (item.type === "music") {
      item.label = entry.label != null ? String(entry.label) : "";
      item.artist = entry.artist != null ? String(entry.artist) : "";
    }
  }

  function cleanLine(value) {
    return String(value == null ? "" : value)
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseElementLines(value) {
    return String(value == null ? "" : value)
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map(cleanLine)
      .filter(Boolean);
  }

  function normalizeSnippetCode(value) {
    return String(value == null ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/^\s+|\s+$/g, "");
  }

  function isHttpUrl(value) {
    return /^https?:\/\//i.test(String(value == null ? "" : value).trim());
  }

  function normalizeVideoInput(value) {
    var src = cleanLine(value);
    if (!src) return "";
    if (!isHttpUrl(src)) return src;
    var match = src.match(
      /(?:youtube\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i
    );
    if (match) return "https://www.youtube.com/embed/" + match[1];
    return src;
  }

  function clampSkillLevel(value) {
    var num = Number(value);
    if (!isFinite(num)) num = 0;
    return Math.max(0, Math.min(100, Math.round(num)));
  }

  function normalizedSkillRows(item) {
    var rows = [];
    (item.items || []).forEach(function (row) {
      var title = cleanLine(row.title);
      if (!title) return;
      rows.push({ title: title, level: clampSkillLevel(row.level) });
    });
    return rows;
  }

  function stringArraysEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function skillRowsEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].title !== b[i].title) return false;
      if (clampSkillLevel(a[i].level) !== clampSkillLevel(b[i].level)) return false;
    }
    return true;
  }

  function elementFieldsMatch(item, orig) {
    if (item.type !== orig.type) return false;
    if (item.type === "list" || item.type === "tags") {
      return stringArraysEqual(parseElementLines(item.lines), (orig.items || []).map(cleanLine).filter(Boolean));
    }
    if (item.type === "snippet") {
      return normalizeSnippetCode(item.text) === normalizeSnippetCode(orig.text);
    }
    if (item.type === "heading") {
      return cleanLine(item.text) === cleanLine(orig.text);
    }
    if (item.type === "video") {
      return normalizeVideoInput(item.src) === normalizeVideoInput(orig.src);
    }
    if (item.type === "button") {
      return cleanLine(item.label) === cleanLine(orig.label) && cleanLine(item.url) === cleanLine(orig.url);
    }
    if (item.type === "skills") {
      var origRows = (orig.items || []).map(function (row) {
        return { title: cleanLine(row.title), level: clampSkillLevel(row.level) };
      }).filter(function (row) {
        return !!row.title;
      });
      return skillRowsEqual(normalizedSkillRows(item), origRows);
    }
    if (item.type === "music") {
      return cleanLine(item.label) === cleanLine(orig.label) && cleanLine(item.artist) === cleanLine(orig.artist);
    }
    return true;
  }

  function elementsMatchOriginal(builtin) {
    var originals = builtin && Array.isArray(builtin.elements) ? builtin.elements : [];
    if (elementItems.length !== originals.length) return false;
    for (var i = 0; i < originals.length; i++) {
      var item = elementItems[i];
      var orig = originals[i];
      if (!item || !orig) return false;
      if (item.ref !== orig.id) return false;
      if (!elementFieldsMatch(item, orig)) return false;
    }
    return true;
  }

  function buildElementEntries() {
    var entries = [];

    for (var i = 0; i < elementItems.length; i++) {
      var item = elementItems[i];
      var entry = { type: item.type };
      if (item.ref != null) entry.ref = item.ref;

      if (item.type === "list" || item.type === "tags") {
        var items = parseElementLines(item.lines);
        if (!items.length && item.ref == null) {
          throw new Error("Add at least one item to the new " + (item.type === "list" ? "list" : "tags") + ", or remove the element.");
        }
        entry.items = items;
      } else if (item.type === "snippet") {
        var snippet = normalizeSnippetCode(item.text);
        if (!snippet && item.ref == null) {
          throw new Error("Add some code to the new code snippet, or remove the element.");
        }
        entry.text = snippet;
      } else if (item.type === "heading") {
        var heading = cleanLine(item.text);
        if (!heading && item.ref == null) {
          throw new Error("Add text to the new heading, or remove the element.");
        }
        entry.text = heading;
      } else if (item.type === "video") {
        var rawVideo = cleanLine(item.src);
        if (!rawVideo && item.ref == null) {
          throw new Error("Add a video URL (https://…) to the new video embed, or remove the element.");
        }
        if (rawVideo && !isHttpUrl(rawVideo)) {
          throw new Error("The video URL must start with http:// or https://.");
        }
        entry.src = normalizeVideoInput(rawVideo);
      } else if (item.type === "button") {
        var label = cleanLine(item.label);
        var url = cleanLine(item.url);
        if (url && !isHttpUrl(url)) {
          throw new Error("The button link must start with http:// or https://.");
        }
        if (item.ref == null) {
          if (!label) throw new Error("Add a label for the new button, or remove the element.");
          if (!url) throw new Error("Add a link (https://…) for the new button.");
        }
        entry.label = label;
        entry.url = url;
      } else if (item.type === "skills") {
        var rows = normalizedSkillRows(item);
        if (!rows.length && item.ref == null) {
          throw new Error("Add at least one skill to the new skill list, or remove the element.");
        }
        entry.items = rows;
      } else if (item.type === "music") {
        entry.label = cleanLine(item.label);
        entry.artist = cleanLine(item.artist);
      }

      entries.push(entry);
    }

    return entries;
  }

  function renderElements() {
    if (!els.elementsList) return;
    els.elementsList.innerHTML = "";

    if (!elementItems.length) {
      var empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "No elements on this card yet. Add one below.";
      els.elementsList.appendChild(empty);
      return;
    }

    elementItems.forEach(function (item, index) {
      els.elementsList.appendChild(renderElementItem(item, index));
    });
  }

  function renderElementItem(item, index) {
    var row = document.createElement("div");
    row.className = "admin-element-item";
    row.setAttribute("data-element-uid", item.uid);

    var head = document.createElement("div");
    head.className = "admin-element-head";

    var typeLabel = document.createElement("span");
    typeLabel.className = "admin-element-type";
    typeLabel.textContent = (ELEMENT_LABELS[item.type] || item.type) + (item.ref == null ? " · added" : "");
    head.appendChild(typeLabel);

    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "admin-btn danger small";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove " + (ELEMENT_LABELS[item.type] || item.type) + " " + (index + 1));
    remove.addEventListener("click", function () {
      elementItems.splice(index, 1);
      renderElements();
    });
    head.appendChild(remove);
    row.appendChild(head);

    var fields = document.createElement("div");
    fields.className = "admin-element-fields";
    row.appendChild(fields);

    if (item.type === "list" || item.type === "tags") {
      var lines = document.createElement("textarea");
      lines.value = item.lines || "";
      lines.rows = Math.max(3, (item.lines || "").split("\n").length);
      lines.placeholder = item.type === "list" ? "One list item per line" : "One tag per line";
      lines.setAttribute("aria-label", item.type === "list" ? "List items (one per line)" : "Tags (one per line)");
      lines.addEventListener("input", function () {
        item.lines = lines.value;
      });
      fields.appendChild(lines);
    } else if (item.type === "snippet") {
      var code = document.createElement("textarea");
      code.value = item.text || "";
      code.rows = Math.max(3, (item.text || "").split("\n").length);
      code.spellcheck = false;
      code.placeholder = "Code shown in the snippet block";
      code.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      code.style.fontSize = "12px";
      code.setAttribute("aria-label", "Code snippet text");
      code.addEventListener("input", function () {
        item.text = code.value;
      });
      fields.appendChild(code);
    } else if (item.type === "heading") {
      var heading = document.createElement("input");
      heading.type = "text";
      heading.value = item.text || "";
      heading.placeholder = "Heading text";
      heading.setAttribute("aria-label", "Heading text");
      heading.addEventListener("input", function () {
        item.text = heading.value;
      });
      fields.appendChild(heading);
    } else if (item.type === "video") {
      var video = document.createElement("input");
      video.type = "text";
      video.inputMode = "url";
      video.value = item.src || "";
      video.placeholder = "https://www.youtube.com/watch?v=…";
      video.setAttribute("aria-label", "Video URL");
      video.addEventListener("input", function () {
        item.src = video.value;
      });
      fields.appendChild(video);
      var videoHint = document.createElement("p");
      videoHint.className = "hint";
      videoHint.style.margin = "0";
      videoHint.textContent = "YouTube or another https:// embed URL. Clear it to remove the video.";
      fields.appendChild(videoHint);
    } else if (item.type === "button") {
      var buttonLabel = document.createElement("input");
      buttonLabel.type = "text";
      buttonLabel.value = item.label || "";
      buttonLabel.placeholder = "Button text";
      buttonLabel.setAttribute("aria-label", "Button text");
      buttonLabel.addEventListener("input", function () {
        item.label = buttonLabel.value;
      });
      fields.appendChild(buttonLabel);

      var buttonUrl = document.createElement("input");
      buttonUrl.type = "text";
      buttonUrl.inputMode = "url";
      buttonUrl.value = item.url || "";
      buttonUrl.placeholder = "https://… (link opened when clicked)";
      buttonUrl.setAttribute("aria-label", "Button link URL");
      buttonUrl.addEventListener("input", function () {
        item.url = buttonUrl.value;
      });
      fields.appendChild(buttonUrl);

      if (item.ref != null && !item.url) {
        var buttonHint = document.createElement("p");
        buttonHint.className = "hint";
        buttonHint.style.margin = "0";
        buttonHint.textContent = "Leave the link empty to keep the button's built-in action.";
        fields.appendChild(buttonHint);
      }
    } else if (item.type === "skills") {
      item.items.forEach(function (skill, skillIndex) {
        var skillRow = document.createElement("div");
        skillRow.className = "admin-skill-row";

        var skillTitle = document.createElement("input");
        skillTitle.type = "text";
        skillTitle.value = skill.title || "";
        skillTitle.placeholder = "Skill name";
        skillTitle.setAttribute("aria-label", "Skill " + (skillIndex + 1) + " name");
        skillTitle.addEventListener("input", function () {
          skill.title = skillTitle.value;
        });
        skillRow.appendChild(skillTitle);

        var skillLevel = document.createElement("input");
        skillLevel.type = "number";
        skillLevel.min = "0";
        skillLevel.max = "100";
        skillLevel.step = "1";
        skillLevel.value = String(clampSkillLevel(skill.level));
        skillLevel.title = "Percent (0-100)";
        skillLevel.setAttribute("aria-label", "Skill " + (skillIndex + 1) + " percentage");
        skillLevel.addEventListener("input", function () {
          skill.level = skillLevel.value === "" ? 0 : Number(skillLevel.value);
        });
        skillRow.appendChild(skillLevel);

        var removeSkill = document.createElement("button");
        removeSkill.type = "button";
        removeSkill.className = "admin-btn danger small";
        removeSkill.textContent = "×";
        removeSkill.title = "Remove skill";
        removeSkill.setAttribute("aria-label", "Remove skill " + (skillIndex + 1));
        removeSkill.addEventListener("click", function () {
          item.items.splice(skillIndex, 1);
          renderElements();
        });
        skillRow.appendChild(removeSkill);

        fields.appendChild(skillRow);
      });

      var addSkill = document.createElement("button");
      addSkill.type = "button";
      addSkill.className = "admin-btn small";
      addSkill.textContent = "Add skill";
      addSkill.style.alignSelf = "flex-start";
      addSkill.addEventListener("click", function () {
        item.items.push({ title: "", level: 50 });
        renderElements();
      });
      fields.appendChild(addSkill);
    } else if (item.type === "music") {
      var song = document.createElement("input");
      song.type = "text";
      song.value = item.label || "";
      song.placeholder = "Song title";
      song.setAttribute("aria-label", "Song title");
      song.addEventListener("input", function () {
        item.label = song.value;
      });
      fields.appendChild(song);

      var artist = document.createElement("input");
      artist.type = "text";
      artist.value = item.artist || "";
      artist.placeholder = "Artist";
      artist.setAttribute("aria-label", "Artist");
      artist.addEventListener("input", function () {
        item.artist = artist.value;
      });
      fields.appendChild(artist);
    }

    return row;
  }

  function onAddElement() {
    var type = els.elementType ? els.elementType.value : "list";
    var fields = { type: type };

    if (type === "list" || type === "tags") fields.lines = "";
    else if (type === "snippet" || type === "heading") fields.text = "";
    else if (type === "video") fields.src = "";
    else if (type === "button") {
      fields.label = "";
      fields.url = "";
    } else if (type === "skills") {
      fields.items = [{ title: "", level: 50 }];
    } else {
      return;
    }

    elementItems.push(makeElementItem(fields));
    clearStatus();
    renderElements();

    /* Put the cursor in the first field of the new element. */
    var rows = els.elementsList ? els.elementsList.querySelectorAll(".admin-element-item") : [];
    var last = rows.length ? rows[rows.length - 1] : null;
    var focusable = last ? last.querySelector("textarea, input[type=text]") : null;
    if (focusable && focusable.focus) focusable.focus();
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
      dynamicCards = result.data || [];
      renderList(dynamicCards);
    } catch (err) {
      dynamicCards = [];
      els.list.innerHTML = "";
      var p = document.createElement("p");
      p.className = "admin-status err";
      p.textContent = errorMessage(err, "Could not load cards.");
      els.list.appendChild(p);
    }
  }

  function findDynamicCard(id) {
    for (var i = 0; i < dynamicCards.length; i++) {
      if (String(dynamicCards[i].id) === String(id)) return dynamicCards[i];
    }
    return null;
  }

  function imageSrcFromEntry(entry) {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object" && typeof entry.src === "string") return entry.src;
    return "";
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
      var first = Array.isArray(card.images) && card.images.length ? imageSrcFromEntry(card.images[0]) : "";
      if (first && isSafeImageSrc(first)) {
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
        startEditDynamic(card);
      });

      var del = document.createElement("button");
      del.type = "button";
      del.className = "admin-btn danger small";
      del.textContent = "Delete";
      del.addEventListener("click", function () {
        if (!window.confirm('Delete "' + (card.title || "Untitled") + '" permanently? Its images will be deleted too.')) return;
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
      var urls = collectStorageUrls(card && card.images).concat(
        collectAppearanceUrls(card && card.elements)
      );
      if (urls.length) await removeStorageUrls(urls);
      return true;
    } catch (err) {
      setStatus(errorMessage(err, "Could not delete the card."), "err");
      return false;
    }
  }

  /* ---------- image / storage helpers ---------- */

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
      var src =
        typeof entry === "string"
          ? entry
          : entry && typeof entry === "object" && typeof entry.src === "string"
          ? entry.src
          : "";
      if (src && storagePath(src)) urls.push(src);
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

  function storagePath(url) {
    var marker = "/storage/v1/object/public/" + bucket + "/";
    var index = String(url).indexOf(marker);
    return index === -1 ? null : String(url).slice(index + marker.length);
  }

})();
