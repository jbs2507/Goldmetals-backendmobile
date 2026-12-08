/* ============================================================
   17. CONFIRMACION DE CORREO DE LOS EMPLEADOS CON ACCESO
   Usa la tabla verificacion_codigo (ya viene en 01_estructura.sql).
   Es opcional ejecutarlo: solo crea la tabla y su indice si faltaran.
   Se puede repetir sin problema (no borra ni modifica datos).

   Como funciona:
   - Al registrar un empleado con acceso, su usuario nace INACTIVO y se guarda aqui una fila
     PENDIENTE con el codigo de 6 digitos que se le envia al correo.
   - Al escribir el codigo correcto la fila pasa a VERIFICADO y el usuario queda ACTIVO.
   ============================================================ */
CREATE TABLE IF NOT EXISTS public.verificacion_codigo (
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

CREATE INDEX IF NOT EXISTS IX_verificacion_correo ON public.verificacion_codigo(correo, estado);
