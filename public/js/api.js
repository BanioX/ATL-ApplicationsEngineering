const CODE_KEY = 'mainstay.schreibcode';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Leerzeichen und Striche aus dem Kopieren zählen nicht zum Code. */
export const cleanCode = (text) => text.replace(/[\s-]/g, '').toLowerCase();

export const getCode = () => sessionStorage.getItem(CODE_KEY) ?? '';
export const setCode = (code) => sessionStorage.setItem(CODE_KEY, code);
export const clearCode = () => sessionStorage.removeItem(CODE_KEY);

async function request(method, path, { body, code } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (code !== undefined) headers['x-write-code'] = encodeURIComponent(code);
  let response;
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Die App ist gerade nicht erreichbar. Prüfe deine Verbindung und versuche es nochmals.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error?.message ?? 'Die App antwortet gerade nicht. Versuche es gleich nochmals.');
  }
  return data;
}

export const readIssues = async (search) =>
  (await request('GET', `/api/issues?q=${encodeURIComponent(search)}`)).issues;
export const readIssue = async (id) => (await request('GET', `/api/issues/${id}`)).issue;
export const readProcess = () => request('GET', '/api/process');
export const readDeployments = async () => (await request('GET', '/api/deployments')).deployments;

/** Der Healthcheck meldet auch bei Status 503 einen lesbaren Zustand. */
export async function readHealth() {
  try {
    const response = await fetch('/health');
    return await response.json();
  } catch {
    return null;
  }
}

export const unlock = (code) => request('POST', '/api/unlock', { code });
export const write = async (method, path, body) =>
  (await request(method, path, { body, code: getCode() })).issue;
