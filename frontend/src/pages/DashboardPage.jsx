import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Clock3,
  UsersRound,
  UserRoundCheck,
  UserRoundX,
  UserRoundPlus,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '../api/client'

const numberFormat = new Intl.NumberFormat()

function StatCard({ label, value, note, icon: Icon, tone }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon stat-icon-${tone}`}><Icon size={20} /></div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{numberFormat.format(value || 0)}</div>
      <div className="stat-note">{note}</div>
    </article>
  )
}

function GrowthChart({ points }) {
  const max = Math.max(1, ...points.map((point) => point.count))
  const coordinates = points.map((point, index) => {
    const x = points.length > 1 ? 12 + (index / (points.length - 1)) * 376 : 200
    const y = 116 - (point.count / max) * 96
    return `${x},${y}`
  }).join(' ')

  return (
    <div className="growth-chart">
      <svg viewBox="0 0 400 132" role="img" aria-label="Monthly member growth">
        <line x1="12" y1="116" x2="388" y2="116" className="chart-axis" />
        <line x1="12" y1="68" x2="388" y2="68" className="chart-gridline" />
        <line x1="12" y1="20" x2="388" y2="20" className="chart-gridline" />
        {points.length > 1 && <polyline points={coordinates} className="growth-line" />}
        {points.map((point, index) => {
          const x = points.length > 1 ? 12 + (index / (points.length - 1)) * 376 : 200
          const y = 116 - (point.count / max) * 96
          return <circle key={point.month} cx={x} cy={y} r="3.5" className="growth-point" />
        })}
      </svg>
      <div className="chart-labels">
        {points.map((point) => <span key={point.month}>{point.label}</span>)}
      </div>
    </div>
  )
}

function DashboardPage() {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    api.get('/dashboard/stats')
      .then(({ data }) => {
        if (active) setStats(data.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load dashboard data.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reload])

  function retryLoadingStats() {
    setError('')
    setLoading(true)
    setReload((value) => value + 1)
  }

  if (loading) return <div className="page-loading">Loading your dashboard…</div>
  if (error) {
    return (
      <div className="page-state page-state-error">
        <h2>Dashboard unavailable</h2>
        <p>{error}</p>
        <button className="button button-secondary" type="button" onClick={retryLoadingStats}>Try again</button>
      </div>
    )
  }

  const active = stats.activeMembers || 0
  const expired = stats.expiredMembers || 0
  const statusTotal = active + expired
  const activeShare = statusTotal ? (active / statusTotal) * 100 : 0
  const maxTypeCount = Math.max(1, ...stats.membershipTypeDistribution.map((item) => item.count))

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div>
          <span className="eyebrow">OVERVIEW</span>
          <h1>Dashboard</h1>
          <p className="page-subtitle">A live view of your membership community.</p>
        </div>
        <Link className="button button-primary" to="/members/new">
          <UserRoundPlus size={17} /> Add member
        </Link>
      </div>

      <section className="stats-grid" aria-label="Membership statistics">
        <StatCard label="Total members" value={stats.totalMembers} note="All registered members" icon={UsersRound} tone="violet" />
        <StatCard label="Active members" value={stats.activeMembers} note="Currently active memberships" icon={UserRoundCheck} tone="green" />
        <StatCard label="Expired memberships" value={stats.expiredMembers} note="Require renewal" icon={UserRoundX} tone="rose" />
        <StatCard label="Pending members" value={stats.pendingMembers} note="Awaiting activation" icon={Clock3} tone="amber" />
      </section>

      <section className="dashboard-grid">
        <article className="panel growth-panel">
          <div className="panel-heading">
            <div><h2>Membership growth</h2><p>New members over the last 12 months</p></div>
            <span className="panel-icon"><ArrowUpRight size={17} /></span>
          </div>
          <GrowthChart points={stats.membershipGrowth} />
        </article>
        <article className="panel status-panel">
          <div className="panel-heading">
            <div><h2>Membership health</h2><p>Active vs expired</p></div>
          </div>
          <div
            className="status-donut"
            style={{ '--active-share': `${activeShare}%` }}
            role="img"
            aria-label={`${active} active, ${expired} expired memberships`}
          >
            <div className="status-donut-center">
              <strong>{numberFormat.format(statusTotal)}</strong>
              <span>tracked</span>
            </div>
          </div>
          <div className="status-legend">
            <span><i className="legend-dot legend-active" /> Active <strong>{numberFormat.format(active)}</strong></span>
            <span><i className="legend-dot legend-expired" /> Expired <strong>{numberFormat.format(expired)}</strong></span>
          </div>
        </article>
      </section>

      <section className="dashboard-grid dashboard-grid-bottom">
        <article className="panel">
          <div className="panel-heading">
            <div><h2>Membership types</h2><p>Current member distribution</p></div>
          </div>
          {stats.membershipTypeDistribution.length === 0 ? (
            <div className="chart-empty">Membership type data will appear here.</div>
          ) : (
            <div className="type-chart">
              {stats.membershipTypeDistribution.map((item) => (
                <div className="type-chart-row" key={item.type}>
                  <div className="type-chart-label"><span>{item.type}</span><strong>{item.count}</strong></div>
                  <div className="type-chart-track">
                    <span style={{ width: `${(item.count / maxTypeCount) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
        <article className="panel expiring-panel">
          <div className="expiring-icon"><Clock3 size={21} /></div>
          <span className="eyebrow">NEXT 30 DAYS</span>
          <div className="expiring-count">{numberFormat.format(stats.expiringSoon || 0)}</div>
          <h2>Memberships expiring soon</h2>
          <p>Reach out to members before their access expires.</p>
          <Link to="/members?status=active" className="text-link">View active members <ArrowUpRight size={15} /></Link>
        </article>
      </section>

      <section className="panel recent-panel">
        <div className="panel-heading">
          <div><h2>Recently added</h2><p>Your newest members</p></div>
          <Link to="/members" className="text-link">View all <ArrowUpRight size={15} /></Link>
        </div>
        {stats.recentlyAdded.length === 0 ? (
          <div className="table-empty">No members yet. Add your first member to get started.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Member</th><th>Membership ID</th><th>Type</th><th>Status</th><th>Joined</th></tr></thead>
              <tbody>
                {stats.recentlyAdded.map((member) => (
                  <tr key={member._id}>
                    <td><div className="member-cell"><span className="table-avatar">{member.fullName.slice(0, 1).toUpperCase()}</span><div><strong>{member.fullName}</strong><span>{member.email}</span></div></div></td>
                    <td className="mono-cell">{member.membershipId}</td>
                    <td>{member.membershipType}</td>
                    <td><span className={`status-pill status-${member.status}`}>{member.status}</span></td>
                    <td>{new Date(member.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel recent-panel">
        <div className="panel-heading">
          <div><h2>Upcoming renewals</h2><p>Active memberships expiring in the next 30 days</p></div>
          <Link to="/renewals" className="text-link">View renewals <ArrowUpRight size={15} /></Link>
        </div>
        {stats.upcomingRenewals.length === 0 ? (
          <div className="table-state">No active memberships are expiring in the next 30 days.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Member</th><th>Membership ID</th><th>Type</th><th>Expiry date</th></tr></thead>
              <tbody>{stats.upcomingRenewals.map((member) => (
                <tr key={member._id}>
                  <td><Link className="table-member-link" to={`/members/${member._id}`}>{member.fullName}</Link></td>
                  <td className="mono-cell">{member.membershipId}</td>
                  <td>{member.membershipType}</td>
                  <td>{new Date(member.expiryDate).toLocaleDateString()}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel quick-actions-panel">
        <div className="panel-heading"><div><h2>Quick actions</h2><p>Common membership management tasks</p></div></div>
        <div className="quick-actions">
          <Link className="button button-primary" to="/members/add">Add member</Link>
          <Link className="button button-secondary" to="/renewals">Review renewals</Link>
          <Link className="button button-secondary" to="/reports">Open reports</Link>
        </div>
      </section>
    </div>
  )
}

export default DashboardPage
