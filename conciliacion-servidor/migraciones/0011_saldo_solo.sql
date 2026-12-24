-- El saldo del banco en bolívares sale solo (orden de Juan Pablo, 23-dic-2026): nadie tiene que escribirlo.
-- Punto de partida: el cierre del 21-dic en POS Gold (GV 1621, «diferencia cambiaria - 1.105»). Ese día la caja quedó en $10.711,02,
-- y con la diferencia registrada los dólares de la caja son sus bolívares entre la tasa de cierre: Bs 11.835.677,10.
ALTER TABLE cajas ADD COLUMN bs_auto INTEGER NOT NULL DEFAULT 0;
UPDATE cajas SET bs_auto=1, ajuste_bs=1183567710 - COALESCE((
  SELECT SUM(CASE WHEN cuenta=1 THEN CASE nat WHEN 'D' THEN 1 ELSE -1 END * bolivares - COALESCE(comision, 0) ELSE 0 END) FROM (
    SELECT nat, bolivares, COALESCE(MAX(puesta) OVER g, comision) comision, ROW_NUMBER() OVER (g ORDER BY valor DESC, id) cuenta FROM (
      SELECT p.id, p.caja, p.nat, p.valor, p.referencia, COALESCE(n.tasa, p.tasa) tasa, COALESCE(n.bolivares, p.bolivares) bolivares, p.comision, n.comision puesta,
        CASE WHEN p.referencia='' OR COALESCE(n.bolivares, p.bolivares) IS NULL THEN p.id WHEN n.bolivares IS NOT NULL THEN p.documento ELSE '' END suelto
      FROM pos p LEFT JOIN notas n ON n.documento=p.documento WHERE p.valor<>0 AND p.caja=51 AND p.fecha<='2026-12-21')
    WINDOW g AS (PARTITION BY caja, nat, referencia, tasa, bolivares, suelto)) WHERE bolivares IS NOT NULL), 0)
WHERE id=51 AND ajuste_bs IS NULL;
UPDATE ajustes SET valor=valor+1 WHERE clave='version';
