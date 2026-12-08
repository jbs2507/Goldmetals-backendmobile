/* ============================================================
   M&M METALS GOLD S.A.S.
   BASE DE DATOS - POSTGRESQL (SUPABASE)
   FICHA M&M VERSION 3.2 (ALINEADA CON LA WEB goldmetals-web)
   ESTRUCTURA (SIN DATOS)

   Paso 1 de 2. Ejecutar UNA SOLA VEZ en una base vacia
   (SQL Editor de Supabase). Si las tablas ya existen, no la
   ejecutes de nuevo: fallara con "already exists".
   Despues: db/02_ajustes_y_datos_iniciales.sql
   ============================================================ */

SET search_path TO public;


/* ============================================================
   FUNCION AUXILIAR: row_version
   Reemplaza al ROWVERSION de SQL Server (concurrencia optimista).
   Se incrementa en cada UPDATE. El backend compara este numero.
   ============================================================ */

CREATE FUNCTION public.fn_actualizar_row_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.row_version := OLD.row_version + 1;
    RETURN NEW;
END;
$$;


/* ============================================================
   1. SEGURIDAD: ROLES, MODULOS, PRIVILEGIOS, DATOS SENSIBLES
   ============================================================ */

CREATE TABLE public.roles (
    id_rol        INT GENERATED ALWAYS AS IDENTITY,
    nombre        VARCHAR(80)  NOT NULL,
    descripcion   VARCHAR(255) NULL,
    sistema       BOOLEAN      NOT NULL DEFAULT FALSE,  -- TRUE = protegido (no se edita ni se inactiva)
    estado        VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_roles PRIMARY KEY (id_rol),
    CONSTRAINT UQ_roles_nombre UNIQUE (nombre),
    CONSTRAINT CK_roles_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
    CONSTRAINT CK_roles_sistema_activo CHECK (NOT sistema OR estado = 'ACTIVO')
);

CREATE TABLE public.modulos (
    id_modulo     INT GENERATED ALWAYS AS IDENTITY,
    nombre        VARCHAR(100) NOT NULL,
    grupo         VARCHAR(40)  NOT NULL,   -- Principal, Configuracion, Compras, Produccion, Ventas
    solo_ver      BOOLEAN      NOT NULL DEFAULT FALSE,  -- Dashboard: solo tiene VER
    descripcion   VARCHAR(255) NULL,

    CONSTRAINT PK_modulos PRIMARY KEY (id_modulo),
    CONSTRAINT UQ_modulos_nombre UNIQUE (nombre)
);

CREATE TABLE public.privilegios (
    id_privilegio INT GENERATED ALWAYS AS IDENTITY,
    nombre        VARCHAR(150) NOT NULL,   -- VER, CREAR, EDITAR, ELIMINAR, DESCARGAR

    CONSTRAINT PK_privilegios PRIMARY KEY (id_privilegio),
    CONSTRAINT UQ_privilegios_nombre UNIQUE (nombre)
);

CREATE TABLE public.rol_permiso (
    id_rol        INT NOT NULL,
    id_modulo     INT NOT NULL,
    id_privilegio INT NOT NULL,

    CONSTRAINT PK_rol_permiso PRIMARY KEY (id_rol, id_modulo, id_privilegio),
    CONSTRAINT FK_rol_permiso_rol        FOREIGN KEY (id_rol)        REFERENCES public.roles(id_rol),
    CONSTRAINT FK_rol_permiso_modulo     FOREIGN KEY (id_modulo)     REFERENCES public.modulos(id_modulo),
    CONSTRAINT FK_rol_permiso_privilegio FOREIGN KEY (id_privilegio) REFERENCES public.privilegios(id_privilegio)
);

CREATE TABLE public.datos_sensibles (
    id_dato_sensible INT GENERATED ALWAYS AS IDENTITY,
    nombre           VARCHAR(50)  NOT NULL,   -- PRECIOS, CANTIDADES, ESTADISTICAS
    descripcion      VARCHAR(255) NULL,

    CONSTRAINT PK_datos_sensibles PRIMARY KEY (id_dato_sensible),
    CONSTRAINT UQ_datos_sensibles_nombre UNIQUE (nombre)
);

CREATE TABLE public.rol_dato_sensible (
    id_rol           INT NOT NULL,
    id_dato_sensible INT NOT NULL,

    CONSTRAINT PK_rol_dato_sensible PRIMARY KEY (id_rol, id_dato_sensible),
    CONSTRAINT FK_rol_dato_rol    FOREIGN KEY (id_rol)           REFERENCES public.roles(id_rol),
    CONSTRAINT FK_rol_dato_sensib FOREIGN KEY (id_dato_sensible) REFERENCES public.datos_sensibles(id_dato_sensible)
);


/* ============================================================
   2. USUARIOS
   contrasena guarda el HASH (bcrypt/argon2), nunca texto plano.
   ============================================================ */

CREATE TABLE public.usuarios (
    id_usuario        INT GENERATED ALWAYS AS IDENTITY,
    correo            VARCHAR(150) NOT NULL,
    nombre_completo   VARCHAR(150) NOT NULL,
    telefono          VARCHAR(50)  NULL,
    contrasena        VARCHAR(255) NOT NULL,
    estado            VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',
    intentos_fallidos INT          NOT NULL DEFAULT 0,
    ultimo_acceso     TIMESTAMP(3) NULL,
    fecha_creacion    TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),

    CONSTRAINT PK_usuarios PRIMARY KEY (id_usuario),
    CONSTRAINT UQ_usuarios_correo UNIQUE (correo),
    CONSTRAINT CK_usuarios_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
    CONSTRAINT CK_usuarios_intentos CHECK (intentos_fallidos >= 0)
);

CREATE TABLE public.usuarios_roles (
    id_usuario INT NOT NULL,
    id_rol     INT NOT NULL,

    CONSTRAINT PK_usuarios_roles PRIMARY KEY (id_usuario, id_rol),
    CONSTRAINT FK_usuarios_roles_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT FK_usuarios_roles_rol     FOREIGN KEY (id_rol)     REFERENCES public.roles(id_rol)
);


/* ============================================================
   3. VERIFICACION Y RECUPERACION DE CONTRASENA
   ============================================================ */

CREATE TABLE public.verificacion_codigo (
    id_verificacion     INT GENERATED ALWAYS AS IDENTITY,
    correo              VARCHAR(150) NOT NULL,
    codigo_autorizacion VARCHAR(20)  NOT NULL,
    estado              VARCHAR(20)  NOT NULL DEFAULT 'PENDIENTE',
    intentos            INT          NOT NULL DEFAULT 0,
    fecha_creacion      TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    fecha_expiracion    TIMESTAMP(3) NOT NULL,

    CONSTRAINT PK_verificacion_codigo PRIMARY KEY (id_verificacion),
    CONSTRAINT CK_verif_estado CHECK (estado IN ('PENDIENTE','VERIFICADO')),
    CONSTRAINT CK_verif_intentos CHECK (intentos >= 0)
);

CREATE TABLE public.recuperacion_contrasena (
    id_recuperacion  INT GENERATED ALWAYS AS IDENTITY,
    id_usuario       INT          NOT NULL,
    token_hash       CHAR(64)     NOT NULL,
    fecha_creacion   TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    fecha_expiracion TIMESTAMP(3) NOT NULL,
    usado            BOOLEAN      NOT NULL DEFAULT FALSE,

    CONSTRAINT PK_recuperacion_contrasena PRIMARY KEY (id_recuperacion),
    CONSTRAINT UQ_recup_token UNIQUE (token_hash),
    CONSTRAINT FK_recup_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario)
);


/* ============================================================
   4. CATALOGOS: TIPOS DE IDENTIFICACION Y TIPOS DE DOCUMENTO
   ============================================================ */

CREATE TABLE public.tipos_identificacion (
    id_tipo_identificacion INT GENERATED ALWAYS AS IDENTITY,
    codigo                 VARCHAR(20)  NOT NULL,   -- NIT, CC, CE, TI, PASAPORTE, PEP, PPT, EXTRANJERO
    nombre                 VARCHAR(120) NOT NULL,

    CONSTRAINT PK_tipos_identificacion PRIMARY KEY (id_tipo_identificacion),
    CONSTRAINT UQ_tipos_identificacion_codigo UNIQUE (codigo),
    CONSTRAINT UQ_tipos_identificacion_nombre UNIQUE (nombre)
);

CREATE TABLE public.tipos_documento (
    id_tipo_documento INT GENERATED ALWAYS AS IDENTITY,
    nombre            VARCHAR(120) NOT NULL,

    CONSTRAINT PK_tipos_documento PRIMARY KEY (id_tipo_documento),
    CONSTRAINT UQ_tipos_documento_nombre UNIQUE (nombre)
);


/* ============================================================
   5. MINAS, ACOPIOS, INSUMOS
   ============================================================ */

CREATE TABLE public.minas (
    id_mina      INT GENERATED ALWAYS AS IDENTITY,
    nombre       VARCHAR(150) NOT NULL,
    departamento VARCHAR(80)  NULL,
    municipio    VARCHAR(80)  NULL,
    estado       VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_minas PRIMARY KEY (id_mina),
    CONSTRAINT UQ_minas_nombre UNIQUE (nombre),
    CONSTRAINT CK_minas_estado CHECK (estado IN ('ACTIVO','INACTIVO'))
);

CREATE TABLE public.acopios (
    id_acopio INT GENERATED ALWAYS AS IDENTITY,
    id_mina   INT          NOT NULL,
    nombre    VARCHAR(120) NOT NULL,
    direccion VARCHAR(255) NULL,
    estado    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_acopios PRIMARY KEY (id_acopio),
    CONSTRAINT UQ_acopios_mina_nombre UNIQUE (id_mina, nombre),
    CONSTRAINT FK_acopios_mina FOREIGN KEY (id_mina) REFERENCES public.minas(id_mina),
    CONSTRAINT CK_acopios_estado CHECK (estado IN ('ACTIVO','INACTIVO'))
);

/* Catalogo de insumos: oro y material polimetalico (arena).
   ORO solo en gramos ('g'); POLIMETALICO solo en 'g/t'. */
CREATE TABLE public.insumos (
    id_insumo     INT GENERATED ALWAYS AS IDENTITY,
    tipo_insumo   VARCHAR(30)  NOT NULL,
    nombre        VARCHAR(120) NOT NULL,
    unidad_medida VARCHAR(10)  NOT NULL,
    estado        VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_insumos PRIMARY KEY (id_insumo),
    CONSTRAINT UQ_insumos_tipo_nombre UNIQUE (tipo_insumo, nombre),
    CONSTRAINT CK_insumos_tipo   CHECK (tipo_insumo IN ('ORO','POLIMETALICO')),
    CONSTRAINT CK_insumos_unidad CHECK (
        (tipo_insumo = 'ORO'          AND unidad_medida = 'g')
        OR (tipo_insumo = 'POLIMETALICO' AND unidad_medida = 'g/t')
    ),
    CONSTRAINT CK_insumos_estado CHECK (estado IN ('ACTIVO','INACTIVO'))
);


/* ============================================================
   6. PROVEEDORES, CLIENTES, EMPLEADOS
   ============================================================ */

CREATE TABLE public.proveedores (
    id_proveedor           INT GENERATED ALWAYS AS IDENTITY,
    tipo_proveedor         VARCHAR(20)  NOT NULL,
    razon_social           VARCHAR(200) NOT NULL,
    id_tipo_identificacion INT          NULL,
    numero_documento       VARCHAR(60)  NULL,
    estado                 VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_proveedores PRIMARY KEY (id_proveedor),
    CONSTRAINT CK_proveedores_tipo   CHECK (tipo_proveedor IN ('NATURAL','JURIDICA')),
    CONSTRAINT CK_proveedores_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
    CONSTRAINT CK_proveedores_doc    CHECK (numero_documento IS NULL OR id_tipo_identificacion IS NOT NULL),
    CONSTRAINT FK_proveedores_tipo_ident FOREIGN KEY (id_tipo_identificacion)
        REFERENCES public.tipos_identificacion(id_tipo_identificacion)
);

CREATE UNIQUE INDEX UX_proveedores_documento
ON public.proveedores(id_tipo_identificacion, numero_documento)
WHERE numero_documento IS NOT NULL;

CREATE TABLE public.clientes (
    id_cliente             INT GENERATED ALWAYS AS IDENTITY,
    tipo_cliente           VARCHAR(20)  NOT NULL,
    nombre                 VARCHAR(200) NOT NULL,
    id_tipo_identificacion INT          NOT NULL,
    numero_documento       VARCHAR(60)  NOT NULL,
    representante_nombre   VARCHAR(150) NULL,
    representante_correo   VARCHAR(150) NULL,
    pais                   VARCHAR(80)  NOT NULL,
    telefono               VARCHAR(50)  NOT NULL,
    correo                 VARCHAR(150) NOT NULL,
    estado                 VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_clientes PRIMARY KEY (id_cliente),
    CONSTRAINT UQ_clientes_documento UNIQUE (id_tipo_identificacion, numero_documento),
    CONSTRAINT CK_clientes_tipo   CHECK (tipo_cliente IN ('NATURAL','JURIDICA')),
    CONSTRAINT CK_clientes_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
    CONSTRAINT CK_clientes_representante CHECK (
        tipo_cliente = 'JURIDICA'
        OR (representante_nombre IS NULL AND representante_correo IS NULL)
    ),
    CONSTRAINT FK_clientes_tipo_ident FOREIGN KEY (id_tipo_identificacion)
        REFERENCES public.tipos_identificacion(id_tipo_identificacion)
);

CREATE TABLE public.empleados (
    id_empleado            INT GENERATED ALWAYS AS IDENTITY,
    nombre_completo        VARCHAR(150) NOT NULL,
    id_tipo_identificacion INT          NULL,
    numero_documento       VARCHAR(60)  NULL,
    telefono               VARCHAR(50)  NULL,
    cargo                  VARCHAR(100) NULL,
    direccion              VARCHAR(255) NULL,
    correo                 VARCHAR(150) NULL,
    fecha_ingreso          DATE         NOT NULL,
    fecha_finalizacion     DATE         NULL,
    estado                 VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_empleados PRIMARY KEY (id_empleado),
    CONSTRAINT CK_empleados_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
    CONSTRAINT CK_empleados_doc    CHECK (numero_documento IS NULL OR id_tipo_identificacion IS NOT NULL),
    CONSTRAINT CK_empleados_fechas CHECK (fecha_finalizacion IS NULL OR fecha_finalizacion >= fecha_ingreso),
    CONSTRAINT CK_empleados_activo CHECK (estado = 'INACTIVO' OR fecha_finalizacion IS NULL),
    CONSTRAINT FK_empleados_tipo_ident FOREIGN KEY (id_tipo_identificacion)
        REFERENCES public.tipos_identificacion(id_tipo_identificacion)
);

CREATE UNIQUE INDEX UX_empleados_documento
ON public.empleados(id_tipo_identificacion, numero_documento)
WHERE numero_documento IS NOT NULL;


/* ============================================================
   7. PEDIDOS
   row_version: BIGINT que sube solo en cada UPDATE (trigger).
   Flujo: ABIERTO -> EN_PRODUCCION -> LISTO -> ENTREGADO;
   ANULADO se registra con motivo.
   ============================================================ */

CREATE TABLE public.pedidos (
    id_pedido               INT GENERATED ALWAYS AS IDENTITY,
    id_cliente              INT           NOT NULL,
    id_acopio               INT           NOT NULL,
    id_usuario              INT           NULL,   -- quien lo registro
    fecha_pedido            TIMESTAMP(3)  NOT NULL DEFAULT (timezone('utc', now())),
    fecha_entrega           DATE          NOT NULL,
    fecha_actualizacion     TIMESTAMP(3)  NULL,
    estado                  VARCHAR(30)   NOT NULL DEFAULT 'ABIERTO',
    moneda                  VARCHAR(10)   NOT NULL,
    tasa_cambio             NUMERIC(18,6) NULL,
    valor_total             NUMERIC(18,2) NOT NULL DEFAULT 0,
    valor_pagado            NUMERIC(18,2) NOT NULL DEFAULT 0,
    porcentaje_pago_inicial NUMERIC(5,4)  NOT NULL DEFAULT 0.9000,
    row_version             BIGINT        NOT NULL DEFAULT 1,

    CONSTRAINT PK_pedidos PRIMARY KEY (id_pedido),
    CONSTRAINT FK_pedidos_cliente FOREIGN KEY (id_cliente) REFERENCES public.clientes(id_cliente),
    CONSTRAINT FK_pedidos_acopio  FOREIGN KEY (id_acopio)  REFERENCES public.acopios(id_acopio),
    CONSTRAINT FK_pedidos_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_pedidos_estado CHECK (
        estado IN ('ABIERTO','EN_PRODUCCION','LISTO','ENTREGADO','ANULADO')
    ),
    CONSTRAINT CK_pedidos_moneda CHECK (moneda IN ('COP','USD')),
    CONSTRAINT CK_pedidos_tasa   CHECK (moneda = 'COP' OR tasa_cambio IS NOT NULL),
    CONSTRAINT CK_pedidos_tasa_pos CHECK (tasa_cambio IS NULL OR tasa_cambio > 0),
    CONSTRAINT CK_pedidos_valores  CHECK (valor_total >= 0 AND valor_pagado >= 0 AND valor_pagado <= valor_total),
    CONSTRAINT CK_pedidos_pct      CHECK (porcentaje_pago_inicial BETWEEN 0 AND 1),
    CONSTRAINT CK_pedidos_entrega  CHECK (fecha_entrega >= CAST(fecha_pedido AS DATE))
);

CREATE TRIGGER trg_pedidos_row_version
BEFORE UPDATE ON public.pedidos
FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_row_version();

CREATE TABLE public.detalles_pedido (
    id_detalle_pedido INT GENERATED ALWAYS AS IDENTITY,
    id_pedido         INT           NOT NULL,
    id_insumo         INT           NOT NULL,
    producto          VARCHAR(30)   NOT NULL,
    detalle_producto  VARCHAR(255)  NULL,
    cantidad          NUMERIC(18,6) NOT NULL,
    precio_unitario   NUMERIC(18,6) NOT NULL,
    valor_total       NUMERIC(18,2) GENERATED ALWAYS AS (ROUND(cantidad * precio_unitario, 2)) STORED,

    CONSTRAINT PK_detalles_pedido PRIMARY KEY (id_detalle_pedido),
    CONSTRAINT FK_detalles_pedido_pedido FOREIGN KEY (id_pedido) REFERENCES public.pedidos(id_pedido),
    CONSTRAINT FK_detalles_pedido_insumo FOREIGN KEY (id_insumo) REFERENCES public.insumos(id_insumo),
    CONSTRAINT CK_detalles_pedido_producto CHECK (producto IN ('ORO_LINGOTE','ARENAS_POLIMETALICAS')),
    CONSTRAINT CK_detalles_pedido_cant   CHECK (cantidad > 0),
    CONSTRAINT CK_detalles_pedido_precio CHECK (precio_unitario >= 0)
);

CREATE TABLE public.pagos_pedido (
    id_pago         INT GENERATED ALWAYS AS IDENTITY,
    id_pedido       INT           NOT NULL,
    id_usuario      INT           NULL,   -- quien registro el pago
    fecha_pago      TIMESTAMP(3)  NOT NULL DEFAULT (timezone('utc', now())),
    valor           NUMERIC(18,2) NOT NULL,
    cuenta_bancaria VARCHAR(50)   NULL,
    metodo_pago     VARCHAR(50)   NULL,
    referencia      VARCHAR(120)  NULL,

    CONSTRAINT PK_pagos_pedido PRIMARY KEY (id_pago),
    CONSTRAINT FK_pagos_pedido_pedido  FOREIGN KEY (id_pedido)  REFERENCES public.pedidos(id_pedido),
    CONSTRAINT FK_pagos_pedido_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_pagos_pedido_valor CHECK (valor > 0)
);

CREATE TABLE public.historial_pedido (
    id_historial INT GENERATED ALWAYS AS IDENTITY,
    id_pedido    INT          NOT NULL,
    estado       VARCHAR(30)  NOT NULL,
    fecha        TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    motivo       VARCHAR(255) NULL,
    id_usuario   INT          NULL,

    CONSTRAINT PK_historial_pedido PRIMARY KEY (id_historial),
    CONSTRAINT FK_hist_pedido_pedido  FOREIGN KEY (id_pedido)  REFERENCES public.pedidos(id_pedido),
    CONSTRAINT FK_hist_pedido_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_hist_pedido_estado CHECK (
        estado IN ('ABIERTO','EN_PRODUCCION','LISTO','ENTREGADO','ANULADO')
    )
);


/* ============================================================
   8. PRODUCCION
   ============================================================ */

CREATE TABLE public.ordenes_produccion (
    id_orden_produccion    INT GENERATED ALWAYS AS IDENTITY,
    id_detalle_pedido      INT          NOT NULL,
    estado                 VARCHAR(30)  NOT NULL DEFAULT 'PENDIENTE',
    fecha_inicio           DATE         NOT NULL DEFAULT (timezone('utc', now())::date),
    fecha_entrega_estimada DATE         NOT NULL,
    fecha_finalizacion     TIMESTAMP(3) NULL,

    CONSTRAINT PK_ordenes_produccion PRIMARY KEY (id_orden_produccion),
    CONSTRAINT UQ_ordenes_produccion_detalle UNIQUE (id_detalle_pedido),
    CONSTRAINT FK_ordenes_produccion_detalle FOREIGN KEY (id_detalle_pedido) REFERENCES public.detalles_pedido(id_detalle_pedido),
    CONSTRAINT CK_ordenes_estado CHECK (estado IN ('PENDIENTE','EN_PROCESO','FINALIZADA','ANULADA')),
    CONSTRAINT CK_ordenes_fechas CHECK (fecha_entrega_estimada >= fecha_inicio),
    CONSTRAINT CK_ordenes_finalizacion CHECK (estado <> 'FINALIZADA' OR fecha_finalizacion IS NOT NULL)
);

CREATE TABLE public.registros_produccion (
    id_registro         INT GENERATED ALWAYS AS IDENTITY,
    id_orden_produccion INT           NOT NULL,
    id_empleado         INT           NULL,
    id_acopio           INT           NOT NULL,
    id_insumo           INT           NOT NULL,
    id_mina             INT           NULL,
    fecha_produccion    DATE          NOT NULL,
    cantidad_producida  NUMERIC(18,6) NOT NULL,

    CONSTRAINT PK_registros_produccion PRIMARY KEY (id_registro),
    CONSTRAINT FK_registros_orden    FOREIGN KEY (id_orden_produccion) REFERENCES public.ordenes_produccion(id_orden_produccion),
    CONSTRAINT FK_registros_empleado FOREIGN KEY (id_empleado)         REFERENCES public.empleados(id_empleado),
    CONSTRAINT FK_registros_acopio   FOREIGN KEY (id_acopio)           REFERENCES public.acopios(id_acopio),
    CONSTRAINT FK_registros_insumo   FOREIGN KEY (id_insumo)           REFERENCES public.insumos(id_insumo),
    CONSTRAINT FK_registros_mina     FOREIGN KEY (id_mina)             REFERENCES public.minas(id_mina),
    CONSTRAINT CK_registros_cantidad CHECK (cantidad_producida > 0)
);

CREATE TABLE public.historial_produccion (
    id_historial        INT GENERATED ALWAYS AS IDENTITY,
    id_orden_produccion INT          NOT NULL,
    estado              VARCHAR(30)  NOT NULL,
    fecha               TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    motivo              VARCHAR(255) NULL,
    id_usuario          INT          NULL,

    CONSTRAINT PK_historial_produccion PRIMARY KEY (id_historial),
    CONSTRAINT FK_hist_prod_orden   FOREIGN KEY (id_orden_produccion) REFERENCES public.ordenes_produccion(id_orden_produccion),
    CONSTRAINT FK_hist_prod_usuario FOREIGN KEY (id_usuario)          REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_hist_prod_estado CHECK (estado IN ('PENDIENTE','EN_PROCESO','FINALIZADA','ANULADA'))
);


/* ============================================================
   9. COMPRAS
   ============================================================ */

CREATE TABLE public.compras (
    id_compra           INT GENERATED ALWAYS AS IDENTITY,
    id_acopio           INT           NOT NULL,
    id_proveedor        INT           NOT NULL,
    id_usuario          INT           NULL,   -- quien la registro
    fecha_compra        TIMESTAMP(3)  NOT NULL DEFAULT (timezone('utc', now())),
    estado              VARCHAR(30)   NOT NULL DEFAULT 'REGISTRADA',
    moneda              VARCHAR(10)   NOT NULL,
    tasa_cambio         NUMERIC(18,6) NULL,
    valor_total         NUMERIC(18,2) NULL,
    fecha_actualizacion TIMESTAMP(3)  NULL,
    row_version         BIGINT        NOT NULL DEFAULT 1,

    CONSTRAINT PK_compras PRIMARY KEY (id_compra),
    CONSTRAINT FK_compras_acopio    FOREIGN KEY (id_acopio)    REFERENCES public.acopios(id_acopio),
    CONSTRAINT FK_compras_proveedor FOREIGN KEY (id_proveedor) REFERENCES public.proveedores(id_proveedor),
    CONSTRAINT FK_compras_usuario   FOREIGN KEY (id_usuario)   REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_compras_estado CHECK (estado IN ('REGISTRADA','APROBADA','ANULADA')),
    CONSTRAINT CK_compras_moneda CHECK (moneda IN ('COP','USD')),
    CONSTRAINT CK_compras_tasa   CHECK (moneda = 'COP' OR tasa_cambio IS NOT NULL),
    CONSTRAINT CK_compras_tasa_pos CHECK (tasa_cambio IS NULL OR tasa_cambio > 0),
    CONSTRAINT CK_compras_valor  CHECK (valor_total IS NULL OR valor_total >= 0)
);

CREATE TRIGGER trg_compras_row_version
BEFORE UPDATE ON public.compras
FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_row_version();

CREATE TABLE public.detalles_compra (
    id_detalle_compra INT GENERATED ALWAYS AS IDENTITY,
    id_compra         INT           NOT NULL,
    id_insumo         INT           NOT NULL,
    id_mina           INT           NULL,
    peso              NUMERIC(18,6) NOT NULL,
    ley               NUMERIC(10,6) NULL,      -- porcentaje 0-100
    precio_unitario   NUMERIC(18,6) NULL,
    valor_regalias    NUMERIC(18,2) NULL,
    valor_total       NUMERIC(18,2) NULL,

    CONSTRAINT PK_detalles_compra PRIMARY KEY (id_detalle_compra),
    CONSTRAINT FK_detalles_compra_compra FOREIGN KEY (id_compra) REFERENCES public.compras(id_compra),
    CONSTRAINT FK_detalles_compra_insumo FOREIGN KEY (id_insumo) REFERENCES public.insumos(id_insumo),
    CONSTRAINT FK_detalles_compra_mina   FOREIGN KEY (id_mina)   REFERENCES public.minas(id_mina),
    CONSTRAINT CK_detalles_compra_peso   CHECK (peso > 0),
    CONSTRAINT CK_detalles_compra_ley    CHECK (ley IS NULL OR ley BETWEEN 0 AND 100),
    CONSTRAINT CK_detalles_compra_precio CHECK (precio_unitario IS NULL OR precio_unitario >= 0),
    CONSTRAINT CK_detalles_compra_valores CHECK (
        (valor_regalias IS NULL OR valor_regalias >= 0) AND (valor_total IS NULL OR valor_total >= 0)
    )
);

CREATE TABLE public.historial_compra (
    id_historial INT GENERATED ALWAYS AS IDENTITY,
    id_compra    INT          NOT NULL,
    estado       VARCHAR(30)  NOT NULL,
    fecha        TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    motivo       VARCHAR(255) NULL,
    id_usuario   INT          NULL,

    CONSTRAINT PK_historial_compra PRIMARY KEY (id_historial),
    CONSTRAINT FK_hist_compra_compra  FOREIGN KEY (id_compra)  REFERENCES public.compras(id_compra),
    CONSTRAINT FK_hist_compra_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_hist_compra_estado CHECK (estado IN ('REGISTRADA','APROBADA','ANULADA'))
);


/* ============================================================
   10. VENTAS
   Origen DIRECTA (oro sin procesar, sin pedido) o PEDIDO.
   ley (g/t) obligatoria solo para arenas.
   ============================================================ */

CREATE TABLE public.ventas (
    id_venta                  INT GENERATED ALWAYS AS IDENTITY,
    origen                    VARCHAR(20)   NOT NULL,
    id_pedido                 INT           NULL,
    id_cliente                INT           NOT NULL,
    id_acopio                 INT           NOT NULL,
    id_insumo                 INT           NOT NULL,
    id_usuario                INT           NULL,   -- quien la registro
    tipo_material             VARCHAR(30)   NOT NULL,
    cantidad                  NUMERIC(18,6) NOT NULL,   -- unidad = la del insumo (g o g/t)
    ley                       NUMERIC(18,6) NULL,       -- gramos por tonelada
    precio                    NUMERIC(18,2) NOT NULL,
    moneda                    VARCHAR(10)   NOT NULL,
    tasa_cambio               NUMERIC(18,6) NULL,
    fecha_venta               DATE          NOT NULL,
    estado                    VARCHAR(20)   NOT NULL DEFAULT 'REGISTRADA',
    pais_destino              VARCHAR(80)   NOT NULL,
    direccion_puerto          VARCHAR(255)  NOT NULL,
    contacto_entrega_nombre   VARCHAR(150)  NOT NULL,
    contacto_entrega_telefono VARCHAR(50)   NOT NULL,
    encargado_transporte      VARCHAR(150)  NULL,
    placa_vehiculo            VARCHAR(30)   NULL,
    pago_completo             BOOLEAN       NOT NULL DEFAULT FALSE,
    produccion_lista          BOOLEAN       NOT NULL DEFAULT FALSE,
    fecha_actualizacion       TIMESTAMP(3)  NULL,
    row_version               BIGINT        NOT NULL DEFAULT 1,

    CONSTRAINT PK_ventas PRIMARY KEY (id_venta),
    CONSTRAINT FK_ventas_pedido  FOREIGN KEY (id_pedido)  REFERENCES public.pedidos(id_pedido),
    CONSTRAINT FK_ventas_cliente FOREIGN KEY (id_cliente) REFERENCES public.clientes(id_cliente),
    CONSTRAINT FK_ventas_acopio  FOREIGN KEY (id_acopio)  REFERENCES public.acopios(id_acopio),
    CONSTRAINT FK_ventas_insumo  FOREIGN KEY (id_insumo)  REFERENCES public.insumos(id_insumo),
    CONSTRAINT FK_ventas_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_ventas_origen   CHECK (origen IN ('DIRECTA','PEDIDO')),
    CONSTRAINT CK_ventas_origen_pedido CHECK (
        (origen = 'DIRECTA' AND id_pedido IS NULL)
        OR (origen = 'PEDIDO' AND id_pedido IS NOT NULL)
    ),
    CONSTRAINT CK_ventas_material CHECK (tipo_material IN ('ORO_LINGOTE','ARENAS_POLIMETALICAS')),
    CONSTRAINT CK_ventas_directa_oro CHECK (origen = 'PEDIDO' OR tipo_material = 'ORO_LINGOTE'),
    CONSTRAINT CK_ventas_ley CHECK (
        (tipo_material = 'ARENAS_POLIMETALICAS' AND ley IS NOT NULL AND ley > 0)
        OR (tipo_material = 'ORO_LINGOTE' AND ley IS NULL)
    ),
    CONSTRAINT CK_ventas_cantidad CHECK (cantidad > 0),
    CONSTRAINT CK_ventas_precio   CHECK (precio >= 0),
    CONSTRAINT CK_ventas_moneda   CHECK (moneda IN ('COP','USD')),
    CONSTRAINT CK_ventas_tasa     CHECK (moneda = 'COP' OR tasa_cambio IS NOT NULL),
    CONSTRAINT CK_ventas_tasa_pos CHECK (tasa_cambio IS NULL OR tasa_cambio > 0),
    CONSTRAINT CK_ventas_estado   CHECK (estado IN ('REGISTRADA','DESPACHADA','ENTREGADA','ANULADA')),
    CONSTRAINT CK_ventas_transporte CHECK (
        (encargado_transporte IS NULL AND placa_vehiculo IS NULL)
        OR (pago_completo AND produccion_lista)
    )
);

CREATE TRIGGER trg_ventas_row_version
BEFORE UPDATE ON public.ventas
FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_row_version();

/* Un pedido puede tener varias ventas vigentes (una por material: oro y arenas, o ventas parciales); el servicio valida que no se
   venda mas de lo pedido. Por eso es un indice normal y no unico (ver db/16_ventas_varias_por_pedido.sql). */
CREATE INDEX IX_ventas_pedido
ON public.ventas(id_pedido)
WHERE id_pedido IS NOT NULL AND estado <> 'ANULADA';

CREATE TABLE public.historial_venta (
    id_historial INT GENERATED ALWAYS AS IDENTITY,
    id_venta     INT          NOT NULL,
    estado       VARCHAR(20)  NOT NULL,
    fecha        TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    motivo       VARCHAR(255) NULL,
    id_usuario   INT          NULL,

    CONSTRAINT PK_historial_venta PRIMARY KEY (id_historial),
    CONSTRAINT FK_hist_venta_venta   FOREIGN KEY (id_venta)   REFERENCES public.ventas(id_venta),
    CONSTRAINT FK_hist_venta_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_hist_venta_estado CHECK (estado IN ('REGISTRADA','DESPACHADA','ENTREGADA','ANULADA'))
);


/* ============================================================
   11. MOVIMIENTOS DE INVENTARIO
     ENTRADA_COMPRA, ENTRADA_PRODUCCION, AJUSTE_ENTRADA -> suman stock fisico
     SALIDA_VENTA, AJUSTE_SALIDA                         -> restan stock fisico
     RESERVA / LIBERACION                                -> solo stock reservado
   ============================================================ */

CREATE TABLE public.movimientos_inventario (
    id_movimiento       INT GENERATED ALWAYS AS IDENTITY,
    id_acopio           INT           NOT NULL,
    id_insumo           INT           NOT NULL,
    id_mina             INT           NULL,
    id_usuario          INT           NULL,
    tipo_movimiento     VARCHAR(30)   NOT NULL,
    fecha_movimiento    TIMESTAMP(3)  NOT NULL DEFAULT (timezone('utc', now())),
    cantidad            NUMERIC(18,6) NOT NULL,
    id_compra           INT           NULL,
    id_venta            INT           NULL,
    id_pedido           INT           NULL,
    id_orden_produccion INT           NULL,
    estado              VARCHAR(20)   NOT NULL DEFAULT 'VIGENTE',
    motivo_anulacion    VARCHAR(255)  NULL,

    CONSTRAINT PK_movimientos_inventario PRIMARY KEY (id_movimiento),
    CONSTRAINT FK_mov_acopio  FOREIGN KEY (id_acopio)  REFERENCES public.acopios(id_acopio),
    CONSTRAINT FK_mov_insumo  FOREIGN KEY (id_insumo)  REFERENCES public.insumos(id_insumo),
    CONSTRAINT FK_mov_mina    FOREIGN KEY (id_mina)    REFERENCES public.minas(id_mina),
    CONSTRAINT FK_mov_usuario FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario),
    CONSTRAINT FK_mov_compra  FOREIGN KEY (id_compra)  REFERENCES public.compras(id_compra),
    CONSTRAINT FK_mov_venta   FOREIGN KEY (id_venta)   REFERENCES public.ventas(id_venta),
    CONSTRAINT FK_mov_pedido  FOREIGN KEY (id_pedido)  REFERENCES public.pedidos(id_pedido),
    CONSTRAINT FK_mov_orden   FOREIGN KEY (id_orden_produccion) REFERENCES public.ordenes_produccion(id_orden_produccion),
    CONSTRAINT CK_mov_tipo CHECK (
        tipo_movimiento IN (
            'ENTRADA_COMPRA','ENTRADA_PRODUCCION','SALIDA_VENTA',
            'AJUSTE_ENTRADA','AJUSTE_SALIDA','RESERVA','LIBERACION'
        )
    ),
    CONSTRAINT CK_mov_cantidad CHECK (cantidad > 0),
    CONSTRAINT CK_mov_estado   CHECK (estado IN ('VIGENTE','ANULADO')),
    CONSTRAINT CK_mov_motivo   CHECK (estado = 'VIGENTE' OR motivo_anulacion IS NOT NULL),
    CONSTRAINT CK_mov_referencia CHECK (
        (tipo_movimiento <> 'ENTRADA_COMPRA'      OR id_compra IS NOT NULL)
        AND (tipo_movimiento <> 'SALIDA_VENTA'    OR id_venta IS NOT NULL)
        AND (tipo_movimiento <> 'ENTRADA_PRODUCCION' OR id_orden_produccion IS NOT NULL)
        AND (tipo_movimiento NOT IN ('RESERVA','LIBERACION') OR id_pedido IS NOT NULL)
    )
);


/* ============================================================
   12. DOCUMENTOS (archivos de cualquier modulo)
   Cada documento pertenece a UNA sola cosa.
   ============================================================ */

CREATE TABLE public.documentos (
    id_documento      INT GENERATED ALWAYS AS IDENTITY,
    id_tipo_documento INT          NOT NULL,
    id_compra         INT          NULL,
    id_pedido         INT          NULL,
    id_pago           INT          NULL,
    id_venta          INT          NULL,
    id_cliente        INT          NULL,
    id_proveedor      INT          NULL,
    id_usuario        INT          NULL,   -- quien lo cargo
    nombre_archivo    VARCHAR(255) NULL,
    url_archivo       VARCHAR(500) NULL,
    fecha_emision     DATE         NULL,
    fecha_carga       TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
    estado            VARCHAR(20)  NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT PK_documentos PRIMARY KEY (id_documento),
    CONSTRAINT FK_documentos_tipo      FOREIGN KEY (id_tipo_documento) REFERENCES public.tipos_documento(id_tipo_documento),
    CONSTRAINT FK_documentos_compra    FOREIGN KEY (id_compra)         REFERENCES public.compras(id_compra),
    CONSTRAINT FK_documentos_pedido    FOREIGN KEY (id_pedido)         REFERENCES public.pedidos(id_pedido),
    CONSTRAINT FK_documentos_pago      FOREIGN KEY (id_pago)           REFERENCES public.pagos_pedido(id_pago),
    CONSTRAINT FK_documentos_venta     FOREIGN KEY (id_venta)          REFERENCES public.ventas(id_venta),
    CONSTRAINT FK_documentos_cliente   FOREIGN KEY (id_cliente)        REFERENCES public.clientes(id_cliente),
    CONSTRAINT FK_documentos_proveedor FOREIGN KEY (id_proveedor)      REFERENCES public.proveedores(id_proveedor),
    CONSTRAINT FK_documentos_usuario   FOREIGN KEY (id_usuario)        REFERENCES public.usuarios(id_usuario),
    CONSTRAINT CK_documentos_estado  CHECK (estado IN ('ACTIVO','REEMPLAZADO','ELIMINADO')),
    CONSTRAINT CK_documentos_dueno   CHECK (
        num_nonnulls(id_compra, id_pedido, id_pago, id_venta, id_cliente, id_proveedor) = 1
    )
);


/* ============================================================
   13. INDICES
   Postgres tampoco crea indices automaticos para las FK.
   ============================================================ */

-- Seguridad
CREATE INDEX IX_rol_permiso_modulo      ON public.rol_permiso(id_modulo);
CREATE INDEX IX_rol_permiso_privilegio  ON public.rol_permiso(id_privilegio);
CREATE INDEX IX_rol_dato_sensible       ON public.rol_dato_sensible(id_dato_sensible);
CREATE INDEX IX_usuarios_roles_rol      ON public.usuarios_roles(id_rol);
CREATE INDEX IX_verificacion_correo     ON public.verificacion_codigo(correo, estado);
CREATE INDEX IX_recuperacion_usuario    ON public.recuperacion_contrasena(id_usuario);

-- Terceros y origenes
CREATE INDEX IX_clientes_nombre         ON public.clientes(nombre);
CREATE INDEX IX_proveedores_razon       ON public.proveedores(razon_social);
CREATE INDEX IX_empleados_estado        ON public.empleados(estado);

-- Pedidos
CREATE INDEX IX_pedidos_cliente_fecha   ON public.pedidos(id_cliente, fecha_pedido);
CREATE INDEX IX_pedidos_acopio          ON public.pedidos(id_acopio);
CREATE INDEX IX_pedidos_estado          ON public.pedidos(estado);
CREATE INDEX IX_pedidos_usuario         ON public.pedidos(id_usuario);
CREATE INDEX IX_detalles_pedido_pedido  ON public.detalles_pedido(id_pedido);
CREATE INDEX IX_detalles_pedido_insumo  ON public.detalles_pedido(id_insumo);
CREATE INDEX IX_pagos_pedido_pedido     ON public.pagos_pedido(id_pedido);
CREATE INDEX IX_hist_pedido_pedido      ON public.historial_pedido(id_pedido, fecha);

-- Produccion
CREATE INDEX IX_ordenes_estado          ON public.ordenes_produccion(estado);
CREATE INDEX IX_registros_orden_fecha   ON public.registros_produccion(id_orden_produccion, fecha_produccion);
CREATE INDEX IX_registros_acopio        ON public.registros_produccion(id_acopio);
CREATE INDEX IX_registros_insumo        ON public.registros_produccion(id_insumo);
CREATE INDEX IX_registros_mina          ON public.registros_produccion(id_mina);
CREATE INDEX IX_registros_empleado      ON public.registros_produccion(id_empleado);
CREATE INDEX IX_hist_prod_orden         ON public.historial_produccion(id_orden_produccion, fecha);

-- Compras
CREATE INDEX IX_compras_proveedor_fecha ON public.compras(id_proveedor, fecha_compra);
CREATE INDEX IX_compras_acopio          ON public.compras(id_acopio);
CREATE INDEX IX_detalles_compra_compra  ON public.detalles_compra(id_compra);
CREATE INDEX IX_detalles_compra_insumo  ON public.detalles_compra(id_insumo);
CREATE INDEX IX_detalles_compra_mina    ON public.detalles_compra(id_mina);
CREATE INDEX IX_hist_compra_compra      ON public.historial_compra(id_compra, fecha);

-- Ventas
CREATE INDEX IX_ventas_cliente_fecha    ON public.ventas(id_cliente, fecha_venta);
CREATE INDEX IX_ventas_acopio           ON public.ventas(id_acopio);
CREATE INDEX IX_ventas_insumo           ON public.ventas(id_insumo);
CREATE INDEX IX_ventas_estado           ON public.ventas(estado);
CREATE INDEX IX_hist_venta_venta        ON public.historial_venta(id_venta, fecha);

-- Inventario
CREATE INDEX IX_acopios_mina            ON public.acopios(id_mina);
CREATE INDEX IX_mov_acopio_insumo_fecha ON public.movimientos_inventario(id_acopio, id_insumo, fecha_movimiento);
CREATE INDEX IX_mov_insumo              ON public.movimientos_inventario(id_insumo);
CREATE INDEX IX_mov_mina                ON public.movimientos_inventario(id_mina);
CREATE INDEX IX_mov_compra              ON public.movimientos_inventario(id_compra);
CREATE INDEX IX_mov_venta               ON public.movimientos_inventario(id_venta);
CREATE INDEX IX_mov_pedido              ON public.movimientos_inventario(id_pedido);
CREATE INDEX IX_mov_orden               ON public.movimientos_inventario(id_orden_produccion);

-- Documentos
CREATE INDEX IX_documentos_compra       ON public.documentos(id_compra);
CREATE INDEX IX_documentos_pedido       ON public.documentos(id_pedido);
CREATE INDEX IX_documentos_pago         ON public.documentos(id_pago);
CREATE INDEX IX_documentos_venta        ON public.documentos(id_venta);
CREATE INDEX IX_documentos_cliente      ON public.documentos(id_cliente);
CREATE INDEX IX_documentos_proveedor    ON public.documentos(id_proveedor);
CREATE INDEX IX_documentos_tipo         ON public.documentos(id_tipo_documento);


/* ============================================================
   14. VISTAS
   ============================================================ */

/* Stock por acopio e insumo. Ignora los movimientos ANULADOS. */
CREATE VIEW public.vw_stock_inventario
AS
SELECT
    m.id_acopio,
    m.id_insumo,
    SUM(CASE
            WHEN m.tipo_movimiento IN ('ENTRADA_COMPRA','ENTRADA_PRODUCCION','AJUSTE_ENTRADA') THEN  m.cantidad
            WHEN m.tipo_movimiento IN ('SALIDA_VENTA','AJUSTE_SALIDA')                         THEN -m.cantidad
            ELSE 0
        END) AS stock_fisico,
    SUM(CASE
            WHEN m.tipo_movimiento = 'RESERVA'    THEN  m.cantidad
            WHEN m.tipo_movimiento = 'LIBERACION' THEN -m.cantidad
            ELSE 0
        END) AS stock_reservado,
    SUM(CASE
            WHEN m.tipo_movimiento IN ('ENTRADA_COMPRA','ENTRADA_PRODUCCION','AJUSTE_ENTRADA') THEN  m.cantidad
            WHEN m.tipo_movimiento IN ('SALIDA_VENTA','AJUSTE_SALIDA')                         THEN -m.cantidad
            WHEN m.tipo_movimiento = 'RESERVA'                                                 THEN -m.cantidad
            WHEN m.tipo_movimiento = 'LIBERACION'                                              THEN  m.cantidad
            ELSE 0
        END) AS stock_disponible
FROM public.movimientos_inventario AS m
WHERE m.estado = 'VIGENTE'
GROUP BY m.id_acopio, m.id_insumo;

/* Listado del modulo Produccion: orden + cliente, pedido, mina y monto (en COP). */
CREATE VIEW public.vw_produccion_listado
AS
SELECT
    o.id_orden_produccion,
    o.estado,
    o.fecha_inicio            AS fecha_produccion,
    o.fecha_entrega_estimada,
    o.fecha_finalizacion,
    p.id_pedido,
    'PED-' || LPAD(p.id_pedido::text, 3, '0') AS codigo_pedido,
    c.id_cliente,
    c.nombre                  AS cliente,
    a.id_acopio,
    a.nombre                  AS acopio,
    mi.id_mina,
    mi.nombre                 AS mina,
    i.id_insumo,
    i.tipo_insumo,
    i.nombre                  AS insumo,
    d.cantidad,
    i.unidad_medida,
    CAST(ROUND(d.valor_total * CASE WHEN p.moneda = 'USD' THEN p.tasa_cambio ELSE 1 END, 0) AS NUMERIC(18,0)) AS monto_cop
FROM public.ordenes_produccion AS o
INNER JOIN public.detalles_pedido AS d  ON d.id_detalle_pedido = o.id_detalle_pedido
INNER JOIN public.pedidos         AS p  ON p.id_pedido   = d.id_pedido
INNER JOIN public.clientes        AS c  ON c.id_cliente  = p.id_cliente
INNER JOIN public.acopios         AS a  ON a.id_acopio   = p.id_acopio
INNER JOIN public.minas           AS mi ON mi.id_mina    = a.id_mina
INNER JOIN public.insumos         AS i  ON i.id_insumo   = d.id_insumo;
