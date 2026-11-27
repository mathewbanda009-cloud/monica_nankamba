const rules = [
  ['title', 'Title', 3, 80],
  ['category', 'Category', 2, 40],
  ['description', 'Description', 5, 300],
];
const statuses = ['Pending', 'In progress', 'Completed'];

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function parseId(value) {
  // Reject decimals, signs, exponent notation and numbers JS cannot represent exactly.
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    throw badRequest('Id must be a positive whole number within the safe integer range.');
  }
  return Number(value);
}

function validateRecord(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Send a JSON object containing title, category, description and status.');
  }
  const record = {};
  for (const [field, label, min, max] of rules) {
    if (typeof body[field] !== 'string') {
      throw badRequest(`${label} is required and must be a string.`);
    }
    validateTextEncoding(body[field], label);
    const value = body[field].trim();
    if (value.length < min || value.length > max) {
      throw badRequest(`${label} must have ${min} to ${max} characters.`);
    }
    record[field] = value;
  }
  if (typeof body.status !== 'string') {
    throw badRequest('Status is required and must be a string.');
  }
  validateTextEncoding(body.status, 'Status');
  record.status = body.status.trim();
  if (!statuses.includes(record.status)) {
    throw badRequest('Status must be Pending, In progress, or Completed.');
  }
  // Only these four fields reach SQL. A client-supplied id is ignored.
  return record;
}

function validateTextEncoding(value, label) {
  // The native SQLite driver truncates embedded NUL. Reject it before writing
  // rather than returning a saved record with silently changed field values.
  if (value.includes('\0')) throw badRequest(`${label} must not contain a NUL character.`);
  if (!value.isWellFormed()) throw badRequest(`${label} must contain valid Unicode text.`);
}

module.exports = { parseId, validateRecord };
