locals {
  security_groups = toset(["alb", "web", "api", "worker", "api-db", "worker-db", "rabbitmq"])

  allowed_connections = {
    "alb to web"          = { from = "alb", to = "web", port = 8080 }
    "web to api"          = { from = "web", to = "api", port = 3000 }
    "api to api-db"       = { from = "api", to = "api-db", port = 5432 }
    "api to rabbitmq"     = { from = "api", to = "rabbitmq", port = 5671 }
    "worker to worker-db" = { from = "worker", to = "worker-db", port = 5432 }
    "worker to rabbitmq"  = { from = "worker", to = "rabbitmq", port = 5671 }
  }
}

resource "aws_security_group" "main" {
  for_each    = local.security_groups
  name        = "${local.name}-${each.key}"
  description = "TaskFlow ${each.key}"
  vpc_id      = aws_vpc.main.id
}

resource "aws_vpc_security_group_ingress_rule" "internal" {
  for_each                     = local.allowed_connections
  description                  = each.key
  security_group_id            = aws_security_group.main[each.value.to].id
  referenced_security_group_id = aws_security_group.main[each.value.from].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}

resource "aws_vpc_security_group_ingress_rule" "public" {
  for_each          = toset(["80", "443"])
  description       = "Internet"
  security_group_id = aws_security_group.main["alb"].id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = each.key
  to_port           = each.key
}

resource "aws_vpc_security_group_egress_rule" "outbound" {
  for_each          = toset(["alb", "web", "api", "worker"])
  security_group_id = aws_security_group.main[each.key].id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}
