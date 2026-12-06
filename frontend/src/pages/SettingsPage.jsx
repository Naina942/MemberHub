import { useEffect, useState } from 'react'
import { LogOut, Mail, Save, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import api from '../api/client'

function SettingsPage() {
  const { logout } = useAuth()
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.get('/settings')
      .then(({ data }) => {
        if (active) setSettings(data.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load workspace settings.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  function updateField(event) {
    const { name, value, checked, type } = event.target
    setSettings((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  async function saveSettings(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.put('/settings', {
        organizationName: settings.organizationName,
        emailNotificationsEnabled: settings.emailNotificationsEnabled,
        expiryRemindersEnabled: settings.expiryRemindersEnabled,
      })
      setSettings(data.data)
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save workspace settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div><span className="eyebrow">WORKSPACE</span><h1>Settings</h1><p className="page-subtitle">Organization identity, notifications, and application configuration.</p></div>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      {loading ? <div className="page-loading">Loading workspace settings…</div> : settings && (
        <form className="panel settings-form" onSubmit={saveSettings}>
          <div className="settings-section-heading">
            <ShieldCheck size={20} />
            <div><h2>Organization information</h2><p>Used in the administrator workspace and generated certificates.</p></div>
          </div>
          <label className="field settings-organization-field">
            <span>Organization name</span>
            <input name="organizationName" value={settings.organizationName} maxLength="120" required onChange={updateField} />
          </label>

          <div className="settings-section-heading">
            <Mail size={20} />
            <div><h2>Notification preferences</h2><p>These preferences control outbound email from the application.</p></div>
          </div>
          <label className="settings-toggle">
            <input type="checkbox" name="emailNotificationsEnabled" checked={settings.emailNotificationsEnabled} onChange={updateField} />
            <span><strong>Email notifications</strong><small>Allow welcome, renewal, and certificate emails when SMTP is configured.</small></span>
          </label>
          <label className="settings-toggle">
            <input type="checkbox" name="expiryRemindersEnabled" checked={settings.expiryRemindersEnabled} onChange={updateField} />
            <span><strong>Expiry reminders</strong><small>Allow administrators to send manual membership expiry reminders.</small></span>
          </label>
          <div className="settings-readonly">
            <div><strong>SMTP status</strong><span>{settings.emailConfigured ? 'Configured on the backend.' : 'Not configured; email is not sent.'}</span></div>
            <div><strong>Renewal duration options</strong><span>2, 4, 6, or 12 months; new memberships default to 12 months.</span></div>
            <div><strong>Maximum upload size</strong><span>{Math.round(settings.maximumUploadBytes / (1024 * 1024))} MB per file</span></div>
          </div>
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={saving}>
              <Save size={16} /> {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>
      )}
      <section className="panel settings-action">
        <div><h2>End this session</h2><p>Sign out and clear the administrator token from this browser.</p></div>
        <button className="button button-danger" type="button" onClick={logout}><LogOut size={16} /> Sign out</button>
      </section>
    </div>
  )
}

export default SettingsPage
