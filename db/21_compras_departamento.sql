/* ============================================================
   21. COMPRAS: DEPARTAMENTO
   - compras.departamento: departamento donde se hizo la compra
     (se elige en el formulario de registrar compra). Las compras
     anteriores quedan en NULL y muestran el de la mina de su acopio.
   - Precio inicial de referencia de las leyes que estén SIN precio
     (COP por gramo; 24k ~ 430.000 y las demas proporcionales).
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema (no pisa precios ya escritos).
   ============================================================ */
ALTER TABLE public.compras ADD COLUMN IF NOT EXISTS departamento VARCHAR(80) NULL;

UPDATE public.leyes SET precio_unitario = v.precio
  FROM (VALUES ('24k', 430000), ('22k', 394167), ('21k', 376250), ('18k', 322500), ('14k', 250833), ('10k', 179167)) AS v(nombre, precio)
 WHERE lower(public.leyes.nombre) = v.nombre AND public.leyes.precio_unitario IS NULL;
