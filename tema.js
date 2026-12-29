/**
 * Tema crema, con durazno como único acento, para los paneles abiertos dentro del hub.
 *
 * Los paneles de AURA e Italiana traen un diseño negro. Aquí no se tocan: cuando el hub abre uno,
 * Ceniza.vestir(ventana) convierte sus estilos a una escala de cremas, junta los filtros en desplegables y después revisa el contraste
 * de lo que se va pintando, para que ningún texto quede claro sobre claro u oscuro sobre oscuro.
 */
window.Ceniza = (function () {
  'use strict';
  var PAGINA = '#efe7da', TINTA = '#1c1a18', SUAVE = '#57514a', TARJETA = '#fffdf9', DURAZNO = '#d98f68', N = '28,26,24';
  var VARS = {
    '--bg': PAGINA, '--ink': TINTA, '--soft': SUAVE, '--sup': TINTA, '--card': TARJETA, '--card2': TARJETA,
    '--line': 'rgba(' + N + ',.16)', '--sky': '#3a342d',
    '--sxc': TARJETA, '--sxl': 'rgba(' + N + ',.14)', '--sxm': SUAVE,
    '--sh': 'none',
    '--anf-s1': 'none', '--anf-s2': '0 12px 30px rgba(' + N + ',.12)'
  };
  var FLECHA = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' fill=\'none\' stroke=\'%231c1a18\' stroke-width=\'2\' stroke-linecap=\'round\' stroke-linejoin=\'round\' viewBox=\'0 0 24 24\'%3E%3Cpath d=\'m6 9 6 6 6-6\'/%3E%3C/svg%3E")';
  var BLOQUE = 'display:flex!important;flex-direction:column;justify-content:space-between;gap:14px;min-width:0;min-height:148px;margin:0!important;padding:16px 18px!important;border:0!important;border-radius:20px!important;box-shadow:none!important;text-align:left!important';

  // Logística: arriba las cifras, a la izquierda la lista y a la derecha el pedido abierto.
  var LOGISTICA =
    '#logistica:not(.oculto){display:flex!important;flex-wrap:wrap;align-items:flex-start;gap:0 10px}' +
    '#logistica>*{flex:1 0 100%;min-width:0;max-width:none!important}#logistica>select.cz-sel{flex:0 1 auto}' +
    '#logistica .lggb{display:none!important}html[data-persona=thomas] #logistica .lggb{display:flex!important;border:0!important;border-radius:20px!important;background:#fffdf9!important}' +
    '#logistica>.lgsub{margin:0 4px 12px!important;font-size:13px;opacity:1!important;color:' + SUAVE + '}' +
    '#logistica>.lgk{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:10px!important;margin:0 0 12px!important}' +
    '#logistica>.lgk button{box-sizing:border-box;' + BLOQUE + ';min-height:112px!important;flex-direction:column-reverse;background:#fffdf9!important;cursor:pointer}' +
    '#logistica>.lgk button:nth-child(1){background:#f3cdb4!important}#logistica>.lgk button:nth-child(2){background:#e6dac5!important}#logistica>.lgk button:nth-child(3){background:#f8f1e4!important}#logistica>.lgk button:last-child{background:' + TINTA + '!important}' +
    '#logistica>.lgk button:nth-child(n+4):not(:last-child):not(.roj){display:none!important}' +
    '#logistica>.lgk :is(b,small){margin:0!important;color:' + TINTA + '!important;opacity:1!important}#logistica>.lgk button:last-child :is(b,small){color:#fff!important}' +
    '#logistica>.lgk b{font-size:32px!important;font-weight:600!important;letter-spacing:-.04em;line-height:1}#logistica>.lgk small{font-size:14px!important;font-weight:600}' +
    '#logistica>.lgk button.on{outline:2px solid ' + TINTA + ';outline-offset:-2px}' +
    '#logistica>:is(div,details).lgc{margin:0 0 12px!important;padding:18px!important;border:0!important;border-radius:20px!important;background:#fffdf9!important}' +
    '#logistica>input.cz-busca{flex:1 1 160px;width:auto!important;margin:0 0 12px!important;padding:0 16px;color:' + TINTA + ';font-family:Montserrat,system-ui,sans-serif}' +
    '#logistica article.lgc{margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:#fffdf9!important}' +
    '#logistica article.lgc.cz-uno{border-radius:20px 20px 0 0!important;padding-top:8px!important}#logistica article.lgc.cz-fin{border-radius:0 0 20px 20px!important;padding-bottom:8px!important}#logistica article.lgc.cz-uno.cz-fin{border-radius:20px!important}' +
    '#logistica article.lgc[hidden]{display:none!important}' +
    '#logistica article .lgh{align-items:flex-start;gap:12px;margin:0 8px;padding:11px 12px;border-radius:14px}#logistica article .lgh:hover{background:#f8f3ea}#logistica article.cz-sale .lgh{background:#f0e8da}' +
    '#logistica .cz-ped{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}' +
    '#logistica .cz-ped>.cz-cli{order:-1;margin:0;opacity:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:600;color:' + TINTA + '}' +
    '#logistica .cz-ped>b{font-size:13px!important;font-weight:400!important;color:' + SUAVE + '}' +
    '#logistica .cz-ped>b[data-edad]::after{content:" · hace " attr(data-edad)}#logistica .cz-ped>b[data-viejo]::after{font-weight:600;color:#9c4a26}' +
    '#logistica .cz-ped>:is(.lgch,small:not(.cz-cli)){display:none!important}' +
    '#logistica .lgm{flex:none;font-size:14px!important;font-weight:600!important;font-variant-numeric:tabular-nums;text-align:right}' +
    '#logistica .lgm[data-estado]::after{content:attr(data-estado);display:block;margin-top:3px;padding:2px 9px;border-radius:99px;background:#f0e8da;color:#3a342d;font-size:12px;font-weight:600;letter-spacing:0}#logistica .lgm[data-fuerte]::after{background:#f3cdb4;color:' + TINTA + '}#logistica .cz-sale .lgm::after{background:#fffdf9}' +
    // El pedido abierto
    '#logistica article .lgd{margin:0!important;padding:18px!important;border:0!important}' +
    '.cz-det{margin-bottom:16px;font-size:14px}.cz-det header{display:flex;justify-content:space-between;gap:16px;font-size:22px;font-weight:700;letter-spacing:-.03em;line-height:1.2}.cz-det header span:last-child{flex:none;white-space:nowrap}.cz-det p{margin:0 0 2px;color:' + SUAVE + '}' +
    '.cz-det ol{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:18px 0 0;padding:0;list-style:none;font-size:13px;color:' + SUAVE + '}.cz-det li{margin:0;padding-top:9px;border-top:5px solid #f0e8da}.cz-det li.ya{border-color:' + DURAZNO + '}.cz-det li.aqui{border-color:' + TINTA + ';color:' + TINTA + ';font-weight:700}' +
    '.cz-det dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;margin:18px 0 0}.cz-det dt{font-size:13px;color:' + SUAVE + '}.cz-det dd{margin:1px 0 0;font-weight:600}' +
    '#logistica :is(.lgpaso,.lgobs){border:0!important;border-radius:14px!important;background:#f8f1e4!important}' +
    '#logistica .lgbtn{border:1.5px solid #9a8d7c!important;border-radius:12px!important;background:#fffdf9!important;color:' + TINTA + '!important}#logistica .lgbtn.pri{border-color:' + TINTA + '!important;background:' + TINTA + '!important;color:#fff!important}' +
    '.cz-vacio{display:none}' +
    '@media(min-width:900px){html[data-lista] #logistica>article.lgc{flex:0 0 calc(42% - 5px);margin-right:50%!important}' +
    'html[data-lista] #logistica>article .lgd,html[data-lista] .cz-vacio{position:fixed;z-index:2;top:var(--cz-y,200px);right:14px;bottom:14px;left:calc(14px + (100% - 28px)*.42 + 5px);box-sizing:border-box;overflow:auto;scrollbar-width:thin;margin:0!important;padding:22px 24px!important;border-radius:20px!important;background:#fffdf9}' +
    'html[data-lista=solo] .cz-vacio{display:grid;place-items:center;color:' + SUAVE + ';font-size:14px}}' +
    '@media(max-width:640px){#logistica>.lgk{grid-template-columns:1fr 1fr!important}.cz-det header{font-size:19px}.cz-det ol{gap:6px;font-size:11px}}';

  // Resumen: bloques en rejilla. Lo que no se ve de entrada sale con «Ver más».
  var RESUMEN =
    '#home .sx-home{display:grid!important;grid-template-columns:repeat(24,minmax(0,1fr))!important;gap:12px!important;max-width:none!important;margin:0!important}' +
    '#home :is(.sx-top,.sx-rail,#sxvivo,.sx-vivo,.sx-vg){display:contents!important}' +
    '#home :is(.sx-top,.sx-rail,#sxvivo,.sx-vivo,.sx-vg)>*,#home .sx-home>*{grid-column:1/-1;margin:0!important;max-width:none!important}' +
    '#home :is(.sx-vh,label.sx-q,#sxst,#sxme,#hola,#mods,#havisos,.hhero .acc){display:none!important}' +
    '#home .sx-hola{order:90;padding:0 6px!important}#home #hsub{margin:0!important}' +
    '#home .sx-vk{' + BLOQUE + ';grid-column:span 5!important;order:1;background:#fffdf9!important}' +
    '#home .sx-vk:nth-child(1){background:#f3cdb4!important}#home .sx-vk:nth-child(2){grid-column:span 4!important;background:#e6dac5!important}#home .sx-vk:nth-child(3){background:#f8f1e4!important}' +
    '#home .sx-vk:nth-child(4){order:3;background:' + TINTA + '!important}#home .sx-vk:nth-child(n+5){order:20;grid-column:span 8!important;min-height:112px}' +
    '#home .sx-vk :is(small,b,em){margin:0!important;color:' + TINTA + '!important;font-style:normal!important}#home .sx-vk:nth-child(4) :is(small,b,em){color:#fff!important}' +
    '#home .sx-vk small{font-size:14px!important;font-weight:600!important}#home .sx-vk em{font-size:13px!important}' +
    '#home .sx-vk b{font-size:clamp(22px,2.35vw,34px)!important;font-weight:600!important;letter-spacing:-.04em;line-height:1.05;white-space:nowrap}' +
    '#home .hhero{' + BLOQUE + ';order:2;grid-column:span 5!important;align-items:center;gap:8px;padding:14px 16px!important;text-align:center!important}' +
    '#home .hhero .sx-k{margin:0!important;font-size:14px!important;font-weight:600!important;letter-spacing:0!important;text-transform:none!important;color:' + TINTA + '!important}' +
    '#home .hhero>div:has(#hfrase){order:3}#home #hfrase{margin:0!important;font-size:12.5px!important;line-height:1.4!important;color:' + SUAVE + '!important}#home #hfrase b{color:' + TINTA + '!important}' +
    '#home #hanillo{width:92px!important;height:92px!important;margin:0!important}#home #hanillo svg{width:100%!important;height:100%!important}#home #hanillo b{font-size:19px!important}#home #hanillo small{display:none!important}' +
    '#home #sxrank{order:5;grid-column:span 15!important;padding:20px!important}#home #sxmini{order:6;grid-column:span 9!important;padding:20px!important}' +
    '#home .sx-card h4{margin:0 0 8px!important}' +
    '#home .sx-rk{display:grid!important;grid-template-columns:18px 36px minmax(70px,1fr) minmax(0,2fr) auto 50px;gap:12px!important;align-items:center;margin:0!important;padding:9px 0!important;border:0!important;border-top:1px solid #ece4d7!important}#home h4+.sx-rk{border-top:0!important}' +
    '#home .sx-rk .sx-av{width:36px!important;height:36px!important;background:#f0e8da!important;color:' + TINTA + '!important}#home .sx-rk .n{color:' + SUAVE + '!important;font-size:13px!important}' +
    '#home .sx-rk em{font-style:normal;font-weight:600!important;font-variant-numeric:tabular-nums;color:' + TINTA + '!important}' +
    '#home .sx-rk .cz-riel{height:7px;border-radius:7px;background:linear-gradient(' + DURAZNO + ',' + DURAZNO + ') 0/var(--p) 100% no-repeat #ece4d7}#home .sx-rk .cz-pct{padding:3px 0;border-radius:8px;background:#f6f0e6;font-size:12px;font-weight:700;text-align:center}' +
    '#home .sx-mini a{padding:13px 0!important;border:0!important;border-top:1px solid #ece4d7!important}#home .sx-mini h4+a{border-top:0!important}#home .sx-mini a>.cz-dib{display:none!important}#home .sx-mini b{color:' + TINTA + '!important}' +
    '#home #gbcob{order:7;grid-column:span 15!important;padding:20px!important}#home #gbcob h3{margin:0!important}#home .gbr{border-color:#ece4d7!important}' +
    '#home :is(.gbw,.sx-wa){background:' + TINTA + '!important;color:#fff!important}#home :is(.gbm,.sx-amt){color:' + TINTA + '!important}' +
    '#home #cz-cobrar{' + BLOQUE + ';order:8;grid-column:span 9!important;padding:20px!important;background:' + TINTA + '!important;color:#fff;font:400 13px Montserrat,system-ui,sans-serif;cursor:pointer;text-decoration:none}#cz-cobrar strong{font-size:16px}#cz-cobrar b{display:block;margin-bottom:6px;font-size:clamp(28px,3vw,40px);font-weight:600;letter-spacing:-.04em;line-height:1}' +
    '#cz-cobrar i{display:block;height:7px;margin-bottom:9px;border-radius:7px;background:linear-gradient(#f3cdb4,#f3cdb4) 0/var(--p) 100% no-repeat #6b6054}#cz-cobrar .dos{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px}' +
    'html:not([data-completo]) #home :is(#gbhome,#gbuso,#vcomo,.sx-vk:nth-child(n+5)),html:not([data-completo]):not([data-busca]) #home .sx-feed{display:none!important}' +
    'html[data-busca] #home .sx-home>:not(.sx-feed,.sx-top,.sx-rail),html[data-busca] #home :is(.sx-top,.sx-rail)>*,html[data-busca] #home :is(.sx-vk,.sx-hola,#cz-cobrar,#ceniza-mas){display:none!important}' +
    '#home :is(#gbhome,#vcomo){order:19}#home #gbuso{order:21;padding:20px!important}#home .sx-feed{order:30}#home .sx-feed .sx-card{margin:0 0 10px!important}' +
    '#home #ceniza-mas{order:40;justify-self:center;min-height:44px;padding:0 22px;border:0;border-radius:14px;background:#fffdf9;color:' + TINTA + ';font:600 14px Montserrat,system-ui,sans-serif;cursor:pointer}#ceniza-mas:hover{background:#f8f1e4}' +
    '@media(max-width:1000px){#home .sx-vk:nth-child(n){grid-column:span 8!important}#home :is(.hhero,.sx-vk:nth-child(4)){grid-column:span 12!important}#home :is(#sxrank,#sxmini,#gbcob,#cz-cobrar){grid-column:1/-1!important}}' +
    '@media(max-width:640px){#home .sx-home{gap:10px!important}#home .sx-vk:nth-child(n){grid-column:span 12!important;min-height:120px}#home :is(.hhero,.sx-vk:nth-child(1),.sx-vk:nth-child(4),.sx-vk:nth-child(n+5)){grid-column:1/-1!important}#home .sx-vk b{font-size:27px!important}#home .sx-rk{grid-template-columns:34px minmax(0,1fr) auto 48px}#home .sx-rk :is(.n,.cz-riel){display:none!important}}';

  // Auditoría del 29-dic-2026: cosas que no se leían, botones desparejos y listas demasiado largas.
  var AJUSTES =
    // Los nombres y montos de los gráficos seguían en blanco, del diseño negro.
    'section.band:not(#gangabeast) .in svg text{fill:' + TINTA + '!important;font-size:12px}' +
    // El ícono de «Ver factura» salía aplastado.
    '.sx-act svg{flex:none!important;width:18px!important;height:18px!important}' +
    // Poco inventario llama la atención; lo que sobra, no.
    'section.band .ib.poco{background:#f3cdb4!important;color:' + TINTA + '!important}section.band .ib.si{background:#f0e8da!important;color:' + TINTA + '!important}' +
    '#biblio a.p{border:0!important;border-radius:14px!important;background:' + TINTA + '!important;color:#fff!important}' +
    // Los avisos se atienden tocándolos: quitarlos es lo segundo.
    '#home .hm .hm-ok{width:auto!important;min-height:44px;padding:0 18px!important;border:1.5px solid #9a8d7c!important;border-radius:12px!important;background:none!important;color:' + TINTA + '!important}' +
    // «A favor» de Italiana es larguísima: salen 15 y un botón para el resto. Al buscar se ven todas.
    '#sflist:not(.cz-todas) .sx-card:nth-of-type(n+16){display:none!important}#sflist .sx-mut{display:none!important}#sflist .sx-sff>p{text-transform:none!important;letter-spacing:0!important;font-weight:400!important;font-size:13px!important}' +
    '#cz-mas{flex:0 0 auto!important;min-height:46px;margin:12px 0 0;padding:0 20px;border:0;border-radius:14px;background:' + TINTA + ';color:#fff;font:600 14px Montserrat,system-ui,sans-serif;cursor:pointer}' +
    // Facturas suma los últimos 6 meses; Cartera, toda la deuda. Sin decirlo parecían dos cifras en pelea.
    '#fxkp>div:nth-child(2) span::after{content:", de los últimos 6 meses"}#ckp>div:first-child span::after{content:", con las deudas más viejas"}' +
    // Cuanto más vieja la deuda, más oscura. Lo que no tiene fecha, aparte.
    '#cedad i:nth-child(1){background:#f3cdb4!important}#cedad i:nth-child(2){background:#d98f68!important}#cedad i:nth-child(3){background:#9c5a38!important}#cedad i:nth-child(4){background:' + TINTA + '!important}#cedad i:nth-child(5){background:#cfc4b2!important}' +
    '#cley span:nth-child(1){--c:#f3cdb4!important}#cley span:nth-child(2){--c:#d98f68!important}#cley span:nth-child(3){--c:#9c5a38!important}#cley span:nth-child(4){--c:' + TINTA + '!important}#cley span:nth-child(5){--c:#cfc4b2!important}' +
    '.cz-guion section{padding:12px 0;border-top:1px solid #ece4d7}.cz-guion p{margin:0 0 6px;line-height:1.5}.cz-guion .cuando{font-weight:700}.cz-guion small{display:block;font-size:12.5px;color:' + SUAVE + '}#biblio .hb-t>pre[hidden]{display:none!important}' +
    '#biblio .hb-t{border:0!important;border-radius:20px!important;background:#fffdf9!important}#biblio [data-hbg]{border:0!important;border-radius:14px!important;background:' + TINTA + '!important;color:#fff!important}' +
    '#ichips button{min-height:44px;border:0!important;border-radius:14px!important;background:#fffdf9!important;color:' + TINTA + '!important}#ichips button[aria-pressed=true]{background:' + TINTA + '!important;color:#fff!important}#iq{border:0!important;border-radius:14px!important;background:#fffdf9!important}' +
    '#inventario .hx-foto{border:0!important;border-radius:14px!important;background:#f0e8da!important}' +
    '#fxlist .sx-act{gap:4px 14px!important}#fxlist .sx-act>*{white-space:nowrap}' +
    // La gráfica de «Analizar la cartera» usa los mismos colores por antigüedad que la barra de arriba; en grises no se distinguían.
    '.gbAg [fill="#1b64be"]{fill:#f3cdb4}.gbAg [fill="#338ced"]{fill:#d98f68}.gbAg [fill="#6aabf1"]{fill:#9c5a38}.gbAg [fill="#6b6b72"]{fill:#cfc4b2}'+'.gbAg [fill="#b6d5f8"]{fill:' + TINTA + '}' +
    '.gbLg [data-tramo="0"]{background:#f3cdb4!important}.gbLg [data-tramo="1"]{background:#d98f68!important}.gbLg [data-tramo="2"]{background:#9c5a38!important}.gbLg [data-tramo="3"]{background:#1c1a18!important}.gbLg [data-tramo="4"]{background:#cfc4b2!important}' +
    // Su tabla se deslizaba mal en el celular: los títulos salían apilados.
    '#cartera .gbAt{overflow-x:auto!important}#cartera .gbAt table{display:table!important;width:max-content!important;min-width:100%!important}#cartera .gbAt tbody{display:table-row-group!important}#cartera .gbAt tr{display:table-row!important}#cartera .gbAt :is(th,td){display:table-cell!important;width:auto!important;padding:10px 0 10px 18px!important;white-space:nowrap!important;text-align:right!important;border:0!important;border-bottom:1px solid #ece4d7!important}#cartera .gbAt :is(th,td)::before{content:none!important}#cartera .gbAt :is(th,td):first-child{position:sticky;left:0;padding-left:0!important;background:#fffdf9!important;text-align:left!important}' +
    // Avisos del día: tarjeta lisa y una flecha que dice que se tocan.
    '#home .hm{border:0!important;border-radius:20px!important;background:#fffdf9!important}#home .hm .ha-i{align-items:center!important;border:0!important;border-radius:14px!important;background:#f7f0e4!important}#home .hm .ha-i>div{flex:1}#home .hm .ha-i::after{content:"→";flex:none;margin-left:12px;font-size:18px;font-weight:600}' +
    // Dos productos con el mismo nombre se distinguen por su código.
    '#catalogo [data-cod]::after{content:" · Cód. " attr(data-cod)}' +
    // Las barras de avance, del mismo durazno que el resto y sin degradado.
    '#mimes .barra i,.mc-bar>i{background:'+DURAZNO+'!important}.gb-ba{background:#ece4d7!important}.gb-ba>i{background:#d98f68!important}' +
    '@media(max-width:760px){' +
    // En el teléfono el menú de abajo solo dice el grupo («Ventas»): el título de la sección se ve.
    ':is(#facturas,#fichas,#catalogo,#tareas,#saldos,#cartera,#biblio,#escrutinio,#mimes,#coach)>.in>h2{position:static!important;width:auto!important;height:auto!important;margin:4px 4px 12px!important;overflow:visible!important;clip-path:none;white-space:normal;font-size:22px!important}' +
    // Las cifras en dos columnas, para que la lista se vea sin bajar.
    ':is(.sx-kp,.kp):not(:empty){grid-template-columns:1fr 1fr!important;gap:8px!important}:is(.sx-kp,.kp)>div{min-height:84px;gap:8px;padding:12px 14px!important}:is(.sx-kp,.kp)>div:first-child:nth-last-child(odd){grid-column:1/-1}' +
    // El buscador general no existía en el teléfono.
    '#home#home label.sx-q{display:flex!important;order:0;margin:0!important}' +
    // Cuatro acciones no caben en una fila: dos y dos.
    '#fxlist .sx-act{display:grid!important;grid-template-columns:1fr 1fr!important;gap:4px 8px!important}#fxlist .sx-act>*{justify-content:flex-start!important;min-width:0;min-height:44px;margin:0!important;white-space:nowrap}' +
    '#inventario .hx-foto{width:100%;font-size:14px!important}}' +
    '#submenu .mod .n{font-family:Montserrat,system-ui,sans-serif!important;font-style:normal!important;font-weight:600!important}';

  var BASE =
    'html{color-scheme:light;background:' + PAGINA + '!important;scrollbar-width:thin;scrollbar-color:#a3978a transparent}' +
    'body{background:' + PAGINA + '!important}' +
    // La navegación, los avisos y la salida están en el botón único del hub.
    '#sxnav,body.sx .mbar,footer.band{display:none!important}' +
    '#hxfab{display:block!important;position:fixed!important;left:-300px!important;top:0!important;right:auto!important;bottom:auto!important;width:66px!important;height:66px!important;transform:none!important;opacity:0!important;pointer-events:none!important}' +
    'body.sx{padding:0!important}' +
    'section.band{padding:2px 14px 48px!important}section.band>.in{max-width:none!important;width:auto!important}' +
    'section.band:not(#gangabeast) :not(.gbAg)>svg,.cz-dib{filter:grayscale(1)}' +
    // Los anillos de la meta, en durazno.
    'svg:has(>:is(#hring,#mring)){filter:none!important}svg>:is(#hring,#mring){stroke:' + DURAZNO + '!important}svg>.f:has(~:is(#hring,#mring)){stroke:#ece4d7!important}' +
    // Una sola letra y títulos tranquilos.
    ':is(h1,h2,h3,h4,.hola){font-family:Montserrat,system-ui,sans-serif!important;font-style:normal!important;letter-spacing:-.02em}' +
    'section.band:not(#gangabeast) h2{margin:8px 0 14px!important;font-size:24px!important;font-weight:700!important;line-height:1.2!important}' +
    'section.band:not(#gangabeast) :is(h3,h4){font-size:16px!important;font-weight:700!important}' +
    'section.band .sub{max-width:none!important;margin:0 4px 14px!important;font-size:13px!important}.cz-callado{display:none!important}' +
    // El menú del hub ya dice en qué sección estás: el título queda solo para lectores de pantalla.
    ':is(#logistica>h2,#facturas>.in>h2,#fichas>.in>h2,#catalogo>.in>h2,#tareas>.in>h2,#saldos>.in>h2,#cartera>.in>h2,#biblio>.in>h2,#escrutinio>.in>h2,#mimes>.in>h2,#coach>.in>h2){position:absolute!important;width:1px!important;height:1px!important;min-width:0!important;margin:0!important;overflow:hidden!important;clip-path:inset(50%);white-space:nowrap}' +
    // Filtros: desplegables al lado del buscador.
    '.cz-fila{display:none!important}' +
    'select.cz-sel.cz-sel.cz-sel{width:auto!important;max-width:100%;min-height:46px;margin:0 0 12px!important;padding:0 38px 0 16px!important;border:0!important;border-radius:14px!important;appearance:none;background:#fffdf9 ' + FLECHA + ' no-repeat right 14px center!important;color:' + TINTA + ';font:600 14px Montserrat,system-ui,sans-serif;cursor:pointer}' +
    ':is(.cz-sel,.cz-busca):focus-visible{outline:2px solid ' + TINTA + ';outline-offset:2px}' +
    '.in.sx-sec{display:flex!important;flex-wrap:wrap;align-items:flex-start;gap:0 10px}' +
    '.in.sx-sec>*{flex:1 0 100%;min-width:0}.in.sx-sec>select.cz-sel{flex:0 1 auto}' +
    '.in.sx-sec>label.sx-q{flex:1 1 260px;width:auto;margin:0 0 12px!important}' +
    'label.sx-q input,.cz-busca{min-height:46px!important;border:0!important;border-radius:14px!important;background-color:#fffdf9!important;box-shadow:none!important;font-size:15px!important}' +
    // Cifras: los bloques crema, el durazno y el negro.
    ':is(.sx-kp,.kp):not(:empty){display:grid!important;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))!important;gap:10px!important;margin:0 0 14px!important}' +
    ':is(.sx-kp,.kp)>div{display:flex!important;flex-direction:column-reverse;justify-content:space-between;gap:16px;min-width:0;min-height:112px;padding:16px 18px!important;border:0!important;border-radius:20px!important;box-shadow:none!important;background:#e6dac5!important}' +
    ':is(.sx-kp,.kp)>div:nth-child(3n+1){background:#f3cdb4!important}:is(.sx-kp,.kp)>div:nth-child(3n+2){background:#f8f1e4!important}' +
    ':is(.sx-kp,.kp)>div:last-child{background:' + TINTA + '!important}' +
    ':is(.sx-kp,.kp) b{font-size:clamp(22px,2.2vw,30px)!important;font-weight:600!important;letter-spacing:-.03em;line-height:1.1}:is(.sx-kp,.kp) span{margin:0!important;font-size:13px!important;font-weight:500}' +
    ':is(.sx-kp,.kp)>div:last-child :is(b,span){color:#fff!important}:is(.sx-kp,.kp)>div:not(:last-child) :is(b,span){color:' + TINTA + '!important}' +
    // Tarjetas planas y redondeadas.
    ':is(.sx-card,.it,.graf,.gbA,.ev-f,.tk-f,.panelb,.hhero,.mc,.gbVc,#gbcob,#gbuso,#clist>.cl){border:0!important;border-radius:20px!important;box-shadow:none!important;background:#fffdf9!important}' +
    '.sx-sec .sx-card{margin:0!important;border-radius:0!important;border-bottom:1px solid #ece4d7!important}' +
    '.sx-sec>div:has(>.sx-card){border-radius:20px;overflow:hidden;background:#fffdf9}.sx-sec .sx-card:last-child{border-bottom:0!important}' +
    '.sx-sec .sx-dia{position:static!important;margin:0!important;padding:14px 18px 6px!important;background:#f8f3ea!important}' +
    ':is(#ilist,#hclist){border-radius:20px;overflow:hidden;background:#fffdf9}:is(#ilist,#hclist)>*{margin:0!important;border:0!important;border-radius:0!important;border-bottom:1px solid #ece4d7!important;background:#fffdf9!important}' +
    // En pantallas anchas cada renglón de una lista cabe en una fila.
    '@media(min-width:900px){:is(#fxlist,#hflist)>.sx-card{display:grid!important;grid-template-columns:minmax(0,5fr) minmax(0,5fr) auto;align-items:center;gap:4px 18px;padding:12px 18px!important}:is(#fxlist,#hflist)>.sx-card>*{margin:0!important;padding:0!important;border:0!important;min-width:0}:is(#fxlist,#hflist)>.sx-card>:nth-child(n+4){grid-column:1/-1}}' +
    '.sx-av{background:#f0e8da!important;color:' + TINTA + '!important}.sx-sec .sx-amt,#sflist .sx-amt{font-size:18px!important;background:none!important;color:' + TINTA + '!important;-webkit-text-fill-color:' + TINTA + '!important}' +
    '#sflist .sx-card{padding:16px 18px!important}.gbVc{padding:10px 16px!important}section.band :is(input,select){accent-color:' + TINTA + '}' +
    'section.band:not(#gangabeast) .gbtn{border:0!important;border-radius:14px!important;background:'+TINTA+'!important;color:#fff!important}' +
    '#gxcv,#gbhome canvas{filter:grayscale(1)}#mimes .duo{border:0!important;border-radius:20px!important;background:#fffdf9!important}#home>.in{padding-top:0!important}' +
    LOGISTICA + RESUMEN + AJUSTES;
  var COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
  var DIBUJITOS = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;
  var DIBUJITOS_G = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)[\p{Emoji_Modifier}\u200D\uFE0F]*/gu;
  var FOTO = /url\((?!\s*["']?data:image\/svg)/i;
  var CAPA_NEGRA = /--bg:\s*#0a0a0b/i;

  // ---------- color ----------
  function leer(c) {
    if (c[0] === '#') {
      c = c.slice(1);
      if (c.length < 5) c = c.replace(/./g, '$&$&');
      return [0, 2, 4].map(function (i) { return parseInt(c.substr(i, 2), 16); })
        .concat(c.length > 6 ? parseInt(c.substr(6, 2), 16) / 255 : 1);
    }
    var m = (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
    return [m[0], m[1], m[2], m[3] === undefined ? 1 : m[3]];
  }
  function info(c) {
    var v = leer(c), a = Math.max(v[0], v[1], v[2]), b = Math.min(v[0], v[1], v[2]);
    return { v: v, al: v[3], l: (a + b) / 510, tono: a - b, neutro: a - b <= 16 };
  }
  // Todo color pasa a su tono crema equivalente, igual de claro u oscuro. Uno que ya es crema se queda como está.
  function calido(g) { return [g, Math.round(g * 0.965), Math.round(g * 0.905)]; }
  function gris(c) {
    var i = info(c);
    if (i.tono <= 6) return c;
    if (calido(i.v[0]).every(function (x, n) { return Math.abs(x - i.v[n]) <= 2; })) return c;
    var g = Math.min(255, Math.round((0.299 * i.v[0] + 0.587 * i.v[1] + 0.114 * i.v[2]) / 0.969));
    return 'rgba(' + calido(g).join() + ',' + i.al + ')';
  }
  function colores(x) { return (x || '').match(COLOR) || []; }

  // ---------- reglas de estilo ----------
  function fondo(c) {
    var i = info(c);
    if (!i.neutro) return gris(c);
    if (i.l > 0.8) {
      if (i.al < 0.45) return 'rgba(255,255,255,' + Math.min(0.92, 0.5 + i.al * 2.2).toFixed(2) + ')';
      return i.al > 0.9 ? TINTA : c;
    }
    if (i.l < 0.3) {
      if (i.al < 0.6) return c;
      return i.al < 1 ? 'rgba(255,255,255,' + Math.max(0.92, i.al) + ')' : TARJETA;
    }
    return i.al > 0.9 && i.l < 0.5 ? '#ece4d7' : c;
  }
  function texto(c) {
    var i = info(c);
    if (i.al < 0.2) return c;
    // Los grises azulados o rosados muy claros del diseño negro también cuentan como gris.
    if (i.neutro || (i.l > 0.7 && i.tono <= 45)) return i.l > 0.8 ? TINTA : i.l > 0.35 ? SUAVE : c;
    return i.l > 0.3 ? TINTA : gris(c);
  }
  function linea(c) {
    var i = info(c);
    if (!i.neutro) return gris(c);
    if (i.l <= 0.8) return c;
    return i.al > 0.9 ? TINTA : 'rgba(' + N + ',' + Math.min(0.5, i.al * 1.3 + 0.05).toFixed(2) + ')';
  }
  function sombra(c) {
    var i = info(c);
    return i.neutro && i.l < 0.2 ? 'rgba(' + N + ',' + (i.al * 0.35).toFixed(2) + ')' : gris(c);
  }

  // Degradado que se funde con la página (las barras que quedan fijas al bajar).
  var velo = /^linear-gradient\((?!.*radial).*(transparent|,\s*0\))/i;

  function regla(r) {
    if (r.cssRules && r.cssRules.length) Array.prototype.forEach.call(r.cssRules, regla);
    if (!r.style || !r.selectorText) return;
    var s = r.style, bg = colores(s.getPropertyValue('background') || s.getPropertyValue('background-image') || s.getPropertyValue('background-color')).map(info);
    // Un fondo con color propio (el morado de GangaBeast, un botón verde) pasa a gris y conserva su texto.
    var propio = bg.some(function (i) { return !i.neutro && i.al > 0.55; });
    var blanco = !propio && bg.some(function (i) { return i.neutro && i.l > 0.8 && i.al > 0.9; });
    Array.prototype.slice.call(s).forEach(function (p) {
      var x = s.getPropertyValue(p), pr = s.getPropertyPriority(p), f, n;
      if (!x) return;
      if (p === 'color-scheme') { if (/dark/.test(x)) s.setProperty(p, 'light', pr); return; }
      if (p.slice(0, 2) === '--') { n = VARS[p] || x.replace(COLOR, gris); if (n !== x) s.setProperty(p, n, pr); return; }
      if (!colores(x).length) return;
      if (/^background/.test(p)) { f = propio ? gris : velo.test(x) ? function (c) { var i = info(c); return i.neutro && i.l < 0.3 && i.al > 0.99 ? PAGINA : i.al === 0 ? 'rgba(239,231,218,0)' : fondo(c); } : fondo; }
      else if (/^(color|fill|stroke|caret-color|stop-color|-webkit-text-fill-color)$/.test(p)) {
        f = propio ? gris : p === 'color' && blanco ? function (c) { var i = info(c); return i.neutro && i.l < 0.3 ? '#fff' : texto(c); } : texto;
      } else if (/^(border|outline|column-rule)/.test(p)) f = linea;
      else if (/shadow/.test(p)) f = sombra;
      else return;
      n = x.replace(COLOR, f);
      if (n !== x) s.setProperty(p, n, pr);
    });
  }

  // Los estilos anteriores al diseño negro solo pierden el color.
  function sinColor(r) {
    if (r.cssRules && r.cssRules.length) Array.prototype.forEach.call(r.cssRules, sinColor);
    if (r.style) quitar(r.style);
  }
  function quitar(s) {
    Array.prototype.slice.call(s).forEach(function (p) {
      var x = s.getPropertyValue(p), n = colores(x).length ? x.replace(COLOR, gris) : x;
      if (n !== x) s.setProperty(p, n, s.getPropertyPriority(p));
    });
  }

  function hojas(d) {
    var empezo = d.__cenizaEmpezo;
    Array.prototype.forEach.call(d.styleSheets, function (h) {
      var nodo = h.ownerNode, rr;
      if (!nodo || nodo.__ceniza) return;
      try { rr = Array.prototype.slice.call(h.cssRules); } catch (e) { return; }
      var i = empezo ? 0 : rr.findIndex(function (x) { return CAPA_NEGRA.test(x.cssText); });
      nodo.__ceniza = true;
      rr.slice(0, i < 0 ? rr.length : i).forEach(sinColor);
      if (i < 0) return;
      empezo = d.__cenizaEmpezo = true;
      rr.slice(i).forEach(regla);
    });
  }

  // ---------- contraste de lo ya pintado ----------
  function luz(v) {
    var t = [0, 1, 2].map(function (i) { var c = v[i] / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  }
  function contraste(a, b) { a = luz(a); b = luz(b); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
  function sobre(v, base) { return [0, 1, 2].map(function (i) { return v[i] * v[3] + base[i] * (1 - v[3]); }).concat(1); }

  // Foto puesta como capa detrás del contenido (un <img> o un div con imagen que llena la caja).
  function tieneFoto(w, el) {
    return Array.prototype.some.call(el.children, function (h) {
      var cs = w.getComputedStyle(h);
      if (cs.position !== 'absolute' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      if (!/^(IMG|PICTURE|VIDEO|CANVAS)$/.test(h.tagName) && !FOTO.test(cs.backgroundImage)) return false;
      return h.offsetWidth >= el.clientWidth * 0.85 && h.offsetHeight >= el.clientHeight * 0.85;
    }) || FOTO.test(w.getComputedStyle(el, '::before').backgroundImage);
  }

  // Color real que queda detrás de un elemento; null si es una foto.
  function detras(w, el, memoria) {
    if (!el || el.nodeType !== 1) return leer(PAGINA);
    if (memoria.has(el)) return memoria.get(el);
    var cs = w.getComputedStyle(el), propio = leer(cs.backgroundColor), img = cs.backgroundImage, r;
    if (FOTO.test(img) || (cs.position !== 'static' && tieneFoto(w, el))) r = null;
    else {
      img = img.replace(/url\("[^"]*"\)/g, 'none');
      var pila = img === 'none' ? [] : colores(img).map(leer);
      if (pila.length) {
        var suma = [0, 0, 0, 0];
        pila.forEach(function (v) { suma[0] += v[0] * v[3]; suma[1] += v[1] * v[3]; suma[2] += v[2] * v[3]; suma[3] += v[3]; });
        pila = suma[3] ? [[suma[0] / suma[3], suma[1] / suma[3], suma[2] / suma[3], suma[3] / pila.length]] : [];
      }
      var opaco = propio[3] >= 0.85 || (pila[0] && pila[0][3] >= 0.85);
      var base = opaco ? [255, 255, 255, 1] : detras(w, el.parentElement, memoria);
      if (!base) r = null;
      else { r = sobre(propio, base); if (pila[0]) r = sobre(pila[0], r); }
    }
    memoria.set(el, r);
    return r;
  }

  function revisar(w, lista) {
    var memoria = new Map(), cambios = [], barras;
    lista.forEach(function (el) {
      if (/^(TEXTAREA|PRE|SCRIPT|STYLE)$/.test(el.tagName) || el.closest('#gangabeast,#coach .m')) return;
      if (el.style && el.style.length) quitar(el.style);
      el.childNodes.forEach(function (n) {
        if (n.nodeType !== 3 || !DIBUJITOS.test(n.nodeValue)) return;
        var t = n.nodeValue.replace(DIBUJITOS_G, '').replace(/^ +/, n.previousSibling ? ' ' : '');
        if (t.trim() || el.textContent.trim() !== n.nodeValue.trim()) n.nodeValue = t; else marcar(el, 'cz-dib', true);
      });
    });
    barras = lista.filter(function (el) { return /^(I|B|SPAN|DIV)$/.test(el.tagName) && !el.firstChild && !el.__cenizaBarra; });
    lista = lista.filter(function (el) {
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || /^(SCRIPT|STYLE|OPTION|IMG|BR|CANVAS)$/.test(el.tagName)) return false;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && n.nodeValue.trim()) return true;
        if (n.nodeName.toLowerCase() === 'svg') return true;
      }
      return false;
    });
    lista.forEach(function (el) {
      if (el.__cenizaColor !== undefined) {
        el.style.setProperty('color', el.__cenizaColor[0], el.__cenizaColor[1]);
        if (!el.__cenizaColor[0]) el.style.removeProperty('color');
        el.__cenizaColor = undefined;
      }
    });
    lista.forEach(function (el) {
      // Mi mes explica una marca que en negro era blanca y aquí es oscura.
      el.childNodes.forEach(function (n) {
        if (n.nodeType === 3 && n.nodeValue.indexOf('rayita blanca') >= 0) n.nodeValue = n.nodeValue.replace('rayita blanca', 'rayita oscura');
      });
      var b = detras(w, el, memoria);
      var cs = w.getComputedStyle(el), c = leer(cs.color);
      if (c[3] < 0.2 || /text/.test(cs.webkitBackgroundClip || '')) return;
      // Sobre una foto el diseño original siempre escribe en claro.
      if (!b) { if (luz(c) < 0.4) cambios.push([el, '#fff']); return; }
      if (contraste(sobre(c, b), b) >= 4) return;
      var claro = contraste([255, 255, 255], b), oscuro = contraste(leer(TINTA), b);
      cambios.push([el, oscuro >= claro ? TINTA : '#fff']);
    });
    cambios.forEach(function (x) {
      x[0].__cenizaColor = [x[0].style.getPropertyValue('color'), x[0].style.getPropertyPriority('color')];
      x[0].style.setProperty('color', x[1], 'important');
    });
    // Barras de avance que eran blancas sobre un fondo con color oscuro (la tarjeta de GangaBeast).
    barras.forEach(function (el) {
      if (leer(w.getComputedStyle(el).backgroundColor).join() !== leer(TINTA).join()) return;
      var riel = el.parentElement, fino = riel && riel.offsetHeight <= 20 && riel.parentElement;
      var b = detras(w, fino || riel, memoria);
      if (!b || luz(b) > 0.16) return;
      if (fino) riel.style.setProperty('background', 'rgba(255,255,255,.22)', 'important');
      el.__cenizaBarra = true;
      el.style.setProperty('background', '#fff', 'important');
    });
    return cambios.length;
  }

  // ---------- orden: menos cosas a la vista ----------
  var DIBUJO = /^[\s\p{Extended_Pictographic}\uFE0F\u200D]+/u;
  function sinDibujo(x) { return x.replace(DIBUJO, '').trim(); }

  // Solo toca la clase si cambia: tocarla igual vuelve a despertar al vigilante.
  function marcar(el, clase, si) { if (el.classList.contains(clase) !== si) el.classList.toggle(clase, si); }

  // Una fila de botones de filtro se vuelve un desplegable que toca el botón original.
  function desplegable(fila, d) {
    var bs = Array.prototype.filter.call(fila.children, function (b) { return b.tagName === 'BUTTON'; });
    if (bs.length < 2) { if (fila.__czSel) fila.__czSel.remove(); fila.__czSel = null; marcar(fila, 'cz-fila', false); return; }
    var sel = fila.__czSel;
    if (!sel || !sel.isConnected) {
      sel = fila.__czSel = d.createElement('select');
      sel.className = 'cz-sel';
      sel.setAttribute('aria-label', 'Elegir qué ver');
      sel.addEventListener('change', function () {
        var b = Array.prototype.filter.call(fila.children, function (x) { return x.tagName === 'BUTTON'; })[+sel.value];
        if (b) b.click();
      });
      fila.after(sel);
    }
    marcar(fila, 'cz-fila', true);
    var puesto = bs.findIndex(function (b) { return b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true'; });
    var textos = bs.map(function (b) {
      var t = sinDibujo(b.textContent), k = b.dataset.lg === 'fil' && d.querySelector('#logistica .lgk button[data-lg=kp][data-k="' + b.dataset.k + '"] b');
      return k && k.textContent.trim() !== '0' ? t + ' (' + k.textContent.trim() + ')' : t;
    });
    var firma = textos.join('|') + puesto;
    if (sel.__firma === firma) return;
    sel.__firma = firma;
    sel.textContent = '';
    if (puesto < 0) { var o = new Option('Elegir…', ''); o.disabled = true; sel.add(o); }
    textos.forEach(function (t, i) { sel.add(new Option(t, i)); });
    sel.value = puesto < 0 ? '' : puesto;
  }

  function logistica(d) {
    var l = d.getElementById('logistica'), q = d.__czBusca;
    if (!l) return;
    var elegido = l.querySelector('.lgtab [data-lg=fil].on,.lgtab [data-lg=fil][aria-pressed=true]'), enPaso = elegido ? ['rec', 'dsp', 'emp', 'desp'].indexOf(elegido.dataset.k) : -1;
    l.querySelectorAll('article .lgh>div:not(.cz-ped)').forEach(function (x) {
      var ss = x.querySelectorAll(':scope>small');
      if (ss.length < 2) return;
      x.classList.add('cz-ped');
      ss[0].classList.add('cz-cli');
      // Estado corto a la derecha: el último que pone el panel, sin contar la nota.
      var chips = Array.prototype.map.call(x.querySelectorAll(':scope>.lgch'), function (c) { return sinDibujo(c.textContent); });
      var estados = chips.filter(function (t) { return !/^EBC/i.test(t); }), m = x.parentElement.querySelector('.lgm'), e = estados[estados.length - 1] || '';
      // «Terminado», «Despachos» y «Facturado» son palabras de POS Gold: con un paso elegido se dice el de aquí, y el pedido abierto marca en qué va.
      if (enPaso >= 0) e = PASOS[enPaso];
      x.__cz = { chips: chips, estado: e };
      // Cuántos días lleva, a la vista sin abrirlo.
      var edad = /hace (\d+) d\b/.exec(ss[1].textContent), num = x.querySelector(':scope>b');
      if (num && edad && num.dataset.edad !== edad[1] + ' d') { num.dataset.edad = edad[1] + ' d'; if (+edad[1] > 3) num.dataset.viejo = ''; }
      if (m && e) { m.dataset.estado = e; if (/empacar|despacho$|recibir|problema/i.test(e)) m.dataset.fuerte = ''; }
    });
    var poco = l.querySelector('.lgk button:last-child small');
    if (poco && /en LY$/.test(poco.textContent)) poco.textContent = 'Poco stock en La Yaguara';
    var filtros = l.querySelector('.lgtab [data-lg=fil]'), avisar = l.querySelector('p.lgsub a[data-lg=av]'), sub = l.querySelector('p.lgsub');
    if (avisar && sub && avisar.parentElement !== sub) { var viejo = avisar.parentElement; sub.append(' · ', avisar); viejo.remove(); }
    if (!q) {
      q = d.__czBusca = d.createElement('input');
      q.type = 'search'; q.className = 'cz-busca'; q.placeholder = 'Buscar pedido o cliente';
      q.setAttribute('aria-label', 'Buscar pedido o cliente');
      q.addEventListener('input', function () { filtrar(d, l); });
    }
    // El panel vuelve a pintar la sección entera: el buscador se repone con lo que ya decía.
    var ancla = filtros && filtros.parentElement.__czSel;
    if (ancla && ancla.previousElementSibling !== q) {
      var escribiendo = q.__foco;
      ancla.before(q);
      if (escribiendo) q.focus();
    } else if (!ancla && q.isConnected) q.remove();
    q.onfocus = function () { q.__foco = true; };
    q.onblur = function () { if (q.isConnected) q.__foco = false; };
    filtrar(d, l);
    detalle(d, l);
  }

  // Encabezado del pedido abierto: quién es, en qué paso va y sus datos.
  var PASOS = ['Por recibir', 'En despacho', 'Por empacar', 'Despachado'];
  function detalle(d, l) {
    var abierto = l.querySelector(':scope>article .lgd'), hay = l.querySelector(':scope>article.lgc .cz-ped'), vacio = l.querySelector(':scope>.cz-vacio');
    l.querySelectorAll(':scope>article').forEach(function (a) { marcar(a, 'cz-sale', !!abierto && a.contains(abierto)); });
    if (hay && !vacio) { vacio = d.createElement('p'); vacio.className = 'cz-vacio'; vacio.textContent = 'Toca un pedido para verlo aquí.'; l.appendChild(vacio); }
    var h = d.documentElement, modo = hay ? (abierto && !abierto.closest('[hidden]') ? 'con' : 'solo') : '';
    if ((h.dataset.lista || '') !== modo) { if (modo) h.dataset.lista = modo; else delete h.dataset.lista; }
    altura(d);
    if (!abierto || abierto.querySelector(':scope>.cz-det')) return;
    var a = abierto.parentElement, x = a.querySelector('.cz-ped');
    if (!x) return;
    var datos = x.__cz || { chips: [], estado: '' }, partes = x.querySelectorAll('small')[1].textContent.split(' · ');
    var nota = datos.chips.filter(function (t) { return /^EBC/i.test(t); })[0];
    var paso = PASOS.findIndex(function (p) { return p.toLowerCase() === datos.estado.toLowerCase(); });
    var c = d.createElement('div');
    c.className = 'cz-det';
    function pon(padre, tag, texto, clase) { var n = d.createElement(tag); n.textContent = texto; if (clase) n.className = clase; padre.appendChild(n); return n; }
    pon(c, 'p', x.querySelector('b').textContent + (nota ? ' · ' + nota : '') + (datos.estado && paso < 0 ? ' · ' + datos.estado : ''));
    var t = pon(c, 'header', '');
    pon(t, 'span', x.querySelector('.cz-cli').textContent);
    pon(t, 'span', a.querySelector('.lgm').textContent);
    if (paso >= 0) { var o = pon(c, 'ol', ''); PASOS.forEach(function (p, i) { pon(o, 'li', p, i < paso ? 'ya' : i === paso ? 'aqui' : ''); }); }
    var dl = pon(c, 'dl', ''), n = partes.findIndex(function (p) { return /producto/.test(p); });
    function dato(k, v) { if (v) { var f = pon(dl, 'div', ''); pon(f, 'dt', k); pon(f, 'dd', v); } }
    if (n === 2) { dato('Ciudad', partes[0]); dato('Asesor', partes[1]); } else if (n > 0) dato('Ciudad y asesor', partes.slice(0, n).join(' · '));
    if (n >= 0) { dato('Productos', partes[n].replace(/\D+/g, '')); dato('Fecha', partes.slice(n + 1).join(' · ')); } else dato('Datos', partes.join(' · '));
    abierto.prepend(c);
  }
  // El detalle queda fijo a la derecha, a la altura donde empieza la lista.
  function altura(d) {
    var l = d.getElementById('logistica'), a = l && d.documentElement.dataset.lista && l.querySelector(':scope>article.lgc:not([hidden])');
    if (!a) return;
    var y = Math.max(0, Math.round(a.getBoundingClientRect().top));
    if (d.__czY !== y) { d.__czY = y; d.documentElement.style.setProperty('--cz-y', y + 'px'); }
  }
  function filtrar(d, l) {
    var t = d.__czBusca.isConnected ? d.__czBusca.value.trim().toLowerCase() : '', vistos = [];
    l.querySelectorAll(':scope>article.lgc').forEach(function (a) {
      var no = !!t && a.textContent.toLowerCase().indexOf(t) < 0;
      if (a.hidden !== no) a.hidden = no;
      if (!no) vistos.push(a);
    });
    vistos.forEach(function (a, i) {
      marcar(a, 'cz-uno', i === 0);
      marcar(a, 'cz-fin', i === vistos.length - 1);
    });
  }

  function monto(t) { return parseFloat(t.replace(/[^\d,]/g, '').replace(',', '.')) || 0; }
  // Resumen: la barra de cada quien en el ranking y el bloque de lo que falta por cobrar.
  function saldos(d) {
    var l = d.getElementById('sflist'), q = d.getElementById('sfq'), b = d.getElementById('cz-mas');
    if (!l) return;
    var n = l.querySelectorAll(':scope>.sx-card').length;
    if (!b) {
      b = d.createElement('button'); b.type = 'button'; b.id = 'cz-mas';
      b.addEventListener('click', function () { l.__todas = true; saldos(d); });
      l.after(b);
    }
    var todas = !!l.__todas || !!(q && q.value.trim());
    marcar(l, 'cz-todas', todas);
    if (b.hidden !== (todas || n <= 15)) b.hidden = todas || n <= 15;
    var t = 'Ver los ' + (n - 15) + ' que faltan';
    if (b.textContent !== t) b.textContent = t;
  }
  function repetidos(d) {
    var veces = {}, l = d.querySelectorAll('#catalogo label.hx-it');
    l.forEach(function (x) { var t = x.querySelector('b').textContent; veces[t] = (veces[t] || 0) + 1; });
    l.forEach(function (x) {
      var s = x.querySelector('small'), i = x.querySelector('input[data-c]'), c = i && veces[x.querySelector('b').textContent] > 1 ? i.dataset.c : '';
      if (s && (s.dataset.cod || '') !== c) { if (c) s.dataset.cod = c; else delete s.dataset.cod; }
    });
  }
  // Los guiones venían como una tabla de rayitas: cada momento pasa a ser un renglón que se lee. «Copiar guion» sigue copiando el original.
  function guiones(d) {
    d.querySelectorAll('#hblist .hb-t>pre').forEach(function (p) {
      if (p.hidden) return;
      var c = d.createElement('div'), cab = null;
      c.className = 'cz-guion';
      function pon(padre, tag, texto, clase) { var n = d.createElement(tag); n.textContent = texto.replace(/\*/g, ''); if (clase) n.className = clase; padre.appendChild(n); return n; }
      p.textContent.split('\n').forEach(function (l) {
        l = l.trim();
        if (!l || /^-{3,}$/.test(l) || /^\|[\s|:-]+\|$/.test(l)) return;
        if (l[0] !== '|') { cab = null; return pon(c, 'p', l); }
        var x = l.replace(/^\||\|$/g, '').split('|').map(function (t) { return t.trim(); });
        if (!cab) { cab = x; return; }
        var f = pon(c, 'section', '');
        x.forEach(function (t, i) { if (t) { var r = pon(f, 'p', '', i ? '' : 'cuando'); if (i) pon(r, 'small', cab[i] || ''); r.appendChild(d.createTextNode(t.replace(/\*/g, ''))); } });
      });
      p.hidden = true;
      p.after(c);
    });
  }
  function leyenda(d) {
    var C = ['1 a 30 días', '31 a 60 días', '61 a 90 días', 'Más de 90 días', 'Sin tramo'];
    d.querySelectorAll('#cartera .gbLg span').forEach(function (s) {
      var i = s.querySelector('i'), c = C.indexOf(s.textContent.trim());
      if (i && c >= 0 && i.dataset.tramo !== String(c)) { i.dataset.tramo = c; i.style.removeProperty('background'); }
    });
    var p = d.querySelector('#home .hm-h small');
    if (p && /quítalos/.test(p.textContent)) p.textContent = 'Toca uno para atenderlo. Los que quites vuelven mañana solo si hay algo nuevo.';
  }
  function inventario(d) {
    var w = d.defaultView, z = d.getElementById('ichips'), q = d.getElementById('iq'), h = d.getElementById('ibtit'), f = d.querySelector('#inventario .hx-foto');
    if (!z || !q) return;
    var b = d.getElementById('cz-poco');
    if (!b) {
      b = d.createElement('button'); b.type = 'button'; b.id = 'cz-poco'; b.textContent = 'Se está acabando';
      b.addEventListener('click', function () { w.__poco = !w.__poco; b.setAttribute('aria-pressed', !!w.__poco); q.dispatchEvent(new w.Event('input', { bubbles: true })); });
      b.setAttribute('aria-pressed', !!w.__poco);
    }
    if (b.parentElement !== z) z.appendChild(b);
    if (!q.__corto) { q.__corto = true; q.placeholder = 'Nombre, aroma o código'; }
    if (h && h.textContent === 'Inventario · todos los productos') h.textContent = 'Inventario';
    if (f && /acabando/.test(f.lastChild.nodeValue || '')) f.lastChild.nodeValue = 'Revisar con una foto del anaquel';
  }
  // Mientras Instagram no esté conectado, la Biblioteca abre en los guiones, que sí están.
  function biblioteca(d) {
    var b = d.getElementById('biblio'), m = b && b.querySelector('.hb-msg'), g = b && b.querySelector('[data-hbc="Guiones"]');
    if (!m || !/conectando/.test(m.textContent)) return;
    if (g && !b.__guiones) { b.__guiones = true; g.click(); }
    // Sin videos ni guiones no hay nada que ver: el menú deja de ofrecerla.
    d.documentElement.toggleAttribute('data-sin-biblio', !g);
  }

  function resumen(d) {
    var r = d.getElementById('sxrank');
    if (!r) return;
    var filas = r.querySelectorAll('.sx-rk'), total = 0;
    filas.forEach(function (f) { var e = f.querySelector('em'); total += e ? monto(e.textContent) : 0; });
    filas.forEach(function (f) {
      var e = f.querySelector('em'), p = e && total ? Math.round(monto(e.textContent) / total * 100) : 0, riel = f.querySelector('.cz-riel'), pct = f.querySelector('.cz-pct');
      if (!e) return;
      if (!riel) { riel = d.createElement('i'); riel.className = 'cz-riel'; e.before(riel); pct = d.createElement('span'); pct.className = 'cz-pct'; e.after(pct); }
      if (pct.textContent !== p + '%') { pct.textContent = p + '%'; riel.style.setProperty('--p', p + '%'); }
    });
    // El total por cobrar sale del aviso que ya calcula el panel para esa persona.
    var casa = d.querySelector('#home .sx-home'), c = d.getElementById('cz-cobrar'), t = '';
    d.querySelectorAll('#havisos .avi').forEach(function (a) { if (/deben? \$/.test(a.textContent)) t = a.textContent; });
    var m = t.match(/([\d.]+) clientes? deben? (\$[\d.,]*\d)/), v = t.match(/(\$[\d.,]*\d) ya vencido/);
    if (!casa || !m) { if (c) c.remove(); return; }
    var firma = m[0] + (v ? v[1] : '');
    if (c && c.__firma === firma) return;
    if (!c) { c = d.createElement('a'); c.id = 'cz-cobrar'; c.href = '#/cartera'; casa.appendChild(c); }
    c.__firma = firma;
    c.innerHTML = '<strong>Por cobrar en total</strong><span><b>' + m[2] + '</b>' + m[1] + ' clientes con saldo</span>' +
      (v ? '<span><i style="--p:' + Math.round(monto(v[1]) / monto(m[2]) * 100) + '%"></i><span class="dos"><span>Vencido ' + v[1] + '</span><span>Por vencer $' + Math.round(monto(m[2]) - monto(v[1])).toLocaleString('es-VE') + '</span></span></span>' : '');
  }

  // Las facturas de cada cliente con saldo a favor: tres a la vista y un botón para el resto.
  function ordenar(d) {
    resumen(d);
    // El buscador del propio panel se ve en el teléfono: al escribir ahí, el Resumen muestra solo los resultados.
    var q = d.getElementById('sxq');
    if (q && !q.__cz) { q.__cz = true; q.addEventListener('input', function () { d.documentElement.toggleAttribute('data-busca', !!q.value.trim()); }); }
    d.querySelectorAll('.sx-tabs,#evper,#logistica .lgtab,.dstab').forEach(function (f) { desplegable(f, d); });
    logistica(d);
    saldos(d);
    repetidos(d);
    biblioteca(d);
    guiones(d);
    leyenda(d);
    inventario(d);
    d.querySelectorAll('section.band h2,section.band h3').forEach(function (h) {
      var n = h.firstChild;
      if (n && n.nodeType === 3 && DIBUJO.test(n.nodeValue) && sinDibujo(n.nodeValue)) n.nodeValue = n.nodeValue.replace(DIBUJO, '');
    });
    // Las explicaciones se callan; los avisos de carga y de error se siguen viendo.
    d.querySelectorAll('section.band .sx-sec>.sub,#cartera .in>.sub,#mimes .in>.sub,#inventario .in>.sub,#invhome .in>.sub').forEach(function (p) {
      var callar = !/cargando|consultando|conectando|error|no se|no pude|sin conexi|intenta|espera/i.test(p.textContent);
      marcar(p, 'cz-callado', callar);
    });
  }

  // ---------- cotización ----------
  // Los paneles traen la sección apagada. Aquí se enciende, con el logo de cada marca en la pantalla y en el PDF.
  var LOGO = {
    aura: { src: 'img/logo-aura.png', nombre: 'AURA MARKET', w: 560, h: 324 },
    italiana: { src: 'img/logo-italiana.webp', nombre: 'Italiana de Fragancias', w: 230, h: 360 }
  };
  // El botón «Pasar a POS Gold» necesita una extensión que no funciona dentro de Somos Aurita.
  // Para ver como otra persona hay un solo selector, en la barra de arriba.
  var COTIZAR = '#vcomo{display:none!important}' + '#cotizar :is(#pgt,#hqbar){display:none!important}' +
    '#cotizar #hqel{background:' + TINTA + '!important;color:#fff!important}#cotizar #zwa:not(:disabled){background:' + DURAZNO + '!important;color:' + TINTA + '!important;box-shadow:none!important}' +
    '#cotizar .cz-marca{display:flex;align-items:center;gap:14px;margin:0 0 6px}#cotizar .cz-marca h2{margin:0!important}' +
    '.cz-logo{display:grid;place-items:center;flex:none;width:88px;height:64px;border-radius:16px;background:#0d1d35}.cz-logo img{display:block;width:auto;height:auto;max-width:68px;max-height:50px}';
  var HOJA = '#cotdoc{display:none}@media print{@page{size:letter;margin:14mm}html.cz-imprime,html.cz-imprime body{background:#fff!important;height:auto!important;overflow:visible!important;display:block!important}' +
    'html.cz-imprime body>*:not(#cotdoc){display:none!important}html.cz-imprime #cotdoc{display:block!important}}' +
    '#cotdoc{font:12px Arial,Helvetica,sans-serif;color:#000;max-width:760px;margin:0 auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '#cotdoc .cab{display:flex;align-items:center;gap:18px;padding-bottom:14px;margin-bottom:16px;border-bottom:2px solid #0d1d35}' +
    '#cotdoc .cz-logo{display:grid;place-items:center;flex:none;width:132px;height:92px;border-radius:14px;background:#0d1d35}#cotdoc .cz-logo img{display:block;width:auto;height:auto;max-width:108px;max-height:74px}' +
    '#cotdoc .cz-tit b{display:block;font-size:22px;letter-spacing:.5px}#cotdoc .cz-tit span{font-size:14px;color:#333}' +
    '#cotdoc .fila{display:flex;justify-content:space-between;gap:16px;margin:6px 0}' +
    '#cotdoc table{width:100%;border-collapse:collapse;margin-top:14px;font-size:11.5px}#cotdoc thead{display:table-header-group}#cotdoc tr{break-inside:avoid}' +
    '#cotdoc th{background:#0d1d35;color:#fff;padding:7px 6px;text-align:center;font-size:11px}#cotdoc td{padding:6px;border-bottom:1px solid #ddd;text-align:center}#cotdoc td.d{text-align:left}' +
    '#cotdoc .tt{display:flex;justify-content:flex-end;gap:40px;margin-top:18px;font-weight:700;font-size:15px}#cotdoc .nota{margin-top:22px;font-size:11px;color:#333;break-inside:avoid}';

  function sello(d, marca) {
    var s = d.createElement('span'), i = d.createElement('img'), l = LOGO[marca];
    s.className = 'cz-logo';
    i.src = new URL(l.src, document.baseURI).href; i.alt = l.nombre; i.width = l.w; i.height = l.h;
    s.appendChild(i);
    return s;
  }

  // Se imprime desde la página de afuera: en el teléfono un marco interno no siempre imprime.
  function imprimir(d, marca) {
    var de = d.getElementById('cotdoc'), raiz = document.documentElement, hoja = document.getElementById('cotdoc'), antes = document.title;
    if (!de) return;
    if (!hoja) {
      var e = document.createElement('style');
      e.textContent = HOJA;
      document.head.appendChild(e);
      hoja = document.createElement('div');
      hoja.id = 'cotdoc';
      document.body.appendChild(hoja);
      // El teléfono arma el PDF después de avisar que terminó: la hoja se quita con el siguiente toque.
      document.addEventListener('pointerdown', function () { raiz.classList.remove('cz-imprime'); }, true);
    }
    hoja.innerHTML = de.innerHTML;
    var cab = hoja.querySelector('.cab'), tit = document.createElement('div');
    tit.className = 'cz-tit';
    tit.innerHTML = '<b>COTIZACIÓN</b><span>' + LOGO[marca].nombre + '</span>';
    var s = sello(document, marca);
    cab.replaceChildren(s, tit);
    // «4.000» se lee como cuatro mil: solo lo que se vende por gramo lleva tercer decimal.
    hoja.querySelectorAll('tbody td:nth-child(5)').forEach(function (c) { var n = parseFloat(c.textContent); if (n >= 0) c.textContent = '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 3 }); });
    hoja.querySelectorAll('div').forEach(function (x) { if (/^Nit:/.test(x.textContent) && !x.children.length) x.textContent = x.textContent.replace('Nit:', 'Cédula / RIF:'); });
    raiz.classList.add('cz-imprime');
    var titulo = d.title;
    function ya() { document.title = titulo; window.print(); document.title = antes; }
    s.firstChild.decode().then(ya, ya);
  }

  function cotizacion(w, marca) {
    var d = w.document, c = d.getElementById('cotizar'), quien = d.documentElement.dataset.persona, ase = d.getElementById('zase');
    if (!c || !LOGO[marca]) return;
    w.OCULTAR_COT = false;
    d.documentElement.classList.remove('sin-cot');
    var e = d.createElement('style'), h = c.querySelector('h2'), t = d.createElement('div');
    e.__ceniza = true; e.textContent = COTIZAR;
    d.head.appendChild(e);
    t.className = 'cz-marca';
    h.before(t);
    h.textContent = 'Cotización';
    if (h.nextElementSibling) h.nextElementSibling.textContent = 'Arma la cotización con los precios de POS Gold, descárgala en PDF y envíasela al cliente por WhatsApp.';
    t.append(sello(d, marca), h);
    w.print = function () { imprimir(d, marca); };
    if (d.getElementById('zobs')) d.getElementById('zobs').setAttribute('aria-label', 'Observación');
    // La primera vez sale el nombre de quien entró, no el primero de la lista.
    var guardada = null;
    try { guardada = JSON.parse(w.localStorage.getItem(marca === 'aura' ? 'aura_cot' : 'ita_cot')); } catch (x) { /* sin cotización guardada */ }
    if (ase && !(guardada && guardada.ase)) {
      var suya = null, deLaCasa = null, busca = (quien || '').normalize('NFD').replace(/[^a-z]/g, '').replace('mariaa', 'maria');
      Array.prototype.forEach.call(ase.options, function (o) {
        var n = o.value.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');
        if (busca && n.indexOf(busca) === 0) suya = o.value;
        if (o.value === (marca === 'aura' ? 'AURA MARKET' : 'Italiana')) deLaCasa = o.value;
      });
      var suyo = suya || deLaCasa;
      if (suyo) { ase.value = suyo; ase.dispatchEvent(new w.Event('input', { bubbles: true })); ase.dispatchEvent(new w.Event('change', { bubbles: true })); }
    }
  }

  // ---------- entrada ----------
  function listo(w) {
    var d = w.document;
    if (!d || !d.body || d.readyState === 'loading') return false;
    return d.__ceniza || Array.prototype.some.call(d.querySelectorAll('style'), function (s) { return CAPA_NEGRA.test(s.textContent); });
  }

  function vestir(w, marca) {
    var d = w.document;
    if (d.__ceniza) return;
    if (marca) d.documentElement.dataset.ceniza = marca;
    try { d.documentElement.dataset.persona = (w.localStorage.getItem('hub_usuario') || '').toLowerCase(); } catch (e) { /* sin nombre guardado */ }
    d.__ceniza = true;
    hojas(d);
    var e = d.createElement('style');
    e.__ceniza = true;
    e.textContent = BASE;
    d.head.appendChild(e);
    try { cotizacion(w, marca); } catch (x) { if (w.console) w.console.error('Cotización', x); }

    // El inicio se vuelve a pintar solo: el botón se repone cada vez que falta.
    var mas = d.createElement('button');
    mas.type = 'button'; mas.id = 'ceniza-mas';
    function rotular() { var si = 'completo' in d.documentElement.dataset; mas.textContent = si ? 'Ver menos' : 'Ver más'; mas.setAttribute('aria-expanded', si); }
    mas.addEventListener('click', function () {
      if ('completo' in d.documentElement.dataset) { delete d.documentElement.dataset.completo; w.scrollTo(0, 0); } else d.documentElement.dataset.completo = '';
      rotular(); pedir(d.body);
    });
    rotular();
    function poner() { var v = d.querySelector('#home .sx-home'); if (v && mas.parentElement !== v) v.appendChild(mas); }

    // Los guiones de AURA vienen en su panel; los de Italiana, en guiones-italiana.js.
    if (marca === 'italiana' && !(w.SX_BIBG || []).length && window.GUIONES_ITALIANA) w.SX_BIBG = window.GUIONES_ITALIANA;
    // Sin guiones, la Biblioteca solo sirve si Instagram contesta: se pregunta una vez para saber si el menú la ofrece.
    if (w.__biblio && !(w.SX_BIBG || []).length) w.setTimeout(function () { w.__biblio(); }, 6000);
    // Si un arreglo falla, el panel se queda como venía.
    function arreglar() { try { ordenar(d); if (marca && window.Historia) window.Historia.poner(d, marca); } catch (e) { if (w.console) w.console.error('Orden del panel', e); } }
    arreglar();
    w.addEventListener('scroll', function () { altura(d); }, { passive: true });
    w.addEventListener('resize', function () { altura(d); });
    // Se revisa por tandas cortas para no congelar la pantalla: primero la sección a la vista, después las escondidas.
    var TANDA = 80, TOPE = 8;
    var sucios = new Set([d.body]), vistos = new Set(), ocultos = new Set(), reloj = 0, tarde = 0, empezado = false;
    function juntar() {
      var ya = new Set();
      sucios.forEach(function (raiz) {
        if (!raiz.isConnected || ya.has(raiz)) return;
        ya.add(raiz);
        raiz.querySelectorAll('*').forEach(function (el) { ya.add(el); });
      });
      sucios.clear();
      var tapadas = Array.prototype.filter.call(d.querySelectorAll('section.band'), function (x) { return !x.offsetParent && !x.offsetHeight; });
      ya.forEach(function (el) {
        var s = tapadas.length && el.closest('section.band'), tapado = !!s && tapadas.indexOf(s) >= 0;
        (tapado ? vistos : ocultos).delete(el);
        (tapado ? ocultos : vistos).add(el);
      });
    }
    function tanda(cola) {
      var r = [];
      cola.forEach(function (el) { if (r.length < TANDA) { cola.delete(el); if (el.isConnected) r.push(el); } });
      return r;
    }
    // La primera vez el panel sigue tapado: se termina todo lo visible antes de mostrarlo.
    function pasar() {
      var fin = w.performance.now() + TOPE, primera = !empezado;
      empezado = true;
      reloj = 0;
      poner();
      if (sucios.size) juntar();
      do { revisar(w, tanda(vistos.size ? vistos : ocultos)); } while ((vistos.size || ocultos.size) && (w.performance.now() < fin || (primera && vistos.size)));
      if (vistos.size || ocultos.size) reloj = w.setTimeout(pasar, vistos.size ? 4 : 30);
    }
    function pedir(el) { if (el && el.nodeType === 1) sucios.add(el); if (!reloj) reloj = w.setTimeout(pasar, 60); }
    // Un número que va cambiando no mueve nada de sitio: ese arreglo puede esperar y hacerse una sola vez.
    function soloTexto(m) {
      return m.type === 'childList' && Array.prototype.every.call(m.addedNodes, function (n) { return n.nodeType === 3; }) &&
        Array.prototype.every.call(m.removedNodes, function (n) { return n.nodeType === 3; });
    }
    function vigilar(ms) {
      var hoja = false;
      if (!ms.every(soloTexto)) { w.clearTimeout(tarde); tarde = 0; arreglar(); }
      else if (!tarde) tarde = w.setTimeout(function () { tarde = 0; arreglar(); }, 200);
      // Lo que movió el propio arreglo también se revisa, pero no vuelve a despertar al vigilante.
      ms.concat(vigia.takeRecords()).forEach(function (m) {
        if (m.type === 'attributes') return pedir(m.target);
        m.addedNodes.forEach(function (n) {
          if (n.nodeName === 'STYLE') hoja = true;
          pedir(n.nodeType === 3 ? m.target : n);
        });
      });
      if (hoja) { hojas(d); pedir(d.body); }
    }
    var vigia = new w.MutationObserver(vigilar);
    vigia.observe(d.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-pressed', 'aria-selected'] });
    pasar();
  }

  return { listo: listo, vestir: vestir };
})();
