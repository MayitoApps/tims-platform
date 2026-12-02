# Auditoría de Seguridad Integral (AppSec) — TIMS Platform

**Fecha:** 2026-12-02  
**Alcance:** Frontend Next.js (`app/`, `components/`), API Routes Serverless (`app/api/**`), Autenticación (`lib/auth.ts`), Base de Datos PostgreSQL/Neon (`lib/db.ts`), Almacenamiento (`@vercel/blob`), Configuración de despliegue (`next.config.ts`) y Dependencias (`package.json`).

---

## Resumen Ejecutivo

La aplicación cuenta con una base sólida en controles clave:
- Las cookies de sesión (`tims_auth_session`) se emiten con `HttpOnly`, `Secure` (en producción), `SameSite=Lax`, expiración de 7 días y firma HMAC-SHA256.
- El flujo OAuth de Google implementa protección Anti-CSRF mediante `state` almacenado en cookie `HttpOnly`.
- Las consultas SQL a PostgreSQL/Neon usan *tagged templates* parametrizados (`sql\`...\``), mitigando inyección SQL clásica.
- La mayoría de las rutas `GET/POST/PUT/DELETE` validan sesión en servidor (`requireAuthSession`, `requireAdminSession`) y aplican filtros de propiedad (`matchesUserIdentity`).
- `next.config.ts` ya configura `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` y `X-XSS-Protection`.

No obstante, se identificaron **1 hallazgo Crítico**, **3 Altos**, **5 Medios** y **2 Bajos**. Los hallazgos que pueden corregirse de forma segura sin romper el despliegue actual fueron aplicados automáticamente; los que requieren rotación/configuración de secretos en Vercel o actualizaciones con *breaking changes* se documentan paso a paso al final.

---

## Tabla de Hallazgos

| Severidad | ID | Archivo y Línea | Descripción del Riesgo | Estado |
| :--- | :--- | :--- | :--- | :--- |
| **Crítica** | SEC-01 | `lib/auth.ts:22-31` | **Secreto HMAC hardcodeado como fallback en producción.** Si `AUTH_SECRET` no está definida en Vercel, `getSecretKey()` usa `'tims-hospitality-platform-secure-jwt-hmac-secret-2026'`, permitiendo forjar cookies de sesión de administrador. | **Pendiente manual** (requiere variable de entorno en Vercel) |
| **Alta** | SEC-02 | `next.config.ts:3-28` | **Ausencia de `Content-Security-Policy (CSP)`.** Sin CSP, cualquier vector XSS o script inyectado podría ejecutarse sin restricción de orígenes. | **Corregido automáticamente** |
| **Alta** | SEC-03 | `app/api/notifications/route.ts:123-148` | **IDOR en `PATCH /api/notifications`.** Cualquier usuario autenticado podía marcar como leída la notificación de otro usuario enviando su `id`; además, un admin con `all: true` marcaba leídas las notificaciones de todos los usuarios. | **Corregido automáticamente** |
| **Alta** | SEC-04 | `package.json` / `npm audit` | **Dependencias con vulnerabilidades conocidas:** `cross-spawn` (7.0.0–7.0.6, Crítica) y `zod` (<4.6.6 dentro de `@vercel/blob` / `@vercel/oidc`, Alta). | **Pendiente manual** (ver pasos de remediación) |
| **Media** | SEC-05 | `app/api/auth/google/route.ts:13`, `app/api/auth/callback/google/route.ts:10` | **Inyección de cabecera `Host` / `X-Forwarded-Host`.** El `redirectUri` de OAuth confiaba directamente en los headers sin validar contra una lista blanca de dominios permitidos. | **Corregido automáticamente** |
| **Media** | SEC-06 | `app/api/upload/route.ts:47-67` | **Validación de archivos basada solo en extensión y `Content-Type`.** Un atacante autenticado podía subir un HTML/SVG renombrado a `.jpg` o `.pdf` sin verificar *magic bytes*. Además, los blobs se suben con `access: 'public'`. | **Magic bytes corregidos** / `access: 'public'` documentado |
| **Media** | SEC-07 | `components/commercial/CommercialSection.tsx:3866` | **Enumeración de correos de administradores en UI.** Se mostraba `ADMIN_EMAILS.join(', ')` directamente en el texto del modal de eventos. | **Corregido automáticamente** |
| **Media** | SEC-08 | `app/api/auth/*`, `app/api/upload/route.ts` | **Ausencia de Rate Limiting.** Los endpoints serverless no cuentan con limitación de tasa contra fuerza bruta o abuso de carga de archivos. | **Pendiente manual** (Vercel WAF / Upstash) |
| **Media** | SEC-09 | `app/page.tsx:95-136` | **Caché de datos de negocio en `localStorage`.** Aunque el token de sesión es `HttpOnly`, los datos de eventos/notificaciones se cachean en `localStorage` (se limpian en logout, pero serían accesibles ante un XSS). | **Mitigado** con CSP y limpieza en logout |
| **Baja** | SEC-10 | `app/api/notifications/route.ts:103,154,181`, `app/api/upload/route.ts:118` | **Exposición de mensajes de error internos.** Se devolvía `(error as Error).message` en respuestas HTTP `500`. | **Corregido automáticamente** |
| **Baja** | SEC-11 | `components/commercial/QuotationPrintModal.tsx:173` | Uso de `dangerouslySetInnerHTML` únicamente para CSS estático de `@media print` (sin interpolación de datos de usuario). | **Verificado seguro** |

---

## Correcciones Aplicadas Automáticamente

1. **Content-Security-Policy (CSP) en `next.config.ts`:** Se añadió `Content-Security-Policy` con `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `img-src 'self' data: blob: https:` y `connect-src 'self' https:`.
2. **Corrección de IDOR en `app/api/notifications/route.ts`:** `PATCH` ahora restringe tanto `body.all` como `body.id` exclusivamente a las notificaciones cuyo `target_email` o `target_name` pertenezcan al usuario autenticado (`session`).
3. **Validación de *Magic Bytes* en `app/api/upload/route.ts`:** Se verifica la firma binaria real del archivo (`%PDF-`, PNG `89 50 4E 47`, JPEG `FF D8 FF`, WEBP `RIFF....WEBP`) antes de enviarlo a Vercel Blob o disco local.
4. **Lista blanca de Host en OAuth (`app/api/auth/google/route.ts` y `callback/google/route.ts`):** Se valida `x-forwarded-host`/`host` contra `localhost:3000`, `localhost:3001`, `127.0.0.1`, `*.vercel.app` y `VERCEL_URL`, evitando *Host Header Injection*.
5. **Eliminación de exposición de correos admin en UI (`components/commercial/CommercialSection.tsx`):** Se reemplazó la lista literal de correos por `"los administradores autorizados"`.
6. **Sanitización de errores `500`:** Se ocultaron detalles internos de excepciones en respuestas HTTP de notificaciones y carga de archivos.

---

## Pasos Manuales Recomendados (Sin Romper el Despliegue Actual)

### 1. Configurar `AUTH_SECRET` en Vercel (Prioridad Crítica — SEC-01)
1. Genera una clave aleatoria segura de al menos 32 bytes:
   ```bash
   openssl rand -base64 32
   ```
2. Ve a **Vercel Dashboard → Proyecto TIMS → Settings → Environment Variables**.
3. Agrega `AUTH_SECRET` con el valor generado para **Production** y **Preview**.
4. Realiza un *Redeploy* para que las nuevas sesiones usen exclusivamente ese secreto. *(Nota: los usuarios deberán volver a iniciar sesión una vez tras la rotación).*
5. Una vez confirmada la variable en producción, elimina el string fallback de `lib/auth.ts:28` para entorno `production`.

### 2. Rate Limiting en Vercel WAF (Prioridad Media — SEC-08)
1. En **Vercel Dashboard → Security → Firewall (WAF)**, crea una regla de *Rate Limiting* sobre `/api/auth/*` y `/api/upload` (ej. máx. 20 peticiones por minuto por IP).

### 3. Parcheo de Dependencias (Prioridad Alta — SEC-04)
1. Ejecuta `npm audit fix` (sin `--force`) para actualizar `cross-spawn` y revisar actualizaciones compatibles.
2. Monitorea actualizaciones de `@vercel/blob` que actualicen `@vercel/oidc` / `zod` sin *breaking changes*.

### 4. Acceso privado a documentos sensibles en Vercel Blob (Prioridad Media — SEC-06)
- Actualmente `@vercel/blob` usa `access: 'public'` con URLs difíciles de adivinar. Para contratos y comprobantes de pago con mayor confidencialidad, se recomienda migrar a almacenamiento privado o URLs firmadas temporales en una futura iteración.
