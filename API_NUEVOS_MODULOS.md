# Módulos agregados al backend

Todos usan el mismo token JWT (`Authorization: Bearer <token>`) y el mismo formato de errores del resto de la API.
El permiso de cada ruta es `modulo.accion` (el mismo sistema de roles que ya existe).

## Módulos de catálogo: proveedores, clientes, empleados, insumos

Las cuatro rutas base son `/api/proveedores`, `/api/clientes`, `/api/empleados` y `/api/insumos`, y todas tienen estas rutas:

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `GET /` | `ver` | Listar. Admite `?buscar=` (sin tildes ni mayúsculas), `?estado=ACTIVO\|INACTIVO` y los filtros de cada módulo |
| `GET /resumen` | `ver` | Tarjetas de arriba: `total`, `activos`, `inactivos` (y conteo por tipo) |
| `GET /exportar` | `descargar` | CSV (abre bien en Excel) con los mismos filtros que el listado |
| `GET /:id` | `ver` | Consultar uno |
| `POST /` | `crear` | Crear |
| `PUT /:id` | `editar` | Editar. Solo envías lo que cambia; lo demás se conserva |
| `PATCH /:id/estado` | `editar` | `{ estado? }`; sin estado alterna ACTIVO/INACTIVO |
| `DELETE /:id` | `eliminar` | 409 si ya tiene registros asociados (compras, pedidos...): ahí se inactiva |

### Campos y filtros de cada módulo

| Módulo | Campos al crear | Filtros extra |
|---|---|---|
| Proveedores | `tipo_proveedor` (NATURAL/JURIDICA), `razon_social`, `tipo_documento?`, `numero_documento?` | `tipo_proveedor`, `tipo_documento` |
| Clientes | `tipo_cliente`, `nombre`, `tipo_documento`, `numero_documento`, `pais`, `telefono`, `correo`, `representante_nombre?`, `representante_correo?` (solo jurídicas) | `tipo_cliente`, `tipo_documento`, `pais` |
| Empleados | `nombre_completo`, `fecha_ingreso` (AAAA-MM-DD), `tipo_documento?`, `numero_documento?`, `telefono?`, `cargo?`, `direccion?`, `correo?`, `fecha_finalizacion?` | `cargo`, `tipo_documento` |
| Insumos | `tipo_insumo` (ORO/POLIMETALICO), `nombre` | `tipo_insumo` |

Reglas que ya valida la API (las mismas de la web y de las restricciones de la base):

- **Documento:** jurídica → `NIT` o `EXTRANJERO`; natural → `CC`, `CE`, `PASAPORTE`, `PEP` o `PPT`. `NIT`, `CC`, `CE` y `TI` solo llevan números (y guion). El par tipo + número no se repite.
- **Insumos:** la unidad sale sola del tipo (oro en `g`, polimetálico en `g/t`). El nombre no se repite dentro del mismo tipo.
- **Empleados:** las fechas deben existir en el calendario y no pueden ser posteriores a hoy, la finalización no puede ser anterior al ingreso, y un empleado activo no tiene fecha de finalización. Si al editar le pones fecha de finalización, queda INACTIVO; al reactivarlo, se borra.
- Las respuestas incluyen `tipo_documento` (código) y `tipo_documento_nombre` además del id.

## Catálogos

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `GET /api/catalogos/tipos-identificacion` | sesión | Tipos de documento. `?persona=NATURAL\|JURIDICA` deja solo los que admite ese tipo |

La primera vez que se usa, la API completa el catálogo si falta alguno (solo agrega; nunca modifica ni borra).
`db/03_tipos_identificacion.sql` hace lo mismo a mano y es opcional.

## Dashboard

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `GET /api/dashboard/resumen` | `dashboard.ver` + `datos.estadisticas` | Totales y activos de usuarios, clientes, proveedores, empleados e insumos (oro y polimetálicos) |

## Cómo está hecho

Mismas capas del resto del proyecto (`Ruta → Controller → Service → Model`). Para no repetir código, los cuatro módulos
comparten `services/crudService.js`, `controllers/crudController.js` y `routes/crudRoutes.js`; cada módulo solo define
sus validaciones, sus filtros y sus columnas del CSV. Para agregar otro módulo parecido (por ejemplo minas) basta con
un modelo, un validator y un service que llame a `crearServicio({...})`.

Pruebas: `tests/modulos.test.js` (se corre con `npm test`; no toca la base real).

## Pendiente

Compras, pedidos, ventas, producción, minas/acopios, documentos e inventario: las tablas ya existen en `db/01_estructura.sql`,
pero esos módulos (con precios y cantidades) quedan para una siguiente parte.

## Cuenta y recuperación de contraseña

Los usuarios de ejemplo que usan las pruebas automáticas solo existen en memoria; en la base real el administrador se crea con `npm run crear-admin`.
En Supabase la cuenta del administrador se crea con `npm run crear-admin` (te pide la contraseña; si ya existe, se la restablece).

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `POST /api/auth/olvide-contrasena` | público | `{ correo }`. Responde siempre lo mismo (exista o no el correo) y manda un enlace que sirve 30 minutos |
| `POST /api/auth/restablecer-contrasena` | público | `{ token, contrasena }`. El token sirve una sola vez; solo vale el último enlace pedido |
| `POST /api/usuarios/:id/restablecer-contrasena` | `usuarios.editar` | `{ contrasena }`. El administrador le pone una contraseña nueva a otro usuario. La cuenta principal solo la cambia su dueño |

En la base solo se guarda el hash del token (tabla `recuperacion_contrasena`). No se manda otro enlace antes de 1 minuto.

**El correo:** mientras no configures un correo, el mensaje con el enlace se imprime en la terminal donde corre `npm run dev`.
Para que salga por correo de verdad: `npm install nodemailer` y en el `.env` agrega
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM`. El enlace apunta a `WEB_URL` (si no la defines, usa el primer `CORS_ORIGIN`).

## Sesiones y cambio de contraseña

Cada token lleva una "huella" de la contraseña guardada (`pv`). Si la contraseña cambia, la huella cambia y **todos los
tokens anteriores dejan de servir** (responden 401 y la web cierra la sesión), en cualquier dispositivo. No hace falta
tocar la base de datos. Pasa cuando:

- el usuario cambia su contraseña en Configuración (`POST /api/auth/cambiar-contrasena`): las demás sesiones se cierran y
  la respuesta trae un `token` nuevo para la sesión actual, con el mismo vencimiento que tenía;
- la recupera por correo (`/api/auth/restablecer-contrasena`);
- el administrador se la restablece (`POST /api/usuarios/:id/restablecer-contrasena`). Si el administrador se la cambia
  a sí mismo, la respuesta también trae un `token` nuevo.

Efecto de esta versión: los tokens emitidos antes de actualizar no traen la huella, así que cada usuario tendrá que
iniciar sesión una vez más.

Editar los datos del perfil (nombre y teléfono) no cierra sesiones.

## Rendimiento y diagnóstico

**Conexiones a Supabase.** Una conexión que lleva rato sin usarse puede ser cerrada en silencio por el pooler o el router, y la
primera consulta que la use queda esperando hasta que el sistema operativo se da cuenta (en Windows, 20-30 s). Por eso:
las conexiones ociosas se descartan a los 30 s, un "latido" (`SELECT 1` cada 15 s) mantiene 3 conexiones vivas, las consultas
que no responden en 8 s se cortan (`DB_QUERY_TIMEOUT_MS`) y las **lecturas** se repiten una vez con otra conexión. Las escrituras
nunca se repiten solas.

**Consultas lentas.** Las que tardan 700 ms o más salen en la consola del backend como `[db] Consulta lenta (… ms): …`
(`DB_SLOW_QUERY_MS` cambia el umbral).

**`npm run diagnostico`** mide, sin modificar nada: abrir una conexión nueva, una consulta simple (la distancia real hasta la
base) y lo que hacen las pantallas de Usuarios y Roles. Dice si el problema es la distancia, tu red o el código.

## Empleados con acceso al sistema

Un empleado puede tener usuario (columna `empleados.id_usuario`). Todas las respuestas de `/empleados` incluyen `id_usuario` y `con_acceso` (boolean); `GET /empleados?acceso=si|no` filtra.

- **Registrar con acceso**: `POST /empleados` con `con_acceso: true`, `cargo` (`Contador`, `Abogado` o `Subadministrador`), `correo` y `contrasena` (la define el administrador). En una sola transacción crea el empleado, su usuario (mismo nombre, correo y teléfono; rol = cargo) y el código de confirmación de correo (ver abajo). El usuario nace **INACTIVO**. Exige además el permiso `usuarios.crear`. Si el rol `Subadministrador` no existe, se crea (todos los módulos menos Roles y Usuarios).
- **Editar / cambiar estado / eliminar**: se reflejan en su usuario (nombre, correo, teléfono, rol, estado; eliminar borra también el usuario). Exigen `usuarios.editar` / `usuarios.eliminar`.
- **Validaciones de identidad** (empleados y usuarios, sin importar mayúsculas, tildes ni espacios): el mismo correo no puede estar a nombre de otra persona y el mismo nombre no puede aparecer con otro correo (400 con `campo: correo` o `nombre_completo`).

### Confirmación del correo (tabla `verificacion_codigo`)

Un empleado con acceso no puede entrar hasta confirmar su correo. Al registrarlo se guarda una fila `PENDIENTE` en `verificacion_codigo` (código de 6 dígitos, vence a los 30 minutos —`VERIFICACION_MINUTOS` en el `.env`—, máximo 5 intentos) y se le envía por correo con un enlace a `WEB_URL/verificar-correo`. La respuesta del `POST /empleados` trae `correo_pendiente: true` y `codigo_enviado` (false si el correo no salió: el empleado igual queda registrado y el administrador puede reenviar el código). El envío no hace esperar la respuesta: se espera su resultado como máximo `CORREO_ESPERA_MS` (1,2 s); si el SMTP tarda más, `codigo_enviado` sale `true` (va en camino) y el correo termina de salir por detrás.

| Método y ruta | Quién | Qué hace |
|---|---|---|
| `POST /auth/verificar-correo` | Público | `{ correo, codigo }`. Código correcto → la fila pasa a `VERIFICADO` y el usuario queda `ACTIVO` (si su empleado está activo). Todo fallo responde igual (400, `campo: codigo`) para no revelar qué correos existen; con 5 errores el código se anula |
| `POST /auth/reenviar-codigo` | Público | `{ correo }`. "No me llegó": responde siempre lo mismo, exista o no el correo; no manda otro código antes de un minuto |
| `POST /empleados/:id/dar-acceso` | `empleados.editar` + `usuarios.crear` | Le da acceso al sistema a un empleado que ya existe (hace lo mismo que registrarlo con acceso). Body: `{ cargo (Contador/Abogado/Subadministrador), correo (opcional si ya tiene uno), contrasena }`. Crea su usuario INACTIVO con el rol del cargo, lo enlaza al empleado, cambia su cargo al elegido y le envía el código de confirmación (`codigo_enviado`). Todo en una transacción. 409 si ya tiene acceso o está inactivo; 400 si falta el correo, el cargo o la contraseña es débil |
| `POST /empleados/:id/reenviar-codigo` | `empleados.editar` + `usuarios.editar` | El administrador reenvía el código. 409 si no hay confirmación pendiente, 429 si acaba de enviar uno |
| `POST /usuarios/:id/reenviar-codigo` | `usuarios.editar` | Lo mismo, desde el usuario |

- **Login:** con la contraseña correcta pero el correo sin confirmar responde 403 con `error.codigo = "CORREO_SIN_VERIFICAR"` (la web lleva a la pantalla del código). Con contraseña incorrecta sigue el 401 de siempre.
- **Mientras esté pendiente:** el usuario no se puede activar a mano (`PUT /usuarios/:id` con `estado: ACTIVO` da 400) y editar o activar al empleado no lo activa. Las listas de `/empleados` y `/usuarios` traen `correo_pendiente`.
- **Si cambia el correo** de quien aún no confirmó, el código viejo se anula y se envía uno nuevo al correo nuevo. **Si se elimina** el empleado/usuario, se borra también lo que haya en `verificacion_codigo` de ese correo.
- Solo aplica a empleados con acceso: crear un usuario desde el módulo Usuarios sigue siendo inmediato.

## Documentos (PDF)

Se guardan en la base (`documentos` + `documentos_archivo`). Dueños: `proveedor`, `cliente`, `compra`.
- `GET /documentos?proveedor=ID` (o `cliente=`, `compra=`): documentos vigentes. Los listados de `/proveedores`, `/clientes` y `/compras` ya traen `documentos` en cada fila.
- `POST /documentos?proveedor=ID&tipo=RUT&nombre=rut.pdf` con el PDF crudo en el cuerpo (`Content-Type: application/pdf`, máx. 5 MB). Si ya había uno vigente del mismo tipo, queda `REEMPLAZADO`. Tipos: proveedor `CAMARA_COMERCIO`, `RUT`, `RUCOM`; cliente `CAMARA_COMERCIO`, `CONTRATO`; compra `CERTIFICADO_ORIGEN`, `RESULTADO_LABORATORIO`, `FACTURA`.
- `GET /documentos/:id/archivo` (ver; con `?descargar=1` exige además el permiso `descargar`) y `DELETE /documentos/:id`.

## Compras

`/compras` (permisos del módulo `compras`). Una compra = encabezado + `detalles[]` (insumo, peso, ley, precio unitario, regalías) + `historial[]`.
- `POST /compras` y `PUT /compras/:id`: `{ fecha_compra, id_proveedor, id_acopio, moneda (COP|USD), tasa_cambio (obligatoria en USD), estado?, detalles: [{ id_insumo?, id_mina?, peso, ley?, precio_unitario?, valor_regalias? }] }`. Si un detalle no trae `id_insumo`, se usa el insumo "Oro" (se crea la primera vez). El valor de cada línea y el total los calcula el servidor (peso × precio + regalías). La fecha no puede ser posterior a hoy (se admite hoy y días anteriores, igual que el formulario); al editar solo se revisa si la cambian.
- `PATCH /compras/:id/estado` `{ estado, motivo? }`: `REGISTRADA`, `APROBADA` o `ANULADA` (anular exige `motivo` de 5+ caracteres y el permiso `compras.eliminar`). Una anulada ya no se edita. No existe DELETE: se anulan.
- **Inventario**: al aprobar se crea una entrada `ENTRADA_COMPRA` por línea en `movimientos_inventario`; si se edita la compra aprobada, se anulan y se vuelven a crear; si se anula o se devuelve a `REGISTRADA`, quedan `ANULADO` con su motivo.
- `GET /catalogos/acopios`: acopios (con su mina) para el formulario. Si la base no tiene ninguno, el backend deja "Mina principal" con "Acopio principal" y "Acopio secundario" al arrancar (o ejecuta `db/06_datos_base_compras.sql`).

## Inventario (solo lectura)

`GET /inventario` (permiso `insumos.ver`): movimientos de entrada y salida, del más reciente al más antiguo: `{ id_movimiento, sentido (ENTRADA|SALIDA), tipo_movimiento, id_insumo, tipo_insumo, nombre, unidad_medida, cantidad, id_acopio, acopio, id_mina, mina, fecha_ingreso, id_compra, id_venta, estado (VIGENTE|ANULADO), motivo_anulacion }`. Los crean otros módulos: aprobar una compra genera la entrada de oro; anularla (o devolverla a registrada) deja la entrada `ANULADO`. Existencias = entradas vigentes − salidas vigentes.

## Materiales polimetálicos y minas/acopios

El oro entra al inventario con la compra aprobada y sale con la venta. Los materiales polimetálicos **entran a mano** y salen con la venta. Su unidad es siempre **g/t** (gramos por tonelada); el oro, solo **g**. Los insumos polimetálicos que se hubieran guardado en `kg` se pasan a `g/t` al arrancar el backend o con `db/08_unidad_arenas_gt.sql`.
- `POST /inventario/materiales` (`insumos.crear`) `{ nombre, cantidad, id_mina, id_acopio, fecha_ingreso, id_compra? }`: crea el insumo del material la primera vez y un movimiento `AJUSTE_ENTRADA`. El acopio debe ser de la mina; la compra es opcional y no puede estar anulada.
- `PUT /inventario/materiales/:id` (`insumos.editar`): solo ingresos manuales vigentes.
- `PATCH /inventario/:id/anular` (`insumos.eliminar`) `{ motivo }`: solo ingresos manuales; el de una compra responde 409 ("anula la compra").
- `GET /catalogos/minas` (minas con sus acopios), `POST /catalogos/minas` `{ nombre }` y `POST /catalogos/acopios` `{ id_mina, nombre }` (estos dos exigen `insumos.crear`).
- Los movimientos del listado traen `manual: true` si se pueden editar o anular desde Insumos.

## Ventas (venta directa de oro)

`/ventas` (permisos del módulo `ventas`). Por ahora se registra la **venta directa de oro**; las ventas que nacen de un pedido llegan con el módulo de Pedidos (`origen: "PEDIDO"` responde 400).
- `POST /ventas` y `PUT /ventas/:id`: `{ id_cliente, id_acopio, cantidad (g), precio_unitario, moneda (COP|USD), tasa_cambio (obligatoria en USD), fecha_venta, pais_destino, direccion_puerto, contacto_entrega_nombre, contacto_entrega_telefono, encargado_transporte?, placa_vehiculo? (van juntos), estado? }`. El valor total (`precio`) lo calcula el servidor: cantidad × precio unitario. La fecha no puede ser posterior a hoy (se admite hoy y días anteriores); al editar solo se revisa si la cambian.
- **Inventario**: al registrar, el oro SALE del acopio (movimiento `SALIDA_VENTA`) y no se puede vender más de lo que hay allí (409 "Inventario insuficiente"). Al editar, la salida sigue a la venta; al anular queda `ANULADO` y las existencias se recuperan.
- **Estados**: `REGISTRADA` → `DESPACHADA` → `ENTREGADA` (solo hacia adelante). Se edita en REGISTRADA o DESPACHADA. `PATCH /ventas/:id/estado { estado, motivo? }`: anular exige `motivo` de 5+ caracteres y el permiso `ventas.eliminar`, y solo se puede desde REGISTRADA o DESPACHADA. No hay DELETE.
- Documentos de la venta (`?venta=ID`): `FACTURA` y `RESULTADO_LABORATORIO`.

## Abonos: el 10 % solo con el pedido LISTO + método de pago
- `POST /abonos` (saldo del 10 %) responde 409 mientras el pedido no esté LISTO (o ENTREGADO): primero Producción debe terminarlo.
- `GET /abonos/pendientes` solo devuelve pedidos LISTO con saldo por pagar (`saldo_pendiente` = el 10 %).
- Cada abono trae `metodo_pago` (`TRANSFERENCIA` o `EFECTIVO`; con transferencia se exige la cuenta bancaria) y `puede_abonar_saldo` (habilita el botón Editar).
- `POST /pedidos` y `POST /abonos` aceptan `metodo_pago`; si no llega se toma `TRANSFERENCIA`. Se guarda en `pagos_pedido.metodo_pago`.

## Leyes (`/api/leyes`)

Permiso `leyes` (ver, crear, editar, eliminar, descargar). Rutas estándar: `GET /`, `/resumen`, `/exportar`, `/:id`; `POST /`; `PUT /:id`; `PATCH /:id/estado`; `DELETE /:id`.
Una ley: `{ id_ley, nombre, precio_unitario (COP por gramo), estado }`. `nombre` único (sin importar mayúsculas), `precio_unitario` > 0. Una ley usada en una compra no se elimina (409): se inactiva.

Catálogo para el formulario de compras: `GET /api/catalogos/leyes` (cualquier usuario con sesión) y `POST /api/catalogos/leyes` (exige `compras.crear`).
En `POST/PUT /api/compras`, cada detalle acepta `id_ley` (opcional en la API; la web lo exige). La ley debe existir y estar activa (salvo que la compra ya la tuviera). La respuesta trae `id_ley` y `ley_nombre`. El total sigue siendo peso × precio_unitario + valor_regalias.

## Tasa de cambio automática (`GET /api/catalogos/tasa-cambio?fecha=AAAA-MM-DD`)

Cualquier usuario con sesión. Devuelve `{ fecha, valor, vigente_desde, fuente }`: la TRM (pesos por dólar) que certifica la Superintendencia Financiera y publica datos.gov.co, vigente en esa fecha (hoy si no se indica; una fecha futura se trata como hoy). Se guarda en memoria 6 horas. Si la fuente no responde, devuelve 503 `TASA_NO_DISPONIBLE` y la web deja escribir la tasa a mano.
El formulario de compras solo muestra la tasa cuando la moneda es USD y la trae sola según la fecha de la compra.

## Leyes con el precio del oro en vivo

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `GET /api/leyes/mercado` | `leyes.ver` | Oro 24k de hoy en COP por gramo (gold-api.com × TRM) y el precio que le toca a cada ley según sus quilates |
| `POST /api/leyes/actualizar-precios` | `leyes.editar` | Pone en cada ley con quilates en el nombre (24k, 22k...) el precio del mercado de hoy |

`ORO_PORCENTAJE_MERCADO` (en `.env`, por defecto 100) ajusta el precio si se compra por debajo del spot.

## Departamentos y municipios de Colombia (DIVIPOLA, DANE)

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `GET /api/catalogos/departamentos` | sesión | Los 33 departamentos con su código DANE. Si datos.gov.co no responde, usa la lista de respaldo |
| `GET /api/catalogos/municipios?departamento=05` | sesión | Municipios de un departamento (por código o por nombre) |

Fuente: datos.gov.co, conjunto `gdxc-w37w`. Se guarda en memoria 24 horas. Las compras devuelven `mina`, `departamento` y `municipio` (los de la mina de su acopio).
