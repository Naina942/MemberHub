import { useState } from 'react'
import { CalendarDays, Mail, Save, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import api from '../api/client'

function ProfilePage() {
  const { user, updateUser } = useAuth()
  const [profile, setProfile] = useState(() => ({
    name: user?.name || '',
    email: user?.email || '',
  }))
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' })
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function saveProfile(event) {
    event.preventDefault()
    setSavingProfile(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.put('/auth/me', profile)
      updateUser(data.user)
      setNotice('Profile updated successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update your profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  async function changePassword(event) {
    event.preventDefault()
    setSavingPassword(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch('/auth/me/password', passwords)
      setPasswords({ currentPassword: '', newPassword: '' })
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not change your password.')
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div><span className="eyebrow">ACCOUNT</span><h1>Admin profile</h1><p className="page-subtitle">Update your account details and password.</p></div>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="inline-notice" role="status">{notice}</div>}

      <form className="panel profile-settings-card" onSubmit={saveProfile}>
        <div className="profile-card-heading">
          <span className="profile-large-avatar">{profile.name.slice(0, 1).toUpperCase() || 'A'}</span>
          <div><h2>Account information</h2><p>Only your name and email address can be edited here.</p></div>
        </div>
        <div className="profile-detail-grid">
          <label className="field">
            <span>Name</span>
            <input value={profile.name} maxLength="100" required onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))} />
          </label>
          <label className="field">
            <span>Email address</span>
            <input type="email" value={profile.email} maxLength="254" required onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))} />
          </label>
          <div className="profile-detail"><ShieldCheck size={18} /><div><span>Role</span><strong>{user?.role || 'admin'}</strong></div></div>
          <div className="profile-detail"><CalendarDays size={18} /><div><span>Account created</span><strong>{user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Not available'}</strong></div></div>
          <div className="profile-detail"><Mail size={18} /><div><span>Account security</span><strong>Password is stored as a hash</strong></div></div>
        </div>
        <div className="form-actions">
          <button className="button button-primary" type="submit" disabled={savingProfile}>
            <Save size={16} /> {savingProfile ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>

      <form className="panel password-form" onSubmit={changePassword}>
        <div><h2>Change password</h2><p>Confirm your current password before setting a new one.</p></div>
        <div className="form-grid">
          <label className="field">
            <span>Current password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={passwords.currentPassword}
              required
              onChange={(event) => setPasswords((current) => ({ ...current, currentPassword: event.target.value }))}
            />
          </label>
          <label className="field">
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              minLength="8"
              value={passwords.newPassword}
              required
              onChange={(event) => setPasswords((current) => ({ ...current, newPassword: event.target.value }))}
            />
            <small>Use 8–72 UTF-8 bytes.</small>
          </label>
        </div>
        <div className="form-actions">
          <button className="button button-secondary" type="submit" disabled={savingPassword}>
            {savingPassword ? 'Changing…' : 'Change password'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default ProfilePage
