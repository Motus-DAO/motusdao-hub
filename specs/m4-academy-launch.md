# MotusDAO 4.0 — Academy standalone launch

> **LOCKED — Hub slices B/A shipped; landing/rewrites + E1 preview pending** · 2026-12-15
> Owner: Product + Engineering · Release M4-A1 · Rev. 2 · Dos slices con integración secuencial a main.
> Hub: B `63b1d6d` (Vercel success) · A `69f641b` (Vercel success).
> Baseline verificada del Hub: `main @ 3f4086f9b342c1b83522c86431931f911fb8a0d7`.
> Fuente de verdad propuesta: `motusdao-hub/specs/m4-academy-launch.md`.
> Objetivo: que un psicólogo compre y consuma un curso de Academia sin conocer el Hub, la blockchain ni el onboarding profesional.

## 1. Scope y decisiones LOCKED

- Academia es un producto independiente comercialmente, en **academia.motusdao.org**. El Hub conserva todos sus demás productos.
- Mantener los dos repositorios y proyectos de Vercel. El código LMS, backend, DB, storage y admin de cursos siguen en `motusdao-hub`; la landing existente sigue siendo la portada comercial.
- Presentar cursos individuales publicados y disponibles para venta inmediata, con precio, temario y CTA claros. No exponer el recorrido progresivo Génesis/Fundamentos/Praxis como embudo obligatorio; ocultarlo de la navegación pública, conservando código, datos y accesos previamente comprados. No inventar cursos, precios ni disponibilidad.
- Ocultar Academia del sidebar del Hub; conservar las rutas antiguas y enlaces compartidos. No borrar funcionalidades.
- Acceso público al catálogo y detalles. Login solo para comprar, inscribirse o entrar a contenido privado; creación mínima de cuenta inline. No intake, rol profesional, formulario clínico, MNS ni transacción on-chain para comprar.
- Thirdweb es la opción principal de login (correo o Google) porque da correo verificable del lado servidor; el passkey se ofrece como atajo después del primer login en el dispositivo, hay un botón “Ya tengo passkey” de solo inicio (también para passkeys sincronizadas) y un gestor en Perfil → Passkeys. Human/WaaP permanece disponible para las cuentas existentes. El usuario verificó que WaaP vuelve a funcionar en Safari. No eliminar conectores ni métodos existentes. Mantener disponible el fallback si Thirdweb falla; validar UX y acceso en el flujo Motus específico.
- MNS queda opcional y educativo: ofrecer el aprendizaje gratuito sobre reclamar MNS y enviar/recibir stablecoins cuando el contenido esté disponible. No bloquear la venta ni exigir publicar un curso nuevo para este release.
- Compra de un curso con Stripe Checkout actual. Sin cambio de pricing, suscripciones existentes, permisos clínicos, ni planes de pago.

Esta especificación actualiza el funnel comercial de Academia y conserva la prioridad de proveedores de `identity-waap-thirdweb-siwe-multilink.md`. La decisión de forzar Thirdweb en Safari se revisa únicamente para que WaaP sea el camino principal cuando funcione, sin eliminar el respaldo. Se preservan las garantías de identidad y el almacenamiento del LMS de `academy-platform-decision.md`. No sustituye el SDD clínico ni los gates del Hub.

## 2. Arquitectura objetivo

```text
academia.motusdao.org                         app.motusdao.org
 Landing /                                     Hub (resto de productos)
     │                                         Admin de cursos
     ├─ Catálogo /academia                              │
     ├─ Detalle /academia/<slug>                        │
     ├─ Login / Stripe / Mis cursos                     │
     └─ Player + progreso                               │
              │                                        │
              └────────── Hub: LMS + APIs ──────────────┘
                                   │
                           Prisma / DB existente
                           User.id + LinkedWallet
                           Course + Enrollment + LessonProgress
                           Storage y Stripe existentes
```

### Routing y límites de despliegue

Proyectos Vercel: Academia, `pd-md-landing-a` (dominio verificado, Next.js), y el existente del Hub. Identificar el repo fuente exacto de la landing con su configuración/local checkout antes de editarlo. No crear un tercer proyecto.

Propuesta de implementación: rewrites externos desde el proyecto Academia hacia el Hub para `/academia` y sus subrutas autorizadas, APIs estrictamente necesarias del LMS/auth/checkout y assets requeridos. Mantener URL pública del dominio Academia. Portada `/` en la landing. Reutilizar rutas de player y cuenta de alumnos ya existentes, inventariadas por el agente. Los enlaces de navegación entre dos apps son navegaciones completas cuando sea necesario.

Ambos proyectos son Next.js: probar colisión de `/_next/*`, JS/CSS, RSC/prefetch, caché, imágenes, APIs, cookies, callback y redirecciones antes de adoptar rewrites. Si no funciona, informar el bloqueo con evidencia y proponer configuración de routing/microfrontends compatible; no mover todo el LMS ni publicar una solución parcial que cambie de dominio sin autorización. No hacer proxy indiscriminado de `/api/*` ni exponer el admin o APIs clínicas en Academia. El origen del Hub debe seguir aplicando sus controles de autorización.

Layout exclusivo de Academia: marca, catálogo, mis cursos, cuenta e inicio/cierre de sesión; sin menú ni dashboard del Hub, sin CTA a Génesis, marketplace, Psychat, pagos o rol PSM para comprar. Usar el diseño visual actual adaptado al producto, sin rediseño global.

## 3. Slice A — Experiencia independiente (DSH-1)

**Entrega:** Academia navegable y utilizable como producto aislado desde su dominio.

**Anchors:** `app/academia/`, `components/academy/` (incl. `PublicCourseDetail.tsx`), `lib/academy/praxis-catalog.ts`, layouts/navegación actuales del Hub, repo de landing y configuración Next/Vercel.

- Adaptar landing, catálogo, enlaces y layout a cursos individuales ya publicables. Verificar estos con los registros reales del catálogo; preservar acceso de compradores antiguos.
- Ocultar Academia del sidebar del Hub y el recorrido progresivo del catálogo público, sin eliminar rutas ni datos.
- Implementar y documentar mapa exacto de rutas/assets/APIs de ambos proyectos. No cambiar autenticación de servidor, checkout ni modelo User; coordinar contrato con B. Integrar primero B y después A para no atraer clientes hacia un checkout todavía bloqueado. A puede preparar su trabajo en paralelo.
- El agente es dueño de layout, navegación, landing y routing. Puede trabajar con el contrato de login de B mientras se implementa.

## 4. Slice B — Compra sin fricción (DSH-2)

**Entrega:** alumno nuevo o existente compra y obtiene acceso con su cuenta mínima de Academia.

**Anchors:** `lib/wallet/providers/waap.ts`, `lib/wallet/providers/thirdweb.ts`, componentes Wallet/WaaP actuales y `lib/auth/session.ts`, `lib/auth/siwe-domain.ts`, `lib/auth/hub-session.ts`, `app/api/auth/verify/route.ts`, `app/api/auth/me`, `app/api/auth/wallets/link`, `components/academy/PublicCourseDetail.tsx`, `app/api/stripe/checkout-session`, `prisma/schema.prisma`.

```text
Curso → Comprar → Email/Google (WaaP)
                      │
             SIWE / sesión válida
                      │
          ¿Existe User para la wallet?
          Sí → reutilizar userId
          No → correo verificado + términos
                 → alta mínima o recuperación segura
                      │
          Stripe → confirmación → Mi curso
```

- Conservar SIWE como prueba de control de wallet. Reutilizar el sistema actual User.id + LinkedWallet; no reimplementar multi-wallet, login ni sesiones. Evitar firmas repetidas: sesión válida se reutiliza. Una firma requerida por seguridad no puede omitirse falsificando sesión.
- Crear User mínimo dedicado a Academia si el correo pertenece al usuario y wallet no vinculada. Preferir prueba de email verificada por servidor vía SDK/proveedor soportado; si no existe, challenge de correo con mecanismo existente y expiración/replay protection. **Nunca confiar en email o authProviderId declarados por el navegador** para verificar identidad.
- Si la sesión resuelve un User existente, reutilizarlo. Si email ya existe con otra wallet/proveedor, solicitar acceso con método original y vinculación mediante prueba SIWE de ambas partes usando mecanismo existente; conflicto/soft-delete → recuperación/soporte. No crear duplicados, reactivar ni fusionar automáticamente. Mantener comparación consistente de email/direcciones y manejar carreras de unicidad.
- Alta transaccional/idempotente de User + vínculo de wallet primaria + aceptación de términos/privacidad que corresponda al uso educativo. Usar campos obligatorios reales sin datos ficticios. Mantener `registrationCompleted=false`, rol base y sin perfil/privilegios PSM ni permisos clínicos. No llamar al wizard clínico. Refrescar sesión con userId válido después del alta.
- En WaaP, correo y Google como acciones primarias; resto de métodos en «Ver otros métodos» (incluida wallet externa/GitHub según configuración existente). Thirdweb queda como respaldo accesible y operativo, con copy claro; conservar sus métodos existentes. Revisar el componente que fuerza Thirdweb en Safari para que la prioridad sea WaaP cuando funcione. Si el SDK limita el menú expandible, adaptar la UI mediante opciones soportadas sin alterar los conectores. No iniciar migración masiva ni convertir una wallet existente en otra.
- Mantener mismo enrollment y Stripe Checkout, confirmación/webhook idempotentes y precios calculados en servidor. Al cancelar, volver al curso sin acceso pagado. Al pagar, esperar verificación y dar acceso automático; nunca pedir pagar otra vez por retraso del webhook.
- Sesión host-only HttpOnly, Secure en prod, SameSite y expiración actuales; identidad compartida, sesiones independientes iniciales. Validar nonce, firma, dominio/URI y origen permitido de Academia y Hub, incluidos rewrites. No confiar en headers de host/origin arbitrarios. ReturnTo y URLs de éxito/cancelación sujetos a allowlist exacta; preservar slug y contexto de compra. No ampliar cookie al dominio padre.
- Verificar configuración y orígenes permitidos de WaaP y Thirdweb en ambos dominios Motus. Reutilizar el proyecto y las credenciales actuales; el usuario aportará envs faltantes en env.local y Vercel si hacen falta. No crear proyectos de auth adicionales. No pegar secretos en el repo, no modificar proyectos de Avril/NeonPayments ni asumir que compartir credenciales equivale a compartir identidad.

### Datos y API contract

DB existente, `User.id` es la identidad canónica. `LinkedWallet` resuelve direcciones. Cursos, matrícula, progreso, permisos y pagos permanecen vinculados a IDs actuales. Preferir sin migración de esquema; si una es imprescindible, documentar delta mínimo, backfill y rollback antes de aplicarla. No migración destructiva.

| Método | Ruta / contrato | Auth |
|---|---|---|
| GET | `/api/auth/me`: estado de sesión y userId | Sesión actual |
| POST | Nuevo endpoint de alta mínima Academia (nombre propuesto `/api/auth/academy-account`): prueba de email verificada + aceptación de términos; retorna userId/sesión renovada o conflicto accionable | SIWE válido, email verificado |
| POST | `/api/stripe/checkout-session`: checkout actual de curso publicado; no exigir onboarding completo | User.id autenticado |
| Existentes | Confirmación Stripe, webhook, inscripción gratuita, player y progreso | Verificación de propiedad vigente |

La creación de cuenta no confiere aprobación PSM, derecho a reservar sin intake, créditos clínicos ni acceso a datos de otros usuarios. Revalidar los gates existentes que dependan solo de userId y preservar las restricciones previas.

## 5. Criterios de aceptación (QA)

| ID | Given / When / Then |
|---|---|
| A1 | Visitante abre academia.motusdao.org → ve oferta, catálogo y detalle sin login; permanece en ese dominio. |
| A2 | Compra desde landing o enlace directo → curso concreto, precio correcto, sin recorrido progresivo ni sidebar Hub. |
| A3 | Alumno con curso previamente comprado abre su enlace viejo → conserva acceso y progreso. Hub mantiene sus otras rutas. |
| A4 | En preview de ambos proyectos → recarga profunda, navegación, assets, APIs, player y redirects funcionan; no se enrutan admin/clinica por Academia. |
| B1 | Alumno nuevo en iPhone Safari y desktop → WaaP principal con email y Google visibles, obtiene una cuenta mínima y llega a Stripe sin wizard ni MNS; otros métodos quedan detrás de «Ver otros métodos». Thirdweb funciona como fallback. |
| B2 | Alumno existente Human/Thirdweb → encuentra su método original o el acceso alternativo y conserva userId, matrícula, progreso y wallet; sin nueva cuenta. |
| B3 | Wallet sin User y correo ya registrado/soft-deleted, correo no verificado o sesión inválida → no se crea/revincula por error ni entra en bucle; mensaje accionable, sin cobro. |
| B4 | Stripe test mode: pago válido + webhook repetido → una matrícula y acceso; cancelar/fallar → sin matrícula pagada. Recarga conserva acceso y progreso. |
| B5 | Dos intentos simultáneos de alta → único User/vínculo; emails, dominios, nonces, redirects y firmas inválidos se rechazan. Usuario mínimo no obtiene permisos clínicos/admin. |
| E1 | Ambos slices integrados en preview → recorrido completo landing → curso → login → checkout → player, sin salto al Hub ni pasos ajenos a Academia. |

## 6. Coordinación, pruebas y releases incrementales

### Orden de entrega (autorizado por Product)

1. **M4-A1-B — Compra sin fricción (DSH-2).** Completar el flujo existente en el Hub, incluidos clientes antiguos. Validar los dominios y el contrato de routing necesarios para A. Commit y push a main del Hub cuando B cumpla sus criterios aplicables. Esperar el deployment de Vercel y hacer smoke test sin cobros live. Compartir URL del curso en app.motusdao.org para validación móvil.
2. **M4-A1-A — Academia independiente (DSH-1).** Puede prepararse en paralelo, pero sincronizar con main después de B y probar el flujo integrado en preview antes de publicar. Commit y push a main de los repos afectados en orden compatible (Hub primero; landing después). Verificar los deployments y E1. Compartir academia.motusdao.org y enlace directo de un curso publicado para validación móvil.

El usuario autoriza commit y push a main **entre slices completos**, sin esperar al final de todo el programa. No es permiso para publicar código parcial, cambiar configuración ajena, forzar pushes, ejecutar migraciones destructivas o realizar cobros live. Si una protección de rama exige PR, cumplirla y mergear únicamente tras checks verdes; no saltarse protecciones.

### Coordinación de agentes

- Fuente de verdad única: este SDD. Cada agente trabaja en su rama/worktree a partir de main actualizado y conserva los cambios concurrentes. Integración a main secuencial (un responsable de integración a la vez); nunca force-push.
- A es dueño de layout/routing/nav y landing. B de auth/cuenta/checkout, incluyendo el handler de compra de `PublicCourseDetail.tsx`. A y B acuerdan el contrato antes de editar componentes compartidos.
- Verificar baseline requerido por AGENTS.md y registrar commits y deployments actuales antes de cambios estructurales. Actualizar `specs/STATUS.md` e índice al integrar; marcar In flight hasta verificación, Shipped solo con evidencia.
- Antes de publicar: revisar diff acotado, confirmar que no contiene secretos, datos de prueba, cambios ajenos ni permisos ampliados. Si falta una env o falla una prueba crítica, detener ese slice y reportar el bloqueo; no fingir que está terminado.

### Regla de pruebas — mínimo necesario, no pruebas redundantes

- Durante la implementación: correr checks focalizados solo en la lógica o ruta modificada. No ejecutar suite completa por cada edición, ni construir tests para cambios puramente visuales, copy o documentación que se validan con inspección/smoke.
- Nuevos tests automatizados únicamente para regresiones de riesgo real: alta mínima y colisiones de identidad, sesión/dominio, permisos y acceso tras pago. Reutilizar tests y helpers existentes; no duplicar cobertura de Stripe/SIWE si ya la cubren y no se toca su lógica.
- Al cerrar cada slice de código, respetar el gate obligatorio del repo (`lint`, typecheck, tests, build; Prisma validate si corresponde o CI lo exige). Ejecutarlo una sola vez sobre el diff final, aprovechando la CI cuando corresponda y sin repetir checks que ya pasaron sobre el mismo commit. Si un check falla, corregir y volver a correr lo necesario; no volver a ejecutar todo por reflejo. Cambios de documentación no requieren gate de app.
- Una revisión E2E final en preview con Stripe test mode y cuentas de prueba/autorizadas. Happy path y negativos relevantes (cuenta duplicada, pago cancelado y autorización). No inventar resultados ni realizar cobros reales. Safari real si disponible; si no, marcar prueba móvil pendiente y entregar la URL a Product tras deployment, sin afirmar que se probó en ese dispositivo.
- Salir del loop al cumplir los criterios aplicables y pasar el gate. No ampliar scope ni iterar por perfeccionismo. Reportar fallos reales, sin generar reportes extensos ni repetir investigación.

### Cierre de cada slice

Entregar: SHA, rama main, deployment/URL verificables, archivos relevantes, pruebas ejecutadas y resultado, captura solo si aporta evidencia, y bloqueos pendientes. Confirmar que Vercel realmente despliega ese commit y que la ruta responde; si aún está construyendo o falla, reportar el estado. No marcar shipped hasta que el slice funcione en su superficie prevista.

Rollback: revertir el commit/PR problemático y restaurar deployments anteriores coordinadamente; conservar compras y usuarios creados. Si A falla, preservar B funcional en el Hub. No borrar DB.

## 7. Fuera de alcance

Marketplace/terapia, Psychat, agentes y pagos Web3, migración de proveedores o cuentas existentes, refactor global del Hub, nueva DB/repo, nuevo LMS, contenido no preparado, rediseño de marca, cambio de precios, roadmap del resto del ecosistema.

**Resultado esperado:** Academia puede vender sin esperar al marketplace. MotusDAO conserva su infraestructura y activa los demás productos en releases posteriores.
