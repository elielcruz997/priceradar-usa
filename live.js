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
    throw new Error("The server returned an unreadable response. Restart the local server and try again.");
  }
  if (!response.ok) {
    throw new Error(typeof data?.error === "string" ? data.error : "The request could not be completed.");
  }
  return data;
}

let storeGeneration = 0;
let trackingGeneration = 0;
let pendingOffer = null;
let returnFocus = null;

async function showStores(offer, zip) {
  const stamp = ++storeGeneration;
  $("store-panel").hidden = false;
  $("stores").replaceChildren();
  status("stores-status", "Checking Best Buy pickup availability…");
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
  const order = [...offers].sort((a, b) => liveFirst(a) - liveFirst(b)
    || (sum(a) ?? Infinity) - (sum(b) ?? Infinity)
    || (safePrice(a.price_cents) ? a.price_cents : Infinity) - (safePrice(b.price_cents) ? b.price_cents : Infinity));
  const rows = order.map((offer) => {
    const row = el("tr");
    const title = el("td");
    const availability = offer.available === true ? "Reported online stock" : offer.available === false ? "Not reported available online" : "";
    const details = [providerName(offer.provider), offer.condition, availability, offer.gtin ? "GTIN " + offer.gtin : "", offer.sku ? "SKU " + offer.sku : ""].filter(Boolean);
    title.append(el("strong", offer.title || "Untitled offer", "offer-title"), el("span", details.join(" · "), "fine"));
    const observed = typeof offer.observed_at === "string" ? Date.parse(offer.observed_at) : NaN;
    const age = Date.now() - observed;
    const freshness = providerKey(offer.provider) === "demo" ? "Fictional demo price"
      : !Number.isFinite(observed) || age < 0 ? "Price check time unknown"
      : age >= 86400000 ? "Older observation (24+ hours) — confirm with retailer"
      : "Observed within 24 hours — confirm with retailer";
    title.append(el("span", freshness, "fine"));
    if (Number.isFinite(observed) && age >= 0 && providerKey(offer.provider) !== "demo") {
      title.append(el("span", "Checked " + dateTime(offer.observed_at), "fine"));
    }
    const actions = el("td"), group = el("div", undefined, "offer-actions");
    const link = httpsLink(offer.url, "Open source");
    if (link) {
      link.setAttribute("aria-label", "Open original offer for " + offer.title + " (new tab)");
      group.append(link);
    }
    if (offer.sku && zip && providerKey(offer.provider) === "bestbuy") {
      group.append(button("Nearby pickup", () => showStores(offer, zip)));
    }
    if (offer.trackable === true) {
      group.append(button("Track price", (event) => showTarget(offer, event.currentTarget)));
    }
    if (!group.childElementCount) group.append(el("span", "—"));
    actions.append(group);
    row.append(title, el("td", money(offer.price_cents)), el("td", money(offer.shipping_cents)), el("td", money(sum(offer))), actions);
    return row;
  });
  $("offers").replaceChildren(...rows);
  $("offer-wrap").hidden = !rows.length;
}

$("search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const q = $("query").value.trim();
  const zip = $("zip").value.trim();
  const pickup = $("pickup").checked;
  if (!q) {
    status("search-status", "Enter a product name or GTIN to search.", true);
    $("query").focus();
    return;
  }
  if (pickup && !zip) {
    status("search-status", "Enter a five-digit US ZIP code to look for pickup.", true);
    $("zip").focus();
    return;
  }
  storeGeneration++;
  $("store-panel").hidden = true;
  showSources([]);
  renderOffers([], zip);
  $("search-button").disabled = true;
  status("search-status", "Checking connected sources…");
  try {
    const { offers = [], sources = [] } = await request("/api/search?" + new URLSearchParams({ q, zip, pickup: pickup ? "1" : "0" }));
    showSources(sources);
    renderOffers(offers, zip);
    const demo = offers.filter((offer) => providerKey(offer.provider) === "demo").length;
    const found = offers.length - demo;
    if (found || demo) {
      const summary = [
        found ? found + " candidate " + (found === 1 ? "offer" : "offers") : "",
        demo ? demo + " fictional demo " + (demo === 1 ? "offer" : "offers") : ""
      ].filter(Boolean).join(" and ");
      status("search-status", summary + " for “" + q + "”" + (zip ? " near or shipping to " + zip : "") + ".");
    } else {
      status("search-status", "No offers returned for “" + q + "”. Try an exact model or GTIN, and check the sources listed below.");
    }
  } catch (error) {
    status("search-status", error.message, true);
  } finally {
    $("search-button").disabled = false;
  }
});

function showTarget(offer, opener) {
  pendingOffer = offer;
  returnFocus = opener;
  $("target-title").textContent = "Set a target for " + offer.title;
  $("target-form").hidden = false;
  $("target").value = "";
  $("target").focus();
}
function closeTarget(focus) {
  pendingOffer = null;
  $("target-form").hidden = true;
  if (focus && returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
}
$("cancel-target").addEventListener("click", () => closeTarget(true));

function svgPart(tag, attributes = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}
function historyChart(history) {
  const points = (Array.isArray(history) ? history : [])
    .filter((point) => point && safePrice(point.price_cents) && Number.isFinite(Date.parse(point.observed_at)))
    .map((point) => ({ ...point, time: Date.parse(point.observed_at) }))
    .sort((a, b) => a.time - b.time);
  if (!points.length) return el("p", "No dated price observations yet.", "fine");
  const section = el("div");
  const min = Math.min(...points.map((point) => point.price_cents));
  const max = Math.max(...points.map((point) => point.price_cents));
  const path = svgPart("svg", {
    viewBox: "0 0 480 126", role: "img", "aria-label": "Item price history. Open Price observations for all values.",
    class: "history-chart"
  });
  path.append(svgPart("line", { x1: 20, x2: 460, y1: 112, y2: 112, stroke: "#9ab0a9" }));
  const timeRange = points.at(-1).time - points[0].time;
  const coordinates = points.map((point) => [
    timeRange ? 20 + 440 * (point.time - points[0].time) / timeRange : 240,
    max > min ? 20 + 76 * (max - point.price_cents) / (max - min) : 58
  ]);
  if (coordinates.length > 1) {
    path.append(svgPart("polyline", { points: coordinates.map((pair) => pair.join(",")).join(" "),
      fill: "none", stroke: "#00694f", "stroke-width": 3, "stroke-linecap": "round" }));
  }
  for (let i = 0; i < coordinates.length; i++) {
    const [x, y] = coordinates[i];
    const dot = svgPart("circle", { cx: x, cy: y, r: 4, fill: "#00694f" });
    const title = svgPart("title");
    title.textContent = money(points[i].price_cents) + " · " + dateTime(points[i].observed_at);
    dot.append(title);
    path.append(dot);
  }
  const details = el("details");
  const list = el("ul");
  for (const point of [...points].reverse()) {
    list.append(el("li", money(point.price_cents) + " · " + dateTime(point.observed_at)));
  }
  details.append(el("summary", "Price observations (" + points.length + ")"), list);
  section.append(el("p", min === max ? "Observed price: " + money(min) : "Observed range: " + money(min) + " to " + money(max), "fine"), path, details);
  return section;
}

function renderTracks(tracks) {
  const elements = tracks.map((track) => {
    const card = el("article", undefined, "track");
    const heading = el("div", undefined, "track-heading");
    heading.append(el("h3", track.title || "Tracked offer"));
    if (track.alert_at) heading.append(el("span", "Target reached · " + dateTime(track.alert_at), "tag"));
    const remove = button("Remove", async () => {
      remove.disabled = true;
      try {
        await request("/api/tracks?" + new URLSearchParams({ id: track.id }), { method: "DELETE" });
        await loadTracks();
      } catch (error) {
        status("tracking-status", error.message, true);
      } finally {
        remove.disabled = false;
      }
    });
    remove.setAttribute("aria-label", "Remove " + (track.title || "tracked offer"));
    heading.append(remove);
    const info = el("p", [providerName(track.provider), "Target " + money(track.target_cents),
      "Latest " + money(track.latest_cents), track.updated_at ? "Checked " + dateTime(track.updated_at) : ""]
      .filter(Boolean).join(" · "), "track-meta");
    card.append(heading, info, historyChart(track.history));
    return card;
  });
  $("tracks").replaceChildren(...elements);
}

async function loadTracks() {
  const stamp = ++trackingGeneration;
  try {
    const { tracks = [] } = await request("/api/tracks");
    if (stamp !== trackingGeneration) return;
    renderTracks(tracks);
    status("tracking-status", tracks.length ? tracks.length + " tracked " + (tracks.length === 1 ? "offer." : "offers.")
      : "No tracked offers yet. Look for Track price on supported search results.");
  } catch (error) {
    if (stamp === trackingGeneration) status("tracking-status", "Watchlist: " + error.message, true);
  }
}

$("target-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!pendingOffer) return;
  const offer = pendingOffer;
  const field = $("target");
  const value = field.value.trim();
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) || !field.checkValidity()) return;
  const [whole, fraction = ""] = value.split(".");
  const target_cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!safePrice(target_cents) || !target_cents) return;
  $("save-target").disabled = true;
  $("cancel-target").disabled = true;
  try {
    await request("/api/tracks", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: offer.provider, offer_id: offer.id, target_cents })
    });
    if (pendingOffer === offer) closeTarget(false);
    await loadTracks();
  } catch (error) {
    status("tracking-status", error.message, true);
  } finally {
    $("save-target").disabled = false;
    $("cancel-target").disabled = false;
  }
});

$("refresh-tracks").addEventListener("click", loadTracks);
loadTracks();
setInterval(() => { if (!document.hidden) loadTracks(); }, 60000);
