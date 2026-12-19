-- El usuario «auramarket» era el de Raúl: pasa a llamarse «raul», solo en AURA, con sus sesiones, su número y sus leads.
INSERT INTO personas (usuario, nombre, marcas, admin, activo)
  SELECT 'raul', 'Raúl', 'aura', 0, 1 FROM personas WHERE usuario='auramarket'
  ON CONFLICT (usuario) DO UPDATE SET nombre='Raúl', marcas='aura', activo=1;
UPDATE sesiones SET usuario='raul', marcas='aura' WHERE usuario='auramarket';
UPDATE conversaciones SET asignado='raul' WHERE asignado='auramarket';
UPDATE canales SET atiende=trim(replace(','||atiende||',', ',auramarket,', ',raul,'), ',') WHERE ','||atiende||',' LIKE '%,auramarket,%';
UPDATE canales SET abrio='raul' WHERE abrio='auramarket';
DELETE FROM personas WHERE usuario='auramarket';
