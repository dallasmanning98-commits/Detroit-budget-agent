const reliabilityProfiles = [
  { pattern: /toyota|lexus|corolla|camry|avalon|matrix|prius|yaris|rav4/i, reliability: 96, resale: 94, rust: 16 },
  { pattern: /honda|acura|civic|accord|fit|cr-v|element|tsx|rsx/i, reliability: 92, resale: 91, rust: 18 },
  { pattern: /pontiac vibe/i, reliability: 94, resale: 82, rust: 18 },
  { pattern: /mazda3|mazda 3|mazda6|mazda 6|protege|b-series|b series/i, reliability: 83, resale: 76, rust: 26 },
  { pattern: /crown victoria|grand marquis|town car|panther/i, reliability: 88, resale: 78, rust: 20 },
  { pattern: /buick.*(lesabre|lucerne|park avenue)|lesabre|3800|impala|regal/i, reliability: 86, resale: 70, rust: 20 },
  { pattern: /ford ranger|mazda b2300|mazda b3000|mazda b4000/i, reliability: 84, resale: 82, rust: 31 },
  { pattern: /silverado|sierra|tahoe|suburban|yukon|f-150|f150|ram 1500|dakota/i, reliability: 76, resale: 83, rust: 42 },
  { pattern: /subaru|outback|forester|impreza|legacy/i, reliability: 72, resale: 78, rust: 34 },
  { pattern: /hyundai|kia|elantra|sonata|accent|rio|optima|soul/i, reliability: 68, resale: 62, rust: 22 },
  { pattern: /nissan|infiniti|altima|sentra|versa|maxima|rogue|murano/i, reliability: 58, resale: 62, rust: 22 },
  { pattern: /volvo|saab|audi|bmw|mercedes|jaguar|mini|land rover/i, reliability: 46, resale: 55, rust: 28 }
];

const vehicleMakes = [
  "Acura", "Audi", "BMW", "Buick", "Cadillac", "Chevrolet", "Chevy", "Chrysler", "Dodge", "Ford",
  "GMC", "Honda", "Hyundai", "Infiniti", "Jeep", "Kia", "Lexus", "Lincoln", "Mazda", "Mercedes",
  "Mercury", "Mitsubishi", "Nissan", "Pontiac", "Ram", "Saturn", "Scion", "Subaru", "Toyota",
  "Volkswagen", "Volvo"
];

const makeAliases = {
  chevy: "Chevrolet",
  mercedes: "Mercedes-Benz"
};

const form = document.querySelector("#searchForm");
const postalInput = document.querySelector("#postalInput");
const radiusInput = document.querySelector("#radiusInput");
const radiusValue = document.querySelector("#radiusValue");
const maxPriceInput = document.querySelector("#maxPriceInput");
const maxPriceValue = document.querySelector("#maxPriceValue");
const queryInput = document.querySelector("#queryInput");
const sourceLink = document.querySelector("#sourceLink");
const pasteInput = document.querySelector("#pasteInput");
const rankPasteButton = document.querySelector("#rankPasteButton");
const exportButton = document.querySelector("#exportButton");
const clearSavedButton = document.querySelector("#clearSavedButton");
const statusText = document.querySelector("#statusText");
const sourceText = document.querySelector("#sourceText");
const sourceLinks = document.querySelector("#sourceLinks");
const summaryGrid = document.querySelector("#summaryGrid");
const resultsList = document.querySelector("#resultsList");
const autoRunToggle = document.querySelector("#autoRunToggle");
const autoRunMinute = document.querySelector("#autoRunMinute");
const autoRunStatus = document.querySelector("#autoRunStatus");

const STORAGE_KEY = "detroitVehicleBuyingAgent:lastListings";
const MAX_BUDGET_PRICE = 3150;

let currentListings = [];
let autoRunTimer = null;
let lastSearchBlocked = false;

function money(value) {
  if (!value && value !== 0) return "Unknown";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value);
}

function number(value) {
  if (!value && value !== 0) return "Unknown";
  return new Intl.NumberFormat("en-US").format(value);
}

function loadLocalSavedListings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function saveLocalListings(payload) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Local browser storage can be unavailable in private or locked-down sessions.
  }
}

function clearLocalListings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore local storage failures.
  }
}

function currentMaxPrice() {
  const requested = Number(maxPriceInput?.value || MAX_BUDGET_PRICE);
  return Math.min(MAX_BUDGET_PRICE, Math.max(500, requested));
}

async function saveServerListings(payload) {
  try {
    await fetch("/api/saved-listings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch {
    // The app still works from localStorage when opened as a file or if the server is offline.
  }
}

async function loadServerSavedListings() {
  try {
    const response = await fetch("/api/saved-listings");
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function updateFilterText() {
  radiusValue.textContent = `${radiusInput.value} mi`;
  maxPriceValue.textContent = money(currentMaxPrice());

  const url = new URL("https://detroit.craigslist.org/search/cta");
  url.searchParams.set("bundleDuplicates", "1");
  url.searchParams.set("max_price", String(currentMaxPrice()));
  url.searchParams.set("min_price", "0");
  url.searchParams.set("postal", postalInput.value || "48226");
  url.searchParams.set("search_distance", radiusInput.value);
  url.searchParams.set("sort", "date");
  if (queryInput.value.trim()) url.searchParams.set("query", queryInput.value.trim());
  sourceLink.href = url.toString();
}

function selectedSources() {
  return Array.from(document.querySelectorAll("input[name='source']:checked"))
    .map((input) => input.value)
    .join(",");
}

function cleanedNumber(value) {
  return Number(String(value || "").replace(/,/g, ""));
}

function parsePrice(text) {
  const value = String(text || "");
  const dollarMatch = value.match(/\$\s*([0-9][0-9,]*)/);
  if (dollarMatch) return cleanedNumber(dollarMatch[1]);

  const labeledMatch = value.match(/(?:price|asking|listed\s+at)\D{0,16}([1-9][0-9,]{2,5})/i);
  if (labeledMatch) return cleanedNumber(labeledMatch[1]);

  const candidates = Array.from(value.matchAll(/(?:^|[^\d])([1-9][0-9]{2,4}|[1-9][0-9],[0-9]{3})(?=[^\d]|$)/g))
    .map((match) => cleanedNumber(match[1]))
    .filter((numberValue) => numberValue >= 500 && numberValue <= 50000)
    .filter((numberValue) => numberValue < 1980 || numberValue > 2029);

  return candidates[0] || null;
}

function parseMileage(text) {
  const explicit = String(text || "").match(/([0-9]{2,3}(?:,[0-9]{3})|[0-9]{5,6})\s*(?:mi|mile|miles|odometer)/i);
  if (explicit) return Number(explicit[1].replace(/,/g, ""));
  const compact = String(text || "").match(/\b([0-9]{2,3})k\b/i);
  if (compact) return Number(compact[1]) * 1000;
  return null;
}

function parseYear(title) {
  const match = String(title || "").match(/\b(19[8-9][0-9]|20[0-2][0-9])\b/);
  return match ? Number(match[1]) : null;
}

function hasVehicleTitle(text) {
  const makePattern = new RegExp(`\\b(${vehicleMakes.join("|")})\\b`, "i");
  return /\b(19[8-9][0-9]|20[0-2][0-9])\b/.test(String(text || "")) && makePattern.test(String(text || ""));
}

function cleanUrl(url) {
  return String(url || "").replace(/[),.;\]]+$/g, "");
}

function extractUrls(text) {
  return Array.from(String(text || "").matchAll(/https?:\/\/[^\s<>"']+/g)).map((match) => cleanUrl(match[0]));
}

function isImageUrl(url) {
  return /\.(png|jpe?g|webp|gif)(?:[?#].*)?$/i.test(url) || /(?:image|img|photo|picture|pic|thumb|media)/i.test(url);
}

function pastedListingBlocks(text) {
  const lines = String(text || "").split(/\n/).map((line) => line.trim());
  const blocks = [];
  let current = [];

  lines.forEach((line) => {
    if (!line) {
      if (current.length) {
        blocks.push(current.join("\n"));
        current = [];
      }
      return;
    }

    if (hasVehicleTitle(line) && current.some(hasVehicleTitle)) {
      blocks.push(current.join("\n"));
      current = [line];
      return;
    }

    current.push(line);
  });

  if (current.length) blocks.push(current.join("\n"));
  return blocks.length ? blocks : String(text || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
}

function inferMakeModel(title) {
  const cleanTitle = String(title || "").replace(/[^\w\s-]/g, " ").replace(/\s+/g, " ").trim();
  const titleWithoutYear = cleanTitle.replace(/\b(?:19[8-9][0-9]|20[0-2][0-9])\b/i, "").trim();
  const makePattern = new RegExp(`\\b(${vehicleMakes.join("|")})\\b`, "i");
  const makeMatch = titleWithoutYear.match(makePattern);

  if (!makeMatch) return "";

  const make = makeAliases[makeMatch[1].toLowerCase()] || makeMatch[1].replace(/\b\w/g, (letter) => letter.toUpperCase());
  const afterMake = titleWithoutYear.slice(makeMatch.index + makeMatch[0].length).trim();
  const modelWords = afterMake
    .split(/\s+/)
    .filter((word) => !/^\$?\d/.test(word))
    .filter((word) => !/^(for|sale|runs|run|drives|drive|clean|sharp|leather|moon|financing|awd|4x4|4wd)$/i.test(word))
    .slice(0, 3);

  return [make, ...modelWords].join(" ").trim();
}

function profileFor(title) {
  return reliabilityProfiles.find((profile) => profile.pattern.test(title)) || {
    reliability: 60,
    resale: 58,
    rust: 28
  };
}

function scoreListing(listing) {
  const title = listing.title || "";
  const profile = profileFor(title);
  const price = Number(listing.price) || null;
  const mileage = Number(listing.mileage) || null;
  const year = Number(listing.year) || parseYear(title);
  const maxPrice = currentMaxPrice();
  const priceScore = price ? Math.max(0, Math.min(100, ((maxPrice - price) / maxPrice) * 100)) : 42;
  const mileageScore = mileage
    ? Math.max(0, Math.min(100, 100 - ((mileage - 70000) / 180000) * 100))
    : 48;
  const ageScore = year ? Math.max(0, Math.min(100, 100 - ((2026 - year) - 10) * 5)) : 48;
  const issuePenalty = /(salvage|rebuilt|mechanic|parts|no title|transmission|engine knock|needs work|rusted|frame)/i.test(title)
    ? 24
    : 0;
  const winterBonus = /(awd|4x4|4wd|snow tires|new tires)/i.test(title) ? 5 : 0;
  const truckRustPenalty = /(truck|pickup|silverado|sierra|f-150|f150|ram|ranger|dakota|tahoe|suburban|yukon)/i.test(title)
    ? 8
    : 0;

  const score = (
    profile.reliability * 0.34 +
    mileageScore * 0.22 +
    profile.resale * 0.16 +
    priceScore * 0.12 +
    ageScore * 0.08 +
    (100 - profile.rust - truckRustPenalty) * 0.08 +
    winterBonus -
    issuePenalty
  );

  return {
    ...listing,
    price,
    mileage,
    year,
    makeModel: listing.makeModel || inferMakeModel(title),
    score: Math.max(0, Math.min(100, Math.round(score))),
    scoreBreakdown: {
      reliability: profile.reliability,
      mileage: Math.round(mileageScore),
      resale: profile.resale,
      price: Math.round(priceScore),
      age: Math.round(ageScore),
      winterRust: Math.max(0, 100 - profile.rust - truckRustPenalty),
      riskPenalty: issuePenalty
    }
  };
}

function parsePastedListings(text) {
  return pastedListingBlocks(text)
    .map((block) => {
      const urls = extractUrls(block);
      const imageUrl = urls.find(isImageUrl) || "";
      const url = urls.find((candidate) => candidate !== imageUrl) || urls[0] || "";
      const withoutUrl = urls.reduce((value, candidate) => value.replace(candidate, ""), block).trim();
      const parts = withoutUrl.split(/\n+|\s+-\s+|\t+/).map((part) => part.trim()).filter(Boolean);
      const title = parts.find(hasVehicleTitle) || parts[0] || withoutUrl;
      const location = parts.find((part) => !/\$|mile|mi|\d{2,3}k/i.test(part) && part !== title) || "";
      return scoreListing({
        title,
        price: parsePrice(block),
        mileage: parseMileage(block),
        location,
        url,
        contactUrl: url,
        imageUrl,
        source: "Pasted listing",
        year: parseYear(title)
      });
    })
    .filter((listing) => listing.title)
    .filter((listing) => !listing.price || listing.price <= currentMaxPrice())
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);
}

function scoreBand(score) {
  if (score >= 72) return "buy";
  if (score >= 55) return "watch";
  return "avoid";
}

function renderSummary(listings) {
  if (!listings.length) {
    summaryGrid.innerHTML = "";
    return;
  }

  const priced = listings.filter((listing) => listing.price);
  const mileaged = listings.filter((listing) => listing.mileage);
  const avgPrice = priced.reduce((sum, listing) => sum + listing.price, 0) / Math.max(1, priced.length);
  const avgMileage = mileaged.reduce((sum, listing) => sum + listing.mileage, 0) / Math.max(1, mileaged.length);
  const topScore = Math.max(...listings.map((listing) => listing.score));

  summaryGrid.innerHTML = [
    ["Ranked", listings.length],
    ["Best score", `${topScore}/100`],
    ["Avg price", money(Math.round(avgPrice))],
    ["Avg mileage", number(Math.round(avgMileage))]
  ].map(([label, value]) => `
    <div class="summary-card">
      <span>${label}</span>
      <strong>${value}</strong>
    </div>
  `).join("");
}

function renderListings(listings, options = {}) {
  const shouldPersist = options.persist === true;
  currentListings = listings;
  renderSummary(listings);
  if (shouldPersist) {
    const payload = {
      listings,
      status: statusText.textContent,
      sourceText: sourceText.textContent,
      savedAt: new Date().toISOString()
    };
    saveLocalListings(payload);
    saveServerListings(payload);
  }

  if (!listings.length) {
    const emptyTitle = lastSearchBlocked
      ? "Automated source access is blocked."
      : "No ranked listings yet.";
    const emptyBody = lastSearchBlocked
      ? "Open the source search links above, copy promising vehicle rows, paste them into Paste Listings, then press Rank Paste. The ranking model still works locally."
      : "Run the search, open the source search, or paste marketplace results into the import box.";
    resultsList.innerHTML = `
      <div class="empty-state">
        <strong>${emptyTitle}</strong>
        <span>${emptyBody}</span>
      </div>
    `;
    return;
  }

  resultsList.innerHTML = listings.map((listing, index) => {
    const title = listing.url
      ? `<a href="${listing.url}" target="_blank" rel="noreferrer">${listing.title}</a>`
      : `<strong>${listing.title}</strong>`;
    const image = listing.imageUrl
      ? `<img src="${listing.imageUrl}" alt="${listing.title}" loading="lazy">`
      : `<div class="vehicle-image-placeholder" aria-hidden="true">No Image</div>`;
    const contactUrl = listing.contactUrl || listing.url || "";
    const reply = contactUrl
      ? `<a class="reply-link" href="${contactUrl}" target="_blank" rel="noreferrer">Reply</a>`
      : `<span class="reply-link disabled">No Reply</span>`;
    const b = listing.scoreBreakdown || {};
    return `
      <article class="vehicle-row">
        <div class="rank-badge">${index + 1}</div>
        <div class="vehicle-image">${image}</div>
        <div class="vehicle-title">
          ${title}
          <span class="vehicle-description">${listing.makeModel || "Make/model unknown"}</span>
          <span>${listing.location || "Metro Detroit area"}${listing.source ? ` - ${listing.source}` : ""}</span>
        </div>
        <div class="metric"><span>Price</span><strong>${money(listing.price)}</strong></div>
        <div class="metric"><span>Mileage</span><strong>${number(listing.mileage)}</strong></div>
        <div class="metric"><span>Year</span><strong>${listing.year || "Unknown"}</strong></div>
        <div class="score-actions">
          <span class="score-pill" data-band="${scoreBand(listing.score)}">${listing.score}/100</span>
          ${reply}
        </div>
        <div class="breakdown">
          <span>Reliability ${b.reliability ?? "?"}</span>
          <span>Mileage ${b.mileage ?? "?"}</span>
          <span>Resale ${b.resale ?? "?"}</span>
          <span>Price ${b.price ?? "?"}</span>
          <span>Winter/rust ${b.winterRust ?? "?"}</span>
          <span>Risk penalty ${b.riskPenalty ?? 0}</span>
        </div>
      </article>
    `;
  }).join("");
}

function allSourcesBlocked(payload) {
  return Array.isArray(payload.sourceResults) &&
    payload.sourceResults.length > 0 &&
    payload.sourceResults.every((result) => Number(result.count || 0) === 0 && (result.status === 403 || result.error));
}

function renderSourceLinks(payload) {
  if (!sourceLinks) return;
  if (!Array.isArray(payload.sourceResults) || !payload.sourceResults.length) {
    sourceLinks.innerHTML = "";
    return;
  }

  sourceLinks.innerHTML = payload.sourceResults.map((result) => {
    const status = result.status === 403 ? "blocked" : result.status;
    const count = result.count || 0;
    return `
      <a href="${result.searchUrl}" target="_blank" rel="noreferrer">
        ${result.source} <span>${count} / ${status}</span>
      </a>
    `;
  }).join("");
}

function sourceStatusText(payload) {
  if (!Array.isArray(payload.sourceResults) || !payload.sourceResults.length) {
    return payload.note || "Use the source link and paste listings if needed.";
  }

  const parts = payload.sourceResults.map((result) => {
    const status = result.status === 403 ? "blocked" : result.status;
    return `${result.source}: ${result.count || 0} (${status})`;
  });
  return `${parts.join(" | ")}. ${payload.note || ""}`.trim();
}

async function runSearch(event) {
  if (event) event.preventDefault();
  updateFilterText();
  lastSearchBlocked = false;
  statusText.textContent = "Searching Detroit-area listings...";
  sourceText.textContent = "If the source blocks automated access, use Open Source Search and paste results.";

  const params = new URLSearchParams({
    postal: postalInput.value || "48226",
    radius: radiusInput.value,
    maxPrice: String(currentMaxPrice()),
    query: queryInput.value.trim(),
    sources: selectedSources() || "craigslist"
  });

  try {
    const response = await fetch(`/api/vehicle-search?${params.toString()}`);
    const payload = await response.json();
    const listings = (payload.listings || []).map(scoreListing).sort((a, b) => b.score - a.score).slice(0, 50);
    lastSearchBlocked = !listings.length && allSourcesBlocked(payload);
    renderSourceLinks(payload);
    sourceLink.href = payload.searchUrl || sourceLink.href;
    if (listings.length) {
      statusText.textContent = `Ranked ${listings.length} current listings.`;
      sourceText.textContent = sourceStatusText(payload);
    } else if (lastSearchBlocked) {
      statusText.textContent = "Marketplace sources blocked automated access.";
      sourceText.textContent = "Use the source buttons below, copy listing text from the marketplace page, paste it into Paste Listings, then press Rank Paste.";
      pasteInput?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      statusText.textContent = "No parseable listings came back from the source.";
      sourceText.textContent = sourceStatusText(payload);
    }
    renderListings(listings, { persist: listings.length > 0 });
  } catch (error) {
    lastSearchBlocked = true;
    statusText.textContent = "Search failed. Paste listings to rank them locally.";
    sourceText.textContent = error.message || "Marketplace source could not be reached.";
    if (sourceLinks) sourceLinks.innerHTML = "";
    renderListings([]);
  }
}

function formatClock(date) {
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function nextHourlyRun(minute) {
  const now = new Date();
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setMinutes(minute);

  if (next <= now) {
    next.setHours(next.getHours() + 1);
  }

  return next;
}

function scheduleAutoRun() {
  if (autoRunTimer) {
    clearTimeout(autoRunTimer);
    autoRunTimer = null;
  }

  if (!autoRunToggle?.checked) {
    if (autoRunStatus) autoRunStatus.textContent = "Off";
    return;
  }

  const minute = Math.max(0, Math.min(59, Number(autoRunMinute?.value || 12)));
  if (autoRunMinute) autoRunMinute.value = String(minute);
  const next = nextHourlyRun(minute);
  const delay = Math.max(1000, next.getTime() - Date.now());

  if (autoRunStatus) {
    autoRunStatus.textContent = `Next run at ${formatClock(next)}`;
  }

  autoRunTimer = setTimeout(async () => {
    if (autoRunStatus) autoRunStatus.textContent = `Running at ${formatClock(new Date())}`;
    await runSearch();
    scheduleAutoRun();
  }, delay);
}

function rankPaste() {
  lastSearchBlocked = false;
  const listings = parsePastedListings(pasteInput.value);
  statusText.textContent = listings.length
    ? `Ranked ${listings.length} pasted listings.`
    : "No pasted listings were recognized.";
  sourceText.textContent = "Paste ranking uses the same reliability, mileage, resale, and winter/rust model.";
  if (sourceLinks) sourceLinks.innerHTML = "";
  renderListings(listings, { persist: listings.length > 0 });
}

async function copyReport() {
  if (!currentListings.length) {
    statusText.textContent = "Nothing to copy yet.";
    return;
  }

  const lines = currentListings.map((listing, index) => [
    `${index + 1}. ${listing.title}`,
    listing.makeModel ? `Make/Model: ${listing.makeModel}` : "",
    `Score: ${listing.score}/100`,
    `Price: ${money(listing.price)}`,
    `Mileage: ${number(listing.mileage)}`,
    `Location: ${listing.location || "Unknown"}`,
    listing.imageUrl ? `Image: ${listing.imageUrl}` : "",
    listing.contactUrl ? `Reply: ${listing.contactUrl}` : "",
    listing.url ? `URL: ${listing.url}` : ""
  ].filter(Boolean).join(" | "));

  await navigator.clipboard.writeText(lines.join("\n"));
  statusText.textContent = "Copied ranked top-50 report.";
}

async function restoreSavedListings() {
  lastSearchBlocked = false;
  const serverSaved = await loadServerSavedListings();
  const localSaved = loadLocalSavedListings();
  const saved = serverSaved || localSaved;

  if (Array.isArray(saved?.listings) && saved.listings.length) {
    renderListings(saved.listings, { persist: false });
    statusText.textContent = saved.savedAt
      ? `Restored ${saved.listings.length} saved listings from ${new Date(saved.savedAt).toLocaleString()}.`
      : `Restored ${saved.listings.length} saved listings.`;
    sourceText.textContent = saved.sourceText || "Saved listings restored. Run a fresh search or paste new listings to update.";
    if (sourceLinks) sourceLinks.innerHTML = "";
    saveLocalListings(saved);
    return;
  }

  if (serverSaved && !serverSaved.listings?.length) {
    clearLocalListings();
  }
  renderListings([], { persist: false });
}

async function clearSavedListings() {
  currentListings = [];
  lastSearchBlocked = false;
  clearLocalListings();
  try {
    await fetch("/api/saved-listings", { method: "DELETE" });
  } catch {
    // Server persistence may be unavailable when the file is opened directly.
  }
  renderListings([], { persist: false });
  statusText.textContent = "Saved listings cleared.";
  sourceText.textContent = "Run a search or paste listings to rank new vehicles.";
  if (sourceLinks) sourceLinks.innerHTML = "";
}

[postalInput, radiusInput, maxPriceInput, queryInput].forEach((input) => {
  input.addEventListener("input", updateFilterText);
});
form.addEventListener("submit", runSearch);
rankPasteButton.addEventListener("click", rankPaste);
exportButton.addEventListener("click", copyReport);
clearSavedButton?.addEventListener("click", clearSavedListings);
autoRunToggle?.addEventListener("change", scheduleAutoRun);
autoRunMinute?.addEventListener("change", scheduleAutoRun);
resultsList.addEventListener("error", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLImageElement) || !target.closest(".vehicle-image")) return;
  target.replaceWith(Object.assign(document.createElement("div"), {
    className: "vehicle-image-placeholder",
    textContent: "No Image"
  }));
}, true);

updateFilterText();
restoreSavedListings();
scheduleAutoRun();
