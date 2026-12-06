import { useCallback, useEffect, useMemo, useState } from 'react'
import api, { TOKEN_KEY } from '../api/client'
import AuthContext from './authContext'

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY))
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(sessionStorage.getItem(TOKEN_KEY)))

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setUser(null)
    setLoading(false)
  }, [])

  const updateUser = useCallback((updatedUser) => {
    setUser(updatedUser)
  }, [])

  useEffect(() => {
    const handleUnauthorized = () => logout()
    window.addEventListener('memberhub:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('memberhub:unauthorized', handleUnauthorized)
  }, [logout])

  useEffect(() => {
    if (!token) return undefined

    let active = true
    api.get('/auth/me')
      .then(({ data }) => {
        if (active) setUser(data.user)
      })
      .catch(() => {
        if (active) logout()
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [token, logout])

  const login = useCallback(async (credentials) => {
    const { data } = await api.post('/auth/login', credentials)
    sessionStorage.setItem(TOKEN_KEY, data.token)
    setToken(data.token)
    setUser(data.user)
    return data.user
  }, [])

  const value = useMemo(() => ({
    user,
    token,
    loading,
    login,
    logout,
    updateUser,
  }), [user, token, loading, login, logout, updateUser])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
