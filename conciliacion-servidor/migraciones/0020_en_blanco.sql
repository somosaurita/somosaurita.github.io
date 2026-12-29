-- POS Gold da la misma hoja en blanco para lo anulado y para lo que todavía no tiene monto: un documento nuevo a medio llenar no es «volver a activar».
DELETE FROM historial WHERE que='Lo volvieron a activar en POS Gold' AND NOT EXISTS (SELECT 1 FROM historial a WHERE a.clave=historial.clave AND a.id<historial.id AND a.que='Lo anularon en POS Gold');
UPDATE historial SET que='Volvieron a ponerle monto en POS Gold' WHERE que='Lo volvieron a activar en POS Gold';
UPDATE historial SET que='Lo anularon o lo dejaron en cero en POS Gold' WHERE que='Lo anularon en POS Gold';
