// An error that is safe to show to the client, in the API contract's format.
class AppError extends Error {
  constructor(status, code, message, fields = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.publicMessage = message;
    this.fields = fields;
  }
}

const badRequest = (message, fields) => new AppError(400, 'VALIDATION_ERROR', message, fields);
const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in');
const forbidden = (message = 'You do not have access to this') => new AppError(403, 'FORBIDDEN', message);
const notFound = (message = 'Not found') => new AppError(404, 'NOT_FOUND', message);
const conflict = (code, message, fields) => new AppError(409, code, message, fields);

// Express error handler: every error leaves the server in the same shape.
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.publicMessage, fields: err.fields || {} }
    });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'TOO_LARGE', message: 'That is too big (photos: max 2 MB).', fields: {} }
    });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON', fields: {} }
    });
  }
  console.error(err);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong', fields: {} }
  });
}

module.exports = { AppError, badRequest, unauthenticated, forbidden, notFound, conflict, errorHandler };
