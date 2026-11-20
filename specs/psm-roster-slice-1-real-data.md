# Mis usuarios — slice 1: roster y métricas reales — Spec

> Status: **IMPLEMENTED locally — user visual QA pending** · Owner: product + eng · Slice size: ≤1 day
>
> Purpose: un PSM abre `/mis-usuarios` y ve sus matches y métricas reales, sin pacientes,
> fechas, progreso, notas ni KPIs inventados. Programa padre:
> [human-supervision-and-psm-roster](./human-supervision-and-psm-roster.md).

---

## 1. Scope (what this slice delivers)

- `GET /api/matching/psm/[psmId]` conserva su contrato y agrega `metrics`: usuarios activos,
  sesiones de hoy en la zona horaria del perfil PSM, solicitudes `requested` y promedio/conteo
  de reseñas publicadas.
- `/mis-usuarios` consume ese endpoint con la sesión actual y muestra activos, historial,
  capacidad, consultorio y resúmenes consentidos.
- Búsqueda y filtros operan sobre los matches reales. Loading, error y estados vacíos son
  explícitos. Cero y “Sin reseñas” son resultados válidos.
- Se eliminan el array mock, los KPIs fijos, progreso/notas inventados, “Nuevo usuario” y
  acciones sin destino.

## 2. Non-goals (explicitly out of scope)

- No cambios de Prisma, migraciones, seeds ni datos de producción.
- No expediente, notas de tratamiento, porcentaje de progreso ni alta manual de pacientes.
- No últimas/próximas sesiones por paciente ni mensajería nueva.
- No supervisión humana, credencial de supervisor, catálogo, pagos ni cambios en `/supervision`.
- No cambios en Psychat, wallet, founding o navegación.

## 3. Context / anchors

- `app/mis-usuarios/page.tsx` — mock a sustituir; `app/mis-usuarios/layout.tsx` ya exige PSM.
- `app/api/matching/psm/[psmId]/route.ts` — auth self/admin, matches, historial y consultorio.
- `app/perfil/page.tsx` + `PatientSharedSummariesPanel` — bandeja y resúmenes ya implementados.
- `prisma/schema.prisma` — `Match`, `Session`, `Review`, `PSMProfile.timezone`.
- `lib/psm/roster-metrics.ts` — cálculo server-side y rango del día con `Intl`.
- `lib/psm/roster-view.ts` — helpers puros de presentación/búsqueda/filtro.

## 4. Acceptance criteria (Given / When / Then)

1. **Given** un PSM con sesión y matches, **when** abre `/mis-usuarios`, **then** ve los activos,
   historial, capacidad y consultorios devueltos por el API; cada activo puede abrir su panel de
   resúmenes consentidos.
2. **Given** sesiones y reseñas del PSM, **when** carga la página, **then** activos = matches
   `active`; hoy = sesiones con `scheduledStart` dentro del día local del perfil y estado distinto
   de `cancelled`; pendientes = sesiones `requested`; valoración = promedio de `Review` publicadas.
3. **Given** cero sesiones o cero reseñas, **when** carga la página, **then** muestra `0` o
   `Sin reseñas`, nunca números de relleno.
4. **Given** una zona horaria con cambio DST, **when** se calcula “hoy”, **then** los límites UTC
   corresponden a medianoches locales reales; una zona inválida usa `America/Mexico_City`.
5. **Negative path:** **given** una petición sin sesión o de otra cuenta, **when** consulta el API,
   **then** los guards existentes responden 401/403; una zona IANA inválida no rompe el cálculo.
6. **Given** búsqueda/filtros y estados de red, **when** el PSM interactúa, **then** los resultados
   se filtran localmente y error/vacío permiten reintentar o explican que no hay matches.
7. **Given** el código del slice, **when** se inspecciona la página, **then** no quedan datos 2024,
   KPIs hardcodeados, progreso clínico ni acciones falsas.

## 5. Data / schema changes

- Prisma model deltas: ninguno.
- Migration / rollback: no aplica. Rollback de código con `git revert` de los commits del slice.
- Seed impact: ninguno; las pruebas usan fakes y fechas fijas.

## 6. API contract

| Method | Path | Auth | Request | Response | Notes |
|--------|------|------|---------|----------|-------|
| GET | `/api/matching/psm/[psmId]` | self PSM o admin | path `psmId` | contrato actual + `metrics` | Sin escrituras clínicas; conserva auditoría existente |

```text
metrics: {
  activeUsers: number,
  sessionsToday: number,
  pendingSessions: number,
  reviewAverage: number | null,
  reviewCount: number,
  timeZone: string
}
```

## 7. QA gate (Definition of Done for this slice)

- [x] Criterios 1–7 mapeados a pruebas de métricas/helpers, guards existentes e inspección de UI.
- [x] `npm run lint` pasa: 0 errores; 30 warnings preexistentes fuera de este slice.
- [x] `npx tsc --noEmit` pasa.
- [x] `npm test` pasa: 62 archivos, 249/249 pruebas, incluidos DST, cero reseñas y filtros.
- [x] `npx prisma validate` pasa (sin cambios de schema).
- [x] `npm run build` pasa: 150 páginas estáticas generadas.
- [x] Evidencia: archivos, commits y salida del gate registrados; prueba visual local queda con el usuario.
- [x] Non-goals respetados y cambios wallet/founding fuera de los commits.

### 7.1 Evidencia — 2026-11-20

| Commit | Entrega |
|--------|---------|
| `fb24054` | Programa y spec lock del slice; tag `psm-roster-baseline-pre-slice-1-2026-11-20` |
| `cc787a9` | Métricas Postgres, timezone/DST y 6 pruebas |
| `f7e2496` | UI real, búsqueda/filtros y 3 pruebas adicionales |

Gate ejecutado sobre `f7e2496`: `npm run lint && npx tsc --noEmit && npm test && npx prisma validate && npm run build`
(exit 0). No hubo migraciones, seeds, escrituras en DB ni cambios en `/supervision`. Falta únicamente
la comprobación visual con una cuenta PSM en local antes de considerar cerrada la QA de usuario.

## 8. Exit conditions (when the loop stops)

El loop termina cuando todos los criterios y el gate pasan, sin hallazgos críticos abiertos.
Después se entrega al usuario para probar `/mis-usuarios` en local; no se empieza supervisión.

## 9. Decisions — LOCKED

1. Extender el endpoint de matching existente, no crear una segunda fuente de roster.
2. Las métricas se agregan en Postgres; no se descarga todo el historial para contar en el cliente.
3. “Hoy” usa `PSMProfile.timezone`, con fallback `America/Mexico_City`; se calcula server-side.
4. Valoración sin reseñas es `null`, no `0` ni `4.8`.
5. El alta de pacientes sigue siendo reserva/matching; no hay botón “Nuevo usuario”.
