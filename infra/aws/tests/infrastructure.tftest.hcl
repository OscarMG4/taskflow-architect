mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["us-east-1a", "us-east-1b"] }
  }
  mock_resource "aws_mq_broker" {
    defaults = { instances = [{ console_url = "", ip_address = "", endpoints = ["amqps://broker.example.com:5671"] }] }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mock" }
  }
  mock_resource "aws_lb" {
    defaults = { arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/mock/1" }
  }
  mock_resource "aws_lb_target_group" {
    defaults = { arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/mock/1" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:us-east-1:123456789012:mock" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::reports" }
  }
  mock_resource "aws_ecs_task_definition" {
    defaults = { arn = "arn:aws:ecs:us-east-1:123456789012:task-definition/mock:1" }
  }
  mock_resource "aws_service_discovery_service" {
    defaults = { arn = "arn:aws:servicediscovery:us-east-1:123456789012:service/mock" }
  }
}

variables {
  certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
  image_tag       = "test"
  alert_email     = "alerts@example.com"
}

run "network" {
  assert {
    condition = alltrue([
      for rule in aws_vpc_security_group_ingress_rule.public :
      rule.security_group_id == aws_security_group.main["alb"].id
    ])
    error_message = "Only the load balancer can be reached from the Internet."
  }

  assert {
    condition = alltrue([
      for service in aws_ecs_service.main : !service.network_configuration[0].assign_public_ip
    ])
    error_message = "The containers must not have a public address."
  }
}

run "least_privilege" {
  assert {
    condition = alltrue([
      for role, actions in { api = ["s3:GetObject", "s3:ListBucket"], worker = ["s3:PutObject"] } :
      jsondecode(aws_iam_role_policy.reports[role].policy).Statement[*].Action == actions
    ])
    error_message = "The API only reads reports and the worker only writes them."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.execution["web"].policy, "secretsmanager")
    error_message = "The web service must not read any secret."
  }
}

run "configuration" {
  assert {
    condition = alltrue([
      for definition in aws_ecs_task_definition.main :
      !strcontains(definition.container_definitions, nonsensitive(random_password.main["rabbitmq"].result))
    ])
    error_message = "Passwords must reach the containers through Secrets Manager."
  }

  assert {
    condition     = local.rabbitmq_host == "broker.example.com"
    error_message = "The services need the host of the broker, without protocol or port."
  }
}
