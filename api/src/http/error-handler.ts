import type { ErrorRequestHandler } from 'express';
import { BusinessError } from '../domain/errors.js';
import { resolveLocale, translate, type Locale, type MessageKey } from '../i18n/messages.js';
import type { Logger } from '../logger.js';
import { ValidationError } from './validation.js';

function render(value: MessageKey | { text: string }, locale: Locale): string {
  return typeof value === 'string' ? translate(value, locale) : value.text;
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ValidationError) {
      res.status(400).json({ title: error.message, status: 400, errors: error.errors });
      return;
    }

    const locale = resolveLocale(req.headers['accept-language']);

    if (error instanceof BusinessError) {
      if (error.status >= 500) logger.error({ err: error }, 'Request failed');
      res.status(error.status).json({
        title: error.title && render(error.title, locale),
        notificationType: 'ERROR',
        errors: [render(error.detail, locale)],
      });
      return;
    }

    // Errors raised by the body parser carry a 4xx status.
    const status = (error as { status?: unknown }).status;
    const isClientError = typeof status === 'number' && status >= 400 && status < 500;

    if (!isClientError) logger.error({ err: error }, 'Internal Server Error');

    res.status(isClientError ? status : 500).json({
      title: isClientError ? 'Invalid request' : 'Unexpected error',
      notificationType: 'ERROR',
      // Internal details are logged, never returned.
      errors: [isClientError ? (error as Error).message : 'An unexpected error occurred.'],
    });
  };
}
