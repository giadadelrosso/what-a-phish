import axios from 'axios';

// URL relativi: in dev li gira il proxy di Vite, in produzione li gira nginx (vedi nginx.conf).
// Per puntare a un backend diverso: VITE_API_URL=https://api.example.com al momento del build.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '',
  timeout: 5000,
});

// ── Sessione ───────────────────────────────────────────────────────────────
// Il token firmato dal backend sta in localStorage e viene aggiunto a ogni richiesta.
const TOKEN_KEY = 'phishswipe:token';

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // navigazione privata o storage bloccato
  }
}

let token = readToken();

export const hasToken = () => Boolean(token);

export function setToken(next) {
  token = next || null;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignorato */
  }
}

api.interceptors.request.use((config) => {
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const isUnauthorized = (err) => err?.response?.status === 401;
export const errorMessage = (err, fallback) => err?.response?.data?.error ?? fallback;

// ── Endpoint ───────────────────────────────────────────────────────────────
export const register = (username, password) =>
  api.post('/api/auth/register', { username, password }).then((res) => res.data);

export const login = (username, password) =>
  api.post('/api/auth/login', { username, password }).then((res) => res.data);

export const getMe = () => api.get('/api/me').then((res) => res.data);

// mode: 'classic' | 'survival' (ognuna ha la sua classifica)
export const getLeaderboard = (mode = 'classic') =>
  api.get('/api/leaderboard', { params: { mode } }).then((res) => res.data);

// Il nome arriva dal token: si inviano solo punteggio e modalità
export const submitScore = (score, mode = 'classic') =>
  api.post('/api/score', { score, mode }).then((res) => res.data);

// Il server unisce questi progressi a quelli dell'account (achievement in unione, contatori al massimo)
export const saveProgress = (progress) =>
  api.put('/api/progress', progress).then((res) => res.data);
