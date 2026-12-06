import { useEffect, useState } from 'react'
import { ArrowLeft, Save } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api from '../api/client'

const today = new Date().toISOString().slice(0, 10)
const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

const emptyMember = {
  fullName: '',
  email: '',
  phoneNumber: '',
  membershipId: '',
  membershipType: 'Basic',
  joinDate: today,
  expiryDate: nextYear,
  status: 'pending',
  address: '',
}

function toInputDate(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : ''
}

function MemberFormPage() {
  const { id } = useParams()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const [member, setMember] = useState(emptyMember)
  const [loading, setLoading] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isEditing) return undefined

    let active = true
    api.get(`/members/${id}`)
      .then(({ data }) => {
        if (!active) return
        const record = data.data
        setMember({
          ...emptyMember,
          ...record,
          joinDate: toInputDate(record.joinDate),
          expiryDate: toInputDate(record.expiryDate),
        })
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load this member.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [id, isEditing])

  function changeField(event) {
    const { name, value } = event.target
    setMember((current) => ({ ...current, [name]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    if (new Date(member.expiryDate) < new Date(member.joinDate)) {
      setError('Expiry date cannot be earlier than the join date.')
      return
    }

    setSaving(true)
    try {
      const response = isEditing
        ? await api.put(`/members/${id}`, member)
        : await api.post('/members', member)
      const emailStatus = response.data.email?.status
      const emailNotice = emailStatus === 'sent'
        ? ' Welcome email sent.'
        : emailStatus === 'not_configured'
          ? ' Email delivery is not configured.'
          : emailStatus === 'disabled'
            ? ' Email notifications are disabled in workspace settings.'
          : emailStatus === 'failed'
            ? ' The member was saved, but the welcome email could not be delivered.'
            : ''
      navigate(`/members/${response.data.data._id}`, {
        replace: true,
        state: {
          notice: `${isEditing ? 'Member updated successfully.' : 'Member added successfully.'}${isEditing ? '' : emailNotice}`,
        },
      })
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save this member.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="page-loading">Loading member details…</div>

  return (
    <div className="page-stack form-page">
      <Link to={isEditing ? `/members/${id}` : '/members'} className="back-link"><ArrowLeft size={16} /> Back to members</Link>
      <div className="page-heading-row">
        <div>
          <span className="eyebrow">MEMBER RECORD</span>
          <h1>{isEditing ? 'Edit member' : 'Add member'}</h1>
          <p className="page-subtitle">{isEditing ? 'Update membership and contact information.' : 'Create a new membership record.'}</p>
        </div>
      </div>

      <form className="panel member-form" onSubmit={handleSubmit}>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="form-section-title"><span>01</span><div><h2>Personal information</h2><p>Member identity and contact details</p></div></div>
        <div className="form-grid">
          <label className="field"><span>Full name <b>*</b></span><input name="fullName" value={member.fullName} onChange={changeField} maxLength="100" required /></label>
          <label className="field"><span>Email address <b>*</b></span><input name="email" type="email" value={member.email} onChange={changeField} maxLength="254" required /></label>
          <label className="field"><span>Phone number <b>*</b></span><input name="phoneNumber" type="tel" value={member.phoneNumber} onChange={changeField} maxLength="30" required /></label>
          <label className="field"><span>Membership ID <b>*</b></span><input name="membershipId" value={member.membershipId} onChange={changeField} maxLength="80" required /></label>
          <label className="field field-full"><span>Address <b>*</b></span><textarea name="address" value={member.address} onChange={changeField} maxLength="500" rows="3" required /></label>
        </div>

        <div className="form-section-title form-section-spaced"><span>02</span><div><h2>Membership details</h2><p>Plan, dates, and current status</p></div></div>
        <div className="form-grid">
          <label className="field"><span>Membership type <b>*</b></span>
            <select name="membershipType" value={member.membershipType} onChange={changeField} required>
              <option>Basic</option><option>Silver</option><option>Gold</option><option>Premium</option>
            </select>
          </label>
          <label className="field"><span>Status</span>
            <select name="status" value={member.status} onChange={changeField}>
              <option value="active">Active</option><option value="expired">Expired</option><option value="pending">Pending</option>
            </select>
          </label>
          <label className="field"><span>Join date <b>*</b></span><input name="joinDate" type="date" value={member.joinDate} onChange={changeField} required /></label>
          <label className="field"><span>Expiry date <b>*</b></span><input name="expiryDate" type="date" value={member.expiryDate} onChange={changeField} required /></label>
        </div>
        <div className="form-actions">
          <Link className="button button-secondary" to={isEditing ? `/members/${id}` : '/members'}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={saving}>
            <Save size={17} /> {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Create member'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default MemberFormPage
