const VANIPEDIA_API_URL = "https://vanipedia.org/w/api.php";
const VANIPEDIA_USER_AGENT = "IYFMayaPurSadhnaBot/1.0";
const VANIPEDIA_TIMEOUT_MS = 6500;
const EXTRACT_TIMEOUT_MS = 2000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

const searchCache = new Map();

// Verified Vanipedia articles used only if vanipedia.org cannot be reached over the network.
const VERIFIED_FALLBACK_ARTICLES = [
  {
    keywords: ["japa", "chant", "chanting", "round", "rounds", "holy name", "beads"],
    title: "Chanting Japa - The Foundation of Kṛṣṇa Consciousness",
    url: "https://vanipedia.org/wiki/Chanting_Japa_-_The_Foundation_of_K%E1%B9%9B%E1%B9%A3%E1%B9%87a_Consciousness",
    extract:
      "Chanting japa is the essential spiritual discipline for every practitioner of Kṛṣṇa consciousness. Unlike congregational kīrtana, japa is a personal, meditative practice performed on tulasi beads. Śrīla Prabhupāda emphasizes that the regular and strict performance of japa is the primary means by which a devotee purifies the heart and remains fixed in devotional service.",
  },
  {
    keywords: ["wake", "early", "morning", "sleep", "brahma", "muhurta", "rising", "rest"],
    title: "Prabhupāda Teaches His Disciples Why Rising Early in the Morning Is Essential",
    url: "https://vanipedia.org/wiki/Prabhup%C4%81da_Teaches_His_Disciples_Why_Rising_Early_in_the_Morning_Is_Essential",
    extract:
      "The spiritual potency of the Kṛṣṇa consciousness movement is generated in the quiet hours before dawn. Śrīla Prabhupāda emphasized rising early to keep our spiritual life vibrant and steady.",
  },
  {
    keywords: ["mangala", "arati", "program", "temple", "morning program"],
    title: "Attending Maṅgala Ārati - The Foundation of Temple Life",
    url: "https://vanipedia.org/wiki/Attending_Ma%E1%B9%85gala_%C4%80rati_-_The_Foundation_of_Temple_Life",
    extract:
      "The early morning hours, particularly the time just before sunrise known as the brāhma-muhūrta, are considered the most auspicious time for spiritual practice and attending maṅgala-ārati.",
  },
  {
    keywords: ["read", "reading", "book", "books", "gita", "bhagavatam", "study", "scripture"],
    title: "Deeply Understanding Prabhupāda's Books to Become Realized Devotees",
    url: "https://vanipedia.org/wiki/Deeply_Understanding_Prabhup%C4%81da%27s_Books_to_Become_Realized_Devotees",
    extract:
      "Śrīla Prabhupāda poured his heart and profound spiritual realizations into his books, viewing them as his enduring personal instructions to us, encouraging devotees to read and assimilate them deeply.",
  },
  {
    keywords: ["hear", "hearing", "lecture", "class", "kirtan", "sadhana", "summary"],
    title: "Achieving the Desired Goal through Hearing and Chanting",
    url: "https://vanipedia.org/wiki/Achieving_the_Desired_Goal_through_Hearing_and_Chanting",
    extract:
      "The human form of life offers a rare opportunity to solve the problems of existence and attain the supreme destination. Śrīla Prabhupāda confirms that perfection is accessible through steadfast engagement in hearing and chanting coupled with regulated living.",
  },
  {
    keywords: ["service", "seva", "preaching", "devotional", "bhakti", "mentor"],
    title: "Pure Devotional Service Without Desire for Material Profit",
    url: "https://vanipedia.org/wiki/Pure_Devotional_Service_Without_Desire_for_Material_Profit",
    extract:
      "The standard of pure devotional service, or uttama-bhakti, is distinguished by its complete lack of selfish motivation, offering all service lovingly for Kṛṣṇa's pleasure.",
  },
];

function stripHtml(text) {
  return String(text || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function isUsefulEnglishArticle(title) {
  if (!title) return false;
  if (/^[A-Za-z]{2,3}\//.test(title)) return false;
  if (/study resources/i.test(title)) return false;
  return true;
}

function buildVanipediaUrl(title) {
  return `https://vanipedia.org/wiki/${encodeURIComponent(
    String(title).replace(/ /g, "_")
  ).replace(/%2F/g, "/")}`;
}

async function fetchJson(url, timeoutMs = VANIPEDIA_TIMEOUT_MS) {
  const response = await fetch(url, {
    headers: { "User-Agent": VANIPEDIA_USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Vanipedia API returned ${response.status}`);
  }
  return response.json();
}

async function fetchSearchHits(query, srlimit = 20) {
  const url = new URL(VANIPEDIA_API_URL);
  url.searchParams.set("action", "query");
  url.searchParams.set("list", "search");
  url.searchParams.set("srsearch", query);
  url.searchParams.set("srwhat", "text");
  url.searchParams.set("srlimit", String(srlimit));
  url.searchParams.set("format", "json");

  const data = await fetchJson(url);
  const hits = data?.query?.search || [];
  return hits.filter(
    (item) => item?.ns === 0 && isUsefulEnglishArticle(item.title)
  );
}

async function fetchPageExtract(pageId, fallbackTitle, fallbackSnippet) {
  try {
    const url = new URL(VANIPEDIA_API_URL);
    url.searchParams.set("action", "query");
    url.searchParams.set("pageids", String(pageId));
    url.searchParams.set("redirects", "1");
    url.searchParams.set("prop", "extracts|info");
    url.searchParams.set("inprop", "url");
    url.searchParams.set("explaintext", "1");
    url.searchParams.set("exchars", "750");
    url.searchParams.set("format", "json");

    const data = await fetchJson(url, EXTRACT_TIMEOUT_MS);
    const pages = Object.values(data?.query?.pages || {});
    const page = pages[0];
    if (!page || page.missing !== undefined || !isUsefulEnglishArticle(page.title)) {
      return null;
    }

    const extract = String(page.extract || "").replace(/\s+/g, " ").trim();
    const snippet = stripHtml(fallbackSnippet);
    const text = extract || snippet;
    if (!text) return null;

    return {
      title: page.title,
      url: page.fullurl || buildVanipediaUrl(page.title),
      extract: text.slice(0, 650),
    };
  } catch {
    const snippet = stripHtml(fallbackSnippet);
    if (!fallbackTitle || !snippet) return null;
    return {
      title: fallbackTitle,
      url: buildVanipediaUrl(fallbackTitle),
      extract: snippet.slice(0, 650),
    };
  }
}

function getFallbackArticles(query, limit = 3) {
  const tokens = String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const scored = VERIFIED_FALLBACK_ARTICLES.map((article) => {
    const score = tokens.reduce(
      (acc, token) =>
        acc + (article.keywords.some((kw) => kw.includes(token) || token.includes(kw)) ? 1 : 0),
      0
    );
    return { article, score };
  }).sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(({ article }) => ({
    title: article.title,
    url: article.url,
    extract: article.extract,
  }));
}

function buildFallbackQueries(query) {
  const cleaned = String(query || "")
    .replace(/[^\w\s-]/g, " ")
    .trim();
  const words = cleaned.split(/\s+/).filter((w) => w.length >= 3);
  const candidates = [];
  if (cleaned) candidates.push(cleaned);
  if (words.length > 2) candidates.push(words.slice(0, 2).join(" "));
  if (words.length > 1) candidates.push(words[0]);
  return [...new Set(candidates)];
}

function getCached(cacheKey) {
  const entry = searchCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    searchCache.delete(cacheKey);
    return null;
  }
  return entry.value;
}

function setCached(cacheKey, value) {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey !== undefined) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, { value, createdAt: Date.now() });
}

/**
 * Search Vanipedia (vanipedia.org) for English articles matching the query.
 * Returns { source: "vanipedia"|"fallback", query, results: [{ title, url, extract }] }.
 */
async function searchVanipedia(query, limit = 3) {
  const safeLimit = Math.min(Math.max(Number(limit) || 3, 1), 5);
  const normalizedQuery = String(query || "").trim();
  if (!normalizedQuery) {
    return {
      source: "fallback",
      query: normalizedQuery,
      results: getFallbackArticles("japa", safeLimit),
    };
  }

  const cacheKey = `${normalizedQuery.toLowerCase()}::${safeLimit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    let hits = [];
    for (const candidateQuery of buildFallbackQueries(normalizedQuery)) {
      hits = await fetchSearchHits(candidateQuery, 20);
      if (hits.length > 0) break;
    }

    if (hits.length === 0) {
      const result = {
        source: "fallback",
        query: normalizedQuery,
        results: getFallbackArticles(normalizedQuery, safeLimit),
      };
      setCached(cacheKey, result);
      return result;
    }

    const topHits = hits.slice(0, safeLimit);
    const resolved = (
      await Promise.all(
        topHits.map((hit) =>
          fetchPageExtract(hit.pageid, hit.title, hit.snippet)
        )
      )
    )
      .filter(Boolean)
      .slice(0, safeLimit);

    const result = {
      source: resolved.length > 0 ? "vanipedia" : "fallback",
      query: normalizedQuery,
      results:
        resolved.length > 0
          ? resolved
          : getFallbackArticles(normalizedQuery, safeLimit),
    };
    setCached(cacheKey, result);
    return result;
  } catch (err) {
    console.warn("Vanipedia live search failed, using verified fallback:", err.message);
    return {
      source: "fallback",
      query: normalizedQuery,
      results: getFallbackArticles(normalizedQuery, safeLimit),
    };
  }
}

function __clearVanipediaCacheForTests() {
  searchCache.clear();
}

module.exports = {
  searchVanipedia,
  __clearVanipediaCacheForTests,
};
