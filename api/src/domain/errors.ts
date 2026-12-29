export abstract class DomainError extends Error {
  abstract readonly code: string;
}

export class TaskNotFoundError extends DomainError {
  readonly code = 'TASK_NOT_FOUND';
  constructor() {
    super('Task not found');
  }
}

export class TaskConflictError extends DomainError {
  readonly code = 'TASK_CONFLICT';
  constructor() {
    super('The task was modified by another request, reload it and try again');
  }
}

export class ReportNotFoundError extends DomainError {
  readonly code = 'REPORT_NOT_FOUND';
  constructor() {
    super('Report not found');
  }
}

export class ReportNotReadyError extends DomainError {
  readonly code = 'REPORT_NOT_READY';
  constructor() {
    super('The report is still being generated');
  }
}

export class EmailAlreadyRegisteredError extends DomainError {
  readonly code = 'EMAIL_ALREADY_REGISTERED';
  constructor() {
    super('Email is already registered');
  }
}

export class InvalidCredentialsError extends DomainError {
  readonly code = 'INVALID_CREDENTIALS';
  constructor() {
    super('Invalid email or password');
  }
}

export class InvalidTokenError extends DomainError {
  readonly code = 'INVALID_TOKEN';
  constructor() {
    super('Missing, invalid or expired token');
  }
}
