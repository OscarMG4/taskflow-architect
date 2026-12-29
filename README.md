# TaskFlow Architect

Gestión de tareas repartida en tres servicios que siguen funcionando cuando uno de ellos se cae: una API en TypeScript, un worker de métricas en Python y un cliente en React.

## Cómo levantarlo

Solo necesitas Docker con Compose:

```bash
docker compose up --build
```

Abre <http://localhost:8080>, crea una cuenta y listo. No hay que copiar ningún `.env`: las contraseñas y la clave JWT se generan al azar en el primer arranque y se guardan en volúmenes de Docker, fuera del repositorio. Cada servicio solo ve las que usa.

Si los puertos 8080 o 3000 están ocupados, usa `WEB_PORT=9000 API_PORT=9001 docker compose up --build`.

## La prueba que mejor lo resume

Con el sistema levantado:

```bash
./scripts/demo-resilience.sh
```

Apaga el worker, RabbitMQ y la base del worker, uno por uno, y crea tareas durante cada caída. Después reenvía todos los eventos por duplicado. Tras cada falla pide un reporte y comprueba que las cifras sean exactas.

## Arquitectura

```mermaid
flowchart LR
  user([Usuario]) --> web["Web<br/>React + Nginx"]
  web -->|/api| api["API<br/>TypeScript"]
  api -->|"tarea + evento<br/>en una transacción"| db[("PostgreSQL<br/>taskflow")]
  db -->|"eventos pendientes"| relay["Relay<br/>(dentro de la API)"]
  relay -->|"publica y espera confirmación"| mq{{RabbitMQ}}
  mq --> worker["Worker<br/>Python"]
  mq -.->|"mensajes inválidos"| dead[/Cola de fallos/]
  worker --> analytics[("PostgreSQL<br/>analytics")]
  worker -->|escribe| reports[("Reportes<br/>volumen o S3")]
  api -->|lee| reports
```

| Carpeta | Contenido |
|---|---|
| [`api`](api) | Tareas, autenticación y publicación de eventos |
| [`worker`](worker) | Métricas y reportes |
| [`web`](web) | Cliente y proxy inverso |
| [`contracts`](contracts) | JSON Schema de los mensajes, que la API y el worker comprueban en sus tests |
| [`infra/linux`](infra/linux) | Instalación en un servidor Ubuntu |
| [`infra/aws`](infra/aws) | Terraform y diagrama del despliegue |

La API se organiza en capas, y las dependencias apuntan siempre hacia el dominio:

```text
http ─────────────┐
                  ├──> application ──> domain
infrastructure ───┘
```

`main.ts` es el único archivo que sabe qué implementación hay detrás de cada interfaz.

## Patrones de diseño y por qué

| Patrón | Dónde | Qué problema resuelve |
|---|---|---|
| **Transactional Outbox** | [`outbox-relay.ts`](api/src/infrastructure/postgres/outbox-relay.ts) | Guardar en la base y publicar en RabbitMQ no puede hacerse en una sola transacción. El evento se guarda junto a la tarea y se publica después, así que nunca se pierde. |
| **Repository** | [`ports.ts`](api/src/application/ports.ts) | Los casos de uso no conocen SQL y se prueban en memoria. |
| **Inyección de dependencias** | [`main.ts`](api/src/main.ts) | Todo llega por constructor, sin contenedor ni decoradores: el grafo completo se lee en un archivo. |
| **Strategy** | [`exporters.py`](worker/taskflow_worker/exporters.py) y [almacenamiento](api/src/infrastructure/storage) | JSON o CSV, y disco o S3, sin condicionales en la lógica. |
| **Factory** | [`create-report-storage.ts`](api/src/infrastructure/storage/create-report-storage.ts) | Elige disco o S3 según la configuración. Es una función, y quien lee los reportes no sabe cuál recibió. |

SOLID, con ejemplos concretos:

- **Responsabilidad única:** los errores se convierten en respuestas HTTP en [un solo lugar](api/src/http/error-handler.ts); el dominio no conoce códigos de estado.
- **Abierto/cerrado:** un formato de reporte nuevo es una función más en el worker, sin modificar cómo se calculan ni se guardan los reportes. Solo hay que agregar su nombre a la lista de formatos permitidos en el contrato, la API, su base de datos y la web.
- **Sustitución:** los tests usan repositorios en memoria en lugar de PostgreSQL sin tocar los casos de uso.
- **Segregación:** la API solo puede leer reportes y el worker solo puede escribirlos.
- **Inversión:** `application` define las interfaces e `infrastructure` las implementa.

El detalle de cada decisión, con lo que descarté y su costo, está en [docs/decisions.md](docs/decisions.md).

## API

| Método y ruta | Descripción |
|---|---|
| `POST /auth/register` | Crea una cuenta |
| `POST /auth/login` | Devuelve un JWT |
| `GET /tasks?status=&limit=&offset=` | Lista las tareas del usuario |
| `POST /tasks` | Crea una tarea |
| `PATCH /tasks/:id/status` | Cambia el estado: `pending`, `in_progress` o `completed` |
| `DELETE /tasks/:id` | Elimina una tarea |
| `POST /reports` | Pide un reporte en `json` o `csv` |
| `GET /reports/:id` | Descarga el reporte, o responde 409 si aún se genera |

Todos los errores tienen la misma forma: `{ "error": { "code", "message", "details"? } }`.

## Tests

```bash
cd api && npm ci && npm test       # dominio, casos de uso, HTTP y contratos
cd web && npm ci && npm test       # flujos de la interfaz
docker build --target test --build-context contracts=contracts -t worker-test worker
docker run --rm worker-test        # worker
```

[GitHub Actions](.github/workflows/ci.yml) ejecuta además los tests contra PostgreSQL, las pruebas de Terraform y la demo de resiliencia completa.

## Linux y AWS

- **Linux:** [`setup.sh`](infra/linux/setup.sh) deja la aplicación en un Ubuntu 24.04, con usuario propio sin acceso a consola, servicio de systemd, Nginx como proxy inverso y [respaldo diario](infra/linux/backup.sh) de las bases. Ese usuario pertenece al grupo `docker`, que en la práctica equivale a ser root: lo acepté para administrar los contenedores desde systemd, y la alternativa más segura es Docker sin root (*rootless*).
- **AWS:** [`infra/aws`](infra/aws) describe el despliegue en ECS Fargate con RDS, Amazon MQ, S3 y CloudWatch.

## Qué mejoraría con una semana más

1. **Trazabilidad:** un identificador que acompañe cada petición hasta el worker, con OpenTelemetry.
2. **Limpieza de la outbox:** hoy conserva los eventos publicados, lo que sirve para reenviarlos, pero crece sin límite.
3. **Reportes fallidos:** si una petición termina en la cola de fallos, el usuario la ve siempre en proceso. Debería recibir un error.
4. **Sesiones:** cookie `HttpOnly` con renovación en lugar de guardar el JWT en `sessionStorage`, para que un ataque XSS no pueda leerlo.
5. **Bases en AWS:** un usuario con permisos limitados para cada servicio, separado del que ejecuta las migraciones.
