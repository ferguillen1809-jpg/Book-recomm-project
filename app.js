(function () {
  const HIGH_RATING = 4;
  const READ_SHELF = "read";
  const GOOGLE_BOOKS_ENDPOINT = "https://www.googleapis.com/books/v1/volumes";
  const GOOGLE_KEY_STORAGE = "bookRecs.googleApiKey";
  const library = window.BOOK_LIBRARY || [];
  const suggestedPool = window.SUGGESTED_POOL || [];
  const STOP_WORDS = new Set([
    "the", "and", "for", "with", "that", "this", "from", "your", "you", "una", "unos", "unas",
    "los", "las", "del", "por", "con", "sobre", "como", "para", "que", "de", "la", "el", "en",
    "una", "un", "mi", "mis", "book", "books", "vida", "historia", "story",
  ]);

  function normalizeAuthor(name) {
    return String(name || "")
      .trim()
      .replace(/\s+/g, " ");
  }

  function normalizeText(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isExcludedBook(book) {
    const title = normalizeText(book && book.title);
    const author = normalizeText(book && book.author);
    return title.includes("dragon ball") || author.includes("akira toriyama");
  }

  const libraryForUI = library.filter((b) => !isExcludedBook(b));
  const suggestedPoolForRecs = suggestedPool.filter((b) => !isExcludedBook(b));

  function keywordsFromTitle(title) {
    return normalizeText(title)
      .split(" ")
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  }

  function tokenizeTopicText(text) {
    return normalizeText(text)
      .split(" ")
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  }

  /** Weight authors you rated 4–5★ on the read shelf (Goodreads “Exclusive Shelf”). */
  function authorWeights() {
    const weights = Object.create(null);
    for (const book of libraryForUI) {
      if (book.category !== READ_SHELF || book.rating < HIGH_RATING) continue;
      const a = normalizeAuthor(book.author);
      if (!a) continue;
      weights[a] = (weights[a] || 0) + book.rating;
    }
    return weights;
  }

  function topAuthors(weights, limit) {
    return Object.entries(weights)
      .filter(([, w]) => w > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name]) => name);
  }

  function recommendations() {
    const weights = authorWeights();
    const favAuthors = new Set(topAuthors(weights, 50));
    if (favAuthors.size === 0) {
      return [...suggestedPoolForRecs]
        .sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0) || a.title.localeCompare(b.title))
        .slice(0, 8);
    }
    const scored = suggestedPoolForRecs.map((b) => {
      const a = normalizeAuthor(b.author);
      const affinity = favAuthors.has(a) ? weights[a] || 0 : 0;
      return { book: b, affinity, avg: b.avgRating || 0 };
    });
    scored.sort(
      (x, y) =>
        y.affinity - x.affinity ||
        y.avg - x.avg ||
        x.book.title.localeCompare(y.book.title)
    );
    const picked = [];
    const seen = new Set();
    for (const { book } of scored) {
      if (picked.length >= 8) break;
      if (!seen.has(book.id)) {
        seen.add(book.id);
        picked.push(book);
      }
    }
    return picked;
  }

  function knownTitleSet() {
    const set = new Set();
    for (const b of libraryForUI) {
      set.add(normalizeText(b.title));
    }
    return set;
  }

  function buildTasteProfile() {
    const favoriteReads = libraryForUI.filter(
      (b) => b.category === READ_SHELF && Number(b.rating || 0) >= HIGH_RATING
    );
    const readBooks = libraryForUI.filter((b) => b.category === READ_SHELF);
    const authorMap = Object.create(null);
    const keywordMap = Object.create(null); // from favorites only
    const topicMapPositive = Object.create(null);
    const topicMapNegative = Object.create(null);
    for (const b of favoriteReads) {
      const a = normalizeAuthor(b.author);
      if (a) authorMap[a] = (authorMap[a] || 0) + Number(b.rating || 0);
      const words = keywordsFromTitle(b.title);
      for (const w of words) {
        keywordMap[w] = (keywordMap[w] || 0) + Number(b.rating || 0);
      }
    }

    for (const b of readBooks) {
      const rating = Number(b.rating || 0);
      const tokens = tokenizeTopicText(`${b.title || ""} ${b.author || ""}`);
      if (rating >= 4) {
        for (const t of tokens) topicMapPositive[t] = (topicMapPositive[t] || 0) + rating;
      } else if (rating > 0 && rating <= 2) {
        // Penalize low-rated themes so the engine avoids repeating them.
        for (const t of tokens) topicMapNegative[t] = (topicMapNegative[t] || 0) + (3 - rating);
      }
    }

    const topAuthorPairs = Object.entries(authorMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const topKeywordPairs = Object.entries(keywordMap).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const topTopicPairs = Object.entries(topicMapPositive).sort((a, b) => b[1] - a[1]).slice(0, 12);
    return {
      favoriteReads,
      authorWeights: authorMap,
      keywordWeights: keywordMap,
      positiveTopicWeights: topicMapPositive,
      negativeTopicWeights: topicMapNegative,
      topAuthors: topAuthorPairs.map(([name]) => name),
      topKeywords: topKeywordPairs.map(([word]) => word),
      topTopics: topTopicPairs.map(([word]) => word),
    };
  }

  async function fetchGoogleVolumes(query, apiKey) {
    const url = new URL(GOOGLE_BOOKS_ENDPOINT);
    url.searchParams.set("q", query);
    url.searchParams.set("maxResults", "20");
    url.searchParams.set("printType", "books");
    if (apiKey) url.searchParams.set("key", apiKey);
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`Google Books request failed (${res.status})`);
    const data = await res.json();
    return Array.isArray(data.items) ? data.items : [];
  }

  function scoreGoogleCandidate(item, profile) {
    const info = item.volumeInfo || {};
    const authors = (info.authors || []).map(normalizeAuthor);
    const joinedInfoRaw =
      `${info.title || ""} ${(info.categories || []).join(" ")} ${info.description || ""}`
    ;
    const joinedInfo = normalizeText(joinedInfoRaw);
    const topicTokens = tokenizeTopicText(joinedInfoRaw);
    let score = 0;
    const reasons = [];

    let authorBoost = 0;
    for (const a of authors) {
      const w = profile.authorWeights[a] || 0;
      if (w > 0) authorBoost += w * 1.1;
    }
    if (authorBoost > 0) reasons.push("Matches authors you rated highly");
    score += authorBoost;

    const tokenSet = new Set(topicTokens);
    let topicHits = 0;
    for (const [token, tokenWeight] of Object.entries(profile.positiveTopicWeights)) {
      if (tokenSet.has(token)) {
        topicHits += 1;
        score += Math.min(tokenWeight, 12) * 0.95;
      }
    }
    if (topicHits > 0) reasons.push(`Topic match on ${topicHits} preference signals`);

    let lowFitHits = 0;
    for (const [token, tokenWeight] of Object.entries(profile.negativeTopicWeights)) {
      if (tokenSet.has(token)) {
        lowFitHits += 1;
        score -= Math.min(tokenWeight, 5) * 0.8;
      }
    }
    if (lowFitHits > 0) reasons.push(`Avoiding ${lowFitHits} low-rated themes`);

    let keywordHits = 0;
    for (const [kw, kwWeight] of Object.entries(profile.keywordWeights)) {
      if (joinedInfo.includes(kw)) {
        keywordHits += 1;
        score += Math.min(kwWeight, 8) * 0.45;
      }
    }

    const avg = Number(info.averageRating || 0);
    const count = Number(info.ratingsCount || 0);
    score += avg * 1.4;
    score += Math.log10(Math.max(count, 1)) * 0.7;
    if (avg >= 4) reasons.push("Strong Google community rating");

    return {
      id: item.id,
      title: info.title || "Untitled",
      author: (info.authors || []).join(", ") || "Unknown",
      blurb: info.description || "No description available.",
      avgRating: avg,
      score,
      reasons,
      previewLink: info.previewLink || "",
      publishedDate: info.publishedDate || "",
    };
  }

  async function runGoogleRecommendations(apiKey) {
    const profile = buildTasteProfile();
    if (profile.favoriteReads.length === 0) {
      return {
        profile,
        recs: [],
        diagnostics: "No 4-5 star finished books found yet.",
      };
    }

    const queries = [];
    for (const a of profile.topAuthors.slice(0, 4)) {
      queries.push(`inauthor:"${a}"`);
    }
    for (const topic of profile.topTopics.slice(0, 6)) {
      queries.push(`subject:${topic}`);
    }
    for (const k of profile.topKeywords.slice(0, 3)) {
      queries.push(`intitle:${k}`);
    }
    if (queries.length === 0) queries.push("subject:nonfiction");

    const settled = await Promise.allSettled(
      queries.map((q) => fetchGoogleVolumes(q, apiKey))
    );

    const knownTitles = knownTitleSet();
    const byId = new Map();
    let rawItems = 0;
    for (const result of settled) {
      if (result.status !== "fulfilled") continue;
      for (const item of result.value) {
        rawItems += 1;
        const scored = scoreGoogleCandidate(item, profile);
        if (knownTitles.has(normalizeText(scored.title))) continue;
        const previous = byId.get(scored.id);
        if (!previous || scored.score > previous.score) {
          byId.set(scored.id, scored);
        }
      }
    }

    const recs = [...byId.values()]
      .sort((a, b) => b.score - a.score || b.avgRating - a.avgRating || a.title.localeCompare(b.title))
      .slice(0, 12);

    return {
      profile,
      recs,
      diagnostics: `Fetched ${rawItems} Google Books candidates from ${queries.length} profile queries.`,
    };
  }

  function stars(n) {
    if (!n || n < 1) return "—";
    const r = Math.min(5, Math.round(n));
    return "★".repeat(r) + "☆".repeat(5 - r);
  }

  function formatYear(y) {
    return y == null || y === "" ? "—" : String(y);
  }

  function categoryClass(c) {
    let h = 0;
    const s = String(c || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return ["mh", "art", "bio"][h % 3];
  }

  function shelfLabel(shelf) {
    const m = {
      read: "Read",
      "to-read": "To read",
      "currently-reading": "Reading",
      "dnf-don-t-recommend": "DNF",
      dnf: "DNF",
    };
    return m[shelf] || shelf;
  }

  function escapeHtml(s) {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function uniqueShelves() {
    const set = new Set();
    for (const b of libraryForUI) {
      if (b.category) set.add(b.category);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  function fillCategoryFilter(selectEl) {
    const shelves = uniqueShelves();
    selectEl.innerHTML =
      `<option value="all">All shelves</option>` +
      shelves
        .map((s) => {
          const v = escapeHtml(s);
          return `<option value="${v}">${escapeHtml(shelfLabel(s))}</option>`;
        })
        .join("");
  }

  function renderLibrary(container) {
    const sorted = [...libraryForUI].sort(
      (a, b) => b.rating - a.rating || a.title.localeCompare(b.title)
    );
    container.innerHTML = sorted
      .map(
        (b) => `
      <article class="card book-card" data-category="${escapeHtml(String(b.category || ""))}">
        <div class="book-card__meta">
          <span class="pill pill--${categoryClass(b.category)}">${escapeHtml(shelfLabel(b.category))}</span>
          <span class="rating" title="${b.rating ? b.rating + "/5" : "Not rated"}">${stars(b.rating)}</span>
        </div>
        <h3 class="book-card__title">${escapeHtml(b.title)}</h3>
        <p class="book-card__author">${escapeHtml(b.author)}</p>
        <p class="book-card__year">${formatYear(b.year)}</p>
      </article>
    `
      )
      .join("");
  }

  function renderRecsSummary(el) {
    const weights = authorWeights();
    const authors = topAuthors(weights, 5);
    if (authors.length === 0) {
      el.innerHTML =
        "Rate a few <strong>read</strong> books <strong>4–5★</strong> to prioritize to-read titles by authors you already love.";
      return;
    }
    const parts = authors.map((a) => `${escapeHtml(a)} (${weights[a]} pts)`);
    el.innerHTML = `Based on your <strong>4–5★</strong> reads, you gravitate toward: ${parts.join(" · ")}.`;
  }

  function renderRecs(container) {
    const recs = recommendations();
    container.innerHTML = recs
      .map(
        (b) => `
      <article class="card rec-card">
        <span class="pill pill--${categoryClass(b.category)}">${escapeHtml(shelfLabel(b.category))}</span>
        <h3 class="rec-card__title">${escapeHtml(b.title)}</h3>
        <p class="rec-card__author">${escapeHtml(b.author)}</p>
        <p class="rec-card__blurb">${escapeHtml(b.blurb)}</p>
      </article>
    `
      )
      .join("");
  }

  function renderGoogleRecs(container, recs) {
    if (!recs.length) {
      container.innerHTML = "";
      return;
    }
    container.innerHTML = recs
      .map(
        (b) => `
      <article class="card rec-card">
        <span class="pill pill--art">Google Books</span>
        <h3 class="rec-card__title">${escapeHtml(b.title)}</h3>
        <p class="rec-card__author">${escapeHtml(b.author)}</p>
        <p class="rec-card__blurb">${escapeHtml(b.blurb.slice(0, 220))}</p>
        <p class="rec-card__reason">${escapeHtml((b.reasons[0] || "Profile similarity match") + " | score " + b.score.toFixed(1))}</p>
        ${
          b.previewLink
            ? `<a class="rec-card__link" href="${escapeHtml(b.previewLink)}" target="_blank" rel="noopener noreferrer">Open in Google Books</a>`
            : ""
        }
      </article>
    `
      )
      .join("");
  }

  function filterLibrary(category) {
    document.querySelectorAll(".book-card").forEach((card) => {
      if (category === "all" || card.dataset.category === category) {
        card.hidden = false;
      } else {
        card.hidden = true;
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const libEl = document.getElementById("library");
    const recsEl = document.getElementById("recommendations");
    const summaryEl = document.getElementById("rec-summary");
    const filterEl = document.getElementById("category-filter");
    const googleKeyEl = document.getElementById("google-api-key");
    const saveKeyBtn = document.getElementById("save-google-key");
    const runAiBtn = document.getElementById("run-ai-recs");
    const aiStatusEl = document.getElementById("ai-status");
    const aiRecsEl = document.getElementById("ai-recommendations");

    fillCategoryFilter(filterEl);
    renderLibrary(libEl);
    renderRecsSummary(summaryEl);
    renderRecs(recsEl);
    googleKeyEl.value = localStorage.getItem(GOOGLE_KEY_STORAGE) || "";

    filterEl.addEventListener("change", () => {
      filterLibrary(filterEl.value);
    });

    saveKeyBtn.addEventListener("click", () => {
      localStorage.setItem(GOOGLE_KEY_STORAGE, googleKeyEl.value.trim());
      aiStatusEl.textContent = "Google API key saved in your browser localStorage.";
    });

    runAiBtn.addEventListener("click", async () => {
      aiStatusEl.textContent = "Fetching and ranking books from Google Books...";
      runAiBtn.disabled = true;
      try {
        const apiKey = googleKeyEl.value.trim();
        const { profile, recs, diagnostics } = await runGoogleRecommendations(apiKey);
        renderGoogleRecs(aiRecsEl, recs);
        const authors = profile.topAuthors.slice(0, 3).join(", ") || "n/a";
        const topics = profile.topTopics.slice(0, 6).join(", ") || "n/a";
        aiStatusEl.textContent = `${diagnostics} Profile anchors: authors [${authors}] and topics [${topics}].`;
        if (!recs.length) {
          aiStatusEl.textContent += " No fresh results yet; try adding API key or more high-rated reads.";
        }
      } catch (err) {
        aiStatusEl.textContent = `Could not fetch Google Books results: ${err.message}`;
      } finally {
        runAiBtn.disabled = false;
      }
    });
  });
})();
