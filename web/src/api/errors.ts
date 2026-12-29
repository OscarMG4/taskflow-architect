export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly fields: readonly FieldError[] = [],
  ) {
    super(code);
  }
}

const MESSAGES: Record<string, string> = {
  UNAVAILABLE: 'No pudimos conectar con el servidor. Inténtalo de nuevo en unos segundos.',
  TOO_MANY_REQUESTS: 'Demasiados intentos. Espera un minuto y vuelve a probar.',
  INVALID_CREDENTIALS: 'El correo o la contraseña no son correctos.',
  INVALID_TOKEN: 'Tu sesión expiró. Vuelve a iniciar sesión.',
  EMAIL_ALREADY_REGISTERED: 'Ya existe una cuenta con ese correo.',
  TASK_NOT_FOUND: 'Esa tarea ya no existe.',
  TASK_CONFLICT: 'La tarea cambió mientras la editabas. Ya cargamos la versión más reciente.',
  REPORT_NOT_READY: 'El reporte está tardando más de lo normal. Se generará de todos modos.',
};

const FIELD_NAMES: Record<string, string> = {
  email: 'correo',
  password: 'contraseña',
  title: 'título',
  description: 'descripción',
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'VALIDATION_ERROR' && error.fields.length > 0) {
      const names = new Set(error.fields.map(({ field }) => FIELD_NAMES[field] ?? field));
      return `Revisa estos campos: ${[...names].join(', ')}.`;
    }
    const message = MESSAGES[error.code];
    if (message) return message;
  }
  return 'Ocurrió un error inesperado. Inténtalo de nuevo.';
}
