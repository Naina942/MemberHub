import { useState } from 'react'
import { AlertCircle, ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function passwordByteLength(value) {
  return new TextEncoder().encode(value).length
}

function RegistrationPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    registrationKey: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  function updateField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  function validateForm() {
    if (!form.name.trim() || form.name.trim().length > 100) {
      return 'Enter your full name (up to 100 characters).'
    }
    if (
      !form.email.trim()
      || form.email.trim().length > 254
      || !EMAIL_PATTERN.test(form.email.trim())
    ) {
      return 'Enter a valid email address.'
    }
    if (form.password.length < 8 || passwordByteLength(form.password) > 72) {
      return 'Password must be at least 8 characters and at most 72 UTF-8 bytes.'
    }
    if (form.confirmPassword !== form.password) {
      return 'Passwords do not match.'
    }
    if (!form.registrationKey.trim()) {
      return 'Enter the admin registration key.'
    }
    return ''
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const validationMessage = validateForm()
    if (validationMessage) {
      setError(validationMessage)
      return
    }

    setSubmitting(true)
    try {
      await api.post('/auth/register', {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        registrationKey: form.registrationKey,
      })
      navigate('/login', {
        replace: true,
        state: { successMessage: 'Admin account created. You can now sign in.' },
      })
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
        || 'Unable to create the admin account. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card registration-card">
        <div className="login-brand">
          <span className="brand-mark"><ShieldCheck size={21} /></span>
          <span>Member<span className="brand-accent">Hub</span></span>
        </div>
        <div className="login-heading">
          <span className="eyebrow">ADMINISTRATOR PORTAL</span>
          <h1>Create admin account</h1>
          <p>Register an administrator to manage your membership community.</p>
        </div>
        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="register-name">Full name</label>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Your full name"
            value={form.name}
            onChange={updateField}
            maxLength={100}
            required
          />

          <label htmlFor="register-email">Email address</label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@organization.com"
            value={form.email}
            onChange={updateField}
            maxLength={254}
            required
          />

          <label htmlFor="register-password">Password</label>
          <div className="password-input-wrap">
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={form.password}
              onChange={updateField}
              required
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <label htmlFor="register-confirm-password">Confirm password</label>
          <div className="password-input-wrap">
            <input
              id="register-confirm-password"
              name="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={form.confirmPassword}
              onChange={updateField}
              required
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'}
              onClick={() => setShowConfirmPassword((visible) => !visible)}
            >
              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <label htmlFor="register-key">Admin registration key</label>
          <input
            id="register-key"
            name="registrationKey"
            type="password"
            autoComplete="off"
            placeholder="Enter the key provided by your administrator"
            value={form.registrationKey}
            onChange={updateField}
            required
          />

          {error && (
            <div className="form-alert form-alert-error" role="alert">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}
          <button className="button button-primary login-submit" type="submit" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create Admin Account'}
            {!submitting && <ArrowRight size={17} />}
          </button>
        </form>
        <div className="login-register-link">
          Already have an account? <Link to="/login">Back to Login</Link>
        </div>
        <div className="login-security">
          <ShieldCheck size={16} />
          <span>Registration requires a valid admin key</span>
        </div>
      </section>
      <p className="login-footer">MemberHub · Membership management</p>
    </main>
  )
}

export default RegistrationPage
