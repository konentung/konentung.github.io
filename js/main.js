/**
 * hugo-theme-drift - Main JS
 * Handles: theme toggle, typewriter, sidebar, mobile nav, search,
 *          GitHub stats, code copy, table of contents, comments
 */

// 介面文字由 baseof.html 依語系輸出
var UI_STRINGS = JSON.parse(document.getElementById("uiStrings").textContent);

// 將翻譯字串中的 %s 換成實際內容
function formatText(template, value) {
  return template.replace("%s", function () { return value; });
}

// 跳脫要放進 innerHTML 的文字
var HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function (char) { return HTML_ENTITIES[char]; });
}

// 讀取 JSON，HTTP 狀態不是 2xx 時視為失敗
function fetchJson(url) {
  return fetch(url).then(function (res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  });
}

document.addEventListener("DOMContentLoaded", function () {
  initThemeToggle();
  initTypewriter();
  initMobileNav();
  initSearch();
  initGitHub();
  initCodeCopy();
  initTocHighlight();
  initComments();
});

/* ============================================
   THEME TOGGLE (dark/light)
   已儲存的主題由 baseof.html 的 <head> 套用
   ============================================ */
function initThemeToggle() {
  var toggle = document.querySelector(".theme-toggle");
  if (!toggle) return;

  toggle.addEventListener("click", function () {
    var current = document.documentElement.getAttribute("data-theme");
    var next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch (error) { /* 無法儲存時，只在目前頁面生效 */ }
    syncCommentsTheme();
  });
}

/* ============================================
   TYPEWRITER EFFECT (with proper cursor tracking)
   先保留完整文字的高度再逐字顯示，避免換行時推動下方內容
   ============================================ */
function initTypewriter() {
  var elements = document.querySelectorAll(".typewriter");
  var isReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  elements.forEach(function (el) {
    var text = el.getAttribute("data-text") || el.textContent;
    var container = el.parentElement;
    var index = 0;

    // 以完整文字量出需要的高度，再還原成目前進度
    function reserveHeight() {
      container.style.minHeight = "";
      el.textContent = text;
      if (index >= text.length) return;
      container.style.minHeight = container.getBoundingClientRect().height + "px";
      el.textContent = text.slice(0, index);
    }

    function type() {
      if (index >= text.length) return;
      index++;
      el.textContent = text.slice(0, index);
      setTimeout(type, 45 + Math.random() * 35);
    }

    if (isReducedMotion) index = text.length;
    reserveHeight();
    el.style.visibility = "";
    if (isReducedMotion) return;

    window.addEventListener("resize", reserveHeight);
    // 字型載入後字寬會改變
    if (document.fonts) document.fonts.ready.then(reserveHeight);
    setTimeout(type, 600);
  });
}

/* ============================================
   MOBILE NAV & SIDEBAR
   ============================================ */

// 開關手機側欄，並同步遮罩與按鈕狀態
function setMobileNavOpen(isOpen) {
  var sidebar = document.getElementById("sidebar");
  var overlay = document.querySelector(".sidebar-overlay");
  var menuBtn = document.querySelector(".mobile-menu-btn");
  if (!sidebar || !overlay || !menuBtn) return;

  sidebar.classList.toggle("open", isOpen);
  overlay.classList.toggle("active", isOpen);
  menuBtn.classList.toggle("active", isOpen);
  menuBtn.setAttribute("aria-expanded", String(isOpen));
}

function initMobileNav() {
  var sidebar = document.getElementById("sidebar");
  var overlay = document.querySelector(".sidebar-overlay");
  var menuBtn = document.querySelector(".mobile-menu-btn");
  if (!sidebar || !overlay || !menuBtn) return;

  function closeSidebar() {
    setMobileNavOpen(false);
  }

  menuBtn.addEventListener("click", function () {
    setMobileNavOpen(!sidebar.classList.contains("open"));
  });
  overlay.addEventListener("click", closeSidebar);

  sidebar.querySelectorAll("a.nav-item").forEach(function (item) {
    item.addEventListener("click", closeSidebar);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && sidebar.classList.contains("open")) {
      closeSidebar();
      menuBtn.focus();
    }
  });
}

/* ============================================
   SEARCH
   客戶端全文搜尋，讀取 Hugo JSON index
   ============================================ */
function initSearch() {
  var overlay = document.getElementById("searchOverlay");
  var input = document.getElementById("searchInput");
  var resultsContainer = document.getElementById("searchResults");
  var trigger = document.querySelector(".search-trigger");

  if (!overlay || !input) return;

  var defaultHtml = resultsContainer.innerHTML;
  var searchIndex = null;
  var isIndexLoading = false;
  var activeIndex = -1;

  // Section icon map
  var sectionIcons = {
    posts: "P",
    projects: "PJ",
    notes: "N",
    about: "A"
  };

  function openSearch() {
    setMobileNavOpen(false);
    overlay.classList.add("active");
    input.value = "";
    focusInput();
    activeIndex = -1;
    showDefault();
    loadIndex();
  }

  // 淡入動畫的第一格輸入框仍是隱藏狀態、無法取得焦點，因此逐格重試
  function focusInput() {
    if (!overlay.classList.contains("active")) return;
    input.focus();
    if (document.activeElement !== input) requestAnimationFrame(focusInput);
  }

  function closeSearch() {
    overlay.classList.remove("active");
    input.blur();
  }

  function showDefault() {
    resultsContainer.innerHTML = defaultHtml;
  }

  // 載入搜尋索引；失敗時保留預設提示，下次開啟搜尋再重試
  function loadIndex() {
    if (searchIndex || isIndexLoading) return;
    isIndexLoading = true;

    fetchJson(overlay.getAttribute("data-index-url"))
      .then(function (data) {
        if (!Array.isArray(data)) throw new Error("Invalid search index");
        searchIndex = data;
        // 補上載入期間已輸入的查詢
        doSearch(input.value.trim());
      })
      .catch(function (error) { console.warn("Search index unavailable:", error); })
      .then(function () { isIndexLoading = false; });
  }

  // 跳脫文字並標示符合的片段
  function highlight(text, query) {
    var escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // split 搭配擷取群組時，奇數索引就是符合的片段
    return String(text || "").split(new RegExp("(" + escapedQuery + ")", "gi")).map(function (part, i) {
      return i % 2 === 1 ? "<mark>" + escapeHtml(part) + "</mark>" : escapeHtml(part);
    }).join("");
  }

  // Perform search
  function doSearch(query) {
    if (!query || (!searchIndex && query.length >= 2)) {
      showDefault();
      return;
    }
    if (query.length < 2) {
      resultsContainer.innerHTML =
        '<div class="search-empty"><p class="search-empty-text">' + UI_STRINGS.searchKeepTyping + "</p></div>";
      return;
    }

    var q = query.toLowerCase();
    var results = [];

    searchIndex.forEach(function (item) {
      var score = 0;
      var titleLower = (item.title || "").toLowerCase();
      var contentLower = (item.content || "").toLowerCase();
      var summaryLower = (item.summary || "").toLowerCase();
      var tagsStr = (item.tags || []).join(" ").toLowerCase();

      // Title match (highest weight)
      if (titleLower.indexOf(q) !== -1) {
        score += 10;
        if (titleLower.startsWith(q)) score += 5;
      }

      // Tags match
      if (tagsStr.indexOf(q) !== -1) score += 6;

      // Summary match
      if (summaryLower.indexOf(q) !== -1) score += 4;

      // Content match
      if (contentLower.indexOf(q) !== -1) score += 2;

      if (score > 0) {
        results.push({ item: item, score: score });
      }
    });

    // Sort by score
    results.sort(function (a, b) { return b.score - a.score; });

    if (results.length === 0) {
      resultsContainer.innerHTML =
        '<div class="search-no-results">' +
        formatText(UI_STRINGS.searchNoResults, escapeHtml(query)) + "</div>";
      return;
    }

    var html = "";
    results.slice(0, 10).forEach(function (r, i) {
      var item = r.item;
      var icon = sectionIcons[item.section] || (item.section || "").charAt(0).toUpperCase();
      var snippet = item.summary || item.content || "";
      if (snippet.length > 150) snippet = snippet.substring(0, 150) + "...";

      html +=
        '<a href="' + escapeHtml(item.permalink) + '" class="search-result' + (i === 0 ? " active" : "") + '" data-index="' + i + '">' +
        '<div class="search-result-icon">' + escapeHtml(icon) + "</div>" +
        '<div class="search-result-body">' +
        '<div class="search-result-title">' + highlight(item.title, query) + "</div>" +
        '<div class="search-result-snippet">' + highlight(snippet, query) + "</div>" +
        '<div class="search-result-meta">' +
        '<span>' + escapeHtml(UI_STRINGS.sections[item.section] || item.section || "page") + "</span>" +
        '<span class="meta-dot"></span>' +
        '<span>' + (item.date || "") + "</span>" +
        "</div>" +
        "</div>" +
        "</a>";
    });

    html +=
      '<div class="search-footer">' +
      "<span>" + formatText(UI_STRINGS.searchResults, results.length) + "</span>" +
      "<span><kbd>&uarr;</kbd><kbd>&darr;</kbd> " + UI_STRINGS.searchNavigate +
      " <kbd>Enter</kbd> " + UI_STRINGS.searchOpen + "</span>" +
      "</div>";

    resultsContainer.innerHTML = html;
    activeIndex = 0;
  }

  // Keyboard navigation within results
  function navigateResults(direction) {
    var items = resultsContainer.querySelectorAll(".search-result");
    if (items.length === 0) return;

    items.forEach(function (el) { el.classList.remove("active"); });

    activeIndex += direction;
    if (activeIndex < 0) activeIndex = items.length - 1;
    if (activeIndex >= items.length) activeIndex = 0;

    items[activeIndex].classList.add("active");
    items[activeIndex].scrollIntoView({ block: "nearest" });
  }

  function selectResult() {
    var items = resultsContainer.querySelectorAll(".search-result");
    if (items.length > 0 && activeIndex >= 0 && activeIndex < items.length) {
      window.location.href = items[activeIndex].getAttribute("href");
    }
  }

  // Event: sidebar search button
  if (trigger) {
    trigger.addEventListener("click", function (e) {
      e.preventDefault();
      openSearch();
    });
  }

  // Event: input
  var debounceTimer;
  input.addEventListener("input", function () {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      doSearch(input.value.trim());
    }, 150);
  });

  // Event: keyboard
  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      navigateResults(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      navigateResults(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      selectResult();
    }
  });

  // Event: close
  overlay.addEventListener("click", function (e) {
    if (e.target === overlay) closeSearch();
  });

  // Event: global keyboard shortcuts
  document.addEventListener("keydown", function (e) {
    // ESC to close
    if (e.key === "Escape" && overlay.classList.contains("active")) {
      closeSearch();
      return;
    }

    // "/" to open (when not typing in an input)
    if (e.key === "/" && !overlay.classList.contains("active")) {
      var tag = document.activeElement.tagName.toLowerCase();
      if (tag !== "input" && tag !== "textarea" && !document.activeElement.isContentEditable) {
        e.preventDefault();
        openSearch();
      }
    }

    // Cmd/Ctrl + K to open
    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      e.preventDefault();
      if (overlay.classList.contains("active")) {
        closeSearch();
      } else {
        openSearch();
      }
    }
  });
}

/* ============================================
   GITHUB API INTEGRATION
   抓取 repo 數據，顯示 stats + 語言分佈圖
   ============================================ */

// GitHub 語言配色表
var LANG_COLORS = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5",
  Go: "#00ADD8", Rust: "#dea584", Java: "#b07219", "C++": "#f34b7d",
  C: "#555555", "C#": "#178600", Ruby: "#701516", PHP: "#4F5D95",
  Swift: "#F05138", Kotlin: "#A97BFF", Dart: "#00B4AB",
  HTML: "#e34c26", CSS: "#563d7c", SCSS: "#c6538c",
  Shell: "#89e051", Vue: "#41b883", Svelte: "#ff3e00",
  Dockerfile: "#384d54", Makefile: "#427819", Lua: "#000080"
};

function initGitHub() {
  // Single page: full panel
  var panel = document.querySelector(".gh-panel[data-repo]");
  if (panel) {
    var repo = panel.getAttribute("data-repo");
    // 兩個請求各自處理，其中一個失敗時仍顯示另一個的資料
    fetchRepoData(repo)
      .then(function (data) { fillPanel(panel, data); })
      .catch(function () { hideElements(panel, ".gh-stats, .gh-meta-row"); });
    fetchLanguages(repo)
      .then(function (langs) { fillLanguageBar(panel, langs); })
      .catch(function () { hideElements(panel, ".gh-languages"); });
  }

  // List page: card mini stats
  document.querySelectorAll("a.card[data-repo]").forEach(function (card) {
    fetchRepoData(card.getAttribute("data-repo"))
      .then(function (data) { fillCardStats(card, data); })
      .catch(function () { hideElements(card, "[data-gh-card='stats']"); });
  });
}

function hideElements(container, selector) {
  container.querySelectorAll(selector).forEach(function (el) { el.hidden = true; });
}

function fetchRepoData(repo) {
  return fetchJson("https://api.github.com/repos/" + repo).then(function (data) {
    if (!data || typeof data.stargazers_count !== "number") throw new Error("Invalid repository data");
    return data;
  });
}

// 回傳 { 語言: 位元組數 }，沒有任何語言時視為失敗
function fetchLanguages(repo) {
  return fetchJson("https://api.github.com/repos/" + repo + "/languages").then(function (langs) {
    var sizes = Object.values(langs || {});
    var isValid = sizes.length > 0 && sizes.every(function (size) { return typeof size === "number" && size > 0; });
    if (!isValid) throw new Error("Invalid language data");
    return langs;
  });
}

function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1) + "k";
  return String(n);
}

function formatSize(kb) {
  if (kb >= 1024) return (kb / 1024).toFixed(1) + " MB";
  return kb + " KB";
}

function timeAgo(dateStr) {
  var diff = Date.now() - new Date(dateStr).getTime();
  var days = Math.floor(diff / 86400000);
  var formatter = new Intl.RelativeTimeFormat(document.documentElement.lang, { numeric: "auto" });
  if (days < 30) return formatter.format(-days, "day");
  if (days < 365) return formatter.format(-Math.floor(days / 30), "month");
  return formatter.format(-Math.floor(days / 365), "year");
}

function fillPanel(panel, data) {
  var set = function (attr, val) {
    var el = panel.querySelector("[data-gh='" + attr + "']");
    if (el) el.textContent = val;
  };

  set("stars", formatNum(data.stargazers_count || 0));
  set("forks", formatNum(data.forks_count || 0));
  set("issues", formatNum(data.open_issues_count || 0));
  set("watchers", formatNum(data.subscribers_count || 0));
  set("license", data.license ? data.license.spdx_id : "");
  set("updated", data.pushed_at ? formatText(UI_STRINGS.githubUpdated, timeAgo(data.pushed_at)) : "");
  set("size", data.size ? formatSize(data.size) : "");

  if (!data.license && !data.pushed_at && !data.size) hideElements(panel, ".gh-meta-row");
}

function fillLanguageBar(panel, langs) {
  var bar = panel.querySelector("[data-gh='langbar']");
  var legend = panel.querySelector("[data-gh='langlegend']");
  if (!bar || !legend) return;

  var total = Object.values(langs).reduce(function (a, b) { return a + b; }, 0);

  var barHtml = "";
  var legendHtml = "";

  Object.keys(langs).forEach(function (lang) {
    var pct = ((langs[lang] / total) * 100).toFixed(1);
    var color = LANG_COLORS[lang] || "#8b949e";

    barHtml += '<div class="gh-lang-segment" style="width:' + pct + '%;background:' + color + '"></div>';
    legendHtml +=
      '<span class="gh-lang-item">' +
      '<span class="gh-lang-dot" style="background:' + color + '"></span>' +
      escapeHtml(lang) +
      ' <span class="gh-lang-pct">' + pct + '%</span>' +
      "</span>";
  });

  bar.innerHTML = barHtml;
  legend.innerHTML = legendHtml;
}

function fillCardStats(card, data) {
  var set = function (attr, val) {
    var el = card.querySelector("[data-gh-card='" + attr + "']");
    if (el) el.textContent = val;
  };

  set("stars-val", formatNum(data.stargazers_count));
  set("forks-val", formatNum(data.forks_count || 0));

  if (!data.language) {
    hideElements(card, "[data-gh-card='lang']");
    return;
  }
  set("lang-val", data.language);
  var langDot = card.querySelector(".gh-card-lang-dot");
  if (langDot) langDot.style.background = LANG_COLORS[data.language] || "#8b949e";
}

/* ============================================
   CODE COPY BUTTON
   ============================================ */
function initCodeCopy() {
  var copyIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  var checkIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

  document.querySelectorAll(".post-content pre, .note-content pre").forEach(function (pre) {
    var btn = document.createElement("button");
    btn.className = "code-copy-btn";
    btn.setAttribute("aria-label", UI_STRINGS.copyCode);
    btn.innerHTML = copyIcon;
    pre.appendChild(btn);

    btn.addEventListener("click", function () {
      var code = pre.querySelector("code");
      var text = code ? code.textContent : pre.textContent;

      navigator.clipboard.writeText(text).then(function () {
        btn.innerHTML = checkIcon;
        btn.classList.add("copied");
        setTimeout(function () {
          btn.innerHTML = copyIcon;
          btn.classList.remove("copied");
        }, 2000);
      });
    });
  });
}

/* ============================================
   TABLE OF CONTENTS HIGHLIGHT
   捲動時標示目前閱讀的段落
   ============================================ */
function initTocHighlight() {
  var nav = document.querySelector(".toc-nav");
  if (!nav) return;

  var sections = [];
  nav.querySelectorAll("a").forEach(function (link) {
    var heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (heading) sections.push({ link: link, heading: heading });
  });
  if (sections.length === 0) return;

  var activeLink = null;
  var isTicking = false;

  function update() {
    isTicking = false;
    var current = null;
    var isAtBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;

    if (isAtBottom && window.scrollY > 0) {
      current = sections[sections.length - 1].link;
    } else {
      sections.forEach(function (section) {
        if (section.heading.getBoundingClientRect().top <= 120) current = section.link;
      });
    }
    if (current === activeLink) return;

    if (activeLink) activeLink.classList.remove("active");
    if (current) {
      current.classList.add("active");
      // 目錄過長時，讓目前項目保持在可視範圍
      nav.scrollTop += current.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientHeight / 2;
    }
    activeLink = current;
  }

  window.addEventListener("scroll", function () {
    if (isTicking) return;
    isTicking = true;
    requestAnimationFrame(update);
  }, { passive: true });
  update();
}

/* ============================================
   COMMENTS (Utterances)
   依目前深淺色載入，切換主題時同步
   ============================================ */
var UTTERANCES_ORIGIN = "https://utteranc.es";

function getCommentsTheme() {
  return document.documentElement.getAttribute("data-theme") === "light" ? "github-light" : "github-dark";
}

function initComments() {
  var section = document.querySelector(".post-comments[data-utterances-repo]");
  if (!section) return;

  var script = document.createElement("script");
  script.src = UTTERANCES_ORIGIN + "/client.js";
  script.async = true;
  script.crossOrigin = "anonymous";
  script.setAttribute("repo", section.getAttribute("data-utterances-repo"));
  script.setAttribute("issue-term", "pathname");
  script.setAttribute("theme", getCommentsTheme());
  section.appendChild(script);
}

function syncCommentsTheme() {
  var frame = document.querySelector(".utterances-frame");
  if (!frame) return;
  frame.contentWindow.postMessage({ type: "set-theme", theme: getCommentsTheme() }, UTTERANCES_ORIGIN);
}
