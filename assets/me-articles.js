(function () {
  const list = document.querySelector("#article-list");
  const search = document.querySelector("#article-search");
  const status = document.querySelector("#article-filter-status");
  const scope = document.querySelector("#article-search-scope");
  // Keep the HTML archive readable if the registry script fails to load.
  if (!Array.isArray(window.ARTICLES_DATA)) return;
  const articles = window.ARTICLES_DATA;
  const params = new URLSearchParams(window.location.search);
  const viewControls = document.querySelector("#article-view-controls");
  const chips = document.querySelectorAll(".filter-chips a");
  const preview = document.querySelector("#article-preview");
  let previewTile = null;

  function hidePreview() {
    if (!preview) return;
    preview.hidden = true;
    previewTile = null;
  }

  function showPreview(tile) {
    if (!preview || !tile || !list.classList.contains("article-list--browse")) return;
    const image = tile.querySelector("img");
    if (!image) return;
    previewTile = tile;
    preview.querySelector("img").src = image.currentSrc || image.src;
    preview.querySelector(".meta").textContent = tile.querySelector(".meta").textContent;
    preview.querySelector(".article-preview__title").textContent = tile.querySelector("h3").textContent;
    preview.hidden = false;

    positionPreview();
  }

  function positionPreview() {
    const tileRect = previewTile.getBoundingClientRect();
    const previewRect = preview.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    if (tileRect.bottom <= 0 || tileRect.top >= viewportHeight) {
      hidePreview();
      return;
    }
    const left = Math.max(8, Math.min(tileRect.left + (tileRect.width - previewRect.width) / 2, viewportWidth - previewRect.width - 8));
    const top = Math.max(8, Math.min(tileRect.top + (tileRect.height - previewRect.height) / 2, viewportHeight - previewRect.height - 8));
    preview.style.left = `${left}px`;
    preview.style.top = `${top}px`;
  }

  if (list && preview) {
    list.addEventListener("pointerover", (event) => {
      const tile = event.target.closest(".article-row");
      if (event.pointerType === "mouse" && tile !== previewTile) showPreview(tile);
    });
    list.addEventListener("pointerout", (event) => {
      if (previewTile && !previewTile.contains(event.relatedTarget)) hidePreview();
    });
    list.addEventListener("focusin", (event) => {
      if (event.target.matches(":focus-visible")) showPreview(event.target.closest(".article-row"));
    });
    list.addEventListener("focusout", hidePreview);
    window.addEventListener("scroll", () => {
      if (previewTile && previewTile.matches(":focus-visible")) positionPreview();
      else hidePreview();
    }, { passive: true });
    window.addEventListener("resize", () => {
      if (previewTile) positionPreview();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hidePreview();
    });
  }

  function setView(view) {
    const browse = view === "browse";
    hidePreview();
    list.querySelectorAll(".article-row--leaving").forEach((ghost) => ghost.remove());
    list.querySelectorAll(".article-row").forEach((card) => card.getAnimations?.().forEach((animation) => animation.cancel()));
    list.classList.toggle("article-list--browse", browse);
    list.closest(".article-archive").classList.toggle("article-archive--browse", browse);
    if (browse) params.set("view", "browse");
    else params.delete("view");
    const query = params.toString();
    history.replaceState(history.state, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
    viewControls.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.articleView === view));
    });
    chips.forEach((chip) => {
      const url = new URL(chip.href);
      if (browse) url.searchParams.set("view", "browse");
      else url.searchParams.delete("view");
      chip.href = url.href;
    });
    const clear = status && status.querySelector("a");
    if (clear) clear.href = browse ? "articles.html?view=browse" : "articles.html";
  }
  const initialTag = (params.get("tag") || "").trim().toLowerCase();
  const initialTopic = (params.get("topic") || "").trim().toLowerCase();
  const labelByTag = {
    "talent-development": "Talent Development",
    "ai": "AI",
    "higher-education": "Higher Education"
  };

  // Topic groups collect several related tags under one heading, so a reader can
  // filter by subject without knowing the tag vocabulary.
  const TOPIC_GROUPS = {
    education: {
      label: "การศึกษา",
      tags: ["education", "curriculum", "curriculum-design", "teaching", "ai-literacy", "hopeless-learning", "admissions", "graduate-education"]
    },
    university: {
      label: "มหาวิทยาลัย",
      tags: ["higher-education", "university-reform", "ku", "kasetsart-university", "university-council", "future-university", "future-of-university"]
    },
    "talent-development": {
      label: "การพัฒนาคน",
      tags: ["talent-development", "national-capability", "aiep", "future-of-work"]
    },
    "computer-olympiad": {
      label: "คอมพิวเตอร์โอลิมปิก",
      tags: ["computer-olympiad", "posn", "toi-zero"]
    },
    "university-council": {
      label: "สภามหาวิทยาลัย",
      tags: ["university-council", "university-governance", "financial-governance", "faculty-representation"]
    },
    tcas: {
      label: "TCAS",
      tags: ["tcas", "tcas1", "admissions", "portfolio", "quota"]
    }
  };

  const activeTopic = TOPIC_GROUPS[initialTopic] || null;
  const activeLabel = activeTopic ? activeTopic.label : labelByTag[initialTag] || initialTag;

  const hasFilter = Boolean(initialTag || activeTopic);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cards = new Map(Array.from(list.querySelectorAll(".article-row"), (card) => [card.getAttribute("href"), card]));
  const emptyMessage = document.createElement("p");
  emptyMessage.className = "muted-note";
  emptyMessage.textContent = "ไม่พบบทความที่ตรงกับคำค้น";
  let searchIndexReady = false;
  let indexRequest = null;
  let indexFailed = false;
  let inputTimer;

  function normalizeSearch(value) {
    return String(value || "").normalize("NFKC").toLowerCase()
      .replace(/[\u200b\u200c\u200d\ufeff]/g, "").replace(/[-‐‑‒–—]/g, " ").replace(/\s+/g, " ").trim();
  }

  const entries = articles.map((article) => ({
    article,
    tags: (article.tags || []).map((tag) => String(tag).toLowerCase()),
    title: normalizeSearch(article.title),
    keywords: normalizeSearch([article.slug, ...(article.tags || [])].join(" ")),
    description: normalizeSearch([article.summary, article.category, article.image_alt, article.display_date].join(" ")),
    body: ""
  }));

  function loadSearchIndex() {
    if (indexRequest || !list.dataset.searchIndex) return;
    indexRequest = fetch(list.dataset.searchIndex)
      .then((response) => {
        if (!response.ok) throw new Error("Search index unavailable");
        return response.json();
      })
      .then((data) => {
        for (const entry of entries) entry.body = normalizeSearch(data[entry.article.slug]);
        searchIndexReady = true;
      })
      .catch(() => { indexFailed = true; })
      .finally(() => {
        if (search.value.trim()) update(true);
      });
  }

  function score(entry, terms, query) {
    let total = 0;
    for (const term of terms) {
      if (entry.title.includes(term)) total += 10;
      else if (entry.keywords.includes(term)) total += 7;
      else if (entry.description.includes(term)) total += 4;
      else if (entry.body.includes(term)) total += 1;
      else return -1;
    }
    if (entry.title.includes(query)) total += 12;
    if (entry.tags.includes(query)) total += 8;
    return total;
  }

  function cardFor(article) {
    const path = article.archive_path || `articles/${article.slug}.html`;
    if (cards.has(path)) return cards.get(path);
    const link = document.createElement("a");
    link.className = "article-row";
    link.href = path;

    if (article.image_index !== null) {
      const image = document.createElement("img");
      image.src = article.image_index || "assets/convergence.png";
      image.alt = article.image_alt || "";
      image.loading = "lazy";
      image.decoding = "async";
      link.append(image);
    } else {
      link.classList.add("article-row--text");
    }

    const body = document.createElement("div");
    body.className = "article-row__body";
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = [article.category, article.display_date].filter(Boolean).join(" / ");
    const title = document.createElement("h3");
    title.textContent = article.title;
    const summary = document.createElement("p");
    summary.textContent = article.summary || "";
    body.append(meta, title, summary);
    link.append(body);
    cards.set(path, link);
    return link;
  }

  function inViewport(rect) {
    return rect.bottom > 0 && rect.top < document.documentElement.clientHeight;
  }

  function render(items, animate) {
    const next = items.map(cardFor);
    const current = [...list.querySelectorAll(".article-row:not(.article-row--leaving)")];
    if (current.length === next.length && current.every((card, index) => card === next[index]) && (next.length || emptyMessage.isConnected)) return;
    hidePreview();
    const motion = animate && list.classList.contains("article-list--browse") && !reduceMotion.matches && typeof list.animate === "function";
    const before = new Map();
    if (motion) {
      current.forEach((card) => {
        const rect = card.getBoundingClientRect();
        if (inViewport(rect)) before.set(card, rect);
      });
    }
    current.forEach((card) => card.getAnimations?.().forEach((animation) => animation.cancel()));
    list.replaceChildren(...(next.length ? next : [emptyMessage]));
    if (!motion) return;

    const remaining = new Set(next);
    for (const [card, rect] of before) {
      if (remaining.has(card)) continue;
      const ghost = card.cloneNode(true);
      ghost.classList.add("article-row--leaving");
      ghost.removeAttribute("href");
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, {left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`});
      list.append(ghost);
      const exit = ghost.animate([{opacity: 1}, {opacity: 0, transform: "scale(.96)"}], {duration: 170, easing: "ease-out"});
      exit.onfinish = () => ghost.remove();
    }
    next.forEach((card) => {
      const rect = card.getBoundingClientRect();
      if (!inViewport(rect)) return;
      const old = before.get(card);
      const from = old ? {transform: `translate(${old.left - rect.left}px, ${old.top - rect.top}px)`} : {opacity: 0, transform: "translateY(10px) scale(.98)"};
      if (old && old.left === rect.left && old.top === rect.top) return;
      card.animate([from, {opacity: 1, transform: "none"}], {duration: 280, easing: "cubic-bezier(.2,.75,.25,1)"});
    });
  }

  function update(animate = false) {
    const query = normalizeSearch(search.value);
    const terms = query ? query.split(" ") : [];
    const useFilter = hasFilter && (!query || scope?.value === "topic");
    if (query) loadSearchIndex();
    const matches = [];
    for (const entry of entries) {
      if (useFilter && activeTopic && !activeTopic.tags.some((tag) => entry.tags.includes(tag))) continue;
      if (useFilter && initialTag && !entry.tags.includes(initialTag)) continue;
      const relevance = query ? score(entry, terms, query) : 0;
      if (relevance >= 0) matches.push({article: entry.article, relevance});
    }
    if (query) matches.sort((a, b) => b.relevance - a.relevance);
    const items = matches.map((match) => match.article);

    if (status) {
      const label = useFilter ? activeLabel : "ทุกหมวด";
      const pending = query && !searchIndexReady && !indexFailed;
      status.hidden = false;
      status.textContent = `${query ? "พบ " : ""}${items.length} บทความ · ${label}${pending ? " · กำลังค้นเนื้อหาบทความ…" : indexFailed && query ? " · ค้นจากชื่อเรื่องและคำสำคัญ" : ""}`;
      if (hasFilter) {
        const clear = document.createElement("a");
        clear.href = list.classList.contains("article-list--browse") ? "articles.html?view=browse" : "articles.html";
        clear.textContent = "ล้างตัวกรอง";
        status.append(clear);
      }
    }
    markActiveChip(useFilter);
    render(items, animate);
  }

  if (hasFilter && scope) {
    scope.hidden = false;
    scope.options[1].textContent = `เฉพาะ ${activeLabel}`;
    scope.addEventListener("change", () => update(true));
  }

  // Mark the chip that matches the filter currently in the URL.
  function markActiveChip(useFilter = hasFilter) {
    const current = !useFilter ? "" : initialTopic ? `topic=${initialTopic}` : initialTag ? `tag=${initialTag}` : "";
    document.querySelectorAll(".filter-chips a").forEach((chip) => {
      const filter = new URL(chip.href);
      filter.searchParams.delete("view");
      const query = filter.searchParams.toString();
      const isActive = current ? query === current : !query;
      chip.classList.toggle("is-active", isActive);
      if (isActive) chip.setAttribute("aria-current", "true");
      else chip.removeAttribute("aria-current");
    });
  }

  markActiveChip();

  if (viewControls && list) {
    setView(params.get("view") === "browse" ? "browse" : "list");
    viewControls.hidden = false;
    viewControls.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => setView(button.dataset.articleView));
    });
  }

  if (search) {
    search.addEventListener("focus", loadSearchIndex, {once: true});
    const scheduleSearch = () => {
      clearTimeout(inputTimer);
      inputTimer = setTimeout(() => update(true), 130);
    };
    search.addEventListener("input", (event) => {
      if (!event.isComposing) scheduleSearch();
    });
    search.addEventListener("compositionend", scheduleSearch);
  }
  update();
})();
