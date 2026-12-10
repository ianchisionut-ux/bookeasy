/*
 * Read-only extraction from the current rendered tab. Requires core.js first.
 * No cookies, requests, scrolling, clicks, messages or background access.
 */
(function () {
  "use strict";
  var Core = globalThis.LocalFinderCore;
  var current = new URL(location.href);
  var source = Core ? Core.classifyPageUrl(current.href) : null;
  var query = source === "facebook-page" ? "" : current.searchParams.get("q") || "";
  var result = { pageUrl: "", source: source || "unsupported", query: query, cityHint: "", items: [], warnings: [] };
  var safeUrl = new URL(current.origin + current.pathname);
  if (query) safeUrl.searchParams.set("q", query);
  if (source === "facebook-page") {
    ["id", "sk"].forEach(function (key) {
      if (current.searchParams.has(key)) safeUrl.searchParams.set(key, current.searchParams.get(key));
    });
  }
  result.pageUrl = safeUrl.href;
  if (!Core || !source) {
    result.warnings.push(!Core ? "Componenta de extragere lipsește. Reîncarcă extensia."
      : "Pagina nu este compatibilă. Sunt acceptate paginile Facebook și secțiunile lor Despre/Contact, căutările Facebook › Pagini, Google și Biblioteca de reclame Meta.");
    return result;
  }

  var BLOCKED = '[hidden], [aria-hidden="true"], nav, [role="navigation"], [role="banner"], aside, [role="dialog"], script, style, template, noscript';
  var PAGE_BLOCKED = 'article, [role="article"], [role="feed"], [data-pagelet*="FeedUnit"], [data-pagelet*="ProfileTimeline"], [data-ad-preview="message"], [data-ad-comet-preview="message"], [aria-label*="Comment" i], [aria-label*="Comentariu" i], [aria-label*="Chat" i]';
  var CONTACT_HEADING = /^(?:intro|introducere|about|despre|details|detalii|contact|contact info(?:rmation)?|contact and basic info(?:rmation)?|date de contact|informa[tțţ]ii(?:le)? de contact(?: [sșş]i de baz[aă])?|informa[tțţ]ii de baz[aă]|overview|prezentare general[aă])$/i;
  var CONTACT_LABEL = /^(?:phone(?: number)?|mobile(?: phone)?|telephone|telefon(?: mobil)?|num[aă]r de telefon|mobil|e-?mail|adres[aă] de e-?mail|website|site web)\s*:?$/i;

  function clean(value) { return String(value == null ? "" : value).replace(/\s+/g, " ").trim(); }
  function plain(value) { return Core.normalizeText(value); }
  function inViewport(rect) {
    return rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth;
  }
  function fullyInViewport(rect) {
    return inViewport(rect) && rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth;
  }
  function rendered(element, viewport, detail) {
    if (!element || !element.isConnected || !element.getClientRects().length || element.closest(BLOCKED)) return false;
    if (detail && element.closest(PAGE_BLOCKED)) return false;
    if (typeof element.checkVisibility === "function" && !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    var style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || Number(style.opacity) === 0) return false;
    return !viewport || inViewport(element.getBoundingClientRect());
  }
  function canonical(raw) {
    try {
      var url = new URL(raw, current.href);
      if (/^(?:www\.)?google\./i.test(url.hostname) && url.pathname === "/url") {
        var target = url.searchParams.get("q") || url.searchParams.get("url");
        if (!target) return null;
        url = new URL(target, current.href);
      }
      return Core.canonicalFacebookUrl(url.href);
    } catch (_) { return null; }
  }
  function usableName(value) {
    var name = clean(value).replace(/\s*[|–—-]\s*Facebook\s*$/i, "").replace(/,?\s+(?:link|legătură)\s*$/i, "").trim();
    if (name.length < 2 || name.length > 200) return "";
    if (/^(?:facebook|home|acasa|log in|login|conectare|autentificare|sign up|inscrie-te|follow|following|urmareste|urmaresti|imi place|like|liked|vezi pagina|vezi mai mult|see more|see all|view page|view profile|vezi profilul|mai multe|mesaj|message|trimite mesaj|contact us|learn more|afla mai multe|ad library|biblioteca de reclame|about|despre|reviews|recenzii|photos|fotografii|videos|videoclipuri|sponsored|sponsorizat|posts|postari|contact|details|detalii)$/.test(plain(name))) return "";
    if (/^(?:profile picture|fotografia de profil|poza de profil|cover photo|fotografia de coperta)\b/.test(plain(name))) return "";
    return name;
  }
  function nameFrom(anchor) {
    var heading = anchor.querySelector('h1,h2,h3,h4,[role="heading"]');
    if (source === "google" && !heading) return "";
    return usableName(heading ? heading.innerText : anchor.innerText || anchor.getAttribute("aria-label"));
  }
  function facebookPageName(scope, target) {
    var headings = scope.querySelectorAll('h1,[role="heading"][aria-level="1"]');
    for (var hi = 0; hi < headings.length && hi < 20; hi += 1) {
      // The visible profile header can sit above the current scroll position.
      if (!rendered(headings[hi], false, true)) continue;
      var headingName = usableName(headings[hi].innerText);
      if (headingName) return headingName;
    }
    // On About, Facebook can repeat the name in links to the profile without a heading.
    // Ignore navigation tabs and require all named links to the profile to agree.
    var profileLinks = scope.querySelectorAll('a[href]');
    var names = new Map();
    for (var index = 0; index < profileLinks.length && index < 1000; index += 1) {
      var link = profileLinks[index];
      if (link.getAttribute("role") === "tab" || !rendered(link, false, true)
        || link.closest('[role="tablist"]') || canonical(link.href) !== target) continue;
      var linkName = usableName(link.innerText);
      if (linkName) names.set(plain(linkName), linkName);
    }
    return names.size === 1 ? names.values().next().value : "";
  }
  function hasOtherPage(node, target) {
    var links = node.querySelectorAll("a[href]");
    if (links.length > 100) return true;
    for (var index = 0; index < links.length; index += 1) {
      if (!rendered(links[index], false, source === "facebook-page")) continue;
      var url = canonical(links[index].href || links[index].getAttribute("href"));
      if (url && url !== target) return true;
    }
    return false;
  }
  function boundary(node) {
    return !node || node.tagName === "BODY" || node.tagName === "MAIN" || node.getAttribute("role") === "main" || node.id === "search" || node.id === "rso";
  }

  // Text-node ranges keep hidden/offscreen descendants out of a visible parent.
  // Same-line fragments are joined, including split spans in result snippets.
  function visibleText(root, detail) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var parts = [];
    var previousTop = null;
    var total = 0;
    var node;
    for (var count = 0; count < 1800 && (node = walker.nextNode()); count += 1) {
      var parent = node.parentElement;
      var value = clean(node.nodeValue);
      if (!value || !rendered(parent, true, detail)) continue;
      var range = document.createRange();
      range.selectNodeContents(node);
      var rects = Array.from(range.getClientRects());
      var rect = rects.find(inViewport);
      // Reading the whole text node when only one of its lines is visible can
      // leak an offscreen contact into the capture. Skip partial text nodes;
      // a later manual scroll can bring the complete node into view.
      if (!rect || rects.some(function (part) { return !fullyInViewport(part); })) continue;
      if (total + value.length > 15000) break;
      parts.push((parts.length ? (previousTop !== null && Math.abs(rect.top - previousTop) < 7 ? " " : "\n") : "") + value);
      total += value.length;
      previousTop = rects.length === 1 ? rect.top : null;
    }
    return parts.join("");
  }
  function readContacts(region, detail) {
    var text = visibleText(region, detail);
    var contacts = Core.extractContacts(text);
    var links = region.querySelectorAll("a[href]");
    for (var index = 0; index < links.length && index < 300; index += 1) {
      var link = links[index];
      if (!rendered(link, true, detail)) continue;
      var href = link.getAttribute("href") || "";
      if (/^tel:/i.test(href)) contacts.phones.push(href);
      if (/^mailto:/i.test(href)) contacts.emails.push(href);
    }
    return { phones: Core.normalizeContacts(contacts.phones, "phone"), emails: Core.normalizeContacts(contacts.emails, "email"), text: text };
  }

  function searchCard(anchor, target) {
    var best = anchor;
    var node = anchor.parentElement;
    for (var depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      if (boundary(node)) break;
      if (clean(node.innerText).length > 6500 || hasOtherPage(node, target)) break;
      // A neighbouring non-Facebook Google result must also stop the climb.
      if (source === "google" && node.querySelectorAll('h3, [role="heading"][aria-level="3"]').length > 1) break;
      best = node;
    }
    return best;
  }
  function advertiserCard(anchor, target) {
    var node = anchor.parentElement;
    for (var depth = 0; node && depth < 10; depth += 1, node = node.parentElement) {
      if (boundary(node) || clean(node.innerText).length > 9000 || hasOtherPage(node, target)) break;
      var text = plain(node.innerText);
      if (/(?:library\s*id|ad\s*library\s*id|id(?:-ul)?\s*(?:din\s*)?bibliotec|started running|a inceput (?:sa ruleze|difuzarea))/i.test(text)) return node;
    }
    return null;
  }

  function contactRegions(scope, target) {
    var regions = new Set();
    var labels = scope.querySelectorAll('h2,h3,h4,[role="heading"],span,address,[itemprop="telephone"],[itemprop="email"]');
    for (var index = 0; index < labels.length && index < 2500; index += 1) {
      var label = labels[index];
      if (!rendered(label, false, true)) continue;
      var labelText = clean(label.innerText);
      var rowLabel = CONTACT_LABEL.test(labelText);
      var heading = CONTACT_HEADING.test(labelText);
      var semantic = label.tagName === "ADDRESS" || /^(?:telephone|email)$/.test(label.getAttribute("itemprop") || "");
      if (!rowLabel && !heading && !semantic) continue;
      var node = semantic ? label : label.parentElement;
      var best = null;
      for (var depth = 0; node && depth < (rowLabel ? 4 : 7); depth += 1, node = node.parentElement) {
        if (boundary(node) || clean(node.innerText).length > (rowLabel ? 1800 : 6500) || hasOtherPage(node, target)) break;
        if (node.closest(PAGE_BLOCKED) || node.querySelector(PAGE_BLOCKED)) break;
        var headings = node.querySelectorAll('h1,h2,h3,[role="heading"]');
        if (Array.from(headings).some(function (other) { return other !== label && !CONTACT_HEADING.test(clean(other.innerText)); })) break;
        best = node;
        if (rowLabel || semantic) {
          var found = readContacts(node, true);
          if (found.phones.length || found.emails.length) break;
        }
      }
      if (best) regions.add(best);
    }
    var isContactTab = /\/(?:about(?:_contact_and_basic_info|_details)?|info|contact|details)\/?$/i.test(current.pathname) || /^(?:about(?:_contact_and_basic_info|_details)?|info|contact|details)$/i.test(current.searchParams.get("sk") || "");
    if (isContactTab) {
      var links = scope.querySelectorAll('a[href^="tel:" i],a[href^="mailto:" i]');
      for (var li = 0; li < links.length && li < 100; li += 1) {
        var link = links[li];
        var parent = link.parentElement;
        if (rendered(link, true, true) && parent && !hasOtherPage(parent, target)) regions.add(parent);
      }
    }
    return Array.from(regions);
  }

  var scope = source === "google" ? document.querySelector("#search, main, [role='main']") : document.querySelector("[role='main'], main");
  scope = scope || document.body;
  if (!scope) { result.warnings.push("Conținutul paginii nu este încă disponibil."); return result; }

  if (source === "facebook-page") {
    var pageUrl = Core.canonicalFacebookUrl(current.href);
    var name = facebookPageName(scope, pageUrl);
    if (!name) {
      result.warnings.push("Numele paginii nu a fost identificat în antet. Încarcă pagina firmei și secțiunea Despre/Contact, apoi repetă capturarea.");
      return result;
    }
    var phones = [];
    var emails = [];
    var evidence = [];
    contactRegions(scope, pageUrl).forEach(function (region) {
      var found = readContacts(region, true);
      phones = phones.concat(found.phones);
      emails = emails.concat(found.emails);
      if (found.text) evidence.push(found.text);
    });
    var detail = { name: name, facebookUrl: pageUrl, phones: Core.normalizeContacts(phones, "phone"), emails: Core.normalizeContacts(emails, "email"), evidenceText: Array.from(new Set(evidence)).join("\n").slice(0, 1000) };
    result.items.push(detail);
    if (!detail.phones.length && !detail.emails.length) result.warnings.push("Numele a fost preluat, dar nu apar contacte în secțiunile vizibile recunoscute. Deschide Despre/Contact și derulează până la telefon sau e-mail. Datele din imagini nu sunt citite.");
    return result;
  }

  var anchors = scope.querySelectorAll("a[href], [role='link'][href]");
  var seen = new Map();
  for (var ai = 0; ai < anchors.length && ai < 5000; ai += 1) {
    var anchor = anchors[ai];
    if (!rendered(anchor, true, false)) continue;
    var facebookUrl = canonical(anchor.href || anchor.getAttribute("href"));
    if (!facebookUrl) continue;
    var name = nameFrom(anchor);
    if (!name) continue;
    var card = source === "ads" ? advertiserCard(anchor, facebookUrl) : searchCard(anchor, facebookUrl);
    if (!card) continue;
    var found = readContacts(card, false);
    var item = { name: name, facebookUrl: facebookUrl, phones: found.phones, emails: found.emails, evidenceText: found.text.slice(0, 1000) };
    var previous = seen.get(facebookUrl);
    if (previous) {
      previous.phones = Core.normalizeContacts(previous.phones.concat(item.phones), "phone");
      previous.emails = Core.normalizeContacts(previous.emails.concat(item.emails), "email");
      if (item.evidenceText.length > previous.evidenceText.length) previous.evidenceText = item.evidenceText;
    } else seen.set(facebookUrl, item);
    if (seen.size >= 200) { result.warnings.push("Limita unei capturări este de 200 de pagini vizibile."); break; }
  }
  result.items = Array.from(seen.values());
  if (!result.items.length) {
    result.warnings.push(source === "ads" ? "Nu au fost identificate pagini de advertiser în reclamele vizibile. Încărcarea rezultatelor sau structura paginii poate limita capturarea."
      : "Nu au fost identificate pagini Facebook în zona vizibilă. Încarcă rezultatele și derulează până la numele firmelor.");
  } else if (result.items.some(function (item) { return !item.phones.length || !item.emails.length; })) {
    result.warnings.push("Contactele care nu apar în propriul rezultat rămân necompletate. Din listă, deschide Despre/Contact pentru firma respectivă și capturează din nou.");
  }
  return result;
})();
