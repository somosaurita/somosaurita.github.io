-- El punto de partida del 21-dic salió de los dólares por la tasa de cierre. Comparado renglón por renglón con la hoja del equipo (28-dic-2026),
-- que sigue el banco en bolívares, sobraban Bs 62.354,34: esa diferencia es de la tasa usada ese día, no de un movimiento.
UPDATE cajas SET ajuste_bs=ajuste_bs-6235434 WHERE id=51 AND bs_auto=1;
UPDATE ajustes SET valor=valor+1 WHERE clave='version';
