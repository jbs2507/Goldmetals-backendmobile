# GoldMetals Backend

API REST de GoldMetals con **Node.js + Express**, organizada en capas (estructura del documento ARQUITECTURAS).

## Cómo correrlo

```bash
npm install
# 1) Escribe la contraseña de tu base en el archivo .env  ->  DB_PASSWORD=
# 2) Prepara la base (una sola vez): carga catálogos y crea el administrador
npm run crear-admin
# 3) Arranca la API
npm run dev      # con reinicio automático
# o
npm start
```

Probar: http://localhost:3000/api/health (debe decir `postgres: conectada`).

```bash
npm test         # pruebas automáticas (no tocan la base de datos real)
```

## Base de datos (Supabase / PostgreSQL)

La API siempre trabaja contra PostgreSQL. Los datos de conexión están en `.env`:

| Variable | Valor |
|---|---|
| `DB_HOST` | host del **Session pooler** (Supabase → Connect → Direct → Session pooler) |
| `DB_PORT` | `5432` |
| `DB_NAME` | `postgres` |
| `DB_USER` | `postgres.<id-del-proyecto>` |
| `DB_PASSWORD` | la contraseña de la base (la única que tienes que escribir) |
| `DB_SCHEMA` | `public` |

Los scripts SQL están en `db/` (los `03` a `22` son ampliaciones que el backend también aplica solo al arrancar, ver `src/config/esquema.js`):

1. `01_estructura.sql`: las 32 tablas base, índices y vistas. Se ejecuta **una sola vez** en el SQL Editor de Supabase.
2. `02_ajustes_y_datos_iniciales.sql`: seguridad (RLS) y los datos que la API necesita: roles, módulos, privilegios,
   datos sensibles y **las relaciones** `rol_permiso` y `rol_dato_sensible`. Se puede repetir sin duplicar nada.
   Lo ejecuta automáticamente `npm run crear-admin`.

`npm run crear-admin` además deja listo al **administrador principal**: te pide el correo (Enter = el actual, que por defecto es
`admin@mmmetalsgold.com`), el nombre y la contraseña (dos veces). Si cambias el correo, la cuenta del administrador actual pasa
a tener el correo nuevo (es la misma cuenta, no se pierde nada) y se cierran sus sesiones abiertas. El correo nuevo queda guardado en
`backend/.env` como `ADMIN_EMAIL`; si el backend está publicado en un hosting, ponlo también allá. Sin preguntas:
`ADMIN_NUEVO_CORREO=correo@empresa.com ADMIN_PASSWORD=MiClave2026 npm run crear-admin`.
Si ya existe, le restablece la contraseña.

Las relaciones entre usuarios, roles y permisos viven en las tablas `usuarios_roles`, `rol_permiso` y
`rol_dato_sensible`. Las operaciones que tocan varias tablas (crear un rol con sus permisos, crear un usuario con su rol)
se hacen en **una transacción**: o se guardan todas o ninguna.

## Estructura

```
src/
├── config/        Configuración global (env.js, db.js, auth.js)
├── controllers/   Reciben la petición y responden. Livianos: delegan en services
├── services/      Lógica de negocio (reglas, validaciones de negocio)
│   └── contratos/ Plantilla y generación (Word/PDF) del contrato de colaboración; la usa contratoService
├── models/        Acceso a datos: un modelo por tabla (PgModel sobre PostgreSQL)
├── routes/        Endpoints. Un archivo por recurso y index.js que los agrupa bajo /api
├── middlewares/   errorHandler, authMiddleware (token), permisoMiddleware (módulo + acción)
├── utils/         asyncHandler, fechaUtils, jwtUtils, passwordUtils, limitador, mailer...
├── errors/        Errores personalizados (NotFoundError, ValidationError, ...)
├── assets/        Recursos estáticos del servidor (logo de los correos)
├── validators/    Validaciones de datos de entrada de cada módulo (compras, ventas, pedidos, abonos...)
├── app.js         Configuración de Express
└── server.js      Punto de entrada
tests/             Pruebas automáticas
db/                Scripts SQL de Supabase
scripts/           crearAdmin.js
```

## Flujo de una petición

`Ruta → middlewares → Controller → Service → Model → datos`

## Autenticación y permisos

Login con correo y contraseña. La API devuelve un **token JWT** que el frontend manda en cada petición:

```
Authorization: Bearer <token>
```

- Las contraseñas se guardan con **hash (bcrypt)**, nunca en texto plano.
- El usuario y sus permisos se leen en **cada petición**: si se inactiva al usuario o a su rol, o se cambian los permisos del rol, aplica al instante.
- Un permiso se escribe `modulo.accion` (`compras.ver`, `roles.crear`) y los datos sensibles `datos.precios`, igual que en la web.
- El rol **Administrador** es de sistema: tiene todos los permisos y no se modifica, inactiva ni elimina.
- Todos los errores de login dan el mismo mensaje (`Correo o contraseña incorrectos`) para no revelar qué correos existen.

Usuarios iniciales: el único usuario real es el **administrador principal**, que se crea con `npm run crear-admin` (te pide correo, nombre y contraseña). Los demás usuarios los crea el administrador desde el módulo Usuarios. Las pruebas automáticas usan usuarios de ejemplo en memoria que **no existen en la base de datos real**.

### Endpoints

| Método y ruta | Permiso | Qué hace |
|---|---|---|
| `GET /api/health` | público | Estado del servicio |
| `POST /api/auth/login` | público | `{ correo, contrasena, recordarme? }` → `{ token, usuario }` |
| `GET /api/auth/me` | sesión | Usuario en sesión con sus permisos |
| `GET /api/usuarios` · `GET /api/usuarios/:id` | `usuarios.ver` | Listar / consultar |
| `POST /api/usuarios` | `usuarios.crear` | `{ nombre_completo, correo, telefono?, contrasena, rol, estado? }` |
| `PUT /api/usuarios/:id` | `usuarios.editar` | Cambios parciales (nombre, correo, teléfono, rol, estado). 403 si el usuario tiene rol Administrador (solo consulta) |
| `DELETE /api/usuarios/:id` | `usuarios.eliminar` | No borra usuarios con rol Administrador ni la propia sesión |
| `GET /api/roles` · `GET /api/roles/:id` | `roles.ver` | Listar / consultar (con permisos y cantidad de usuarios) |
| `GET /api/roles/catalogo` | `roles.ver` | Módulos, acciones y datos sensibles para el formulario |
| `POST /api/roles` | `roles.crear` | `{ nombre, descripcion?, permisos? }` |
| `PUT /api/roles/:id` | `roles.editar` | Cambios parciales; reemplaza los permisos si se envían |
| `PATCH /api/roles/:id/estado` | `roles.editar` | `{ estado? }`; sin estado alterna ACTIVO/INACTIVO |
| `DELETE /api/roles/:id` | `roles.eliminar` | 409 si el rol tiene usuarios asignados |

### Pendiente en esta parte
- **Límite de intentos:** se cuenta `intentos_fallidos`, pero aún no se bloquea la cuenta ni se limita la frecuencia del login (falta una columna de bloqueo en la base y `express-rate-limit`).
- **Recuperación de contraseña:** las tablas existen en el script SQL; falta construir el flujo.
- **Eliminar usuario:** con la base real, un usuario con historial (compras, pedidos) debe inactivarse, no borrarse.

## Respuestas de error

Todos los errores salen con el mismo formato:

```json
{ "error": { "codigo": "NO_ENCONTRADO", "mensaje": "Ruta no encontrada: GET /api/x", "detalles": null } }
```

## Pruebas

`npm test` corre las pruebas sin base de datos (usan un doble en memoria, `MemoryModel`, solo para los tests), así nunca
tocan tus datos reales. Para probar contra una base de pruebas **desechable** existen las variables `TEST_DB_MODE=postgres`
y `TEST_DB_HOST/PORT/NAME/USER/PASSWORD`; no las apuntes a tu base real: las pruebas crean y borran registros.
