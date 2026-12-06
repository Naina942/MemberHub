import { useEffect, useState } from 'react'
import { ArrowLeft, CalendarDays, Mail, MapPin, Pencil, Phone, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import api from '../api/client'

function MemberDetailsPage() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [member, setMember] = useState(null)
  const [profileImageUrl, setProfileImageUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const notice = location.state?.notice || ''

  useEffect(() => {
    let active = true
    api.get(`/members/${id}`)
      .then(({ data }) => {
        if (active) setMember(data.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load this member.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id])

  useEffect(() => {
    if (!member?.profileImage) return undefined

    let active = true
    let objectUrl = ''
    api.get(`/documents/${member.profileImage}/download`, { responseType: 'blob' })
      .then(({ data }) => {
        if (!active) return
        objectUrl = URL.createObjectURL(data)
        setProfileImageUrl(objectUrl)
      })
      .catch(() => {
        if (active) setProfileImageUrl('')
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [member?.profileImage])

  async function deleteMember() {
    if (!window.confirm(`Delete ${member.fullName}? This cannot be undone.`)) return
    try {
      await api.delete(`/members/${id}`)
      navigate('/members', { replace: true, state: { notice: 'Member deleted successfully.' } })
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not delete this member.')
    }
  }

  if (loading) return <div className="page-loading">Loading member details…</div>
  if (error && !member) {
    return <div className="page-state page-state-error"><h2>Member unavailable</h2><p>{error}</p><Link className="button button-secondary" to="/members">Back to members</Link></div>
  }
  if (!member) return null

  return (
    <div className="page-stack">
      <Link to="/members" className="back-link"><ArrowLeft size={16} /> Back to members</Link>
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      {error && <div className="inline-error" role="alert">{error}</div>}
      <section className="panel member-profile-card">
        <div className="member-profile-head">
          <span className="profile-large-avatar">
            {profileImageUrl
              ? <img src={profileImageUrl} alt={`${member.fullName} profile`} />
              : member.fullName.slice(0, 1).toUpperCase()}
          </span>
          <div className="profile-title">
            <span className="eyebrow">MEMBER PROFILE</span>
            <h1>{member.fullName}</h1>
            <span className="mono-cell">{member.membershipId}</span>
          </div>
          <div className="profile-actions">
            <Link className="button button-secondary" to={`/members/${id}/edit`}><Pencil size={16} /> Edit</Link>
            <button className="button button-danger" type="button" onClick={deleteMember}><Trash2 size={16} /> Delete</button>
          </div>
        </div>
        <div className="profile-status-row">
          <span className={`status-pill status-${member.status}`}>{member.status}</span>
          <span className="membership-type-tag">{member.membershipType} membership</span>
        </div>
        <div className="profile-detail-grid">
          <div className="profile-detail"><Mail size={18} /><div><span>Email address</span><strong>{member.email}</strong></div></div>
          <div className="profile-detail"><Phone size={18} /><div><span>Phone number</span><strong>{member.phoneNumber}</strong></div></div>
          <div className="profile-detail"><MapPin size={18} /><div><span>Address</span><strong>{member.address}</strong></div></div>
          <div className="profile-detail"><CalendarDays size={18} /><div><span>Join date</span><strong>{new Date(member.joinDate).toLocaleDateString()}</strong></div></div>
          <div className="profile-detail"><CalendarDays size={18} /><div><span>Expiry date</span><strong>{new Date(member.expiryDate).toLocaleDateString()}</strong></div></div>
          <div className="profile-detail"><CalendarDays size={18} /><div><span>Member since</span><strong>{new Date(member.createdAt).toLocaleDateString()}</strong></div></div>
        </div>
      </section>
    </div>
  )
}

export default MemberDetailsPage
