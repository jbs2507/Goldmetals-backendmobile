/* ============================================================
   05. CONTENIDO DE LOS DOCUMENTOS (PDF)
   La tabla documentos guarda el registro de cada archivo; aqui
   van sus bytes (aparte, para que los listados no los arrastren).
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema (no borra ni modifica datos).
   ============================================================ */
CREATE TABLE IF NOT EXISTS public.documentos_archivo (
    id_documento INT          NOT NULL PRIMARY KEY
        REFERENCES public.documentos(id_documento) ON DELETE CASCADE,
    contenido    BYTEA        NOT NULL,
    tamano       INT          NOT NULL,
    mime         VARCHAR(100) NOT NULL DEFAULT 'application/pdf'
);

-- Igual que el resto de tablas: sin acceso por la API publica de Supabase.
ALTER TABLE public.documentos_archivo ENABLE ROW LEVEL SECURITY;
