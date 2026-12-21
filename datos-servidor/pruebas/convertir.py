# Une los ajustes hechos a mano sobre el código convertido de Google. Uso: convertir.py <carpeta con aura.js e italiana.js>
import re,sys,io
O=sys.argv[1]
def r(s,a,b,n=1):
    assert s.count(a)==n,(s.count(a),a[:90]); return s.replace(a,b)
for m in ('aura','italiana'):
    s=open(O+'/'+m+'.js',encoding='utf8').read()
    j='lgJwt' if m=='aura' else 'dsJwt'
    s=re.sub(r"try \{ return f\(j\); \}","try { return await f(j); }",s); s=s.replace("return f(j); } throw e;","return await f(j); } throw e;")
    s=re.sub(r"try \{ return f\(\); \} finally","try { return await f(); } finally",s)
    s=re.sub(r"const (HH\w*) = '[0-9a-f]{64}';",r"// \1: vive en las propiedades, no en el código",s)
    P="PropertiesService.getScriptProperties().getProperty('%s')"
    if m=='aura':
        s=r(s,"h === HH_PANEL","h === "+P%'HH_PANEL'); s=r(s,"h === HH_EQUIPO","h === "+P%'HH_EQUIPO')
        s=r(s,"it: (p.Productos || []).map(async function","it: await Promise.all((p.Productos || []).map(async function")
        s=r(s,"await lgBarra(cod, ref), r2(q.Precio), ref];\n    }) };","await lgBarra(cod, ref), r2(q.Precio), ref];\n    })) };")
        s=r(s,"nuevos.slice(0, 5).forEach(async function (x) {","await Promise.all(nuevos.slice(0, 5).map(async function (x) {")
        s=r(s,"catch (e) { console.warn('ntfy: ' + e); }\n  });","catch (e) { console.warn('ntfy: ' + e); }\n  }));")
        s=r(s,"CONC_TOPE = 1400","CONC_TOPE = 20000")
        tareas="[['refrescar', 5], ['avisar', 1], ['concLeer', 2]]"; extra="LG_B = null;"; fn="manejar, gastar, refrescar, avisar, concLeer"
        s=r(s,"(h < 6 || h >= 21) && m >= 10","(h < 6 || h >= 21) && m >= 2")
    else:
        s=r(s,"sha(t) === HH;","sha(t) === "+(P%'HH')+";")
        tareas="[['refrescar', 5], ['avisar', 1]]"; extra=""; fn="manejar, gastar, refrescar, avisar"
    s=re.sub(r"const CUPO_AUTO = \d+;","const CUPO_AUTO = 60000;",s)     # el tope era de Google
    s="// Convertido del servidor de Google el 21-dic-2026.\nexport default function crear({ Utilities, UrlFetchApp, PropertiesService, CacheService, LockService, DriveApp, SpreadsheetApp, GBX }) {\nconst ScriptApp = null, ContentService = null;\n"+s+"\nreturn { "+fn+", tareas: "+tareas+", reiniciar: function () { "+extra+" } };\n}\n"
    open('marcas/'+m+'.js','w',encoding='utf8',newline='\n').write(s)
