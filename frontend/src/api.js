// Talks to the backend. Every call goes through here so the login token
// and the error format are handled in one place.
// Each app keeps its own login, so a student and a staff member can be
// signed in on the same computer in different tabs.
let TOKEN_KEY = 'canteen_token';
export function setTokenKey(key) { TOKEN_KEY = key; }

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(token) {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* storage blocked */ }
}
export function clearToken() {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
}

export class ApiError extends Error {
  constructor(message, { code, status, fields } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.fields = fields || {};
  }
}

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch('/api/v1' + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection.', { code: 'NETWORK_ERROR' });
  }

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) {
    const e = data && data.error ? data.error : {};
    if (res.status === 401) clearToken();
    throw new ApiError(e.message || `Request failed (${res.status})`, {
      code: e.code, status: res.status, fields: e.fields
    });
  }
  return data;
}

// Paise -> "₹45.50"
export const rupees = (paise) =>
  (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
