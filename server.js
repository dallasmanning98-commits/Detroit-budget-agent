const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 5174);
const APP_ROOT = typeof __dirname === "undefined" ? "." : __dirname;
const PUBLIC_DIR = path.join(APP_ROOT, "public");
const DATA_DIR = path.join(APP_ROOT, "data");
const SAVED_LISTINGS_FILE = path.join(DATA_DIR, "saved-listings.json");
const MAX_BUDGET_PRICE = 3150;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

const RELIABILITY_PROFILES = [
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

const VEHICLE_MAKES = [
  "Acura", "Audi", "BMW", "Buick", "Cadillac", "Chevrolet", "Chevy", "Chrysler", "Dodge", "Ford",
  "GMC", "Honda", "Hyundai", "Infiniti", "Jeep", "Kia", "Lexus", "Lincoln", "Mazda", "Mercedes",
  "Mercury", "Mitsubishi", "Nissan", "Pontiac", "Ram", "Saturn", "Scion", "Subaru", "Toyota",
  "Volkswagen", "Volvo"
];

const MAKE_ALIASES = {
  chevy: "Chevrolet",
  mercedes: "Mercedes-Benz"
};

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data, null, 2));
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        request.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

async function readSavedListings() {
  try {
    const content = await fs.promises.readFile(SAVED_LISTINGS_FILE, "utf8");
    return JSON.parse(content);
  } catch (error) {
    if (error.code === "ENOENT") {
      return {
        listings: [],
        savedAt: null,
        status: "No saved listings yet."
      };
    }
    throw error;
  }
}

async function writeSavedListings(payload) {
  const listings = Array.isArray(payload.listings) ? payload.listings.slice(0, 50) : [];
  const safePayload = {
    listings,
    status: String(payload.status || ""),
    sourceText: String(payload.sourceText || ""),
    savedAt: new Date().toISOString()
  };
  await fs.promises.mkdir(DATA_DIR, { recursive: true });
  await fs.promises.writeFile(SAVED_LISTINGS_FILE, JSON.stringify(safePayload, null, 2), "utf8");
  return safePayload;
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function decodeHtmlAttribute(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
}

function parsePrice(value) {
  const match = String(value || "").match(/\$?\s*([0-9][0-9,]*)/);
  return match ? Number(match[1].replace(/,/g, "")) : null;
}

function maxBudgetParam(params) {
  return Math.min(MAX_BUDGET_PRICE, Math.max(1, Number(params.get("maxPrice") || MAX_BUDGET_PRICE)));
}

function parseMileage(value) {
  const text = String(value || "");
  const explicit = text.match(/([0-9]{2,3}(?:,[0-9]{3})|[0-9]{5,6})\s*(?:mi|mile|miles|odometer)/i);
  if (explicit) return Number(explicit[1].replace(/,/g, ""));
  const compact = text.match(/\b([0-9]{2,3})k\b/i);
  return compact ? Number(compact[1]) * 1000 : null;
}

function parseYear(title) {
  const match = String(title || "").match(/\b(19[8-9][0-9]|20[0-2][0-9])\b/);
  return match ? Number(match[1]) : null;
}

function inferMakeModel(title) {
  const cleanTitle = stripHtml(title).replace(/[^\w\s-]/g, " ").replace(/\s+/g, " ").trim();
  const yearPattern = /\b(?:19[8-9][0-9]|20[0-2][0-9])\b/i;
  const titleWithoutYear = cleanTitle.replace(yearPattern, "").trim();
  const makePattern = new RegExp(`\\b(${VEHICLE_MAKES.join("|")})\\b`, "i");
  const makeMatch = titleWithoutYear.match(makePattern);

  if (!makeMatch) return "";

  const make = MAKE_ALIASES[makeMatch[1].toLowerCase()] || makeMatch[1].replace(/\b\w/g, (letter) => letter.toUpperCase());
  const afterMake = titleWithoutYear.slice(makeMatch.index + makeMatch[0].length).trim();
  const modelWords = afterMake
    .split(/\s+/)
    .filter((word) => !/^\$?\d/.test(word))
    .filter((word) => !/^(for|sale|runs|run|drives|drive|clean|sharp|leather|moon|financing|awd|4x4|4wd)$/i.test(word))
    .slice(0, 3);

  return [make, ...modelWords].join(" ").trim();
}

function absoluteUrl(url, base) {
  try {
    return new URL(decodeHtmlAttribute(url), base).toString();
  } catch (error) {
    return "";
  }
}

function profileFor(title) {
  return RELIABILITY_PROFILES.find((profile) => profile.pattern.test(title)) || {
    reliability: 60,
    resale: 58,
    rust: 28
  };
}

function scoreVehicle(listing) {
  const title = listing.title || "";
  const profile = profileFor(title);
  const price = Number(listing.price) || null;
  const mileage = Number(listing.mileage) || null;
  const year = Number(listing.year) || parseYear(title);
  const priceScore = price ? Math.max(0, Math.min(100, ((MAX_BUDGET_PRICE - price) / MAX_BUDGET_PRICE) * 100)) : 42;
  const mileageScore = mileage ? Math.max(0, Math.min(100, 100 - ((mileage - 70000) / 180000) * 100)) : 48;
  const ageScore = year ? Math.max(0, Math.min(100, 100 - ((2026 - year) - 10) * 5)) : 48;
  const issuePenalty = /(salvage|rebuilt|mechanic|parts|no title|transmission|engine knock|needs work|rusted|frame)/i.test(title) ? 24 : 0;
  const winterBonus = /(awd|4x4|4wd|snow tires|new tires)/i.test(title) ? 5 : 0;
  const truckRustPenalty = /(truck|pickup|silverado|sierra|f-150|f150|ram|ranger|dakota|tahoe|suburban|yukon)/i.test(title) ? 8 : 0;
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

function isBudgetPurchaseCandidate(listing) {
  const text = `${listing.title || ""} ${listing.location || ""}`.toLowerCase();
  const price = Number(listing.price);

  if (!price || price < 500 || price > MAX_BUDGET_PRICE) return false;

  return !/(lease|takeover|\bmo\b|\/mo|monthly|down payment|\bdn\b|we finance|financing|approved|no credit|no driver licence|no license|parts?|repair|mechanic|motorcycle|shadow sabre|vt1100)/i.test(text);
}

function parseCraigslistResults(html) {
  const staticCards = String(html || "").match(/<li class="cl-static-search-result[\s\S]*?<\/li>/gi) || [];
  const resultRows = String(html || "").match(/<li class="result-row[\s\S]*?<\/li>/gi) || [];
  const blocks = staticCards.length ? staticCards : resultRows;

  return blocks.map((block) => {
    const href = block.match(/href="([^"]+)"/i);
    const image =
      block.match(/<img[^>]+(?:src|data-src)="([^"]+)"/i) ||
      block.match(/style="[^"]*url\((https?:\/\/[^")]+)\)/i);
    const title = block.match(/class="title"[^>]*>([\s\S]*?)<\/div>/i) || block.match(/result-title[^>]*>([\s\S]*?)<\/a>/i);
    const price = block.match(/class="price"[^>]*>([\s\S]*?)<\/div>/i) || block.match(/result-price[^>]*>([\s\S]*?)<\/span>/i);
    const location = block.match(/class="location"[^>]*>([\s\S]*?)<\/div>/i) || block.match(/result-hood[^>]*>([\s\S]*?)<\/span>/i);
    const cleanTitle = stripHtml(title && title[1]);
    const url = href ? href[1].replace(/&amp;/g, "&") : "";
    if (!cleanTitle || !url) return null;
    return scoreVehicle({
      title: cleanTitle,
      price: parsePrice(price && price[1]),
      mileage: parseMileage(cleanTitle),
      location: stripHtml(location && location[1]).replace(/[()]/g, ""),
      url,
      contactUrl: url,
      imageUrl: image ? decodeHtmlAttribute(image[1]) : "",
      source: "Craigslist Detroit",
      year: parseYear(cleanTitle)
    });
  }).filter(Boolean).sort((a, b) => b.score - a.score);
}

function parseJsonLdVehicles(html, source, baseUrl) {
  const scripts = Array.from(String(html || "").matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi));
  const listings = [];

  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    const type = Array.isArray(node["@type"]) ? node["@type"].join(" ") : String(node["@type"] || "");
    if (/vehicle|car|product|offer/i.test(type)) {
      const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers || {};
      const title = node.name || node.description || "";
      const price = parsePrice(offer.price || node.price || "");
      const image = Array.isArray(node.image) ? node.image[0] : node.image;
      const url = node.url || offer.url || "";
      if (title && (price || url)) {
        listings.push(scoreVehicle({
          title: stripHtml(title),
          price,
          mileage: parseMileage(`${title} ${node.description || ""}`),
          location: stripHtml(node.address?.addressLocality || node.seller?.name || ""),
          url: absoluteUrl(url, baseUrl),
          contactUrl: absoluteUrl(url, baseUrl),
          imageUrl: absoluteUrl(image, baseUrl),
          source,
          year: parseYear(title)
        }));
      }
    }

    Object.values(node).forEach(visit);
  }

  for (const script of scripts) {
    try {
      visit(JSON.parse(stripHtml(script[1])));
    } catch (error) {
      // Ignore malformed embedded JSON.
    }
  }

  return listings;
}

function parseGenericVehicleCards(html, source, baseUrl) {
  const text = String(html || "");
  const cards = text.match(/<(?:article|div|li)[^>]+(?:vehicle|listing|inventory|srp|card)[^>]*>[\s\S]{200,5000}?<\/(?:article|div|li)>/gi) || [];
  const listings = [];

  for (const card of cards) {
    const link = card.match(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]{0,400}?)<\/a>/i);
    const titleMatch =
      card.match(/(?:aria-label|title)=["']([^"']*(?:19[8-9][0-9]|20[0-2][0-9])[^"']*)["']/i) ||
      card.match(/<(?:h2|h3|h4)[^>]*>([\s\S]*?)<\/(?:h2|h3|h4)>/i) ||
      (link && link[2] ? [null, link[2]] : null);
    const priceMatch = card.match(/\$[\s]*[0-9][0-9,]{2,}/);
    const imageMatch = card.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i);
    const title = stripHtml(titleMatch && titleMatch[1]);
    const price = parsePrice(priceMatch && priceMatch[0]);
    const url = absoluteUrl(link && link[1], baseUrl);

    if (!title || !url) continue;

    listings.push(scoreVehicle({
      title,
      price,
      mileage: parseMileage(card),
      location: "",
      url,
      contactUrl: url,
      imageUrl: absoluteUrl(imageMatch && imageMatch[1], baseUrl),
      source,
      year: parseYear(title)
    }));
  }

  return listings;
}

function parseContactUrl(html, baseUrl) {
  const replyLink =
    String(html || "").match(/href=["']([^"']*\/reply\/[^"']+)["']/i) ||
    String(html || "").match(/data-href=["']([^"']*\/reply\/[^"']+)["']/i) ||
    String(html || "").match(/href=["'](mailto:[^"']+)["']/i) ||
    String(html || "").match(/href=["'](tel:[^"']+)["']/i);

  return replyLink ? absoluteUrl(replyLink[1], baseUrl) : "";
}

async function getListingDetails(url) {
  if (!url) return { imageUrl: "", contactUrl: "" };

  try {
    const result = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: {
        "User-Agent": "Mozilla/5.0 detroit-vehicle-buying-agent/0.1",
        "Accept": "text/html,application/xhtml+xml"
      }
    });
    const html = await result.text();
    const image =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
      html.match(/https:\/\/images\.craigslist\.org\/[^\s"'<>]+\.jpg/i);
    return {
      imageUrl: image ? decodeHtmlAttribute(image[1] || image[0]) : "",
      contactUrl: parseContactUrl(html, url)
    };
  } catch (error) {
    return { imageUrl: "", contactUrl: "" };
  }
}

async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function enrichListingDetails(listings) {
  return mapWithConcurrency(listings, 8, async (listing) => {
    if (listing.imageUrl && listing.contactUrl) return listing;
    const details = await getListingDetails(listing.url);
    return {
      ...listing,
      imageUrl: listing.imageUrl || details.imageUrl,
      contactUrl: listing.contactUrl || details.contactUrl || listing.url
    };
  });
}

function craigslistUrl(params) {
  const url = new URL("https://detroit.craigslist.org/search/cta");
  url.searchParams.set("bundleDuplicates", "1");
  url.searchParams.set("max_price", String(maxBudgetParam(params)));
  url.searchParams.set("min_price", "0");
  url.searchParams.set("postal", String(params.get("postal") || "48226").replace(/[^0-9]/g, "").slice(0, 5) || "48226");
  url.searchParams.set("search_distance", String(Math.min(100, Math.max(1, Number(params.get("radius") || 100)))));
  url.searchParams.set("sort", "date");
  if (params.get("query")) url.searchParams.set("query", params.get("query"));
  return url;
}

function autotraderUrl(params) {
  const url = new URL("https://www.autotrader.com/cars-for-sale/cars-under-4000/detroit-mi");
  url.searchParams.set("zip", String(params.get("postal") || "48226"));
  url.searchParams.set("searchRadius", String(Math.min(100, Math.max(1, Number(params.get("radius") || 100)))));
  url.searchParams.set("maxPrice", String(maxBudgetParam(params)));
  if (params.get("query")) url.searchParams.set("keywordPhrases", params.get("query"));
  return url;
}

function carsUrl(params) {
  const url = new URL("https://www.cars.com/shopping/results/");
  url.searchParams.set("maximum_distance", String(Math.min(100, Math.max(1, Number(params.get("radius") || 100)))));
  url.searchParams.set("maximum_price", String(maxBudgetParam(params)));
  url.searchParams.set("page_size", "100");
  url.searchParams.set("sort", "list_price");
  url.searchParams.set("stock_type", "used");
  url.searchParams.set("zip", String(params.get("postal") || "48226"));
  if (params.get("query")) url.searchParams.set("keyword", params.get("query"));
  return url;
}

function ebayUrl(params) {
  const query = params.get("query") || "car truck";
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.searchParams.set("_nkw", query);
  url.searchParams.set("_sacat", "6001");
  url.searchParams.set("_udhi", String(maxBudgetParam(params)));
  url.searchParams.set("_stpos", String(params.get("postal") || "48226"));
  url.searchParams.set("_sadis", String(Math.min(100, Math.max(1, Number(params.get("radius") || 100)))));
  url.searchParams.set("LH_ItemCondition", "3000");
  return url;
}

function carvanaUrl(params) {
  const url = new URL("https://www.carvana.com/cars");
  url.searchParams.set("price", `0-${maxBudgetParam(params)}`);
  url.searchParams.set("zip", String(params.get("postal") || "48226").replace(/[^0-9]/g, "").slice(0, 5) || "48226");
  url.searchParams.set("radius", String(Math.min(100, Math.max(1, Number(params.get("radius") || 100)))));
  if (params.get("query")) url.searchParams.set("search", params.get("query"));
  return url;
}

const SOURCE_CONFIG = {
  craigslist: {
    label: "Craigslist Detroit",
    url: craigslistUrl,
    parse: (html, url) => parseCraigslistResults(html).map((listing) => ({ ...listing, source: "Craigslist Detroit" }))
  },
  autotrader: {
    label: "AutoTrader",
    url: autotraderUrl,
    parse: (html, url) => [
      ...parseJsonLdVehicles(html, "AutoTrader", url),
      ...parseGenericVehicleCards(html, "AutoTrader", url)
    ]
  },
  cars: {
    label: "Cars.com",
    url: carsUrl,
    parse: (html, url) => [
      ...parseJsonLdVehicles(html, "Cars.com", url),
      ...parseGenericVehicleCards(html, "Cars.com", url)
    ]
  },
  ebay: {
    label: "eBay Motors",
    url: ebayUrl,
    parse: (html, url) => [
      ...parseJsonLdVehicles(html, "eBay Motors", url),
      ...parseGenericVehicleCards(html, "eBay Motors", url)
    ]
  },
  carvana: {
    label: "Carvana",
    url: carvanaUrl,
    parse: (html, url) => [
      ...parseJsonLdVehicles(html, "Carvana", url),
      ...parseGenericVehicleCards(html, "Carvana", url)
    ]
  }
};

async function fetchSource(sourceKey, params) {
  const config = SOURCE_CONFIG[sourceKey];
  const url = config.url(params);
  const result = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 detroit-vehicle-buying-agent/0.1",
      "Accept": "text/html,application/xhtml+xml"
    }
  });
  const html = await result.text();
  const listings = config.parse(html, url.toString()).slice(0, 75);
  return {
    source: config.label,
    searchUrl: url.toString(),
    status: result.status,
    count: listings.length,
    listings
  };
}

function uniqueListings(listings) {
  const seen = new Set();
  return listings.filter((listing) => {
    const key = listing.url || `${listing.title}-${listing.price}-${listing.source}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function searchVehicles(params) {
  const requestedSources = String(params.get("sources") || "craigslist")
    .split(",")
    .map((source) => source.trim())
    .filter((source) => SOURCE_CONFIG[source]);
  const sourceKeys = requestedSources.length ? requestedSources : ["craigslist"];
  const sourceResults = await Promise.all(sourceKeys.map(async (sourceKey) => {
    try {
      return await fetchSource(sourceKey, params);
    } catch (error) {
      const config = SOURCE_CONFIG[sourceKey];
      return {
        source: config.label,
        searchUrl: config.url(params).toString(),
        status: "blocked",
        count: 0,
        listings: [],
        error: error.message || "Source failed."
      };
    }
  }));
  const combined = uniqueListings(sourceResults.flatMap((result) => result.listings))
    .filter(isBudgetPurchaseCandidate)
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);
  const listings = await enrichListingDetails(combined);
  return {
    searchUrl: SOURCE_CONFIG[sourceKeys[0]].url(params).toString(),
    sourceResults,
    status: sourceResults.map((result) => `${result.source}: ${result.status}`).join("; "),
    count: listings.length,
    listings,
    generatedAt: new Date().toISOString(),
    note: listings.length
      ? `Merged ${sourceResults.length} automated source(s). Some sites may block parsing or return partial data.`
      : "No parseable listings returned. Open the source links and paste listings."
  };
}

function serveStatic(request, response) {
  const parsed = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const requestedPath = parsed.pathname === "/" ? "/index.html" : parsed.pathname;
  const safePath = path.normalize(decodeURIComponent(requestedPath)).replace(/^([/\\])+/, "").replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  if (request.url.startsWith("/api/saved-listings")) {
    try {
      if (request.method === "GET") {
        sendJson(response, 200, await readSavedListings());
        return;
      }

      if (request.method === "POST") {
        const body = await readRequestBody(request);
        const payload = body ? JSON.parse(body) : {};
        sendJson(response, 200, await writeSavedListings(payload));
        return;
      }

      if (request.method === "DELETE") {
        await fs.promises.rm(SAVED_LISTINGS_FILE, { force: true });
        sendJson(response, 200, {
          listings: [],
          savedAt: null,
          status: "Saved listings cleared."
        });
        return;
      }
    } catch (error) {
      sendJson(response, 500, {
        error: error.message || "Saved listings request failed."
      });
      return;
    }
  }

  if (request.method === "GET" && request.url.startsWith("/api/vehicle-search")) {
    const parsed = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    try {
      sendJson(response, 200, await searchVehicles(parsed.searchParams));
    } catch (error) {
      sendJson(response, 200, {
        error: error.message || "Vehicle search failed.",
        searchUrl: craigslistUrl(parsed.searchParams).toString(),
        sourceResults: Object.values(SOURCE_CONFIG).map((config) => ({
          source: config.label,
          searchUrl: config.url(parsed.searchParams).toString(),
          count: 0,
          listings: []
        })),
        count: 0,
        listings: [],
        note: "Marketplace sites sometimes block automated fetches. Open the source search and paste listings into the import box."
      });
    }
    return;
  }

  if (request.method === "GET") {
    serveStatic(request, response);
    return;
  }

  response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Method not allowed");
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Detroit Vehicle Buying Agent running at http://localhost:${PORT}`);
  });
}

module.exports = {
  isBudgetPurchaseCandidate,
  parseCraigslistResults,
  scoreVehicle,
  searchVehicles
};
