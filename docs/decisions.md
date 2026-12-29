# Decisiones técnicas

Cada decisión indica qué descarté y qué costo acepté.

## 1. Outbox en lugar de publicar directo

- **Decisión:** la tarea y su evento se guardan en la misma transacción. Un proceso dentro de la API publica los pendientes y solo los marca cuando RabbitMQ confirma que llegaron a una cola. Si hay varias réplicas de la API, un bloqueo en PostgreSQL deja publicar a una sola a la vez, para conservar el orden.
- **Descarté:** publicar justo después de guardar. Si el proceso o RabbitMQ caen entre ambos pasos, el evento se pierde y nadie se entera.
- **Costo:** los eventos llegan con hasta medio segundo de retraso y pueden repetirse. Agregar réplicas de la API no acelera la publicación.

## 2. Versión de la tarea en lugar de una tabla de mensajes procesados

- **Decisión:** cada cambio aumenta la versión de la tarea, y el worker solo aplica versiones más nuevas que la guardada. Eso descarta a la vez duplicados y eventos atrasados.
- **Descarté:** guardar el identificador de cada evento. Evita duplicados, pero no resuelve el desorden, y la tabla crece sin fin.
- **Costo:** el worker conserva las tareas borradas, marcadas como tales, para que un evento atrasado no las reviva.

La misma versión evita que dos peticiones simultáneas se pisen: la segunda recibe un 409.

## 3. RabbitMQ en lugar de HTTP o Redis

- **Decisión:** RabbitMQ con colas *quorum*, límite de entregas y cola de fallos.
- **Descarté:** HTTP, porque el worker tendría que estar encendido para que la API funcione; y Redis, porque los reintentos y la cola de fallos habría que construirlos.
- **Costo:** un servicio más que operar.

## 4. Tres respuestas distintas ante un error en el worker

| Situación | Respuesta |
|---|---|
| El mensaje no cumple el contrato | A la cola de fallos, porque reintentar no lo arregla |
| La base no responde | Conserva el mensaje y espera, para no gastar sus entregas en una caída |
| Error inesperado | Vuelve a la cola, y tras varias entregas pasa a la de fallos |

## 5. El reporte se pide por la misma cola que los eventos

- **Decisión:** la petición viaja detrás de los cambios anteriores, así que el reporte los incluye. La API responde 202 y el cliente consulta hasta que está listo.
- **Descarté:** que la API llame al worker por HTTP. El reporte podría omitir una tarea recién creada y fallaría con el worker apagado.
- **Costo:** el cliente tiene que esperar el resultado, y el orden solo se garantiza con una réplica del worker.

## 6. Una base de datos por servicio

- **Decisión:** el worker guarda su propia copia de lo que necesita para las métricas.
- **Descarté:** que leyera la base de la API. Cualquier cambio en sus tablas rompería el worker, y los reportes competirían con los usuarios.
- **Costo:** datos duplicados y métricas que se actualizan con un ligero retraso.

## 7. Contratos en JSON Schema

- **Decisión:** los mensajes se definen en [`contracts`](../contracts). Los tests de la API comprueban que los eventos reales los cumplan, y el worker valida con ellos cada mensaje que recibe.
- **Motivo:** son dos lenguajes, así que ningún compilador avisa si se desincronizan.
- **Costo:** agregar un campo exige actualizar también el contrato. Quitar o renombrar uno rompe a los consumidores.

## 8. Express en lugar de NestJS

- **Decisión:** Express e inyección por constructor.
- **Descarté:** NestJS. Aporta estructura, pero su contenedor y sus decoradores ocultarían justo lo que este reto quiere ver.
- **Costo:** con muchos más módulos, conectar todo a mano sería tedioso.

## 9. Secretos generados al arrancar

- **Decisión:** un contenedor los crea al azar en el primer arranque. Cada servicio recibe un volumen con solo los secretos que usa, así que el worker no puede leer la clave JWT.
- **Descarté:** valores por defecto en `compose.yaml`, que serían credenciales en el repositorio, y pedir que se copie un `.env`, que rompe el arranque con un único comando.
- **Costo:** solo sirve para una máquina. En AWS se usa Secrets Manager.
