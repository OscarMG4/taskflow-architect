# Despliegue en AWS

```mermaid
flowchart TB
  user([Usuario]) -->|HTTPS| alb

  subgraph vpc["VPC, dos zonas de disponibilidad"]
    subgraph public["Subredes públicas"]
      alb[Application Load Balancer]
      nat[NAT Gateway]
    end
    subgraph private["Subredes privadas"]
      web["ECS Fargate<br/>web × 2"]
      api["ECS Fargate<br/>API × 2"]
      worker["ECS Fargate<br/>worker × 1"]
      apidb[("RDS PostgreSQL<br/>taskflow")]
      workerdb[("RDS PostgreSQL<br/>analytics")]
      mq{{"Amazon MQ<br/>RabbitMQ"}}
    end
  end

  s3[("S3<br/>reportes")]
  secrets[Secrets Manager]
  logs["CloudWatch<br/>logs y alarmas"]
  sns[SNS] -->|correo| team([Equipo])

  alb --> web --> api
  api --> apidb
  api -->|TLS| mq -->|TLS| worker
  worker --> workerdb
  worker -->|solo escribe| s3
  s3 -->|solo lee| api
  secrets -.-> api & worker
  web & api & worker -.-> logs --> sns
```

## Por qué cada servicio

| Servicio | Motivo |
|---|---|
| **ECS Fargate** | Ejecuta las mismas imágenes que en local, sin administrar servidores. Kubernetes sería demasiado para tres servicios. |
| **RDS** | Respaldos, copia en otra zona y cifrado. Una instancia por servicio, igual que en local. |
| **Amazon MQ** | Es RabbitMQ administrado: el código no cambia. Con SQS habría que reescribir la mensajería. |
| **S3** | Guarda los reportes, que caducan a los 90 días. |
| **Secrets Manager** | Entrega las contraseñas a los contenedores sin que aparezcan en su definición. |

## Seguridad

- **Red:** solo el balanceador es accesible desde Internet. [`security.tf`](security.tf) enumera las seis conexiones internas permitidas; las bases y RabbitMQ no pueden iniciar ninguna.
- **Mínimo privilegio:** cada servicio tiene su propio rol. La API solo lee reportes, el worker solo los escribe, y cada uno accede únicamente a sus secretos.
- **Cifrado:** HTTPS hacia el usuario, y TLS con verificación de certificado hacia las bases y RabbitMQ.

## Alarmas

| Alarma | Significado |
|---|---|
| Cola de fallos con mensajes | El worker rechazó algo: hay que revisarlo |
| Más de 1000 mensajes en espera | El worker está detenido o no da abasto |
| Reintentos de la outbox | La API no logra publicar. No se pierde nada, pero los reportes se atrasan |
| Errores 5xx | Los usuarios están viendo fallos |

## Cómo se desplegaría

Requiere un certificado de ACM y un bucket privado para el estado de Terraform.

```bash
cd infra/aws
terraform init -backend-config=bucket=MI_BUCKET -backend-config=key=taskflow.tfstate -backend-config=region=us-east-1
export TF_VAR_certificate_arn=... TF_VAR_alert_email=... TF_VAR_image_tag=$(git rev-parse --short HEAD)

# 1. los repositorios de imágenes
terraform apply -target=aws_ecr_repository.main

# 2. las imágenes; la etapa "aws" agrega el certificado raíz de RDS
aws ecr get-login-password | docker login --username AWS --password-stdin CUENTA.dkr.ecr.us-east-1.amazonaws.com
REGISTRY=CUENTA.dkr.ecr.us-east-1.amazonaws.com/taskflow
docker build --platform linux/arm64 --push -t "$REGISTRY/web:$TF_VAR_image_tag" ../../web
docker build --platform linux/arm64 --push --target aws -t "$REGISTRY/api:$TF_VAR_image_tag" ../../api
docker build --platform linux/arm64 --push --target aws --build-context contracts=../../contracts -t "$REGISTRY/worker:$TF_VAR_image_tag" ../../worker

# 3. el resto
terraform apply
```

## Qué está comprobado y qué no

No se ha desplegado en una cuenta real. Sí se comprobó lo siguiente:

- `terraform validate` y `terraform test`, que simula los recursos y revisa la red, los permisos y los secretos.
- Las imágenes de la etapa `aws` contra PostgreSQL y RabbitMQ con TLS obligatorio y un S3 simulado, con dos réplicas de la API.

## Límites conocidos

- Hay un solo NAT Gateway y un solo nodo de RabbitMQ, para reducir el costo. Si RabbitMQ cae, los eventos esperan en la outbox.
- El estado de Terraform contiene las contraseñas: su bucket debe ser privado y estar cifrado.
