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
          rent = true;
        ev.forEach(function (g) {
          if (g.t < t0 || g.t > t1) return;
          var x = P.indexOf(g.h) >= 0,
            y = P.indexOf(g.a) >= 0;
          if (x && y) par[I(g)] = Math.min(par[I(g)] || 1e12, g.t);
          else if ((x || y) && B(g) && g.t >= (rentFra || t0)) rent = false;
        });
        return { par: par, n: Object.keys(par).length, rent: rent };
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
              if (L6.n === 6 && L6.rent && Math.max(H3[2].t, A3[2].t) <= slut && e.t - slut <= 10800 && !nyPulje(ev, e)) {
                if (liga === 2 && lav === 2) add("SR32", M(m) !== e.h);
                if (liga === 3 && lav === 0) add("LR30", M(m) === e.h);
              }
            }
          }
        }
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
      G02: "Opgiverspil",
      G21: "Opgiverspil",
      SD: "Setka ①",
      S5: "Setka ②",
      SR32: "Setka ③",
      LS: "Liga Pro Ⓐ",
      LR1: "Liga Pro Ⓑ",
      LS5: "Liga Pro Ⓒ",
      LR30: "Liga Pro Ⓓ",
    };
    var MULMODE = ["lyd", "stille", "fra"],
      MULTXT = { lyd: "Mulige spil: med lyd", stille: "Mulige spil: lydløst", fra: "Mulige spil: fra" };
    function mulMode() {
      // fra som standard siden 9.5.0; ny noegle, saa et gammelt valg i browseren ikke slaar dem til igen
      var v = LS_get("ttMulige2", "fra");
      return MULMODE.indexOf(v) >= 0 ? v : "fra";
    }
    function link(e) {
      return e.slug && e.cid ? "\nhttps://www.sofascore.com/table-tennis/match/" + e.slug + "/" + e.cid + "#id:" + e.id : "";
    }
    function oddsFor(s) {
      return s.o && s.o.pre ? (s.pickHome ? s.o.pre[0] : s.o.pre[1]) : null;
    }
    function forLav(s) {
      var od = oddsFor(s),
        min = mindste(s.type);
      return od != null && min != null && od < min;
    }
    // Modstanderens historik i R1 ligger kun i browseren (ttR1Hist), ikke i koden, som er offentlig:
    // { d: "2026-12-22", p: { spillerId: [tabt, spil, 1 hvis han taber oftere end ventet] } }
    function r1Data(s) {
      var h = LS_get("ttR1Hist", null);
      if (!h || !h.p) return null;
      return h.p[s.pickHome ? s.e.a : s.e.h] || 0;
    }
    function r1Units(s) {
      var x = r1Data(s);
      return x && x[2] ? 4 : 3; // uden historik eller liste er spillet et almindeligt R1
    }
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
                return !forLav(z.b.s);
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
                var s = z.b.s,
                  od = oddsFor(s);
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
                  indsats(s.type, s) +
                  (od ? " | odds nu " + od : "")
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
      L.push({ id: s.e.id, t: s.e.t, type: s.type, pick: s.pick, navn: s.e.hn + " – " + s.e.an, at: Date.now() });
      LS_set("ttLog", L);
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
        P.push([g.t, nu]);
        LS_set("ttPauser", P);
      }
      LS_set("ttHeartbeat", { ver: ver, t: nu, loaded: Math.round(performance.timeOrigin) });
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
        lig = [];
      var opgaver = [];
      [15005, 19041, 15004, 19039].forEach(function (u, k) {
        lig[k] = [];
        dage.forEach(function (d) {
          opgaver.push([u, k, d]);
        });
      });
      return opgaver
        .reduce(function (foer, o) {
          return foer
            .then(function () {
              return L("/api/v1/unique-tournament/" + o[0] + "/scheduled-events/" + o[2]);
            })
            .then(function (r) {
              if (r && r.events) lig[o[1]] = lig[o[1]].concat(r.events);
              return new Promise(function (ok) {
                setTimeout(ok, 5000);
              });
            });
        }, Promise.resolve())
        .then(function () {
          rapport(
            lig.map(function (ev, k) {
              return tilKampe(ev, [15005, 19041, 15004, 19039][k]);
            }),
            dag,
            fra,
            til,
            delvis,
          );
        })
        .catch(function () {});
    }
    // Facit kan forveksle anden runde i en ny pulje med en omkamp efter puljen. Kun spil, som reglen ogsaa giver
    // lige foer kampstart, taeller med.
    function ogsaaFoerKampen(ev, k, s) {
      var gem = NOW,
        q = [[], [], [], []];
      q[k] = ev
        .filter(function (g) {
          return Math.abs(g.t - s.e.t) < 36000;
        })
        .map(function (g) {
          return g.t < s.e.t ? g : Object.assign({}, g, { st: "notstarted", w: null });
        });
      NOW = function () {
        return s.e.t * 1e3 - 5e3;
      };
      try {
        return alle(classify(q)).some(function (x) {
          return x.e.id === s.e.id && x.type === s.type;
        });
      } finally {
        NOW = gem;
      }
    }
    function rapport(lig, dag, fra, til, delvis) {
      var F = {},
        G = {},
        kendt = {},
        mangler = [],
        slukket = [],
        forkerte = [];
      lig.forEach(function (ev, k) {
        ev.forEach(function (e) {
          kendt[e.id] = e;
        });
        // dagen er forbi: kampe, der aldrig gik i gang, blev ikke spillet
        var spillet = ev.filter(function (e) {
          return e.st !== "notstarted";
        });
        facit(spillet, k, fra / 1e3, til / 1e3).forEach(function (s) {
          // TT Elite ② blev foerst meldt fra den dag, 9.5.0 blev installeret
          if (s.type === "EK" && s.e.t * 1e3 < LS_get("ttEkStart", 0) + 6e5) return;
          if ((s.type === "SR32" || s.type === "LR30") && !ogsaaFoerKampen(spillet, k, s)) return;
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
        if (x.type === "SD") return; // Setka ① udgik i 9.5.0
        if (x.t * 1e3 < fra || x.t * 1e3 >= til || !e || !B(e)) return;
        if (!samme(x.id, x.pick, F)) forkerte.push(R(x.t) + " " + NAVN[x.type] + ": " + x.pick + " (" + x.navn + ")");
      });
      var n = Object.keys(F).length,
        fejl = mangler.length + slukket.length + forkerte.length;
      var liste = function (navn, a) {
        return a.length ? "\n" + navn + " (" + a.length + "):\n" + a.slice(0, 12).join("\n") + (a.length > 12 ? "\n…" : "") : "";
      };
      LS_set("ttKontrol", dag);
      b(
        "Kontrol af " + dag.slice(8) + "." + dag.slice(5, 7) + ".: " + (fejl ? fejl + (fejl === 1 ? " afvigelse" : " afvigelser") : "alt stemmer"),
        n +
          " spil efter reglerne" +
          (delvis ? " fra kl. " + R(fra / 1e3) : "") +
          ", " +
          (n - mangler.length - slukket.length) +
          " blev meldt rigtigt." +
          liste("Ikke meldt, scanneren var slukket", slukket) +
          liste("Ikke meldt, mulig fejl i scanneren", mangler) +
          liste("Meldt, men passer ikke med reglerne", forkerte),
        true,
      );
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
        if (!m || !A.length || !B(m) || Math.min(m.hc, m.ac) !== 2) return;
        var hjemme = M(m) !== e.h,
          forspring = hjemme ? H[0].t - A[0].t : A[0].t - H[0].t;
        if (forspring > 600)
          ud.push({
            e: e,
            type: "EK",
            pick: hjemme ? e.hn : e.an,
            pickHome: hjemme,
            firstTxt: m.hn + " " + m.hc + "-" + m.ac + " " + m.an,
          });
      });
      return ud;
    }

    function classify(e) {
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
                    c.push({ e: n, type: "SR32", why: "omkamp efter 3-2 (" + a + ")", pick: l === n.h ? n.hn : n.an, pickHome: l === n.h });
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
        (f = f.concat(C(s, "LS5"))));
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
      b = b.concat(eliteOmkamp(i, b));
      return { d: d, u: u, p: p, c: c, f: f, b: b };
    }

    function w(e, t) {
      return Object.prototype.hasOwnProperty.call(e, t);
    }
    function I(e) {
      return Math.min(e.h, e.a) + "_" + Math.max(e.h, e.a);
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
              a = {};
            ((a[r.h] = 1),
              (a[r.a] = 1),
              o.forEach(function (e) {
                (e.h !== r.h && e.a !== r.h && e.h !== r.a && e.a !== r.a) || ((a[e.h] = 1), (a[e.a] = 1));
              }));
            var l = Object.keys(a).map(Number);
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
                var u = s.filter(function (e) {
                    return e.t < r.t || (e.t === r.t && e.id < r.id);
                  }),
                  p = function (e) {
                    return u.filter(function (t) {
                      return t.h === e || t.a === e;
                    });
                  },
                  c = p(r.h),
                  f = p(r.a);
                if (3 === c.length && 3 === f.length && c.concat(f).every(B)) {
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
    function F(e) {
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
                if (6 === c.length && !(d && foer[I(c[4])] && foer[I(c[5])])) {
                  var tidlig = function (g) {
                    return c.slice(0, 4).some(function (x) {
                      return I(x) === I(g) && g.t - x.t > 600; // samme kamp kan staa to gange paa Sofascore
                    });
                  };
                  for (var h = !1, v = 0; v < e.length; v++) {
                    var g = e[v];
                    if (
                      !(g.t < c[0].t || g.t > c[5].t) &&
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

// raekker: [id,t,slut,st,h,a,hn,an,w,hc,ac]
function replay(R,k,fra,til,step){
 var A=R.map(function(r){return{id:r[0],t:r[1],slut:r[2],st:r[3],h:r[4],a:r[5],hn:r[6],an:r[7],w:r[8],hc:r[9],ac:r[10]}}).sort(function(x,y){return x.t-y.t||x.id-y.id});
 var ud={gl:{},ny:{}},gem=NOW,spN=0;
 for(var T=fra;T<til;T+=step){NOW=function(){return T*1e3};
  var L=A.filter(function(e){return Math.abs(e.t-T)<36000}).map(function(e){var c=Object.assign({},e);if(e.st==="finished"){if(T<e.t){c.st="notstarted";c.w=null;c.hc=c.ac=null}else if(T<e.slut){c.st="inprogress";c.w=null;c.hc=c.ac=0}}return c});
  ["gl","ny"].forEach(function(v){var l=v==="ny"?udenSpoegelser(L):L;if(v==="ny")spN=Math.max(spN,L.length-l.length);var q=[[],[],[],[]];q[k]=l;alle(classify(q)).forEach(function(s){var n=s.e.id+s.type;if((s.e.st==="notstarted"||(v==="ny"&&s.e.st==="inprogress"&&T-s.e.t<420))&&!ud[v][n])ud[v][n]=[T,s.pick,s.e.t]})})}
 NOW=gem;var S=A.filter(function(e){return e.st==="finished"}),F={},midt=0;
 facit(S,k,fra+3600,til-3600).forEach(function(s){if((s.type==="SR32"||s.type==="LR30")&&!ogsaaFoerKampen(S,k,s)){midt++;return}F[s.e.id+s.type]=s.pick});
 var ids={};A.forEach(function(e){ids[e.id]=e});
 var sm=function(n,p,L,g){return Object.keys(L).some(function(m){return parseInt(m,10)===parseInt(n,10)&&(g?L[m][1]:L[m])===p})};var res={midt:midt,facit:Object.keys(F).length,sp:spN,doede:A.filter(function(e){return e.st==="notstarted"&&e.t<til}).length};
 ["gl","ny"].forEach(function(v){var o=ud[v];res[v]={n:Object.keys(o).length,miss:Object.keys(F).filter(function(n){return!sm(n,F[n],o,1)}),falsk:Object.keys(o).filter(function(n){var e=ids[parseInt(n,10)];return e&&e.st==="finished"&&o[n][2]>=fra+3600&&o[n][2]<til-3600&&!sm(n,o[n][1],F)})}});
 res.nye=Object.keys(ud.ny).filter(function(n){return!ud.gl[n]}).map(function(n){return n+(F[n]===ud.ny[n][1]?"+":"-")});res.tabt=Object.keys(ud.gl).filter(function(n){return!ud.ny[n]});
 return res}
if(typeof self!=="undefined"&&typeof module==="undefined")self.onmessage=function(m){try{var d=m.data;postMessage(replay(d.R,d.k,d.fra,d.til,d.step))}catch(e){postMessage({fejl:String(e.stack||e)})}};
if(typeof module!=="undefined")module.exports={replay:replay};
