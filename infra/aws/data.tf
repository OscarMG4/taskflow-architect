locals {
  databases = {
    api    = "taskflow"
    worker = "analytics"
  }
}

resource "random_password" "main" {
  for_each = toset(["api-db", "worker-db", "rabbitmq", "jwt"])
  length   = 40
  special  = false
}

resource "aws_secretsmanager_secret" "main" {
  for_each    = random_password.main
  name_prefix = "${local.name}/${each.key}-"
}

resource "aws_secretsmanager_secret_version" "main" {
  for_each      = random_password.main
  secret_id     = aws_secretsmanager_secret.main[each.key].id
  secret_string = each.value.result
}

resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = values(aws_subnet.private)[*].id
}

resource "aws_db_instance" "main" {
  for_each                  = local.databases
  identifier                = "${local.name}-${each.key}"
  engine                    = "postgres"
  engine_version            = "18"
  instance_class            = "db.t4g.micro"
  allocated_storage         = 20
  max_allocated_storage     = 100
  storage_type              = "gp3"
  storage_encrypted         = true
  db_name                   = each.value
  username                  = local.name
  password                  = random_password.main["${each.key}-db"].result
  db_subnet_group_name      = aws_db_subnet_group.main.name
  vpc_security_group_ids    = [aws_security_group.main["${each.key}-db"].id]
  multi_az                  = var.multi_az
  backup_retention_period   = 7
  deletion_protection       = true
  final_snapshot_identifier = "${local.name}-${each.key}-final"
}

resource "aws_mq_broker" "main" {
  broker_name                = local.name
  engine_type                = "RabbitMQ"
  engine_version             = "4.2"
  host_instance_type         = "mq.m7g.medium"
  deployment_mode            = "SINGLE_INSTANCE"
  auto_minor_version_upgrade = true
  publicly_accessible        = false
  subnet_ids                 = [aws_subnet.private[0].id]
  security_groups            = [aws_security_group.main["rabbitmq"].id]

  user {
    username = local.name
    password = random_password.main["rabbitmq"].result
  }

  logs {
    general = true
  }
}

resource "aws_s3_bucket" "reports" {
  bucket_prefix = "${local.name}-reports-"
}

resource "aws_s3_bucket_public_access_block" "reports" {
  bucket                  = aws_s3_bucket.reports.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "reports" {
  bucket = aws_s3_bucket.reports.id

  rule {
    id     = "expire"
    status = "Enabled"
    filter {}

    expiration {
      days = 90
    }
  }
}
