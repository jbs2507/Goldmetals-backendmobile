-- ============================================================
-- 23. Seguridad: bloqueo de cuenta, cierre de sesiones, verificacion en dos pasos y registro de eventos.
-- Solo AGREGA (no borra ni cambia datos) y se puede repetir. Si no lo ejecutas, la API lo hace sola al arrancar
-- (src/config/esquemaSeguridad.js); este archivo es para quien prefiera correrlo a mano en el SQL Editor de Supabase.
-- ============================================================

ALTER TABLE public.usuarios
    ADD COLUMN IF NOT EXISTS bloqueado_hasta   TIMESTAMP(3) NULL,            -- cuenta bloqueada por demasiados intentos (hasta cuando)
    ADD COLUMN IF NOT EXISTS sesion_version    INT          NOT NULL DEFAULT 0, -- sube cada vez que se cierran todas las sesiones
    ADD COLUMN IF NOT EXISTS totp_secreto      VARCHAR(255) NULL,            -- clave de la app autenticadora (cifrada)
    ADD COLUMN IF NOT EXISTS totp_activo       BOOLEAN      NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS totp_recuperacion TEXT         NULL;            -- codigos de respaldo (solo sus huellas)

CREATE TABLE IF NOT EXISTS public.eventos_seguridad (
    id_evento  INT GENERATED ALWAYS AS IDENTITY,
    fecha      TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    tipo       VARCHAR(40)  NOT NULL,
    id_usuario INT          NULL,
    correo     VARCHAR(150) NULL,
    ip         VARCHAR(64)  NULL,
    agente     VARCHAR(255) NULL,
    huella     VARCHAR(64)  NULL,      -- resumen de IP + navegador (para avisar de un dispositivo nuevo)
    detalle    JSONB        NULL,
    CONSTRAINT PK_eventos_seguridad PRIMARY KEY (id_evento)
);

CREATE INDEX IF NOT EXISTS IX_eventos_seguridad_fecha   ON public.eventos_seguridad(fecha DESC);
CREATE INDEX IF NOT EXISTS IX_eventos_seguridad_usuario ON public.eventos_seguridad(id_usuario, tipo, huella);

-- Igual que el resto de tablas: sin acceso por la API publica de Supabase.
ALTER TABLE public.eventos_seguridad ENABLE ROW LEVEL SECURITY;
