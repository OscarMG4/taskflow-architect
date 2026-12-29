variable "region" {
  type    = string
  default = "us-east-1"
}

variable "certificate_arn" {
  description = "ACM certificate for the public domain."
  type        = string
}

variable "image_tag" {
  description = "Tag of the three images in ECR, normally the commit."
  type        = string
}

variable "alert_email" {
  description = "Receives the CloudWatch alarms."
  type        = string
}

variable "api_replicas" {
  type    = number
  default = 2
}

variable "multi_az" {
  description = "Keeps a standby copy of each database in another zone."
  type        = bool
  default     = true
}

locals {
  name = "taskflow"
}
