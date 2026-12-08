/* ============================================================
   09. CONTRATOS DE COLABORACION DE LOS CLIENTES
   - clientes: tres datos que el contrato necesita y la ficha no tenia
     (ciudad de domicilio, direccion y cedula del representante legal).
   - contratos_cliente: cada contrato generado por el sistema, con
     una copia de los datos con los que se genero (snapshot) y su
     estado: GENERADO -> EN_NOTARIA -> FIRMADO (o REEMPLAZADO si se
     genero uno nuevo antes de firmar).
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema (no borra ni modifica datos).
   ============================================================ */
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS ciudad                 VARCHAR(80)  NULL;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS direccion              VARCHAR(200) NULL;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS representante_documento VARCHAR(30) NULL;

CREATE TABLE IF NOT EXISTS public.contratos_cliente (
    id_contrato       INT GENERATED ALWAYS AS IDENTITY,
    id_cliente        INT          NOT NULL,
    estado            VARCHAR(20)  NOT NULL DEFAULT 'GENERADO',
    fecha_contrato    DATE         NOT NULL,
    plantilla_version VARCHAR(20)  NOT NULL,
    datos             JSONB        NOT NULL,
    id_usuario_genera INT          NULL,
    fecha_generacion  TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    fecha_notaria     TIMESTAMP(3) NULL,
    fecha_firma       TIMESTAMP(3) NULL,
    id_documento      INT          NULL,

    CONSTRAINT PK_contratos_cliente PRIMARY KEY (id_contrato),
    CONSTRAINT FK_contratos_cliente_cliente FOREIGN KEY (id_cliente) REFERENCES public.clientes(id_cliente),
    CONSTRAINT FK_contratos_cliente_usuario FOREIGN KEY (id_usuario_genera) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT FK_contratos_cliente_documento FOREIGN KEY (id_documento) REFERENCES public.documentos(id_documento),
    CONSTRAINT CK_contratos_cliente_estado CHECK (estado IN ('GENERADO','EN_NOTARIA','FIRMADO','REEMPLAZADO'))
);

CREATE INDEX IF NOT EXISTS IX_contratos_cliente_cliente ON public.contratos_cliente(id_cliente);

-- Igual que el resto de tablas: sin acceso por la API publica de Supabase.
ALTER TABLE public.contratos_cliente ENABLE ROW LEVEL SECURITY;
