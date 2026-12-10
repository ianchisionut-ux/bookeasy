(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const Core = globalThis.LocalFinderCore;
  const Store = globalThis.LocalFinderStore;
  const BookEasy = globalThis.LocalFinderBookEasy;
  const sourceNames = {facebook: "Căutare Pagini Facebook", "facebook-page": "Pagină Facebook", google: "Google", ads: "Meta Ad Library"};
  let currentTab;
  let currentSource;
  let context;
  let busy = false;
  let pendingImport;

  function sourceFor(raw) { return Core.classifyPageUrl(raw); }
  function captureLabel() { return currentSource === "facebook-page" ? "Preia datele paginii" : "Preia rezultatele vizibile"; }
  function result(message, isError) {
    $("capture-result").textContent = message;
    $("capture-result").hidden = false;
    $("capture-result").classList.toggle("error", !!isError);
  }
  async function updateCount() {
    $("popup-total").textContent = (await Store.getLeads()).length + " candidați salvați";
  }
  async function init() {
    const tabs = await chrome.tabs.query({active: true, currentWindow: true});
    currentTab = tabs[0];
    currentSource = currentTab && sourceFor(currentTab.url || "");
    if (currentTab && BookEasy?.isProspectingPage(currentTab.url)) {
      $("popup-context").textContent = "BookEasy · Prospectare firme";
      $("popup-tip").textContent = "Păstrează această fereastră deschisă până la confirmarea tuturor loturilor.";
      $("capture").hidden = true;
      $("bookeasy-import").hidden = false;
      $("bookeasy-import").disabled = false;
    } else if (currentSource) {
      const stored = await chrome.storage.local.get("lf:tab-context:" + currentTab.id);
      const previous = stored["lf:tab-context:" + currentTab.id];
      const actualQuery = new URL(currentTab.url).searchParams.get("q") || "";
      let expectedQuery = null;
      try { expectedQuery = previous && new URL(previous.url).searchParams.get("q"); } catch (_) {}
      // Reusing a tab or opening a business Page must not reuse an old city's context.
      if (previous && currentSource !== "facebook-page" && currentSource === previous.source && actualQuery === expectedQuery) context = previous;
      $("popup-context").textContent = sourceNames[currentSource] + (context ? " · " + context.city + " · " + context.category : currentSource === "facebook-page" ? " · nume și contacte afișate" : " · " + (actualQuery || "pagina curentă"));
      $("capture").textContent = captureLabel();
      $("capture").disabled = false;
    } else {
      $("popup-context").textContent = "Deschide pagina Facebook a firmei, o căutare de Pagini Facebook, Google sau Meta Ad Library, apoi apasă iconița extensiei în acel tab.";
    }
    await updateCount();
  }
  $("capture").addEventListener("click", async () => {
    if (busy || !currentTab || !currentSource) return;
    busy = true;
    $("capture").disabled = true;
    $("open-dashboard").disabled = true;
    $("capture").textContent = "Se preiau și se salvează…";
    $("capture-result").hidden = true;
    try {
      const values = await chrome.scripting.executeScript({target:{tabId:currentTab.id}, files:["core.js", "extractor.js"]});
      const found = values && values[0] && values[0].result;
      if (!found || !Object.hasOwn(sourceNames, found.source)) throw new Error("Pagina nu este compatibilă. Deschide pagina firmei sau rezultatele și apasă din nou iconița extensiei.");
      currentSource = found.source;
      if (!Array.isArray(found.items) || !found.items.length) {
        result((found.warnings && found.warnings.length ? found.warnings : ["Nu sunt rezultate vizibile de preluat."]).join("\n"), true);
        return;
      }
      // Verify both source and query after injection in case navigation happened.
      const match = context && found.source !== "facebook-page" && found.source === context.source && found.query === new URL(context.url).searchParams.get("q");
      const captureContext = {source:found.source, pageUrl:found.pageUrl, query:found.query, city:match ? context.city : "", category:match ? context.category : "", capturedAt:new Date().toISOString()};
      const saved = await Store.capture(found.items, captureContext);
      const withPhone = found.items.filter((item) => Core.normalizeContacts(item.phones || [], "phone").length > 0).length;
      const withEmail = found.items.filter((item) => Core.normalizeContacts(item.emails || [], "email").length > 0).length;
      const lines = [saved.added + " candidați noi. " + saved.updated + " existenți actualizați." + (saved.skipped ? " " + saved.skipped + " rezultate ignorate." : "")];
      lines.push("În captură: " + withPhone + " pagini cu telefon, " + withEmail + " cu e-mail.");
      if (Number.isFinite(saved.phonesAdded) && Number.isFinite(saved.emailsAdded)) lines.push("Contacte noi în listă: " + saved.phonesAdded + " telefoane, " + saved.emailsAdded + " e-mailuri.");
      if (!withPhone && !withEmail) lines.push("Contactele nu au fost identificate în zona vizibilă. Deschide secțiunea Despre / Contact a firmei și repetă captura.");
      lines.push("Firma, localitatea și apartenența contactelor se verifică în pagină.");
      if (Array.isArray(found.warnings)) lines.push(...found.warnings);
      result(lines.join("\n"), false);
      await updateCount();
    } catch (error) {
      const technical = error && error.message ? error.message : String(error);
      const permissions = /permission|cannot access|cannot be scripted|extensions gallery/i.test(technical);
      result(permissions ? "Accesul la acest tab nu este disponibil. Închide fereastra, selectează tabul cu pagina firmei sau rezultatele și deschide din nou iconița extensiei." : "Captura nu a fost salvată: " + technical, true);
    } finally {
      busy = false;
      $("capture").disabled = false;
      $("open-dashboard").disabled = false;
      $("capture").textContent = captureLabel();
    }
  });
  $("bookeasy-import").addEventListener("click", async () => {
    if (busy || !currentTab || !BookEasy?.isProspectingPage(currentTab.url)) return;
    busy = true;
    const importButton = $("bookeasy-import");
    importButton.disabled = true;
    $("open-dashboard").disabled = true;
    $("capture-result").hidden = true;
    try {
      if (!pendingImport) {
        const batches = BookEasy.buildImportBatches(await Store.getLeads());
        if (!batches.length) {
          result("Lista locală este goală. Salvează firme înainte de import.", true);
          return;
        }
        pendingImport = {batches, confirmed: 0, processed: 0};
      }
      const state = pendingImport;
      while (state.confirmed < state.batches.length) {
        const [active] = await chrome.tabs.query({active: true, currentWindow: true});
        if (active?.id !== currentTab.id || !BookEasy.isProspectingPage(active.url)) {
          throw new Error("Selectează pagina Prospectare firme din Super Admin BookEasy.");
        }
        const batch = state.batches[state.confirmed];
        importButton.textContent = "Se importă lotul " + (state.confirmed + 1) + " din " + state.batches.length + "…";
        const [injection] = await chrome.scripting.executeScript({
          target: {tabId: active.id},
          func: BookEasy.importBatchInTab,
          args: [batch.body],
        });
        if (!injection?.result?.ok) throw new Error(injection?.result?.error || "Lotul nu a fost confirmat.");
        state.confirmed += 1;
        state.processed += batch.count;
      }
      result(state.processed + " firme procesate în BookEasy · " + state.confirmed + " loturi confirmate.", false);
      pendingImport = undefined;
    } catch (error) {
      const progress = pendingImport ? "\nLoturi confirmate: " + pendingImport.confirmed + " din " + pendingImport.batches.length + "." : "";
      result((error?.message || "Importul a fost întrerupt.") + progress, true);
    } finally {
      busy = false;
      importButton.disabled = false;
      importButton.textContent = pendingImport ? "Reia importul în BookEasy" : "Importă în BookEasy";
      $("open-dashboard").disabled = false;
    }
  });
  $("open-dashboard").addEventListener("click", async () => {
    if (busy) return;
    try {
      const count = (await Store.getLeads()).length;
      await chrome.tabs.create({url:chrome.runtime.getURL("dashboard.html") + (count ? "#leads" : "#searches")});
      window.close();
    } catch (error) {result(error.message || String(error), true);}
  });
  init().catch((error) => result(error.message || String(error), true));
})();
