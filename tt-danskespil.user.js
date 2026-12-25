// ==UserScript==
// @name         TT-scanner: Danske Spil-odds
// @namespace    tt-scanner
// @version      1.5.0
// @description  Læser kampvinder-odds på Danske Spils bordtennisside (uden login) odds på bet365s og Merkur Bets' bordtennislister (uden login) og kampprogrammet på Liga Pros side og giver dem til TT-scanneren.
// @match        https://danskespil.dk/oddset*
// @match        https://www.bet365.dk/*
// @match        https://sports2.merkurbets.dk/da/tournament-location/bordtennis/*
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
// @grant        GM_xmlhttpRequest
// @connect      tt.league-pro.com
// ==/UserScript==
// Når scanneren har et spil i Liga Pro eller TT Elite, åbnes den almindelige bordtennisside i en baggrundsfane, læses
// og lukkes igen. Læser kun det, siden selv viser. Klikker ikke, kalder ikke Danske Spils interne adresser og spiller
// aldrig. Er der logget ind i browseren, læses der ikke.
// Når scanneren har et spil i Liga Pro, hentes turneringens almindelige side hos tt.league-pro.com, som viser, hvem der
// faktisk spiller. Sofascore beholder nogle gange navnet på en spiller, der er skiftet ud.
// bet365: et svar i deres chat 25/12 2026 tillader at scanne odds til personligt brug på egen konto. Listen læses kun i den
// fane, scriptet selv har åbnet til et nyt spil, og aldrig, når der er logget ind. Dine egne bet365-faner røres ikke.
// Merkur Bets: vilkårene (16.2) tillader privat brug og forbyder ikke aflæsning. Læses på samme måde, én side pr. land.
(function () {
  var MBSIDE = { cze: "cze/53", pol: "pol/178", int: "int/240" };
  var B3SIDE = "#/AC/B92/C1/D50/E2/F163/"; // bordtennis, fuld liste
  var LIGA = { "tjekkiet-liga-pro": "LP", "tt-elite-series": "TE" };

  // ---------- Liga Pros egen side ----------
  function lpSide(sti) {
    return new Promise(function (ok, nej) {
      GM_xmlhttpRequest({
        method: "GET",
        url: "https://tt.league-pro.com/en/tournaments" + sti,
        anonymous: true,
        timeout: 1e4,
        onload: function (r) {
          try {
            ok(udpak(r.responseText));
          } catch (e) {
            nej(e);
          }
        },
        onerror: nej,
        ontimeout: nej,
      });
    });
  }
  // Siden har sine data liggende som JSON, hvor hvert tal peger på en plads i listen
  function udpak(html) {
    var V = JSON.parse(new DOMParser().parseFromString(html, "text/html").getElementById("__NUXT_DATA__").textContent),
      hent = function (i, dybde) {
        var v = V[i];
        if (i < 0 || dybde > 14 || v == null || typeof v !== "object") return i < 0 ? null : v;
        if (Array.isArray(v)) {
          if (typeof v[0] === "string") return v[0] === "Date" ? v[1] : v.length > 1 ? hent(v[1], dybde + 1) : null;
          return v.map(function (x) {
            return hent(x, dybde + 1);
          });
        }
        var o = {};
        Object.keys(v).forEach(function (k) {
          o[k] = hent(v[k], dybde + 1);
        });
        return o;
      };
    return hent(0, 0).data;
  }
  function lpNavn(p) {
    return p ? ((p.first_name_en || "") + " " + (p.surname_en || "")).trim() : "";
  }
  function ord(n) {
    return n
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^a-z]+/);
  }
  function dag(ms) {
    return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
  }
  var lister = {}; // dag -> { at, L: [{ id, t, navne }] }, dagens turneringer. Holder i 3 timer
  function lpListe(d) {
    if (lister[d] && Date.now() - lister[d].at < 108e5) return Promise.resolve(lister[d].L);
    var L = [],
      side = function (nr) {
        return lpSide("?date_from=" + d + "&date_to=" + dag(Date.parse(d + "T12:00:00Z") + 864e5) + "&page=" + nr).then(function (x) {
          var T = x["tournaments-page-data"].tournaments;
          T.items.forEach(function (t) {
            var navne = [];
            (t.sides || []).forEach(function (q) {
              navne = navne.concat(ord(lpNavn(q.player)));
            });
            L.push({ id: t.id, t: Date.parse(t.start_at) / 1e3, navne: navne });
          });
          if (T.items.length && nr < 6 && T.pagination.offset + T.items.length < T.pagination.total_items) return side(nr + 1);
          lister[d] = { at: Date.now(), L: L };
          return L;
        });
      };
    return side(1);
  }
  // Kun de turneringer, der er i gang på kampens tid og har en af de to spillere
  function lpHent(sp) {
    var dage = {};
    sp.forEach(function (x) {
      dage[dag(x.t * 1e3)] = dage[dag((x.t - 21600) * 1e3)] = 1;
    });
    return Object.keys(dage)
      .reduce(function (foer, d) {
        return foer.then(function (L) {
          return lpListe(d).then(function (ny) {
            return L.concat(ny);
          });
        });
      }, Promise.resolve([]))
      .then(function (L) {
        var ids = {};
        L.forEach(function (t) {
          sp.forEach(function (x) {
            if (t.t > x.t + 1200 || t.t < x.t - 25200) return;
            var med = x.n.some(function (n) {
              var langt = ord(n).sort(function (a, b) {
                return b.length - a.length;
              })[0];
              return langt && t.navne.indexOf(langt) >= 0;
            });
            if (med) ids[t.id] = 1;
          });
        });
        return Promise.all(
          Object.keys(ids)
            .slice(0, 8)
            .map(function (id) {
              return lpSide("/" + id);
            }),
        );
      })
      .then(function (S) {
        var ud = [];
        S.forEach(function (x) {
          var w = x["tournament-page"].pageData.widgets,
            hvem = {};
          w.sides.forEach(function (q) {
            hvem[q.id] = q.player;
          });
          w.matches.forEach(function (m) {
            var h = hvem[m.side_one_id],
              a = hvem[m.side_two_id];
            if (h && a) ud.push({ t: Math.round(Date.parse(m.start_game) / 1e3), st: m.status, h: lpNavn(h), a: lpNavn(a), hi: h.id, ai: a.id });
          });
        });
        return ud;
      });
  }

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
    var b3fane = null,
      b3luk = function () {
        try {
          if (b3fane && !b3fane.closed) b3fane.close();
        } catch (e) {}
        b3fane = null;
      };
    GM_addValueChangeListener("b3", function () {
      try {
        localStorage.setItem("ttB3", JSON.stringify(GM_getValue("b3", null)));
      } catch (e) {}
      b3luk();
      document.dispatchEvent(new Event("ttB3klar"));
    });
    document.addEventListener("ttB3hent", function () {
      if (b3fane && !b3fane.closed) return;
      GM_setValue("b3vil", Date.now());
      b3fane = GM_openInTab("https://www.bet365.dk/" + B3SIDE, { active: false });
      setTimeout(b3luk, 25e3);
    });
    document.documentElement.dataset.ttb3 = "1";
    Object.keys(MBSIDE).forEach(function (land) {
      var mbfane = null,
        mbluk = function () {
          try {
            if (mbfane && !mbfane.closed) mbfane.close();
          } catch (e) {}
          mbfane = null;
        };
      GM_addValueChangeListener("mb_" + land, function () {
        try {
          localStorage.setItem("ttMB" + land, JSON.stringify(GM_getValue("mb_" + land, null)));
        } catch (e) {}
        mbluk();
        document.dispatchEvent(new Event("ttMBklar" + land));
      });
      document.addEventListener("ttMBhent" + land, function () {
        if (mbfane && !mbfane.closed) return;
        GM_setValue("mbvil_" + land, Date.now());
        mbfane = GM_openInTab("https://sports2.merkurbets.dk/da/tournament-location/bordtennis/63/" + MBSIDE[land] + "/alle/0", { active: false });
        setTimeout(mbluk, 25e3);
      });
    });
    document.documentElement.dataset.ttmb = "1";
    // Scanneren skriver kampene i ttLPsp: [{ t, n: [navne] }]. Svaret er ttLP: { at, kampe: [{ t, st, h, a, hi, ai }] }
    document.addEventListener("ttLPhent", function () {
      var sp = [];
      try {
        sp = JSON.parse(localStorage.getItem("ttLPsp") || "[]");
      } catch (e) {}
      lpHent(sp)
        .then(function (kampe) {
          localStorage.setItem("ttLP", JSON.stringify({ at: Date.now(), kampe: kampe }));
        })
        .catch(function () {})
        .then(function () {
          document.dispatchEvent(new Event("ttLPklar"));
        });
    });
    document.documentElement.dataset.ttlp = "1";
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
  // ---------- bet365 ----------
  // Rækkefølgen i teksten: "TT Cup - Vinder kampen", "Fre 25 dec", så navn, navn, odds, odds, 08:55 for hver kamp.
  // Kampe i gang og lukkede markeder har ikke den form og springes over
  var B3LIGA = { "TT Cup": "TC", "Setka Cup": "SE", "Tjekkiet - Liga Pro": "LP", "TT Elite Series": "TE" },
    MD = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  function b3Laes(T, nu) {
    var liga = "",
      dag = null,
      ud = [],
      tal = /^\d+\.\d\d$/;
    T.forEach(function (x, i) {
      var m = /^(.+) - Vinder kampen$/.exec(x);
      if (m) {
        liga = B3LIGA[m[1]] || "";
        dag = null;
      }
      m = /^(?:man|tir|ons|tor|fre|lør|søn)\S* (\d+)\.? (\p{L}{3})/iu.exec(x);
      if (m && MD.indexOf(m[2].toLowerCase()) >= 0) {
        dag = [new Date(nu).getFullYear(), MD.indexOf(m[2].toLowerCase()), +m[1]];
        if (new Date(dag[0], dag[1], dag[2]) < nu - 2592e6) dag[0]++; // januar, set i december
      }
      var kl = /^(\d\d):(\d\d)$/.exec(T[i + 2] || "");
      if (!liga || !dag || !kl || !tal.test(x) || !tal.test(T[i + 1]) || !/\p{L}/u.test(T[i - 1] || "") || !/\p{L}/u.test(T[i - 2] || "")) return;
      var t = new Date(dag[0], dag[1], dag[2], +kl[1], +kl[2]).getTime();
      if (t > nu - 6e5 && t < nu + 144e5) ud.push({ l: liga, h: T[i - 2], a: T[i - 1], o: [+x, +T[i + 1]], t: t / 1e3 });
    });
    return ud;
  }
  // Merkur: "Pro League", "Begivenhed", så navn, navn, 25/12, 01:30, +, 13, 1, 1.45, 2, 2.31 for hver kommende kamp
  function mbLiga(x) {
    return /^Pro League/.test(x)
      ? "LP"
      : /^TT Cup/.test(x)
        ? "TC"
        : /^Setka Cup(?!.*(Women|Kvinder|Ladies))/i.test(x)
          ? "SE"
          : /^TT Elite/.test(x)
            ? "TE"
            : "";
  }
  function mbLaes(T, nu) {
    var liga = "",
      ud = [];
    T.forEach(function (x, i) {
      if (T[i + 1] === "Begivenhed") liga = mbLiga(x);
      var d = /^(\d\d)\/(\d\d)$/.exec(x),
        kl = /^(\d\d):(\d\d)$/.exec(T[i + 1] || "");
      if (!liga || !d || !kl) return;
      var j = T[i + 2] === "+" ? i + 4 : i + 2,
        tal = /^\d+\.\d\d$/;
      if (T[j] !== "1" || !tal.test(T[j + 1]) || T[j + 2] !== "2" || !tal.test(T[j + 3])) return; // lukket marked
      var aar = new Date(nu).getFullYear();
      if (new Date(aar, d[2] - 1, +d[1]) < nu - 2592e6) aar++;
      var t = new Date(aar, d[2] - 1, +d[1], +kl[1], +kl[2]).getTime();
      if (t > nu - 6e5 && t < nu + 144e5) ud.push({ l: liga, h: T[i - 2], a: T[i - 1], o: [+T[j + 1], +T[j + 3]], t: t / 1e3 });
    });
    return ud;
  }
  // Læser den fane, scriptet selv har åbnet, så snart antallet af odds er det samme to gange i træk
  function engang(navn, vil, laesListe) {
    if (Date.now() - GM_getValue(vil, 0) > 3e4) return;
    GM_setValue(vil, 0);
    var nr = 0,
      foer = 0;
    (function proev() {
      var T = tekster(document.body),
        antal = T.filter(function (x) {
          return /^\d+\.\d\d$/.test(x);
        }).length;
      if (antal && antal === foer) {
        var ude = T.indexOf("Log ind") >= 0;
        return GM_setValue(navn, { at: Date.now(), inde: ude ? 0 : 1, kampe: ude ? laesListe(T, Date.now()) : [] });
      }
      foer = antal;
      if (++nr < 18) setTimeout(proev, 1e3);
    })();
  }
  if (location.hostname === "www.bet365.dk") {
    if (location.hash === B3SIDE) engang("b3", "b3vil", b3Laes);
    return;
  }
  if (location.hostname === "sports2.merkurbets.dk") {
    Object.keys(MBSIDE).forEach(function (land) {
      if (location.pathname.indexOf("/63/" + MBSIDE[land] + "/alle/0") > 0) engang("mb_" + land, "mbvil_" + land, mbLaes);
    });
    return;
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
