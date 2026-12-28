// ==UserScript==
// @name         TT-scanner: Danske Spil-odds
// @namespace    tt-scanner
// @version      1.16.0
// @description  Læser kampvinder-odds på Danske Spils bordtennisside og Merkur Bets', Bet25s, Casinohouses og Unibets bordtennislister (uden login) og kampprogrammet på Liga Pros og TT Elites egne sider og giver dem til TT-scanneren.
// @match        https://danskespil.dk/oddset*
// @match        https://sports2.merkurbets.dk/da/tournament-location/bordtennis/*
// @match        https://bet25.dk/sport/bordtennis/international/*
// @match        https://www.casinohouse.dk/betting*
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
// @grant        unsafeWindow
// @connect      tt.league-pro.com
// @connect      www.tt-series.com
// ==/UserScript==
// Når scanneren har et spil i Liga Pro eller TT Elite, åbnes den almindelige bordtennisside i en baggrundsfane, læses
// og lukkes igen. Læser kun det, siden selv viser. Klikker ikke, kalder ikke Danske Spils interne adresser og spiller
// aldrig. Er der logget ind i browseren, læses der ikke.
// Når scanneren har et spil i Liga Pro, hentes turneringens almindelige side hos tt.league-pro.com, som viser, hvem der
// faktisk spiller. Sofascore beholder nogle gange navnet på en spiller, der er skiftet ud.
// Merkur Bets: vilkårene (16.2) tillader privat brug og forbyder ikke aflæsning. Listen læses kun i den fane, scriptet selv
// har åbnet til et nyt spil, og aldrig, når der er logget ind. Én side pr. land.
// Bet25: vilkårene forbyder ikke aflæsning (læst 25/12 2026). Samme måde som Merkur, én side pr. liga. Kun TT Elite og TT Cup, for
// Liga Pro og Setka har de ikke.
// Casinohouse: vilkårene forbyder kun automatik, der skal vinde over deres software (læst 25/12 2026). Samme måde som Bet25.
// Unibet: kun til lukkeodds (Philip 27/12 2026). Vilkårene (læst 27/12 2026) tillader privat brug af odds og forbyder bots i deres
// software. De kan afvise væddemål, der er lagt automatisk. Her læses kun den almindelige side uden login, samme måde som Bet25.
(function () {
  var MBSIDE = { cze: "cze/53", pol: "pol/178", int: "int/240" };
  var BESIDE = { pol: "tt-elite-series", cup: "tt-cup-(m)" },
    BEROD = "/sport/bordtennis/international/";
  var CHSIDE = { pol: 35507, cup: 5363 }; // Casinohouses numre for TT Elite og TT Cup
  // Hele bordtennislisten (de næste ca. 20 kampe i alle ligaer). Kun til pointlinjer: scanneren bruger den ikke til odds
  var CHALLE = "https://www.casinohouse.dk/betting?page=sport&sportId=77";
  var UBSIDE = { cze: "czech_republic", pol: "tt_elite_series", cup: "tt_cup" },
    UBROD = "/betting/sports/filter/table_tennis/",
    UBLIGA = { cze: "LP", pol: "TE", cup: "TC" };
  var LIGA = { "tjekkiet-liga-pro": "LP", "tt-elite-series": "TE", "tt-cup": "TC" };

  // ---------- TT Elites egen side ----------
  // Oversigten viser dagens turneringer (ca. 21), og hver turnering har sine 10-15 kampe med tid og resultat. robots.txt tillader siderne
  // (læst 28/12 2026). En spillet turnering hentes ikke igen, en i gang højst hvert 2. minut og en kommende hver halve time
  function teSide(sti) {
    return new Promise(function (ok, nej) {
      GM_xmlhttpRequest({
        method: "GET",
        url: "https://www.tt-series.com/tournaments/" + sti,
        anonymous: true,
        timeout: 15e3,
        onload: function (r) {
          r.status && r.status !== 200 ? nej(r.status) : ok(new DOMParser().parseFromString(r.responseText, "text/html"));
        },
        onerror: nej,
        ontimeout: nej,
      });
    });
  }
  // polsk tid -> sekunder
  function teTid(d, kl) {
    var u = Date.parse(d + "T" + kl + ":00Z"),
      vis = function (ms) {
        return Date.parse(new Date(ms).toLocaleString("sv-SE", { timeZone: "Europe/Warsaw" }).replace(" ", "T") + "Z");
      },
      g = u - (vis(u) - u);
    return (g - (vis(g) - u)) / 1e3;
  }
  var teDage = {}, // dag -> { at, L: [{ id, t }] }
    teTur = {}; // turnering -> { at, slut, K }
  function teDag(d) {
    if (teDage[d] && Date.now() - teDage[d].at < 12e5) return Promise.resolve(teDage[d].L);
    return teSide("?ttes_mod_date=" + d).then(function (x) {
      var L = [];
      x.querySelectorAll("article").forEach(function (q) {
        var a = q.querySelector('a[href*="ttes_tournament="]'),
          m = /(\d{4}-\d\d-\d\d)\s*·\s*(\d\d:\d\d)/.exec(q.textContent);
        if (a && m) L.push({ id: +/ttes_tournament=(\d+)/.exec(a.getAttribute("href"))[1], t: teTid(m[1], m[2]) });
      });
      teDage[d] = { at: Date.now(), L: L };
      return L;
    });
  }
  function teTurnering(q) {
    var nu = Date.now(),
      G = teTur[q.id];
    if (G && (G.slut || nu - G.at < (q.t * 1e3 > nu ? 18e5 : 1e5))) return Promise.resolve(G.K);
    return teSide("?ttes_tournament=" + q.id).then(function (x) {
      var m = /(\d\d:\d\d)\s+(\d{4}-\d\d-\d\d)/.exec((x.querySelector("main") || x.body).textContent),
        K = [],
        plus = 0,
        sidst = 0;
      if (!m) throw new Error("ukendt side");
      x.querySelectorAll("table tr").forEach(function (r) {
        var c = [].map.call(r.cells, function (y) {
            return y.textContent.trim();
          }),
          p = [2, 4].map(function (i) {
            var l = r.cells[i] && r.cells[i].querySelector('a[href*="ttes_player="]');
            return l ? +/ttes_player=(\d+)/.exec(l.getAttribute("href"))[1] : 0;
          });
        if (c.length !== 5 || !/^\d+$/.test(c[0]) || !/^\d\d:\d\d$/.test(c[1]) || !p[0] || !p[1]) return;
        var t = teTid(m[2], c[1]) + plus;
        if (sidst && t < sidst - 36e3) {
          plus += 86400; // efter midnat
          t += 86400;
        }
        sidst = t;
        var s = /^(\d):(\d)/.exec(c[3]),
          n = function (navn) {
            return navn.split(",").reverse().join(" ").trim(); // "Skorski, Michal" -> "Michal Skorski"
          };
        // et rigtigt resultat har saetcifre. Andet end det og en tom plads er aflyst eller walkover
        var st = s && Math.max(s[1], s[2]) === 3 && s[1] !== s[2] && /\d+:\d+,/.test(c[3]) ? 3 : /^[–-]?$/.test(c[3]) ? 1 : 4;
        // i gang, mens saettene taelles
        if (st === 4 && s && Math.max(s[1], s[2]) < 3) st = 2;
        K.push({
          nr: q.id * 100 + +c[0],
          t: t,
          st: st,
          h: n(c[2]),
          a: n(c[4]),
          hi: p[0],
          ai: p[1],
          sh: st === 3 ? +s[1] : null,
          sa: st === 3 ? +s[2] : null,
        });
      });
      if (!K.length) throw new Error("ingen kampe");
      var nuS = Date.now() / 1e3;
      teTur[q.id] = {
        at: Date.now(),
        slut: K.every(function (k) {
          return k.st > 2 || k.t < nuS - 21600;
        }),
        K: K,
      };
      return K;
    });
  }
  // Alle kampe i turneringer, der begynder fra 18 timer før til 3 timer frem. Fejler en side, svares der ikke: et hul giver forkert hviletid
  function teHent() {
    var nu = Date.now(),
      dage = [-864e5, 0, 108e5]
        .map(function (d) {
          return new Date(nu + d).toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
        })
        .filter(function (d, i, L) {
          return L.indexOf(d) === i;
        });
    return Promise.all(dage.map(teDag)).then(function (D) {
      var T = [].concat.apply([], D).filter(function (q) {
          return q.t * 1e3 > nu - 648e5 && q.t * 1e3 < nu + 108e5;
        }),
        ud = [],
        naeste = function () {
          var q = T.shift();
          return q
            ? teTurnering(q).then(function (K) {
                ud = ud.concat(K);
                return naeste();
              })
            : null;
        };
      if (!T.length) throw new Error("ingen turneringer");
      return Promise.all([naeste(), naeste(), naeste(), naeste()]).then(function () {
        return ud.filter(function (k) {
          return k.st < 4; // 4 er aflyst
        });
      });
    });
  }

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
  // Kampene i en turnering. Er de alle spillet, hentes siden ikke igen
  var sluttet = {};
  function lpTurnering(id) {
    if (sluttet[id]) return Promise.resolve(sluttet[id]);
    return lpSide("/" + id).then(function (x) {
      var w = x["tournament-page"].pageData.widgets,
        hvem = {},
        ud = [];
      w.sides.forEach(function (q) {
        hvem[q.id] = q.player;
      });
      w.matches.forEach(function (m) {
        var h = hvem[m.side_one_id],
          a = hvem[m.side_two_id];
        var r = m.results || {};
        if (h && a)
          ud.push({
            nr: m.id,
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
      if (
        ud.length &&
        w.matches.every(function (m) {
          return m.status === 3;
        })
      )
        sluttet[id] = ud;
      return ud;
    });
  }
  // Højst seks sider ad gangen
  function lpFlere(ids) {
    return ids.length
      ? Promise.all(ids.slice(0, 6).map(lpTurnering)).then(function (a) {
          return lpFlere(ids.slice(6)).then(function (b) {
            return a.concat(b);
          });
        })
      : Promise.resolve([]);
  }
  // Kun de turneringer, der er i gang på kampens tid og har en af de to spillere. Med "alle" er det hele programmet fra de
  // sidste 12 timer og den næste time, når Sofascore mangler ligaen
  function lpHent(sp) {
    var dage = {},
      alle = sp.filter(function (x) {
        return x.alle;
      })[0];
    sp.forEach(function (x) {
      dage[dag(x.t * 1e3)] = dage[dag((x.t - (x.alle ? 43200 : 21600)) * 1e3)] = 1;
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
          if (alle && t.t < alle.t + 3600 && t.t > alle.t - 43200) ids[t.id] = 1;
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
        return lpFlere(Object.keys(ids).slice(alle ? -24 : 0, alle ? undefined : 14));
      })
      .then(function (S) {
        return [].concat.apply([], S);
      });
  }

  // ---------- 1.15: Casinohouses linjer på samlede point i TT Elite, fra 1.16 også TT Cup og Setka (Philip 28/12 2026) ----------
  // Kun til at efterprøve over/under senere: ingen beskeder, og scanneren bruger dem ikke. Hver aflæsning før planlagt start gemmes i
  // IndexedDB "tt_point", "linjer": { n: "<start>|<hjemme>|<ude>", t, h, a, o: [hjemme, ude], L: [[sekunder, linje, over, under]], l: liga }.
  // l er "TE", "TC" eller "SE". Mangler l, er kampen gemt før 1.16 og er TT Elite.
  // Står linjen stille, flyttes kun tidspunktet for den sidste. Kører scanneren her i browseren, læses siden mindst hver halve time
  function pointGem(D) {
    var K = ((D && D.kampe) || []).filter(function (k) {
      return /^(TE|TC|SE)$/.test(k.l) && k.p && D.at / 1e3 <= k.t;
    });
    if (!K.length) return;
    var q = indexedDB.open("tt_point", 1);
    q.onupgradeneeded = function () {
      q.result.createObjectStore("linjer", { keyPath: "n" }).createIndex("t", "t");
    };
    q.onsuccess = function () {
      var db = q.result,
        x = db.transaction("linjer", "readwrite"),
        S = x.objectStore("linjer");
      x.oncomplete = x.onabort = function () {
        db.close();
      };
      K.forEach(function (k) {
        var n = [k.t, k.h, k.a].join("|"),
          g = S.get(n);
        g.onsuccess = function () {
          var r = g.result || { n: n, t: k.t, h: k.h, a: k.a, L: [] },
            ny = [Math.round(D.at / 1e3)].concat(k.p),
            i = r.L.length - 1,
            ens = function (y) {
              return y && y.slice(1).join() === k.p.join();
            };
          if (i >= 0 && ny[0] <= r.L[i][0]) return;
          r.o = k.o;
          r.l = k.l;
          if (ens(r.L[i]) && ens(r.L[i - 1])) r.L[i] = ny;
          else r.L.push(ny);
          S.put(r);
        };
      });
    };
  }
  function pointlinjer() {
    var tal = function (n, felt) {
      try {
        var v = JSON.parse(localStorage.getItem(n) || "0");
        return +(felt ? v && v[felt] : v) || 0;
      } catch (e) {
        return 0;
      }
    };
    // tidspunktet for det sidste forsøg pr. side, så en side, der ikke svarer, først prøves igen efter en halv time
    var SPURGT = { pol: "ttPointSpurgt", alle: "ttPointSpurgtAlle" };
    ["pol", "cup", "alle"].forEach(function (land) {
      document.addEventListener("ttCHklar" + land, function () {
        try {
          pointGem(JSON.parse(localStorage.getItem("ttCH" + land) || "null"));
        } catch (e) {}
      });
    });
    setInterval(function () {
      var nu = Date.now();
      if (nu - tal("ttHeartbeat", "t") > 18e4) return;
      Object.keys(SPURGT).forEach(function (land) {
        if (nu - Math.max(tal("ttCH" + land, "at"), tal(SPURGT[land])) < 18e5) return;
        localStorage.setItem(SPURGT[land], String(nu));
        document.dispatchEvent(new Event("ttCHhent" + land));
      });
    }, 6e4);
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
    // En side, der kun læses i den fane, scriptet selv åbner: "mb" er Merkur, "be" er Bet25, "ch" er Casinohouse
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
        setTimeout(function () {
          // kom der intet svar, tælles det i ttBogFejl: { be_pol: [antal, tidspunkt] }, så det kan ses, hvilken side der driller
          if (egen && !egen.closed)
            try {
              var F = JSON.parse(localStorage.getItem("ttBogFejl") || "{}"),
                x = F[bog + "_" + land] || [0, 0];
              F[bog + "_" + land] = [x[0] + 1, Date.now()];
              localStorage.setItem("ttBogFejl", JSON.stringify(F));
            } catch (e) {}
          lukEgen();
        }, 25e3);
      });
    };
    Object.keys(MBSIDE).forEach(function (land) {
      enSide("mb", land, "https://sports2.merkurbets.dk/da/tournament-location/bordtennis/63/" + MBSIDE[land] + "/alle/0");
    });
    Object.keys(BESIDE).forEach(function (land) {
      enSide("be", land, "https://bet25.dk" + BEROD + BESIDE[land]);
    });
    Object.keys(CHSIDE).forEach(function (land) {
      enSide("ch", land, "https://www.casinohouse.dk/betting?page=championship&championshipIds=" + CHSIDE[land] + "&periodType=0");
    });
    enSide("ch", "alle", CHALLE);
    pointlinjer();
    Object.keys(UBSIDE).forEach(function (land) {
      enSide("ub", land, "https://www.unibet.dk" + UBROD + UBSIDE[land] + "/all/matches");
    });
    document.documentElement.dataset.ttub = "1";
    document.documentElement.dataset.ttch = "1";
    document.documentElement.dataset.ttbe = "1";
    document.documentElement.dataset.ttmb = "1";
    // Scanneren skriver kampene i ttLPsp: [{ t, n: [navne], alle }]. Svaret er ttLP: { at, alle, kampe: [{ nr, t, st, h, a, hi, ai, sh, sa }] }
    document.addEventListener("ttLPhent", function () {
      var sp = [];
      try {
        sp = JSON.parse(localStorage.getItem("ttLPsp") || "[]");
      } catch (e) {}
      lpHent(sp)
        .then(function (kampe) {
          localStorage.setItem(
            "ttLP",
            JSON.stringify({
              at: Date.now(),
              alle: sp.some(function (x) {
                return x.alle;
              })
                ? 1
                : 0,
              kampe: kampe,
            }),
          );
        })
        .catch(function () {})
        .then(function () {
          document.dispatchEvent(new Event("ttLPklar"));
        });
    });
    // Svaret er ttTE: { at, kampe: [{ nr, t, st, h, a, hi, ai, sh, sa }] }. Fejler det, bliver det gamle svar staaende
    document.addEventListener("ttTEhent", function () {
      teHent()
        .then(function (kampe) {
          localStorage.setItem("ttTE", JSON.stringify({ at: Date.now(), kampe: kampe }));
        })
        .catch(function (e) {
          try {
            localStorage.setItem("ttTEfejl", new Date().toISOString() + " " + ((e && e.message) || e));
          } catch (x) {}
        })
        .then(function () {
          document.dispatchEvent(new Event("ttTEklar"));
        });
    });
    document.documentElement.dataset.ttte = "1";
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
  // ["", 25, 12] og ["", 01, 30] til et tidspunkt. Året står der ikke
  function tidspunkt(d, kl, nu) {
    var aar = new Date(nu).getFullYear();
    if (new Date(aar, d[2] - 1, +d[1]) < nu - 2592e6) aar++;
    return new Date(aar, d[2] - 1, +d[1], +kl[1], +kl[2]).getTime();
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
      var t = tidspunkt(d, kl, nu);
      if (t > nu - 6e5 && t < nu + 144e5)
        ud.push({ l: liga, h: T[i - 2], a: T[i - 1], o: [+T[j + 1], +T[j + 3]], t: t / 1e3, u: links[[T[i - 2], T[i - 1], x, T[i + 1]].join("|")] });
    });
    return ud;
  }
  // Læser den fane, scriptet selv har åbnet, så snart antallet af odds er det samme to gange i træk
  function engang(navn, vil, laesListe, rod) {
    if (Date.now() - GM_getValue(vil, 0) > 3e4) return;
    GM_setValue(vil, 0);
    var nr = 0,
      foer = 0;
    (function proev() {
      var T = tekster(document.body).concat(rod ? rod() : []),
        antal = T.filter(function (x) {
          return /^\d+\.\d\d$/.test(x);
        }).length;
      if (antal && antal === foer) {
        var ude = T.indexOf("Log ind") >= 0 || T.indexOf("Log ind / Opret") >= 0;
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

  // ---------- Bet25 ----------
  // "Bordtennis • International • TT Elite Series", "2", "1", så fre, 04:35, navn, navn, 1.63, 2.19 for hver kommende kamp.
  // Datoen står der ikke, så tidspunktet er det næste med det klokkeslæt
  function beLaes(T, nu) {
    var liga = "",
      ud = [],
      tal = /^\d+\.\d\d$/;
    T.forEach(function (x, i) {
      if (/^Bordtennis • /.test(x)) liga = mbLiga(x.split(" • ").pop());
      var kl = /^(\d\d):(\d\d)$/.exec(x);
      if (!liga || !kl || !/^(man|tir|ons|tor|fre|lør|søn|i dag|i morgen)/i.test(T[i - 1] || "")) return;
      if (!tal.test(T[i + 3]) || !tal.test(T[i + 4]) || tal.test(T[i + 5])) return; // lukket marked
      var d = new Date(nu),
        t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +kl[1], +kl[2]).getTime();
      if (t < nu - 6e5) t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, +kl[1], +kl[2]).getTime();
      // samme klokkeslæt en anden dag
      var dage = ["søn", "man", "tir", "ons", "tor", "fre", "lør"];
      if (dage.indexOf(T[i - 1].slice(0, 3).toLowerCase()) >= 0 && T[i - 1].slice(0, 3).toLowerCase() !== dage[new Date(t).getDay()]) return;
      if (t < nu + 144e5) ud.push({ l: liga, h: T[i + 1], a: T[i + 2], o: [+T[i + 3], +T[i + 4]], t: t / 1e3 });
    });
    return ud;
  }
  if (location.hostname === "bet25.dk") {
    Object.keys(BESIDE).forEach(function (land) {
      if (decodeURIComponent(location.pathname) === BEROD + BESIDE[land]) engang("be_" + land, "bevil_" + land, beLaes);
    });
    return;
  }

  // ---------- Casinohouse ----------
  // "25/12 • 04:35", "TT Elite Series • Verden", (Live), navn, navn, 1, 1.66, 2, 2.00 for hver kommende kamp. Kampe i gang har ingen dato
  function chLaes(T, nu) {
    var ud = [],
      tal = /^\d+\.\d\d$/;
    T.forEach(function (x, i) {
      var m = /^(\d\d)\/(\d\d) • (\d\d):(\d\d)$/.exec(x),
        liga = m && mbLiga(T[i + 1] || ""),
        j = i + (T[i + 2] === "Live" ? 3 : 2),
        p = null;
      if (!liga || T[j + 2] !== "1" || !tal.test(T[j + 3]) || T[j + 4] !== "2" || !tal.test(T[j + 5])) return; // lukket marked
      var t = tidspunkt(m, [0, m[3], m[4]], nu);
      // samlede point: "Over 75.5", 1.83, "Under 75.5", 1.83. Er markedet lukket eller linjerne forskellige, gemmes ingen linje
      for (var k = j + 6; k < j + 9 && !p; k++) {
        var o = /^Over (\d+\.5)$/.exec(T[k] || ""),
          u = /^Under (\d+\.5)$/.exec(T[k + 2] || "");
        if (o && u && o[1] === u[1] && tal.test(T[k + 1]) && tal.test(T[k + 3])) p = [+o[1], +T[k + 1], +T[k + 3]];
      }
      if (t > nu - 6e5 && t < nu + 144e5) {
        var kamp = { l: liga, h: T[j], a: T[j + 1], o: [+T[j + 3], +T[j + 5]], t: t / 1e3 };
        if (p) kamp.p = p;
        ud.push(kamp);
      }
    });
    return ud;
  }
  // Kampene ligger i et element for sig (shadow root), som tekster(document.body) ikke ser
  function chListe() {
    return [].reduce.call(
      document.querySelectorAll("div"),
      function (T, e) {
        return e.shadowRoot ? T.concat(tekster(e.shadowRoot)) : T;
      },
      [],
    );
  }
  // Listen tegner først kampene, når ResizeObserver har målt den, og Chrome kalder ikke ResizeObserver i en baggrundsfane. Derfor måles der
  // én gang med det samme. Kun i den fane, scriptet selv har åbnet
  function maalStraks(w) {
    w.ResizeObserver = function (svar) {
      var ro = this;
      ro.observe = function (el) {
        setTimeout(function () {
          var b = el.getBoundingClientRect(),
            s = [{ inlineSize: b.width, blockSize: b.height }];
          svar([{ target: el, contentRect: b, borderBoxSize: s, contentBoxSize: s }], ro);
        }, 0);
      };
      ro.unobserve = ro.disconnect = function () {};
    };
  }
  if (location.hostname === "www.casinohouse.dk") {
    var chSoeg = new URLSearchParams(location.search);
    Object.keys(CHSIDE).concat("alle").forEach(function (land) {
      if (land === "alle" ? chSoeg.get("page") !== "sport" || chSoeg.get("sportId") !== "77" : chSoeg.get("championshipIds") !== String(CHSIDE[land])) return;
      if (Date.now() - GM_getValue("chvil_" + land, 0) < 3e4) maalStraks(typeof unsafeWindow === "undefined" ? window : unsafeWindow);
      engang("ch_" + land, "chvil_" + land, chLaes, chListe);
    });
    return;
  }

  // ---------- Unibet ----------
  // "I dag" eller "27 December 2026" som overskrift, så 00:10, navn, navn, 1.84, 1.84 for hver kommende kamp. Kampe i gang har intet klokkeslæt
  function ubLaes(liga) {
    return function (T, nu) {
      var ud = [],
        tal = /^\d+\.\d\d$/,
        MND = "jan feb mar apr maj jun jul aug sep okt nov dec".split(" "),
        md = function (x) {
          return MND.indexOf(x.slice(0, 3).toLowerCase().replace("may", "maj").replace("oct", "okt")); // siden blander dansk og engelsk
        },
        d = new Date(nu),
        dag = null;
      T.forEach(function (x, i) {
        var m = /^(\d{1,2})\.? ([a-zæøå]+) (\d{4})$/i.exec(x);
        if (/^i dag$/i.test(x)) dag = [d.getFullYear(), d.getMonth(), d.getDate()];
        else if (/^i morgen$/i.test(x)) dag = [d.getFullYear(), d.getMonth(), d.getDate() + 1];
        else if (m && md(m[2]) >= 0) dag = [+m[3], md(m[2]), +m[1]];
        var kl = /^(\d\d):(\d\d)$/.exec(x);
        if (!dag || !kl || !tal.test(T[i + 3]) || !tal.test(T[i + 4]) || tal.test(T[i + 5])) return; // lukket marked
        var t = new Date(dag[0], dag[1], dag[2], +kl[1], +kl[2]).getTime();
        if (t > nu - 6e5 && t < nu + 144e5) ud.push({ l: liga, h: T[i + 1], a: T[i + 2], o: [+T[i + 3], +T[i + 4]], t: t / 1e3 });
      });
      return ud;
    };
  }
  if (location.hostname === "www.unibet.dk") {
    Object.keys(UBSIDE).forEach(function (land) {
      if (location.pathname.indexOf(UBROD + UBSIDE[land]) === 0) engang("ub_" + land, "ubvil_" + land, ubLaes(UBLIGA[land]));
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
