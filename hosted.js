"use strict";

const $ = (id) => document.getElementById(id);
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const providerNames = {
  bestbuy: "Best Buy", ebay: "eBay", authorized: "Authorized feed", demo: "Fictional demo"
};
const safePrice = (n) => Number.isSafeInteger(n) && n >= 0;
const money = (n) => safePrice(n) ? currency.format(n / 100) : "Unknown";
const providerKey = (name) => String(name || "").toLowerCase().replace(/[^a-z]/g, "");
const providerName = (name) => providerNames[providerKey(name)] || String(name || "Source");
const dateTime = (value) => {
  const d = new Date(value || NaN);
  return Number.isFinite(d.getTime()) ? d.toLocaleString("en-US") : "time not reported";
};
const sum = (offer) => {
  const total = offer.price_cents + offer.shipping_cents;
  return safePrice(offer.price_cents) && safePrice(offer.shipping_cents) && safePrice(total) ? total : null;
};
function freshnessLabels(offer, now = Date.now()) {
  if (providerKey(offer.provider) === "demo") return ["Fictional demo price"];
  const observed = typeof offer.observed_at === "string" ? Date.parse(offer.observed_at) : NaN;
  const age = now - observed;
  if (!Number.isFinite(observed) || !Number.isFinite(age) || age < 0) return ["Price check time unknown"];
  return [age >= 86400000 ? "Older observation (24+ hours) — confirm with retailer"
    : "Observed within 24 hours — confirm with retailer", "Checked " + dateTime(offer.observed_at)];
}
function el(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
}
function status(id, message, error = false) {
  const target = $(id);
  target.textContent = message;
  target.dataset.error = String(error);
}
function httpsLink(value, label) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const a = el("a", label);
    a.href = url.href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  } catch {
    return null;
  }
}
function button(label, fn, className = "secondary") {
  const b = el("button", label, className);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}
async function request(path, options = {}) {
  const response = await fetch(path, { ...options, cache: "no-store" });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response. Check the hosted backend and try again.");
  }
  if (!response.ok) {
    throw new Error(typeof data?.error === "string" ? data.error : "The request could not be completed.");
  }
  return data;
}

let storeGeneration = 0;
let storeTrigger = null;

function closeStores(returnFocus = false) {
  storeGeneration++;
  $("store-panel").hidden = true;
  $("stores").replaceChildren();
  $("stores-context").textContent = "";
  status("stores-status", "");
  if (returnFocus) {
    if (storeTrigger && storeTrigger.isConnected) storeTrigger.focus();
    else $("results-title").focus();
  }
  storeTrigger = null;
}
$("close-stores").addEventListener("click", () => closeStores(true));
let lastOffers = [], lastZip = "", lastQuery = "";
const PAGE_SIZE = 12;
let visibleLimit = PAGE_SIZE;
const matching = globalThis.PriceRadarBasket;


async function showStores(offer, zip, trigger) {
  const stamp = ++storeGeneration;
  storeTrigger = trigger;
  $("store-panel").hidden = false;
  $("stores").replaceChildren();
  $("stores-context").textContent = (offer.title || "Selected offer") + " · ZIP " + zip;
  status("stores-status", "Checking Best Buy pickup availability…");
  $("stores-title").focus();
  try {
    const { stores = [] } = await request("/api/stores?" + new URLSearchParams({ sku: offer.sku, zip }));
    if (stamp !== storeGeneration) return;
    if (!stores.length) {
      status("stores-status", "Best Buy reported no nearby stores with pickup for this SKU.");
      return;
    }
    const items = stores.map((store) => {
      const city = [store.city, store.state, store.postal_code].filter(Boolean).join(" ");
      const distance = store.distance === null || store.distance === undefined || store.distance === "" ? NaN : Number(store.distance);
      const note = [Number.isFinite(distance) && distance >= 0 ? distance.toFixed(1) + " mi" : "", store.low_stock === true ? "Low stock" : ""].filter(Boolean);
      return el("li", [store.name, city, ...note].filter(Boolean).join(" · "));
    });
    $("stores").append(...items);
    status("stores-status", "Pickup reported for " + offer.title + " near " + zip + ". The online price may differ in store.");
  } catch (error) {
    if (stamp === storeGeneration) status("stores-status", error.message, true);
  }
}

function showSources(sources) {
  const list = $("sources");
  list.replaceChildren();
  for (const source of sources) {
    const summary = String(source.message || source.status || "").slice(0, 240);
    const item = el("li");
    item.append(el("strong", providerName(source.provider)), document.createTextNode(summary ? ": " + summary : ""));
    list.append(item);
  }
  list.hidden = !list.childElementCount;
}

function renderOffers(offers, zip) {
  const liveFirst = (offer) => providerKey(offer.provider) === "demo" ? 1 : 0;
  const selected = $("retailer").value;
  const exact = $("match").value === "gtin";
  const gtin = matching.gtin;
  const likely = $("match").value === "likely";
  const wanted = gtin(lastQuery);
  const condition = $("condition-filter").value;
  const maxInput = $("max-price").value;
  const max = maxInput === "" ? Infinity : Math.round(Number(maxInput)*100);
  const known = $("known-total").checked;
  const groupCondition = (value) => {
    const c = String(value || "").trim().toLowerCase();
    if (/refurbished|remanufactured/.test(c)) return "refurbished";
    if (["used","pre-owned","preowned","like new","very good","good","acceptable"].some(v => c === v || c.startsWith(v+" "))) return "used";
    if (c === "new" || c === "brand new") return "new";
    return "other";
  };
  const ambiguous = o => matching.ambiguousVariant(o.title);
  const exactMatch = o => Boolean(wanted && gtin(o.gtin) === wanted && !ambiguous(o));
  const scores = new Map(offers.map(o => [o, ambiguous(o) ? -1 : wanted ? (exactMatch(o) ? 1 : -1) : matching.relevance(lastQuery,o.title)]));
  const likelyMatch = o => scores.get(o) > 0 && matching.condition(o.condition) !== "parts";
  const filtered = offers.filter(o => (!selected || providerKey(o.provider) === selected) && (!exact || exactMatch(o)) && (!likely || likelyMatch(o)) && (!condition || groupCondition(o.condition) === condition) && (max === Infinity || safePrice(o.price_cents) && o.price_cents <= max) && (!known || sum(o) !== null));
  const order = [...filtered].sort((a, b) => liveFirst(a) - liveFirst(b)
    || ($("sort").value === "relevance" ? scores.get(b) - scores.get(a) : $("sort").value === "item" ? (safePrice(a.price_cents) ? a.price_cents : Infinity) - (safePrice(b.price_cents) ? b.price_cents : Infinity) : (sum(a) ?? Infinity) - (sum(b) ?? Infinity))
    || (safePrice(a.price_cents) ? a.price_cents : Infinity) - (safePrice(b.price_cents) ? b.price_cents : Infinity));
  // Never award a lowest-price label to unavailable offers or mixed-in demo data.
  const livePresent = order.some(o => providerKey(o.provider) !== "demo");
  const eligible = order.filter(o => o.available !== false && (!livePresent || providerKey(o.provider) !== "demo"));
  const totals = eligible.map(sum).filter(safePrice);
  const bestTotal = totals.length ? Math.min(...totals) : null;
  const rows = order.slice(0,visibleLimit).map((offer) => {
    const row = el("tr");
    row.setAttribute("role", "row");
    const title = el("td");
    title.setAttribute("role", "cell");
    title.className = "offer-identity";
    const availability = offer.available === true ? "Reported online stock" : offer.available === false ? "Not reported available online" : "";
    const details = [providerName(offer.provider), offer.condition, availability, offer.gtin ? "GTIN " + offer.gtin : "", offer.sku ? "SKU " + offer.sku : ""].filter(Boolean);
    const layout = el("div", undefined, "product-cell");
    const thumb = el("div", undefined, "product-thumb");
    thumb.append(el("span", "No photo", "fine"));
    if (offer.image_url) {
      const img = el("img");
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("load", () => thumb.replaceChildren(img), {once:true});
      img.src = offer.image_url;
      // Attach immediately so lazy loading can begin; keep placeholder on failure.
      thumb.append(img);
      img.addEventListener("error", () => img.remove(), {once:true});
    }
    const meta = el("div");
    meta.append(el("strong", offer.title || "Untitled offer", "offer-title"), el("span", details.join(" · "), "fine"));
    if (ambiguous(offer)) meta.append(el("span","Multiple variants indicated · confirm exact item","fine"));
    if (exactMatch(offer)) meta.append(el("span","Exact barcode · confirm condition","match-note"));
    else if (wanted && gtin(offer.gtin) && gtin(offer.gtin) !== wanted) meta.append(el("span","Different barcode","fine"));
    else if (likelyMatch(offer)) meta.append(el("span","Likely match · check variant","match-note"));
    else if (matching.condition(offer.condition) === "parts") meta.append(el("span","Parts / not working","fine"));
    if (bestTotal !== null && sum(offer) === bestTotal && eligible.includes(offer)) {
      meta.append(el("span",providerKey(offer.provider) === "demo" ? "Demo lowest known total" : "Lowest known total · visible candidates","lowest-total-note"));
    }
    const feedback = offer.seller_feedback;
    if (feedback && providerKey(offer.provider) === "ebay") {
      const parts = [];
      if (typeof feedback.percentage === "number" && Number.isFinite(feedback.percentage) && feedback.percentage >= 0 && feedback.percentage <= 100) parts.push(feedback.percentage + "% positive feedback");
      if (Number.isSafeInteger(feedback.score)) parts.push("feedback score " + feedback.score.toLocaleString("en-US"));
      if (parts.length) meta.append(el("span", "eBay seller · " + parts.join(" · "), "fine"));
    }
    for (const label of freshnessLabels(offer)) meta.append(el("span", label, "fine"));
    layout.append(thumb, meta);
    title.append(layout);
    const actions = el("td"), group = el("div", undefined, "offer-actions");
    actions.setAttribute("role", "cell");
    actions.className = "offer-action-cell";
    const affiliate = providerKey(offer.provider) === "ebay" && offer.affiliate === true;
    const link = httpsLink(offer.url, affiliate ? "View eBay offer (affiliate ad)" : "Open source");
    if (link) {
      link.setAttribute("aria-label", (affiliate ? "View eBay offer (affiliate ad) for " : "Open original offer for ") + offer.title + " (new tab)");
      if (affiliate) {
        link.rel += " sponsored";
        group.append(el("span", "Ad · We earn from qualifying eBay purchases.", "fine"));
      }
      group.append(link);
    }
    if (offer.sku && zip && providerKey(offer.provider) === "bestbuy") {
      const pickupButton = button("Nearby pickup", () => showStores(offer, zip, pickupButton));
      pickupButton.setAttribute("aria-label", "Nearby pickup for " + (offer.title || "selected offer"));
      group.append(pickupButton);
    }

    if (!group.childElementCount) group.append(el("span", "—"));
    actions.append(group);
    function priceCell(label, value, total = false) {
      const cell = el("td", undefined, total ? "offer-price offer-total" : "offer-price");
      cell.setAttribute("role", "cell");
      const caption = el("span", label, "mobile-price-label");
      caption.setAttribute("aria-hidden", "true");
      const formatted = money(value);
      // Preserve price context in the accessible name of each responsive cell.
      cell.setAttribute("aria-label", label + ": " + formatted);
      cell.append(caption, el("strong", formatted));
      return cell;
    }
    row.append(title, priceCell("Item", offer.price_cents), priceCell("Shipping", offer.shipping_cents), priceCell("Total", sum(offer), true), actions);
    return row;
  });
  const lowest = values => values.length ? money(Math.min(...values)) : "—";
  $("metric-count").textContent = String(order.length);
  $("metric-item").textContent = lowest(eligible.map(o => o.price_cents).filter(safePrice));
  $("metric-total").textContent = lowest(totals);
  $("more-offers").hidden = order.length <= PAGE_SIZE;
  $("shown-offers").textContent = order.length > PAGE_SIZE ? "Showing " + rows.length + " of " + order.length + " filtered offers" : "";
  $("show-more").hidden = rows.length >= order.length;
  $("filter-note").textContent = exact && !wanted ? "Enter a GTIN barcode to use exact matching." : exact && wanted && !rows.length ? "No verified barcode matches displayed. Listings may omit barcodes or indicate multiple variants. Choose All candidates to review unverified results, or search by product name. Confirm package size and quantity." : likely ? (rows.length ? "Likely matches use title or barcode signals, not verified identical products. Listings indicating multiple variants are excluded. All candidates remain available in the match filter." : "No likely matches. Choose All candidates to review listings manually.") : offers.length && !rows.length ? "No candidates match these filters." : "";
  $("offers").replaceChildren(...rows);
  $("offer-wrap").hidden = !rows.length;
  $("reset-filters").hidden = !offers.length || !hasActiveFilters();
}

const filterIds = ["retailer", "match", "sort", "condition-filter", "max-price", "known-total"];
function hasActiveFilters() {
  return ["retailer", "match", "condition-filter", "max-price"].some(id => $(id).value !== "") ||
    $("known-total").checked || $("sort").value !== "total";
}
function resetFilters() {
  for (const id of ["retailer", "match", "condition-filter", "max-price"]) $(id).value = "";
  $("known-total").checked = false;
  $("sort").value = "total";
  closeStores();
  visibleLimit = PAGE_SIZE;
  renderOffers(lastOffers, lastZip);
}
$("show-more").addEventListener("click", () => {
  const previous = visibleLimit;
  visibleLimit += PAGE_SIZE;
  closeStores();
  renderOffers(lastOffers, lastZip);
  // Move focus to the first newly shown offer, including on the final page.
  const next = $("offers").children[previous];
  if (next) { next.setAttribute("tabindex","-1"); next.focus(); }
});
let invalidSearchField = null;
function formError(message, field) {
  if (invalidSearchField) {
    $(invalidSearchField).removeAttribute("aria-invalid");
    $(invalidSearchField).removeAttribute("aria-describedby");
  }
  invalidSearchField = field || null;
  $("form-error").textContent = message;
  $("form-error").hidden = !message;
  if (field) {
    $(field).setAttribute("aria-invalid", "true");
    $(field).setAttribute("aria-describedby", "form-error");
    $(field).focus();
  }
}
for (const id of ["query", "zip"]) {
  $(id).addEventListener("input", () => {
    if (invalidSearchField === id) formError("");
  });
}
$("pickup").addEventListener("change", () => {
  if (invalidSearchField === "zip" && !$("pickup").checked && !$("zip").value.trim()) formError("");
});
$("reset-filters").addEventListener("click", () => {
  resetFilters();
  $("result-filters").querySelector("summary").focus();
});
$("search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if ($("search-button").disabled) return;
  formError("");
  const q = $("query").value.trim();
  const zip = $("zip").value.trim();
  const pickup = $("pickup").checked;
  if (q.length < 2 || q.length > 100) {
    formError("Enter a product name or GTIN (2–100 characters).", "query");
    return;
  }
  if ((zip && !/^[0-9]{5}$/.test(zip)) || (pickup && !zip)) {
    formError("Enter a five-digit US ZIP code to look for pickup or shipping.", "zip");
    return;
  }
  closeStores();
  showSources([]);
  lastOffers = []; lastZip = zip; lastQuery = q; visibleLimit = PAGE_SIZE;
  renderOffers([], zip);
  $("search-button").disabled = true;
  $("search-button").textContent = "Searching…";
  $("result-filters").hidden = true;
  $("result-summary").hidden = true;
  status("search-status", "Checking connected sources…");
  $("results-title").focus();
  try {
    const { offers = [], sources = [] } = await request("/api/search?" + new URLSearchParams({ q, zip, pickup: pickup ? "1" : "0" }));
    showSources(sources);
    lastOffers = offers;
    renderOffers(offers, zip);
    $("result-filters").hidden = !offers.length;
    $("result-summary").hidden = !offers.length;
    const demo = offers.filter((offer) => providerKey(offer.provider) === "demo").length;
    const found = offers.length - demo;
    if (found || demo) {
      const summary = [
        found ? found + " candidate " + (found === 1 ? "offer" : "offers") : "",
        demo ? demo + " fictional demo " + (demo === 1 ? "offer" : "offers") : ""
      ].filter(Boolean).join(" and ");
      status("search-status", summary + " for “" + q + "”" + (zip ? " near or shipping to " + zip : "") + ".");
    } else {
      const failed=sources.some(s=>s.status==="error");
      status("search-status", failed ? "A connected retailer lookup failed. Check source status below and try later." : "No offers returned for “"+q+"” from connected sources. This does not mean the product is unavailable in grocery stores. Try a product name search and verify barcode and package size.",failed);
    }
  } catch (error) {
    status("search-status", error.message, true);
  } finally {
    $("search-button").disabled = false;
    $("search-button").textContent = "Find prices";
  }
});


for (const id of filterIds) $(id).addEventListener("change", () => {
  visibleLimit = PAGE_SIZE;
  closeStores();
  renderOffers(lastOffers, lastZip);
});
request("/api/status").then(data => {
  $("beta-status").textContent = data.demo ? "Demo mode · All offers are fictional. No live retailer data." : "Live lookup mode · Connected sources: " + (data.sources.map(providerName).join(", ") || "none configured");
}).catch(() => { $("beta-status").textContent = "Could not read backend configuration."; });

// User-initiated lookup from the private watchlist: prefill only, never auto-fetch.
const prefillParams=new URLSearchParams(location.search);
const savedQuery=prefillParams.get("q");
if(savedQuery&&/^(?:[0-9]{8}|[0-9]{12,14})$/.test(savedQuery)){
  $("query").value=savedQuery;
  if(prefillParams.get("exact")==="1"){
    $("match").value="gtin";
    status("search-status","Barcode prefilled. Enter an optional US ZIP and click Find prices. Only offers with a matching barcode and no detected multiple-variant wording will be displayed.");
  }
}else if(prefillParams.get("candidate")==="1"&&savedQuery&&savedQuery.length>=2&&savedQuery.length<=100&&!/[\x00-\x1f\x7f]/.test(savedQuery)){
  $("query").value=savedQuery;
  $("match").value="";
  status("search-status","Product name prefilled. Click Find prices to review possible matches, not verified identical products. Check package size, quantity and barcode before buying.");
}
