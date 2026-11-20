# Supervisión humana + bandeja Mis usuarios — SDD de programa

> Status: **LOCKED for product** · Owner: product + eng · Código: **slice 1 implementado; 2–5 no empezados**
>
> `/supervision` sigue siendo mock (datos 2024). `/mis-usuarios` ya usa matches y métricas reales
> en el slice 1, pendiente de QA visual local. Este doc fija qué significa “real en prod”.
> Los slices de implementación salen de aquí, uno por PR. Estado vivo: [STATUS.md](./STATUS.md).

---

## 1. Dos productos, no uno

| Superficie | Qué es | Quién |
|------------|--------|--------|
| **`/supervision`** | Supervisión **humana**. Un PSM con maestría acreditada supervisa a otro PSM que atiende casos. Catálogo, agenda, reserva, pago y consultorio. | PSM supervisado ↔ PSM supervisor |
| **`/mis-usuarios`** | Bandeja del PSM sobre **sus pacientes** (matches usuario–PSM). Métricas reales. | PSM ↔ pacientes |
| **`/psychat`** | Interfaz de **MotusAI**. Hoy el rol PSM usa la función de supervisión analítica. Después habrá un toggle de modos. No es la oferta de supervisión humana. | Persona ↔ modelo |

`participaSupervision` en `PSMProfile` es una casilla de interés del intake. **No** acredita a nadie como supervisor.

Psychat no lee expedientes ni notas de supervisión por su cuenta. El puente es un resumen que el PSM elige enviar.

---

## 2. Decisiones bloqueadas

1. **Supervisor = credencial encima de un PSM ya aprobado**, no un rol nuevo de `User`. Primero `verificationStatus = approved` (el gate actual de `/admin/psm`). Después una solicitud aparte: `supervisorStatus` (`pending` | `approved` | `rejected` | `suspended`).
2. **Solo un supervisor `approved`** aparece en el catálogo y puede publicar huecos de supervisión.
3. **La relación supervisado–supervisor no reutiliza `Match`.** `Match` es paciente–PSM y consume `maxActivePatients`. Un modelo paralelo (`SupervisionEngagement` + `SupervisionSession`) evita mezclar capacidad clínica con colegas.
4. **El flujo visible copia usuario → PSM:** catálogo público, ficha, disponibilidad, reservar, pagar, sala Jitsi privada. Mismos rieles de pago que terapia: Stripe Connect (Accounts v2), CLABE/SPEI y escrow, según lo que el supervisor tenga habilitado. Mismo criterio que [therapy-payments-clabe-connect](./therapy-payments-clabe-connect.md) y [stripe-connect-therapy-v2](./stripe-connect-therapy-v2.md).
5. **La agenda de supervisión no comparte filas con la de pacientes.** `ProviderAvailabilitySlot` gana un `purpose`: `therapy` (default, filas actuales) | `supervision`. Un hueco no se puede reservar en los dos catálogos.
6. **Precio propio.** `supervisionSessionPrice` + moneda en el perfil del supervisor. No se hereda `sessionPrice` de terapia.
7. **El caso del paciente no viaja crudo.** La nota de sesión y el resumen para MotusAI van sin nombre, email ni identificadores del paciente. El supervisado declara que el material está anonimizado. Auditoría con `recordClinicalAccess`.
8. **Puente MotusAI (slice posterior, contrato ahora):** al cerrar una supervisión, el supervisado puede guardar un `SupervisionSummary`. Desde ahí, “Analizar con Psychat” adjunta ese texto como contexto de un turno, con consentimiento explícito. No hay sync automático ni lectura del hilo de Psychat hacia el supervisor humano.
9. **`/mis-usuarios` muestra solo números que salen de la base.** Si un conteo es cero, se muestra cero. No hay progreso de tratamiento inventado.

---

## 3. Qué ya existe y se reutiliza

| Pieza | Dónde | Uso |
|-------|--------|-----|
| Aprobación PSM | `PSMProfile.verificationStatus`, `/admin/psm`, `app/api/onboarding/psm` | Precondición del supervisor |
| Agenda | `ProviderAvailabilitySlot`, `/api/provider-availability`, `AvailabilityManager` | Misma UI; filtro `purpose` |
| Reserva terapia | `POST /api/psm/[slug]/book`, holds Stripe, escrow | Plantilla; rutas nuevas de supervisión |
| Sala | `buildOfficeJitsiUrl` | Sala por `SupervisionSession`, no la del paciente |
| Reseñas | `Review` | Promedio real en Mis usuarios si hay filas |
| Resúmenes al PSM | `ConsentedClinicalSummary`, `PatientSharedSummariesPanel` | Se muestran en la bandeja; no se reenvían a Psychat |

---

## 4. Métricas de `/mis-usuarios`

Sustituyen los KPIs fijos (12, 8, 3, 4.8).

| Tarjeta | Cálculo |
|---------|---------|
| Usuarios activos | `Match` del PSM con `status = active` |
| Sesiones hoy | `Session` del PSM con `scheduledStart` en el día local del perfil y status distinto de `cancelled` |
| Pendientes | `Session` del PSM en `requested` |
| Valoración | Promedio de `Review.rating` con `psmId` = el profesional y `status = published`. Si no hay reseñas, la tarjeta dice “Sin reseñas”, no un número. |

La lista de cada paciente usa `GET /api/matching/psm/[psmId]`: nombre, contacto, problemática, tipo de atención, fecha de emparejamiento, enlace al consultorio, resúmenes consentidos. Historial = matches no activos.

“Nuevo usuario” **no** crea un paciente a mano. El alta sigue siendo reserva / matching. El botón sale de la página.

Progreso % y notas clínicas del mock **no** se inventan. Notas de tratamiento quedan fuera hasta que exista un modelo propio.

---

## 5. Flujo de supervisión humana

```text
PSM aprobado
  → solicita ser supervisor (formación, años, documento de maestría / acreditación)
  → admin aprueba o rechaza (cola paralela a /admin/psm)
  → publica huecos purpose=supervision y precio
  → otro PSM abre el catálogo, elige hueco, paga (Stripe / SPEI / escrow)
  → se crea SupervisionEngagement (si no había uno activo) + SupervisionSession
  → ambos entran a una sala Jitsi de esa sesión
  → al cerrar, el supervisado redacta un resumen anonimizado
  → opcional: adjunta ese resumen a un turno de Psychat
```

Reglas:

- El solicitante de la credencial ya es `verificationStatus = approved`. Si no, la API responde 403.
- Un PSM no reserva supervisión consigo mismo.
- Un supervisor `suspended` o `rejected` desaparece del catálogo y no cobra sesiones nuevas. Las ya pagadas se completan o se reembolsan con la política de terapia.
- Capacidad: `maxActiveSupervisees` (default 8), independiente de `maxActivePatients`.
- Copy de producto: “Supervisión clínica con un profesional acreditado”. Psychat se nombra “MotusAI”, nunca como sustituto de esta sesión.

---

## 6. Datos nuevos (cuando se implemente)

No migrar hasta el slice que los usa.

```text
PSMProfile
  supervisorStatus            enum default none   // none | pending | approved | rejected | suspended
  supervisorCredentialNote    string?
  supervisorDocumentPath      string?
  supervisorVerifiedAt        datetime?
  supervisorVerifiedByUserId  string?
  supervisionSessionPrice     int?
  supervisionCurrency         string default MXN
  maxActiveSupervisees        int default 8

ProviderAvailabilitySlot
  purpose                     enum default therapy  // therapy | supervision

SupervisionEngagement
  id, superviseeUserId, supervisorUserId, status, startedAt, endedAt

SupervisionSession
  id, engagementId, slotId?, status, scheduledStart, scheduledEnd,
  externalUrl, stripe*, paidAt, completedAt, cancelledAt
  // mismos estados que Session: requested | accepted | completed | cancelled

SupervisionSummary
  id, supervisionSessionId, authorUserId,
  bodyText,           // anonimizado; lo escribe el supervisado
  sharedToPsychatAt,  // null hasta el consentimiento de ese envío
  createdAt
```

`SupervisionSummary.bodyText` no guarda el expediente. El envío a Psychat registra `ClinicalAccessLog` con `reason = supervision_summary_to_psychat`.

---

## 7. Slices (orden)

| # | Entrega visible | Tamaño |
|---|-----------------|--------|
| **1** | `/mis-usuarios` lee matches reales + las 4 métricas de §4. Mock borrado. | ≤1 día |
| **2** | Solicitud y cola admin de supervisor. Sin catálogo todavía. | ≤1 día |
| **3** | Agenda `purpose=supervision` + catálogo de supervisores aprobados. | ≤1 día |
| **4** | Reservar + pagar + sala. Mismos rieles que terapia. | 1–2 días |
| **5** | Resumen de la sesión + botón “Analizar con Psychat” (adjunto explícito). El toggle de modos de Psychat es otro spec. | ≤1 día |

Cada slice: spec corto copiado de `_TEMPLATE.md`, migración con rollback si toca schema, gate del repo.

---

## 8. Fuera de este programa

- Toggle de modos dentro de Psychat (exploración, reporte, otros). Solo se reserva el gancho del resumen.
- Certificar “maestría” con un verificador externo automático. La aprobación es humana en admin, igual que la cédula del PSM.
- Notas de tratamiento ni % de progreso en Mis usuarios.
- Que el supervisor humano lea el archivo cifrado de Psychat o la bitácora del paciente.

---

## 9. Anclas

- Mock a reemplazar: `app/supervision/page.tsx`, `app/mis-usuarios/page.tsx`, nav en `lib/navigation.ts`
- Bandeja real ya dibujada en Perfil: `app/perfil/page.tsx` (bloque PSM) + `GET /api/matching/psm/[psmId]`
- Agenda: `components/psm/AvailabilityManager.tsx`, `prisma` `ProviderAvailabilitySlot`
- Pagos: `app/api/psm/[slug]/book/route.ts`, `TherapyCheckoutHold`, `app/api/psm/escrow-sessions/route.ts`
- Aprobación: `app/admin/psm/page.tsx`, `VerificationStatus`
