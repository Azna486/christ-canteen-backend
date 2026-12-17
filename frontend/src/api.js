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

// Downloads a file (e.g. a CSV report) using the logged-in session.
export async function download(path, fallbackName) {
  const token = getToken();
  const res = await fetch('/api/v1' + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try { msg = (await res.json()).error.message; } catch { /* not JSON */ }
    throw new ApiError(msg, { status: res.status });
  }
  const blob = await res.blob();
  const name = (res.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Shrinks a photo in the browser (max 800px, JPEG) so uploads are small and fast.
export async function shrinkImage(file, max = 800) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new ApiError('That file is not a photo we can read. Try a JPEG or PNG.'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Uploads raw image bytes (used for menu photos).
export async function uploadImage(path, blob) {
  const token = getToken();
  let res;
  try {
    res = await fetch('/api/v1' + path, {
      method: 'PUT',
      headers: { 'Content-Type': blob.type || 'image/jpeg', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: blob
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection.', { code: 'NETWORK_ERROR' });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError((data && data.error && data.error.message) || `Upload failed (${res.status})`, { status: res.status });
  return data;
}
