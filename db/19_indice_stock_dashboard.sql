/* ============================================================
   19. INDICE PARA EL STOCK DEL DASHBOARD (rendimiento)
   Es opcional ejecutarlo: el sistema funciona igual sin el, pero el Dashboard suma
   las existencias (entradas menos salidas) de los movimientos de inventario VIGENTES
   en cada visita, y esa tabla crece con cada compra, venta y produccion.
   Este indice (parcial y "cubriente") le permite a la base resolver esa suma leyendo
   solo el indice, sin recorrer la tabla completa. Se puede repetir sin problema
   (IF NOT EXISTS) y no borra ni modifica datos.
   ============================================================ */
CREATE INDEX IF NOT EXISTS IX_mov_vigente_stock
  ON public.movimientos_inventario (id_insumo, tipo_movimiento) INCLUDE (cantidad)
  WHERE estado = 'VIGENTE';
