/* Local Finder — pure helpers. No network access or external dependencies. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalFinderCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var LIMITS = Object.freeze({ cities: 10, categories: 50, searches: 1000, termLength: 120 });
  var SOURCES = Object.freeze(["facebook", "google", "ads"]);
  var GOOGLE_HOST = /^(?:www\.)?google\.(?:com|ro|co\.uk|de|fr|es|it|hu|at|be|ch|nl|pl|ie|pt|dk|se|no|fi|com\.au|ca|co\.in|co\.jp|com\.br|com\.tr)$/;
  var PAGE_SECTION = /^(?:about(?:_contact_and_basic_info|_details)?|reviews|services|info|contact|details|menu|mentions|community)$/i;
  var CONTACT_SECTION = /^(?:about(?:_contact_and_basic_info|_details)?|info|contact|details)$/i;
  var DEFAULT_COLUMNS = Object.freeze([
    { key: "name", label: "Firmă / pagină" },
    { key: "facebookUrl", label: "Link Facebook" },
    { key: "city", label: "Localitate căutată" },
    { key: "category", label: "Domeniu căutat" },
    { key: "website", label: "Website verificat" },
    { key: "phone", label: "Telefon public" },
    { key: "email", label: "E-mail public" },
    { key: "status", label: "Status" },
    { key: "notes", label: "Observații" },
    { key: "source", label: "Sursă" },
    { key: "query", label: "Căutare" },
    { key: "collectedAt", label: "Data colectării" },
    { key: "evidenceText", label: "Text vizibil la colectare" }
  ]);

  function cleanText(value) {
    return String(value == null ? "" : value).normalize("NFC").replace(/\s+/g, " ").trim();
  }

  function stripDiacritics(value) {
    return String(value == null ? "" : value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[șş]/g, "s").replace(/[ȘŞ]/g, "S")
      .replace(/[țţ]/g, "t").replace(/[ȚŢ]/g, "T")
      .normalize("NFC");
  }

  // Used for comparison only. Display strings retain their original spelling.
  function normalizeText(value) {
    return stripDiacritics(cleanText(value)).toLowerCase();
  }

  function uniqueTerms(values, maximum) {
    if (!Array.isArray(values)) return [];
    var seen = new Set();
    var result = [];
    for (var index = 0; index < values.length && result.length < maximum; index += 1) {
      var value = cleanText(values[index]).slice(0, LIMITS.termLength).trim();
      // Deliberately retain accented and unaccented spellings as separate inputs.
      var key = value.toLowerCase();
      if (value && !seen.has(key)) {
        seen.add(key);
        result.push(value);
      }
    }
    return result;
  }

  function queryId(source, query) {
    // Encode the whole exact query: stable and collision-free within this format.
    return source + ":" + encodeURIComponent(query.toLowerCase().normalize("NFC"));
  }

  function buildSearchUrl(source, query) {
    if (source === "facebook") return "https://www.facebook.com/search/pages/?q=" + encodeURIComponent(query);
    if (source === "google") return "https://www.google.com/search?q=" + encodeURIComponent("site:facebook.com " + query);
    return "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=RO&q=" + encodeURIComponent(query) + "&search_type=keyword_unordered";
  }

  /**
   * Deterministic limits: first 10 distinct cities, first 50 distinct categories,
   * first 1000 distinct source/query pairs, in the supplied order.
   * Missing cities/categories or an empty sources array yield no searches.
   */
  function generateSearches(options) {
    options = options || {};
    var cities = uniqueTerms(options.cities, LIMITS.cities);
    var categories = uniqueTerms(options.categories, LIMITS.categories);
    var requestedSources = Array.isArray(options.sources) ? options.sources : SOURCES;
    var sources = Array.from(new Set(requestedSources.filter(function (source) { return SOURCES.indexOf(source) !== -1; })));
    var searches = [];
    var seen = new Set();
    for (var ci = 0; ci < cities.length; ci += 1) {
      for (var ca = 0; ca < categories.length; ca += 1) {
        var originalQuery = categories[ca] + " " + cities[ci];
        var spellings = [{ query: originalQuery, variant: "original" }];
        var plainQuery = stripDiacritics(originalQuery);
        if (options.variants !== false && plainQuery !== originalQuery) {
          spellings.push({ query: plainQuery, variant: "fara-diacritice" });
        }
        for (var sp = 0; sp < spellings.length; sp += 1) {
          for (var so = 0; so < sources.length; so += 1) {
            var source = sources[so];
            var spelling = spellings[sp];
            var id = queryId(source, spelling.query);
            if (seen.has(id)) continue;
            seen.add(id);
            searches.push({
              id: id,
              city: cities[ci],
              category: categories[ca],
              query: spelling.query,
              variant: spelling.variant,
              source: source,
              url: buildSearchUrl(source, spelling.query)
            });
            if (searches.length >= LIMITS.searches) return searches;
          }
        }
      }
    }
    return searches;
  }

  /**
   * Return a Facebook page/profile candidate URL or null. A valid URL does NOT
   * prove that the profile belongs to a business or is located in the city searched.
   */
  function canonicalFacebookUrl(raw) {
    try {
      var text = String(raw == null ? "" : raw).trim();
      if (!text || text.length > 4096) return null;
      if (/^(?:[a-z0-9-]+\.)*facebook\.com(?:[/:?#]|$)/i.test(text)) text = "https://" + text;
      if (!(text[0] === "/" || /^https?:\/\//i.test(text))) return null;
      var url = new URL(text, "https://www.facebook.com");
      for (var hop = 0; hop < 3; hop += 1) {
        if (!/^https?:$/.test(url.protocol) || url.port) return null;
        var host = url.hostname.toLowerCase();
        if (!(host === "facebook.com" || host.endsWith(".facebook.com"))) return null;
        if (url.pathname !== "/l.php") break;
        var target = url.searchParams.get("u");
        if (!target || hop === 2) return null;
        url = new URL(target, "https://www.facebook.com");
      }
      var pathname;
      try { pathname = decodeURIComponent(url.pathname); } catch (_) { return null; }
      var parts = pathname.split("/").filter(Boolean);
      if (!parts.length) return null;
      var first = parts[0].toLowerCase();
      if (first === "profile.php" && parts.length === 1) {
        var profileId = url.searchParams.get("id") || "";
        return /^\d{1,30}$/.test(profileId) ? "https://www.facebook.com/profile.php?id=" + profileId : null;
      }
      // Older public Page links can expose the same numeric Page ID.
      if (first === "pages" && (parts.length === 3 || (parts.length === 4 && PAGE_SECTION.test(parts[3]))) && /^\d{1,30}$/.test(parts[2])) {
        return "https://www.facebook.com/profile.php?id=" + parts[2];
      }
      if (first === "p" && (parts.length === 2 || (parts.length === 3 && PAGE_SECTION.test(parts[2])))) {
        var pageId = /-(\d{5,30})$/.exec(parts[1]);
        return pageId ? "https://www.facebook.com/profile.php?id=" + pageId[1] : null;
      }
      if (first === "pg" && parts.length >= 2 && parts.length <= 3) {
        parts = parts.slice(1);
        first = parts[0].toLowerCase();
      }
      var reserved = /^(?:me|feed|stories|groups|posts|reels?|watch|search|share|sharer|sharer\.php|photos?|photo\.php|events|marketplace|ads|help|login|login\.php|logout\.php|story|story\.php|people|permalink\.php|videos?|video\.php|hashtag|notifications|messages|messenger|friends|pages|p|pg|settings|privacy|policies|business|gaming|bookmarks|saved|memories|r\.php|checkpoint|recover|developers|dialog|l\.php|ajax|api|plugins|connect|profile\.php|home\.php|index\.php|facebook|about)$/;
      if (reserved.test(first)) return null;
      if (!/^[a-z0-9][a-z0-9._-]{0,149}$/i.test(parts[0])) return null;
      if (parts.length > 2) return null;
      if (parts.length === 2 && !PAGE_SECTION.test(parts[1])) return null;
      return "https://www.facebook.com/" + parts[0].toLowerCase() + "/";
    } catch (_) {
      return null;
    }
  }

  function classifyPageUrl(raw) {
    try {
      var url = new URL(String(raw));
      if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null;
      var host = url.hostname.toLowerCase();
      var path = url.pathname.replace(/\/+$/, "");
      if (GOOGLE_HOST.test(host) && path === "/search") return "google";
      if (!(host === "facebook.com" || host.endsWith(".facebook.com"))) return null;
      if (path === "/search/pages") return "facebook";
      if (path === "/ads/library") return "ads";
      if (!canonicalFacebookUrl(url.href)) return null;
      var parts = decodeURIComponent(path).split("/").filter(Boolean);
      // Canonicalization accepts useful candidate links, while extraction is
      // deliberately limited to the Page header and its contact/About tabs.
      if (parts[0] === "l.php") return null;
      var section = parts[0] === "pages" ? parts[3] : (parts[0] === "pg" || parts[0] === "p") ? parts[2] : parts[1];
      if (section && !CONTACT_SECTION.test(section)) return null;
      var sk = url.searchParams.get("sk");
      if (sk && !CONTACT_SECTION.test(sk)) return null;
      if (url.searchParams.has("story_fbid") || url.searchParams.has("comment_id") || url.searchParams.has("reply_comment_id")) return null;
      return "facebook-page";
    } catch (_) { return null; }
  }

  function facebookAboutUrl(raw) {
    var value = canonicalFacebookUrl(raw);
    if (!value) return null;
    var url = new URL(value);
    if (url.pathname === "/profile.php") {
      url.searchParams.set("sk", "about_contact_and_basic_info");
      return url.href;
    }
    return value + "about/";
  }

  function normalizePhone(value) {
    if (typeof value !== "string") return "";
    var input = value.trim();
    if (!input || input.length > 100) return "";
    if (/^tel:/i.test(input)) {
      input = input.slice(4).split(/[;?]/)[0];
      try { input = decodeURIComponent(input); } catch (_) { return ""; }
    }
    if (!/^\+?[0-9\s().-]+$/.test(input)) return "";
    var number = input.replace(/[\s().-]/g, "");
    if (number.startsWith("00")) number = "+" + number.slice(2);
    if (/^0[2378]\d{8}$/.test(number)) number = "+4" + number;
    // The trunk zero is sometimes displayed as +40 (0)7..., not an extra digit.
    if (/^\+400[2378]\d{8}$/.test(number)) number = "+40" + number.slice(4);
    if (!/^\+[1-9]\d{6,14}$/.test(number)) return "";
    if (number.startsWith("+40") && !/^\+40[2378]\d{8}$/.test(number)) return "";
    if (/^(\d)\1+$/.test(number.slice(1))) return "";
    return number;
  }

  function normalizeEmail(value) {
    if (typeof value !== "string") return "";
    var input = value.trim();
    if (/^mailto:/i.test(input)) {
      input = input.slice(7).split("?")[0];
      try { input = decodeURIComponent(input); } catch (_) { return ""; }
    }
    if (!input || input.length > 254 || /[\s\u0000-\u001f]/.test(input)) return "";
    var pieces = input.split("@");
    if (pieces.length !== 2 || !pieces[0] || pieces[0].length > 64 || /^\.|\.$|\.\./.test(pieces[0])) return "";
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(pieces[0])) return "";
    var labels = pieces[1].split(".");
    if (labels.length < 2 || !/^[a-z]{2,63}$/i.test(labels[labels.length - 1])) return "";
    if (labels.some(function (part) { return !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part); })) return "";
    return input.toLowerCase();
  }

  function normalizeContacts(values, type) {
    var normalizer = type === "email" || type === "emails" ? normalizeEmail : (type === "phone" || type === "phones") ? normalizePhone : null;
    if (!normalizer) return [];
    var list = Array.isArray(values) ? values : [values];
    var result = [];
    var seen = new Set();
    for (var index = 0; index < list.length && index < 100; index += 1) {
      if (typeof list[index] !== "string") continue;
      var parts = list[index].slice(0, 4000).split(/[\n\r;,|]+/);
      for (var pi = 0; pi < parts.length; pi += 1) {
        var item = normalizer(parts[pi]);
        if (item && !seen.has(item)) { seen.add(item); result.push(item); }
        if (result.length >= 10) return result;
      }
    }
    return result;
  }

  function extractContacts(value) {
    var input = typeof value === "string" ? value.slice(0, 30000) : "";
    var phones = [];
    var emails = [];
    var emailPattern = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}/gi;
    var emailMatches = input.match(emailPattern) || [];
    for (var ei = 0; ei < emailMatches.length; ei += 1) {
      var email = normalizeEmail(emailMatches[ei].replace(/\.$/, ""));
      if (email) emails.push(email);
    }
    var lines = input.split(/[\r\n]+/);
    for (var li = 0; li < lines.length; li += 1) {
      var line = lines[li];
      var normalized = normalizeText(line);
      // A ten-digit ID can look exactly like a Romanian phone. Never treat a
      // labelled ID, price, date or follower count as a phone number.
      if (/(?:library\s*id|ad\s*id|id(?:-ul)?\s*(?:din\s*)?bibliotec|\b(?:cui|cif|iban)\b|(?:order|invoice)\s*(?:id|number)|\b(?:lei|ron|eur|followers|urmaritori)\b)/i.test(normalized) &&
          !/(?:telefon|phone|mobile|mobil|tel\s*[:.]|call\b|suna|contact)/i.test(normalized)) continue;
      line = line.replace(/(?:library\s*id|ad\s*id|id(?:-ul)?\s*(?:din\s*)?bibliotec[aăi]*)\s*[:#-]?\s*[0-9][0-9 \t-]*/gi, " ");
      var phonePattern = /(^|[^a-z0-9@+])((?:\+|00)[ \t\u00a0]*[1-9](?:[ \t\u00a0().-]*[0-9]){6,14}|0[2378](?:[ \t\u00a0().-]*[0-9]){8})(?![a-z0-9@])/gi;
      var match;
      while ((match = phonePattern.exec(line))) {
        var phone = normalizePhone(match[2]);
        if (phone) phones.push(phone);
      }
    }
    return { phones: normalizeContacts(phones, "phone"), emails: normalizeContacts(emails, "email") };
  }

  // Quoting handles delimiters/newlines; the apostrophe neutralizes spreadsheet
  // formula prefixes, including prefixes hidden after spaces or zero-width marks.
  function csvCell(value) {
    var text = String(value == null ? "" : value);
    if (/^[\t\r\n]/.test(text) || /^[\s\uFEFF\u200B-\u200D]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function exportCsv(rows, columns) {
    var selected = Array.isArray(columns) && columns.length ? columns : DEFAULT_COLUMNS;
    var header = selected.map(function (column) { return csvCell(typeof column === "string" ? column : column.label || column.key); }).join(";");
    var body = (Array.isArray(rows) ? rows : []).map(function (row) {
      return selected.map(function (column) {
        var key = typeof column === "string" ? column : column.key;
        return csvCell(row && row[key]);
      }).join(";");
    });
    return "\uFEFF" + [header].concat(body).join("\r\n") + "\r\n";
  }

  return Object.freeze({
    LIMITS: LIMITS,
    SOURCES: SOURCES,
    DEFAULT_COLUMNS: DEFAULT_COLUMNS,
    normalizeText: normalizeText,
    stripDiacritics: stripDiacritics,
    generateSearches: generateSearches,
    canonicalFacebookUrl: canonicalFacebookUrl,
    classifyPageUrl: classifyPageUrl,
    facebookAboutUrl: facebookAboutUrl,
    normalizePhone: normalizePhone,
    normalizeEmail: normalizeEmail,
    normalizeContacts: normalizeContacts,
    extractContacts: extractContacts,
    csvCell: csvCell,
    exportCsv: exportCsv
  });
});
