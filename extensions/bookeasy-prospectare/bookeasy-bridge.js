(function (root) {
  "use strict";

  const maxLeads = 5000;
  const maxBatchLeads = 250;
  const maxBatchBytes = 1024 * 1024;
  const envelopeStart = '{"leads":[';
  const envelopeEnd = ']}';

  function isProspectingPage(raw) {
    try {
      const url = new URL(raw);
      return url.origin === 'https://bookeasy.ro' && url.pathname === '/superadmin/prospectare' &&
        !url.username && !url.password;
    } catch (_) {
      return false;
    }
  }

  function buildImportBatches(leads) {
    if (!Array.isArray(leads) || leads.length > maxLeads) throw new Error('Lista poate conține cel mult 5.000 de firme.');
    const encoder = new TextEncoder();
    const envelopeBytes = encoder.encode(envelopeStart + envelopeEnd).length;
    const batches = [];
    let records = [];
    let size = envelopeBytes;

    function finishBatch() {
      batches.push({body: envelopeStart + records.join(',') + envelopeEnd, count: records.length});
      records = [];
      size = envelopeBytes;
    }

    for (const lead of leads) {
      // The local storage key is an extension detail. BookEasy generates its own ID.
      const {id, ...record} = lead;
      const serialized = JSON.stringify(record);
      const bytes = encoder.encode(serialized).length;
      if (envelopeBytes + bytes > maxBatchBytes) throw new Error('O firmă nu încape în limita de 1 MiB per lot.');
      if (records.length === maxBatchLeads || size + (records.length ? 1 : 0) + bytes > maxBatchBytes) finishBatch();
      size += (records.length ? 1 : 0) + bytes;
      records.push(serialized);
    }
    if (records.length) finishBatch();
    return batches;
  }

  // Chrome serializes this function into the current tab's isolated world.
  // It cannot rely on anything declared outside the function body.
  async function importBatchInTab(body) {
    if (location.origin !== 'https://bookeasy.ro' || location.pathname !== '/superadmin/prospectare' ||
        location.username || location.password) {
      return {ok:false, error:'Selectează pagina Prospectare firme din Super Admin BookEasy.'};
    }
    try {
      const response = await fetch('/api/superadmin/prospectare/import', {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {'Content-Type': 'application/json'},
        body,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const error = typeof payload?.error === 'string' ? payload.error.trim().slice(0, 250) : '';
        return {ok:false, error: error || 'Importul nu a fost confirmat. Verifică sesiunea Super Admin BookEasy.'};
      }
      window.dispatchEvent(new Event('bookeasy:prospectare-imported'));
      return {ok:true};
    } catch (_) {
      return {ok:false, error:'Importul nu a fost confirmat. Verifică sesiunea Super Admin și conexiunea, apoi reîncearcă.'};
    }
  }

  const bridge = Object.freeze({isProspectingPage, buildImportBatches, importBatchInTab});
  if (typeof module !== 'undefined' && module.exports) module.exports = bridge;
  else root.LocalFinderBookEasy = bridge;
})(globalThis);
