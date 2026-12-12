// Language switch for the legal pages: ?lang=zh|en, then the saved choice, then the browser language.
(function () {
  var root = document.documentElement;
  function pick() {
    var q = new URLSearchParams(location.search).get("lang");
    if (q === "zh" || q === "en") return q;
    try {
      var saved = localStorage.getItem("horden-legal-lang");
      if (saved === "zh" || saved === "en") return saved;
    } catch (e) {}
    return /^zh/i.test(navigator.language || "") ? "zh" : "en";
  }
  function apply(lang, save) {
    root.setAttribute("data-lang", lang);
    root.lang = lang === "zh" ? "zh-Hant" : "en";
    document.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-lang") === lang));
    });
    document.querySelectorAll(".tabs a").forEach(function (a) {
      var url = new URL(a.getAttribute("href"), location.href);
      url.searchParams.set("lang", lang);
      a.setAttribute("href", url.pathname.split("/").pop() + url.search);
    });
    if (save) {
      try {
        localStorage.setItem("horden-legal-lang", lang);
      } catch (e) {}
    }
  }
  document.querySelectorAll("[data-set-lang]").forEach(function (b) {
    b.addEventListener("click", function () {
      apply(b.getAttribute("data-set-lang"), true);
    });
  });
  apply(pick(), false);
})();
