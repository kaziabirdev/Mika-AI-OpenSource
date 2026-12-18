/**
 * Dynamic API base URL resolver.
 *
 * - React dev server (:3000): talk to the Flask backend on :5000.
 * - Flask / PyWebView desktop shell (any other local port): use the current
 *   window origin so requests work regardless of the port chosen at startup.
 */
const resolveApiBaseUrl = () => {
  if (typeof window === 'undefined' || !window.location) {
    return 'http://127.0.0.1:5000';
  }

  const { origin, port, hostname } = window.location;
  const isReactDevServer = port === '3000';

  if (isReactDevServer || !origin || origin === 'null') {
    const targetHost = hostname || '127.0.0.1';
    return `http://${targetHost}:5000`;
  }

  return origin;
};

export const API_BASE_URL = resolveApiBaseUrl();

export default API_BASE_URL;
