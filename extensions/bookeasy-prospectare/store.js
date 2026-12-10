(function (root) {
  'use strict';

  // All writes share an origin-scoped Web Lock. Each lead and visited query has
  // its own key, so independent records never overwrite a whole stored list.
  const PREFIX = 'lf:';
  const SETTINGS = PREFIX + 'settings';
  const LEAD_PREFIX = PREFIX + 'lead:';
  const VISIT_PREFIX = PREFIX + 'visited:';
  const LOCK = 'cautare-firme-locale:storage';
  const MAX_LEADS = 5000;
  const MAX_QUERY_ID = 4096;
  const STATUSES = new Set(['de-verificat', 'potrivita', 'nerelevanta']);
  let localWriteQueue = Promise.resolve();

  function storage() {
    if (!root.chrome || !root.chrome.storage || !root.chrome.storage.local) {
      throw new Error('Stocarea extensiei nu este disponibilă. Deschide instrumentul din extensia instalată.');
    }
    return root.chrome.storage.local;
  }

  function core() {
    if (!root.LocalFinderCore || typeof root.LocalFinderCore.canonicalFacebookUrl !== 'function') {
      throw new Error('Componenta de căutare nu este disponibilă. Reîncarcă extensia.');
    }
    return root.LocalFinderCore;
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value, limit, multiline) {
    if (typeof value !== 'string') return '';
    const clean = value.replace(/\u0000/g, '').replace(/\r\n?/g, '\n');
    return (multiline ? clean : clean.replace(/\s+/g, ' ')).trim().slice(0, limit);
  }

  function canonical(value) {
    if (typeof value !== 'string' || value.length > 4096) return null;
    try { return core().canonicalFacebookUrl(value) || null; }
    catch (_) { return null; }
  }

  function hasOwn(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
  }

  function contacts(value, type, strict) {
    const label = type === 'phone' ? 'numere de telefon' : 'adrese de e-mail';
    if (value === undefined || value === null || value === '') return [];
    if ((!Array.isArray(value) && typeof value !== 'string') ||
        (Array.isArray(value) && value.some(function (item) { return typeof item !== 'string'; }))) {
      if (strict) throw new Error('Introdu ' + label + ' valide, separate prin punct și virgulă.');
      return [];
    }
    const input = Array.isArray(value) ? value.slice(0, strict ? 11 : 50) : [value];
    const parts = [];
    for (const raw of input) {
      if (strict && raw.length > 4000) throw new Error('Lista de contacte este prea lungă.');
      for (const part of raw.slice(0, 4000).split(/[\n;,|]+/)) {
        const cleaned = part.trim();
        if (cleaned) parts.push(cleaned);
        if (!strict && parts.length >= 50) break;
      }
      if (!strict && parts.length >= 50) break;
    }
    if (strict && parts.length > 10) throw new Error('Poți salva cel mult 10 ' + label + ' pentru o firmă.');
    if (typeof core().normalizeContacts !== 'function') {
      throw new Error('Componenta pentru contacte lipsește. Reîncarcă extensia actualizată.');
    }
    if (strict && parts.some(function (part) { return !core().normalizeContacts([part], type).length; })) {
      throw new Error(type === 'phone'
        ? 'Număr de telefon invalid. Folosește un număr românesc complet sau prefixul internațional + / 00.'
        : 'Adresă de e-mail invalidă. Separă adresele multiple prin punct și virgulă.');
    }
    return core().normalizeContacts(parts, type);
  }

  function contactField(raw, field) {
    const type = field === 'phones' ? 'phone' : 'email';
    return contacts(hasOwn(raw, field) ? raw[field] : raw[type], type, false);
  }

  function contactFlags(raw) {
    const flags = isObject(raw) ? raw : {};
    return { phones: flags.phones === true, emails: flags.emails === true };
  }

  function mergeContacts(previous, incoming, field) {
    return contacts(previous.concat(incoming), field === 'phones' ? 'phone' : 'email', false);
  }

  function applyContactEdits(previous, next, fields) {
    next.contactsEdited = contactFlags(previous && previous.contactsEdited);
    for (const field of ['phones', 'emails']) {
      if (hasOwn(fields, field) && JSON.stringify(previous ? previous[field] : []) !== JSON.stringify(fields[field])) {
        next.contactsEdited[field] = true;
      }
    }
  }

  function website(value, strict) {
    let raw = text(value, 2049, false);
    if (!raw) return '';
    if (/^www\./i.test(raw)) raw = 'https://' + raw;
    try {
      if (raw.length > 2048) throw new Error('length');
      const url = new URL(raw);
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
        throw new Error('protocol');
      }
      if (url.href.length > 2048) throw new Error('length');
      return url.href;
    } catch (_) {
      if (strict) throw new Error('Website-ul trebuie să fie o adresă http:// sau https:// validă, fără date de autentificare.');
      return '';
    }
  }

  function iso(value, fallback) {
    if (typeof value === 'string' && value.length < 50 && Number.isFinite(Date.parse(value))) {
      return new Date(value).toISOString();
    }
    return fallback || '';
  }

  function later(a, b) { return !a || (b && b > a) ? b : a; }
  function leadKey(url) { return LEAD_PREFIX + encodeURIComponent(url); }
  function visitKey(id) { return VISIT_PREFIX + encodeURIComponent(id); }

  function mutation(task) {
    storage();
    if (root.navigator && root.navigator.locks && typeof root.navigator.locks.request === 'function') {
      return root.navigator.locks.request(LOCK, { mode: 'exclusive' }, task);
    }
    // Older runtimes: serialize writes within this extension document.
    const run = localWriteQueue.then(task, task);
    localWriteQueue = run.catch(function () {});
    return run;
  }

  function cleanSettings(value) {
    if (!isObject(value)) throw new Error('Configurația trebuie să fie un obiect valid.');
    function terms(items, maximum, label) {
      if (!Array.isArray(items) || !items.length || items.length > maximum) {
        throw new Error('Configurația importată trebuie să conțină între 1 și ' + maximum + ' ' + label + '.');
      }
      const clean = items.map(function (item) {
        if (typeof item !== 'string' || !item.trim() || item.trim().length > 120) {
          throw new Error('Fiecare localitate și domeniu trebuie să conțină între 1 și 120 de caractere.');
        }
        return text(item, 120, false);
      });
      return Array.from(new Set(clean));
    }
    if (!Array.isArray(value.sources) || !value.sources.length || value.sources.length > 3 ||
        value.sources.some(function (source) { return !['facebook', 'google', 'ads'].includes(source); })) {
      throw new Error('Configurația trebuie să conțină cel puțin o sursă validă: Facebook, Google sau Meta Ad Library.');
    }
    if (value.variants !== undefined && typeof value.variants !== 'boolean') {
      throw new Error('Opțiunea pentru diacritice este invalidă în configurația importată.');
    }
    return {
      cities: terms(value.cities, 10, 'localități'),
      categories: terms(value.categories, 50, 'domenii'),
      variants: value.variants !== false,
      sources: Array.from(new Set(value.sources))
    };
  }

  function cleanSource(value, now) {
    if (!isObject(value)) return null;
    const url = website(value.url || value.pageUrl, false);
    return {
      source: text(value.source, 40, false) || 'necunoscut',
      url: url,
      query: text(value.query, 300, false),
      city: text(value.city, 120, false),
      category: text(value.category, 120, false),
      capturedAt: iso(value.capturedAt, now)
    };
  }

  function sourceId(source) {
    return JSON.stringify([source.source, source.url, source.query, source.city, source.category]);
  }

  function mergeSources(previous, incoming, now) {
    const map = new Map();
    for (const raw of [].concat(Array.isArray(previous) ? previous.slice(-10) : [], Array.isArray(incoming) ? incoming.slice(-10) : [])) {
      const item = cleanSource(raw, now);
      if (!item) continue;
      const id = sourceId(item);
      if (map.has(id)) {
        item.capturedAt = later(map.get(id).capturedAt, item.capturedAt);
        map.delete(id);
      }
      map.set(id, item);
    }
    return Array.from(map.values()).slice(-10);
  }

  function mergeEvidence(previous, incoming) {
    const pieces = (text(incoming, 500, true) + '\n' + text(previous, 500, true)).split(/\n+/).map(function (item) {
      return text(item, 500, false);
    }).filter(Boolean);
    return Array.from(new Set(pieces)).slice(0, 10).join('\n').slice(0, 500);
  }

  function cleanLead(raw, now) {
    if (!isObject(raw)) return null;
    const url = canonical(raw.facebookUrl || raw.id);
    const name = text(raw.name, 200, false);
    if (!url || !name) return null;
    const added = iso(raw.addedAt, now);
    return {
      id: url,
      name: name,
      facebookUrl: url,
      cityQuery: text(raw.cityQuery, 120, false),
      categoryQuery: text(raw.categoryQuery, 120, false),
      confirmedCity: text(raw.confirmedCity, 120, false),
      website: website(raw.website, false),
      phones: contactField(raw, 'phones'),
      emails: contactField(raw, 'emails'),
      contactsEdited: contactFlags(raw.contactsEdited),
      note: text(raw.note, 4000, true),
      status: STATUSES.has(raw.status) ? raw.status : 'de-verificat',
      addedAt: added,
      lastSeenAt: iso(raw.lastSeenAt, added),
      sources: mergeSources([], raw.sources, now),
      evidenceText: text(raw.evidenceText, 500, true)
    };
  }

  function leadMap(snapshot, now) {
    const map = new Map();
    for (const [key, value] of Object.entries(snapshot)) {
      if (!key.startsWith(LEAD_PREFIX)) continue;
      const lead = cleanLead(value, now);
      if (lead && key === leadKey(lead.id)) map.set(lead.id, lead);
    }
    return map;
  }

  function sortedLeads(map) {
    return Array.from(map.values()).sort(function (a, b) {
      return b.addedAt.localeCompare(a.addedAt) || a.name.localeCompare(b.name, 'ro');
    });
  }

  function progressFrom(snapshot) {
    const result = Object.create(null);
    for (const [key, value] of Object.entries(snapshot)) {
      if (!key.startsWith(VISIT_PREFIX)) continue;
      try {
        const id = decodeURIComponent(key.slice(VISIT_PREFIX.length));
        const timestamp = iso(value);
        if (id && id.length <= MAX_QUERY_ID && timestamp) result[id] = timestamp;
      } catch (_) {}
    }
    return result;
  }

  async function getSettings() {
    const result = await storage().get(SETTINGS);
    return isObject(result[SETTINGS]) ? cleanSettings(result[SETTINGS]) : null;
  }

  async function saveSettings(value) {
    const settings = cleanSettings(value);
    return mutation(async function () {
      await storage().set({ [SETTINGS]: settings });
      return settings;
    });
  }

  async function getProgress() {
    return progressFrom(await storage().get(null));
  }

  async function markVisited(queryId) {
    const id = text(queryId, MAX_QUERY_ID + 1, false);
    if (!id || id.length > MAX_QUERY_ID) throw new Error('Identificatorul căutării este invalid.');
    return mutation(async function () {
      const timestamp = new Date().toISOString();
      await storage().set({ [visitKey(id)]: timestamp });
      return timestamp;
    });
  }

  async function getLeads() {
    const now = new Date().toISOString();
    return sortedLeads(leadMap(await storage().get(null), now));
  }

  async function capture(items, context) {
    if (!Array.isArray(items) || items.length > MAX_LEADS) {
      throw new Error('Captura trebuie să conțină cel mult 5.000 de rezultate.');
    }
    const now = new Date().toISOString();
    const inputContext = isObject(context) ? context : {};
    const source = cleanSource(inputContext, now);
    return mutation(async function () {
      const map = leadMap(await storage().get(null), now);
      const changes = Object.create(null);
      const addedIds = new Set();
      const updatedIds = new Set();
      let skipped = 0;
      let phonesAdded = 0;
      let emailsAdded = 0;
      for (const item of items) {
        if (!isObject(item)) { skipped++; continue; }
        const url = canonical(item.facebookUrl);
        const name = text(item.name, 200, false);
        if (!url || !name) { skipped++; continue; }
        const existing = map.get(url);
        if (!existing && map.size >= MAX_LEADS) { skipped++; continue; }
        const lead = existing ? { ...existing } : {
          id: url, name: name, facebookUrl: url,
          cityQuery: source.city, categoryQuery: source.category,
          confirmedCity: '', website: '', note: '', status: 'de-verificat',
          phones: [], emails: [], contactsEdited: { phones: false, emails: false },
          addedAt: source.capturedAt || now, lastSeenAt: source.capturedAt || now,
          sources: [], evidenceText: ''
        };
        if (!lead.name) lead.name = name;
        if (!lead.cityQuery) lead.cityQuery = source.city;
        if (!lead.categoryQuery) lead.categoryQuery = source.category;
        lead.lastSeenAt = later(lead.lastSeenAt, source.capturedAt || now);
        lead.sources = mergeSources(lead.sources, [source], now);
        lead.evidenceText = mergeEvidence(lead.evidenceText, item.evidenceText);
        for (const field of ['phones', 'emails']) {
          if (lead.contactsEdited[field]) continue;
          const previousCount = lead[field].length;
          lead[field] = mergeContacts(lead[field], contactField(item, field), field);
          if (field === 'phones') phonesAdded += lead[field].length - previousCount;
          else emailsAdded += lead[field].length - previousCount;
        }
        if (!existing) addedIds.add(url);
        else if (JSON.stringify(existing) !== JSON.stringify(lead)) {
          if (!addedIds.has(url)) updatedIds.add(url);
        }
        else { skipped++; continue; }
        map.set(url, lead);
        changes[leadKey(url)] = lead;
      }
      if (Object.keys(changes).length) await storage().set(changes);
      return { added: addedIds.size, updated: updatedIds.size, skipped: skipped, total: map.size,
        phonesAdded: phonesAdded, emailsAdded: emailsAdded };
    });
  }

  function userPatch(patch, onlyNonempty) {
    const result = {};
    if (!isObject(patch)) throw new Error('Datele firmei sunt invalide.');
    for (const [field, max, multiline] of [
      ['name', 200, false], ['confirmedCity', 120, false], ['note', 4000, true]
    ]) {
      if (!Object.prototype.hasOwnProperty.call(patch, field)) continue;
      const value = text(patch[field], max, multiline);
      if (field === 'name' && !value) throw new Error('Numele firmei este obligatoriu.');
      if (!onlyNonempty || value) result[field] = value;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'website')) {
      const value = website(patch.website, true);
      if (!onlyNonempty || value) result.website = value;
    }
    for (const [field, type] of [['phones', 'phone'], ['emails', 'email']]) {
      if (!hasOwn(patch, field)) continue;
      const value = contacts(patch[field], type, true);
      if (!onlyNonempty || value.length) result[field] = value;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
      if (!STATUSES.has(patch.status)) throw new Error('Statusul firmei este invalid.');
      if (!onlyNonempty || patch.status !== 'de-verificat') result.status = patch.status;
    }
    return result;
  }

  async function saveLead(id, patch) {
    const url = canonical(id);
    if (!url) throw new Error('Linkul Facebook este invalid.');
    const fields = userPatch(patch, false);
    return mutation(async function () {
      const key = leadKey(url);
      const snapshot = await storage().get(key);
      const lead = cleanLead(snapshot[key], new Date().toISOString());
      if (!lead) throw new Error('Firma nu mai există în lista salvată.');
      const next = { ...lead, ...fields };
      applyContactEdits(lead, next, fields);
      await storage().set({ [key]: next });
      return next;
    });
  }

  async function addManual(record) {
    if (!isObject(record)) throw new Error('Datele firmei sunt invalide.');
    const url = canonical(record.facebookUrl || record.id);
    const name = text(record.name, 200, false);
    if (!url) throw new Error('Introdu un link valid către o pagină Facebook.');
    if (!name) throw new Error('Numele firmei este obligatoriu.');
    const fields = userPatch(record, true);
    const now = new Date().toISOString();
    return mutation(async function () {
      const map = leadMap(await storage().get(null), now);
      const existing = map.get(url);
      if (!existing && map.size >= MAX_LEADS) throw new Error('Limita de 5.000 de firme a fost atinsă.');
      const next = existing ? { ...existing, ...fields } : cleanLead({
        ...record, ...fields, name: name, facebookUrl: url,
        addedAt: now, lastSeenAt: now, sources: []
      }, now);
      applyContactEdits(existing, next, fields);
      next.lastSeenAt = now;
      next.sources = mergeSources(next.sources, [{ source: 'manual', url: url, capturedAt: now }], now);
      next.evidenceText = mergeEvidence(next.evidenceText, record.evidenceText);
      const changed = !existing || JSON.stringify(existing) !== JSON.stringify(next);
      if (changed) await storage().set({ [leadKey(url)]: next });
      return { added: existing ? 0 : 1, updated: existing && changed ? 1 : 0,
        skipped: existing && !changed ? 1 : 0, total: map.size + (existing ? 0 : 1) };
    });
  }

  async function removeLead(id) {
    const url = canonical(id);
    if (!url) throw new Error('Linkul Facebook este invalid.');
    return mutation(async function () {
      await storage().remove(leadKey(url));
      return true;
    });
  }

  async function exportBundle() {
    return mutation(async function () {
      const now = new Date().toISOString();
      const snapshot = await storage().get(null);
      return {
        schemaVersion: 1,
        app: 'CautareFirmeLocale',
        exportedAt: now,
        settings: isObject(snapshot[SETTINGS]) ? cleanSettings(snapshot[SETTINGS]) : null,
        progress: progressFrom(snapshot),
        leads: sortedLeads(leadMap(snapshot, now))
      };
    });
  }

  async function importBundle(bundle) {
    if (!isObject(bundle) || bundle.schemaVersion !== 1 || bundle.app !== 'CautareFirmeLocale' || !Array.isArray(bundle.leads)) {
      throw new Error('Fișierul nu este o copie JSON validă pentru Căutare Firme Locale, versiunea 1.');
    }
    if (bundle.leads.length > MAX_LEADS) throw new Error('Importul poate conține cel mult 5.000 de firme.');
    const now = new Date().toISOString();
    return mutation(async function () {
      const snapshot = await storage().get(null);
      const map = leadMap(snapshot, now);
      const changes = Object.create(null);
      const addedIds = new Set();
      const updatedIds = new Set();
      let skipped = 0;
      for (const raw of bundle.leads) {
        const incoming = cleanLead(raw, now);
        if (!incoming) { skipped++; continue; }
        const existing = map.get(incoming.id);
        if (!existing && map.size >= MAX_LEADS) { skipped++; continue; }
        if (!existing) {
          addedIds.add(incoming.id);
          map.set(incoming.id, incoming);
          changes[leadKey(incoming.id)] = incoming;
          continue;
        }
        const next = { ...existing };
        for (const field of ['name', 'confirmedCity', 'website', 'note', 'cityQuery', 'categoryQuery']) {
          if (!next[field] && incoming[field]) next[field] = incoming[field];
        }
        next.contactsEdited = contactFlags(existing.contactsEdited);
        for (const field of ['phones', 'emails']) {
          if (next.contactsEdited[field]) continue;
          if (!next[field].length && incoming.contactsEdited[field]) {
            // A manually cleared field in a backup remains cleared after restore.
            next[field] = incoming[field].slice();
            next.contactsEdited[field] = true;
          } else {
            next[field] = mergeContacts(next[field], incoming[field], field);
          }
        }
        if (next.status === 'de-verificat' && incoming.status !== 'de-verificat') next.status = incoming.status;
        next.lastSeenAt = later(next.lastSeenAt, incoming.lastSeenAt);
        next.sources = mergeSources(next.sources, incoming.sources, now);
        next.evidenceText = mergeEvidence(next.evidenceText, incoming.evidenceText);
        if (JSON.stringify(existing) === JSON.stringify(next)) { skipped++; continue; }
        if (!addedIds.has(next.id)) updatedIds.add(next.id);
        map.set(next.id, next);
        changes[leadKey(next.id)] = next;
      }
      // Import is an explicit restore action: valid backup settings replace the
      // current configuration, while visited searches always merge by newest
      // timestamp. Candidate notes and other nonempty user fields stay intact.
      if (bundle.settings !== null && bundle.settings !== undefined) {
        changes[SETTINGS] = cleanSettings(bundle.settings);
      }
      if (isObject(bundle.progress)) {
        let processed = 0;
        for (const [rawId, rawDate] of Object.entries(bundle.progress)) {
          if (++processed > 10000) break;
          const id = text(rawId, MAX_QUERY_ID + 1, false);
          const date = iso(rawDate);
          if (!id || id.length > MAX_QUERY_ID || !date) continue;
          const key = visitKey(id);
          changes[key] = later(iso(snapshot[key]), date);
        }
      }
      if (Object.keys(changes).length) await storage().set(changes);
      return { added: addedIds.size, updated: updatedIds.size, skipped: skipped, total: map.size };
    });
  }

  function watch(callback) {
    storage();
    if (typeof callback !== 'function') throw new Error('Funcția de actualizare este invalidă.');
    const event = root.chrome.storage.onChanged;
    if (!event || typeof event.addListener !== 'function') throw new Error('Actualizarea automată a listei nu este disponibilă.');
    const listener = function (changes, area) {
      if (area === 'local' && Object.keys(changes).some(function (key) { return key.startsWith(PREFIX); })) {
        callback(changes, area);
      }
    };
    event.addListener(listener);
    return function () { event.removeListener(listener); };
  }

  const api = Object.freeze({ getSettings, saveSettings, getProgress, markVisited,
    getLeads, capture, saveLead, addManual, removeLead, exportBundle, importBundle, watch });
  root.LocalFinderStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
