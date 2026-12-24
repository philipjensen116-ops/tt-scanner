// ==UserScript==
// @name         TT-scanner: Danske Spil-odds
// @namespace    tt-scanner
// @version      1.2.0
// @description  Læser kampvinder-odds på Danske Spils bordtennisside (uden login) og giver dem til TT-scanneren.
// @match        https://danskespil.dk/oddset*
// @match        https://www.sofascore.com/*
// @exclude      https://www.sofascore.com/robots.txt
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/philipjensen116-ops/tt-scanner/main/tt-danskespil.user.js
// @downloadURL  https://raw.githubusercontent.com/philipjensen116-ops/tt-scanner/main/tt-danskespil.user.js
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// ==/UserScript==
// Når scanneren har et spil i Liga Pro eller TT Elite, åbnes den almindelige bordtennisside i en baggrundsfane, læses
// og lukkes igen. Læser kun det, siden selv viser. Klikker ikke, kalder ikke Danske Spils interne adresser og spiller
// aldrig. Er der logget ind i browseren, læses der ikke.
(function () {
  var LIGA = { "tjekkiet-liga-pro": "LP", "tt-elite-series": "TE" };

  // På Sofascore: læg de seneste odds, hvor scanneren kan læse dem
  if (location.hostname === "www.sofascore.com") {
    var fane = null,
      luk = function () {
        try {
          if (fane && !fane.closed) fane.close();
        } catch (e) {}
        fane = null;
      },
      flyt = function () {
        try {
          var v = GM_getValue("odds", null);
          if (v) localStorage.setItem("ttDS", JSON.stringify(v));
        } catch (e) {}
      };
    flyt();
    GM_addValueChangeListener("odds", function () {
      flyt();
      luk();
      document.dispatchEvent(new Event("ttDSklar"));
    });
    // Scanneren beder om friske odds. Kun den fane, scriptet selv har åbnet, bliver lukket igen
    document.addEventListener("ttDShent", function () {
      if (fane && !fane.closed) return;
      fane = GM_openInTab("https://danskespil.dk/oddset/sport/820/bordtennis/matches", { active: false });
      setTimeout(luk, 25e3);
    });
    document.documentElement.dataset.ttds = "1"; // så scanneren ved, at der er nogen at spørge
    return;
  }

  function tekster(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
      ud = [],
      n;
    while ((n = w.nextNode())) {
      var t = n.nodeValue.trim();
      if (t && !/^(STYLE|SCRIPT)$/.test(n.parentNode.nodeName)) ud.push(t);
    }
    return ud;
  }
  function kampId(a) {
    return (/\/event\/(\d+)\//.exec(a.getAttribute("href")) || [])[1];
  }
  // "1t 48m", "18m", "3m 10s" til sekunder
  function sek(s) {
    var m = /^(?:(\d+)\s*t)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/.exec(s.trim());
    return m && (m[1] || m[2] || m[3]) ? 3600 * (m[1] || 0) + 60 * (m[2] || 0) + +(m[3] || 0) : null;
  }
  function laes() {
    var set = {},
      ud = [];
    document.querySelectorAll('a[href*="/sports/event/"]').forEach(function (a) {
      var id = kampId(a),
        liga = Object.keys(LIGA).find(function (l) {
          return a.getAttribute("href").indexOf("/" + l + "/") > 0;
        });
      if (!id || !liga || set[id]) return;
      // rækken er det største element, der kun rummer denne ene kamp
      var r = a,
        raekke = null;
      while ((r = r.parentElement)) {
        var fremmed = [].some.call(r.querySelectorAll('a[href*="/event/"]'), function (x) {
          return kampId(x) !== id;
        });
        if (fremmed) break;
        raekke = r;
      }
      if (!raekke) return;
      var t = tekster(raekke),
        k = t.indexOf("Kampvinder");
      if (k < 2) return;
      var efter = t.slice(k + 1),
        od = [];
      efter.forEach(function (x, i) {
        if (/^\d+,\d\d$/.test(x) && od.length < 2) od.push(i);
      });
      if (od.length < 2) return; // lukket marked
      var om = sek(efter.slice(od[1] + 1).join(" "));
      if (om == null) return;
      set[id] = 1;
      ud.push({
        l: LIGA[liga],
        h: t[k - 2],
        a: t[k - 1],
        o: od.map(function (i) {
          return +efter[i].replace(",", ".");
        }),
        t: Math.round(Date.now() / 1e3) + om,
        u: new URL(a.getAttribute("href"), location.origin).pathname,
      });
    });
    return ud;
  }
  function loggetInd() {
    return ![].some.call(document.querySelectorAll("a,button,div,span"), function (b) {
      return !b.children.length && /^log ind$/i.test((b.textContent || "").trim()) && b.offsetParent !== null;
    });
  }
  // Står siden stille, må gamle odds ikke ligne nye: "at" er sidste gang, siden selv ændrede sig
  var foer = "",
    aendret = Date.now();
  function runde() {
    if (!/^\/oddset\/sport\/820\b/.test(location.pathname)) return;
    if (loggetInd()) return GM_setValue("odds", { at: 0, kampe: [] });
    var nu = document.body.textContent;
    if (nu !== foer) {
      foer = nu;
      aendret = Date.now();
    }
    var kampe = laes();
    if (kampe.length) GM_setValue("odds", { at: aendret, kampe: kampe });
    if (Date.now() - aendret > 6e5) location.reload();
  }
  // Lige efter indlæsning: læs, så snart rækkerne er der og antallet er det samme to gange i træk
  var forsoeg = 0,
    antal = 0;
  (function hurtig() {
    var n = /^\/oddset\/sport\/820\b/.test(location.pathname) ? laes().length : 0;
    if ((n && n === antal) || ++forsoeg >= 15) return runde();
    antal = n;
    setTimeout(hurtig, 1e3);
  })();
  setInterval(runde, 3e4);
})();
