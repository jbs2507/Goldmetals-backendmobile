/* ============================================================
   18. INDICES PARA LAS CONSULTAS NUEVAS (rendimiento)
   Es opcional ejecutarlo: el sistema funciona igual sin estos indices,
   pero con muchos registros las consultas filtradas salen mas rapido.
   Se puede repetir sin problema (IF NOT EXISTS) y no borra ni modifica datos.

   Para que sirve cada uno:
   - ventas(fecha_venta) y compras(fecha_compra): el Dashboard ya no lee TODO el
     historial; solo las ventas y compras de los ultimos 6 meses y del anio actual.
   - detalles_pedido(id_movimiento): al registrar un pedido con ingresos de insumo se
     busca solo en que lineas ya se usaron (antes se leian todas las lineas).
   - verificacion_codigo(lower(btrim(correo)), estado): la consulta "este correo tiene
     una confirmacion pendiente" compara sin importar mayusculas ni espacios, y el indice
     que ya existia (correo, estado) no sirve para esa comparacion.
   ============================================================ */
CREATE INDEX IF NOT EXISTS IX_ventas_fecha            ON public.ventas(fecha_venta);
CREATE INDEX IF NOT EXISTS IX_compras_fecha           ON public.compras(fecha_compra);
CREATE INDEX IF NOT EXISTS IX_detalles_pedido_mov     ON public.detalles_pedido(id_movimiento) WHERE id_movimiento IS NOT NULL;
CREATE INDEX IF NOT EXISTS IX_verificacion_correo_ci  ON public.verificacion_codigo (lower(btrim(correo)), estado);
