// ==UserScript==
// @name         TT-scanner
// @namespace    tt-scanner
// @version      9.47.1
// @description  Finder bordtennisspil på Sofascore og sender dem til Telegram. Starter selv.
// @match        https://www.sofascore.com/*
// @exclude      https://www.sofascore.com/robots.txt
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/philipjensen116-ops/tt-scanner/main/tt-scanner.user.js
// @downloadURL  https://raw.githubusercontent.com/philipjensen116-ops/tt-scanner/main/tt-scanner.user.js
// @grant        none
// ==/UserScript==
(function () {
  // Den gamle bogmaerke-udgave (8.x) har udgaaede regler og sender uden at spoerge den nye. Den finder Telegram-noeglen
  // i ttTelegram og sin kode i ttScannerSrc, saa begge flyttes. Starter den alligevel i fanen, stoppes den her.
  // Den nye scanner har derfor egne navne til panel og timer, som 8.x ikke kan lukke.
  function stopGammel() {
    var p = document.getElementById("tt-scanner-panel");
    if (!p) return;
    clearInterval(window.__ttScanTimer);
    p.remove();
  }
  // Kun fra start(), altsaa med laasen: en aaben fane med en aeldre 9.x bruger stadig ttTelegram.
  function flytNoegle() {
    try {
      var gl = localStorage.getItem("ttTelegram"),
        kode = localStorage.getItem("ttScannerSrc");
      if (gl && !localStorage.getItem("ttTg9")) localStorage.setItem("ttTg9", gl);
      if (gl && localStorage.getItem("ttTg9")) localStorage.removeItem("ttTelegram");
      if (kode) {
        localStorage.setItem("ttScannerSrcGammel", kode);
        localStorage.removeItem("ttScannerSrc");
      }
    } catch (e) {}
  }
  setInterval(stopGammel, 2e3);
  // Hele scanneren ligger i start(), som koerer een gang i den fane, der har laasen.
  function start() {
    flytNoegle();
    stopGammel();
    var LIG,
      PAUSE = 0;
    var NOW = function () {
      return Date.now();
    };
    var OPG0 = {
      414763: "Budik B.",
      448100: "Kosacky A.",
      449173: "Jachym S.",
      466093: "Cerveny Jr T.",
      480752: "Moravec B.",
      483204: "Jokiel P.",
      514316: "Nadvornik V.",
      1077741: "Kolbusovsky M.",
      1079431: "Tlusty M.",
    };
    var OPG2 = {
      351288: "Cernota F.",
      409918: "Skokan V.",
      410039: "Hejda Jr V.",
      411420: "Jakubsky F.",
      414763: "Budik B.",
      422788: "Teiml M.",
      457058: "Dvorak J.",
      466093: "Cerveny Jr T.",
      475751: "Nykl Vaclav",
      480754: "Vosyka L.",
      481372: "Bartik T.",
      481648: "Niezgoda R.",
      484951: "Krupnik J.",
      507169: "Velky Junior D.",
    };
    // ---------- 9.0: muligt spil, log og natlig kontrol ----------
    function LS_get(k, d) {
      try {
        var v = JSON.parse(localStorage.getItem(k) || "null");
        return v == null ? d : v;
      } catch (e) {
        return d;
      }
    }
    function LS_set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    }
    function navneDele(n) {
      return n
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ł/g, "l")
        .replace(/Ł/g, "L")
        .toLowerCase()
        .split(/[^a-z]+/)
        .filter(function (x) {
          return x && !/^(jr|jnr|junior|sr|snr|senior)$/.test(x);
        });
    }
    // Sofascore skriver "Langer D.", Danske Spil "Daniel Langer": alle ord skal passe, forbogstaver til hver sit ord
    // "loest" tillader en slaafejl i ord paa mindst 5 bogstaver: Sofascores "Biatek A." er "Artur Bialek"
    function sammeNavn(kort, lang, loest) {
      var L = navneDele(lang),
        K = navneDele(kort).sort(function (x, y) {
          return y.length - x.length;
        });
      return (
        K.length > 1 &&
        K.every(function (x) {
          var i = L.findIndex(function (y) {
            return x.length < 3 ? y.indexOf(x) === 0 : y === x || (loest && x.length > 4 && y.length > 4 && enFejl(x, y));
          });
          if (i < 0) return false;
          L.splice(i, 1);
          return true;
        })
      );
    }
    // hoejst eet bogstav byttet ud, tilfoejet eller fjernet
    function enFejl(x, y) {
      var i = 0,
        j = 0;
      while (i < x.length && i < y.length && x[i] === y[i]) i++;
      while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
      return Math.max(x.length, y.length) - i - j <= 1;
    }
    // Sofascore opretter nogle gange samme kamp to gange, ogsaa med samme spiller under to navne og id'er (24/12 2026:
    // "Biatek A." og "Artur Bialek" gav to beskeder om eet spil). Her samles de til een spiller og een kamp.
    var ALIAS = {}; // spillerens ekstra id -> det laveste id
    var AFLYST = {}; // liga-id -> { kamp-id: { t, h, a } }, de aflyste kampe fra Sofascores lister
    // Navnet paa en spiller i kampen, der ser ud til at have meldt afbud: har faaet en kamp aflyst inden for de sidste
    // 12 timer og har ikke spillet siden. Sofascore kan beholde navnet paa de naeste kampe, selv om en reserve spiller
    // dem (25/12 2026: Kasnik stod paa kampen mod Vejvoda, men havde faaet tre kampe aflyst, og Pikous spillede).
    function afbud(e, liste, aflyste) {
      var nr = function (p) {
          for (var i = 0; ALIAS[p] && i < 5; i++) p = ALIAS[p];
          return p;
        },
        med = function (p) {
          return function (g) {
            return nr(g.h) === nr(p) || nr(g.a) === nr(p);
          };
        },
        doede = function (p) {
          return aflyste.filter(med(p)).filter(function (c) {
            return (
              c.t < e.t - 600 &&
              e.t - c.t < 43200 &&
              !liste.some(function (g) {
                return g.id !== e.id && med(p)(g) && g.t >= c.t - 900 && g.t < e.t;
              })
            );
          });
        };
      return [
        [e.h, e.hn],
        [e.a, e.an],
      ]
        .filter(function (q) {
          var d = doede(q[0]);
          if (d.length !== 1) return d.length > 1;
          // kun een aflyst kamp: var det modstanderen, der meldte afbud og ogsaa fik andre kampe aflyst?
          var m = nr(d[0].h) === nr(q[0]) ? d[0].a : d[0].h;
          return aflyste.filter(med(m)).length < 2;
        })
        .map(function (q) {
          return q[1];
        });
    }
    function aflysteKampe() {
      var ud = [];
      Object.keys(AFLYST).forEach(function (l) {
        Object.keys(AFLYST[l]).forEach(function (id) {
          ud.push(AFLYST[l][id]);
        });
      });
      return ud;
    }
    function afbudLinje(e) {
      var liste = (LIG || []).filter(function (l) {
          return l.some(function (g) {
            return g.id === e.id;
          });
        })[0],
        n = liste ? afbud(e, liste, aflysteKampe()) : [];
      return n.length
        ? "⚠️ " + n.join(" og ") + " har fået en tidligere kamp aflyst og er måske skiftet ud. Tjek, hvem der spiller, før du spiller.\n"
        : "";
    }
    function samleDubletter(liste) {
      var rigtig = function (g) {
          return g.st === "finished" || g.st === "inprogress";
        },
        junior = function (n) {
          return /\b(jr|jnr|junior)\b/i.test(n) ? 1 : /\b(snr|senior)\b/i.test(n) ? 2 : 0;
        },
        ens = function (x, y) {
          return junior(x) === junior(y) && (sammeNavn(x, y, 1) || sammeNavn(y, x, 1));
        },
        by = {},
        bevis = {};
      liste.forEach(function (g) {
        if (!rigtig(g)) return;
        [1, 0].forEach(function (hj) {
          var p = hj ? g.h : g.a;
          (by[p] = by[p] || []).push({
            t: g.t,
            m: hj ? g.a : g.h,
            mn: hj ? g.an : g.hn,
            f: g.hc + g.ac > 0 && B(g),
            s: hj ? [g.hc, g.ac] : [g.ac, g.hc],
          });
        });
      });
      // En spiller kan ikke spille to kampe paa een gang: samme tid og samme resultat mod to id'er er samme modstander
      Object.keys(by).forEach(function (p) {
        by[p].forEach(function (x, i) {
          by[p].slice(i + 1).forEach(function (y) {
            if (x.m === y.m || Math.abs(x.t - y.t) > 300 || !x.f || !y.f) return;
            var n = Math.min(x.m, y.m) + "_" + Math.max(x.m, y.m),
              b = (bevis[n] = bevis[n] || { ja: 0, nej: 0, ens: ens(x.mn, y.mn) });
            x.s.join() === y.s.join() ? b.ja++ : b.nej++;
          });
        });
      });
      Object.keys(bevis).forEach(function (n) {
        var b = bevis[n],
          q = n.split("_").map(Number);
        if (b.nej && ALIAS[q[1]] === q[0]) delete ALIAS[q[1]];
        if (b.nej || b.ja < (b.ens ? 1 : 2)) return;
        // har de to moedt hinanden, eller spillet mod hver sin paa samme tid, er det to rigtige spillere
        var to = by[q[0]].some(function (x) {
          return (
            x.m === q[1] ||
            by[q[1]].some(function (y) {
              return x.m !== y.m && Math.abs(x.t - y.t) <= 300;
            })
          );
        });
        if (!to) ALIAS[q[1]] = q[0];
      });
      var id = function (p) {
          for (var i = 0; ALIAS[p] && i < 5; i++) p = ALIAS[p];
          return p;
        },
        navn = {},
        trin = function (g) {
          return g.st === "finished" ? (g.hc + g.ac > 0 ? 3 : 2) : g.st === "inprogress" ? 1 : 0;
        },
        par = {},
        ud = [];
      liste.forEach(function (g) {
        navn[g.h] = g.hn;
        navn[g.a] = g.an;
      });
      liste
        .slice()
        .sort(function (x, y) {
          return x.id - y.id;
        })
        .forEach(function (g) {
          var h = id(g.h),
            a = id(g.a);
          if (h !== g.h || a !== g.a) g = Object.assign({}, g, { h: h, a: a, hn: navn[h] || g.hn, an: navn[a] || g.an });
          var L = (par[I(g)] = par[I(g)] || []),
            i = L.findIndex(function (x) {
              return Math.abs(x.t - g.t) <= 900;
            });
          if (i < 0) return void (L.push(g), ud.push(g));
          // det laveste id beholdes, saa et sendt spil ikke skifter id. Resultatet tages fra den, der er laengst fremme
          var x = L[i],
            ny = Object.assign({}, x, { andre: (x.andre || []).concat(g.id) });
          if (trin(g) > trin(x)) {
            var om = g.h !== x.h,
              vend = function (z) {
                return z && om ? [z[1], z[0]] : z;
              };
            Object.assign(ny, {
              t: g.t,
              st: g.st,
              w: om && g.w ? 3 - g.w : g.w,
              hc: om ? g.ac : g.hc,
              ac: om ? g.hc : g.ac,
              s: g.s && g.s.map(vend),
              ns: vend(g.ns),
            });
          }
          L[i] = ny;
          ud[ud.indexOf(x)] = ny;
        });
      return ud.sort(function (x, y) {
        return x.t - y.t || x.id - y.id;
      });
    }
    // Melder en spiller afbud, bliver de gamle kampe staaende paa Sofascore som "ikke startet", og reserven faar nye
    // kampe ved siden af. De gamle maa ikke forstyrre puljerne (fejlen 23/12 2026: Rojka – Flesar blev aldrig meldt).
    function udenSpoegelser(liste) {
      var nu = NOW() / 1e3,
        by = {},
        spoeg = {},
        rigtig = function (g) {
          return g.st === "finished" || g.st === "inprogress";
        },
        kampe = function (g) {
          return by[g.h].concat(by[g.a]).filter(function (o) {
            return o.id !== g.id;
          });
        };
      liste.forEach(function (g) {
        [g.h, g.a].forEach(function (p) {
          (by[p] = by[p] || []).push(g);
        });
      });
      liste.forEach(function (g) {
        if (g.st !== "notstarted" || g.t > nu + 300) return;
        if (
          kampe(g).some(function (o) {
            // en af spillerne spiller en anden kamp paa samme tid, eller er allerede videre til en senere kamp
            return rigtig(o) && ((I(o) !== I(g) && Math.abs(o.t - g.t) <= 300) || (g.t < nu - 1800 && o.t > g.t + 300));
          })
        )
          spoeg[g.id] = 1;
      });
      // Den, der har meldt afbud: har en doed kamp og har ikke spillet siden. Kommende kampe tages kun ud,
      // naar modstanderen har faaet en anden kamp i stedet.
      var ude = function (p) {
        var d = by[p].filter(function (g) {
          return spoeg[g.id];
        })[0];
        return (
          d &&
          !by[p].some(function (o) {
            return rigtig(o) && o.t >= d.t - 300;
          })
        );
      };
      var kommende = liste.filter(function (g) {
        return (
          g.st === "notstarted" &&
          !spoeg[g.id] &&
          [
            [g.h, g.a],
            [g.a, g.h],
          ].some(function (q) {
            return (
              ude(q[0]) &&
              by[q[1]].some(function (o) {
                return o.id !== g.id && !spoeg[o.id] && I(o) !== I(g) && Math.abs(o.t - g.t) <= 900;
              })
            );
          })
        );
      });
      kommende.forEach(function (g) {
        spoeg[g.id] = 1;
      });
      return liste.filter(function (g) {
        return !spoeg[g.id];
      });
    }
    // En finale/bronzekamp er begge spilleres foerste kamp efter puljen. Ellers er det en ny pulje.
    function foerstEfter(liste, t5, n) {
      return !liste.some(function (g) {
        return g.id !== n.id && g.t > t5 && g.t < n.t && (g.h === n.h || g.a === n.h || g.h === n.a || g.a === n.a);
      });
    }
    // Moeder de to spillere bagefter en faelles modstander, men ikke hinanden igen, er kampen starten paa en ny pulje.
    function nyPulje(liste, n) {
      var hm = {},
        am = {};
      liste.forEach(function (g) {
        if (g.t <= n.t || g.t > n.t + 10800) return;
        if (g.h === n.h || g.a === n.h) hm[g.h === n.h ? g.a : g.h] = 1;
        if (g.h === n.a || g.a === n.a) am[g.h === n.a ? g.a : g.h] = 1;
      });
      return (
        !hm[n.a] &&
        Object.keys(hm).some(function (x) {
          return am[x];
        })
      );
    }
    function alle(q) {
      return q.d.concat(q.b, q.p, q.c, q.f).filter(function (s) {
        return s.type !== "R2X" && s.type !== "E31";
      });
    }
    // Kampe, hvor EN kamp mangler at blive afgjort, foer der er et spil. Resultatet afproeves begge veje
    // med de samme regler som de rigtige spil (3-1, saa omkamp-reglerne efter 3-2 og 3-0 ikke taeller med).
    function mulige(ligaer) {
      var now = NOW() / 1e3,
        out = [];
      [0, 2, 3].forEach(function (k) {
        var ev = ligaer[k].filter(function (e) {
          return Math.abs(e.t - now) < 28800;
        });
        var run = function (liste) {
          var a = [[], [], [], []];
          a[k] = liste;
          return alle(classify(a));
        };
        var kendt = {};
        run(ev).forEach(function (s) {
          kendt[s.e.id + s.type] = 1;
        });
        ev.forEach(function (g) {
          if ((g.st !== "notstarted" && g.st !== "inprogress") || g.t < now - 3600 || g.t > now + 5400) return;
          var grene = [],
            S = {};
          S[g.h] = S[g.a] = 1;
          ev.forEach(function (e) {
            if (Math.abs(e.t - g.t) < 21600 && (e.h === g.h || e.h === g.a || e.a === g.h || e.a === g.a)) S[e.h] = S[e.a] = 1;
          });
          var naere = ev.filter(function (e) {
            return S[e.h] || S[e.a];
          });
          [1, 2].forEach(function (w) {
            var l2 = naere.map(function (e) {
              return e === g ? Object.assign({}, g, { st: "finished", w: w, hc: w === 1 ? 3 : 1, ac: w === 1 ? 1 : 3 }) : e;
            });
            run(l2).forEach(function (s) {
              if (!kendt[s.e.id + s.type] && s.e.id !== g.id && s.e.st === "notstarted" && s.e.t > now) grene.push({ w: w, s: s });
            });
          });
          if (grene.length) out.push({ g: g, grene: grene });
        });
      });
      return out;
    }
    // Uafhaengig facit-liste: gaar baglaens fra hver faerdige kamp i stedet for forlaens fra puljens start.
    function facit(ev, liga, fra, til) {
      var out = [],
        by = {};
      ev = ev.slice().sort(function (x, y) {
        return x.t - y.t || x.id - y.id;
      });
      ev.forEach(function (e, i) {
        e.i = i;
        [e.h, e.a].forEach(function (p) {
          (by[p] = by[p] || []).push(e);
        });
      });
      var mod = function (g, p) {
        return g.h === p ? g.a : g.h;
      };
      var sidste = function (p, e, n) {
        return by[p]
          .filter(function (g) {
            return g.i < e.i && e.t - g.t < 21600;
          })
          .slice(-n);
      };
      var vundet = function (gs, p) {
        return gs.filter(function (g) {
          return M(g) === p;
        }).length;
      };
      var ens = function (x, y) {
        return x.slice().sort().join() === y.slice().sort().join();
      };
      // alle indbyrdes par findes i tidsrummet, og ingen af spillerne moeder andre imens
      var lukket = function (P, t0, t1, rentFra) {
        var par = {},
          rent = true,
          start = rentFra || t0,
          foerste = ev.filter(function (g) {
            return g.t >= start && P.indexOf(g.h) >= 0 && P.indexOf(g.a) >= 0;
          })[0];
        ev.forEach(function (g) {
          if (g.t < t0 || g.t > t1) return;
          var x = P.indexOf(g.h) >= 0,
            y = P.indexOf(g.a) >= 0;
          if (x && y) par[I(g)] = Math.min(par[I(g)] || 1e12, g.t);
          else if ((x || y) && B(g) && g.t >= start && !(foerste && overlap(g, foerste))) rent = false;
        });
        return { par: par, n: Object.keys(par).length, rent: rent };
      };
      // Er e en almindelig puljekamp? Moedes de samme to i en finale og straks igen i den naeste pulje, ligner den sidste kamp
      // en omkamp (Liga Pro 11/12 og 15/12 2026). En pulje er tre runder a to kampe med alle seks par, og saa finale og bronze.
      var iPulje = function (P, e) {
        var L = ev
            .filter(function (g) {
              return B(g) && Math.abs(g.t - e.t) <= 36000 && P.indexOf(g.h) >= 0 && P.indexOf(g.a) >= 0;
            })
            .filter(function (g, i, A) {
              return !A.slice(0, i).some(function (x) {
                return I(x) === I(g) && g.t - x.t <= 600;
              });
            }),
          nr = L.indexOf(e),
          hel = function (i) {
            var c = L.slice(i, i + 6);
            if (c.length < 6 || c[5].t - c[0].t > 10800) return false;
            var par = {};
            c.forEach(function (g) {
              par[I(g)] = 1;
            });
            return (
              Object.keys(par).length === 6 &&
              [0, 2, 4].every(function (r) {
                return [c[r + 1].h, c[r + 1].a].indexOf(c[r].h) < 0 && [c[r + 1].h, c[r + 1].a].indexOf(c[r].a) < 0;
              })
            );
          };
        for (var i = 0; i <= nr;) {
          if (!hel(i)) i++;
          else if (nr < i + 6) return true;
          else if (L[i + 6].t - L[i + 5].t > 3600)
            i += 6; // uden finaler: videre til den naeste pulje
          else if (nr < i + 8) return false;
          else i += hel(i + 8) ? 8 : 7;
        }
        return false;
      };
      // Har begge par allerede moedt hinanden lige foer de fire kampe, er e en finale eller starten paa en ny pulje.
      var begge = function (p1, p2, t0) {
        return [p1, p2].every(function (q) {
          return by[q[0]].some(function (g) {
            return mod(g, q[0]) === q[1] && g.t < t0 && t0 - g.t <= 7200;
          });
        });
      };
      ev.forEach(function (e) {
        if (e.t < fra || e.t >= til || !B(e)) return;
        var add = function (type, hjemme) {
          out.push({ e: e, type: type, pick: hjemme ? e.hn : e.an });
        };
        var H2 = sidste(e.h, e, 2),
          A2 = sidste(e.a, e, 2);
        var oh = H2.map(function (g) {
            return mod(g, e.h);
          }),
          oa = A2.map(function (g) {
            return mod(g, e.a);
          });
        if (liga !== 1 && H2.length === 2 && A2.length === 2 && oh[0] !== oh[1] && ens(oh, oa) && oh.indexOf(e.a) < 0 && H2.concat(A2).every(B)) {
          var P = [e.h, e.a].concat(oh),
            t0 = Math.min(H2[0].t, A2[0].t);
          var xy = by[oh[0]].filter(function (g) {
            return mod(g, oh[0]) === oh[1] && g.t >= t0 && g.t < e.t + 7200;
          })[0];
          if (xy && xy.t >= Math.max(H2[1].t, A2[1].t)) {
            var L4 = lukket(P, t0, Math.max(e.t, xy.t)),
              a = vundet(H2, e.h),
              b = vundet(A2, e.a);
            var foerE = ev
              .filter(function (g) {
                return g.t >= t0 && g.i < e.i && P.indexOf(g.h) >= 0 && P.indexOf(g.a) >= 0;
              })
              .filter(function (g, i, L) {
                return !L.slice(0, i).some(function (x) {
                  return I(x) === I(g) && g.t - x.t <= 600;
                });
              }).length;
            if (L4.n === 6 && L4.rent && foerE <= 5 && !begge([e.h, e.a], oh, t0)) {
              if (liga === 0) {
                if (a === 2 && b === 2 && !(w(OPG2, e.a) && !w(OPG2, e.h))) add("R2", false);
                if (a + b === 1) add("R1", a === 1);
                if (a === 0 && b === 2 && w(OPG0, e.h) && !w(OPG2, e.a)) add("G02", false);
                if (b === 0 && a === 2 && w(OPG0, e.a) && !w(OPG2, e.h)) add("G02", true);
                if (a === 2 && b === 1 && w(OPG2, e.h)) add("G21", false);
                if (b === 2 && a === 1 && w(OPG2, e.a)) add("G21", true);
              }
              if (liga === 3) {
                if (a === b && a !== 1) add("LS", false);
                if (a + b === 1) add("LR1", a === 1);
              }
            }
          }
        }
        if (liga === 2 || liga === 3) {
          var H3 = sidste(e.h, e, 3),
            A3 = sidste(e.a, e, 3);
          if (H3.length === 3 && A3.length === 3 && H3.concat(A3).every(B)) {
            var o3 = H3.map(function (g) {
                return mod(g, e.h);
              }),
              q3 = A3.map(function (g) {
                return mod(g, e.a);
              }),
              t3 = Math.min(H3[0].t, A3[0].t);
            var a3 = vundet(H3, e.h),
              b3 = vundet(A3, e.a);
            if (o3.indexOf(e.a) < 0 && ens(o3, q3) && new Set(o3).size === 3 && ((a3 === 2 && b3 === 0) || (a3 === 0 && b3 === 2))) {
              var L5 = lukket([e.h, e.a].concat(o3), t3, e.t);
              if (L5.rent && L5.n >= 8) add(liga === 2 ? "S5" : "LS5", a3 === 2);
            }
            var m = H3.filter(function (g) {
              return mod(g, e.h) === e.a;
            })[0];
            if (m && ens(o3.concat(e.h), q3.concat(e.a)) && new Set(o3).size === 3) {
              var L6 = lukket([e.h].concat(o3), t3 - 2400, e.t - 1, t3),
                slut = Math.max.apply(
                  null,
                  Object.keys(L6.par).map(function (k) {
                    return L6.par[k];
                  }),
                );
              var lav = Math.min(m.hc, m.ac);
              if (
                L6.n === 6 &&
                L6.rent &&
                Math.max(H3[2].t, A3[2].t) <= slut &&
                e.t - slut <= 10800 &&
                !nyPulje(ev, e) &&
                !iPulje([e.h].concat(o3), e)
              ) {
                if (liga === 2 && lav === 2) add(laengstHvile(ev, e, M(m) !== e.h) ? "SR3L" : "SR32", M(m) !== e.h);
                if (liga === 3 && lav === 0) add("LR30", M(m) === e.h);
              }
            }
          }
        }
      });
      if (liga === 3) {
        var nr = {},
          sidstT = {},
          sidstM = {};
        ev.forEach(function (e) {
          var tal = [e.h, e.a].map(function (p) {
            return sidstT[p] !== undefined && e.t - sidstT[p] < 14400 ? nr[p] : 0;
          });
          if (
            e.t >= fra &&
            e.t < til &&
            B(e) &&
            (tal[0] === 3 || tal[0] === 4) &&
            !tal[1] &&
            !by[e.h].concat(by[e.a]).some(function (g) {
              return I(g) !== I(e) && Math.abs(g.t - e.t) <= 300;
            })
          )
            out.push({ e: e, type: "LH", pick: e.hn });
          [e.h, e.a].forEach(function (p, i) {
            var dublet = sidstM[p] === I(e) && e.t - sidstT[p] <= 900;
            nr[p] = tal[i] + (dublet ? 0 : 1);
            sidstT[p] = e.t;
            sidstM[p] = I(e);
          });
        });
      }
      if (liga === 3)
        ev.forEach(function (e) {
          if (e.t >= fra && e.t < til && B(e) && (e.hc || e.ac) && erUdeSejr(ev, e)) out.push({ e: e, type: "LV", pick: e.an });
        });
      if (liga === 1)
        ev.forEach(function (e) {
          // TT Elite: samme regel som scanneren, men paa den faerdigspillede dag
          if (e.t < fra || e.t >= til || !B(e)) return;
          var kopi = ev.map(function (g) {
            return g.id === e.id ? Object.assign({}, g, { st: "notstarted", w: null }) : g;
          });
          var gem = NOW;
          NOW = function () {
            return e.t * 1e3 - 6e4;
          };
          try {
            classify([[], kopi, [], []]).b.forEach(function (s) {
              if (s.e.id === e.id) out.push({ e: e, type: s.type, pick: s.pick });
            });
          } finally {
            NOW = gem;
          }
        });
      return out;
    }
    // ---------- beskeder ----------
    var NAVN = {
      R1: "R1",
      R2: "R2",
      E32: "TT Elite E32",
      EK: "TT Elite ②",
      EL: "TT Elite ③",
      G02: "Opgiverspil",
      G21: "Opgiverspil",
      SD: "Setka ①",
      S5: "Setka ②",
      SR32: "Setka ③",
      SR3L: "Setka ③ (længst hvile)",
      TCA: "TT Cup-kandidat (1-0 mod 0-1)",
      TCH: "TT Cup-kandidat (tabte 2-3 mod tabte 0-3)",
      LS: "Liga Pro Ⓐ",
      LR1: "Liga Pro Ⓑ",
      LS5: "Liga Pro Ⓒ",
      LR30: "Liga Pro Ⓓ",
      LH: "Liga Pro Ⓔ",
      LV: "Liga Pro Ⓕ",
    };
    // Regler, der ikke giver overskud paa de rettede tal (24/12 2026). De taelles i resultatlisten, men giver ingen besked.
    // Fra 9.31 ogsaa SR3L (Setka ③, naar vores spiller har haft laengst hvile: vinder kun ca. 49 %) og EL (TT Elite ③, omkamp
    // efter 1-3 med kortest hvile), som foerst skal maales paa rigtige odds.
    // TCA og TCH er to kandidater i TT Cup (se cupKandidater).
    var KUN_TAEL = { LS: 1, S5: 1, SR3L: 1, EL: 1, TCA: 1, TCH: 1 };
    function vises(s) {
      return !KUN_TAEL[s.type];
    }
    var MULMODE = ["lyd", "stille", "fra"],
      MULTXT = { lyd: "Mulige spil: med lyd", stille: "Mulige spil: lydløst", fra: "Mulige spil: fra" };
    function mulMode() {
      // fra som standard siden 9.5.0; ny noegle, saa et gammelt valg i browseren ikke slaar dem til igen
      var v = LS_get("ttMulige2", "fra");
      return MULMODE.indexOf(v) >= 0 ? v : "fra";
    }
    function link(e) {
      if (e.egen && e.liga) return "\nhttps://www.tt-series.com/tournaments/?ttes_tournament=" + Math.floor((e.id - TEEGNE) / 100) + "#id:" + e.id;
      if (e.egen && e.id >= TEEGNE) return "\nhttps://www.sofascore.com/table-tennis#id:" + e.id;
      if (e.egen) return "\nhttps://tt.league-pro.com/en/tournaments#id:" + e.id;
      return e.slug && e.cid ? "\nhttps://www.sofascore.com/table-tennis/match/" + e.slug + "/" + e.cid + "#id:" + e.id : "";
    }
    // Modstanderens historik i R1 ligger kun i browseren (ttR1Hist), ikke i koden, som er offentlig:
    // { d: "2026-12-22", p: { spillerId: [tabt, spil, 1 hvis han taber oftere end ventet] } }
    function r1Data(s) {
      var h = LS_get("ttR1Hist", null);
      if (!h || !h.p) return null;
      return h.p[s.pickHome ? s.e.a : s.e.h] || 0;
    }
    // Kampvinder i R1, hoejeste trin foerst. Uden historik eller liste er spillet et almindeligt R1
    function r1Trin(s) {
      var x = r1Data(s);
      return x && x[2]
        ? [[1.5, 4]]
        : [
            [2, 4],
            [1.6, 3],
          ];
    }
    // Mod en almindelig modstander giver R1 under 1,60 ca. 0 i ROI paa de rettede tal; mod en staerk historik ca. +26 %
    function r1Historik(s) {
      var x = r1Data(s),
        navn = s.pickHome ? s.e.an : s.e.hn;
      if (x === null) return "historiklisten mangler på denne computer";
      return x ? navn + " har tabt " + x[0] + " af " + x[1] + " i R1" : navn + ": ingen historik i R1 (under 15 kampe)";
    }
    function sendMulige(ligaer) {
      if (mulMode() === "fra") return Promise.resolve();
      var nye = mulige(ligaer).filter(function (x) {
        return !sendt("mul|" + x.g.id);
      });
      return Promise.all(
        nye.map(function (x) {
          return Promise.all(
            x.grene.map(function (b) {
              return H(b.s.e.id, false).then(function (o) {
                b.s.o = o;
              });
            }),
          ).then(function () {
            // samme spil uanset vinder staar som en linje
            var set = {},
              linjer = [];
            x.grene.forEach(function (b) {
              var k = b.s.e.id + b.s.type + b.s.pick;
              if (set[k]) set[k].begge = true;
              else linjer.push((set[k] = { b: b, begge: false }));
            });
            linjer = linjer
              .filter(function (z) {
                return !regelPause(z.b.s.type) && vises(z.b.s);
              })
              .sort(function (p, q) {
                return p.b.s.e.t - q.b.s.e.t;
              });
            if (!linjer.length) return;
            var tider = linjer
              .map(function (z) {
                return R(z.b.s.e.t);
              })
              .filter(function (v, i, a) {
                return a.indexOf(v) === i;
              });
            var txt = linjer
              .map(function (z) {
                var s = z.b.s;
                return (
                  "• " +
                  (z.begge ? "Uanset hvem der vinder" : "Hvis " + (z.b.w === 1 ? x.g.hn : x.g.an) + " vinder") +
                  ": spil på " +
                  s.pick +
                  " mod " +
                  (s.pickHome ? s.e.an : s.e.hn) +
                  " kl. " +
                  R(s.e.t) +
                  " (" +
                  NAVN[s.type] +
                  ") | " +
                  indsats(s.type, s)
                );
              })
              .join("\n");
            j(
              "mul|" + x.g.id,
              "Muligt spil kl. " + tider.join(" / ") + " – spil ikke endnu",
              "Først skal " +
                x.g.hn +
                " – " +
                x.g.an +
                (x.g.st === "inprogress" ? " (i gang)" : " kl. " + R(x.g.t)) +
                " være færdig.\n" +
                txt +
                "\nBliver det et spil, får du en besked om det." +
                link(linjer[0].b.s.e),
              mulMode() === "stille",
            );
          });
        }),
      );
    }
    function sendt(k) {
      return !!(window.__ttAlerted[k] || LS_get("ttAlerted", {})[k]);
    }
    function husk(k) {
      var a = LS_get("ttAlerted", {}),
        nu = Date.now();
      Object.keys(a).forEach(function (x) {
        if (nu - a[x] > 1296e5) delete a[x];
      });
      a[k] = nu;
      window.__ttAlerted[k] = 1;
      LS_set("ttAlerted", a);
    }
    function glem(k) {
      var a = LS_get("ttAlerted", {});
      delete a[k];
      delete window.__ttAlerted[k];
      LS_set("ttAlerted", a);
    }
    // ---------- log og natlig kontrol ----------
    function logSpil(s) {
      var L = LS_get("ttLog", []).filter(function (x) {
        return Date.now() - x.at < 2592e5;
      });
      if (
        L.some(function (x) {
          return x.id === s.e.id && x.type === s.type;
        })
      )
        return;
      L.push({ id: s.e.id, t: s.e.t, type: s.type, pick: s.pick, navn: s.e.hn + " – " + s.e.an, at: Date.now(), pause: regelPause(s.type) ? 1 : 0 });
      LS_set("ttLog", L);
    }
    // Hvorfor var der en pause? Kun til fejlfinding, tredje felt i ttPauser. "stod stille": V er ikke blevet kaldt i over 3 minutter,
    // fx fordi computeren sov, eller Chrome havde sat fanen i stå. Sofascores egen side genindlæser sig selv hver halve time, så den
    // seneste fejl (ttFejl) og det seneste tik (ttTik) gemmes i browseren. Ellers forsvinder årsagen ved genindlæsningen
    var sidstTik = 0,
      foerTik = LS_get("ttTik", 0), // sidste tik på den forrige side
      stille = 0;
    function tik() {
      var nu = Date.now();
      if (sidstTik && nu - sidstTik > 18e4) stille = nu;
      sidstTik = nu;
      LS_set("ttTik", nu);
    }
    function gemFejl(e) {
      LS_set("ttFejl", { t: Date.now(), e: String(e).slice(0, 80) });
    }
    function pauseGrund(fra) {
      var f = LS_get("ttFejl", null);
      if (f && f.t > fra) return f.e;
      if (performance.timeOrigin > fra) return foerTik - fra > 18e4 ? "scanningen hang" : "stod stille, genindlæst";
      return stille > fra ? "stod stille" : "ukendt";
    }
    function hjerteslag(ver) {
      var g = LS_get("ttHeartbeat", null),
        nu = Date.now();
      if (!LS_get("ttEkStart", 0)) LS_set("ttEkStart", nu);
      if (!LS_get("ttLogStart", 0)) LS_set("ttLogStart", nu);
      else if (g && g.t && nu - g.t > 3e5) {
        var P = LS_get("ttPauser", []).filter(function (x) {
          return nu - x[1] < 2592e5;
        });
        P.push([g.t, nu, pauseGrund(g.t)]);
        LS_set("ttPauser", P);
      }
      LS_set("ttHeartbeat", { ver: ver, t: nu, loaded: Math.round(performance.timeOrigin) });
      vagtPing();
    }
    // Vagten: en adresse hos hc-ping.com faar et tomt kald efter hver vellykket scanning.
    // Udebliver kaldene, sender Healthchecks.io selv besked, ogsaa naar computeren er slukket.
    function vagtPing() {
      var a = LS_get("ttVagt", "");
      if (!/^https:\/\/hc-ping\.com\/[0-9a-f-]{36}$/i.test(a)) return Promise.resolve(false);
      try {
        return fetch(a, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }).then(
          function (r) {
            return r.ok;
          },
          function () {
            return false;
          },
        );
      } catch (e) {
        return Promise.resolve(false);
      }
    }
    function dato(ms) {
      return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    }
    function midnat(d) {
      // midnat i Koebenhavn paa datoen d, baade sommer- og vintertid
      var u = Date.parse(d + "T00:00:00Z");
      return dato(u - 72e5) === d ? u - 72e5 : u - 36e5;
    }
    var kontrolNaeste = 0;
    function kontrol() {
      var nu = Date.now(),
        iDag = dato(nu),
        til = midnat(iDag),
        dag = dato(til - 36e5),
        fra = midnat(dag);
      if (nu < til + 108e5 || nu < kontrolNaeste || LS_get("ttKontrol", "") === dag) return;
      var start = LS_get("ttLogStart", nu);
      if (start > til - 36e5) return LS_set("ttKontrol", dag);
      kontrolNaeste = nu + 18e5; // fejler hentningen, proeves der igen om en halv time
      var delvis = start > fra;
      if (delvis) fra = start;
      var dage = [dato(midnat(dag) - 36e5), dag, iDag],
        dagUge = dato(midnat(dag) - 7 * 864e5 + 432e5), // samme doegn en uge foer, til kontrol af egen liste
        lig = [],
        uge = [],
        hentet = [0, 0, 0, 0];
      var opgaver = [];
      [15005, 19041, 15004, 19039].forEach(function (u, k) {
        lig[k] = [];
        dage.forEach(function (d) {
          opgaver.push([u, k, d]);
        });
        opgaver.push([u, k, dagUge]);
      });
      return opgaver
        .reduce(function (foer, o) {
          return foer
            .then(function () {
              return L("/api/v1/unique-tournament/" + o[0] + "/scheduled-events/" + o[2]);
            })
            .then(function (r) {
              if (r && r.events && o[2] === dagUge) uge[o[1]] = r.events;
              else if (r && r.events) {
                lig[o[1]] = lig[o[1]].concat(r.events);
                hentet[o[1]]++;
              }
              return new Promise(function (ok) {
                setTimeout(ok, 5000);
              });
            });
        }, Promise.resolve())
        .then(function () {
          var svar = rapport(
            lig.map(function (ev, k) {
              return samleDubletter(tilKampe(ev, [15005, 19041, 15004, 19039][k]));
            }),
            dag,
            fra,
            til,
            delvis,
          );
          return Promise.resolve()
            .then(function () {
              return dataKontrol(
                lig.map(function (ev, k) {
                  return hentet[k] === 3 ? ev : null;
                }),
                [0, 1, 2, 3].map(function (k) {
                  return uge[k] || null;
                }),
                dag,
                dagUge,
              );
            })
            .catch(function (e) {
              return { fejl: 1, tekst: "\n\n⚠️ Kontrollen af Sofascores data fejlede: " + e };
            })
            .then(function (d) {
              var fejl = svar.fejl + d.fejl;
              b(
                "Kontrol af " + dagMd(dag) + ": " + (fejl ? fejl + (fejl === 1 ? " afvigelse" : " afvigelser") : "alt stemmer"),
                (svar.tekst + d.tekst).slice(0, 3900), // Telegram tager hoejst 4096 tegn
                true,
              );
            });
        })
        .catch(function () {});
    }
    function rapport(lig, dag, fra, til, delvis) {
      var F = {},
        G = {},
        kendt = {},
        mangler = [],
        slukket = [],
        forkerte = [],
        skjulte = {};
      lig.forEach(function (ev, k) {
        if (k === 3) ev = lpSammeId(ev);
        if (k === 1) ev = lpSammeId(teRet(ev), LS_get("ttTEny", {}));
        ev.forEach(function (e) {
          kendt[e.id] = e;
        });
        // dagen er forbi: kampe, der aldrig gik i gang, blev ikke spillet. Det samme gaelder walkover (en vinder, men ingen saet).
        var spillet = ev.filter(function (e) {
          return e.st !== "notstarted" && !(B(e) && !e.hc && !e.ac);
        });
        facit(spillet, k, fra / 1e3, til / 1e3).forEach(function (s) {
          // TT Elite ② blev foerst meldt fra den dag, 9.5.0 blev installeret
          if (!vises(s)) return void (skjulte[s.e.id + s.pick] = 1);
          if (s.type === "EK" && s.e.t * 1e3 < LS_get("ttEkStart", 0) + 6e5) return;
          if (sendt("gl|" + s.e.id)) return; // resultatet kom saa sent, at kampen var spillet
          F[s.e.id + s.type] = s;
        });
      });
      LS_get("ttLog", []).forEach(function (x) {
        G[x.id + x.type] = x;
      });
      var P = LS_get("ttPauser", []);
      // samme spil kan staa under to regler (TT Elite E32 og ②)
      var samme = function (id, pick, L) {
        return Object.keys(L).some(function (k) {
          return String(L[k].e ? L[k].e.id : L[k].id) === String(id) && L[k].pick === pick;
        });
      };
      Object.keys(F).forEach(function (k) {
        if (samme(F[k].e.id, F[k].pick, G)) return;
        var s = F[k],
          t = s.e.t * 1e3 - 3e5,
          linje = R(s.e.t) + " " + NAVN[s.type] + ": " + s.pick + " (" + s.e.hn + " – " + s.e.an + ")";
        (P.some(function (p) {
          return p[0] < t && p[1] > t;
        })
          ? slukket
          : mangler
        ).push(linje);
      });
      Object.keys(G).forEach(function (k) {
        var x = G[k],
          e = kendt[x.id];
        if (x.type === "SD" || !vises(x)) return; // Setka ① udgik i 9.5.0
        if (x.t * 1e3 < fra || x.t * 1e3 >= til || !e || !B(e)) return;
        if (!samme(x.id, x.pick, F) && !skjulte[x.id + x.pick]) forkerte.push(R(x.t) + " " + NAVN[x.type] + ": " + x.pick + " (" + x.navn + ")");
      });
      var n = Object.keys(F).length,
        fejl = mangler.length + slukket.length + forkerte.length;
      var liste = function (navn, a) {
        return a.length ? "\n" + navn + " (" + a.length + "):\n" + a.slice(0, 12).join("\n") + (a.length > 12 ? "\n…" : "") : "";
      };
      LS_set("ttKontrol", dag);
      var holdt = Object.keys(G).filter(function (k) {
        return G[k].pause && G[k].t * 1e3 >= fra && G[k].t * 1e3 < til;
      }).length;
      return {
        fejl: fejl,
        tekst:
          n +
          " spil efter reglerne" +
          (delvis ? " fra kl. " + R(fra / 1e3) : "") +
          ", " +
          (n - mangler.length - slukket.length) +
          " blev " +
          (holdt ? "fundet" : "meldt") +
          " rigtigt." +
          (holdt ? " " + holdt + " blev holdt tilbage, fordi reglen er på pause." : "") +
          liste("Ikke meldt, scanneren var slukket", slukket) +
          liste("Ikke meldt, mulig fejl i scanneren", mangler) +
          liste("Meldt, men passer ikke med reglerne", forkerte),
      };
    }

    // ---------- 9.11: egen resultatliste, kontrol af Sofascores data og pause ved spring ----------
    // Sofascore overskriver nogle puljekampe med finalen mellem de samme to (opdaget 24/12 2026). Derfor gemmes hver
    // kamp her, foerste gang den ses, i IndexedDB "tt_resultater" i browseren. Ingen af delene maa kunne stoppe
    // beskederne om spil: fejl faar kun kontrollen til at sige, at den ikke virker.
    // kampe: { n: noegle, id, k: liga, t, h, a, hn, an, w, hc, ac, s: saet, igang: set i gang, at: set faerdig, nat: 1 = foerst hentet
    //          om natten, foer: [w, hc, ac, tid] rettet inden for 30 min., kontrol: "vaek" | "aendret" | "overskrevet" }
    // spil:  { n: "<kamp-id>|<regel>", id, type, k, t, pick, hjemme, hn, an, at, od: [hjemme, ude], odSidst, pause, res, slut,
    //          start: kampens seneste starttid, forlob: { ds|mb|be|ch|ub: [[sekunder, odds paa vores spiller, odds paa modstanderen]] } }
    var UID = [15005, 19041, 15004, 19039],
      LIGANAVN = ["TT Cup", "TT Elite", "Setka", "Liga Pro"],
      LAAST = 18e5; // rettelser de foerste 30 min. er almindelige; en finale mellem de samme to er aldrig faerdig saa hurtigt
    var resDB = null,
      resFejl = "",
      kampIdx = {},
      spilIdx = {},
      tjekker = false;
    function idb(q) {
      return new Promise(function (ok, fejl) {
        q.onsuccess = function () {
          ok(q.result);
        };
        q.onerror = function () {
          fejl(q.error);
        };
      });
    }
    function aabnResultater() {
      if (typeof indexedDB === "undefined") return void (resFejl = "browseren har ingen database");
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      } catch (e) {}
      var db;
      new Promise(function (ok, fejl) {
        var q = indexedDB.open("tt_resultater", 1);
        q.onupgradeneeded = function () {
          q.result.createObjectStore("kampe", { keyPath: "n" }).createIndex("t", "t");
          q.result.createObjectStore("spil", { keyPath: "n" }).createIndex("t", "t");
        };
        q.onsuccess = function () {
          ok(q.result);
        };
        q.onerror = function () {
          fejl(q.error);
        };
      })
        .then(function (d) {
          db = d;
          var x = db.transaction(["kampe", "spil"]),
            fra = IDBKeyRange.lowerBound(Date.now() / 1e3 - 3456e2);
          return Promise.all([idb(x.objectStore("kampe").index("t").getAll(fra)), idb(x.objectStore("spil").index("t").getAll(fra))]);
        })
        .then(function (r) {
          r[0].forEach(function (x) {
            kampIdx[x.n] = x;
          });
          r[1].forEach(function (x) {
            spilIdx[x.n] = x;
          });
          resDB = db;
        })
        .catch(function (e) {
          resFejl = String(e);
        });
    }
    function gemPoster(lager, poster) {
      if (!poster.length || !resDB) return Promise.resolve();
      return new Promise(function (ok, fejl) {
        var x = resDB.transaction(lager, "readwrite");
        poster.forEach(function (p) {
          x.objectStore(lager).put(p);
        });
        x.oncomplete = function () {
          resFejl = "";
          ok();
        };
        x.onerror = x.onabort = function () {
          fejl(x.error);
        };
      });
    }
    function fejlet(e) {
      resFejl = String(e);
    }
    // Faar en faerdig kamp et nyt tidspunkt, er det en anden kamp under samme id. Saa faar den sin egen plads.
    function kampNoegle(e) {
      var x = kampIdx[e.id];
      if (!x || !x.at || Math.abs(x.t - e.t) <= 1800) return String(e.id);
      return (
        Object.keys(kampIdx).filter(function (n) {
          return n.indexOf(e.id + "/") === 0 && Math.abs(kampIdx[n].t - e.t) <= 1800;
        })[0] || e.id + "/" + e.t
      );
    }
    function kampPost(e, k) {
      return { n: kampNoegle(e), id: e.id, k: k, t: e.t, h: e.h, a: e.a, hn: e.hn, an: e.an };
    }
    function faerdig(e) {
      return B(e) && !!(e.hc || e.ac);
    }
    function harSpil(id) {
      return Object.keys(spilIdx).some(function (n) {
        return n.indexOf(id + "|") === 0;
      });
    }
    // Efter hver scanning: gem kampe, der er i gang eller lige er blevet faerdige
    function gemKampe(ligaer) {
      if (!resDB) return;
      var nu = Date.now(),
        ud = [];
      ligaer.forEach(function (l, k) {
        l.forEach(function (e) {
          if (e.st !== "inprogress" && !faerdig(e)) return;
          if (e.alle && !harSpil(e.id)) return;
          var n = kampNoegle(e),
            x = kampIdx[n];
          if (e.st === "inprogress") {
            if (x) return;
            x = kampPost(e, k);
            x.igang = nu;
          } else if (!x || !x.at) {
            x = Object.assign(x || {}, kampPost(e, k), { w: e.w, hc: e.hc, ac: e.ac, s: e.s, at: nu });
          } else {
            if (x.w === e.w && x.hc === e.hc && x.ac === e.ac && x.h === e.h) return;
            if (!e.ret && (x.nat || nu - x.at > LAAST)) return; // laast: natkontrollen melder forskellen
            x.foer = x.foer || [x.w, x.hc, x.ac, nu];
            if (e.ret && x.w !== e.w)
              Object.keys(spilIdx).forEach(function (m) {
                if (spilIdx[m].id === e.id) delete spilIdx[m].res; // afgoeres igen efter ligaens resultat
              });
            Object.assign(x, kampPost(e, k), { w: e.w, hc: e.hc, ac: e.ac, s: e.s });
          }
          kampIdx[n] = x;
          ud.push(x);
        });
      });
      Object.keys(kampIdx).forEach(function (n) {
        if (kampIdx[n].t * 1e3 < nu - 3456e5) delete kampIdx[n];
      });
      gemPoster("kampe", ud).catch(fejlet);
      afgoerSpil();
    }
    // Hvert spil efter reglerne gemmes med odds, da beskeden blev sendt, og de sidste odds foer kampstart
    function gemSpil(s, ligaer) {
      if (!resDB) return;
      var n = s.e.id + "|" + s.type,
        x = spilIdx[n],
        od = (s.o && s.o.pre) || null;
      if (x) {
        if (s.e.st !== "notstarted") return;
        var skift = x.hn !== s.e.hn || x.an !== s.e.an;
        if ([x.hn, x.an].sort().join() !== [s.e.hn, s.e.an].sort().join()) delete x.forlob; // odds mod en anden modstander
        var priser = gemPriser(s, x),
          nyOd = od && !(x.odSidst && x.odSidst.join() === od.join());
        var forlob = gemForlob(s, x);
        if (!priser && !nyOd && !skift && !forlob) return;
        x.hn = s.e.hn;
        x.an = s.e.an;
        if (nyOd) x.odSidst = od;
      } else {
        x = {
          n: n,
          id: s.e.id,
          type: s.type,
          t: s.e.t,
          pick: s.pick,
          hjemme: s.pickHome ? 1 : 0,
          hn: s.e.hn,
          an: s.e.an,
          at: Date.now(),
          od: od,
          odSidst: od,
        };
        ligaer.forEach(function (l, k) {
          if (l.indexOf(s.e) >= 0) x.k = k;
        });
        gemPriser(s, x);
        gemForlob(s, x);
        if (!vises(s)) x.skjult = 1;
        else if (regelPause(s.type)) x.pause = 1;
      }
      spilIdx[n] = x;
      gemPoster("spil", [x]).catch(fejlet);
    }
    function afgoerSpil() {
      var nu = Date.now(),
        ud = [];
      Object.keys(spilIdx).forEach(function (n) {
        var x = spilIdx[n];
        if (x.res == null) {
          var g = [kampIdx[x.id]]
            .concat(
              Object.keys(kampIdx)
                .filter(function (m) {
                  return m.indexOf(x.id + "/") === 0;
                })
                .map(function (m) {
                  return kampIdx[m];
                }),
            )
            .filter(function (g) {
              return g && g.at && Math.abs(g.t - x.t) <= 7200 && (g.nat || nu - g.at > LAAST);
            })[0];
          // pick er et navn, saa byttes hjemme og ude, er det stadig den rigtige spiller, der afgoeres
          if (g && (x.pick === g.hn || x.pick === g.an)) {
            x.res = (g.w === 1) === (x.pick === g.hn) ? 1 : 0;
            x.slut = g.hc + "-" + g.ac;
            ud.push(x);
          }
        }
        if (x.t * 1e3 < nu - 3456e5) delete spilIdx[n];
      });
      if (ud.length) gemPoster("spil", ud).then(tjekRegler).catch(fejlet);
    }

    // --- pause ved spring ---
    // Hvor tit hver regel vinder i de data, der ikke er ramt af fejlen (alle kampe, uanset odds)
    var NORMAL = {
      R1: 0.631,
      R2: 0.549,
      OPG: 0.685,
      E32: 0.6,
      EK: 0.584,
      S5: 0.7,
      SR32: 0.577,
      LS: 0.456,
      LR1: 0.592,
      LS5: 0.66,
      LR30: 0.62,
      LH: 0.65,
      LV: 0.64,
    };
    function gruppe(type) {
      return type === "G02" || type === "G21" ? "OPG" : type;
    }
    function gruppeNavn(g) {
      return g === "OPG" ? "Opgiverspil" : NAVN[g];
    }
    function regelPause(type) {
      return LS_get("ttRegelPause", {})[gruppe(type)] || null;
    }
    // CUSUM til begge sider: summen vokser, naar resultaterne ligner en regel, der vinder 15 procentpoint mere eller mindre
    // end normalt, og falder ellers. Simuleret: et spring paa 17 point fanges typisk efter ca. 75 spil, og en regel uden
    // spring bliver i gennemsnit sat paa pause ved en fejl en gang pr. ca. 3.500 spil.
    function spring(p, resultater) {
      var sider = [Math.min(0.97, p + 0.15), Math.max(0.03, p - 0.15)].map(function (q) {
        return { v: Math.log(q / p), t: Math.log((1 - q) / (1 - p)), sum: 0, n: 0, vundet: 0 };
      });
      for (var i = 0; i < resultater.length; i++)
        for (var j = 0; j < 2; j++) {
          var s = sider[j];
          s.sum += resultater[i] ? s.v : s.t;
          s.n++;
          s.vundet += resultater[i];
          if (s.sum <= 0) s.sum = s.n = s.vundet = 0;
          if (s.sum > 5.5) return { op: j === 0, n: s.n, vundet: s.vundet, fra: i - s.n + 1 };
        }
      return null;
    }
    function tjekRegler() {
      if (tjekker || !resDB) return Promise.resolve();
      tjekker = true;
      return idb(resDB.transaction("spil").objectStore("spil").getAll())
        .then(function (alt) {
          var fra = LS_get("ttRegelFra", {}),
            G = {};
          alt.forEach(function (x) {
            var g = gruppe(x.type);
            if (x.res != null && NORMAL[g] && x.t * 1e3 >= (fra[g] || 0)) (G[g] = G[g] || []).push(x);
          });
          Object.keys(G).forEach(function (g) {
            if (regelPause(g) || KUN_TAEL[g]) return;
            var L = G[g].sort(function (x, y) {
                return x.t - y.t || x.id - y.id;
              }),
              r = spring(
                NORMAL[g],
                L.map(function (x) {
                  return x.res;
                }),
              );
            if (r) saetPause(g, r, L[r.fra].t);
          });
        })
        .catch(fejlet)
        .then(function () {
          tjekker = false;
        });
    }
    function saetPause(g, r, siden) {
      var P = LS_get("ttRegelPause", {}),
        time = +new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Copenhagen", hour: "2-digit" }).slice(0, 2),
        d = dato(siden * 1e3);
      P[g] = { at: Date.now() };
      LS_set("ttRegelPause", P);
      b(
        "⏸ " + gruppeNavn(g) + " er sat på pause",
        "Reglen har vundet " +
          r.vundet +
          " af " +
          r.n +
          " spil siden " +
          d.slice(8) +
          "." +
          d.slice(5, 7) +
          ". (" +
          Math.round((100 * r.vundet) / r.n) +
          " %). Normalt vinder den ca. " +
          Math.round(100 * NORMAL[g]) +
          " %.\n" +
          (r.op ? "Så stort et spring opad kan være en fejl i data." : "Så stort et fald kan være en fejl i data, eller at mønstret er holdt op.") +
          "\n\nDu får ingen beskeder om reglen, før du starter den igen. Spillene bliver stadig gemt i resultatlisten.",
        time < 8 || time >= 23,
        null,
        [[{ text: "▶️ Start " + gruppeNavn(g) + " igen", callback_data: "p|" + g }]],
      );
      visPauser();
    }
    function startRegel(g) {
      var P = LS_get("ttRegelPause", {}),
        F = LS_get("ttRegelFra", {});
      if (!P[g]) return false;
      delete P[g];
      F[g] = Date.now(); // der taelles forfra
      LS_set("ttRegelFra", F);
      LS_set("ttRegelPause", P);
      visPauser();
      return true;
    }
    function visPauser() {
      var felt = document.getElementById("tt9-pauser");
      if (!felt) return;
      felt.textContent = "";
      Object.keys(LS_get("ttRegelPause", {})).forEach(function (g) {
        var kn = document.createElement("button");
        kn.textContent = "⏸ " + gruppeNavn(g) + " er på pause. Start igen";
        kn.onclick = function () {
          startRegel(g);
        };
        felt.appendChild(kn);
      });
    }

    // --- natlig kontrol af Sofascores data ---
    // Finder puljerne og siger, om hver af dem har alle sine kampe. En hel pulje har 8 kampe med 4 spillere, 12 med 5
    // (alle mod alle plus finale og bronze) og 15 med 6 i Setka (kun alle mod alle).
    function puljer(ev, k) {
      var sidst = {},
        by = {},
        E = [],
        brugt = {},
        ud = [];
      ev.slice()
        .sort(function (x, y) {
          return x.t - y.t || x.id - y.id;
        })
        .forEach(function (g) {
          var n = I(g),
            foer = sidst[n];
          sidst[n] = g.t;
          if (foer !== undefined && g.t - foer <= 900) return; // samme kamp med to id'er
          E.push(g);
          [g.h, g.a].forEach(function (p) {
            (by[p] = by[p] || []).push(g);
          });
        });
      var antal = function (L, f) {
        var s = {};
        L.forEach(function (g) {
          s[f(g)] = 1;
        });
        return Object.keys(s).length;
      };
      var navne = function (L) {
        var s = {};
        L.forEach(function (g) {
          s[g.h] = g.hn;
          s[g.a] = g.an;
        });
        return Object.keys(s).map(function (p) {
          return s[p];
        });
      };
      E.forEach(function (e) {
        if (brugt[e.id]) return;
        var S = {};
        S[e.h] = S[e.a] = 1;
        [e.h, e.a].forEach(function (p) {
          by[p].forEach(function (g) {
            if (g.t > e.t && g.t < e.t + 9000 && !brugt[g.id]) S[g.h] = S[g.a] = 1;
          });
        });
        if (Object.keys(S).length !== 4) return;
        var L = E.filter(function (g) {
          return g.t >= e.t && g.t < e.t + 16200 && S[g.h] && S[g.a] && !brugt[g.id];
        });
        if (L.length < 6 || L.length > 8 || antal(L, I) !== 6) return;
        var c = {},
          f = L.slice(0, 4);
        f.forEach(function (g) {
          c[g.h] = (c[g.h] || 0) + 1;
          c[g.a] = (c[g.a] || 0) + 1;
        });
        if (
          antal(f, I) !== 4 ||
          Object.keys(S).some(function (p) {
            return c[p] !== 2;
          })
        )
          return;
        L.forEach(function (g) {
          brugt[g.id] = 1;
        });
        ud.push({ t: L[0].t, navne: navne(L), n: L.length, skal: 8 });
      });
      // resten: grupper af kampe, hvor spillerne haenger sammen med under 2 timer mellem en spillers kampe
      var R = E.filter(function (g) {
          return !brugt[g.id];
        }),
        far = R.map(function (_, i) {
          return i;
        }),
        rod = function (i) {
          while (far[i] !== i) i = far[i];
          return i;
        },
        ls = {},
        G = {};
      R.forEach(function (g, i) {
        [g.h, g.a].forEach(function (p) {
          if (ls[p] !== undefined && g.t - R[ls[p]].t < 7200) far[rod(i)] = rod(ls[p]);
          ls[p] = i;
        });
      });
      R.forEach(function (g, i) {
        (G[rod(i)] = G[rod(i)] || []).push(g);
      });
      Object.keys(G).forEach(function (r) {
        var L = G[r],
          m = navne(L).length;
        if (m === 5 && L.length >= 10 && L.length <= 12 && antal(L, I) === 10) ud.push({ t: L[0].t, navne: navne(L), n: L.length, skal: 12 });
        if (m === 6 && k === 2 && L.length >= 13 && L.length <= 15) ud.push({ t: L[0].t, navne: navne(L), n: L.length, skal: 15 });
      });
      return ud.sort(function (x, y) {
        return x.t - y.t;
      });
    }
    // chancen for mindst x ud af n, naar hver har chancen p
    function hale(x, n, p) {
      var led = Math.pow(1 - p, n),
        sum = 0;
      for (var i = 0; i < n; i++) {
        if (i < x) sum += led;
        led *= (((n - i) / (i + 1)) * p) / (1 - p);
      }
      return x > n ? 0 : x <= 0 ? 1 : Math.max(0, 1 - sum);
    }
    function dagMd(d) {
      return d.slice(8) + "." + d.slice(5, 7) + ".";
    }
    function kortKamp(x) {
      return R(x.t) + " " + x.hn + " – " + x.an + (x.at ? " " + x.hc + "-" + x.ac : "");
    }
    // Sammenligner egen liste for et doegn med det, Sofascore viser nu. udfyld: gem ogsaa de kampe, der ikke blev set live
    // 9.45: en kamp fra ligaens egen side har eget nummer, og det kan spillerne ogsaa have. Sofascores udgave findes paa navnene.
    // Svaret er { g, hc, ac } med resultatet set fra vores hjemmespiller
    function ejTvilling(x, L) {
      var navn = function (p, q) {
        return sammeNavn(p, q) || sammeNavn(q, p);
      };
      return L.map(function (g) {
        var lige = (g.h === x.h && g.a === x.a) || (navn(g.hn, x.hn) && navn(g.an, x.an)),
          omv = (g.h === x.a && g.a === x.h) || (navn(g.hn, x.an) && navn(g.an, x.hn));
        return Math.abs(g.t - x.t) < 1500 && (lige || omv) ? { g: g, hc: lige ? g.hc : g.ac, ac: lige ? g.ac : g.hc } : null;
      })
        .filter(Boolean)
        .sort(function (p, q) {
          return Math.abs(p.g.t - x.t) - Math.abs(q.g.t - x.t);
        })[0];
    }
    function sammenlign(lister, dag, udfyld) {
      var fra = midnat(dag) / 1e3,
        til = midnat(dato(midnat(dag) + 1296e5)) / 1e3,
        nu = Date.now();
      return idb(
        resDB
          .transaction("kampe")
          .objectStore("kampe")
          .index("t")
          .getAll(IDBKeyRange.bound(fra, til, false, true)),
      ).then(function (egne) {
        var ud = { afvig: [], fulgt: 0, ialt: 0 },
          ret = [],
          har = {};
        egne.forEach(function (x) {
          har[x.id] = 1;
        });
        lister.forEach(function (L, k) {
          if (!L) return;
          var nyt = {},
            raaId = {},
            aflyst = {},
            par = {},
            raa = tilKampe(L, UID[k]),
            hent = samleDubletter(raa);
          if (k === 1) hent = teRet(hent);
          if (k === 3) hent = lpRet(lpSammeId(hent));
          L.forEach(function (e) {
            if (e.status && (e.status.type === "canceled" || e.status.type === "postponed")) aflyst[e.id] = 1;
          });
          // raekker gemt foer 9.16 har dubletternes egne id'er
          raa.forEach(function (g) {
            nyt[g.id] = g;
            raaId[g.id] = g;
          });
          hent.forEach(function (g) {
            nyt[g.id] = g;
            (par[I(g)] = par[I(g)] || []).push(g);
          });
          egne.forEach(function (x) {
            if (x.k !== k) return;
            if (x.at && !x.nat) ud.fulgt++;
            var g = nyt[x.id],
              hvad = "",
              ej = x.id >= EGNE;
            if (ej) {
              var T = ejTvilling(x, hent);
              g = T && T.g;
              if (g) har[g.id] = 1;
              if (g && x.at && faerdig(g) && (x.hc !== T.hc || x.ac !== T.ac)) hvad = "aendret";
            } else if (g && raaId[x.id] && x.h !== g.h && x.h === raaId[x.id].h) g = raaId[x.id];
            if (ej && (!g || x.at || !faerdig(g))) {
              // Sofascore har den ikke, eller resultatet er sammenlignet
            } else if (!g) {
              var tvilling = (par[I(x)] || []).some(function (y) {
                return Math.abs(y.t - x.t) <= 900;
              });
              if (!aflyst[x.id] && !tvilling) hvad = "vaek";
            } else if (x.at && Math.abs(g.t - x.t) > 1800) hvad = "overskrevet";
            else if (faerdig(g)) {
              if (!x.at) {
                Object.assign(x, { t: g.t, h: g.h, a: g.a, hn: g.hn, an: g.an, w: g.w, hc: g.hc, ac: g.ac, at: nu, nat: 1 });
                ret.push(x);
              } else if (
                M(x) !== M(g) ||
                Math.max(x.hc, x.ac) !== Math.max(g.hc, g.ac) ||
                Math.min(x.hc, x.ac) !== Math.min(g.hc, g.ac) ||
                x.h !== g.h
              )
                hvad = "aendret";
            }
            if (!hvad) return;
            x.kontrol = hvad;
            ret.push(x);
            ud.afvig.push(
              LIGANAVN[k] +
                " " +
                kortKamp(x) +
                (hvad === "vaek"
                  ? " er væk"
                  : hvad === "overskrevet"
                    ? " er erstattet af en kamp kl. " + R(g.t)
                    : " står nu som " + g.hn + " – " + g.an + " " + g.hc + "-" + g.ac),
            );
          });
          // samme kamp kan staa med to id'er, saa der taelles paa par og tid
          var talt = {};
          hent.forEach(function (g) {
            if (!faerdig(g) || g.t < fra || g.t >= til) return;
            if (
              !(talt[I(g)] || []).some(function (t) {
                return Math.abs(t - g.t) <= 900;
              })
            )
              ud.ialt++;
            (talt[I(g)] = talt[I(g)] || []).push(g.t);
            if (udfyld && !har[g.id]) {
              var p = kampPost(g, k);
              p.n = String(g.id);
              ret.push(Object.assign(p, { w: g.w, hc: g.hc, ac: g.ac, at: nu, nat: 1 }));
            }
          });
        });
        ret.forEach(function (x) {
          if (x.t * 1e3 > nu - 3456e5) kampIdx[x.n] = x;
        });
        return gemPoster("kampe", ret).then(function () {
          return ud;
        });
      });
    }
    // Teksten om data i den natlige besked. raa[k] er de tre doegns liste, uge[k] doegnet en uge foer, begge null, hvis de ikke kom.
    function dataKontrol(raa, uge, dag, dagUge) {
      var linjer = [],
        mangler = [],
        advar = 0,
        H = LS_get("ttPuljer", {}),
        til = midnat(dag) / 1e3 + 64800; // puljer, der begyndte foer kl. 18, er faerdige nu. Resten taelles i morgen
      H[dag] = {};
      raa.forEach(function (L, k) {
        if (!L) return void linjer.push(LIGANAVN[k] + ": listen kunne ikke hentes");
        var ev = samleDubletter(tilKampe(L, UID[k])).filter(faerdig),
          fra = midnat(dag) / 1e3,
          kampe = ev.filter(function (g) {
            return g.t >= fra && g.t < fra + 86400;
          }).length,
          foer = Object.keys(H)
            .filter(function (d) {
              return d < dag && H[d][k];
            })
            .sort()
            .slice(-14)
            .map(function (d) {
              return H[d][k][0];
            })
            .sort(function (x, y) {
              return x - y;
            }),
          normalt = foer.length >= 5 ? foer[foer.length >> 1] : 0,
          faa = normalt > 20 && kampe < 0.6 * normalt,
          tekst = LIGANAVN[k] + ": " + kampe + " kampe" + (faa ? " (normalt ca. " + normalt + ") ⚠️" : "");
        if (faa) advar++;
        H[dag][k] = [kampe, 0, 0];
        if (k !== 1) {
          var P = puljer(ev, k).filter(function (p) {
              return p.t >= til - 86400 && p.t < til;
            }),
            uden = P.filter(function (p) {
              return p.skal === 8 && p.n === 6;
            }).length,
            en = P.filter(function (p) {
              return p.n < p.skal && !(p.skal === 8 && p.n === 6);
            });
          H[dag][k] = [kampe, P.length, en.length];
          // samlet for op til 7 doegn
          var n7 = 0,
            en7 = 0;
          Object.keys(H)
            .sort()
            .slice(-7)
            .forEach(function (d) {
              if (H[d][k]) {
                n7 += H[d][k][1];
                en7 += H[d][k][2];
              }
            });
          // i data uden fejlen mangler 2-6 % af puljerne en kamp
          var slemt = hale(en.length, P.length, 0.06) < 0.002 || hale(en7, n7, 0.06) < 0.0005;
          if (slemt) advar++;
          tekst +=
            ", " +
            (P.length - uden - en.length) +
            " af " +
            P.length +
            " puljer hele" +
            (uden ? ", " + uden + " uden finaler" : "") +
            (en.length ? ", " + en.length + " mangler kampe" : "") +
            (slemt ? " ⚠️ flere end normalt" : "");
          en.slice(0, 4).forEach(function (p) {
            mangler.push(LIGANAVN[k] + " " + R(p.t) + ": " + p.navne.join(", ") + " (" + p.n + " af " + p.skal + ")");
          });
          if (en.length > 4) mangler.push(LIGANAVN[k] + ": " + (en.length - 4) + " mere");
        }
        linjer.push(tekst);
      });
      Object.keys(H)
        .sort()
        .slice(0, -35)
        .forEach(function (d) {
          delete H[d];
        });
      LS_set("ttPuljer", H);
      var egen = resDB
        ? sammenlign(raa, dag, true).then(function (x) {
            return sammenlign(uge, dagUge).then(function (y) {
              var a = x.afvig,
                c = y.afvig.map(function (l) {
                  return dagMd(dagUge) + " " + l;
                });
              return {
                tekst: "Egen liste: " + x.fulgt + " af " + x.ialt + " kampe fulgt live",
                afvig: a.concat(c),
              };
            });
          })
        : Promise.resolve({ tekst: "⚠️ Resultatlisten virker ikke på denne computer (" + (resFejl || "ikke klar") + ")", afvig: [] });
      return egen
        .catch(function (e) {
          fejlet(e);
          return { tekst: "⚠️ Resultatlisten kunne ikke kontrolleres (" + resFejl + ")", afvig: [] };
        })
        .then(function (x) {
          var P = Object.keys(LS_get("ttRegelPause", {})).map(gruppeNavn);
          return {
            fejl: advar + x.afvig.length,
            tekst:
              "\n\nSofascores data (puljer fra kl. 18 til 18)\n" +
              linjer.join("\n") +
              "\n" +
              x.tekst +
              (x.afvig.length
                ? "\nÆndret hos Sofascore efter kampen (" +
                  x.afvig.length +
                  "):\n" +
                  x.afvig.slice(0, 10).join("\n") +
                  (x.afvig.length > 10 ? "\n…" : "")
                : "") +
              (mangler.length ? "\nPuljer, der mangler kampe:\n" + mangler.join("\n") : "") +
              (P.length ? "\n⏸ På pause: " + P.join(", ") : ""),
          };
        });
    }
    // Henter listen som CSV til Excel (semikolon og decimalkomma)
    function hentCsv(kunSpil) {
      if (!resDB) return void alert("Resultatlisten er ikke klar: " + (resFejl || "prøv igen om lidt"));
      var x = resDB.transaction(["kampe", "spil"]);
      Promise.all([idb(x.objectStore("kampe").index("t").getAll()), idb(x.objectStore("spil").index("t").getAll())]).then(function (r) {
        var felt = function (v) {
            v = v == null ? "" : String(v);
            if (/^[=+\-@]/.test(v)) v = "'" + v;
            return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
          },
          tal = function (v) {
            return v ? v.toFixed(2).replace(".", ",") : "";
          },
          kl = function (t) {
            return [dato(t * 1e3), R(t).replace(".", ":")];
          },
          raekker = kunSpil
            ? [
                ["dato", "tid", "liga", "hjemme", "ude", "regel", "spil paa", "odds ved besked", "sidste odds", "resultat", "vundet", "ikke meldt"],
              ].concat(
                r[1].map(function (s) {
                  var i = s.hjemme ? 0 : 1;
                  return kl(s.t).concat([
                    LIGANAVN[s.k],
                    s.hn,
                    s.an,
                    NAVN[s.type],
                    s.pick,
                    tal(s.od && s.od[i]),
                    tal(s.odSidst && s.odSidst[i]),
                    s.slut ? s.slut.replace("-", "–") : "",
                    s.res == null ? "" : s.res ? "ja" : "nej",
                    s.pause ? "paa pause" : s.skjult ? "taelles kun" : "",
                  ]);
                }),
              )
            : [["dato", "tid", "liga", "kamp-id", "hjemme", "ude", "resultat", "saet", "fulgt live", "kontrol"]].concat(
                r[0]
                  .filter(function (g) {
                    return g.at;
                  })
                  .map(function (g) {
                    return kl(g.t).concat([
                      LIGANAVN[g.k],
                      g.id,
                      g.hn,
                      g.an,
                      g.hc + "–" + g.ac,
                      (g.s || [])
                        .map(function (z) {
                          return z.join(":");
                        })
                        .join(" "),
                      g.nat ? "nej" : "ja",
                      g.kontrol || "",
                    ]);
                  }),
              ),
          a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob(
            [
              "\ufeff" +
                raekker
                  .map(function (z) {
                    return z.map(felt).join(";");
                  })
                  .join("\r\n"),
            ],
            { type: "text/csv" },
          ),
        );
        a.download = (kunSpil ? "spil-" : "kampe-") + dato(Date.now()) + ".csv";
        a.click();
        setTimeout(function () {
          URL.revokeObjectURL(a.href);
        }, 6e4);
      }, fejlet);
    }

    // TT Elite ②: spilleren tabte det seneste moede 2-3 tidligere i dag og har spillet senest af de to (kortest pause).
    // Dagen er spillerens kampe med under 4 timer imellem. E32 har forrang.
    function eliteOmkamp(liste, e32) {
      var nu = NOW() / 1e3,
        by = {},
        ud = [];
      liste.forEach(function (g) {
        [g.h, g.a].forEach(function (p) {
          (by[p] = by[p] || []).push(g);
        });
      });
      // dagens tidligere kampe, nyeste foerst
      var dagens = function (p, e) {
        var r = [],
          foer = by[p].filter(function (g) {
            return g.t < e.t;
          });
        for (var j = foer.length - 1; j >= 0 && (r.length ? r[r.length - 1].t : e.t) - foer[j].t < 14400; j--) r.push(foer[j]);
        return r;
      };
      liste.forEach(function (e) {
        if ((e.st !== "notstarted" && e.st !== "inprogress") || e.t > nu + 10800) return;
        if (
          e32.some(function (s) {
            return s.e.id === e.id;
          })
        )
          return;
        var H = dagens(e.h, e),
          A = dagens(e.a, e),
          m = H.filter(function (g) {
            return I(g) === I(e);
          })[0];
        if (!m || !A.length || !B(m)) return;
        var tabt = Math.min(m.hc, m.ac);
        if (tabt !== 2 && tabt !== 1) return;
        var hjemme = M(m) !== e.h,
          forspring = hjemme ? H[0].t - A[0].t : A[0].t - H[0].t;
        if (forspring > 600)
          ud.push({
            e: e,
            type: tabt === 2 ? "EK" : "EL", // efter 1-3 taelles den kun
            pick: hjemme ? e.hn : e.an,
            pickHome: hjemme,
            firstTxt: m.hn + " " + m.hc + "-" + m.ac + " " + m.an,
          });
      });
      return ud;
    }

    // Spillerens kampe i dag foer e, nyeste foerst: under 4 timer imellem, uden walkover og uden samme kamp med to id'er
    function dagensKampe(liste, p, e) {
      var r = [],
        sidst = e.t;
      liste
        .filter(function (g) {
          return (g.h === p || g.a === p) && g.id !== e.id && g.t < e.t - 300 && !(B(g) && !g.hc && !g.ac);
        })
        .sort(function (x, y) {
          return y.t - x.t || y.id - x.id;
        })
        .every(function (g) {
          if (sidst - g.t >= 14400) return false;
          if (!r.length || I(r[r.length - 1]) !== I(g) || sidst - g.t > 900) r.push(g);
          sidst = g.t;
          return true;
        });
      return r;
    }
    // Setka ③: har vores spiller spillet sin sidste kamp mere end 10 min. foer modstanderens, er fordelen vaek
    function laengstHvile(liste, e, hjemme) {
      var os = dagensKampe(liste, hjemme ? e.h : e.a, e)[0],
        dem = dagensKampe(liste, hjemme ? e.a : e.h, e)[0];
      return !!os && !!dem && dem.t - os.t > 600;
    }
    // Liga Pro Ⓕ: udespilleren vandt sin sidste kamp i dag 3-0, og hjemmespilleren tabte sin 0-3. Kampe, der hoerer til de
    // andre regler (sidste puljerunde, 3 mod 3 kampe, omkamp efter 3-0), er ikke med.
    function erUdeSejr(liste, e) {
      var H = dagensKampe(liste, e.h, e),
        A = dagensKampe(liste, e.a, e);
      if (!H.length || !A.length || !H.concat(A).every(B)) return false; // vent, til de tidligere kampe er slut
      var m = A.filter(function (g) {
          return I(g) === I(e);
        })[0],
        nul = function (g) {
          return Math.min(g.hc, g.ac) === 0 && Math.max(g.hc, g.ac) === 3;
        };
      if ((H.length === 2 && A.length === 2 && !m) || (H.length === 3 && A.length === 3) || (m && nul(m))) return false;
      return nul(A[0]) && M(A[0]) === e.a && nul(H[0]) && M(H[0]) !== e.h;
    }
    // To kandidater i TT Cup, som kun taelles. De giver ingen beskeder og ingen opslag.
    // TCA: 2. kamp i puljen, udespilleren vandt sin foerste, hjemmespilleren tabte sin, og udespilleren har spillet senest.
    // TCH: tabte sin sidste kamp 2-3 mod en, der tabte sin 0-3, og har spillet senest. "regel" er kampe, der allerede er et rigtigt spil
    function cupKandidater(liste, regel) {
      var nu = NOW() / 1e3,
        ud = [],
        tabt = function (g, p) {
          return M(g) === p ? -1 : Math.min(g.hc, g.ac);
        };
      liste.forEach(function (e) {
        if (e.st !== "notstarted" || e.t > nu + 10800 || regel[e.id]) return;
        var H = dagensKampe(liste, e.h, e),
          A = dagensKampe(liste, e.a, e);
        if (!H.length || !A.length || !H.concat(A).every(B)) return; // vent, til de tidligere kampe er slut
        var senest = H[0].t - A[0].t, // over 0: hjemmespilleren har spillet senest
          h = tabt(H[0], e.h),
          a = tabt(A[0], e.a);
        if (senest < -600 && H.length === 1 && A.length === 1 && I(H[0]) !== I(e) && h >= 0 && a < 0)
          ud.push({ e: e, type: "TCA", pick: e.an, pickHome: false });
        else if (senest > 600 && h === 2 && a === 0) ud.push({ e: e, type: "TCH", pick: e.hn, pickHome: true });
        else if (senest < -600 && a === 2 && h === 0) ud.push({ e: e, type: "TCH", pick: e.an, pickHome: false });
      });
      return ud;
    }
    function udeSejr(liste) {
      var nu = NOW() / 1e3;
      return liste
        .filter(function (e) {
          if ((e.st !== "notstarted" && e.st !== "inprogress") || e.t > nu + 10800) return false;
          // staar en af dem ogsaa med en anden kamp samtidig, passer programmet ikke endnu
          var dobbelt = liste.some(function (g) {
            return (g.h === e.h || g.a === e.h || g.h === e.a || g.a === e.a) && I(g) !== I(e) && Math.abs(g.t - e.t) <= 300;
          });
          return !dobbelt && erUdeSejr(liste, e);
        })
        .map(function (e) {
          return { e: e, type: "LV", why: "vandt sidste kamp 3-0 mod en, der tabte sin 0-3", pick: e.an, pickHome: false };
        });
    }

    // Liga Pro Ⓔ: hjemmespilleren har lige spillet en hel pulje (4 kampe i dag), og modstanderen har ikke spillet.
    // Dagen er kampe med under 4 timer imellem. Sofascore mister nogle puljekampe, saa 3 kampe taeller ogsaa med.
    function varmHjemme(liste) {
      var nu = NOW() / 1e3,
        by = {},
        ud = [];
      liste.forEach(function (g) {
        if (B(g) && !g.hc && !g.ac) return; // walkover
        [g.h, g.a].forEach(function (p) {
          (by[p] = by[p] || []).push(g);
        });
      });
      liste.forEach(function (e) {
        if ((e.st !== "notstarted" && e.st !== "inprogress") || e.t > nu + 10800) return;
        var dag = function (p) {
          var r = [],
            sidst = e.t;
          by[p]
            .filter(function (g) {
              return g.t < e.t && g.id !== e.id;
            })
            .sort(function (x, y) {
              return y.t - x.t;
            })
            .every(function (g) {
              if (sidst - g.t >= 14400) return false;
              // samme kamp kan staa med to id'er
              if (!r.length || I(r[r.length - 1]) !== I(g) || sidst - g.t > 900) r.push(g);
              sidst = g.t;
              return true;
            });
          return r;
        };
        // staar en af dem ogsaa med en anden kamp samtidig, passer programmet ikke endnu
        if (
          by[e.h].concat(by[e.a]).some(function (g) {
            return I(g) !== I(e) && Math.abs(g.t - e.t) <= 300;
          })
        )
          return;
        var H = dag(e.h);
        if ((H.length !== 3 && H.length !== 4) || dag(e.a).length) return;
        if (
          H.some(function (g) {
            return g.st === "notstarted";
          })
        )
          return; // vent, til tallet ligger fast
        ud.push({ e: e, type: "LH", why: H.length + " kampe i dag mod 0", pick: e.hn, pickHome: true });
      });
      return ud;
    }

    // En walkover er slut, men uden et eneste saet. Kampen blev aldrig spillet og maa ikke taelle med i en pulje
    function walkover(g) {
      return g.st === "finished" && !g.hc && !g.ac;
    }
    function classify(e) {
      e = e.map(function (l) {
        return l.filter(function (g) {
          return !walkover(g);
        });
      });
      var LISTER = e;
      var n = e[0],
        i = e[1],
        r = e[2],
        s = e[3],
        d = [],
        u = [],
        p = [],
        c = [],
        f = [];
      F(n).forEach(function (e) {
        var t = e.rr,
          n = t.slice(0, 4).filter(B).length,
          i = {};
        (e.P.forEach(function (e) {
          i[e] = 0;
        }),
          t.slice(0, 4).forEach(function (e) {
            B(e) && i[M(e)]++;
          }),
          e.sidste.forEach(function (e) {
            if ("finished" !== e.st)
              if (n < 4) u.push({ e: e, m4: t[3] });
              else {
                var r = i[e.h],
                  o = i[e.a];
                (2 === r && 2 === o
                  ? w(OPG2, e.a) && !w(OPG2, e.h)
                    ? d.push({ e: e, type: "R2X", why: "begge 2-0", pick: e.an, pickHome: !1 })
                    : d.push({ e: e, type: "R2", why: "begge 2-0", pick: e.an, pickHome: !1, giver: w(OPG2, e.h) && !w(OPG2, e.a) ? e.hn : "" })
                  : ((1 === r && 0 === o) || (0 === r && 1 === o)) &&
                    d.push({
                      e: e,
                      type: "R1",
                      why: "1-1 mod 0-2",
                      pick: 1 === r ? e.hn : e.an,
                      pickHome: 1 === r,
                      giver: 0 === r && w(OPG0, e.h) ? e.hn : 0 === o && w(OPG0, e.a) ? e.an : "",
                    }),
                  [
                    [e.h, e.hn, r, e.a, e.an, o, !1],
                    [e.a, e.an, o, e.h, e.hn, r, !0],
                  ].forEach(function (t) {
                    var n = t[0],
                      i = t[1],
                      r = t[2],
                      o = t[3],
                      s = t[4],
                      d = t[5],
                      u = t[6];
                    (0 === r &&
                      2 === d &&
                      w(OPG0, n) &&
                      !w(OPG2, o) &&
                      p.push({ e: e, type: "G02", why: "opgiver " + i + " (0-2) mod 2-0", pick: s, pickHome: u }),
                      2 === r &&
                        1 === d &&
                        w(OPG2, n) &&
                        p.push({ e: e, type: "G21", why: "opgiver " + i + " (2-0) mod 1-1", pick: s, pickHome: u }));
                  }));
              }
          }));
      });
      var h = NOW() / 1e3;
      (F(r).forEach(function (e) {
        var t = e.rr,
          n = t.slice(0, 4).filter(B).length,
          i = {};
        (e.P.forEach(function (e) {
          i[e] = 0;
        }),
          t.slice(0, 4).forEach(function (e) {
            B(e) && i[M(e)]++;
          }),
          t.every(B) &&
            r.forEach(function (n) {
              if (!(
                ("notstarted" !== n.st && "inprogress" !== n.st) ||
                n.t <= t[5].t ||
                n.t > t[5].t + 10800 ||
                n.t > h + 10800 ||
                !foerstEfter(LISTER[2], t[5].t, n) ||
                nyPulje(LISTER[2], n) ||
                e.P.indexOf(n.h) < 0 ||
                e.P.indexOf(n.a) < 0
              )) {
                var i = t.find(function (e) {
                  return I(e) === I(n);
                });
                if (i) {
                  var r = Math.min(i.hc, i.ac),
                    o = M(i),
                    a = i.hn + " " + i.hc + "-" + i.ac + " " + i.an;
                  if (2 === r) {
                    var l = o === i.h ? i.a : i.h;
                    c.push({
                      e: n,
                      type: laengstHvile(LISTER[2], n, l === n.h) ? "SR3L" : "SR32",
                      why: "omkamp efter 3-2 (" + a + ")",
                      pick: l === n.h ? n.hn : n.an,
                      pickHome: l === n.h,
                    });
                  }
                }
              }
            }));
      }),
        (c = c.concat(C(r))));
      var v = NOW() / 1e3;
      (F(s).forEach(function (e) {
        var t = e.rr,
          n = t.slice(0, 4).filter(B).length,
          i = {};
        (e.P.forEach(function (e) {
          i[e] = 0;
        }),
          t.slice(0, 4).forEach(function (e) {
            B(e) && i[M(e)]++;
          }),
          4 === n &&
            e.sidste.forEach(function (e) {
              if ("finished" !== e.st) {
                var t = i[e.h],
                  n = i[e.a];
                t !== n || (2 !== t && 0 !== t)
                  ? ((1 === t && 0 === n) || (0 === t && 1 === n)) &&
                    f.push({ e: e, type: "LR1", why: "1-1 mod 0-2", pick: 1 === t ? e.hn : e.an, pickHome: 1 === t })
                  : f.push({ e: e, type: "LS", why: (2 === t ? "2-0 mod 2-0" : "0-2 mod 0-2") + " (samme stilling)", pick: e.an, pickHome: !1 });
              }
            }),
          t.every(B) &&
            s.forEach(function (n) {
              if (!(
                ("notstarted" !== n.st && "inprogress" !== n.st) ||
                n.t <= t[5].t ||
                n.t > t[5].t + 10800 ||
                n.t > v + 10800 ||
                !foerstEfter(LISTER[3], t[5].t, n) ||
                nyPulje(LISTER[3], n) ||
                e.P.indexOf(n.h) < 0 ||
                e.P.indexOf(n.a) < 0
              )) {
                var i = t.find(function (e) {
                  return I(e) === I(n);
                });
                if (i && 0 === Math.min(i.hc, i.ac)) {
                  var r = M(i);
                  f.push({
                    e: n,
                    type: "LR30",
                    why: "omkamp efter 3-0 (" + i.hn + " " + i.hc + "-" + i.ac + " " + i.an + ")",
                    pick: r === n.h ? n.hn : n.an,
                    pickHome: r === n.h,
                  });
                }
              }
            }));
      }),
        (f = f.concat(C(s, "LS5"), varmHjemme(LISTER[3]), udeSejr(LISTER[3]))));
      var g,
        k,
        y,
        b = ((g = i),
        (k = NOW() / 1e3),
        (y = []),
        g.forEach(function (e) {
          if (!(("notstarted" !== e.st && "inprogress" !== e.st) || e.t > k + 10800)) {
            var t = g.filter(function (t) {
                return Math.abs(t.t - e.t) < 43200;
              }),
              n = {};
            ((n[e.h] = 1),
              (n[e.a] = 1),
              t.forEach(function (t) {
                (t.h !== e.h && t.a !== e.h && t.h !== e.a && t.a !== e.a) || ((n[t.h] = 1), (n[t.a] = 1));
              }));
            var i = Object.keys(n).map(Number);
            if (6 === i.length) {
              for (
                var r = t.filter(function (e) {
                    return i.indexOf(e.h) >= 0 && i.indexOf(e.a) >= 0;
                  }),
                  o = r.findIndex(function (t) {
                    return t.id === e.id;
                  });
                o > 0 && r[o].t - r[o - 1].t <= 9e3;
              )
                o--;
              var a = r.slice(o),
                l = a.find(function (t) {
                  return I(t) === I(e) && t.id !== e.id && t.t < e.t;
                });
              if (l && B(l)) {
                var s = Math.max(l.hc, l.ac),
                  d = Math.min(l.hc, l.ac);
                if (3 === s && (2 === d || 1 === d)) {
                  var u = M(l) === l.h ? l.a : l.h,
                    p = a.findIndex(function (t) {
                      return t.id === e.id;
                    }),
                    c = function (e) {
                      for (var t = p - 1; t >= 0; t--) if (a[t].h === e || a[t].a === e) return p - t - 1;
                      return null;
                    },
                    f = u === e.h ? e.a : e.h,
                    m = c(u),
                    h = c(f);
                  null !== m &&
                    null !== h &&
                    h - m === 2 &&
                    y.push({
                      e: e,
                      type: 2 === d ? "E32" : "E31",
                      pick: u === e.h ? e.hn : e.an,
                      pickHome: u === e.h,
                      firstTxt: l.hn + " " + l.hc + "-" + l.ac + " " + l.an,
                    });
                }
              }
            }
          }
        }),
        y).filter(function (e) {
          return "E31" !== e.type;
        });
      // et spil, ligaens program modsiger, er ikke et spil. Er det allerede meldt, foelges det til resultatet
      b = b.concat(eliteOmkamp(i, b)).filter(function (s) {
        return teDom(s) !== 0 || sendt("ny|" + s.e.id + "|" + s.type);
      });
      return { d: d, u: u, p: p, c: c, f: f, b: b };
    }

    var e = "tt-scanner-panel9",
      t = "9.47.1", // samme som @version
      n = document.getElementById(e);
    if (!n || (window.__ttScanTimer9 && clearInterval(window.__ttScanTimer9), n.remove(), window.__ttVer !== t)) {
      window.__ttVer = t;
      var i = !1,
        r = [];
      window.addEventListener("message", function (e) {
        if ("https://ntfy.sh" === e.origin && e.data && e.data.ttRelayReady) {
          i = !0;
          var t = document.getElementById("tt9-relay");
          for (t && (t.innerHTML = '· ntfy: <b style="color:#34d399">aktiv</b>'); r.length;) {
            var n = r.shift();
            try {
              e.source.postMessage({ ttpush: 1, title: n[0], text: n[1] }, "https://ntfy.sh");
            } catch (e) {}
          }
        }
      });
      var o = {
          R1: { kamp: 1.6, hcp: 2.3, live: { "0-1": 2.65, "1-1": 1.8, "1-2": 3.45, "2-2": 1.85 } },
          R2: { kamp: 2, live: { "0-1": 3.1, "1-1": 1.8, "1-2": 4.1, "2-2": 1.95 } },
          E32: { kamp: 1.8, s1: 1.7, hcp: 2.3, live: {} },
          E31: { kamp: 1.77, live: {} },
          EK: { kamp: 1.85, live: {} },
          EL: { kamp: 2, live: {} },
          G02: { kamp: 1.5, live: {} },
          G21: { kamp: 1.75, live: {} },
          R2X: { kamp: 9.99, live: {} },
          S5: { kamp: 1.55, live: {} },
          SR32: { kamp: 1.95, live: {} },
          SR3L: { kamp: 1.95, live: {} },
          LS: { kamp: 1.7, live: {} },
          LR1: { kamp: 1.6, live: {} },
          LS5: { kamp: 1.65, live: {} },
          LR30: { kamp: 1.9, live: {} },
          LH: { kamp: 1.4, live: {} },
          LV: { kamp: 1.4, live: {} },
        },
        s = { R1: ["1-1", "2-2"], R2: [], E32: [], E31: [] };
      window.__ttAlerted = window.__ttAlerted || {};
      var d = null,
        u = document.createElement("div");
      ((u.id = e),
        (u.style.cssText =
          "position:fixed;top:12px;right:12px;z-index:2147483647;width:min(480px,95vw);max-height:85vh;overflow:auto;background:#111827;color:#f3f4f6;font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.45);padding:12px 14px;"),
        (u.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px"><b style="font-size:14px">TT-scanner</b><span id="tt9-time" style="opacity:.7"></span><span><button id="tt9-alarm" style="margin-right:6px">Slå alarmer til</button><button id="tt9-refresh" style="margin-right:6px">Opdater</button><button id="tt9-close">Luk</button></span></div><div style="font-size:11px;opacity:.85;margin-bottom:4px"><span id="tt9-tg"></span> <button id="tt9-tgbtn">Opsæt Telegram</button> <button id="tt9-tgtest">Test</button> <button id="tt9-mul"></button> <button id="tt9-vagt">Vagt</button> <button id="tt9-spil">Hent spil</button> <button id="tt9-kampe">Hent kampe</button> <span id="tt9-relay" style="opacity:.7">· alternativ: <button id="tt9-relaybtn">ntfy-fane</button></span></div><div id="tt9-pauser"></div><div id="tt9-alert"></div><div id="tt9-body">Henter...</div>'),
        document.body.appendChild(u),
        (document.getElementById("tt9-mul").textContent = MULTXT[mulMode()]),
        (document.getElementById("tt9-mul").onclick = function () {
          LS_set("ttMulige2", MULMODE[(MULMODE.indexOf(mulMode()) + 1) % 3]);
          this.textContent = MULTXT[mulMode()];
        }),
        (document.getElementById("tt9-vagt").onclick = function () {
          var v = prompt("Indsæt ping-adressen fra Healthchecks.io (gemmes kun i denne browser). Tom adresse slår vagten fra:", LS_get("ttVagt", ""));
          if (v === null) return;
          LS_set("ttVagt", v.trim());
          if (!v.trim()) return void alert("Vagten er slået fra.");
          vagtPing().then(function (ok) {
            alert(ok ? "Vagten er slået til ✅" : "Adressen virker ikke. Den skal begynde med https://hc-ping.com/");
          });
        }),
        (document.getElementById("tt9-spil").onclick = function () {
          hentCsv(true);
        }),
        (document.getElementById("tt9-kampe").onclick = function () {
          hentCsv(false);
        }),
        visPauser(),
        (document.getElementById("tt9-close").onclick = function () {
          (clearInterval(window.__ttScanTimer9), u.remove());
        }),
        (document.getElementById("tt9-refresh").onclick = function () {
          V();
        }),
        (document.getElementById("tt9-relaybtn").onclick = function () {
          ((window.__ttRelayWin = null),
            (function () {
              var e = window.__ttRelayWin;
              if (e && !e.closed) return e;
              try {
                e = window.open("https://ntfy.sh/v1/health", "ttrelay");
              } catch (t) {
                e = null;
              }
              ((window.__ttRelayWin = e), (i = !1));
            })());
        }),
        (document.getElementById("tt9-tgbtn").onclick = function () {
          var e = null;
          try {
            e = JSON.parse(localStorage.getItem("ttTg9") || "null");
          } catch (e) {}
          var t =
            e &&
            e.token &&
            !confirm(
              "Telegram er allerede sat op. Tryk OK for at beholde token og bare finde chatten igen, eller Annuller for at indsætte en ny token.",
            )
              ? null
              : e && e.token;
          // samme bot: chatten kendes allerede (og getUpdates er optaget af lyt)
          if (t && e.chat)
            return void k(e, "TT-scanner forbundet ✅", "Du får nu besked her om nye spil, live-alarmer og pauser.").then(function (r) {
              r.ok || alert("Kunne ikke sende til Telegram: " + (r.description || "ukendt fejl"));
            });
          (t || (t = (prompt("Indsæt bot-token fra @BotFather (gemmes kun i denne browser):") || "").trim()),
            t &&
              fetch("https://api.telegram.org/bot" + t + "/getUpdates")
                .then(function (e) {
                  return e.json();
                })
                .then(function (e) {
                  if (e.ok) {
                    var n = (e.result || []).filter(function (e) {
                      return e.message && e.message.chat;
                    });
                    if (!n.length)
                      return (
                        localStorage.setItem("ttTg9", JSON.stringify({ token: t, chat: null })),
                        void alert(
                          'Token er gemt. Åbn nu din bot i Telegram, tryk Start (eller skriv "hej"), og klik derefter på "Opsæt Telegram" igen.',
                        )
                      );
                    var i = n[n.length - 1].message.chat.id,
                      r = { token: t, chat: i };
                    (localStorage.setItem("ttTg9", JSON.stringify(r)),
                      y(),
                      k(r, "TT-scanner forbundet ✅", "Du får nu besked her om nye spil, live-alarmer og pauser.").then(function (e) {
                        e.ok || alert("Kunne ikke sende til Telegram: " + (e.description || "ukendt fejl"));
                      }));
                  } else alert("Telegram afviste token. Tjek at du har kopieret hele token fra @BotFather.");
                })
                .catch(function () {
                  alert("Kunne ikke kontakte Telegram. Prøv igen.");
                }));
        }),
        (document.getElementById("tt9-tgtest").onclick = function () {
          var e = g();
          e
            ? k(e, "Test fra TT-scanner", "Virker! Sådan ser en alarm ud.").then(function (e) {
                e.ok || alert("Fejl: " + (e.description || "ukendt"));
              })
            : alert("Opsæt Telegram først.");
        }),
        y(),
        (document.getElementById("tt9-alarm").onclick = function () {
          try {
            (d = d || new (window.AudioContext || window.webkitAudioContext)()).resume();
          } catch (e) {}
          (O(),
            "Notification" in window
              ? Notification.requestPermission().then(function (e) {
                  document.getElementById("tt9-alarm").textContent = "granted" === e ? "Alarmer: til" : "Kun lyd (notifikationer blokeret)";
                })
              : (document.getElementById("tt9-alarm").textContent = "Kun lyd"));
        }));
      var p = { day: {}, live: null, liveAt: 0 },
        c = {},
        f = 0,
        m = {
          R1: {},
          R2: { trin: [[2, 2]], hcp: 2.15, sammen: true }, // −1,5 kun sammen med kampvinder
          E32: {
            trin: [
              [2, 2],
              [1.8, 1],
            ],
          },
          E31: { off: !0 },
          EK: {
            trin: [
              [2.05, 2],
              [1.85, 1],
            ],
          },
          G02: {
            trin: [
              [1.8, 2],
              [1.5, 1],
            ],
          },
          G21: {
            trin: [
              [1.8, 2],
              [1.75, 1],
            ],
          },
          R2X: { off: !0, msg: "spil ikke: din R2-spiller er selv opgiver som 2-0 (−6 % ROI uden for stikprøven)" },
          S5: { trin: [[1.55, 1]] },
          SR32: { trin: [[1.95, 1]] },
          SR3L: { trin: [[1.95, 1]] },
          EL: { trin: [[2, 1]] },
          LS: { trin: [[1.7, 2]] },
          LR1: {
            trin: [
              [1.75, 2],
              [1.6, 1],
            ],
            hcp: 2.15,
          },
          LS5: {
            trin: [
              [2, 2],
              [1.65, 1],
            ],
            hcp: 2.15,
          },
          LR30: { trin: [[1.9, 1]] },
          LH: { trin: [[1.4, 1]] },
          LV: { trin: [[1.4, 1]] },
        },
        h = !1,
        // Bliver en scanning ikke færdig på 5 minutter, venter den på et svar, der aldrig kommer. Så begynder en ny
        scanNr = 0,
        scanStart = 0;
      if (window.__ttPushStarted !== t && !(LS_get("ttHeartbeat", {}).ver === t && Date.now() - LS_get("ttHeartbeat", {}).t < 3e5)) {
        window.__ttPushStarted = t;
        var v = null;
        try {
          v = JSON.parse(localStorage.getItem("ttHeartbeat") || "null");
        } catch (e) {}
        b(
          "TT-scanner kører (v" + t + ")",
          "Du får besked her ved nye spil før kamp. Hold computeren og fanen åben." +
            (v && v.t && Date.now() - v.t > 3e5
              ? " Forrige scanner kørte sidst kl. " +
                new Date(v.t).toLocaleTimeString("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" }) +
                "."
              : ""),
        );
      }
      aabnResultater();
      aabnOver();
      var takt = function (mindst) {
        return function () {
          if (Date.now() - sidstTik > mindst) V();
        };
      };
      (V(), (window.__ttScanTimer9 = setInterval(takt(45e3), 6e4)));
      // I en skjult fane vaekker Chrome kun timere en gang i minuttet, og en timer paa praecis 60 sekunder rammer tit kun hvert andet
      // (set 27/12 2026: scanning kl. 19.07.27, 19.09.27, 19.11.27). Denne er kortere og naar derfor hvert minut
      setInterval(takt(57e3), 2e4);
      lyt();
    }
    function g() {
      try {
        var e = JSON.parse(localStorage.getItem("ttTg9") || "null");
        return e && e.token && e.chat ? e : null;
      } catch (e) {
        return null;
      }
    }
    function k(e, t, n, stille, knapper) {
      var txt = t + "\n" + n,
        link = entiteter(txt),
        i = new URLSearchParams({ chat_id: String(e.chat), text: txt, disable_web_page_preview: "true" }),
        send = function () {
          return fetch("https://api.telegram.org/bot" + e.token + "/sendMessage", { method: "POST", body: i }).then(function (e) {
            return e.json();
          });
        };
      if (link !== "[]") i.set("entities", link);
      if (stille) i.set("disable_notification", "true");
      if (knapper) i.set("reply_markup", JSON.stringify({ inline_keyboard: knapper }));
      return send().then(function (r) {
        // beskeden er vigtigere end linket: afviser Telegram den, sendes den igen uden
        if (r.ok || r.error_code !== 400 || !i.has("entities")) return r;
        i.delete("entities");
        return send();
      });
    }
    // ---------- 9.8: 👍/👎 paa spilbeskederne ----------
    // Svarene ligger i localStorage ttSvar: { "<kamp-id>" eller "<kamp-id>r<stilling>": { navn, pick, fra, svar, hcp, fik, fikHcp, plus, b3, grund, sendt, at } }
    // plus: 1 = tog den ekstra unit mod bet365, 0 = uden. b3: bet365s pris, som Philip saa den
    // hcp: 1 = tog −1,5 saet, 0 = kun vinder, 2 = −1,5 var ikke aabent
    // Alt laeses ud af selve beskeden, saa det er lige meget, hvilken computer der sendte den.
    var GRUND = { l: "Ikke åbent", o: "For lave odds", n: "Nåede det ikke", a: "Andet" };
    // Spilleren staar foerst og modstanderen i parentes (Philip 25/12 2026): "👉 SPIL PÅ: Jonas B. (mod Karel C.)", og paa linjen under
    // "Vinder: 1u fra 1.60, 2u fra 1.75". Foer 9.33 stod kampen paa sin egen linje og derunder "👉 Jonas B. vinder (1u fra 1.60)":
    // de beskeder ligger stadig i Telegram og skal kunne laeses
    var SPILPAA = "👉 SPIL PÅ: ";
    function spilLinje(pick, e) {
      return SPILPAA + pick + " (mod " + (pick === e.hn ? e.an : e.hn) + ")";
    }
    // { pick, mod, at: hvor navnet begynder }
    function laesSpil(txt) {
      var x = /👉 SPIL PÅ: (.+?) \(mod (.+)\)/.exec(txt);
      if (x) return { pick: x[1], mod: x[2], at: x.index + SPILPAA.length };
      x = /👉 (.+?) vinder/.exec(txt);
      if (!x) return null;
      var par = /\n(.+) – (.+)\n/.exec(txt);
      return { pick: x[1], mod: par ? (par[1] === x[1] ? par[2] : par[1]) : null, at: x.index + 3 };
    }
    // Linjeskiftet foer selve spillet: alt derfra byttes ud, naar en besked rettes
    function spilStart(txt) {
      return txt.search(/\n(?:👉 SPIL PÅ: |[^\n]+ – [^\n]+\n)/);
    }
    function laesBesked(txt) {
      if (txt.indexOf(OVERPAA) > 0) return laesOver(txt);
      var id = /#id:(\d+)/.exec(txt),
        hoved = /^🏓 (.+?) · (?:kl\. (\S+)|(\d-\d) i sæt)/.exec(txt),
        spil = laesSpil(txt),
        trin = /(?:\nVinder(?: live)?: |👉 .+? vinder(?: live)? \()(\d+u fra [^)\n]*)/.exec(txt),
        // foerste tal er kampvinderens minimum. Foer 9.25 stod det i sin egen linje
        fra = /(?:Min\. odds:|vinder(?: live)?(?: \(|: )\du fra) (\d+\.\d+)/i.exec(txt),
        pris = function (navn) {
          var x = new RegExp(navn + ": (\\d+\\.\\d+)").exec(txt);
          return x ? +x[1] : null;
        };
      if (!id || !hoved || !spil) return null;
      return {
        k: id[1] + (hoved[3] ? "r" + hoved[3] : ""),
        navn: hoved[1],
        kl: hoved[2] || "",
        pick: spil.pick,
        // prisen, da beskeden sidst blev rettet. Sofascores odds bruges ikke: dem kan man ikke spille paa
        ds: pris("Danske Spil"),
        mb: pris("Merkur"),
        be: pris("Bet25"),
        ch: pris("Casinohouse"),
        fra: fra ? +fra[1] : null,
        harHcp: txt.indexOf("−1,5 sæt") > 0,
        harPlus: txt.indexOf("\n📈 ") > 0,
        // "1u fra 1.85, 2u fra 2.05": saa kan knapperne vise det antal units, der bliver gemt
        trin: (trin ? trin[1] : "")
          .split(", ")
          .filter(Boolean)
          .map(function (x) {
            return [+x.split(" fra ")[1], parseInt(x, 10)];
          }),
      };
    }
    function svarOpdater(m, felter) {
      var S = LS_get("ttSvar", {}),
        r = S[m.k] || { navn: m.navn, pick: m.pick, kl: m.kl, fra: m.fra, sendt: Date.now() };
      Object.keys(felter).forEach(function (f) {
        r[f] = felter[f];
      });
      S[m.k] = r;
      LS_set("ttSvar", S);
      return r;
    }
    function svarSendt(txt) {
      var m = laesBesked(txt);
      if (!m) return null;
      svarOpdater(m, {});
      return tastatur(m, {});
    }
    // Betoros vilkaar (10.5) forbyder bots, saa deres odds laeses ikke. Knappen aabner bare bordtennis (Philip 25/12 2026)
    var BETORO = "https://betoro.dk/dk/sport?sportRoutingParams=sportId~77";
    // Uden forbogstaver, saa det kan soeges frem: "Hejl Jr P." bliver "Hejl", "Marcel Pikous" bliver staaende
    function soegenavn(n) {
      return n.replace(/(\s+(\p{L}{1,2}\.|\p{L}|Jr\.?|Sr\.?))+$/u, "") || n;
    }
    // Spillerens navn kan kopieres med et tryk. Oddslinjerne har ingen links (Philip 25/12 2026).
    // Telegram taeller offset og length i UTF-16, ligesom JavaScript.
    function entiteter(txt) {
      var o = txt.indexOf(OVERPAA);
      if (/^🏓/.test(txt) && o > 0)
        return JSON.stringify([{ type: "bold", offset: o + 3, length: /^[^\n✅❌]*/.exec(txt.slice(o + 3))[0].trim().length }]);
      var p = /^🏓/.test(txt) && laesSpil(txt);
      if (!p) return "[]";
      var n = soegenavn(p.pick).length,
        ud = [{ type: "code", offset: p.at, length: n }];
      // resten er fed. Telegram tillader ikke fed oven i det, der kan kopieres
      if (txt.slice(p.at - SPILPAA.length, p.at) === SPILPAA) ud.unshift({ type: "bold", offset: p.at - 9, length: 8 });
      if (p.pick.length > n) ud.push({ type: "bold", offset: p.at + n, length: p.pick.length - n });
      return JSON.stringify(ud);
    }
    function tastatur(m, r) {
      var kn = function (tekst, d) {
        return { text: tekst, callback_data: "s|" + d };
      };
      if (!r.svar)
        return [
          [kn("👍 Taget", "ja"), kn("👎 Ikke taget", "nej")],
          m.over ? [{ text: "Betoro ↗", url: BETORO }] : [kn("🔄 Søg odds igen", "igen"), { text: "Betoro ↗", url: BETORO }],
        ];
      if (r.svar === "nej")
        return r.grund
          ? [[kn("👎 " + GRUND[r.grund] + (r.fik ? " (" + r.fik.toFixed(2) + ")" : "") + " · ret", "ret")]]
          : [
              [kn("🔒 Ikke åbent", "g-l"), kn("📉 For lave odds", "g-o")],
              [kn("⏱ Nåede det ikke", "g-n"), kn("Andet", "g-a")],
            ];
      if (m.harHcp && r.hcp == null) return [[kn("Også −1,5 sæt", "h-1"), kn("Kun vinder", "h-0")], [kn("🔒 −1,5 ikke åbent", "h-2")]];
      if (!r.fik)
        return [
          (m.ds ? [kn("Danske Spil " + m.ds.toFixed(2), "od-ds")] : []).concat(m.mb ? kn("Merkur " + m.mb.toFixed(2), "od-mb") : []),
          (m.be ? [kn("Bet25 " + m.be.toFixed(2), "od-be")] : []).concat(m.ch ? kn("Casinohouse " + m.ch.toFixed(2), "od-ch") : []),
          [kn("✏️ Skriv odds", "skriv"), kn("↩︎ Ret", "ret")],
        ].filter(function (x) {
          return x.length;
        });
      // under minimum, eller hvor kampen saa faar over 5 units, er der ingen ekstra unit at spoerge om
      var u = unitsVed(r.fik, m.trin),
        flere = m.trin.length ? u && u + 1 + (r.hcp === 1 ? 1 : 0) <= 5 : 1;
      if (m.harPlus && flere && r.plus == null)
        return [
          [kn((u ? u + 1 + "u" : "📈 1u mere") + " (bet365 ≤ " + bet365Under(r.fik) + ")", "p-1"), kn(u ? u + "u" : "Normalt antal units", "p-0")],
          [kn("↩︎ Ret", "ret")],
        ];
      return [
        [
          kn(
            "✅ " +
              (u ? u + (r.plus === 1 ? 1 : 0) + "u " : "") +
              "@ " +
              r.fik.toFixed(2) +
              (r.hcp === 1 ? " + −1,5" + (r.fikHcp ? " @ " + r.fikHcp.toFixed(2) : "") : r.hcp === 2 ? " (−1,5 ikke åbent)" : "") +
              (r.plus === 1 ? (u ? "" : " 📈 +1u") + (r.b3 ? " (bet365 " + r.b3.toFixed(2) + ")" : "") : "") +
              " · ret",
            "ret",
          ),
        ],
      ];
    }
    // ---------- 9.9: ✅/❌ paa spilbeskeden, naar kampen er slut ----------
    // ttBesk: { "<besked-id>": { t: beskedens tekst, at } } for beskeder, der mangler et resultat
    function beskedHusk(txt, mid) {
      if (!mid || !laesBesked(txt) || txt.indexOf("🏁") >= 0) return;
      var S = LS_get("ttBesk", {});
      S[mid] = { t: txt, at: (S[mid] && S[mid].at) || Date.now() };
      LS_set("ttBesk", S);
    }
    function beskedGlem(mid) {
      var S = LS_get("ttBesk", {});
      delete S[mid];
      LS_set("ttBesk", S);
    }
    var retter = false;
    function resultater(ligaer) {
      var c = g(),
        S = LS_get("ttBesk", {}),
        kamp = {};
      if (!c || retter) return;
      ligaer.forEach(function (l) {
        l.forEach(function (e) {
          kamp[e.id] = e;
          (e.andre || []).forEach(function (n) {
            kamp[n] = e;
          });
        });
      });
      var klar = [];
      Object.keys(S).forEach(function (mid) {
        if (Date.now() - S[mid].at > 1296e5) return beskedGlem(mid); // aldrig afgjort paa Sofascore
        var m = laesBesked(S[mid].t),
          e = m && kamp[parseInt(m.k, 10)];
        if (m && m.over) {
          var slutOver = overSlut(m, e, S[mid].t);
          if (slutOver) klar.push({ mid: mid, m: m, txt: slutOver.txt, felter: slutOver.felter });
          return;
        }
        if (!e || !B(e) || null == e.hc || null == e.ac || (m.pick !== e.hn && m.pick !== e.an)) return;
        var hjemme = m.pick === e.hn,
          vandt = (1 === e.w) === hjemme,
          saet = hjemme ? e.hc - e.ac : e.ac - e.hc,
          hele = Math.max(e.hc, e.ac) >= 3, // opgivet kamp: −1,5 afhaenger af bookmakerens regler
          hak = function (ok) {
            return ok ? " ✅" : " ❌";
          },
          txt = S[mid].t
            .split("\n")
            .map(function (l) {
              if (l.indexOf("👉 ") !== 0) return l;
              if (l.indexOf("−1,5 sæt") > 0) return hele ? l + hak(saet >= 2) : l;
              return l + hak(vandt);
            })
            .join("\n")
            .replace(/\n(https:\S+#id:)/, "\n🏁 Slut: " + e.hc + "-" + e.ac + "\n$1");
        klar.push({
          mid: mid,
          m: m,
          txt: txt,
          felter: { res: vandt ? 1 : 0, resHcp: m.harHcp && hele ? (saet >= 2 ? 1 : 0) : null, slut: e.hc + "-" + e.ac },
        });
      });
      if (!klar.length) return;
      retter = true;
      klar
        .slice(0, 10)
        .reduce(function (foer, x) {
          return foer.then(function () {
            var r = svarOpdater(x.m, x.felter);
            return retTekst({
              chat_id: String(c.chat),
              message_id: String(x.mid),
              text: x.txt,
              entities: entiteter(x.txt),
              disable_web_page_preview: "true",
              reply_markup: JSON.stringify({ inline_keyboard: tastatur(x.m, r) }),
            }).then(function (r) {
              // 400: beskeden er slettet eller har allerede haket. Alt andet proeves igen ved naeste scanning.
              if (r && (r.ok || r.error_code === 400)) beskedGlem(x.mid);
            });
          });
        }, Promise.resolve())
        .catch(function () {})
        .then(function () {
          retter = false;
        });
    }
    function tg(metode, felter) {
      var c = g();
      return fetch("https://api.telegram.org/bot" + c.token + "/" + metode, { method: "POST", body: new URLSearchParams(felter) }).then(function (r) {
        return r.json();
      });
    }
    // Teksten er vigtigere end linkene: afviser Telegram dem, rettes beskeden uden
    function retTekst(felter) {
      return tg("editMessageText", felter).then(function (r) {
        if (!r || r.ok || r.error_code !== 400 || felter.entities === "[]") return r;
        return tg("editMessageText", Object.assign({}, felter, { entities: "[]" }));
      });
    }
    function visTastatur(msg, m, r) {
      return tg("editMessageReplyMarkup", {
        chat_id: String(msg.chat.id),
        message_id: String(msg.message_id),
        reply_markup: JSON.stringify({ inline_keyboard: tastatur(m, r) }),
      }).catch(function () {});
    }
    // Spillet kan staa i to beskeder (den foerste og paamindelsen). Begge skal vise samme svar.
    function visAlle(msg, m, r) {
      var S = LS_get("ttBesk", {});
      Object.keys(S).forEach(function (mid) {
        var x = String(mid) !== String(msg.message_id) && laesBesked(S[mid].t);
        if (x && x.k === m.k) visTastatur({ chat: msg.chat, message_id: mid }, x, r);
      });
      return visTastatur(msg, m, r);
    }
    // ---------- 9.13: paamindelse 2 min. foer kampstart om spil, der ikke er taget ----------
    // Koeres ved hver scanning og efter hvert opslag hos Telegram (ca. hvert 25. sek.), for Chrome bremser timere i
    // skjulte faner til en gang i minuttet. Bruger det seneste starttidspunkt fra Sofascore, saa udskudte kampe rammer rigtigt.
    var PAAMIND = 150, // sekunder foer start
      friske = {}; // "<kamp-id>|<regelnavn>": { type, tekst } fra seneste scanning, med de nyeste odds
    function paamind() {
      var S = LS_get("ttBesk", {}),
        svar = LS_get("ttSvar", {}),
        nu = Date.now(),
        kamp = {};
      if (!LIG || !g()) return;
      LIG.forEach(function (l) {
        l.forEach(function (e) {
          kamp[e.id] = e;
        });
      });
      Object.keys(S).forEach(function (mid) {
        var m = laesBesked(S[mid].t);
        if (!m || !/^\d+$/.test(m.k) || sendt("pm|" + m.k) || sendt("nej|" + m.k)) return; // refill faar ingen paamindelse
        var e = kamp[m.k],
          r = svar[m.k] || {};
        if (!e || e.st !== "notstarted") return;
        var om = e.t - nu / 1e3;
        if (om > PAAMIND || om < 15) return;
        // er spillet lige meldt, er det paamindelse nok
        if (
          Object.keys(S).some(function (n) {
            return nu - S[n].at < 9e4 && (laesBesked(S[n].t) || {}).k === m.k;
          })
        )
          return;
        // taget, eller for sent. Alle andre svar faar paamindelsen, ogsaa "Andet" (Philip 24/12 2026)
        if (r.svar === "ja" || r.grund === "n") return;
        var f = friske[m.k + "|" + m.navn];
        if (f && regelPause(f.type)) return;
        // for lav pris: ingen paamindelse. Stiger prisen over minimum inden start, kommer den alligevel
        var pris = (f && bedstPris(f.s)) || Math.max(m.ds || 0, m.be || 0, m.ch || 0);
        if (pris && m.fra && pris < m.fra) return;
        j(
          "pm|" + m.k,
          "🏓 " + m.navn + " · kl. " + R(e.t) + " ⏰ starter om " + (om < 90 ? "1 min" : "2 min"),
          (r.grund === "o" ? "\n📉 Odds var for lave før. Tjek prisen igen.\n" : r.grund === "l" ? "\n🔒 Var ikke åbent før. Tjek igen.\n" : "") +
            (f ? f.tekst : S[mid].t.slice(S[mid].t.indexOf("\n") + 1)),
        );
      });
    }
    // Et tryk paa en knap
    function tryk(q) {
      var m = q.message && laesBesked(q.message.text || ""),
        d = String(q.data || "").slice(2),
        svar = "",
        r;
      if (m && d === "igen") {
        beskedHusk(q.message.text, q.message.message_id);
        return tg("answerCallbackQuery", { callback_query_id: q.id, text: soegIgen(m) }).catch(function () {});
      }
      if (m && String(q.data).slice(0, 2) === "s|") {
        var ny = { at: Date.now() };
        if (d === "ja") ny = { svar: "ja", grund: null, at: ny.at };
        else if (d === "nej") ny = { svar: "nej", hcp: null, fik: null, fikHcp: null, plus: null, b3: null, at: ny.at };
        else if (d === "ret") ny = { svar: null, grund: null, hcp: null, fik: null, fikHcp: null, plus: null, b3: null, at: ny.at };
        else if (d.slice(0, 2) === "g-" && GRUND[d.slice(2)]) {
          ny.grund = d.slice(2);
          // "Ikke åbent" paa en besked uden odds: saa kommer der lyd ved de foerste odds, ogsaa naar de er for lave (Philip 25/12 2026)
          ny.uden = d === "g-l" && !(m.ds || m.mb || m.be || m.ch) ? 1 : 0;
          // Staar odds i beskeden, gemmes den bedste, og der spoerges ikke (Philip 25/12 2026)
          if (d === "g-o") ny.fik = Math.max(m.ds || 0, m.mb || 0, m.be || 0, m.ch || 0) || null;
        } else if (d.slice(0, 2) === "h-") ny.hcp = +d.slice(2);
        else if (d.slice(0, 2) === "p-") ny.plus = +d.slice(2);
        else if (d === "od-ds") ny.fik = m.ds;
        else if (d === "od-mb") ny.fik = m.mb;
        else if (d === "od-be") ny.fik = m.be;
        else if (d === "od-ch") ny.fik = m.ch;
        // "Samme odds" fra foer 9.25 var Sofascores pris
        else if (d === "same") d = "skriv";
        // knapper kan vaere trykket paa en besked, den anden computer sendte: udfyld det, tastaturet allerede viser
        if (d.slice(0, 2) === "g-") ny.svar = "nej";
        if (d.slice(0, 2) === "h-" || d.slice(0, 2) === "p-" || d.slice(0, 3) === "od-" || d === "skriv") ny.svar = "ja";
        beskedHusk(q.message.text, q.message.message_id); // ogsaa beskeder fra foer 9.9 eller fra den anden computer
        r = svarOpdater(m, ny);
        if (d === "skriv")
          svar =
            m.harHcp && r.hcp === 1
              ? "Svar på beskeden med dine odds, først vinder, så −1,5. Fx: 1.72 2.30"
              : m.over
                ? "Svar på beskeden med linje og odds, fx 75.5 1.83"
                : "Svar på beskeden med dine odds, fx 1.72";
        if (d === "p-1") svar = "Svar gerne på beskeden med bet365s pris, fx: b 2.03";
        if (d === "g-o" && !r.fik) svar = "Svar gerne på beskeden med de odds, du kunne få";
        visAlle(q.message, m, r);
      }
      if (String(q.data).slice(0, 2) === "p|") {
        svar = startRegel(d) ? gruppeNavn(d) + " kører igen. Vinderprocenten tælles forfra." : "Reglen var ikke på pause på denne computer.";
        if (q.message)
          tg("editMessageReplyMarkup", {
            chat_id: String(q.message.chat.id),
            message_id: String(q.message.message_id),
            reply_markup: JSON.stringify({ inline_keyboard: [] }),
          }).catch(function () {});
      }
      return tg("answerCallbackQuery", svar ? { callback_query_id: q.id, text: svar, show_alert: "true" } : { callback_query_id: q.id }).catch(
        function () {},
      );
    }
    // Et svar paa en spilbesked med odds, fx "1.72" eller "1,72 2,30"
    function oddsSvar(msg) {
      var m = msg.reply_to_message && laesBesked(msg.reply_to_message.text || ""),
        tal = (String(msg.text || "").match(/\d+[.,]\d+/g) || [])
          .map(function (x) {
            return +x.replace(",", ".");
          })
          .filter(function (x) {
            return x > 1 && x < 100;
          });
      if (!m || !tal.length) return Promise.resolve();
      if (m.over) {
        // "75.5 1.83": linjen er det store tal
        var linje = tal.filter(function (x) {
            return x > 30;
          })[0],
          pris = tal.filter(function (x) {
            return x < 20;
          })[0],
          o = { at: Date.now() };
        if (linje) o.linje = linje;
        if (pris) o.fik = pris;
        if ((LS_get("ttSvar", {})[m.k] || {}).svar !== "nej") o.svar = "ja";
        beskedHusk(msg.reply_to_message.text, msg.reply_to_message.message_id);
        return visAlle(msg.reply_to_message, m, svarOpdater(m, o));
      }
      // "b 2.03" er bet365s pris ved den ekstra unit
      if (/^\s*b/i.test(msg.text)) return visAlle(msg.reply_to_message, m, svarOpdater(m, { b3: tal[0], plus: 1 }));
      var foer = LS_get("ttSvar", {})[m.k] || {},
        ny = { fik: tal[0], at: Date.now() };
      if (foer.svar !== "nej") {
        ny.svar = "ja";
        if (tal[1] && m.harHcp) {
          ny.hcp = 1;
          ny.fikHcp = tal[1];
        }
      }
      beskedHusk(msg.reply_to_message.text, msg.reply_to_message.message_id);
      return visAlle(msg.reply_to_message, m, svarOpdater(m, ny));
    }
    // Lytter hele tiden efter tryk. Kun den fane, der scanner, koerer dette.
    function lyt() {
      var c = g();
      if (!c) return void setTimeout(lyt, 6e4);
      var bot = c.token.split(":")[0],
        naeste = LS_get("ttTgOffset", {}),
        vent = 0,
        start = Date.now();
      fetch("https://api.telegram.org/bot" + c.token + "/getUpdates", {
        method: "POST",
        body: new URLSearchParams({
          offset: String(naeste.bot === bot ? naeste.n : 0),
          timeout: "25",
          allowed_updates: '["message","callback_query"]',
        }),
        signal: AbortSignal.timeout(4e4),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (r) {
          // 409: den anden computer lytter lige nu. Vent, saa de skiftes.
          if (!r.ok) return void (vent = 3e4);
          if (!r.result.length && Date.now() - start < 5e3) vent = 5e3; // tomt svar med det samme: loeb ikke loebsk
          return r.result.reduce(function (foer, u) {
            return foer
              .then(function () {
                var q = u.callback_query,
                  chat = q ? q.message && q.message.chat : u.message && u.message.chat;
                if (!chat || String(chat.id) !== String(c.chat)) return;
                return q ? tryk(q) : oddsSvar(u.message);
              })
              .catch(function () {})
              .then(function () {
                LS_set("ttTgOffset", { bot: bot, n: u.update_id + 1 });
              });
          }, Promise.resolve());
        })
        .catch(function () {
          vent = 3e4;
        })
        .then(function () {
          try {
            paamind();
          } catch (e) {}
          // uden timer naar alt er vel: Chrome bremser timere i skjulte faner til en gang i minuttet
          vent ? setTimeout(lyt, vent) : lyt();
        });
    }
    // Beskeder, Telegram endnu ikke har svaret paa. Foerst derefter kendes deres id, saa de kan rettes
    var undervejs = [];
    function alleSendt() {
      var U = undervejs;
      undervejs = [];
      return hoejst(8e3, Promise.all(U));
    }
    // Svarer Telegram ikke, maa scanneren ikke gaa i staa
    function hoejst(ms, p) {
      return Promise.race([
        p,
        new Promise(function (ok) {
          setTimeout(ok, ms);
        }),
      ]);
    }
    // 9.24: retter beskeder med "⏳", naar odds eller tjekket af modstanderen er kommet. "iDag" er spillene fra denne runde.
    // Rettelser er stille, saa "❌ Spil ikke" kommer altid ogsaa som ny besked (modstanderSkift).
    function opdater(iDag, faerdig) {
      var c = g(),
        S = LS_get("ttBesk", {}),
        svar = LS_get("ttSvar", {}),
        uden = function (t) {
          return t.replace(/\n⏳ [^\n]*/g, "");
        };
      return hoejst(
        8e3,
        Promise.all(
          Object.keys(c ? S : {}).map(function (mid) {
            var t = S[mid].t,
              m = t.indexOf("\n⏳ ") > 0 && laesBesked(t);
            if (!m) return;
            var f = iDag[m.k + "|" + m.navn],
              i = spilStart(t),
              ny = t;
            if (sendt("nej|" + m.k)) ny = uden(t.replace(/\n⏳ Modstanderen[^\n]*/, "\n❌ Spil ikke, modstanderen er skiftet ud"));
            else if (f && f.pick === m.pick && i > 0) ny = t.slice(0, i) + f.tekst;
            else if (faerdig) ny = uden(t);
            if (ny === t) return;
            return retBesked(mid, ny, svar[m.k]).then(function (ok) {
              // ttFart: sekunder fra beskeden kom, til den var faerdig. Saa lang tid ventede den foer 9.24
              if (ok && ny.indexOf("\n⏳ ") < 0 && Date.now() - S[mid].at < 12e4)
                LS_set(
                  "ttFart",
                  LS_get("ttFart", [])
                    .concat([[m.k, Math.round((Date.now() - S[mid].at) / 100) / 10]])
                    .slice(-100),
                );
            });
          }),
        ),
      );
    }
    function retBesked(mid, ny, r) {
      return retTekst({
        chat_id: String(g().chat),
        message_id: String(mid),
        text: ny,
        entities: entiteter(ny),
        disable_web_page_preview: "true",
        reply_markup: JSON.stringify({ inline_keyboard: tastatur(laesBesked(ny), r || {}) }),
      })
        .then(function (r) {
          // 400: slettet eller allerede rettet. Alt andet proeves igen ved naeste scanning
          if (!r || (!r.ok && r.error_code !== 400)) return false;
          var N = LS_get("ttBesk", {});
          if (!N[mid]) return false;
          N[mid].t = ny;
          LS_set("ttBesk", N);
          return true;
        })
        .catch(function () {
          return false;
        });
    }
    // Retter alle beskeder om eet spil. Overskriften bliver staaende
    function retSpil(k, navn, tekst) {
      var S = LS_get("ttBesk", {}),
        svar = LS_get("ttSvar", {});
      return Promise.all(
        Object.keys(S).map(function (mid) {
          var m = laesBesked(S[mid].t),
            i = spilStart(S[mid].t);
          if (!m || m.k !== k || m.navn !== navn || i < 0) return;
          var ny = S[mid].t.slice(0, i) + tekst;
          if (ny !== S[mid].t) return retBesked(mid, ny, svar[k]);
        }),
      );
    }
    // ---------- 9.26: "🔄 Søg odds igen" (Philip 25/12 2026) ----------
    // Svaret paa trykket kommer med det samme. Hver side laeses kun een gang ad gangen, uanset hvor mange tryk
    var soeger = {};
    function soegIgen(m) {
      var f = friske[m.k + "|" + m.navn],
        s = f && f.s,
        start = Date.now();
      if (sendt("nej|" + m.k)) return "Spil ikke: modstanderen er skiftet ud";
      if (!s) return "Spillet er ikke åbent mere, eller scanneren er lige startet. Prøv igen om et minut";
      if (s.e.st !== "notstarted" || s.e.t * 1e3 < start) return "Kampen er startet";
      if (soeger[m.k]) return "Der bliver allerede søgt…";
      var brug = Object.keys(BOG).filter(function (n) {
          return !BOG[n].kunLuk && BOG[n].liga[s.type] && document.documentElement.dataset[BOG[n].flag] === "1";
        }),
        navne = brug.map(bogNavn);
      if (ALLELIGA[s.type] === "SE") return "Ingen af de sider, vi læser, har odds på Setka";
      if (!brug.length) return "Scriptet, der læser odds, kører ikke på computeren";
      // under 20 sekunder gamle odds laeses ikke igen
      var frisk = function (n) {
        return Date.now() - (LS_get(BOG[n].gemt, null) || { at: 0 }).at < 2e4;
      };
      soeger[m.k] = 1;
      var L = {};
      L[s.e.id] = s.e;
      var vent = brug
        .filter(function (n) {
          return !frisk(n);
        })
        .map(function (n) {
          return bogSpoerg(BOG[n]);
        });
      if (DSLIGA[s.type] === "LP" && document.documentElement.dataset.ttlp === "1" && !lpVenter) vent.push(lpSpoerg(L));
      retSpil(m.k, m.navn, spilTekst(s))
        .then(function () {
          return Promise.all(vent);
        })
        .then(function () {
          var nede = brug
              .filter(function (n) {
                return (LS_get(BOG[n].gemt, null) || { at: 0 }).at < start - 2e4;
              })
              .map(bogNavn),
            kl = R(Date.now() / 1e3),
            nyeste = (friske[m.k + "|" + m.navn] || f).s;
          return retSpil(
            m.k,
            m.navn,
            spilTekst(
              nyeste,
              (nede.length < brug.length ? "🔄 " + (bedstPris(nyeste) ? "Odds læst kl. " : "Ingen odds endnu, søgt kl. ") + kl + "\n" : "") +
                (nede.length ? "⚠️ " + opregn(nede) + " kunne ikke læses kl. " + kl + "\n" : ""),
            ),
          );
        })
        .catch(function () {})
        .then(function () {
          delete soeger[m.k];
        });
      return "🔄 Søger hos " + opregn(navne) + ". Beskeden bliver rettet om lidt";
    }
    // Den bedste pris hos de sider, vi laeser. 0: ingen odds
    function bedstPris(s) {
      return Math.max(bogOdds(BOG.ds, s) || 0, bet25(s) || 0, casinohouse(s) || 0);
    }
    // ---------- 9.32: lyd kun, naar prisen er over minimum (Philip 25/12 2026) ----------
    // Alle de priser, vi kender, er under minimum. Kendes ingen pris, er svaret nej, og saa er der lyd som foer
    function forLavt(s) {
      var pris = bedstPris(s);
      return !!pris && !unitsVed(pris, trinFor(s));
    }
    // Et nyt spil venter kort paa odds, saa lyden kan vaelges. Den foerste pris over minimum sender beskeden med det samme.
    // Der ventes kun paa sider, der har givet odds det seneste doegn
    var VENTPRIS = 8e3,
      ventFra = {};
    function ventPris(s, svar) {
      var n = s.e.id + "|" + s.type,
        pris = bedstPris(s);
      if (s.e.st !== "notstarted" || (pris && !forLavt(s))) return false;
      var venter = Object.keys(BOG).some(function (b) {
        return BOG[b].venter && !BOG[b].kunLuk && BOG[b].liga[s.type] && Date.now() - (LS_get(BOG[b].gemt, {}).at || 0) < 864e5;
      });
      if (!venter) return false;
      if (!ventFra[n]) {
        ventFra[n] = Date.now();
        svar.push(
          new Promise(function (ok) {
            setTimeout(ok, VENTPRIS);
          }),
        );
      }
      return Date.now() - ventFra[n] < VENTPRIS - 100;
    }
    // Har Philip endnu ikke set en pris over minimum paa et spil, der stadig kan spilles?
    function manglerPris(s) {
      var navn = regelNavn(s),
        id = String(s.e.id),
        r = LS_get("ttSvar", {})[id] || {},
        min = trinFor(s)[0][0],
        lydloes = sendt("st|" + id + "|" + s.type), // beskeden kom uden lyd, saa en rettelse i den er ikke nok
        S = LS_get("ttBesk", {});
      if (s.e.st !== "notstarted" || !sendt("ny|" + id + "|" + s.type) || sendt("nej|" + id) || sendt("od|" + id + "|" + s.type)) return false;
      // paamindelsen har selv de nyeste odds med
      if (r.svar === "ja" || r.grund === "n" || !vises(s) || regelPause(s.type) || s.e.t - Date.now() / 1e3 < (lydloes ? 30 : PAAMIND + 75))
        return false;
      return (
        lydloes ||
        !Object.keys(S).some(function (mid) {
          var m = laesBesked(S[mid].t);
          return m && m.k === id && m.navn === navn && Math.max(m.ds || 0, m.be || 0, m.ch || 0) >= min;
        })
      );
    }
    // Er prisen kommet over minimum siden beskeden, kommer der een ny besked med lyd. En rettelse er stille og bliver ikke set
    function prisKommet(L) {
      var S = LS_get("ttBesk", {});
      L.filter(manglerPris).forEach(function (s) {
        var id = String(s.e.id),
          navn = regelNavn(s),
          mine = Object.keys(S).filter(function (mid) {
            var m = laesBesked(S[mid].t);
            return m && m.k === id && m.navn === navn;
          });
        // helt nye beskeder faar prisen ved rettelsen, medmindre de kom uden lyd
        if (
          !mine.length ||
          (!sendt("st|" + id + "|" + s.type) &&
            mine.some(function (mid) {
              return Date.now() - S[mid].at < 9e4;
            }))
        )
          return;
        if (!bedstPris(s)) return;
        var tekst = spilTekst(s, "🔄 Odds læst kl. " + R(Date.now() / 1e3) + "\n");
        if (!unitsVed(bedstPris(s), trinFor(s))) {
          // for lavt: en stille rettelse. Kun efter "Ikke åbent" kommer der en besked, uden lyd og kun een gang
          var r = LS_get("ttSvar", {})[id] || {};
          if (r.grund === "l" && r.uden)
            j("lavt|" + id + "|" + s.type, "🏓 " + navn + " · kl. " + R(s.e.t) + " 💰 Odds er åbnet, men for lave", tekst, true);
          return void retSpil(id, navn, tekst);
        }
        j("od|" + id + "|" + s.type, "🏓 " + navn + " · kl. " + R(s.e.t) + " 💰 Nu er der odds", tekst);
        retSpil(id, navn, tekst);
      });
    }
    function y() {
      var e = document.getElementById("tt9-tg");
      e && (e.innerHTML = g() ? '📱 Telegram: <b style="color:#34d399">aktiv</b>' : '📱 Telegram: <b style="color:#fbbf24">ikke sat op</b>');
    }
    function b(e, t, stille, fejlet, knapper) {
      var n = g();
      if (n)
        try {
          (function proev(nr) {
            var vej = k(n, e, t, stille, knapper)
              .then(function (r) {
                if (r && r.ok && knapper) beskedHusk(e + "\n" + t, r.result && r.result.message_id);
                // 429/5xx er midlertidigt. Andre afvisninger, fx forkert token, hjaelper det ikke at gentage.
                if (r && !r.ok && (r.error_code === 429 || r.error_code >= 500)) throw r;
              })
              .catch(function (r) {
                if (nr < 3) setTimeout(proev, Math.max(5e3 * nr, 1e3 * ((r && r.parameters && r.parameters.retry_after) || 0)), nr + 1);
                else if (fejlet) fejlet();
              });
            undervejs.push(vej);
          })(1);
        } catch (e) {}
      else {
        var o = window.__ttRelayWin;
        if (!o || o.closed || !i) return (r.push([e, t]), void (r.length > 20 && r.shift()));
        try {
          o.postMessage({ ttpush: 1, title: e, text: t }, "https://ntfy.sh");
        } catch (e) {}
      }
    }
    function w(e, t) {
      return Object.prototype.hasOwnProperty.call(e, t);
    }
    // ---------- 9.44: Philips egne resultater pr. regel under den forventede ROI ----------
    // Tallene ligger kun i browseren, aldrig i koden, som er offentlig. ttEgne: { til: "2026-12-27", r: { R1: [spil, vundet, resultat] } }
    // er de bogfoerte kuponer til og med den dag (resultat med 1 unit pr. spil paa kampvinder). Derefter taelles 👍 med odds i ttSvar.
    // Uden ttEgne vises intet, for saa ville tallet mangle det meste
    function egne(type) {
      var b = LS_get("ttEgne", null),
        svar = LS_get("ttSvar", {}),
        navn = gruppeNavn(gruppe(type));
      if (!b || !b.til || !b.r) return null;
      var u = (b.r[gruppe(type)] || [0, 0, 0]).slice();
      Object.keys(svar).forEach(function (k) {
        var r = svar[k];
        // refill (r1-1) har sin egen regel
        if (!/^\d+$/.test(k) || r.svar !== "ja" || (r.res !== 0 && r.res !== 1) || !(r.fik > 1)) return;
        if (String(r.navn).replace(" ★", "") !== navn || svarDag(r) <= b.til) return;
        u[0]++;
        u[1] += r.res;
        u[2] += r.res ? r.fik - 1 : -1;
      });
      return u;
    }
    // Kampens dato i Danmark: beskeden kan vaere sendt foer midnat om en kamp efter midnat
    function svarDag(r) {
      var dag = function (ms) {
          return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
        },
        sendt = +new Date(r.sendt).toLocaleTimeString("en-GB", { timeZone: "Europe/Copenhagen", hour: "2-digit" }).slice(0, 2);
      return dag(r.sendt + (sendt >= 18 && parseInt(r.kl, 10) < 8 ? 432e5 : 0));
    }
    function egneTekst(type) {
      var u = egne(type);
      if (!u) return "";
      if (!u[0]) return "<br><b>Dine egne:</b> ingen afgjorte spil endnu";
      var p = Math.round((100 * u[2]) / u[0]);
      return (
        "<br><b>Dine egne" +
        (gruppe(type) === "OPG" ? " opgiverspil" : "") +
        ":</b> " +
        u[0] +
        " spil, " +
        u[1] +
        " vundet, ROI <b>" +
        (p < 0 ? "−" : "+") +
        Math.abs(p) +
        " %</b>" +
        (u[0] < 100 ? " (få spil, så tallet svinger meget)" : "")
      );
    }
    function x(e) {
      var t,
        n = e.giver;
      return (
        "R1" === e.type
          ? (t = n
              ? "<b>Situation:</b> 1-1-spiller (kæmper for at gå videre) mod en 0-2-spiller, der ofte giver op, når han er ude. Få spil, så ROI er usikker. Almindelig R1: <b>ca. +20 %</b> fra odds 1,60"
              : "<b>Situation:</b> 1-1-spiller (kæmper for at gå videre) mod 0-2-spiller (allerede ude). <b>ROI ca. +20 %</b> fra odds 1,60 (±5, 1.767 spil). Mod en modstander med stærk tabshistorik <b>ca. +30 %</b> fra 1,50 (±8, 455 spil)")
          : "R2" === e.type
            ? (t = n
                ? "<b>Situation:</b> begge allerede videre (2-0), og hjemmespilleren er opgiver. R2 fra odds 2,00: <b>ROI ca. +15 %</b> (±13, 294 spil). Opgiver-tillægget: for lidt data endnu"
                : "<b>Situation:</b> begge allerede videre (2-0), spil udespilleren. <b>ROI ca. +15 %</b> fra odds 2,00 (±13, 294 spil). Under 2,00 giver den ca. 0")
            : "G02" === e.type
              ? (t =
                  "<b>Situation:</b> opgiver står 0-2 (ude) mod en 2-0-spiller. <b>ROI ca. +44 %</b> fra odds 1,50 (kun 59 spil, 80 % vundet). Nok for højt, fordi opgiverne er udvalgt efter deres resultater")
              : "G21" === e.type
                ? (t =
                    "<b>Situation:</b> opgiver står 2-0 (videre) mod en 1-1-spiller, der kæmper for at gå videre. <b>ROI ca. +31 %</b> fra odds 1,75 (kun 81 spil, 64 % vundet), men kun ca. +9 % siden nov. 2025. Nok for højt, fordi opgiverne er udvalgt efter deres resultater")
                : "E32" === e.type
                  ? (t =
                      "<b>Situation:</b> omkamp i samme pulje; taberen fra første møde (3-2) har haft 2 kampe kortere pause. Vundet 58–61 % hvert år (ca. 1.600 kampe). <b>ROI ca. +21 %</b> fra odds 1,80 (±15, 236 spil, regnet sammen med TT Elite ②)")
                  : "EK" === e.type
                    ? (t =
                        "<b>Situation:</b> omkamp samme dag; spilleren tabte første møde 2-3 og har haft kortest pause. Vundet 58–60 % hvert år (ca. 10.000 kampe). <b>ROI ca. +22 %</b> fra odds 1,85 (±19, 160 spil med odds)")
                    : "S5" === e.type
                      ? (t =
                          "<b>Situation:</b> sidste puljekamp; 2-1-spiller (kæmper for at gå videre) mod 0-3-spiller (ude). <b>ROI ca. −1 %</b> (kun 32 spil med odds). Tælles kun, spilles ikke")
                      : "LS" === e.type
                        ? (t =
                            "<b>Situation:</b> samme stilling i sidste puljekamp (begge i finalen eller begge i bronzekampen) – spil på udespilleren. <b>ROI ca. −8 til −12 %</b> på rettede tal; det gamle høje tal skyldtes en fejl i Sofascores historik. Tælles kun, spilles ikke")
                        : "LR1" === e.type
                          ? (t =
                              "<b>Situation:</b> 1-1-spiller (kæmper for finalen) mod 0-2-spiller. Vundet ca. 58 % (rettede tal). <b>ROI ca. +10 %</b> fra odds 1,60 (±6, 1.154 spil med odds)")
                          : "LS5" === e.type
                            ? (t =
                                "<b>Situation:</b> 5-mandspulje, sidste kamp: 2-1-spiller mod 0-3-spiller (ude). Vundet ca. 66 %. <b>ROI ca. +16 %</b> fra odds 1,60 (±16, 152 spil, usikkert)")
                            : "LR30" === e.type
                              ? (t =
                                  "<b>Situation:</b> finale/bronze mod samme modstander, som han slog 3-0 i puljen. Vundet 62 % (4.780 kampe, forv. 52 %), svagere i 2026 (ca. 58 %). ROI: ikke målt endnu")
                              : "LH" === e.type
                                ? (t =
                                    "<b>Situation:</b> hjemmespilleren har lige spillet en pulje, modstanderen har ikke spillet i dag. Vundet 64–68 %. <b>ROI ca. +16 %</b> fra odds 1,40 (±8, 455 spil med odds), men faldende: ca. +8 % i 2026")
                                : "LV" === e.type
                                  ? (t =
                                      "<b>Situation:</b> udespilleren vandt sin sidste kamp 3-0, hjemmespilleren tabte sin 0-3. Vundet 64 % (1.281 kampe). <b>ROI ca. +11 %</b> fra odds 1,40 (±7, 674 spil med odds)")
                                  : "SR32" === e.type &&
                                    (t =
                                      "<b>Situation:</b> finale/bronze mod samme modstander, som vandt 3-2 i puljen. Taberen vinder omkampen 57–58 %, når han ikke har haft længst hvile (2.446 kampe). Nulpunkt ved odds ca. 1,75. ROI: ikke målt endnu (ingen odds på Sofascore)"),
        t ? '<br><span style="opacity:.75;font-size:11px">' + t + egneTekst(e.type) + "</span>" : ""
      );
    }
    function S(e) {
      return (e && (e.shortName || e.name)) || "?";
    }
    function R(e) {
      return new Date(1e3 * e).toLocaleTimeString("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" });
    }
    function T(e) {
      if (!e) return null;
      var t = e.split("/"),
        n = +t[0],
        i = +t[1];
      return i ? +(1 + n / i).toFixed(2) : null;
    }
    function E(e) {
      var t = document.createElement("span");
      return ((t.textContent = String(e)), t.innerHTML);
    }
    function I(e) {
      return Math.min(e.h, e.a) + "_" + Math.max(e.h, e.a);
    }
    function L(e, streng) {
      return fetch(e, { signal: AbortSignal.timeout(2e4) }).then(function (e) {
        if (403 === e.status || 429 === e.status) throw new Error("403");
        if (streng && e.status >= 500) throw new Error("serverfejl");
        return e.ok ? e.json() : null;
      });
    }
    function O() {
      try {
        ((d = d || new (window.AudioContext || window.webkitAudioContext)()),
          [0, 0.25].forEach(function (e) {
            var t = d.createOscillator(),
              n = d.createGain();
            ((t.frequency.value = 880),
              (n.gain.value = 0.15),
              t.connect(n),
              n.connect(d.destination),
              t.start(d.currentTime + e),
              t.stop(d.currentTime + e + 0.15));
          }));
      } catch (e) {}
    }
    function j(e, t, n, stille) {
      if (!sendt(e)) {
        (husk(e),
          b(
            t,
            n,
            stille,
            function () {
              glem(e); // naaede ikke frem: sendes igen ved naeste scanning, hvis spillet stadig er aabent
            },
            svarSendt(t + "\n" + n),
          ),
          stille || O());
        try {
          !stille && "Notification" in window && "granted" === Notification.permission && new Notification(t, { body: n, tag: e });
        } catch (e) {}
        var i = document.getElementById("tt9-alert");
        i.innerHTML =
          '<div style="background:#b45309;color:#fff;border-radius:6px;padding:6px 8px;margin:4px 0"><b>' +
          E(t) +
          "</b><br>" +
          E(n) +
          "</div>" +
          i.innerHTML;
      }
    }
    function _(e, t) {
      var n = p.day[e] || (p.day[e] = { at: 0, j: null, p: null });
      return n.at && Date.now() - n.at < t
        ? Promise.resolve(n.j)
        : (n.p ||
            (n.p = L(e, true).then(
              function (e) {
                return ((n.at = Date.now()), (n.j = e), (n.p = null), e);
              },
              function (e) {
                if (((n.p = null), String(e).indexOf("403") >= 0)) throw e;
                return n.j;
              },
            )),
          n.p);
    }
    // Har en kamp i ligaen forladt live-listen siden sidst, er den slut, og dagens liste skal hentes igen med det samme.
    var varLive = {};
    function slut(liga, live) {
      if (!live || !live.events) return false;
      var nu = {},
        foer = varLive[liga] || {};
      live.events.forEach(function (x) {
        if (x.tournament && x.tournament.uniqueTournament && x.tournament.uniqueTournament.id === liga && x.status && "inprogress" === x.status.type)
          nu[x.id] = 1;
      });
      varLive[liga] = nu;
      return Object.keys(foer).some(function (id) {
        return !nu[id];
      });
    }
    function D(e) {
      var t = [-1, 0, 1].map(function (t) {
        return (
          "/api/v1/unique-tournament/" +
          e +
          "/scheduled-events/" +
          ((n = t), new Date(Date.now() + 864e5 * n).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" }))
        );
        var n;
      });
      return ((p.live && Date.now() - p.liveAt < 55e3) ||
        ((p.liveAt = Date.now()),
        (p.live = L("/api/v1/sport/table-tennis/events/live").catch(function (e) {
          throw ((p.live = null), e);
        }))),
      p.live).then(function (n) {
        var i = {};
        ((n && n.events) || []).forEach(function (e) {
          i[e.id] = 1;
        });
        var r = p.day[t[1]],
          o = !1;
        return (
          r &&
            r.j &&
            (r.j.events || []).forEach(function (t) {
              t.status &&
                "inprogress" === t.status.type &&
                !i[t.id] &&
                t.tournament &&
                t.tournament.uniqueTournament &&
                t.tournament.uniqueTournament.id === e &&
                (o = !0);
            }),
          (slut(e, n) || (o && Date.now() - r.at > 5e4)) && r && (r.at = 0),
          Promise.all([_(t[0], 36e5), _(t[1], e === 19041 ? 11e4 : 3e5), _(t[2], 36e5)]).then(function (q) {
            var lister = [0, 1, 2]
              .map(function (x) {
                return { at: (p.day[t[x]] || {}).at || 0, j: q[x] };
              })
              .concat({ at: p.liveAt, j: n })
              .sort(function (x, y) {
                return x.at - y.at;
              });
            t = lister.map(function (x) {
              return x.j;
            });
            var i = {},
              doed = (AFLYST[e] = {});
            return (
              t.forEach(function (t) {
                ((t && t.events) || []).forEach(function (t) {
                  if (t.tournament && t.tournament.uniqueTournament && t.tournament.uniqueTournament.id === e && t.homeTeam && t.awayTeam) {
                    var n = t.status && t.status.type;
                    delete doed[t.id];
                    if ("canceled" === n || "postponed" === n) {
                      delete i[t.id];
                      doed[t.id] = { t: t.startTimestamp, h: t.homeTeam.id, a: t.awayTeam.id };
                    }
                    // en faerdig kamp kan ikke blive ufaerdig igen, selv om en liste halter efter
                    if (i[t.id] && B(i[t.id]) && "finished" !== n) return;
                    "canceled" !== n &&
                      "postponed" !== n &&
                      (i[t.id] = {
                        id: t.id,
                        t: t.startTimestamp,
                        st: n,
                        h: t.homeTeam.id,
                        a: t.awayTeam.id,
                        hn: S(t.homeTeam),
                        an: S(t.awayTeam),
                        w: vinder(t),
                        hc: t.homeScore ? t.homeScore.current : null,
                        ac: t.awayScore ? t.awayScore.current : null,
                        s: P(t),
                        ns: nuSaet(t),
                        slug: t.slug,
                        cid: t.customId,
                      });
                  }
                });
              }),
              Object.keys(i)
                .map(function (e) {
                  return i[e];
                })
                .sort(function (e, t) {
                  return e.t - t.t || e.id - t.id;
                })
            );
          })
        );
      });
    }
    // Peger Sofascores vinderfelt paa den, der tabte efter saetcifrene, er resultatet usikkert, og kampen taeller ikke med.
    function vinder(t) {
      var h = t.homeScore ? t.homeScore.current : null,
        a = t.awayScore ? t.awayScore.current : null;
      if (t.status && t.status.type === "finished" && h != null && a != null && h !== a && (t.winnerCode === 1) !== h > a) return null;
      return t.winnerCode;
    }
    function tilKampe(liste, u) {
      var i = {};
      liste.forEach(function (t) {
        var n = t.status && t.status.type,
          q = t.tournament && t.tournament.uniqueTournament;
        if (!t.homeTeam || !t.awayTeam || n === "canceled" || n === "postponed" || (q && q.id !== u)) return;
        i[t.id] = {
          id: t.id,
          t: t.startTimestamp,
          st: n,
          h: t.homeTeam.id,
          a: t.awayTeam.id,
          hn: S(t.homeTeam),
          an: S(t.awayTeam),
          w: vinder(t),
          hc: t.homeScore ? t.homeScore.current : null,
          ac: t.awayScore ? t.awayScore.current : null,
        };
      });
      return Object.keys(i)
        .map(function (k) {
          return i[k];
        })
        .sort(function (x, y) {
          return x.t - y.t || x.id - y.id;
        });
    }
    function H(e, t) {
      e = RID[e] || e;
      if (e >= EGNE) return Promise.resolve({ pre: null, live: null }); // Sofascore har ikke kampen
      var n = c[e];
      return n && Date.now() - n.at < (t ? 55e3 : 3e5)
        ? Promise.resolve(n.o)
        : (function (e) {
            return L("/api/v1/event/" + e + "/odds/1/all")
              .catch(function () {
                return null;
              })
              .then(function (e) {
                var t = { pre: null, live: null };
                return (
                  ((e && e.markets) || []).forEach(function (e) {
                    if ("Full time" === e.marketName) {
                      var n = (e.choices || []).find(function (e) {
                          return "1" === e.name;
                        }),
                        i = (e.choices || []).find(function (e) {
                          return "2" === e.name;
                        }),
                        r = [T(n && n.fractionalValue), T(i && i.fractionalValue)];
                      e.isLive ? (t.live = r) : (t.pre = r);
                    }
                  }),
                  t
                );
              });
          })(e).then(function (t) {
            return ((c[e] = { at: Date.now(), o: t }), t);
          });
    }
    function P(e) {
      for (var t = e.homeScore || {}, n = e.awayScore || {}, i = (t.current || 0) + (n.current || 0), r = [], o = 1; o <= i && o <= 5; o++) {
        var a = t["period" + o],
          l = n["period" + o];
        if (null == a || null == l) break;
        r.push([a, l]);
      }
      return r;
    }
    function C(e, t) {
      t = t || "S5";
      var n = NOW() / 1e3,
        i = [];
      return (
        e.forEach(function (r) {
          if (!(("notstarted" !== r.st && "inprogress" !== r.st) || r.t > n + 10800)) {
            var o = e.filter(function (e) {
                return Math.abs(e.t - r.t) < 21600;
              }),
              a = {},
              // Puljen kendes paa spillernes tre seneste kampe og dem lige efter. En pulje tidligere paa aftenen med andre
              // modstandere maa ikke taelle med (saadan blev op mod hver syvende Liga Pro Ⓒ overset om natten)
              seneste = function (p) {
                return o
                  .filter(function (g) {
                    return (
                      (g.h === p || g.a === p) &&
                      (g.t < r.t || (g.t === r.t && g.id < r.id)) &&
                      ["finished", "inprogress", "notstarted"].indexOf(g.st) >= 0
                    );
                  })
                  .sort(function (x, y) {
                    return x.t - y.t || x.id - y.id;
                  })
                  .slice(-3);
              },
              c = seneste(r.h),
              f = seneste(r.a);
            ((a[r.h] = 1),
              (a[r.a] = 1),
              c
                .concat(
                  f,
                  o.filter(function (g) {
                    return g.t > r.t && g.t <= r.t + 7500 && (g.h === r.h || g.a === r.h || g.h === r.a || g.a === r.a);
                  }),
                )
                .forEach(function (e) {
                  ((a[e.h] = 1), (a[e.a] = 1));
                }));
            var l = Object.keys(a).map(Number),
              treModstandere = function (L) {
                var par = {};
                L.forEach(function (g) {
                  par[I(g)] = 1;
                });
                return 3 === Object.keys(par).length && !par[I(r)];
              };
            if (5 === l.length) {
              var s = o
                  .filter(function (e) {
                    return l.indexOf(e.h) >= 0 && l.indexOf(e.a) >= 0;
                  })
                  .sort(function (e, t) {
                    return e.t - t.t || e.id - t.id;
                  }),
                d = {};
              if (
                (s.forEach(function (e) {
                  d[I(e)] = 1;
                }),
                10 === Object.keys(d).length)
              ) {
                if (3 === c.length && 3 === f.length && treModstandere(c) && treModstandere(f) && c.concat(f).every(B)) {
                  var m = c.filter(function (e) {
                      return M(e) === r.h;
                    }).length,
                    h = f.filter(function (e) {
                      return M(e) === r.a;
                    }).length;
                  2 === m && 0 === h
                    ? i.push({ e: r, type: t, why: "5-mandspulje 2-1 mod 0-3", pick: r.hn, pickHome: !0 })
                    : 2 === h && 0 === m && i.push({ e: r, type: t, why: "5-mandspulje 2-1 mod 0-3", pick: r.an, pickHome: !1 });
                }
              }
            }
          }
        }),
        i
      );
    }
    function B(e) {
      return "finished" === e.st && (1 === e.w || 2 === e.w);
    }
    function M(e) {
      return 1 === e.w ? e.h : e.a;
    }
    // En spillers finale i den gamle pulje kan staa til at begynde lige efter den nye puljes foerste kamp (10/9 2026: 1 minut).
    // Op til 5 minutter er det kun tidsplanen, naar spilleren ikke selv er med i den foerste kamp.
    function overlap(g, foerste) {
      return g.t >= foerste.t && g.t - foerste.t <= 300 && [foerste.h, foerste.a].indexOf(g.h) < 0 && [foerste.h, foerste.a].indexOf(g.a) < 0;
    }
    // Moedes de samme fire i en ny pulje lige efter den gamle, begynder den med de samme fire kampe, efter at den
    // gamle pulje er slut (Medek mod Mares 24/12 2026). Ellers er vinduet bare forskudt inde i den gamle pulje.
    function nyRunde(gammel, r, c, liste) {
      // Er finalen og bronzekampen spillet, er de naeste kampe en ny pulje, ogsaa naar den begynder med to andre par
      var slutspil = function () {
        var P = [gammel[0].h, gammel[0].a, gammel[1].h, gammel[1].a],
          par = {};
        liste.forEach(function (g) {
          if (g.t > gammel[5].t && g.t < r.t && P.indexOf(g.h) >= 0 && P.indexOf(g.a) >= 0) par[I(g)] = 1;
        });
        return 2 === Object.keys(par).length;
      };
      var runde = function (x, i) {
        return [I(x[i]), I(x[i + 1])].sort().join();
      };
      return (
        !!gammel &&
        r.t > gammel[5].t &&
        ((runde(c, 0) === runde(gammel, 0) && runde(c, 2) === runde(gammel, 2)) || slutspil()) &&
        c[5].t - r.t <= 10800
      );
    }
    function F(e) {
      var puljer = {}; // de fire spillere -> deres seneste hele pulje
      for (var t = {}, n = NOW() / 1e3, i = 0; i < e.length; i++)
        for (var r = e[i], o = i + 1; o < e.length && e[o].t - r.t <= 7200; o++) {
          var a = e[o];
          if (a.h !== r.h && a.h !== r.a && a.a !== r.h && a.a !== r.a) {
            var l = [r.h, r.a, a.h, a.a],
              s = l.slice().sort().join(",") + "|" + r.id;
            if (!t[s]) {
              for (var foer = {}, u = i - 1; u >= 0 && r.t - e[u].t <= 7200; u--)
                if (l.indexOf(e[u].h) >= 0 && l.indexOf(e[u].a) >= 0) foer[I(e[u])] = 1;
              var d = Object.keys(foer).some(function (k) {
                var q = k.split("_").map(Number);
                return foer[
                  l
                    .filter(function (x) {
                      return q.indexOf(x) < 0;
                    })
                    .sort(function (x, y) {
                      return x - y;
                    })
                    .join("_")
                ];
              });
              {
                for (var p = {}, c = [], f = i; f < e.length && e[f].t - r.t <= 18000; f++) {
                  var m = e[f];
                  if (!(l.indexOf(m.h) < 0 || l.indexOf(m.a) < 0 || p[I(m)]) && ((p[I(m)] = 1), c.push(m), 6 === c.length)) break;
                }
                if (6 === c.length && !(d && foer[I(c[4])] && foer[I(c[5])] && !nyRunde(puljer[l.slice().sort().join()], r, c, e))) {
                  var tidlig = function (g) {
                    return c.slice(0, 4).some(function (x) {
                      return I(x) === I(g) && g.t - x.t > 600; // samme kamp kan staa to gange paa Sofascore
                    });
                  };
                  for (var h = !1, v = 0; v < e.length; v++) {
                    var g = e[v];
                    if (
                      !(g.t < c[0].t || g.t > c[5].t || overlap(g, c[0])) &&
                      (l.indexOf(g.h) >= 0 != l.indexOf(g.a) >= 0 || (l.indexOf(g.h) >= 0 && c.indexOf(g) < 0 && tidlig(g)))
                    ) {
                      h = !0;
                      break;
                    }
                  }
                  if (!h) {
                    var k = {};
                    (c.slice(0, 4).forEach(function (e) {
                      ((k[e.h] = (k[e.h] || 0) + 1), (k[e.a] = (k[e.a] || 0) + 1));
                    }),
                      l.every(function (e) {
                        return 2 === k[e];
                      }) &&
                        ((puljer[l.slice().sort().join()] = c), !0) &&
                        (c[5].t < n - 10800 ||
                          (t[s] = {
                            P: l,
                            rr: c,
                            sidste: e.some(function (g) {
                              return g.t > c[4].t + 600 && g.t <= c[5].t && c.indexOf(g) < 0 && I(g) === I(c[4]);
                            })
                              ? [c[4]]
                              : c.slice(4),
                          })));
                  }
                }
              }
            }
          }
        }
      return Object.keys(t).map(function (e) {
        return t[e];
      });
    }
    function N(e, t) {
      var n = e.e,
        a = "R1" === e.type ? " | " + E(r1Historik(e)) : "",
        x = m[e.type];
      if ("inprogress" !== n.st)
        return (
          a +
          " | Indsats før kamp: " +
          (x.off
            ? '<b style="color:#9ca3af">' + (x.msg || "spil ikke (ingen fordel med rigtige odds)") + "</b>"
            : "R1" === e.type
              ? "tjek odds: <b>" + trinTekst(r1Trin(e)) + " + 1 unit −1,5 sæt</b>"
              : "tjek odds: <b>" + trinTekst(x.trin) + saetTekst(x) + "</b>")
        );
      var d = ((e.pickHome ? n.hc : n.ac) || 0) + "-" + ((e.pickHome ? n.ac : n.hc) || 0),
        p = (function (e, t) {
          if ("R1" === e.type && "2-2" === t && e.e.s && e.e.s.length >= 3) {
            for (var n = 0, i = 0; i < 3; i++) {
              var r = e.e.s[i];
              r[0] > r[1] == !!e.pickHome && n++;
            }
            if (2 === n) return { min: 1.85, note: "førte 2-1, modstanderen har lige udlignet" };
            if (1 === n) return { min: 1.85, note: "udlignede fra 1-2" };
          }
          return { min: (o[e.type].live || {})[t] || null, note: "" };
        })(e, d),
        c = p.min,
        spil = ("R1" === e.type || "R2" === e.type) && c;
      return (
        (a += ' | <span style="color:#fbbf24">LIVE ' + E(e.pick) + " " + d + " i sæt" + (p.note ? " (" + p.note + ")" : "") + "</span>"),
        c && (a += " (værdi ved ≥" + c.toFixed(2) + ")"),
        spil && (a += ' → <b style="color:#fbbf24">tjek live-odds: ≥' + c.toFixed(2) + " = 1 unit</b>"),
        (s[e.type] || []).indexOf(d) >= 0 &&
          spil &&
          refillAaben(e) &&
          !regelPause(e.type) &&
          j(
            n.id + "|" + d,
            "🏓 R1 refill · " + d + " i sæt" + (p.note ? " (" + p.note + ")" : ""),
            "\n" +
              spilLinje(e.pick, n) +
              "\nVinder live: 1u fra " +
              c.toFixed(2) +
              "\n\nℹ️ " +
              (n.ns
                ? e.pick +
                  " er " +
                  (e.pickHome ? n.ns[0] + "-" + n.ns[1] : n.ns[1] + "-" + n.ns[0]) +
                  " i " +
                  ((n.hc || 0) + (n.ac || 0) + 1) +
                  ". sæt. "
                : "") +
              "Kun lige i starten af sættet, højst ét refill pr. kamp." +
              link(n),
          ),
        a
      );
    }
    // Fjerner Sofascore den ene af to dubletter, efter spillet er sendt, maa det ikke sendes igen under det andet id
    function alleredeMeldt(s) {
      return Object.keys(spilIdx).some(function (n) {
        var x = spilIdx[n];
        return (
          x.type === s.type &&
          x.id !== s.e.id &&
          Math.abs(x.t - s.e.t) <= 900 &&
          x.pick === s.pick &&
          [x.hn, x.an].sort().join() === [s.e.hn, s.e.an].sort().join() &&
          !sendt("ny|" + s.e.id + "|" + s.type) &&
          sendt("ny|" + x.id + "|" + x.type)
        );
      });
    }
    // Er spilleren allerede 4 point eller mere bagud i saettet, passer mindsteoddset ikke laengere
    // Bliver den afgoerende kamp foerst faerdig, naar den naeste er begyndt, naar beskeden stadig ud i foerste saet.
    function ligeStartet(e) {
      return "inprogress" === e.e.st && !e.e.hc && !e.e.ac && e.e.t * 1e3 > Date.now() - 9e5 && refillAaben(e);
    }
    function refillAaben(e) {
      var q = e.e.ns;
      return !q || (e.pickHome ? q[1] - q[0] : q[0] - q[1]) < 4;
    }
    // pointstillingen i det saet, der spilles nu
    function nuSaet(t) {
      var h = t.homeScore || {},
        a = t.awayScore || {},
        k = "period" + ((h.current || 0) + (a.current || 0) + 1);
      return h[k] == null || a[k] == null ? null : [h[k], a[k]];
    }
    function indsats(t, s) {
      var n = m[t];
      return "R1" === t
        ? r1Historik(s) + " | " + trinTekst(r1Trin(s)) + " + 1 unit −1,5 sæt"
        : "EK" === t
          ? "Odds under " + mindste(t).toFixed(2) + ": spil ikke. " + trinTekst(n.trin)
          : trinTekst(n.trin) + saetTekst(n);
    }
    // ---------- 9.18: hvem spiller faktisk? Liga Pros egen side (tt-danskespil.user.js henter den) ----------
    // ttLP: { at, kampe: [{ t, st, h, a, hi, ai }] }, programmet for de turneringer, scanneren har spurgt om
    // ttLPret: { "<kamp-id>": { hj: 1 hvis hjemmespilleren er skiftet, fra, id, navn, at } }
    function lpMatch(e) {
      var P = LS_get("ttLP", null),
        samme = function (n, x) {
          return sammeNavn(n, x) || sammeNavn(n, x, 1);
        },
        med = function (n, k) {
          return samme(n, k.h) || samme(n, k.a);
        };
      if (!P || !P.kampe || Date.now() - P.at > 9e5) return null; // aeldre end et kvarter: ikke bekraeftet
      var K = P.kampe.filter(function (k) {
          return Math.abs(k.t - e.t) <= 1200;
        }),
        H = K.filter(function (k) {
          return med(e.hn, k);
        }),
        A = K.filter(function (k) {
          return med(e.an, k);
        });
      if (
        K.some(function (k) {
          return (samme(e.hn, k.h) && samme(e.an, k.a)) || (samme(e.hn, k.a) && samme(e.an, k.h));
        })
      )
        return { ok: 1 };
      // praecis een af de to spiller, og kun i een kamp: den anden er skiftet ud. Alt andet er uafklaret
      if (H.length + A.length !== 1) return null;
      var k = H[0] || A[0],
        blev = H.length ? e.hn : e.an,
        ny = samme(blev, k.h) ? { id: k.ai, navn: k.a } : { id: k.hi, navn: k.h };
      return { hj: H.length ? 0 : 1, id: ny.id, navn: ny.navn };
    }
    // Retter modstanderen i Liga Pro-listen, foer reglerne regnes. Rettelsen huskes i 36 timer
    function lpRet(liste) {
      var R = LS_get("ttLPret", {}),
        foer = JSON.stringify(R);
      Object.keys(R).forEach(function (id) {
        if (Date.now() - R[id].at > 1296e5) delete R[id];
      });
      var ud = liste.map(function (e) {
        var m = e.st === "notstarted" || e.st === "inprogress" ? lpMatch(e) : null,
          x = R[e.id];
        if (m && m.ok) delete R[e.id];
        else if (m) R[e.id] = x = { hj: m.hj, fra: m.hj ? e.hn : e.an, id: m.id, navn: m.navn, at: Date.now() };
        x = R[e.id];
        if (!x || x.fra !== (x.hj ? e.hn : e.an)) return e; // Sofascore har selv rettet navnet
        // spillerens id og navn hos Sofascore, hvis han staar i listen. Ellers et id, der ikke kan ramme en anden
        var kendt = {};
        liste.forEach(function (g) {
          if (sammeNavn(g.hn, x.navn)) kendt[g.h] = g.hn;
          if (sammeNavn(g.an, x.navn)) kendt[g.a] = g.an;
        });
        var ids = Object.keys(kendt),
          dele = x.navn.split(" "),
          id = ids.length === 1 ? +ids[0] : -x.id,
          navn = ids.length === 1 ? kendt[ids[0]] : dele.slice(1).join(" ") + " " + dele[0].charAt(0) + ".",
          blev = x.hj ? e.a : e.h;
        // Sofascore har allerede oprettet den rigtige kamp ved siden af
        if (
          liste.some(function (g) {
            return g.id !== e.id && Math.abs(g.t - e.t) <= 1200 && [g.h, g.a].indexOf(id) >= 0 && [g.h, g.a].indexOf(blev) >= 0;
          })
        )
          return e;
        return Object.assign({}, e, x.hj ? { h: id, hn: navn } : { a: id, an: navn }, { skift: { fra: x.fra, til: navn } });
      });
      if (JSON.stringify(R) !== foer) LS_set("ttLPret", R);
      return ud;
    }
    // ---------- 9.26: kampe, Sofascore mangler ----------
    // Omkampene efter en pulje kommer nogle gange foerst paa Sofascore, naar de er i gang eller spillet (fire spil 24/12 2026).
    // Liga Pros side har dem, saa snart puljen er slut. De faar et eget id over EGNE, og naar Sofascore opretter kampen,
    // beholder den det id, hvis spillet er meldt: saa bliver paamindelse og resultat haengt op paa den samme besked.
    // ttLPny: { "<eget id>": { id, t, h, a, hn, an, at } }
    var EGNE = 9e8,
      RID = {}; // eget id -> Sofascores id, naar kampen er kommet
    function sammePar(g, x) {
      return (g.h === x.h && g.a === x.a) || (g.h === x.a && g.a === x.h);
    }
    function lpMeldt(id) {
      return Object.keys(LS_get("ttAlerted", {})).some(function (k) {
        return k.indexOf("ny|" + id + "|") === 0;
      });
    }
    // Sofascores udgave af en kamp, der allerede er meldt, faar det id, beskeden har
    function lpSammeId(liste, S) {
      Object.keys(S || LS_get("ttLPny", {})).forEach(function (n) {
        var x = (S || LS_get("ttLPny", {}))[n],
          g = liste
            .filter(function (g) {
              return g.id < EGNE && sammePar(g, x) && g.t - x.t > -1500 && g.t - x.t < 2700;
            })
            .sort(function (p, q) {
              return Math.abs(p.t - x.t) - Math.abs(q.t - x.t);
            })[0];
        if (!g || !lpMeldt(x.id)) return;
        RID[x.id] = g.id;
        liste = liste.map(function (y) {
          return y === g ? Object.assign({}, y, { id: x.id }) : y;
        });
      });
      return liste;
    }
    function lpNye(liste) {
      var S = LS_get("ttLPny", {}),
        foer = JSON.stringify(S),
        P = LS_get("ttLP", null),
        nu = Date.now() / 1e3,
        navne = {};
      Object.keys(S).forEach(function (n) {
        if (nu - S[n].t > 129600) delete S[n];
      });
      liste.forEach(function (g) {
        navne[g.h] = g.hn;
        navne[g.a] = g.an;
      });
      var ider = function (navn) {
          return Object.keys(navne)
            .filter(function (p) {
              return sammeNavn(navne[p], navn);
            })
            .map(Number);
        },
        // har Sofascore kampen, eller er en af spillerne optaget paa det tidspunkt?
        findes = function (x) {
          return liste.some(function (g) {
            var d = Math.abs(g.t - x.t);
            if (sammePar(g, x)) return d < 1500 || (g.st === "notstarted" && d < 2700);
            return d < 1200 && (g.h === x.h || g.a === x.h || g.h === x.a || g.a === x.a);
          });
        };
      if (P && P.kampe && !P.alle && Date.now() - P.at < 9e5)
        P.kampe.forEach(function (k) {
          if (k.st !== 1 || k.t > nu + 10800) return;
          // Slutter puljen for sent, er omkampens planlagte tid forbi, foer den kommer paa listen (Kowolowski - Virag 25/12 2026: planlagt
          // 19.00, spillet 19.11). Er den ikke startet, saettes den til om 5 minutter. Det kraever en frisk liste
          var sen = k.t < nu;
          if (sen && (k.t < nu - 1080 || Date.now() - P.at > 18e4)) return;
          var tid = sen ? Math.ceil(nu / 60) * 60 + 300 : k.t;
          var par = [];
          ider(k.h).forEach(function (h) {
            ider(k.a).forEach(function (a) {
              if (h !== a) par.push({ h: h, a: a });
            });
          });
          // to spillere med samme navn: kun det par, der lige har moedt hinanden
          if (par.length > 1)
            par = par.filter(function (x) {
              return liste.some(function (g) {
                return g.st === "finished" && k.t - g.t < 21600 && sammePar(g, x);
              });
            });
          if (par.length !== 1) return;
          var x = par[0],
            kendt = Object.keys(S).filter(function (n) {
              return sammePar(S[n], x) && Math.abs(S[n].t - k.t) < 1500;
            })[0];
          if (kendt) {
            if (!sen)
              S[kendt].t = k.t; // Liga Pro har flyttet kampen
            else if (S[kendt].t < nu && !lpMeldt(kendt)) S[kendt].t = tid;
            return;
          }
          x.t = k.t;
          if (findes(x)) return;
          x.id = EGNE + (Math.floor(k.t / 60) % 1e5) * 1000 + ((x.h + x.a) % 1000);
          S[x.id] = { id: x.id, t: tid, h: x.h, a: x.a, hn: navne[x.h], an: navne[x.a], at: Date.now() };
        });
      if (JSON.stringify(S) !== foer) LS_set("ttLPny", S);
      liste = lpSammeId(liste, S);
      return liste
        .concat(
          Object.keys(S)
            .map(function (n) {
              return S[n];
            })
            .filter(function (x) {
              // en meldt kamp bliver staaende, til resultatet er kommet (lpFaerdig)
              return !x.alle && (x.t > nu || (nu - x.t < LPRES && lpMeldt(x.id))) && !findes(x);
            })
            .map(function (x) {
              return {
                id: x.id,
                t: x.t,
                st: x.t > nu ? "notstarted" : "inprogress",
                h: x.h,
                a: x.a,
                hn: x.hn,
                an: x.an,
                w: null,
                hc: null,
                ac: null,
                egen: 1,
              };
            }),
        )
        .sort(function (x, y) {
          return x.t - y.t || x.id - y.id;
        });
    }
    // ---------- 9.41: hele Liga Pro hos ligaen selv, naar Sofascore mangler den ----------
    // Fra 27/12 2026 kl. 8 til 28/12 kl. 1 og igen fra kl. 8 havde Sofascore ingen kampe i Liga Pro, og 17 spil blev ikke sendt.
    // Har Sofascore naesten ingen kampe omkring nu, spoerges ligaens egen side om hele programmet hvert 2. minut. Kampene gemmes i
    // ttLPny med alle: 1 og ligaens kampnummer i id'et, og de er vaek igen, saa snart Sofascore har kampen.
    // { id, alle: 1, hi, ai, t, st, h, a, hn, an, w, hc, ac, at }
    var lpAlleAt = 0;
    function lpMangler(liste) {
      var nu = Date.now() / 1e3;
      return (
        liste.filter(function (g) {
          return !g.egen && g.st !== "finished" && Math.abs(g.t - nu) < 3600;
        }).length < 3
      );
    }
    function lpProgram(liste) {
      var P = LS_get("ttLP", null),
        S = LS_get("ttLPny", {}),
        foer = JSON.stringify(S),
        nu = Date.now() / 1e3,
        egne = function () {
          return Object.keys(S)
            .map(function (n) {
              return S[n];
            })
            .filter(function (x) {
              return x.alle;
            });
        };
      if (P && P.alle && P.kampe && Date.now() - P.at < 9e5) {
        var navne = {},
          spil = {},
          nr = {},
          antal = {},
          med = {},
          set = {};
        liste.forEach(function (g) {
          navne[g.h] = g.hn;
          navne[g.a] = g.an;
        });
        // 9.47.1: foerst kampe, som begge steder har, med samme to navne paa samme tid. To hos Sofascore kan have samme navn (Strnad J.)
        P.kampe.forEach(function (k) {
          spil[k.hi] = k.h;
          spil[k.ai] = k.a;
          var fundet = {};
          liste.forEach(function (g) {
            if (g.egen || Math.abs(g.t - k.t) > 1500) return;
            if (sammeNavn(g.hn, k.h) && sammeNavn(g.an, k.a)) fundet[g.h + "|" + g.a] = 1;
            if (sammeNavn(g.hn, k.a) && sammeNavn(g.an, k.h)) fundet[g.a + "|" + g.h] = 1;
          });
          var F = Object.keys(fundet);
          if (F.length !== 1) return;
          [k.hi, k.ai].forEach(function (p, i) {
            var q = F[0].split("|")[i];
            (set[p] = set[p] || {})[q] = 1;
          });
        });
        egne().forEach(function (x) {
          nr[x.hi] = x.h;
          nr[x.ai] = x.a;
        });
        // spillerens id og navn hos Sofascore, hvis navnet passer paa praecis een. Ellers ligaens nummer med minus foran
        Object.keys(spil).forEach(function (p) {
          var L = Object.keys(set[p] || {});
          if (L.length !== 1)
            L = Object.keys(navne).filter(function (q) {
              return sammeNavn(navne[q], spil[p]);
            });
          if (L.length === 1) nr[p] = +L[0];
          else if (L.length || !(nr[p] > 0)) nr[p] = -p;
        });
        Object.keys(nr).forEach(function (p) {
          antal[nr[p]] = (antal[nr[p]] || 0) + 1;
        });
        // to spillere hos ligaen maa ikke blive til den samme
        Object.keys(nr).forEach(function (p) {
          if (antal[nr[p]] > 1) nr[p] = -p;
        });
        var navn = function (p) {
          var dele = spil[p].split(" ");
          return (nr[p] > 0 && navne[nr[p]]) || dele.slice(1).join(" ") + " " + dele[0].charAt(0) + ".";
        };
        P.kampe.forEach(function (k) {
          var st = { 1: "notstarted", 2: "inprogress", 3: "finished" }[k.st],
            slut = k.st === 3;
          if (!k.nr || !st || k.t > nu + 10800 || k.hi === k.ai || (slut && (Math.max(k.sh, k.sa) !== 3 || k.sh === k.sa))) return;
          var id = EGNE + (k.nr % 1e8);
          med[id] = 1;
          S[id] = {
            id: id,
            alle: 1,
            hi: k.hi,
            ai: k.ai,
            t: k.t,
            st: st,
            hn: navn(k.hi),
            an: navn(k.ai),
            w: slut ? (k.sh > k.sa ? 1 : 2) : null,
            hc: st === "notstarted" ? null : k.sh || 0,
            ac: st === "notstarted" ? null : k.sa || 0,
            at: Date.now(),
          };
        });
        egne().forEach(function (x) {
          if (nr[x.hi]) x.h = nr[x.hi];
          if (nr[x.ai]) x.a = nr[x.ai];
          if (x.t > nu && !med[x.id] && !lpMeldt(x.id)) delete S[x.id]; // aflyst hos ligaen
        });
      }
      Object.keys(S).forEach(function (n) {
        if (nu - S[n].t > 129600) delete S[n];
      });
      if (JSON.stringify(S) !== foer) LS_set("ttLPny", S);
      liste = lpSammeId(liste, S);
      return liste
        .concat(
          egne()
            .filter(function (x) {
              // har Sofascore kampen, eller er en af spillerne optaget der paa det tidspunkt? En faerdig kamp er ikke omkampen bagefter
              return !liste.some(function (g) {
                var d = Math.abs(g.t - x.t);
                if (g.id === x.id) return true;
                if (g.st === "finished" && x.st === "notstarted" && x.t > nu && x.t - g.t > 1200) return false;
                if (sammePar(g, x)) return d < 1500 || (g.st === "notstarted" && d < 2700);
                return d < 1200 && (g.h === x.h || g.a === x.h || g.h === x.a || g.a === x.a);
              });
            })
            .map(function (x) {
              return { id: x.id, t: x.t, st: x.st, h: x.h, a: x.a, hn: x.hn, an: x.an, w: x.w, hc: x.hc, ac: x.ac, egen: 1, alle: 1 };
            }),
        )
        .sort(function (x, y) {
          return x.t - y.t || x.id - y.id;
        });
    }
    // ---------- 9.40: TT Elite-kampe, Sofascore mangler ----------
    // Sofascore opretter nogle kampe i TT Elite foerst, naar de er i gang (Wydmuch, Zielinski og Konopka 27-28/12 2026). Bookmakerne har dem
    // en time eller mere foer, og deres lister bliver laest i forvejen. Kampene indtil en time frem faar et eget id over TEEGNE, og er spillet
    // meldt, beholder kampen det id, naar Sofascore opretter den. Kampe, der ikke er meldt, bygges paa ny af listerne hver gang.
    // Alle fem lister bruges: mangler en kamp imellem, regnes hviletiden forkert
    // ttTEny: { "<eget id>": { id, t, h, a, hn, an, kilde } }, kun meldte kampe
    var TEEGNE = 1e9,
      TELISTER = ["bepol", "ds", "ubpol", "chpol", "mbpol"],
      TEFREM = 3600,
      // Slaaet fra 28/12 2026: bookmakernes lister mangler kampe, der er begyndt, og nogle, der kommer. Saa regnes hviletiden forkert, og
      // Szurlej og Skorski blev sendt uden at opfylde reglen. Spil, der er meldt, foelges stadig til resultatet
      TEBOG = false;
    function teNye(liste) {
      var S = LS_get("ttTEny", {}),
        foer = JSON.stringify(S),
        nu = Date.now() / 1e3,
        navne = {},
        ny = {};
      Object.keys(S).forEach(function (n) {
        if (nu - S[n].t > 129600) delete S[n];
      });
      // kun spillere, der er i gang i dag: reglerne kraever, at begge har spillet
      liste.forEach(function (g) {
        if (Math.abs(g.t - nu) > 43200) return;
        navne[g.h] = g.hn;
        navne[g.a] = g.an;
      });
      liste = lpSammeId(liste, S);
      var spiller = function (navn) {
          var find = function (loest) {
              return Object.keys(navne)
                .filter(function (p) {
                  return sammeNavn(navne[p], navn, loest);
                })
                .map(Number);
            },
            r = find();
          if (!r.length) r = find(1);
          return r.length === 1 ? r[0] : 0; // to med samme navn: hellere ingen kamp end en forkert
        },
        // en ukendt modstander faar et negativt id: kampen kan ikke blive et spil, men taeller med i hviletiden
        ukendt = function (navn) {
          return -navneDele(navn)
            .join(" ")
            .split("")
            .reduce(function (a, c) {
              return (a * 31 + c.charCodeAt(0)) % 1e9;
            }, 7);
        },
        findes = function (x, L) {
          return L.some(function (g) {
            var d = Math.abs(g.t - x.t);
            if (sammePar(g, x)) return d < 1500 || (g.st === "notstarted" && d < 2700);
            return d < 1200 && (g.h === x.h || g.a === x.h || g.h === x.a || g.a === x.a);
          });
        };
      (TEBOG ? TELISTER : []).forEach(function (n) {
        var D = LS_get(BOG[n].gemt, null);
        if (!D || !D.kampe || Date.now() - D.at > 9e5) return;
        D.kampe.forEach(function (k) {
          if (k.l !== "TE" || k.t <= nu || k.t > nu + TEFREM) return;
          var x = { h: spiller(k.h), a: spiller(k.a), t: k.t, kilde: bogNavn(n) },
            hel = Math.round(k.t / 300) * 300;
          if ((!x.h && !x.a) || x.h === x.a) return;
          x.h = x.h || ukendt(k.h);
          x.a = x.a || ukendt(k.a);
          if (Math.abs(hel - k.t) <= 90) x.t = hel; // Danske Spil skriver 01.19, naar kampen er 01.20
          var kendt = Object.keys(S).filter(function (m) {
            return sammePar(S[m], x) && Math.abs(S[m].t - x.t) < 2700;
          })[0];
          if (kendt) {
            if (!ny[kendt]) S[kendt].t = x.t; // kampen er flyttet
            ny[kendt] = 1;
            return;
          }
          var egne = Object.keys(ny)
            .map(function (m) {
              return ny[m];
            })
            .filter(function (y) {
              return y !== 1;
            });
          if (x.t <= nu || findes(x, liste) || findes(x, egne)) return;
          x.id = TEEGNE + (Math.floor(x.t / 60) % 1e5) * 1000 + (Math.abs(x.h + x.a) % 1000);
          x.hn = navne[x.h] || k.h;
          x.an = navne[x.a] || k.a;
          ny[x.id] = x;
        });
      });
      TENY = ny;
      if (JSON.stringify(S) !== foer) LS_set("ttTEny", S);
      return liste
        .concat(
          Object.keys(S)
            .map(function (n) {
              return S[n];
            })
            .concat(
              Object.keys(ny)
                .map(function (n) {
                  return ny[n];
                })
                .filter(function (x) {
                  return x !== 1;
                }),
            )
            .filter(function (x) {
              return nu - x.t < 7200 && !findes(x, liste);
            })
            .map(function (x) {
              return {
                id: x.id,
                t: x.t,
                st: x.t > nu ? "notstarted" : "inprogress",
                h: x.h,
                a: x.a,
                hn: x.hn,
                an: x.an,
                w: null,
                hc: null,
                ac: null,
                egen: 1,
                kilde: x.kilde,
                liga: x.liga,
              };
            }),
        )
        .sort(function (x, y) {
          return x.t - y.t || x.id - y.id;
        });
    }
    // ---------- 9.43: hele TT Elite fra ligaens egen side ----------
    // tt-series.com har hver turnerings kampe med planlagt tid op til to dage foer og resultaterne faa minutter efter. Sofascore opretter
    // nogle kampe foerst ved start og faar nogle resultater timer for sent. tt-danskespil.user.js henter siderne.
    // ttTE: { at, kampe: [{ nr, t, st, h, a, hi, ai, sh, sa }] }, st som i ttLP. Tiderne ligger fast, saa listen kan bruges i nogle timer
    var TELIGA = {}, // de kampe, der kun er hos ligaen: "<eget id>" -> { id, t, h, a, hn, an, kilde, liga }
      TEGYLDIG = 216e5,
      teSpurgt = 0,
      teVenter = false;
    function teListe() {
      var P = LS_get("ttTE", null);
      return P && P.kampe && Date.now() - P.at < TEGYLDIG ? P.kampe : null;
    }
    function teHent() {
      var P = LS_get("ttTE", null),
        nu = Date.now();
      if (document.documentElement.dataset.ttte !== "1" || teVenter || nu - Math.max(teSpurgt, (P && P.at) || 0) < 11e4) return null;
      teSpurgt = nu;
      teVenter = true;
      return new Promise(function (ok) {
        document.addEventListener("ttTEklar", ok, { once: true });
        setTimeout(ok, 45e3);
        document.dispatchEvent(new Event("ttTEhent"));
      }).then(function () {
        teVenter = false;
      });
    }
    function teSamme(n, x) {
      return sammeNavn(n, x) || sammeNavn(n, x, 1);
    }
    // 9.45: Sofascore har enkelte gange en forkert vinder (3 af 815 kampe 26-29/12 2026). Ligaens eget resultat gaelder saa.
    // ttTEret: { kamp-id: { h, hc, ac, at } }, h er hjemmespilleren, tallene hoerer til
    function teRet(liste) {
      var R = LS_get("ttTEret", {});
      return liste.map(function (g) {
        var x = R[g.id];
        if (!x || x.h !== g.h || !faerdig(g) || (g.hc === x.hc && g.ac === x.ac)) return g;
        return Object.assign({}, g, { hc: x.hc, ac: x.ac, w: x.hc > x.ac ? 1 : 2, s: null, ret: 1 });
      });
    }
    function teLiga(liste) {
      var K = teListe(),
        nu = Date.now() / 1e3;
      TELIGA = {};
      if (!K) return teRet(liste);
      var spil = {},
        navne = {},
        set = {},
        nr = {},
        antal = {};
      liste.forEach(function (g) {
        navne[g.h] = g.hn;
        navne[g.a] = g.an;
      });
      // spillerens id hos Sofascore: foerst fra kampe, hvor begge navne og tiden passer, ellers et navn, der kun passer paa een
      K.forEach(function (k) {
        spil[k.hi] = k.h;
        spil[k.ai] = k.a;
        var fundet = {};
        liste.forEach(function (g) {
          if (Math.abs(g.t - k.t) > 1500) return;
          if (teSamme(g.hn, k.h) && teSamme(g.an, k.a)) fundet[g.h + "|" + g.a] = 1;
          if (teSamme(g.hn, k.a) && teSamme(g.an, k.h)) fundet[g.a + "|" + g.h] = 1;
        });
        var F = Object.keys(fundet);
        if (F.length !== 1) return;
        [k.hi, k.ai].forEach(function (p, i) {
          var q = F[0].split("|")[i];
          (set[p] = set[p] || {})[q] = (set[p][q] || 0) + 1;
        });
      });
      Object.keys(spil).forEach(function (p) {
        var S = Object.keys(set[p] || {}).sort(function (x, y) {
          return set[p][y] - set[p][x];
        });
        if (!S.length) {
          S = Object.keys(navne).filter(function (q) {
            return sammeNavn(navne[q], spil[p]);
          });
          if (S.length !== 1) S = [];
        }
        nr[p] = S.length ? +S[0] : -p;
        antal[nr[p]] = (antal[nr[p]] || 0) + 1;
      });
      // to spillere hos ligaen maa ikke blive til den samme
      Object.keys(nr).forEach(function (p) {
        if (antal[nr[p]] > 1) nr[p] = -p;
      });
      var navn = function (p) {
          var dele = spil[p].split(" ");
          return (nr[p] > 0 && navne[nr[p]]) || dele.slice(1).join(" ") + " " + dele[0].charAt(0) + ".";
        },
        S = LS_get("ttTEny", {}),
        foer = JSON.stringify(S),
        ret = {},
        nye = [],
        R = LS_get("ttTEret", {}),
        Rfoer = JSON.stringify(R);
      Object.keys(R).forEach(function (id) {
        if (Date.now() - R[id].at > 3456e5) delete R[id];
      });
      K.forEach(function (k) {
        var h = nr[k.hi],
          a = nr[k.ai],
          x = { h: h, a: a },
          g = liste
            .filter(function (g) {
              var d = Math.abs(g.t - k.t);
              return sammePar(g, x) && (d < 1500 || (g.st === "notstarted" && k.st !== 3 && d < 2700));
            })
            .sort(function (p, q) {
              return Math.abs(p.t - k.t) - Math.abs(q.t - k.t);
            })[0];
        if (g) {
          // Sofascore har ikke faaet resultatet endnu
          if (k.st === 3 && g.st !== "finished") {
            var lige = g.h === h;
            ret[g.id] = {
              st: "finished",
              hc: lige ? k.sh : k.sa,
              ac: lige ? k.sa : k.sh,
              w: k.sh > k.sa === lige ? 1 : 2,
            };
          } else if (k.st === 3 && faerdig(g)) {
            var ens = g.h === h,
              hc = ens ? k.sh : k.sa,
              ac = ens ? k.sa : k.sh;
            if (g.hc === hc && g.ac === ac) delete R[g.id];
            else if (teSamme(g.hn, ens ? k.h : k.a) && teSamme(g.an, ens ? k.a : k.h) && !(R[g.id] && R[g.id].hc === hc && R[g.id].ac === ac))
              R[g.id] = { h: g.h, hc: hc, ac: ac, at: Date.now() };
          }
          return;
        }
        // uden resultat efter halvanden time: aflyst, eller ligaen er bagud
        if (k.t > nu + 10800 || (k.st !== 3 && k.t < nu - 5400)) return;
        // er en af spillerne optaget hos Sofascore paa det tidspunkt?
        if (
          liste.some(function (g) {
            return Math.abs(g.t - k.t) < 1200 && (g.h === h || g.a === h || g.h === a || g.a === a);
          })
        )
          return;
        var id = TEEGNE + k.nr;
        TELIGA[id] = { id: id, t: k.t, h: h, a: a, hn: navn(k.hi), an: navn(k.ai), kilde: "ligaen (tt-series.com)", liga: 1 };
        if (S[id]) S[id] = TELIGA[id]; // kampen kan vaere flyttet
        nye.push(
          Object.assign({}, TELIGA[id], {
            st: k.st === 3 ? "finished" : k.t > nu ? "notstarted" : "inprogress",
            w: k.st === 3 ? (k.sh > k.sa ? 1 : 2) : null,
            hc: k.st === 3 ? k.sh : null,
            ac: k.st === 3 ? k.sa : null,
            egen: 1,
            alle: 1,
          }),
        );
      });
      if (JSON.stringify(S) !== foer) LS_set("ttTEny", S);
      if (JSON.stringify(R) !== Rfoer) LS_set("ttTEret", R);
      return teRet(liste)
        .map(function (g) {
          return ret[g.id] ? Object.assign({}, g, ret[g.id]) : g;
        })
        .concat(nye)
        .sort(function (x, y) {
          return x.t - y.t || x.id - y.id;
        });
    }
    // Opfylder spillet reglen, regnet kun paa ligaens program? 1: ja, 0: nej, null: kan ikke afgoeres
    function teDom(s) {
      var K = teListe();
      if (!K || (s.type !== "EK" && s.type !== "E32")) return null;
      var F = K.filter(function (k) {
        return Math.abs(k.t - s.e.t) <= 1500 && ((teSamme(s.e.hn, k.h) && teSamme(s.e.an, k.a)) || (teSamme(s.e.hn, k.a) && teSamme(s.e.an, k.h)));
      });
      if (F.length !== 1) return null;
      var e = F[0],
        dagens = function (p) {
          var sidst = e.t,
            r = [];
          K.filter(function (k) {
            return k.t < e.t && (k.hi === p || k.ai === p);
          })
            .sort(function (x, y) {
              return y.t - x.t;
            })
            .every(function (k) {
              if (sidst - k.t >= 14400) return false;
              r.push(k);
              sidst = k.t;
              return true;
            });
          return r;
        },
        os = teSamme(s.pick, e.h) && !teSamme(s.pick, e.a) ? e.hi : e.ai,
        dem = os === e.hi ? e.ai : e.hi,
        O = dagens(os),
        D = dagens(dem),
        m = O.filter(function (k) {
          return k.hi === dem || k.ai === dem;
        })[0];
      if (!m || !D.length) return null;
      // en gammel kamp uden resultat er maaske aldrig spillet: saa kendes hviletiden ikke
      if (
        [O[0], D[0]].some(function (k) {
          return k.st !== 3 && k.t < Date.now() / 1e3 - 5400;
        })
      )
        return null;
      if (O[0].t - D[0].t <= ("EK" === s.type ? 600 : 0)) return 0;
      if (m.st !== 3) return null;
      return Math.min(m.sh, m.sa) === 2 && (m.sh > m.sa ? m.ai : m.hi) === os ? 1 : 0;
    }
    // Er spillet meldt, huskes kampen, til Sofascore har den
    var TENY = {};
    function teHusk(s) {
      var x = TENY[s.e.id] || TELIGA[s.e.id];
      if (!x || x === 1) return;
      var S = LS_get("ttTEny", {});
      if (S[x.id]) return;
      S[x.id] = x;
      LS_set("ttTEny", S);
    }
    // Bet25 og Danske Spil laeses hvert 10. minut, saa laenge der spilles TT Elite, ogsaa naar der ikke er et spil
    function teProgram(b, D) {
      var nu = Date.now();
      return (
        TEBOG &&
        (b === BOG.bepol || b === BOG.ds) &&
        nu - Math.max((D && D.at) || 0, b.spurgt) > 57e4 &&
        LIG[1].some(function (g) {
          return Math.abs(g.t - nu / 1e3) < 7200;
        })
      );
    }
    // ---------- 9.26.1: resultatet fra Liga Pro ----------
    // Sofascore afslutter ikke altid en kamp, hvor en spiller er skiftet ud (Vejvoda - Pikous 25/12 2026). For meldte spil hentes
    // resultatet saa hos Liga Pro. Sofascores eget resultat gaar altid forud
    var LPRES = 43200, // hvor laenge der soeges efter et resultat
      lpResAt = 0,
      lpAfbudAt = 0;
    function lpHaenger(e) {
      var gaaet = Date.now() / 1e3 - e.t;
      return e.st !== "finished" && gaaet > (e.skift || e.egen ? 1200 : 5400) && gaaet < LPRES && lpMeldt(e.id);
    }
    function lpFaerdig(liste) {
      var P = LS_get("ttLP", null),
        samme = function (n, x) {
          return sammeNavn(n, x) || sammeNavn(n, x, 1);
        };
      if (!P || !P.kampe) return liste;
      return liste.map(function (e) {
        if (!lpHaenger(e)) return e;
        var K = P.kampe.filter(function (k) {
          return (
            k.st === 3 &&
            Math.max(k.sh, k.sa) === 3 &&
            k.sh !== k.sa &&
            Math.abs(k.t - e.t) <= 1200 &&
            ((samme(e.hn, k.h) && samme(e.an, k.a)) || (samme(e.hn, k.a) && samme(e.an, k.h)))
          );
        });
        if (K.length !== 1) return e;
        var lige = samme(e.hn, K[0].h) && samme(e.an, K[0].a),
          h = lige ? K[0].sh : K[0].sa,
          a = lige ? K[0].sa : K[0].sh;
        return Object.assign({}, e, { st: "finished", hc: h, ac: a, w: h > a ? 1 : 2 });
      });
    }
    // En spiller, der lige har spillet sin sidste kendte kamp i puljen, faar maaske een til. Een kamp pr. pulje er nok
    function lpSlut(liste) {
      var nu = Date.now() / 1e3,
        set = {},
        ud = [];
      liste.forEach(function (g) {
        if (g.st !== "finished" || nu - g.t > 4500 || nu < g.t) return;
        var mangler = [g.h, g.a].some(function (p) {
          var mine = liste.filter(function (x) {
            return x.h === p || x.a === p;
          });
          return (
            mine.filter(function (x) {
              return x.st === "finished" && nu - x.t < 21600;
            }).length >= 3 &&
            !mine.some(function (x) {
              return x.st !== "finished" && x.t > g.t && x.t < nu + 7200;
            })
          );
        });
        if (!mangler || set[g.h] || set[g.a]) return;
        liste.forEach(function (x) {
          if (nu - x.t < 21600 && (x.h === g.h || x.a === g.h || x.h === g.a || x.a === g.a)) set[x.h] = set[x.a] = 1;
        });
        ud.push(g);
      });
      return ud.slice(0, 5);
    }
    // Spoerger, naar der er et nyt spil i Liga Pro, og igen hvert 5. minut det sidste kvarter samt lige foer paamindelsen.
    // Ogsaa naar en spiller med afbud staar til en kamp den naeste time: reserven kan give et spil, Sofascore ikke viser
    var lpSpurgt = 0,
      lpSlutAt = 0,
      lpVenter = false;
    function lpHent(ligaer, igen) {
      var nu = Date.now(),
        P = LS_get("ttLP", null),
        alder = P ? nu - P.at : 1 / 0;
      if (document.documentElement.dataset.ttlp !== "1" || nu - lpSpurgt < 5e4) return null;
      var q = classify(ligaer),
        L = {};
      q.c.concat(q.f).forEach(function (s) {
        if (DSLIGA[s.type] !== "LP" || s.e.st !== "notstarted" || !vises(s) || regelPause(s.type)) return;
        var om = s.e.t - nu / 1e3;
        if (!sendt("ny|" + s.e.id + "|" + s.type) || (om < 900 && alder > 3e5) || (om > PAAMIND - 15 && om <= PAAMIND + 75)) L[s.e.id] = s.e;
      });
      igen.forEach(function (s) {
        if (DSLIGA[s.type] === "LP") L[s.e.id] = s.e;
      });
      // hver sin tid: opslagene efter en pulje maa ikke skubbe de andre
      if (nu - lpAfbudAt > 57e4)
        ligaer[3].forEach(function (e) {
          var om = e.t - nu / 1e3;
          if (e.st === "notstarted" && om > 0 && om < 3600 && !e.skift && afbud(e, ligaer[3], aflysteKampe()).length) {
            L[e.id] = e;
            lpAfbudAt = nu;
          }
        });
      if (nu - lpResAt > 57e4)
        ligaer[3].filter(lpHaenger).forEach(function (e) {
          L[e.id] = e;
          lpResAt = nu;
        });
      // hvert 2. minut lige efter en pulje, for de sidste kampe begynder faa minutter efter
      var slut = lpSlut(ligaer[3]);
      if (nu - lpSlutAt > 11e4 || Object.keys(L).length)
        slut.forEach(function (e) {
          L[e.id] = e;
          lpSlutAt = nu;
        });
      if (lpMangler(ligaer[3]) && nu - lpAlleAt > 11e4) return lpSpoerg(L);
      return Object.keys(L).length ? lpSpoerg(L) : null;
    }
    // L: { "<kamp-id>": kamp }
    function lpSpoerg(L) {
      // svaret erstatter det gamle, saa de andre aabne spil skal med. Ellers staar de som ubekraeftede
      Object.keys(friske).forEach(function (n) {
        var x = friske[n].s;
        if (DSLIGA[x.type] === "LP" && x.e.st === "notstarted" && x.e.t * 1e3 > Date.now()) L[x.e.id] = x.e;
      });
      var ids = Object.keys(L);
      lpSpurgt = Date.now();
      // mangler Sofascore ligaen, er det altid hele programmet, for svaret erstatter det gamle
      var alle = lpMangler((LIG || [])[3] || []);
      if (alle) lpAlleAt = lpSpurgt;
      LS_set(
        "ttLPsp",
        ids
          .map(function (id) {
            return { t: L[id].t, n: [L[id].hn, L[id].an] };
          })
          .concat(alle ? [{ t: Math.round(lpSpurgt / 1e3), n: [], alle: 1 }] : []),
      );
      lpVenter = true;
      return new Promise(function (ok) {
        document.addEventListener("ttLPklar", ok, { once: true });
        setTimeout(ok, 2e4);
        document.dispatchEvent(new Event("ttLPhent"));
      }).then(function () {
        lpVenter = false;
      });
    }
    // Linjen i beskeden om modstanderen
    function modstander(s) {
      if (DSLIGA[s.type] === "TE" && document.documentElement.dataset.ttte === "1" && teDom(s) === null)
        return "⚠️ Kunne ikke tjekkes mod TT Elites eget program\n" + afbudLinje(s.e);
      if (DSLIGA[s.type] === "TE" && s.e.egen)
        return "✅ Kampen er fundet hos " + s.e.kilde + (s.e.liga ? " og opfylder reglen" : "") + ". Sofascore har den ikke endnu\n";
      if (DSLIGA[s.type] === "TE" && teDom(s) === 1) return "✅ Tjekket mod TT Elites eget program\n" + afbudLinje(s.e);
      if (DSLIGA[s.type] !== "LP") return afbudLinje(s.e);
      if (s.e.egen && !s.e.skift) return "✅ Kampen er hentet hos Liga Pro. Sofascore har den ikke endnu\n";
      if (s.e.skift) return "🔁 " + s.e.skift.til + " spiller i stedet for " + s.e.skift.fra + " · reglen holder stadig\n";
      var m = lpMatch(s.e);
      if (lpVenter && !(m && m.ok)) return "⏳ Modstanderen bliver tjekket hos Liga Pro, vent et øjeblik\n";
      return m && m.ok ? "✅ Modstander tjekket hos Liga Pro\n" : "⚠️ Modstanderen kunne ikke bekræftes hos Liga Pro\n" + afbudLinje(s.e);
    }
    // Skifter modstanderen, efter beskeden er sendt, kommer der en ny dom. "iDag" er spillene fra denne scanning
    function modstanderSkift(iDag) {
      var S = LS_get("ttBesk", {}),
        kamp = {};
      LIG.forEach(function (l) {
        l.forEach(function (e) {
          if (e.st === "notstarted") kamp[e.id] = e;
        });
      });
      Object.keys(S).forEach(function (mid) {
        var m = laesBesked(S[mid].t),
          e = m && kamp[m.k],
          par = laesSpil(S[mid].t);
        if (!e || !par || !par.mod || iDag.pause[m.k]) return;
        // den, der er skiftet ud: staar i beskeden, men ikke i kampen nu
        var ens = function (x, y) {
            return x === y || sammeNavn(x, y, 1) || sammeNavn(y, x, 1);
          },
          nu = [e.hn, e.an],
          vaek = [par.pick, par.mod].filter(function (x) {
            return !ens(x, nu[0]) && !ens(x, nu[1]);
          }),
          ny = nu.filter(function (x) {
            return !ens(x, par.pick) && !ens(x, par.mod);
          });
        if (vaek.length !== 1 || ny.length !== 1) return;
        var f = iDag[m.k + "|" + m.navn],
          n = "sk|" + m.k + "|" + ny[0];
        if (sendt(n)) return;
        // ventede beskeden paa tjekket, rettes den i stedet (opdater)
        if (f && f.pick === m.pick && S[mid].t.indexOf("\n⏳ Modstanderen") > 0) husk(n);
        else if (f && f.pick === m.pick) j(n, "🏓 " + m.navn + " · kl. " + R(e.t) + " 🔁 ny modstander", f.tekst);
        else {
          husk("nej|" + m.k);
          j(
            n,
            "🏓 " + m.navn + " · kl. " + R(e.t),
            "\n❌ Spil ikke " + m.pick + "\n" + ny[0] + " spiller i stedet for " + vaek[0] + ", og så passer reglen ikke længere.",
          );
        }
      });
    }
    // ---------- 9.46: over paa samlede point (Philip 29/12 2026) ----------
    // Mindst 16 af parrets sidste 20 indbyrdes kampe gik over 75,5 point: over i den naeste. Kun ved linjen 75,5 eller lavere og
    // oddsene i OVERTRIN. Det staar i hver besked, for vi kender kun Casinohouses linje, og de har ikke Liga Pro.
    // Reglen er kun maalt paa, hvor tit den rammer, ikke paa rigtige linjer.
    // IndexedDB "tt_over":
    // par:  { n: Sofascores customId (den samme i alle parrets kampe), at: hentet, ant: antal kampe med point, P: de sidste 20 [start, point] }
    // spil: { n: kamp-id, k: liga, t, hn, an, par, u: antal over af 20, at: sendt, L: [[sekunder, linje, over, under]] fra Casinohouse, point }
    // Historikken hentes hos Sofascore, et par ad gangen og hoejst et hvert 80. sekund, og passes derefter med dagens resultater
    var OVER = { linje: 75.5, mindst: 16, af: 20, foer: 2700, frem: 10800, hvert: 8e4, gammel: 12096e5 },
      OVERLIGA = ["TC", "TE", "SE", "LP"],
      // [mindste odds, units], laveste trin foerst. Philip 29/12 2026 vil have units som i de andre regler: TT Elite som R1, TT Cup som Liga Pro Ⓑ
      OVERTRIN = {
        TE: [
          [1.83, 3],
          [2, 4],
        ],
        TC: [[1.83, 2]],
        SE: [[1.83, 1]],
        LP: [[1.83, 1]],
      },
      OVERPAA = "👉 SPIL PÅ: OVER ",
      overDB = null,
      overFejl = "",
      overPar = {},
      overSpil = {},
      overHentet = 0,
      overStop = 0,
      overNu = [];
    function aabnOver() {
      if (typeof indexedDB === "undefined") return void (overFejl = "browseren har ingen database");
      var db;
      new Promise(function (ok, fejl) {
        var q = indexedDB.open("tt_over", 1);
        q.onupgradeneeded = function () {
          q.result.createObjectStore("par", { keyPath: "n" });
          q.result.createObjectStore("spil", { keyPath: "n" }).createIndex("t", "t");
        };
        q.onsuccess = function () {
          ok(q.result);
        };
        q.onerror = function () {
          fejl(q.error);
        };
      })
        .then(function (d) {
          db = d;
          var x = db.transaction(["par", "spil"]);
          return Promise.all([
            idb(x.objectStore("par").getAll()),
            idb(
              x
                .objectStore("spil")
                .index("t")
                .getAll(IDBKeyRange.lowerBound(Date.now() / 1e3 - 3456e2)),
            ),
          ]);
        })
        .then(function (r) {
          r[0].forEach(function (x) {
            overPar[x.n] = x;
          });
          r[1].forEach(function (x) {
            overSpil[x.n] = x;
          });
          overDB = db;
        })
        .catch(function (e) {
          overFejl = String(e);
        });
    }
    function overGem(lager, x) {
      try {
        overDB.transaction(lager, "readwrite").objectStore(lager).put(x);
      } catch (e) {
        overFejl = String(e);
      }
    }
    // Samlede point i en kamp, der er spillet helt faerdig. Ellers null
    function overPoint(saet, hc, ac) {
      if (Math.max(hc, ac) < 3 || !saet || saet.length !== hc + ac) return null;
      return saet.reduce(function (n, x) {
        return n + x[0] + x[1];
      }, 0);
    }
    function overTilfoej(p, t, point) {
      if (
        p.P.some(function (x) {
          return Math.abs(x[0] - t) < 900;
        }) ||
        (p.P.length >= OVER.af && t < p.P[0][0])
      )
        return false;
      p.P.push([t, point]);
      p.P.sort(function (x, y) {
        return x[0] - y[0];
      });
      p.P = p.P.slice(-OVER.af);
      p.ant++;
      return true;
    }
    function overAntal(p) {
      return p.P.filter(function (x) {
        return x[1] > OVER.linje;
      }).length;
    }
    function overHent(e) {
      overHentet = Date.now();
      return L("/api/v1/event/" + e.cid + "/h2h/events")
        .then(function (r) {
          if (!r || !r.events) return void (overPar[e.cid] = { n: e.cid, at: Date.now(), ant: 0, P: [] }); // findes ikke: spoerg ikke igen i denne fane
          var p = { n: e.cid, at: Date.now(), ant: 0, P: [] },
            A = [];
          r.events.forEach(function (x) {
            var point =
              x.status && x.status.type === "finished" && x.startTimestamp < e.t
                ? overPoint(P(x), (x.homeScore || {}).current || 0, (x.awayScore || {}).current || 0)
                : null;
            if (point != null) A.push([x.startTimestamp, point]);
          });
          A.sort(function (x, y) {
            return x[0] - y[0];
          }).forEach(function (x) {
            overTilfoej(p, x[0], x[1]);
          });
          overPar[p.n] = p;
          overGem("par", p);
        })
        .catch(function (x) {
          // afvist: stop i en time, saa de almindelige spil ikke mister Sofascore
          if (String(x).indexOf("403") >= 0) overStop = Date.now() + 36e5;
          overFejl = String(x);
        });
    }
    // Casinohouses linje paa kampen: [sekunder, linje, over, under]. Siden laeses hver halve time af tt-danskespil.user.js
    function overLinje(e, k) {
      var bedst = null;
      ["pol", "cup", "alle"].forEach(function (land) {
        var D = LS_get("ttCH" + land, null);
        if (!D || !D.kampe || Date.now() - D.at > 27e5) return;
        var fund = D.kampe.filter(function (x) {
          return (
            x.p &&
            x.l === OVERLIGA[k] &&
            Math.abs(x.t - e.t) <= 1200 &&
            ((sammeNavn(e.hn, x.h) && sammeNavn(e.an, x.a)) || (sammeNavn(e.hn, x.a) && sammeNavn(e.an, x.h)))
          );
        });
        if (fund.length === 1 && (!bedst || D.at / 1e3 > bedst[0])) bedst = [Math.round(D.at / 1e3)].concat(fund[0].p);
      });
      return bedst;
    }
    // Units ved den linje, vi kender. 0: under minimum
    function overUnits(l, k) {
      return l[1] <= OVER.linje ? unitsVed(l[2], OVERTRIN[OVERLIGA[k]]) : 0;
    }
    function overTekst(e, u, l, k) {
      var trin = OVERTRIN[OVERLIGA[k]],
        enheder = l ? overUnits(l, k) : 0;
      return (
        "\n" +
        OVERPAA +
        OVER.linje +
        " point\nKamp: " +
        e.hn +
        " – " +
        e.an +
        "\nMinimum: odds " +
        trin[0][0].toFixed(2) +
        " ved linjen " +
        OVER.linje +
        " eller lavere\nUnits: " +
        trin
          .map(function (y) {
            return y[1] + "u fra " + y[0].toFixed(2);
          })
          .join(", ") +
        "\nHøjere linje eller lavere odds: spil ikke\n📊 " +
        u +
        " af deres sidste " +
        OVER.af +
        " kampe gik over " +
        OVER.linje +
        "\n" +
        (l
          ? enheder
            ? "Casinohouse: " + l[2].toFixed(2) + " ved linjen " + l[1] + " (" + enheder + "u, kl. " + R(l[0]) + ") ✅\n"
            : "❌ Casinohouse har " + l[2].toFixed(2) + " ved linjen " + l[1] + " (kl. " + R(l[0]) + "). Under minimum\n"
          : "Ingen linje set hos Casinohouse endnu\n") +
        afbudLinje(e).trim() +
        link(e)
      ).replace(/\n\n+(?!👉)/g, "\n");
    }
    // Noeglen er kamp-id + "o", saa svaret ikke blandes med et spil paa vinderen af samme kamp
    function laesOver(txt) {
      var id = /#id:(\d+)/.exec(txt),
        hoved = /^🏓 (.+?) · kl\. (\S+)/.exec(txt),
        linje = /OVER (\d+(?:\.\d+)?) point/.exec(txt),
        ch = /\nCasinohouse: (\d+\.\d+)/.exec(txt),
        min = /\nMinimum: odds (\d+\.\d+)/.exec(txt),
        trin = /\nUnits: (.+)/.exec(txt); // mangler i 9.46.0: 1 unit
      if (!id || !hoved || !linje || !min) return null;
      return {
        k: id[1] + "o",
        navn: hoved[1],
        kl: hoved[2],
        pick: "Over " + linje[1],
        over: +linje[1],
        ds: null,
        mb: null,
        be: null,
        ch: ch ? +ch[1] : null,
        fra: +min[1],
        harHcp: false,
        harPlus: false,
        trin: trin
          ? trin[1].split(", ").map(function (x) {
              return [+x.split(" fra ")[1], parseInt(x, 10)];
            })
          : [[+min[1], 1]],
      };
    }
    // ✅/❌ og de samlede point, naar kampen er slut. Har Philip skrevet sin linje, er det den, der gaelder i svaret
    function overSlut(m, e, txt) {
      if (!e || !B(e) || e.hc == null || e.ac == null) return null;
      var point = overPoint(e.s, e.hc, e.ac),
        hel = Math.max(e.hc, e.ac) >= 3;
      if (hel && point == null) return null; // pointene er ikke kommet endnu
      var linje = (LS_get("ttSvar", {})[m.k] || {}).linje || m.over;
      return {
        txt: txt
          .replace(/(👉 SPIL PÅ: OVER [^\n]*)/, "$1" + (hel ? (point > m.over ? " ✅" : " ❌") : ""))
          .replace(/\n(https:\S+#id:)/, "\n🏁 Slut: " + e.hc + "-" + e.ac + (hel ? ", " + point + " point" : ", ikke spillet færdig") + "\n$1"),
        felter: { res: hel ? (point > linje ? 1 : 0) : null, point: point, slut: e.hc + "-" + e.ac },
      };
    }
    function overRunde(ligaer) {
      if (!overDB) return;
      var nu = Date.now(),
        mangler = [];
      overNu = [];
      ligaer.forEach(function (l, k) {
        l.forEach(function (e) {
          var p = e.cid && !e.skift ? overPar[e.cid] : null,
            x = overSpil[e.id],
            om = e.t - nu / 1e3;
          if (B(e)) {
            var point = overPoint(e.s, e.hc || 0, e.ac || 0);
            if (point == null) return;
            if (p && overTilfoej(p, e.t, point)) overGem("par", p);
            if (x && x.point == null && x.par === e.cid) {
              x.point = point;
              overGem("spil", x);
            }
            return;
          }
          if (e.st !== "notstarted" || om <= 0) return;
          if (x && (e.skift || x.par !== e.cid))
            return void j(
              "ovnej|" + e.id,
              "🏓 " + x.navn + " · kl. " + R(e.t),
              "\n❌ Spil ikke over i " + x.hn + " – " + x.an + "\nEn af spillerne er skiftet ud, og så passer reglen ikke længere.",
            );
          if (e.skift || !e.cid) return;
          if (om > OVER.frem) return;
          if (!p || nu - p.at > OVER.gammel) mangler.push(e);
          if (!p || p.P.length < OVER.af) return;
          var u = overAntal(p);
          if (u < OVER.mindst) return;
          var linje = overLinje(e, k),
            navn = LIGANAVN[k] + " Over";
          overNu.push({ e: e, u: u, l: linje, navn: navn, k: k });
          if (x && linje) {
            var sidste = x.L[x.L.length - 1];
            if (!sidste || (linje[0] > sidste[0] && linje.slice(1).join() !== sidste.slice(1).join())) {
              x.L.push(linje);
              overGem("spil", x);
            }
          }
          if (x || om > OVER.foer || sendt("ov|" + e.id)) return;
          x = overSpil[e.id] = {
            n: e.id,
            k: OVERLIGA[k],
            navn: navn,
            t: e.t,
            hn: e.hn,
            an: e.an,
            par: e.cid,
            u: u,
            at: nu,
            L: linje ? [linje] : [],
          };
          overGem("spil", x);
          // uden lyd, naar den linje, vi kender, er under minimum. Saadan er det ogsaa for de andre regler
          j("ov|" + e.id, "🏓 " + navn + " · kl. " + R(e.t), overTekst(e, u, linje, k), !!linje && !overUnits(linje, k));
        });
      });
      // de foerste kampe foerst, dog ikke dem, der starter, foer svaret kan naa frem
      mangler = mangler
        .filter(function (e) {
          return e.t - nu / 1e3 > 180;
        })
        .sort(function (x, y) {
          return x.t - y.t;
        });
      if (mangler.length && nu - overHentet >= OVER.hvert && nu > overStop) overHent(mangler[0]);
    }
    function overPanel() {
      return (
        '<div style="margin:10px 0 2px;font-weight:600;color:#93c5fd">Over på samlede point – kun før kamp</div><div style="opacity:.7;font-size:11px;margin-bottom:4px">Mindst ' +
        OVER.mindst +
        " af parrets sidste " +
        OVER.af +
        " kampe gik over 75,5. Kun ved linjen 75,5 eller lavere. TT Elite: 3U ≥1,83 / 4U ≥2,00 · TT Cup: 2U ≥1,83 · Setka og Liga Pro: 1U ≥1,83. Næste kamp gik også over: TT Elite 71 %, TT Cup 62 %, Liga Pro 60 %, Setka 58 % (nulpunkt 54,6 % ved 1,83). ROI er ikke målt endnu, for vi kender ikke de gamle linjer</div>" +
        (overNu
          .slice()
          .sort(function (x, y) {
            return x.e.t - y.e.t;
          })
          .map(function (x) {
            return (
              '<div style="padding:6px 0;border-top:1px solid #374151"><b>' +
              R(x.e.t) +
              "</b> " +
              E(x.e.hn) +
              " – " +
              E(x.e.an) +
              '<br><span style="color:#34d399">' +
              x.navn +
              ": SPIL OVER 75,5</span> (" +
              x.u +
              " af " +
              OVER.af +
              ")" +
              (x.l
                ? " | Casinohouse: linje " +
                  x.l[1] +
                  " til " +
                  x.l[2].toFixed(2) +
                  (overUnits(x.l, x.k) ? " (" + overUnits(x.l, x.k) + "u)" : " – under minimum")
                : "") +
              "</div>"
            );
          })
          .join("") || '<div style="opacity:.75">Ingen de næste 3 timer.</div>')
      );
    }
    // ---------- 9.14: odds hos Danske Spil (Liga Pro og TT Elite) ----------
    // ttDS: { at, kampe: [{ l: "LP"/"TE", h, a, o: [odds1, odds2], t }] }, skrevet af tt-danskespil.user.js
    var DSLIGA = { LS: "LP", LR1: "LP", LS5: "LP", LR30: "LP", LH: "LP", LV: "LP", E32: "TE", E31: "TE", EK: "TE", EL: "TE" };
    var ALLELIGA = Object.assign({ R1: "TC", R2: "TC", G02: "TC", G21: "TC", S5: "SE", SR32: "SE", SR3L: "SE", TCA: "TC", TCH: "TC" }, DSLIGA),
      BOG = {
        // Danske Spil har ogsaa TT Cup (set 28/12 2026), paa den samme side. Kandidaterne TCA og TCH maales uden
        ds: {
          liga: Object.assign({ R1: "TC", R2: "TC", G02: "TC", G21: "TC" }, DSLIGA),
          gemt: "ttDS",
          flag: "ttds",
          hent: "ttDShent",
          klar: "ttDSklar",
          spurgt: 0,
        },
      },
      MB = { cze: /LP|TC/, pol: /TE/, int: /SE/ }; // Merkur Bets har en side pr. land
    // kunLuk: Merkur tager for smaa indsatser (Philip 26/12 2026). Prisen staar ikke i beskederne, taeller ikke som bedste odds og
    // gemmes kun i forlob, saa den kan bruges til lukkeoddset. Ingen besked venter paa den.
    // Det samme gaelder Unibet (Philip 27/12 2026)
    [
      ["mb", "MB", MB],
      ["be", "BE", { pol: /TE/, cup: /TC/ }], // Bet25 har en side pr. liga
      ["ch", "CH", { pol: /TE/, cup: /TC/ }], // det har Casinohouse ogsaa
      ["ub", "UB", { cze: /LP/, pol: /TE/, cup: /TC/ }],
    ].forEach(function (x) {
      Object.keys(x[2]).forEach(function (land) {
        var liga = {},
          tt = "tt" + x[1];
        Object.keys(ALLELIGA).forEach(function (t) {
          if (x[2][land].test(ALLELIGA[t])) liga[t] = ALLELIGA[t];
        });
        BOG[x[0] + land] = {
          liga: liga,
          gemt: tt + land,
          flag: "tt" + x[0],
          hent: tt + "hent" + land,
          klar: tt + "klar" + land,
          spurgt: 0,
          kunLuk: x[0] === "mb" || x[0] === "ub",
        };
      });
    });
    function bogNavn(n) {
      return n === "ds"
        ? "Danske Spil"
        : n.indexOf("be") === 0
          ? "Bet25"
          : n.indexOf("ch") === 0
            ? "Casinohouse"
            : n.indexOf("ub") === 0
              ? "Unibet"
              : "Merkur";
    }
    // "a, b og c"
    function opregn(L) {
      return L.length < 2 ? L.join("") : L.slice(0, -1).join(", ") + " og " + L[L.length - 1];
    }
    function bogOdds(b, s) {
      return (bogPar(b, s) || [null])[0];
    }
    // [odds paa vores spiller, odds paa modstanderen, hvornaar siden blev laest]
    function bogPar(b, s) {
      var D = LS_get(b.gemt, null),
        l = b.liga[s.type];
      if (!l || !D || !D.kampe || Date.now() - D.at > 24e4 || "notstarted" !== s.e.st) return null;
      var fund = [],
        loest = 0,
        find = function (k) {
          if (k.l !== l || Math.abs(k.t - s.e.t) > 1200) return;
          if (sammeNavn(s.e.hn, k.h, loest) && sammeNavn(s.e.an, k.a, loest)) fund.push(s.pickHome ? [k.o[0], k.o[1], D.at] : [k.o[1], k.o[0], D.at]);
          else if (sammeNavn(s.e.hn, k.a, loest) && sammeNavn(s.e.an, k.h, loest))
            fund.push(s.pickHome ? [k.o[1], k.o[0], D.at] : [k.o[0], k.o[1], D.at]);
        };
      D.kampe.forEach(find);
      if (!fund.length) {
        loest = 1; // foerst nu maa der vaere en slaafejl i navnet
        D.kampe.forEach(find);
      }
      return fund.length === 1 ? fund[0] : null; // hellere ingen odds end en forkert kamps
    }
    function bet25(s) {
      return bogOdds(BOG.bepol, s) || bogOdds(BOG.becup, s);
    }
    function casinohouse(s) {
      return bogOdds(BOG.chpol, s) || bogOdds(BOG.chcup, s);
    }
    function unitsVed(pris, trin) {
      var u = 0;
      trin.forEach(function (y) {
        if (pris >= y[0]) u = y[1];
      });
      return u;
    }
    // Er der et nyt spil (eller snart en paamindelse) i bogens ligaer, bedes tt-danskespil.user.js om friske odds. Beskeden
    // sendes imens og rettes, naar svaret kommer, dog hoejst 20 sek. efter. Giver null, naar der ikke er noget at hente
    // En kandidat uden beskeder (TCA) faar ogsaa sin pris laest: naar den bliver fundet, og igen de sidste 10 min., hvis der ingen pris var
    function kandidatPris(b, K, D) {
      var nu = Date.now(),
        sidst = Math.max((D && D.at) || 0, b.spurgt);
      return (
        !b.kunLuk &&
        K.some(function (s) {
          var x = spilIdx[s.e.id + "|" + s.type],
            om = s.e.t - nu / 1e3;
          if (!b.liga[s.type] || om <= 0 || bogPar(b, s) || (x && x[b.gemt.slice(2, 4).toLowerCase()])) return false;
          return !x || sidst < x.at - 6e4 || (om <= 600 && sidst < (s.e.t - 600) * 1e3);
        })
      );
    }
    function bogHent(b, L, igen, K) {
      var D = LS_get(b.gemt, null),
        svar = LS_get("ttSvar", {}),
        nu = Date.now();
      if (document.documentElement.dataset[b.flag] !== "1" || nu - b.spurgt < 5e4 || (D && nu - D.at < 9e4)) return null;
      var brug =
        !b.kunLuk &&
        L.some(function (s) {
          if (!b.liga[s.type] || "notstarted" !== s.e.st || !vises(s) || regelPause(s.type)) return false;
          if (!sendt("ny|" + s.e.id + "|" + s.type) || igen.indexOf(s) >= 0) return true;
          var om = s.e.t - nu / 1e3,
            r = svar[s.e.id] || {};
          return om > PAAMIND - 15 && om <= PAAMIND + 75 && r.svar !== "ja" && r.grund !== "n";
        });
      if (!brug && !skalFoelges(b, L, D) && !kandidatPris(b, K, D) && !teProgram(b, D)) return null;
      return bogSpoerg(b);
    }
    // ---------- 9.34: lukkeodds (Philip 26/12 2026) ----------
    // Sendte spil foelges frem til kampstart, ogsaa dem Philip har svaret paa: hver halve time, hvert 10. minut den sidste time, hvert 2. minut de sidste 20 min. (se taet) og een
    // gang inden for de sidste 100 sekunder. En laesning gaelder alle spil paa siden, saa flere spil giver ikke flere faner
    function skalFoelges(b, L, D) {
      var nu = Date.now(),
        alder = (nu - Math.max((D && D.at) || 0, b.spurgt)) / 1e3,
        // Danske Spil, Bet25 og Unibet laeses hvert 2. minut de sidste 20 minutter (Philip 27/12 2026). Merkur og Casinohouse goer ikke:
        // de er langsomme, og alle sider paa een gang giver for mange faner. Svarede siden ikke sidst, ventes der 10 minutter
        taet = /^tt(DS|BE|UB)/.test(b.gemt) && !(b.spurgt && nu - b.spurgt > 3e4 && b.spurgt > ((D && D.at) || 0) + 5e3);
      return L.some(function (s) {
        if (!b.liga[s.type] || "notstarted" !== s.e.st || !vises(s) || regelPause(s.type)) return false;
        if (!sendt("ny|" + s.e.id + "|" + s.type) || sendt("nej|" + s.e.id)) return false;
        var om = s.e.t - nu / 1e3;
        return om > 0 && (om <= 100 || alder > (om <= 1200 && taet ? 110 : om <= 3600 ? 570 : 1770));
      });
    }
    // Hver ny aflaesning foer kampstart gemmes med spillet. Staar prisen stille, flyttes kun tidspunktet for den sidste, saa listen
    // viser baade, hvornaar prisen kom, og hvornaar den sidst blev set. Efter planlagt start gemmes intet: det kan vaere live-odds
    function gemForlob(s, x) {
      var nyt = false;
      if (x.start !== s.e.t) {
        nyt = x.start != null;
        x.start = s.e.t;
      }
      Object.keys(BOG).forEach(function (n) {
        var p = bogPar(BOG[n], s);
        if (!p || !p[0] || !p[1]) return;
        var t = Math.round(p[2] / 1e3),
          k = n.slice(0, 2),
          F = (x.forlob = x.forlob || {}),
          A = (F[k] = F[k] || []),
          i = A.length - 1;
        if (t > s.e.t || (i >= 0 && t <= A[i][0])) return;
        var ens = function (y) {
          return y && y[1] === p[0] && y[2] === p[1];
        };
        if (ens(A[i]) && ens(A[i - 1])) A[i][0] = t;
        else A.push([t, p[0], p[1]]);
        nyt = true;
      });
      return nyt;
    }
    // ---------- 9.38: besked ved usaedvanligt oddsfald (Philip 27/12 2026) ----------
    // Kun sendte spil, for kun de foelges. Chancen regnes uden bookmakerens margin. Falder oddset paa en af spillerne, saa chancen stiger
    // mindst ODDSFALD fra det laveste, vi har set hos samme bookmaker, kommer der en besked: hoejst en pr. spiller pr. spil.
    // FALDSIGNAL: Merkur og Unibet (kunLuk) maa udloese beskeden, men naevnes aldrig som et sted at spille
    var ODDSFALD = 0.1,
      FALDSIGNAL = true;
    function chance(y) {
      return y[2] / (y[1] + y[2]);
    }
    function fald(x, vores) {
      var bedst = null,
        nu = Date.now() / 1e3;
      Object.keys(x.forlob || {}).forEach(function (k) {
        var A = x.forlob[k],
          ny = A[A.length - 1],
          p = function (y) {
            return vores ? chance(y) : 1 - chance(y);
          };
        if ((!FALDSIGNAL && (k === "mb" || k === "ub")) || A.length < 2 || nu - ny[0] > 900) return;
        var fra = A.reduce(function (a, y) {
            return p(y) < p(a) ? y : a;
          }),
          // stod prisen lige saa lavt foer, er den bare hoppet tilbage (Rudomina 27/12 2026: 1,83 → 1,52 → 1,82), og det er ikke et fald
          foer = A.slice(0, A.indexOf(fra) + 1).reduce(function (a, y) {
            return p(y) > p(a) ? y : a;
          }),
          hop = p(foer) - p(fra) >= ODDSFALD,
          d = p(ny) - p(fra);
        if (hop && p(ny) - p(foer) >= ODDSFALD) {
          hop = false;
          fra = foer;
          d = p(ny) - p(foer);
        }
        if (d >= ODDSFALD && (!bedst || (bedst.hop && !hop) || (bedst.hop === hop && d > bedst.d)))
          bedst = { k: k, fra: fra, ny: ny, d: d, hop: hop, foer: foer };
      });
      return bedst;
    }
    function oddsFald(s) {
      var x = spilIdx[s.e.id + "|" + s.type],
        nu = Date.now() / 1e3;
      if (!x || !x.forlob || "notstarted" !== s.e.st || s.e.t <= nu) return;
      [true, false].forEach(function (vores) {
        var n = "fald|" + s.e.id + "|" + s.type + (vores ? "|1" : "|2"),
          f = !sendt(n) && fald(x, vores);
        if (!f) return;
        var r = LS_get("ttSvar", {})[s.e.id],
          taget = r && r.svar === "ja" ? "\n👍 Du har allerede taget spillet" + (r.fik ? " til " + r.fik.toFixed(2) : "") : "";
        if (f.hop) {
          // kun naar faldet blev meldt; ellers er der intet at rette
          if (sendt("fald|" + s.e.id + "|" + s.type + (vores ? "|2" : "|1")) && !sendt(n + "t"))
            j(
              n + "t",
              "↩️ Prisen er hoppet tilbage: " + s.pick + " · kl. " + R(s.e.t),
              regelNavn(s) +
                ", " +
                s.e.hn +
                " – " +
                s.e.an +
                "\n\n" +
                bogNavn(f.k) +
                " på " +
                s.pick +
                ": " +
                f.fra[1].toFixed(2) +
                " → " +
                f.ny[1].toFixed(2) +
                " (før: " +
                f.foer[1].toFixed(2) +
                ")" +
                taget,
            );
          return;
        }
        var i = vores ? 1 : 2,
          mod = s.pickHome ? s.e.an : s.e.hn,
          pris = function (o) {
            return o.toFixed(2);
          },
          linjer = [bogNavn(f.k) + ": " + pris(f.fra[i]) + " → " + pris(f.ny[i]) + (f.k === "mb" || f.k === "ub" ? " (kun et signal)" : "")],
          andre = ["ds", "be", "ch"]
            .filter(function (k) {
              var A = x.forlob[k];
              return k !== f.k && A && nu - A[A.length - 1][0] <= 900;
            })
            .map(function (k) {
              return { k: k, y: x.forlob[k][x.forlob[k].length - 1] };
            }),
          min = trinFor(s)[0][0];
        if (vores) {
          // prisen haenger, naar chancen hos bookmakeren stadig er mindst halvt saa langt fra den nye som selve faldet
          var haenger = andre.filter(function (a) {
            return chance(f.ny) - chance(a.y) >= f.d / 2;
          });
          haenger.forEach(function (a) {
            linjer.push("✅ " + bogNavn(a.k) + " har stadig " + pris(a.y[1]) + (a.y[1] < min ? " (under minimum " + pris(min) + ")" : ""));
          });
          andre.forEach(function (a) {
            if (haenger.indexOf(a) < 0) linjer.push(bogNavn(a.k) + ": " + pris(a.y[1]));
          });
          if (!haenger.length) linjer.push("Ingen af de sider, vi læser, har den gamle pris. Tjek selv Marathonbet.");
        } else {
          linjer.push("⚠️ Det er modstanderen, der falder. Vores spil er på " + s.pick);
          linjer.push(bogNavn(f.k) + " på " + s.pick + ": " + pris(f.fra[1]) + " → " + pris(f.ny[1]));
        }
        j(
          n,
          "📉 Odds falder: " + (vores ? s.pick : mod) + " · kl. " + R(s.e.t),
          regelNavn(s) + ", " + s.e.hn + " – " + s.e.an + "\n\n" + linjer.join("\n") + taget,
        );
      });
    }
    // Er bogen allerede ved at blive laest, venter alle paa det samme svar
    function bogSpoerg(b) {
      if (b.venter) return b.loefte;
      b.spurgt = Date.now();
      b.venter = true;
      return (b.loefte = new Promise(function (ok) {
        document.addEventListener(b.klar, ok, { once: true });
        setTimeout(ok, 2e4);
        document.dispatchEvent(new Event(b.hent));
      }).then(function () {
        b.venter = false;
      }));
    }
    // Ventes der paa odds? "navn" er starten paa bogens navn i BOG, og "type" er reglen
    function bogVenter(navn, type) {
      return Object.keys(BOG).some(function (n) {
        return BOG[n].venter && !BOG[n].kunLuk && (!navn || n.indexOf(navn) === 0) && (!type || BOG[n].liga[type]);
      });
    }
    // En linje for hver bookmaker med units efter trappen. ⭐ er den bedste pris, hvis den er over reglens minimum
    // Philip 25/12 2026: +1 unit paa kampvinder, naar prisen ligger langt over bet365s. Philip slaar selv bet365 op, for deres side maa ikke
    // laeses. 15 % over den viste pris er ca. 5 % over prisen uden deres margin. IKKE testet paa data: tillaegget gemmes for sig i
    // ttSvar (plus, b3) og maa ikke blandes ind i reglernes ROI. Reglens minimum skal holde, og kampen faar hoejst 5 units med −1,5 saet.
    var LANGT = 1.15;
    function plusLinje(s, trin, hcp, pris) {
      if (DSLIGA[s.type] === "LP" && !s.e.skift && !(lpMatch(s.e) || {}).ok) return "";
      var plads = function (x) {
          var u = unitsVed(x, trin);
          return u && u + 1 + (hcp ? 1 : 0) <= 5;
        },
        kraev = function (b) {
          return Math.ceil(b * LANGT * 100 - 1e-6) / 100;
        };
      if (pris && unitsVed(pris, trin))
        return plads(pris)
          ? "📈 Tjek bet365: " + bet365Under(pris) + " eller lavere = " + (unitsVed(pris, trin) + 1) + "u, ellers " + unitsVed(pris, trin) + "u"
          : "";
      // ingen pris at regne ud fra: tre faerdige par fra reglens minimum og op, "den pris, du skal have, mod bet365s pris"
      var P = [],
        loft = 0;
      for (var i = Math.ceil((trin[0][0] / LANGT) * 20 - 1e-6), nr = 0; nr < 9; nr++, i++) {
        if (plads(kraev(i / 20))) P.push(i / 20);
        else loft = 1;
      }
      if (!P.length) return "";
      var top = trin.filter(function (x) {
        return !plads(x[0]);
      })[0];
      return (
        "📈 1u mere, hvis du får " +
        [P[0], P[P.length >> 1], P[P.length - 1]]
          .filter(function (b, n, A) {
            return A.indexOf(b) === n;
          })
          .map(function (b) {
            return kraev(b).toFixed(2) + " mod bet365 " + b.toFixed(2);
          })
          .join(" · ") +
        (loft && top ? " (kun under " + top[0].toFixed(2) + ")" : "")
      );
    }
    // Den hoejeste pris hos bet365, der stadig giver den ekstra unit, naar du har faaet "pris"
    function bet365Under(pris) {
      return (Math.floor((pris / LANGT) * 100 + 1e-6) / 100).toFixed(2);
    }
    function bogLinjer(s, trin, hcp) {
      var L = [
          ["🇩🇰 Danske Spil: ", bogOdds(BOG.ds, s)],
          ["🟢 Bet25: ", bet25(s)],
          ["🏠 Casinohouse: ", casinohouse(s)],
        ].filter(function (x) {
          return x[1];
        }),
        priser = L.map(function (x) {
          return x[1];
        }),
        top = Math.max.apply(null, priser) > Math.min.apply(null, priser) ? Math.max.apply(null, priser) : 0,
        mangler = [];
      if (BOG.ds.venter && BOG.ds.liga[s.type] && !bogOdds(BOG.ds, s)) mangler.push("Danske Spil");
      if (bogVenter("be", s.type) && !bet25(s)) mangler.push("Bet25");
      if (bogVenter("ch", s.type) && !casinohouse(s)) mangler.push("Casinohouse");
      var ud = L.map(function (x) {
        var u = unitsVed(x[1], trin);
        return x[0] + x[1].toFixed(2) + (u ? " (" + u + "u)" : " (for lavt)") + (u && x[1] === top ? " ⭐" : "");
      });
      if (!mangler.length) {
        var bedst = L.reduce(function (h, x) {
            return Math.max(h, x[1]);
          }, 0),
          linje = plusLinje(s, trin, hcp, bedst);
        return linje ? ud.concat(linje) : ud;
      }
      return ud.concat("⏳ Henter odds fra " + opregn(mangler) + "…");
    }
    // Priserne gemmes med spillet, saa bookmakerne kan sammenlignes bagefter
    function gemPriser(s, x) {
      var ny = { ds: bogOdds(BOG.ds, s), be: bet25(s), ch: casinohouse(s) },
        foer = JSON.stringify([x.ds, x.be, x.ch]);
      Object.keys(ny).forEach(function (n) {
        if (ny[n]) x[n] = ny[n];
      });
      return JSON.stringify([x.ds, x.be, x.ch]) !== foer;
    }
    // Spillet i Telegram-beskeden, fx "Vinder: 1u fra 1.60, 2u fra 1.75" (se spilLinje). Sofascores odds staar ikke i beskeden, for dem kan
    // man ikke spille paa. De gemmes kun med spillet (gemSpil)
    // trin: [mindste odds, units] med det laveste trin foerst
    function trinFor(s) {
      return ("R1" === s.type ? r1Trin(s) : m[s.type].trin).slice().reverse();
    }
    function trappe(t, s) {
      var n = m[t],
        trin = trinFor(s),
        linjer = [
          spilLinje(s.pick, s.e),
          "Vinder: " +
            trin
              .map(function (x) {
                return x[1] + "u fra " + x[0].toFixed(2);
              })
              .join(", "),
        ];
      if ("notstarted" !== s.e.st)
        linjer.push(
          "⚡ Kampen er i gang" +
            (s.e.ns ? " (1. sæt: " + (s.pickHome ? s.e.ns : s.e.ns.slice().reverse()).join("-") + " til " + s.pick + ")" : "") +
            ". Odds fra før start gælder ikke. Spil kun, hvis liveprisen er over minimum",
        );
      if (sendtSent(s))
        linjer.push("⚡ Kampen skulle være startet kl. " + R(s.e.t) + ". Odds fra før start gælder ikke. Spil kun, hvis liveprisen er over minimum");
      linjer = linjer.concat(modstander(s).split("\n").filter(Boolean), bogLinjer(s, trin, "R1" === t || n.hcp));
      if ("R1" === t) linjer.push("", "👉 " + s.pick + " −1,5 sæt (1u)", "Spilles sammen med kampvinder");
      else if (n.hcp)
        linjer.push("", "👉 " + s.pick + " −1,5 sæt (1u)", (n.sammen ? "Kun sammen med kampvinder. " : "") + "Min. odds: " + n.hcp.toFixed(2));
      if ("R1" === t) linjer.push("", "ℹ️ " + r1Historik(s));
      return linjer.join("\n");
    }
    function saetTekst(n) {
      return n.hcp ? (n.trin.length > 1 ? ", og i begge tilfælde" : "") + " + 1 unit på −1,5 sæt ved odds ≥" + n.hcp.toFixed(2) : "";
    }
    // trin: [mindste odds, units] med det hoejeste trin foerst
    function trinTekst(trin) {
      return trin
        .map(function (x, i) {
          return enh(x[1]) + " ved odds " + (i ? x[0].toFixed(2) + "–" + (trin[i - 1][0] - 0.01).toFixed(2) : "≥" + x[0].toFixed(2));
        })
        .join(", ");
    }
    function enh(u) {
      return u + (u > 1 ? " units" : " unit");
    }
    function mindste(t) {
      var k = m[t].trin;
      // −1,5 saet kan vaere spillet, selv om kampvinder-oddset er lidt for lavt
      return m[t].hcp && !m[t].sammen ? Math.min(k[k.length - 1][0], 1.5) : k ? k[k.length - 1][0] : 1.5;
    }
    var REGLER = {
      R1: "R1",
      R2: "R2",
      E32: "TT Elite E32",
      EK: "TT Elite ②",
      EL: "TT Elite ③",
      G02: "Opgiverspil",
      G21: "Opgiverspil",
      S5: "Setka ②",
      SR32: "Setka ③",
      SR3L: "Setka ③ (længst hvile)",
      TCA: "TT Cup-kandidat (1-0 mod 0-1)",
      TCH: "TT Cup-kandidat (tabte 2-3 mod tabte 0-3)",
      LS: "Liga Pro Ⓐ",
      LR1: "Liga Pro Ⓑ",
      LS5: "Liga Pro Ⓒ",
      LR30: "Liga Pro Ⓓ",
      LH: "Liga Pro Ⓔ",
      LV: "Liga Pro Ⓕ",
    };
    function regelNavn(s) {
      return REGLER[s.type] + (s.giver ? " ★" : "");
    }
    // Beskeden om et spil uden overskrift. "ekstra" er en hel linje lige foer linket
    function spilTekst(s, ekstra) {
      return "\n" + trappe(s.type, s) + (ekstra ? "\n" + ekstra.trim() : "") + link(s.e);
    }
    // Mangler et spil en pris over minimum, soeges der igen, naar en af dets sider ikke er laest i ca. 10 minutter
    function tidTilSoeg(s) {
      return Object.keys(BOG).some(function (n) {
        return !BOG[n].kunLuk && BOG[n].liga[s.type] && document.documentElement.dataset[BOG[n].flag] === "1" && Date.now() - BOG[n].spurgt > 57e4;
      });
    }
    // Regner reglerne, tegner panelet og sender nye spil. Giver de svar, der stadig ventes paa
    // Kandidaterne i TT Cup uden de kampe, der allerede er et rigtigt spil
    function tcKandidater(d, p, type) {
      var regel = {};
      d.concat(p).forEach(function (s) {
        regel[s.e.id] = 1;
      });
      return cupKandidater(LIG[0], regel).filter(function (s) {
        return !type || s.type === type;
      });
    }
    // Kommer en tidligere kamp foerst senere paa listen, kan en kamp i TT Elite skifte mellem ② og E32, efter den er sendt. Den beholder
    // den regel, den blev sendt med, saa den ikke kommer igen (Rudomina 27/12 2026). Er det nu den anden spiller, sendes den stadig
    function sammeRegel(s) {
      var anden = { EK: "E32", E32: "EK" }[s.type];
      if (!anden || sendt("ny|" + s.e.id + "|" + s.type) || !sendt("ny|" + s.e.id + "|" + anden)) return;
      if (
        LS_get("ttLog", []).some(function (x) {
          return x.id === s.e.id && x.type === anden && x.pick === s.pick;
        })
      )
        s.type = anden;
    }
    // Sofascore indtaster nogle gange et resultat flere timer for sent, og imens staar de naeste kampe stadig som "ikke startet", selv om de er
    // spillet (Krupa 28/12 2026: besked kl. 00.26 om en kamp kl. 23.10). Nye spil sendes derfor hoejst 30 min. efter planlagt start: af 368
    // maalte kampe gik 4 i gang over 15 min. for sent og ingen over 30. Spil, der er sendt, fortsaetter som foer
    var GAMMEL = 18e5;
    function sendtSent(s) {
      var a = LS_get("ttAlerted", {})["ny|" + s.e.id + "|" + s.type];
      return "notstarted" === s.e.st && s.e.t * 1e3 < Date.now() - 3e4 && (!a || a > s.e.t * 1e3);
    }
    function ikkeGammel(s) {
      if ("notstarted" !== s.e.st || s.e.t * 1e3 >= Date.now() - GAMMEL || sendt("ny|" + s.e.id + "|" + s.type)) return true;
      if (vises(s) && !sendt("gl|" + s.e.id)) husk("gl|" + s.e.id); // den natlige kontrol skal ikke melde den som manglende
      return false;
    }
    function runde(e, foerste) {
      var svar = [];
      LIG = e;
      var q = classify(e);
      q.b.forEach(sammeRegel);
      ["d", "p", "c", "f", "b"].forEach(function (k) {
        q[k] = q[k].filter(ikkeGammel);
      });
      var d = q.d,
        u = q.u,
        p = q.p,
        c = q.c,
        f = q.f,
        b = q.b,
        S = d.concat(b, p, c, f).map(function (e) {
          return H(e.e.id, "inprogress" === e.e.st).then(function (t) {
            e.o = e.e.skift ? null : t; // Sofascores odds hoerer til den gamle modstander
          });
        });
      return Promise.all(S)
        .then(function () {
          // ogsaa i de senere runder: en reserve i Liga Pro kan give et nyt spil
          var L = d.concat(b, p, c, f),
            igen = foerste ? L.filter(manglerPris).filter(tidTilSoeg) : [],
            K = resDB ? tcKandidater(d, p, "TCA") : [];
          svar = Object.keys(BOG)
            .map(function (n) {
              return bogHent(BOG[n], L, igen, K);
            })
            .concat(foerste ? [lpHent(e, igen), teHent()] : [])
            .filter(Boolean);
        })
        .then(function () {
          // de skjulte regler gemmes, men er hverken i panelet eller i beskederne
          try {
            c.concat(f, b).forEach(function (s) {
              if (!vises(s) && ("notstarted" === s.e.st || ligeStartet(s))) gemSpil(s, LIG);
            });
            tcKandidater(d, p).forEach(function (s) {
              gemSpil(s, LIG);
            });
          } catch (x) {
            fejlet(x);
          }
          c = c.filter(vises);
          b = b.filter(vises);
          f = f.filter(vises);
          var e = '<div style="margin:6px 0 4px;font-weight:600;color:#93c5fd">TT Cup – sidste puljerunde</div>';
          (d.length || (e += '<div style="opacity:.75">Ingen R1/R2-kampe lige nu.</div>'),
            d
              .sort(function (e, t) {
                return e.e.t - t.e.t;
              })
              .forEach(function (t) {
                "R2X" !== t.type
                  ? (e +=
                      '<div style="padding:6px 0;border-top:1px solid #374151"><b>' +
                      R(t.e.t) +
                      "</b> " +
                      E(t.e.hn) +
                      " – " +
                      E(t.e.an) +
                      '<br><span style="color:#34d399">' +
                      t.type +
                      " (" +
                      t.why +
                      "): SPIL " +
                      E(t.pick) +
                      "</span>" +
                      (t.giver ? ' <b style="color:#fbbf24">★ modstander ' + E(t.giver) + " er opgiver – ekstra stærk</b>" : "") +
                      N(t, "TT Cup " + t.type) +
                      ("R1" === t.type ? "" : " | R2: maks 3 units i alt") +
                      x(t) +
                      "</div>")
                  : (e +=
                      '<div style="padding:6px 0;border-top:1px solid #374151;opacity:.6"><b>' +
                      R(t.e.t) +
                      "</b> " +
                      E(t.e.hn) +
                      " – " +
                      E(t.e.an) +
                      "<br>R2 (begge 2-0), men " +
                      E(t.e.an) +
                      " er selv opgiver som 2-0: <b>SPIL IKKE</b> (24 spil: 50 % vundet, −6 % ROI – lille datasæt, men han har tidligere slappet af som 2-0)</div>");
              }),
            p.length &&
              ((e += '<div style="margin:8px 0 2px;font-weight:600;color:#fbbf24">TT Cup – opgivere (nye spil, 1 unit, 2 units fra 1,80)</div>'),
              p
                .sort(function (e, t) {
                  return e.e.t - t.e.t;
                })
                .forEach(function (t) {
                  e +=
                    '<div style="padding:6px 0;border-top:1px solid #374151"><b>' +
                    R(t.e.t) +
                    "</b> " +
                    E(t.e.hn) +
                    " – " +
                    E(t.e.an) +
                    '<br><span style="color:#34d399">' +
                    E(t.why) +
                    ": SPIL " +
                    E(t.pick) +
                    "</span>" +
                    N(t, "TT Cup opgiver") +
                    x(t) +
                    "</div>";
                })),
            u.length &&
              (e +=
                '<div style="margin-top:6px;opacity:.75">Afventer runde 2: ' +
                u
                  .sort(function (e, t) {
                    return e.e.t - t.e.t;
                  })
                  .map(function (e) {
                    return R(e.e.t) + " " + E(e.e.hn) + "–" + E(e.e.an) + " (kamp 4 kl. " + R(e.m4.t) + ")";
                  })
                  .join("; ") +
                "</div>"),
            (e += '<div style="margin:10px 0 4px;font-weight:600;color:#93c5fd">TT Elite – omkampe</div>'),
            b.length || (e += '<div style="opacity:.75">Ingen situationer de næste 3 timer.</div>'),
            b
              .sort(function (e, t) {
                return e.e.t - t.e.t;
              })
              .forEach(function (t) {
                "E31" !== t.type
                  ? (e +=
                      '<div style="padding:6px 0;border-top:1px solid #374151"><b>' +
                      R(t.e.t) +
                      "</b> " +
                      E(t.e.hn) +
                      " – " +
                      E(t.e.an) +
                      '<br><span style="color:#34d399">' +
                      ("EK" === t.type ? "②" : "E32") +
                      ": omkamp efter 3-2 (" +
                      E(t.firstTxt) +
                      ("EK" === t.type ? "), taberen har haft kortest pause: SPIL " : "), taberen har haft 2 kampe kortere pause: SPIL ") +
                      E(t.pick) +
                      "</span> | min. odds " +
                      o[t.type].kamp +
                      " (tjek odds hos din bookmaker)" +
                      N(t, "TT Elite") +
                      ("EK" === t.type ? "" : " | alternativt 1. sæt ved ≥" + o.E32.s1.toFixed(2)) +
                      " | kun før kamp, ingen live-spil" +
                      x(t) +
                      "</div>")
                  : (e +=
                      '<div style="padding:6px 0;border-top:1px solid #374151;opacity:.55"><b>' +
                      R(t.e.t) +
                      "</b> " +
                      E(t.e.hn) +
                      " – " +
                      E(t.e.an) +
                      "<br>E31 (omkamp efter 3-1, " +
                      E(t.firstTxt) +
                      "): " +
                      E(t.pick) +
                      " – kun til info, spil ikke (−2,5 % ROI med rigtige odds)</div>");
              }),
            (e +=
              '<div style="margin:10px 0 2px;font-weight:600;color:#93c5fd">Setka Cup – 1 unit, kun før kamp</div><div style="opacity:.7;font-size:11px;margin-bottom:4px">Vi spiller: ③ omkamp efter 3-2 → taberen fra første møde (min. 1,95), dog ikke når han har haft længst hvile</div>'),
            c.length || (e += '<div style="opacity:.75">Ingen situationer lige nu.</div>'));
          var n = { S5: "②", SR32: "③" };
          (c
            .sort(function (e, t) {
              return e.e.t - t.e.t;
            })
            .forEach(function (t) {
              e +=
                '<div style="padding:6px 0;border-top:1px solid #374151"><b>' +
                R(t.e.t) +
                "</b> " +
                E(t.e.hn) +
                " – " +
                E(t.e.an) +
                '<br><span style="color:#34d399">' +
                n[t.type] +
                " " +
                E(t.why) +
                ": SPIL " +
                E(t.pick) +
                "</span>" +
                ("SR32" !== t.type ? "" : " | (tjek odds hos din bookmaker)") +
                N(t, "Setka") +
                x(t) +
                "</div>";
            }),
            (e +=
              '<div style="margin:10px 0 2px;font-weight:600;color:#93c5fd">Czech Liga Pro – kun før kamp</div><div style="opacity:.7;font-size:11px;margin-bottom:4px">Vi spiller: Ⓑ 1-1 mod 0-2 → 1-1 (2U ≥1,75 / 1U ≥1,60, + 1U −1,5 sæt ≥2,15) · Ⓒ 5-mandspulje 2-1 mod 0-3 → 2-1 (2U ≥2,00 / 1U ≥1,65, + 1U −1,5 sæt ≥2,15) · Ⓓ omkamp efter 3-0 → vinderen igen (1U ≥1,90) · Ⓔ hjemmespiller med 3-4 kampe i dag mod en uden (1U ≥1,40) · Ⓕ ude, vandt sidste 3-0 mod en, der tabte sin 0-3 (1U ≥1,40)</div>'),
            f.length || (e += '<div style="opacity:.75">Ingen situationer lige nu.</div>'));
          var i = { LS: "Ⓐ", LR1: "Ⓑ", LS5: "Ⓒ", LR30: "Ⓓ", LH: "Ⓔ", LV: "Ⓕ" };
          (f
            .sort(function (e, t) {
              return e.e.t - t.e.t;
            })
            .forEach(function (t) {
              e +=
                '<div style="padding:6px 0;border-top:1px solid #374151"><b>' +
                R(t.e.t) +
                "</b> " +
                E(t.e.hn) +
                " – " +
                E(t.e.an) +
                '<br><span style="color:#34d399">' +
                i[t.type] +
                " " +
                E(t.why) +
                ": SPIL " +
                E(t.pick) +
                "</span>" +
                N(t, "Liga Pro") +
                x(t) +
                "</div>";
            }),
            (e +=
              '<div style="margin-top:10px;opacity:.6;font-size:11px">R1: 4 units moneyline fra 1,50 mod modstandere, der taber oftere end ventet i R1, ellers 3 units fra 1,60 og 4 units fra 2,00, + 1 unit −1,5 sæt. R2 (fra 2,00): 2 units + 1 unit −1,5 sæt. Opgivere: 1 unit, 2 units fra 1,80. Liga Pro Ⓑ: 2 + 1, Ⓒ: 1 + 1, 2 + 1 fra 2,00. TT Elite E32: 1 unit (1,80–1,99) / 2 units (≥2,00). TT Elite ②: 1 unit (1,85–2,04) / 2 units (≥2,05). Øvrige: 1 unit. Opdaterer selv hvert minut (ingen F5), sender beskeder til Telegram (eller ntfy via relae-fanen) og giver besked ved nye spil før kamp + refill live i R1 ved 1-1 (≥1,80) og 2-2 (≥1,85), 1 unit og højst ét pr. kamp. ★ = modstanderen er opgiver. TT Elite, opgivere, Setka og Liga Pro: kun spil før kamp. Grænser bygger på 3 års data (dec. 2023 – dec. 2026). Hold fanen åben. Beskeder om mulige spil er slået fra (knappen øverst slår dem til). Spil, du ikke har svaret 👍 til, meldes igen 2 min. før start. Hver nat efter kl. 3 kontrolleres gårsdagens beskeder og Sofascores data. ⏸ = reglen er sat på pause, fordi vinderprocenten er sprunget.</div>'),
            (document.getElementById("tt9-body").innerHTML = e + overPanel()));
          var iDag = { pause: {} };
          (d.concat(b, p, c, f).forEach(function (e) {
            if (REGLER[e.type] && ("notstarted" === e.e.st || ligeStartet(e))) {
              if (alleredeMeldt(e)) return;
              // foerste gang venter TT Elite paa ligaens program (hoejst 45 sek.)
              if (teVenter && DSLIGA[e.type] === "TE" && teDom(e) === null && !sendt("ny|" + e.e.id + "|" + e.type)) return;
              // har spilleren meldt afbud, er en reserve sandsynlig: saa ventes der paa Liga Pros svar (hoejst 20 sek.)
              if (lpVenter && DSLIGA[e.type] === "LP" && !e.e.skift && !(lpMatch(e.e) || {}).ok && afbudLinje(e.e)) return;
              var nyt = !sendt("ny|" + e.e.id + "|" + e.type);
              if (nyt) logSpil(e);
              try {
                gemSpil(e, LIG);
              } catch (x) {
                fejlet(x);
              }
              iDag.pause[e.e.id] = regelPause(e.type);
              if (iDag.pause[e.e.id]) return; // huskes ikke som sendt: startes reglen igen, kommer aabne spil med
              if (nyt && ventPris(e, svar)) return;
              var stille = nyt && forLavt(e);
              if (stille) husk("st|" + e.e.id + "|" + e.type);
              var navn = regelNavn(e),
                tekst = spilTekst(e);
              friske[e.e.id + "|" + navn] = iDag[e.e.id + "|" + navn] = { type: e.type, tekst: tekst, pick: e.pick, s: e };
              teHusk(e);
              j(
                "ny|" + e.e.id + "|" + e.type,
                "🏓 " +
                  navn +
                  " · kl. " +
                  R(e.e.t) +
                  ("notstarted" !== e.e.st ? " ⚡ KAMPEN ER I GANG" : sendtSent(e) ? " ⚡ SKULLE VÆRE STARTET" : ""),
                tekst,
                stille,
              );
              try {
                oddsFald(e);
              } catch (x) {
                fejlet(x);
              }
            }
          }),
            (document.getElementById("tt9-time").textContent =
              "kl. " +
              new Date().toLocaleTimeString("da-DK", {
                timeZone: "Europe/Copenhagen",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })));
          PAUSE = 0;
          hjerteslag(t);
          resultater(LIG);
          try {
            modstanderSkift(iDag);
          } catch (x) {
            fejlet(x);
          }
          var faerdig = !lpVenter && !teVenter && !bogVenter();
          return opdater(iDag, faerdig).then(function () {
            if (!faerdig) return svar;
            try {
              prisKommet(d.concat(b, p, c, f));
            } catch (x) {
              fejlet(x);
            }
            try {
              gemKampe(LIG);
            } catch (x) {
              fejlet(x);
            }
            try {
              overRunde(LIG);
            } catch (x) {
              overFejl = String(x);
            }
            return sendMulige(LIG).then(function () {
              kontrol();
              return svar;
            });
          });
        });
    }
    function V() {
      tik();
      if (h && Date.now() - scanStart > 3e5) {
        gemFejl("scanningen hang");
        h = !1;
      }
      try {
        paamind();
      } catch (e) {}
      var nr;
      if (!h) {
        if (!i && window.__ttRelayWin && !window.__ttRelayWin.closed)
          try {
            window.__ttRelayWin.postMessage({ ttping: 1 }, "https://ntfy.sh");
          } catch (e) {}
        Date.now() < f
          ? (document.getElementById("tt9-time").textContent =
              "Sofascore-pause – prøver selv igen kl. " +
              new Date(f).toLocaleTimeString("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" }))
          : ((h = !0),
            (scanStart = Date.now()),
            (nr = ++scanNr),
            (document.getElementById("tt9-time").textContent = "opdaterer..."),
            Promise.all([D(15005), D(19041), D(15004), D(19039)])
              .then(function (e) {
                var raa = e.map(samleDubletter),
                  klar = function () {
                    return [raa[0], teNye(teLiga(raa[1])), raa[2], lpFaerdig(lpRet(lpNye(lpProgram(raa[3]))))].map(udenSpoegelser);
                  };
                // 9.24: foerste runde sender med det samme. Hver gang et svar kommer (Liga Pro, Danske Spil, Bet25, Casinohouse), regnes
                // der igen, og beskederne rettes. Sofascore spoerges ikke igen imens
                var koe = Promise.resolve(),
                  vent = function (svar) {
                    return Promise.all(
                      svar.map(function (x) {
                        return x.then(function () {
                          koe = koe.then(alleSendt).then(function () {
                            return runde(klar(), false);
                          });
                          return koe.then(vent);
                        });
                      }),
                    );
                  };
                return runde(klar(), true).then(vent);
              })
              .catch(function (e) {
                gemFejl(e);
                if (String(e).indexOf("403") >= 0) {
                  ((PAUSE = PAUSE + 1),
                    (f = Date.now() + (PAUSE === 1 ? 12e4 : PAUSE === 2 ? 3e5 : 6e5)),
                    3 === PAUSE &&
                      b(
                        "TT-scanner: Sofascore-pause",
                        "Sofascore har midlertidigt spærret opslag. Scanneren prøver selv igen kl. " +
                          new Date(f).toLocaleTimeString("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" }) +
                          ".",
                      ),
                    (document.getElementById("tt9-time").textContent =
                      "Sofascore-pause – prøver selv igen kl. " +
                      new Date(f).toLocaleTimeString("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" }) +
                      " (ingen F5)"));
                  var t = document.getElementById("tt9-body");
                  "Henter..." === t.textContent &&
                    (t.innerHTML =
                      "Sofascore har midlertidigt spærret opslag. Scanneren holder en kort pause og prøver selv igen – du skal ikke genindlæse siden.");
                } else
                  ((document.getElementById("tt9-time").textContent = ""),
                    (document.getElementById("tt9-body").innerHTML = "Fejl: " + E(e) + " – prøver igen om 30 sek."));
              })
              .then(function () {
                if (nr === scanNr) h = !1; // en gammel scanning må ikke slippe en ny løs
              }));
      }
    }
  }
  // Kun een Sofascore-fane scanner ad gangen. Lukkes den, overtager en anden aaben fane selv.
  // En fane, der holder en Web Lock, bliver heller ikke frosset af Chromes energisparer.
  if (navigator.locks)
    navigator.locks.request("tt-scanner", function () {
      start();
      return new Promise(function () {});
    });
  else start();
})();
