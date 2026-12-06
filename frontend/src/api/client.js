import axios from 'axios'

export const TOKEN_KEY = 'memberhub_admin_token'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401
      && !error.config?.url?.includes('/auth/login')
    ) {
      sessionStorage.removeItem(TOKEN_KEY)
      window.dispatchEvent(new Event('memberhub:unauthorized'))
    }
    return Promise.reject(error)
  },
)

export default api
