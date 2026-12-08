/* ============================================================
   13. PEDIDOS: INGRESO DE INSUMO POR LÍNEA
   Cada producto del pedido guarda el ingreso de insumo (ORO-001, POL-001...) del que sale.
   Con él el detalle del pedido muestra el código y la cantidad registrada en el insumo.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar. Se puede repetir sin problema.
   ============================================================ */
ALTER TABLE public.detalles_pedido ADD COLUMN IF NOT EXISTS id_movimiento INT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_detalles_pedido_movimiento') THEN
    ALTER TABLE public.detalles_pedido ADD CONSTRAINT fk_detalles_pedido_movimiento
      FOREIGN KEY (id_movimiento) REFERENCES public.movimientos_inventario(id_movimiento);
  END IF;
END $$;
