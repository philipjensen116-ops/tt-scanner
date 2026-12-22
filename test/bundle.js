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
      for (var r = e[i], o = i + 1; o < e.length && e[o].t - r.t <= 3600; o++) {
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
                      (c[5].t < n - 10800 || (t[s] = {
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
          var foerE = ev.filter(function (g) {
              return g.t >= t0 && g.i < e.i && P.indexOf(g.h) >= 0 && P.indexOf(g.a) >= 0;
            }).filter(function (g, i, L) {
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
            if (liga === 2 && a + b === 3) add("SD", a === 1);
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
                              2 === r && 1 === d && w(OPG2, n) && p.push({ e: e, type: "G21", why: "opgiver " + i + " (2-0) mod 1-1", pick: s, pickHome: u }));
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
                  4 === n &&
                    e.sidste.forEach(function (e) {
                      if ("finished" !== e.st) {
                        var t = i[e.h],
                          n = i[e.a];
                        ((1 === t && 2 === n) || (2 === t && 1 === n)) &&
                          c.push({ e: e, type: "SD", why: "1-1 mod 2-0", pick: 1 === t ? e.hn : e.an, pickHome: 1 === t });
                      }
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
    return { d: d, u: u, p: p, c: c, f: f, b: b };
  }
// afspil en dag: kampe regnes faerdige 25 min efter start
function afspil(lig, T0, T1, step, dur, hurtig) {
  var ny = {}, mul = {}, ms = 0;
  for (var T = T0; T < T1; T += step) {
    NOW = function () { return T * 1e3; };
    var m = lig.map(function (ev) {
      return ev.map(function (e) {
        var c = Object.assign({}, e);
        if (e.t > T) { c.st = "notstarted"; c.w = null; c.hc = c.ac = null; }
        else if (e.t + dur > T) { c.st = "inprogress"; c.w = null; }
        return c;
      });
    });
    alle(classify(m)).forEach(function (s) { if (s.e.st === "notstarted" && !ny[s.e.id + s.type]) ny[s.e.id + s.type] = { T: T, pick: s.pick, s: s }; });
    var a = Date.now();
    if (!hurtig) mulige(m).forEach(function (x) { if (!mul[x.g.id]) mul[x.g.id] = { T: T, x: x }; });
    ms = Math.max(ms, Date.now() - a);
  }
  var F = {}; lig.forEach(function (ev, k) { facit(ev, k, T0 + 3600, T1 - 3600).forEach(function (s) { F[s.e.id + s.type] = s; }); });
  var inW = function (e) { return e.t >= T0 + 3600 && e.t < T1 - 3600 && B(e); };
  var byId = {}; lig.forEach(function (ev) { ev.forEach(function (e) { byId[e.id] = e; }); });
  var miss = [], falsk = [], pick = 0, tp = {}, uden = 0, ram = 0;
  Object.keys(F).forEach(function (k) { if (!ny[k]) miss.push(k); else { if (ny[k].pick !== F[k].pick) pick++; tp[F[k].type] = (tp[F[k].type] || 0) + 1; } });
  Object.keys(ny).forEach(function (k) { if (inW(byId[ny[k].s.e.id]) && !F[k]) falsk.push(k); });
  var mulS = {}; Object.keys(mul).forEach(function (g) { mul[g].x.grene.forEach(function (b) { if (M(byId[g]) === (b.w === 1 ? byId[g].h : byId[g].a)) { var k = b.s.e.id + b.s.type; mulS[k] = mul[g].T; if (!ny[k]) uden++; else ram++; } }); });
  return { ny: Object.keys(ny).length, facit: Object.keys(F).length, tp: tp, miss: miss, falsk: falsk, forkertPick: pick, mulige: Object.keys(mul).length, mulRam: ram, mulUden: uden, nyMedVarsel: Object.keys(ny).filter(function (k) { return mulS[k] && mulS[k] < ny[k].T; }).length, maxMs: ms, _: { ny: ny, F: F, mul: mul, byId: byId } };
}
// sammenlign scanner og facit paa rigtige dage
function dagtest(ev, k, dag0, n) {
  var tot = { dage: 0, facit: 0, ok: 0, miss: [], falsk: [], pick: 0, tp: {} };
  for (var i = 0; i < n; i++) {
    var T0 = dag0 + i * 86400, lig = [[], [], [], []];
    lig[k] = ev.filter(function (e) { return e.t > T0 - 50000 && e.t < T0 + 136400; });
    if (lig[k].length < 20) continue;
    var r = afspil(lig, T0 - 3600, T0 + 90000, 300, 840, true);
    tot.dage++; tot.facit += r.facit; tot.ok += r.facit - r.miss.length; tot.miss = tot.miss.concat(r.miss); tot.falsk = tot.falsk.concat(r.falsk); tot.pick += r.forkertPick;
    for (var t in r.tp) tot.tp[t] = (tot.tp[t] || 0) + r.tp[t];
  }
  return tot;
}
function iso(s) { return Date.parse(s + "T00:00Z") / 1e3; }
self.onmessage = async function (m) {
  try {
    var o = m.data, db = await new Promise(function (r) { var q = indexedDB.open(o.db); q.onsuccess = function () { r(q.result); }; });
    var D = await new Promise(function (r) { var q = db.transaction("days").objectStore("days").getAll(); q.onsuccess = function () { r(q.result); }; }); db.close();
    var M2 = new Map(); D.forEach(function (d) { d.forEach(function (e) { M2.set(e[0], e); }); });
    var ev = Array.from(M2.values()).filter(function (e) { return e[2] !== "canceled" && e[2] !== "postponed"; }).map(function (e) {
      return { id: e[0], t: e[1], st: e[2], h: e[3], a: e[4], hn: "" + e[3], an: "" + e[4], w: e[5], hc: e[6], ac: e[7] };
    }).sort(function (x, y) { return x.t - y.t || x.id - y.id; });
    var r = dagtest(ev, o.k, iso(o.fra), o.n);
    var vis = r.miss.concat(r.falsk).slice(0, 6).map(function (id) {
      var e = ev.find(function (x) { return x.id === parseInt(id); }), S = {}, L = ev.filter(function (g) { return Math.abs(g.t - e.t) < 14000; });
      L.forEach(function (g) { if ([g.h, g.a].some(function (p) { return p === e.h || p === e.a; })) S[g.h] = S[g.a] = 1; });
      return id + (r.miss.indexOf(id) >= 0 ? " MANGLER " : " FALSK ") + L.filter(function (g) { return S[g.h] || S[g.a]; }).map(function (g) {
        return (g.id === e.id ? "*" : "") + new Date(g.t * 1e3).toISOString().slice(11, 16) + " " + g.h % 1e4 + "-" + g.a % 1e4 + " " + g.hc + ":" + g.ac; }).join(", ");
    });
    postMessage({ o: o, dage: r.dage, facit: r.facit, tp: r.tp, miss: r.miss.length, falsk: r.falsk.length, pick: r.pick, vis: vis });
  } catch (e) { postMessage({ fejl: String(e.stack || e) }); }
};
