/* Local dashboard. All captured strings are rendered as text, never as HTML. */
(function () {
  "use strict";
  const Core = globalThis.LocalFinderCore;
  const Store = globalThis.LocalFinderStore;
  const $ = (id) => document.getElementById(id);
  const sourceNames = {facebook: "Căutare Facebook", "facebook-page": "Pagină Facebook", google: "Google", ads: "Meta Ad Library"};
  const statusNames = {"de-verificat": "De verificat", potrivita: "Potrivită", nerelevanta: "Nerelevantă"};
  const presets = ["Salon de înfrumusețare", "Frizerie", "Restaurant", "Service auto", "Detailing auto", "Construcții", "Instalator", "Contabilitate", "Curățenie", "Mobilă la comandă"];
  const defaults = {cities: ["Zalău"], categories: presets, variants: true, sources: ["facebook", "google"]};
  let settings = defaults;
  let queries = [];
  let leads = [];
  let progress = {};
  let toastTimer;
  let refreshTimer;
  let opening = false;
  let deleteArmed = false;
  let editorContactSnapshot = {phones: "", emails: ""};

  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function notify(message) {
    $("toast").textContent = message;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {$("toast").hidden = true;}, 5500);
  }
  function showError(error) {
    $("app-message").textContent = error && error.message ? error.message : String(error);
    $("app-message").hidden = false;
  }
  function guard(task) {
    return async (event) => {
      try { await task(event); } catch (error) { notify(error.message || String(error)); }
    };
  }
  function switchView(name) {
    if (!["searches", "leads", "guide"].includes(name)) name = "searches";
    for (const section of document.querySelectorAll(".view")) section.hidden = section.id !== "view-" + name;
    for (const button of document.querySelectorAll(".nav-button")) {
      button.classList.toggle("active", button.dataset.view === name);
      button.setAttribute("aria-current", button.dataset.view === name ? "page" : "false");
    }
    history.replaceState(null, "", "#" + name);
  }
  function fillSettings(value) {
    $("cities").value = value.cities.join("\n");
    $("categories").value = value.categories.join("\n");
    $("variants").checked = value.variants !== false;
    for (const source of ["facebook", "google", "ads"]) $("source-" + source).checked = value.sources.includes(source);
  }
  function readLines(id) {
    return Array.from(new Set($(id).value.split(/\r?\n/).map((text) => text.trim()).filter(Boolean)));
  }
  function readSettings() {
    const value = {
      cities: readLines("cities"), categories: readLines("categories"),
      variants: $("variants").checked,
      sources: ["facebook", "google", "ads"].filter((source) => $("source-" + source).checked)
    };
    if (!value.cities.length || !value.categories.length) throw new Error("Introdu cel puțin o localitate și un domeniu.");
    if (!value.sources.length) throw new Error("Bifează cel puțin o sursă de căutare.");
    if (value.cities.length > 10 || value.categories.length > 50) throw new Error("Limita unui lot este de 10 localități și 50 de domenii.");
    if ([...value.cities, ...value.categories].some((text) => text.length > 120)) throw new Error("Fiecare localitate sau domeniu poate avea cel mult 120 de caractere.");
    return value;
  }
  function renderStats() {
    $("stat-total").textContent = queries.length;
    $("stat-opened").textContent = queries.filter((query) => progress[query.id]).length;
    $("stat-leads").textContent = leads.length;
    $("nav-search-count").textContent = queries.length;
    $("nav-lead-count").textContent = leads.length;
    $("queue-summary").textContent = settings.cities.join(", ") + " · " + settings.categories.length + " domenii";
  }
  function filteredQueries() {
    const source = $("query-source-filter").value;
    const pending = $("only-pending").checked;
    return queries.filter((query) => (source === "all" || source === query.source) && (!pending || !progress[query.id]));
  }
  function renderQueries() {
    const filtered = filteredQueries();
    const fragment = document.createDocumentFragment();
    for (const query of filtered) {
      const row = node("div", "query-row");
      row.append(node("span", "source-symbol " + query.source, {facebook: "f", google: "G", ads: "Ad"}[query.source]));
      const info = node("div", "query-info");
      const title = node("p", "query-name", query.query);
      title.title = query.query;
      const meta = node("div", "query-meta");
      meta.append(node("span", "", sourceNames[query.source]), node("span", "", query.variant === "original" ? "Forma introdusă" : "Fără diacritice"));
      if (progress[query.id]) meta.append(node("span", "query-opened", "Deschisă"));
      info.append(title, meta);
      const button = node("button", "button button-secondary", "Deschide ↗");
      button.type = "button";
      button.setAttribute("aria-label", "Deschide " + query.query + " pe " + sourceNames[query.source]);
      button.addEventListener("click", guard(() => openQuery(query)));
      row.append(info, button);
      fragment.append(row);
    }
    $("query-list").replaceChildren(fragment);
    $("query-visible-count").textContent = filtered.length + " rezultate";
    $("query-empty").hidden = filtered.length > 0;
    const next = filtered.find((query) => !progress[query.id]);
    $("next-search-top").disabled = !next || opening;
    $("next-search-bottom").disabled = !next || opening;
  }
  async function openQuery(query) {
    if (opening) return;
    opening = true;
    try {
      const tab = await chrome.tabs.create({url: query.url});
      // Separate per-tab context: it never changes the confirmed business city.
      await chrome.storage.local.set({["lf:tab-context:" + tab.id]: {...query, openedAt: new Date().toISOString()}});
      await Store.markVisited(query.id);
      progress[query.id] = new Date().toISOString();
      renderStats();
    } finally { opening = false; renderQueries(); }
  }
  async function openNext() {
    const next = filteredQueries().find((query) => !progress[query.id]);
    if (next) await openQuery(next);
    else notify("Toate căutările din filtrul curent au fost deschise.");
  }
  function filteredLeads() {
    const needle = Core.normalizeText($("lead-search").value);
    const phoneNeedle = /^[+\d\s().-]+$/.test(needle) ? needle.replace(/\D/g, "") : "";
    const status = $("lead-status-filter").value;
    const contactFilter = $("lead-contact-filter").value;
    return leads.filter((lead) => {
      const phones = contacts(lead, "phones");
      const emails = contacts(lead, "emails");
      const contactMatches = contactFilter === "all" ||
        (contactFilter === "phone" && phones.length > 0) ||
        (contactFilter === "email" && emails.length > 0) ||
        (contactFilter === "both" && phones.length > 0 && emails.length > 0) ||
        (contactFilter === "missing" && (!phones.length || !emails.length)) ||
        (contactFilter === "none" && !phones.length && !emails.length);
      const textMatches = !needle || Core.normalizeText([lead.name, lead.cityQuery, lead.categoryQuery, lead.confirmedCity, lead.website, lead.note, phones.join(" "), emails.join(" ")].join(" ")).includes(needle) ||
        (phoneNeedle.length >= 3 && phones.some((phone) => phone.replace(/\D/g, "").includes(phoneNeedle)));
      return (status === "all" || lead.status === status) && contactMatches && textMatches;
    });
  }
  function contacts(lead, field) {
    return Core.normalizeContacts(lead[field] || [], field === "phones" ? "phone" : "email");
  }
  function contactCell(values, kind) {
    const cell = node("td", "contact-cell " + kind);
    if (values.length) {
      for (const value of values) cell.append(node("span", "contact-value", value));
    } else cell.append(node("span", "muted", "Negăsit"));
    return cell;
  }
  function externalLink(label, url, className) {
    const anchor = node("a", className || "", label);
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    return anchor;
  }
  function renderLeads() {
    const filtered = filteredLeads();
    const fragment = document.createDocumentFragment();
    for (const lead of filtered) {
      const row = node("tr");
      const nameCell = node("td");
      nameCell.append(externalLink(lead.name, lead.facebookUrl, "lead-name"));
      const category = lead.categoryQuery ? "Domeniu căutat: " + lead.categoryQuery : "Adăugat fără domeniu de căutare";
      nameCell.append(node("small", "", category));
      const aboutUrl = Core.facebookAboutUrl(lead.facebookUrl);
      if (aboutUrl) nameCell.append(externalLink("Despre / Contact ↗", aboutUrl, "lead-about"));
      if (lead.note) nameCell.append(node("small", "lead-note-preview", lead.note));
      const cityCell = node("td");
      cityCell.append(node("span", "", lead.confirmedCity || "Neconfirmată"));
      if (lead.cityQuery) cityCell.append(node("small", "", "Căutat: " + lead.cityQuery));
      const webCell = node("td");
      if (lead.website) {
        try { const url = new URL(lead.website); if (/^https?:$/.test(url.protocol)) webCell.append(externalLink(url.hostname.replace(/^www\./, ""), url.href)); else webCell.textContent = "Necompletat"; }
        catch (_) { webCell.textContent = "Necompletat"; }
      } else webCell.append(node("span", "muted", "Necompletat"));
      const stateCell = node("td");
      stateCell.append(node("span", "badge " + lead.status, statusNames[lead.status] || "De verificat"));
      const actionCell = node("td");
      const edit = node("button", "button button-secondary", "Detalii");
      edit.type = "button";
      edit.setAttribute("aria-label", "Editează " + lead.name);
      edit.addEventListener("click", () => openEditor(lead));
      actionCell.append(edit);
      row.append(nameCell, cityCell, contactCell(contacts(lead, "phones"), "phone"), contactCell(contacts(lead, "emails"), "email"), webCell, stateCell, actionCell);
      fragment.append(row);
    }
    $("lead-table-body").replaceChildren(fragment);
    $("lead-visible-count").textContent = filtered.length + " din " + leads.length;
    const withPhone = filtered.filter((lead) => contacts(lead, "phones").length > 0).length;
    const withEmail = filtered.filter((lead) => contacts(lead, "emails").length > 0).length;
    $("lead-contact-summary").textContent = withPhone + " cu telefon · " + withEmail + " cu e-mail în lista filtrată. „Negăsit” înseamnă că datele nu au fost identificate în capturi.";
    $("lead-empty").hidden = filtered.length !== 0;
    const emptyTitle = $("lead-empty").querySelector("h3");
    const emptyText = $("lead-empty").querySelector("p");
    emptyTitle.textContent = leads.length ? "Niciun candidat în acest filtru." : "Lista începe cu prima captură.";
    emptyText.textContent = leads.length ? "Modifică textul căutat, starea sau filtrul de contacte." : "Deschide o căutare sau pagina unei firme și preia datele din iconița extensiei.";
    $("empty-to-search").hidden = leads.length > 0;
    $("export-csv").disabled = filtered.length === 0;
  }
  async function refresh() {
    [leads, progress] = await Promise.all([Store.getLeads(), Store.getProgress()]);
    renderStats(); renderQueries(); renderLeads();
  }
  function openEditor(lead) {
    deleteArmed = false;
    $("lead-form").reset();
    $("edit-error").textContent = "";
    $("edit-id").value = lead ? lead.id : "";
    $("lead-dialog-title").textContent = lead ? "Editează detaliile" : "Adaugă un candidat";
    $("edit-name").value = lead ? lead.name : "";
    $("edit-facebook").value = lead ? lead.facebookUrl : "";
    $("edit-facebook").readOnly = !!lead;
    $("edit-city").value = lead ? lead.confirmedCity || "" : "";
    $("edit-website").value = lead ? lead.website || "" : "";
    $("edit-phones").value = lead ? contacts(lead, "phones").join("\n") : "";
    $("edit-emails").value = lead ? contacts(lead, "emails").join("\n") : "";
    editorContactSnapshot = {phones: $("edit-phones").value, emails: $("edit-emails").value};
    const protectedFields = lead && lead.contactsEdited ? [lead.contactsEdited.phones ? "telefon" : "", lead.contactsEdited.emails ? "e-mail" : ""].filter(Boolean) : [];
    $("edit-contact-help").textContent = "Un contact pe rând, maximum 10 din fiecare tip. Câmpurile modificate manual, inclusiv cele golite, sunt păstrate la capturile următoare." + (protectedFields.length ? " Corecturi păstrate: " + protectedFields.join(", ") + "." : "");
    $("edit-about").hidden = !lead;
    if (lead) $("edit-about").href = Core.facebookAboutUrl(lead.facebookUrl) || lead.facebookUrl;
    $("edit-note").value = lead ? lead.note || "" : "";
    $("edit-status").value = lead ? lead.status : "de-verificat";
    $("delete-lead").hidden = !lead;
    $("delete-lead").textContent = "Șterge candidatul";
    const sources = lead && Array.isArray(lead.sources) ? lead.sources : [];
    $("edit-context").hidden = !lead;
    if (lead) {
      const lines = ["Oraș căutat: " + (lead.cityQuery || "nespecificat"), "Domeniu căutat: " + (lead.categoryQuery || "nespecificat")];
      if (sources.length) lines.push("Surse: " + Array.from(new Set(sources.map((source) => sourceNames[source.source] || source.source))).join(", "));
      if (lead.evidenceText) lines.push("Text preluat: " + lead.evidenceText);
      $("edit-context").textContent = lines.join("\n");
    }
    $("lead-dialog").showModal();
  }
  async function saveEditor(event) {
    event.preventDefault();
    $("save-lead").disabled = true;
    $("edit-error").textContent = "";
    try {
      const patch = {name: $("edit-name").value.trim(), confirmedCity: $("edit-city").value.trim(), website: $("edit-website").value.trim(), note: $("edit-note").value.trim(), status: $("edit-status").value};
      if (!patch.name) throw new Error("Numele candidatului este obligatoriu.");
      const id = $("edit-id").value;
      // Another tab may enrich this lead while its editor is open. Submit only
      // contacts actually changed in this form so a stale form does not erase them.
      for (const field of ["phones", "emails"]) {
        const value = $("edit-" + field).value.trim();
        if (!id || value !== editorContactSnapshot[field]) patch[field] = value;
      }
      if (id) await Store.saveLead(id, patch);
      else await Store.addManual({...patch, facebookUrl: $("edit-facebook").value.trim()});
      $("lead-dialog").close();
      await refresh();
      notify("Candidatul a fost salvat.");
    } catch (error) { $("edit-error").textContent = error.message || String(error); }
    finally { $("save-lead").disabled = false; }
  }
  async function deleteLead() {
    if (!deleteArmed) {
      deleteArmed = true;
      $("delete-lead").textContent = "Confirmă ștergerea";
      $("edit-error").textContent = "Apasă din nou pentru a șterge această înregistrare.";
      return;
    }
    const id = $("edit-id").value;
    if (!id) return;
    await Store.removeLead(id);
    $("lead-dialog").close();
    await refresh();
    notify("Candidatul a fost șters.");
  }
  function download(name, contents, type) {
    const url = URL.createObjectURL(new Blob([contents], {type}));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = name;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function dateStamp() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  }
  function exportCsv() {
    const rows = filteredLeads().map((lead) => ({...lead, phonesText: contacts(lead, "phones").join(" | "), emailsText: contacts(lead, "emails").join(" | "), statusLabel: statusNames[lead.status], sourceLabels: Array.from(new Set((lead.sources || []).map((source) => sourceNames[source.source] || source.source))).join(", "), sourceQueries: (lead.sources || []).map((source) => source.query).filter(Boolean).join(" | "), sourceUrls: Array.from(new Set((lead.sources || []).map((source) => source.url).filter(Boolean))).join(" | ")}));
    const columns = [
      {key:"name",label:"Nume candidat"},{key:"facebookUrl",label:"Link Facebook"},
      {key:"phonesText",label:"Telefon"},{key:"emailsText",label:"E-mail"},
      {key:"cityQuery",label:"Oraș căutat (neconfirmat)"},{key:"confirmedCity",label:"Localitate verificată"},
      {key:"categoryQuery",label:"Domeniu căutat"},{key:"website",label:"Website verificat"},
      {key:"statusLabel",label:"Stare"},{key:"note",label:"Notițe"},
      {key:"sourceLabels",label:"Surse"},{key:"sourceQueries",label:"Căutări"},{key:"sourceUrls",label:"Adrese sursă"},
      {key:"addedAt",label:"Data adăugării (UTC)"},{key:"lastSeenAt",label:"Ultima captură (UTC)"},
      {key:"evidenceText",label:"Text preluat"}
    ];
    download("Firme_locale_" + dateStamp() + ".csv", Core.exportCsv(rows, columns), "text/csv;charset=utf-8");
    notify(rows.length + " candidați exportați în CSV.");
  }
  async function exportJson() {
    const bundle = await Store.exportBundle();
    download("Firme_locale_backup_" + dateStamp() + ".json", JSON.stringify(bundle, null, 2), "application/json;charset=utf-8");
    notify("Copia JSON a fost exportată.");
  }
  async function importJson(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("Fișierul depășește limita de 20 MB.");
      const bundle = JSON.parse(await file.text());
      const result = await Store.importBundle(bundle);
      settings = await Store.getSettings() || defaults;
      fillSettings(settings);
      queries = Core.generateSearches(settings);
      await refresh();
      notify("Import: " + result.added + " noi, " + result.updated + " actualizate, " + result.skipped + " ignorate.");
    } catch (error) { notify("Import nereușit: " + (error.message || String(error))); }
    finally { event.target.value = ""; }
  }
  async function init() {
    if (!globalThis.chrome || !chrome.storage || !chrome.storage.local) throw new Error("Încarcă acest folder ca extensie Chrome din chrome://extensions, apoi deschide dashboardul din iconița extensiei. Deschiderea fișierului HTML direct nu activează funcțiile extensiei.");
    settings = await Store.getSettings() || defaults;
    if (!Array.isArray(settings.cities) || !Array.isArray(settings.categories) || !Array.isArray(settings.sources)) settings = defaults;
    fillSettings(settings);
    queries = Core.generateSearches(settings);
    await Store.saveSettings(settings);
    document.querySelectorAll(".nav-button").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.view)));
    $("settings-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const next = readSettings();
        settings = next; queries = Core.generateSearches(next);
        await Store.saveSettings(next);
        renderStats(); renderQueries();
        $("settings-feedback").textContent = queries.length + " căutări generate." + (queries.length === 1000 ? " Limita lotului a fost atinsă; folosește un lot separat pentru restul combinațiilor." : "");
      } catch (error) { $("settings-feedback").textContent = error.message; }
    });
    $("preset-categories").addEventListener("click", () => {$("categories").value = presets.join("\n"); $("settings-feedback").textContent = "Domeniile au fost completate. Apasă „Generează căutările” pentru aplicare.";});
    $("next-search-top").addEventListener("click", guard(openNext));
    $("next-search-bottom").addEventListener("click", guard(openNext));
    $("query-source-filter").addEventListener("change", renderQueries);
    $("only-pending").addEventListener("change", renderQueries);
    $("lead-search").addEventListener("input", renderLeads);
    $("lead-status-filter").addEventListener("change", renderLeads);
    $("lead-contact-filter").addEventListener("change", renderLeads);
    $("add-manual").addEventListener("click", () => openEditor(null));
    $("empty-to-search").addEventListener("click", () => switchView("searches"));
    $("lead-form").addEventListener("submit", saveEditor);
    $("delete-lead").addEventListener("click", guard(deleteLead));
    ["close-dialog", "cancel-edit"].forEach((id) => $(id).addEventListener("click", () => $("lead-dialog").close()));
    $("export-csv").addEventListener("click", exportCsv);
    ["export-json", "backup-side"].forEach((id) => $(id).addEventListener("click", guard(exportJson)));
    $("import-json").addEventListener("click", () => $("import-file").click());
    $("import-file").addEventListener("change", importJson);
    Store.watch(() => {clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refresh().catch(showError), 80);});
    switchView(location.hash.slice(1));
    await refresh();
  }
  init().catch(showError);
})();
