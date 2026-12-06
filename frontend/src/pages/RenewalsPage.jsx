import { useEffect, useState } from 'react'
import { BellRing, Clock3, RotateCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '../api/client'

function emailMessage(status, action) {
  if (status === 'sent') return `${action} Email sent successfully.`
  if (status === 'not_configured') return `${action} Email delivery is not configured.`
  if (status === 'disabled') return `${action} Email notifications are disabled in workspace settings.`
  return `${action} Email could not be delivered.`
}

function daysUntilExpiry(value) {
  const expiry = new Date(value)
  const expiryDay = Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth(), expiry.getUTCDate())
  const today = new Date()
  const todayDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  return Math.ceil((expiryDay - todayDay) / 86400000)
}

function RenewalsPage() {
  const [status, setStatus] = useState('upcoming')
  const [members, setMembers] = useState([])
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [histories, setHistories] = useState({})
  const [loading, setLoading] = useState(true)
  const [busyMember, setBusyMember] = useState('')
  const [renewalMonths, setRenewalMonths] = useState({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    api.get('/renewals', { params: { status, page, limit: 25 } })
      .then(({ data }) => {
        if (active) {
          setMembers(data.data.members)
          setPagination(data.data.pagination)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load renewal records.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [page, reload, status])

  async function renew(member) {
    setBusyMember(member._id)
    setError('')
    setNotice('')
    try {
      const durationMonths = renewalMonths[member._id] || 12
      const { data } = await api.post(`/renewals/${member._id}/renew`, { durationMonths })
      const emailStatus = data.data.email?.status
      setNotice(`Membership renewed for ${member.fullName}. ${emailMessage(emailStatus, 'Confirmation email:')}`)
      setReload((value) => value + 1)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not renew this membership.')
    } finally {
      setBusyMember('')
    }
  }

  async function sendReminder(member) {
    setBusyMember(member._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/renewals/${member._id}/reminder`)
      setNotice(data.message)
      setReload((value) => value + 1)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not send this reminder.')
    } finally {
      setBusyMember('')
    }
  }

  async function toggleHistory(memberId) {
    if (histories[memberId]) {
      setHistories((current) => ({ ...current, [memberId]: null }))
      return
    }
    setBusyMember(memberId)
    setError('')
    try {
      const { data } = await api.get(`/renewals/${memberId}/history`)
      setHistories((current) => ({ ...current, [memberId]: data.data }))
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load renewal history.')
    } finally {
      setBusyMember('')
    }
  }

  function changeStatus(value) {
    setLoading(true)
    setError('')
    setStatus(value)
    setPage(1)
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div>
          <span className="eyebrow">MEMBERSHIP LIFECYCLE</span>
          <h1>Renewals</h1>
          <p className="page-subtitle">Track upcoming expiry dates and renew memberships for 2, 4, 6, or 12 months.</p>
        </div>
        <label className="filter-field">
          <span>Show</span>
          <select aria-label="Renewal status" value={status} onChange={(event) => changeStatus(event.target.value)}>
            <option value="upcoming">Expiring in 30 days</option>
            <option value="expired">Expired</option>
            <option value="all">All active and expired</option>
          </select>
        </label>
      </div>

      {notice && <div className="inline-notice" role="status">{notice}</div>}
      {error && <div className="inline-error" role="alert">{error}</div>}

      <section className="panel member-list-panel">
        {loading ? (
          <div className="table-state">Loading renewal records…</div>
        ) : members.length === 0 ? (
          <div className="table-state table-empty-state">
            <span className="empty-icon"><Clock3 size={21} /></span>
            <strong>No memberships in this view</strong>
            <span>Upcoming and expired memberships will appear here.</span>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Member</th><th>Membership ID</th><th>Type</th><th>Expiry date</th><th>Days remaining</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member._id}>
                      <td><Link className="table-member-link" to={`/members/${member._id}`}>{member.fullName}<span>{member.email}</span></Link></td>
                      <td className="mono-cell">{member.membershipId}</td>
                      <td>{member.membershipType}</td>
                      <td>{new Date(member.expiryDate).toLocaleDateString()}</td>
                      <td>{Math.max(0, daysUntilExpiry(member.expiryDate))}</td>
                      <td><span className={`status-pill status-${member.status}`}>{member.status}</span></td>
                      <td>
                        <div className="table-actions renewal-actions">
                          <select
                            aria-label={`Renewal duration for ${member.fullName}`}
                            className="renewal-duration"
                            value={renewalMonths[member._id] || 12}
                            onChange={(event) => setRenewalMonths((current) => ({
                              ...current,
                              [member._id]: Number(event.target.value),
                            }))}
                          >
                            <option value={2}>2 months</option>
                            <option value={4}>4 months</option>
                            <option value={6}>6 months</option>
                            <option value={12}>12 months</option>
                          </select>
                          <button className="button button-small button-primary" type="button" disabled={busyMember === member._id} onClick={() => renew(member)}>
                            <RotateCw size={14} /> Renew
                          </button>
                          <button className="icon-button" type="button" aria-label={`Send renewal reminder to ${member.fullName}`} disabled={busyMember === member._id} onClick={() => sendReminder(member)}>
                            <BellRing size={16} />
                          </button>
                          <button className="button button-small button-secondary" type="button" disabled={busyMember === member._id} onClick={() => toggleHistory(member._id)}>
                            History
                          </button>
                        </div>
                        {histories[member._id] && (
                          <div className="renewal-history">
                            {histories[member._id].length === 0 ? 'No previous renewals.' : histories[member._id].map((renewal) => (
                              <span key={renewal._id}>
                                {new Date(renewal.createdAt).toLocaleDateString()} · {renewal.durationMonths || 12} months ·
                                {' '}{new Date(renewal.previousExpiryDate).toLocaleDateString()} → {new Date(renewal.newExpiryDate).toLocaleDateString()}
                                {renewal.renewedBy?.name ? ` · ${renewal.renewedBy.name}` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>{pagination.total} membership{pagination.total === 1 ? '' : 's'}</span>
              <div className="pagination-controls">
                <button className="button button-pagination" type="button" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1) }}>Previous</button>
                <span>Page {page} of {Math.max(1, pagination.totalPages)}</span>
                <button className="button button-pagination" type="button" disabled={page >= pagination.totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1) }}>Next</button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

export default RenewalsPage
