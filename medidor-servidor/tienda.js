  // ---- Contador propio de AURA (Cloudflare). Sin nombre, teléfono ni correo.
  var MED = "https://aurita-medidor.bodydear633.workers.dev/v";
  function mio() {
    if (navigator.webdriver || navigator.globalPrivacyControl || PANEL) return null;
    var S = null, now = Date.now(), nueva = false;
    try { S = JSON.parse(sessionStorage.getItem("aura_vis")); } catch (e) {}
    var o = {}; for (var k in utm) o[k] = utm[k];
    if (!S || now - S.u > 18e5) {
      var r = ""; try { r = document.referrer && new URL(document.referrer).hostname; } catch (e) {} if (/auramarketve\.com$/.test(r)) r = "";
      S = { v: uid(), o: { s: o.utm_source, m: o.utm_medium, c: o.utm_campaign, t: o.utm_content, l: o.utm_term, f: o.fbclid ? 1 : 0, r: r, e: location.pathname } }; nueva = true;
    }
    var Q = [], sec = {}, t = 0, baja = 0, vivo = now, ruta = null;
    function guarda() { S.u = Date.now(); try { sessionStorage.setItem("aura_vis", JSON.stringify(S)); } catch (e) {} }
    function pon(tipo, que, n) { if (Q.length < 60) Q.push([tipo, String(que || "").replace(/\s+/g, " ").trim().slice(0, 90), n]); }
    function manda() {
      if (!Q.length && !t) return;
      var p = null; if (LS.get("aura_cookies_ok")) { p = LS.get("aura_vid"); if (!p) LS.set("aura_vid", p = uid()); }
      var b = JSON.stringify({ v: S.v, p: p, o: S.o, w: innerWidth < 760 ? 1 : 0, i: EQUIPO ? 1 : 0, t: t, b: baja, s: sec, e: Q });
      Q = []; sec = {}; t = 0; guarda();
      try { if (navigator.sendBeacon && navigator.sendBeacon(MED, b)) return; } catch (e) {}
      try { fetch(MED, { method: "POST", mode: "no-cors", keepalive: true, body: b }); } catch (e) {}
    }
    function seccion() {
      var y = innerHeight / 2, l = document.querySelectorAll("#aura-nf #anf-app > *, #aura-nf #anf-app section");
      for (var i = l.length - 1; i >= 0; i--) {
        var c = l[i].getBoundingClientRect(); if (c.top > y || c.bottom < y || c.height < 40) continue;
        if (/\bhero\b/.test(l[i].className)) return "Banner de marcas";
        var h = l[i].querySelector("h1,h2,h3"); if (h && txt(h)) return txt(h).slice(0, 60);
      }
      return "";
    }
    ["pointerdown", "scroll", "keydown", "touchstart"].forEach(function (n) { addEventListener(n, function () { vivo = Date.now(); }, { passive: true, capture: true }); });
    // Cada segundo mirando la página cuenta para la sección que está en el centro. Quieto más de 30 s ya no cuenta.
    setInterval(function () {
      if (location.pathname !== ruta) { ruta = location.pathname; pon("pagina", ruta); if (/cart-page/.test(ruta)) pon("pedido", ""); }
      if (document.visibilityState !== "visible" || Date.now() - vivo > 3e4) return;
      t++; var h = document.documentElement, alto = h.scrollHeight - innerHeight;
      if (alto > 0) baja = Math.max(baja, Math.min(100, Math.round(100 * (window.pageYOffset || 0) / alto)));
      if (ruta === "/") { var s = seccion(); if (s) sec[s] = (sec[s] || 0) + 1; }
      if (t >= 15 || nueva) { nueva = false; manda(); }
    }, 1000);
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a,button"); if (!a || a.closest("#auraCk")) return;
      var f = a.getAttribute("href") || "", id = a.getAttribute("aria-label") || txt(a.querySelector("h2,h3")) || txt(a) || f;
      if (/wa\.me|api\.whatsapp/.test(f)) pon("whatsapp", id); else pon("toca", /^\/(product-page|category)\//.test(f) ? decodeURIComponent(f.split("?")[0]) : id);
      if (/wa\.me|api\.whatsapp/.test(f)) manda();
    }, true);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") manda(); });
    addEventListener("pagehide", manda);
    guarda();
    return function (n, d) {
      if (n === "ViewContent") pon("producto", d.content_name || slug());
      if (n === "AddToCart") pon("carrito", d.content_name);
      if (n === "Search") pon("busca", d.search_string);
      // La cotización que va a los asesores internos la hace la casa, no una clienta.
      if (n === "quote") { pon("cotiza", d.wa === "584145558178" ? "interna" : "", d.value); manda(); }
    };
  }
  var cuenta = null; try { cuenta = mio(); } catch (e) {}
