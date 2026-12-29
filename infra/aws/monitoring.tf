locals {
  queue_alarms = {
    dead-letters = {
      queue       = "worker.events.dead"
      threshold   = 0
      description = "The worker rejected a message. Inspect it before replaying it."
    }
    backlog = {
      queue       = "worker.events"
      threshold   = 1000
      description = "The worker is stopped or cannot keep up."
    }
  }
}

resource "aws_cloudwatch_log_group" "main" {
  for_each          = toset(["web", "api", "worker"])
  name              = "/${local.name}/${each.key}"
  retention_in_days = 30
}

resource "aws_sns_topic" "alerts" {
  name = "${local.name}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_metric_alarm" "queue" {
  for_each            = local.queue_alarms
  alarm_name          = "${local.name}-${each.key}"
  alarm_description   = each.value.description
  namespace           = "AWS/AmazonMQ"
  metric_name         = "MessageCount"
  dimensions          = { Broker = local.name, VirtualHost = "/", Queue = each.value.queue }
  statistic           = "Maximum"
  comparison_operator = "GreaterThanThreshold"
  threshold           = each.value.threshold
  period              = 60
  evaluation_periods  = 5
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}

resource "aws_cloudwatch_log_metric_filter" "outbox" {
  name           = "${local.name}-outbox-retries"
  log_group_name = aws_cloudwatch_log_group.main["api"].name
  pattern        = "\"Events stay in the outbox\""

  metric_transformation {
    namespace = local.name
    name      = "OutboxRetries"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "outbox" {
  alarm_name          = "${local.name}-outbox"
  alarm_description   = "The API cannot publish events. They are safe in the outbox, but reports are out of date."
  namespace           = local.name
  metric_name         = "OutboxRetries"
  statistic           = "Sum"
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  period              = 60
  evaluation_periods  = 5
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}

resource "aws_cloudwatch_metric_alarm" "errors" {
  alarm_name          = "${local.name}-5xx"
  alarm_description   = "Users are receiving server errors."
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  dimensions          = { LoadBalancer = aws_lb.main.arn_suffix }
  statistic           = "Sum"
  comparison_operator = "GreaterThanThreshold"
  threshold           = 5
  period              = 60
  evaluation_periods  = 3
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}
