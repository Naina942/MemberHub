import { useEffect, useState } from 'react'
import { Download, Filter } from 'lucide-react'
import api from '../api/client'
import { downloadFile } from '../utils/downloadFile'

const initialFilters = { startDate: '', endDate: '', status: '', membershipType: '' }

function activeFilters(filters) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''))
}

function ReportsPage() {
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/reports', { params: { ...activeFilters(appliedFilters), page, limit: 50 } })
      .then(({ data }) => {
        if (active) setReport(data.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load reports.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [appliedFilters, page])

  function updateFilter(event) {
    const { name, value } = event.target
    setFilters((current) => ({ ...current, [name]: value }))
  }

  function applyFilters(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setPage(1)
    setAppliedFilters({ ...filters })
  }

  async function exportCsv() {
    setExporting(true)
    setError('')
    try {
      await downloadFile(
        '/reports/export.csv',
        `memberhub-report-${new Date().toISOString().slice(0, 10)}.csv`,
        { params: activeFilters(appliedFilters) },
      )
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not export this report.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div><span className="eyebrow">DATA & INSIGHTS</span><h1>Reports</h1><p className="page-subtitle">Explore membership activity and export filtered records.</p></div>
        <button className="button button-secondary" type="button" disabled={!report || exporting} onClick={exportCsv}>
          <Download size={16} /> {exporting ? 'Preparing…' : 'Export CSV'}
        </button>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      <form className="panel report-filters" onSubmit={applyFilters}>
        <label className="field"><span>Joined from</span><input type="date" name="startDate" value={filters.startDate} onChange={updateFilter} /></label>
        <label className="field"><span>Joined through</span><input type="date" name="endDate" value={filters.endDate} onChange={updateFilter} /></label>
        <label className="field"><span>Status</span>
          <select name="status" value={filters.status} onChange={updateFilter}>
            <option value="">All statuses</option><option value="active">Active</option><option value="expired">Expired</option><option value="pending">Pending</option>
          </select>
        </label>
        <label className="field"><span>Membership type</span>
          <select name="membershipType" value={filters.membershipType} onChange={updateFilter}>
            <option value="">All types</option><option>Basic</option><option>Silver</option><option>Gold</option><option>Premium</option>
          </select>
        </label>
        <button className="button button-primary" type="submit"><Filter size={16} /> Apply filters</button>
      </form>

      {loading ? <div className="page-loading">Loading reports…</div> : report && (
        <>
          <section className="stats-grid report-stats">
            <article className="stat-card"><div className="stat-label">Total memberships</div><div className="stat-value">{report.summary.total}</div><div className="stat-note">Records matching filters</div></article>
            <article className="stat-card"><div className="stat-label">Active</div><div className="stat-value">{report.summary.active}</div><div className="stat-note">Current memberships</div></article>
            <article className="stat-card"><div className="stat-label">Expired</div><div className="stat-value">{report.summary.expired}</div><div className="stat-note">Requiring renewal</div></article>
            <article className="stat-card"><div className="stat-label">Pending</div><div className="stat-value">{report.summary.pending}</div><div className="stat-note">Awaiting activation</div></article>
            <article className="stat-card"><div className="stat-label">Expiring soon</div><div className="stat-value">{report.summary.expiringWithin30Days}</div><div className="stat-note">Active memberships, next 30 days</div></article>
            <article className="stat-card"><div className="stat-label">Renewals</div><div className="stat-value">{report.renewalReport.total}</div><div className="stat-note">Recorded renewals matching member filters</div></article>
          </section>
          <section className="dashboard-grid">
            <article className="panel">
              <div className="panel-heading"><div><h2>Membership types</h2><p>Actual member records</p></div></div>
              {report.membershipTypeDistribution.length === 0 ? <div className="chart-empty">No membership type data.</div> : (
                <div className="type-chart">
                  {report.membershipTypeDistribution.map((item) => (
                    <div className="type-chart-row" key={item.type}>
                      <div className="type-chart-label"><span>{item.type}</span><strong>{item.count}</strong></div>
                      <div className="type-chart-track"><span style={{ width: `${(item.count / Math.max(1, ...report.membershipTypeDistribution.map((entry) => entry.count))) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </article>
            <article className="panel">
              <div className="panel-heading"><div><h2>Monthly growth</h2><p>Joined members over 12 months</p></div></div>
              <div className="report-months">
                {report.monthlyMembershipGrowth.map((item) => <span key={item.month}><b>{item.count}</b>{item.label}</span>)}
              </div>
            </article>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>Expiring memberships</h2><p>{report.summary.expiringWithin30Days} active memberships expiring within 30 days</p></div></div>
            {report.expiringMembers.length === 0 ? <div className="table-state">No matching memberships are expiring in the next 30 days.</div> : (
              <div className="table-scroll">
                <table>
                  <thead><tr><th>Member</th><th>Membership ID</th><th>Type</th><th>Expiry date</th><th>Status</th></tr></thead>
                  <tbody>{report.expiringMembers.map((member) => (
                    <tr key={member._id}>
                      <td><strong>{member.fullName}</strong><span className="table-subtext">{member.email}</span></td>
                      <td className="mono-cell">{member.membershipId}</td>
                      <td>{member.membershipType}</td>
                      <td>{new Date(member.expiryDate).toLocaleDateString()}</td>
                      <td><span className={`status-pill status-${member.status}`}>{member.status}</span></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>Renewal report</h2><p>{report.renewalReport.total} recorded renewals matching the selected member filters</p></div></div>
            {report.renewalReport.records.length === 0 ? <div className="table-state">No renewal records match these filters.</div> : (
              <div className="table-scroll">
                <table>
                  <thead><tr><th>Member</th><th>Duration</th><th>Previous expiry</th><th>New expiry</th><th>Renewed</th><th>Admin</th></tr></thead>
                  <tbody>{report.renewalReport.records.map((renewal) => (
                    <tr key={renewal._id}>
                      <td><strong>{renewal.member?.fullName || 'Member unavailable'}</strong><span className="table-subtext">{renewal.member?.membershipId || ''}</span></td>
                      <td>{renewal.durationMonths} months</td>
                      <td>{new Date(renewal.previousExpiryDate).toLocaleDateString()}</td>
                      <td>{new Date(renewal.newExpiryDate).toLocaleDateString()}</td>
                      <td>{new Date(renewal.renewalDate).toLocaleDateString()}</td>
                      <td>{renewal.renewedBy?.name || 'Admin unavailable'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>Membership report</h2><p>{report.pagination.total} matching records</p></div></div>
            {report.members.length === 0 ? <div className="table-state">No members match these report filters.</div> : (
              <>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Member</th><th>Membership ID</th><th>Type</th><th>Joined</th><th>Expires</th><th>Status</th></tr></thead>
                    <tbody>{report.members.map((member) => (
                      <tr key={member._id}>
                        <td><strong>{member.fullName}</strong><span className="table-subtext">{member.email}</span></td>
                        <td className="mono-cell">{member.membershipId}</td>
                        <td>{member.membershipType}</td>
                        <td>{new Date(member.joinDate).toLocaleDateString()}</td>
                        <td>{new Date(member.expiryDate).toLocaleDateString()}</td>
                        <td><span className={`status-pill status-${member.status}`}>{member.status}</span></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <div className="pagination">
                  <span>{report.pagination.total} report record{report.pagination.total === 1 ? '' : 's'}</span>
                  <div className="pagination-controls">
                    <button className="button button-pagination" type="button" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1) }}>Previous</button>
                    <span>Page {page} of {Math.max(1, report.pagination.totalPages)}</span>
                    <button className="button button-pagination" type="button" disabled={page >= report.pagination.totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1) }}>Next</button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export default ReportsPage
