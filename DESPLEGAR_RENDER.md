# Desplegar el backend en Render (gratis)

La app móvil se conecta a esta API; al desplegarla queda en internet y el celular funciona con datos o WiFi, sin tu PC prendido.
La base de datos sigue siendo **la misma de Supabase** (no se migra nada).

## 1. Subir la carpeta a GitHub
1. Crea un repositorio nuevo en GitHub (privado está bien), por ejemplo `goldmetals-backend`.
2. Sube **el contenido de esta carpeta** (que `package.json` y `render.yaml` queden en la raíz del repositorio).
   **No subas el `.env`** (ya está en `.gitignore`).
   ```
   git init
   git add .
   git commit -m "Backend GoldMetals"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/goldmetals-backend.git
   git push -u origin main
   ```

## 2. Crear el servicio en Render
1. Entra a https://render.com → **New + → Blueprint** → conecta GitHub y elige el repositorio. Render lee `render.yaml`.
   (Alternativa manual: **New + → Web Service**, Build `npm ci --omit=dev`, Start `npm start`, Health check `/api/health`.)
2. Te pedirá los valores secretos. Cópialos de tu `.env` local:
   | Variable | Qué poner |
   |---|---|
   | `DB_HOST` | `aws-0-REGION.pooler.supabase.com` (Session pooler de Supabase) |
   | `DB_USER` | `postgres.ID_DE_TU_PROYECTO` |
   | `DB_PASSWORD` | contraseña de la base |
   | `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | el correo que envía y su contraseña de aplicación (para "Olvidé mi contraseña" y códigos de empleados) |
3. `JWT_SECRET` y `CLAVE_CIFRADO` se generan solas. **Anota `CLAVE_CIFRADO` y no la cambies**.
   Si ya tenías usuarios con verificación en dos pasos con otra clave, copia aquí la clave que usabas.
4. Pulsa **Apply / Create**. Cuando diga *Live*, abre `https://TU-SERVICIO.onrender.com/api/health`: debe responder OK.

## 3. Construir la APK apuntando a Render
```
flutter build apk --release --dart-define=API_URL=https://TU-SERVICIO.onrender.com/api
```

## Notas
- **Plan gratis:** el servicio se "duerme" tras ~15 min sin uso; la primera petición tarda ~30–60 s en despertar. Para evitarlo, crea un monitor gratis en https://uptimerobot.com que consulte `/api/health` cada 5 min, o pasa al plan de pago.
- **Supabase:** usa el *Session pooler* (compatible con IPv4, que es lo que usa Render). Máximo 15 conexiones en total: si tu PC y Render corren a la vez, deja `DB_POOL_MAX` en 5 o menos.
- **Si cambias una variable** en Render, el servicio se reinicia solo.
- **Primer administrador:** como la base ya existe, tus usuarios siguen igual. Si necesitas crear uno nuevo, usa la pestaña *Shell* de Render: `npm run crear-admin`.
- **Probar la app móvil desde Chrome/Edge:** el navegador sí manda origen `localhost`; en producción está bloqueado. Agrega en Render `CORS_PERMITIR_LOCALHOST=true` solo mientras pruebas y quítalo después. La APK instalada no lo necesita.
- **CORS:** la app móvil no envía "origen", así que no necesita configuración. Si algún día publicas una web, pon su dirección en `CORS_ORIGIN` (y `WEB_URL`).
