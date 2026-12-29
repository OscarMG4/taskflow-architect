locals {
  rabbitmq_host = regex("^amqps://([^:]+)", aws_mq_broker.main.instances[0].endpoints[0])[0]

  backend_environment = {
    DB_USER        = local.name
    DB_CA_FILE     = "/etc/ssl/rds-ca.pem"
    RABBITMQ_HOST  = local.rabbitmq_host
    RABBITMQ_PORT  = "5671"
    RABBITMQ_TLS   = "true"
    RABBITMQ_USER  = local.name
    REPORTS_BUCKET = aws_s3_bucket.reports.id
  }

  services = {
    web = {
      replicas    = 2
      port        = 8080
      health      = "http://127.0.0.1:8080/"
      environment = { API_HOST = "api.${aws_service_discovery_private_dns_namespace.main.name}" }
      secrets     = {}
    }
    api = {
      replicas = var.api_replicas
      port     = 3000
      # not /ready: ECS replaces unhealthy tasks, which would not fix a database outage
      health = "http://127.0.0.1:3000/live"
      environment = merge(local.backend_environment, {
        DB_HOST = aws_db_instance.main["api"].address
        DB_NAME = local.databases.api
      })
      secrets = { DB_PASSWORD = "api-db", RABBITMQ_PASSWORD = "rabbitmq", JWT_SECRET = "jwt" }
    }
    # a single worker, together with the relay lock in the API, keeps events in order
    worker = {
      replicas = 1
      port     = null
      health   = null
      environment = merge(local.backend_environment, {
        DB_HOST            = aws_db_instance.main["worker"].address
        DB_NAME            = local.databases.worker
        AWS_DEFAULT_REGION = var.region
      })
      secrets = { DB_PASSWORD = "worker-db", RABBITMQ_PASSWORD = "rabbitmq" }
    }
  }
}

resource "aws_ecr_repository" "main" {
  for_each             = local.services
  name                 = "${local.name}/${each.key}"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecs_cluster" "main" {
  name = local.name

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_service_discovery_private_dns_namespace" "main" {
  name = "${local.name}.internal"
  vpc  = aws_vpc.main.id
}

resource "aws_service_discovery_service" "api" {
  name = "api"

  dns_config {
    namespace_id   = aws_service_discovery_private_dns_namespace.main.id
    routing_policy = "MULTIVALUE"

    dns_records {
      type = "A"
      ttl  = 10
    }
  }
}

resource "aws_ecs_task_definition" "main" {
  for_each                 = local.services
  family                   = "${local.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution[each.key].arn
  task_role_arn            = aws_iam_role.task[each.key].arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "ARM64"
  }

  container_definitions = jsonencode([{
    name      = each.key
    image     = "${aws_ecr_repository.main[each.key].repository_url}:${var.image_tag}"
    essential = true

    readonlyRootFilesystem = each.key != "web"

    environment = [for name, value in each.value.environment : { name = name, value = value }]
    secrets = [for name, secret in each.value.secrets : {
      name      = name
      valueFrom = aws_secretsmanager_secret.main[secret].arn
    }]

    portMappings = each.value.port == null ? [] : [{ containerPort = each.value.port }]
    healthCheck = each.value.health == null ? null : {
      command     = ["CMD", "wget", "-qO-", each.value.health]
      startPeriod = 30
    }

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.main[each.key].name
        awslogs-region        = var.region
        awslogs-stream-prefix = each.key
      }
    }
  }])
}

resource "aws_ecs_service" "main" {
  for_each        = local.services
  name            = each.key
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.main[each.key].arn
  desired_count   = each.value.replicas
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = each.key == "worker" ? 0 : 100
  deployment_maximum_percent         = each.key == "worker" ? 100 : 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = values(aws_subnet.private)[*].id
    security_groups  = [aws_security_group.main[each.key].id]
    assign_public_ip = false
  }

  dynamic "load_balancer" {
    for_each = each.key == "web" ? [1] : []
    content {
      target_group_arn = aws_lb_target_group.web.arn
      container_name   = "web"
      container_port   = 8080
    }
  }

  dynamic "service_registries" {
    for_each = each.key == "api" ? [1] : []
    content {
      registry_arn = aws_service_discovery_service.api.arn
    }
  }

  depends_on = [
    aws_lb_listener.https,
    aws_iam_role_policy.execution,
    aws_iam_role_policy.reports,
    aws_secretsmanager_secret_version.main,
  ]
}

resource "aws_lb" "main" {
  name                       = local.name
  load_balancer_type         = "application"
  security_groups            = [aws_security_group.main["alb"].id]
  subnets                    = values(aws_subnet.public)[*].id
  drop_invalid_header_fields = true
  enable_deletion_protection = true
}

resource "aws_lb_target_group" "web" {
  name                 = "${local.name}-web"
  vpc_id               = aws_vpc.main.id
  target_type          = "ip"
  protocol             = "HTTP"
  port                 = 8080
  deregistration_delay = 30

  health_check {
    path = "/"
  }
}

resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.main.arn
  protocol          = "HTTPS"
  port              = 443
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
}

resource "aws_lb_listener" "redirect" {
  load_balancer_arn = aws_lb.main.arn
  protocol          = "HTTP"
  port              = 80

  default_action {
    type = "redirect"

    redirect {
      protocol    = "HTTPS"
      port        = "443"
      status_code = "HTTP_301"
    }
  }
}

output "load_balancer_dns_name" {
  value = aws_lb.main.dns_name
}

output "repository_urls" {
  value = { for name, repository in aws_ecr_repository.main : name => repository.repository_url }
}
