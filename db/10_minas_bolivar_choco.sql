/* Minas base: Bolívar y Chocó, cada una con su acopio. Se puede ejecutar varias veces (solo agrega lo que falte).
   Nota: el backend también lo hace solo al arrancar. */
INSERT INTO public.minas (nombre)
SELECT v.nombre FROM (VALUES ('Mina Bolívar'), ('Mina Chocó')) AS v(nombre)
WHERE NOT EXISTS (SELECT 1 FROM public.minas m WHERE m.nombre = v.nombre);

INSERT INTO public.acopios (id_mina, nombre)
SELECT m.id_mina, v.acopio
FROM (VALUES ('Mina Bolívar', 'Acopio Bolívar'), ('Mina Chocó', 'Acopio Chocó')) AS v(mina, acopio)
JOIN public.minas m ON m.nombre = v.mina
WHERE NOT EXISTS (SELECT 1 FROM public.acopios a WHERE a.id_mina = m.id_mina AND a.nombre = v.acopio);

/* La "Mina principal" de ejemplo se inactiva (no se borra, por si hay compras que la usan). */
UPDATE public.acopios SET estado = 'INACTIVO'
WHERE id_mina IN (SELECT id_mina FROM public.minas WHERE nombre = 'Mina principal');
UPDATE public.minas SET estado = 'INACTIVO' WHERE nombre = 'Mina principal';
