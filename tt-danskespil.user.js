// ==UserScript==
// @name         TT-scanner: Danske Spil-odds
// @namespace    tt-scanner
// @version      1.8.0
// @description  Læser kampvinder-odds på Danske Spils bordtennisside og Merkur Bets' og Unibets bordtennislister (uden login) og kampprogrammet på Liga Pros side og giver dem til TT-scanneren.
// @match        https://danskespil.dk/oddset*
// @match        https://sports2.merkurbets.dk/da/tournament-location/bordtennis/*
// @match        https://www.unibet.dk/betting/sports/filter/table_tennis/*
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
// Merkur Bets: vilkårene (16.2) tillader privat brug og forbyder ikke aflæsning. Listen læses kun i den fane, scriptet selv
// har åbnet til et nyt spil, og aldrig, når der er logget ind. Én side pr. land.
// Unibet: vilkårene (3.4.3) og Kambis regler (6.5) tillader privat brug og forbyder ikke aflæsning. Samme måde som Merkur, én side
// pr. liga. Kun Liga Pro og TT Elite, for TT Cup og Setka har de ikke.
(function () {
  var MBSIDE = { cze: "cze/53", pol: "pol/178", int: "int/240" };
  var UBSIDE = { cze: ["LP", "czech_republic/czech_liga_pro"], pol: ["TE", "tt_elite_series"] },
    UBROD = "/betting/sports/filter/table_tennis/";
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
            .slice(0, 14)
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
            var r = m.results || {};
            if (h && a)
              ud.push({
                sh: r.score_one,
                sa: r.score_two,
                t: Math.round(Date.parse(m.start_game) / 1e3),
                st: m.status,
                h: lpNavn(h),
                a: lpNavn(a),
                hi: h.id,
                ai: a.id,
              });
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
    // En side, der kun læses i den fane, scriptet selv åbner: "mb" er Merkur, "ub" er Unibet
    var enSide = function (bog, land, adresse) {
      var egen = null,
        lukEgen = function () {
          try {
            if (egen && !egen.closed) egen.close();
          } catch (e) {}
          egen = null;
        },
        BOG = bog.toUpperCase();
      GM_addValueChangeListener(bog + "_" + land, function () {
        try {
          localStorage.setItem("tt" + BOG + land, JSON.stringify(GM_getValue(bog + "_" + land, null)));
        } catch (e) {}
        lukEgen();
        document.dispatchEvent(new Event("tt" + BOG + "klar" + land));
      });
      document.addEventListener("tt" + BOG + "hent" + land, function () {
        if (egen && !egen.closed) return;
        GM_setValue(bog + "vil_" + land, Date.now());
        egen = GM_openInTab(adresse, { active: false });
        setTimeout(lukEgen, 25e3);
      });
    };
    Object.keys(MBSIDE).forEach(function (land) {
      enSide("mb", land, "https://sports2.merkurbets.dk/da/tournament-location/bordtennis/63/" + MBSIDE[land] + "/alle/0");
    });
    Object.keys(UBSIDE).forEach(function (land) {
      enSide("ub", land, "https://www.unibet.dk" + UBROD + UBSIDE[land][1] + "/all/matches");
    });
    document.documentElement.dataset.ttub = "1";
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
  // ---------- Merkur Bets ----------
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
    var links = {}; // "navn|navn|25/12|01:30" til kampens side
    document.querySelectorAll('a[href*="/event/63/"]').forEach(function (a) {
      links[tekster(a).slice(0, 4).join("|")] = new URL(a.getAttribute("href"), location.origin).pathname;
    });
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
      if (t > nu - 6e5 && t < nu + 144e5)
        ud.push({ l: liga, h: T[i - 2], a: T[i - 1], o: [+T[j + 1], +T[j + 3]], t: t / 1e3, u: links[[T[i - 2], T[i - 1], x, T[i + 1]].join("|")] });
    });
    return ud;
  }
  // Læser den fane, scriptet selv har åbnet, så snart antallet af odds er det samme to gange i træk
  function engang(navn, vil, laesListe, erUde) {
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
        var ude = erUde ? erUde() : T.indexOf("Log ind") >= 0;
        return GM_setValue(navn, { at: Date.now(), inde: ude ? 0 : 1, kampe: ude ? laesListe(T, Date.now()) : [] });
      }
      foer = antal;
      if (++nr < 18) setTimeout(proev, 1e3);
    })();
  }
  if (location.hostname === "sports2.merkurbets.dk") {
    Object.keys(MBSIDE).forEach(function (land) {
      if (location.pathname.indexOf("/63/" + MBSIDE[land] + "/alle/0") > 0) engang("mb_" + land, "mbvil_" + land, mbLaes);
    });
    return;
  }

  // ---------- Unibet ----------
  // Hver kamp er en række med klokkeslæt, to navne og to odds. Kampe i gang har intet klokkeslæt. Rækken har ikke noget link, så
  // kampens nummer og starttid tages fra de data, siden selv har tegnet rækken med. Mangler de, bruges klokkeslættet
  function ubLaes(liga, nu) {
    var ud = [],
      alle = function (el, navn) {
        return [].map.call(el.querySelectorAll('[data-test-name="' + navn + '"]'), function (x) {
          return x.textContent.trim();
        });
      };
    document.querySelectorAll('[data-test-name="matchEvent"]').forEach(function (r) {
      var kl = /^(\d\d):(\d\d)$/.exec(alle(r, "clockDisplayContainer")[0] || ""),
        navne = alle(r, "teamName"),
        od = alle(r, "odds");
      if (!kl || navne.length !== 2 || od.length !== 2 || !(+od[0] > 1 && +od[1] > 1)) return; // i gang eller lukket marked
      var d = new Date(nu),
        t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +kl[1], +kl[2]).getTime(),
        k = ubKamp(r);
      if (t < nu - 432e5) t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, +kl[1], +kl[2]).getTime();
      if (k && Date.parse(k.start)) t = Date.parse(k.start);
      if (t > nu - 6e5 && t < nu + 144e5)
        ud.push({
          l: liga,
          h: navne[0],
          a: navne[1],
          o: [+od[0], +od[1]],
          t: t / 1e3,
          u: k && /^\d+$/.test(k.id) ? "/betting/sports/event/" + k.id : undefined,
        });
    });
    return ud;
  }
  function ubKamp(r) {
    try {
      var n = Object.keys(r).find(function (x) {
          return x.indexOf("__reactFiber") === 0;
        }),
        f = n && r[n];
      for (var i = 0; f && i < 8; i++, f = f.return)
        if (f.memoizedProps && f.memoizedProps.event && f.memoizedProps.event.id) return f.memoizedProps.event;
    } catch (e) {}
    return null;
  }
  if (location.hostname === "www.unibet.dk") {
    Object.keys(UBSIDE).forEach(function (land) {
      if (location.pathname.indexOf(UBROD + UBSIDE[land][1]) !== 0) return;
      engang(
        "ub_" + land,
        "ubvil_" + land,
        function (T, nu) {
          return ubLaes(UBSIDE[land][0], nu);
        },
        function () {
          return !!document.querySelector('[data-test-name="header-login-button"]');
        },
      );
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
