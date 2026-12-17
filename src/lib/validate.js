const { badRequest } = require('./errors');

// Parses a positive whole-number id from the URL, or rejects the request.
function intId(value, name = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) {
    throw badRequest(`${name} must be a positive whole number`, { [name]: 'invalid' });
  }
  return n;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuid(value, name = 'id') {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw badRequest(`${name} is not valid`, { [name]: 'invalid' });
  }
  return value.toLowerCase();
}

function email(value) {
  if (typeof value !== 'string' || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    throw badRequest('Enter a valid email address', { email: 'invalid' });
  }
  return value.trim().toLowerCase();
}

module.exports = { intId, uuid, email, UUID_RE };
