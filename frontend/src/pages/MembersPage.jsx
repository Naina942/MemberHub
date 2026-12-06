import { useEffect, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  RotateCw,
  Search,
  Trash2,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../api/client'

const PAGE_SIZE = 10
const membershipTypes = ['Basic', 'Silver', 'Gold', 'Premium']

function MembersPage() {
  const [searchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState(searchParams.get('status') || '')
  const [membershipType, setMembershipType] = useState('')
  const [page, setPage] = useState(1)
  const [members, setMembers] = useState([])
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    api.get('/members', {
        params: {
          page,
          limit: PAGE_SIZE,
          search: search || undefined,
          status: status || undefined,
          membershipType: membershipType || undefined,
        },
      })
      .then(({ data }) => {
        if (!active) return
        setMembers(data.data.members)
        setPagination(data.data.pagination)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load members.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [membershipType, page, refresh, search, status])

  function submitSearch(event) {
    event.preventDefault()
    if (searchInput.trim() !== search) setLoading(true)
    setPage(1)
    setSearch(searchInput.trim())
  }

  async function deleteMember(member) {
    const confirmed = window.confirm(`Delete ${member.fullName}? This cannot be undone.`)
    if (!confirmed) return

    setNotice('')
    try {
      await api.delete(`/members/${member._id}`)
      setNotice(`${member.fullName} was deleted.`)
      setLoading(true)
      setRefresh((value) => value + 1)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not delete this member.')
    }
  }

  function updateFilter(setter, value) {
    setLoading(true)
    setter(value)
    setPage(1)
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div>
          <span className="eyebrow">MEMBERSHIP DIRECTORY</span>
          <h1>Members</h1>
          <p className="page-subtitle">Manage your member records and membership status.</p>
        </div>
        <Link className="button button-primary" to="/members/new"><Plus size={18} /> Add member</Link>
      </div>

      <section className="panel member-list-panel">
        <div className="member-toolbar">
          <form className="search-form" onSubmit={submitSearch}>
            <Search size={18} />
            <input
              aria-label="Search members"
              placeholder="Search name, email or membership ID"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            {searchInput && (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                onClick={() => { setLoading(true); setSearchInput(''); setSearch(''); setPage(1) }}
              >
                ×
              </button>
            )}
          </form>
          <div className="filter-controls">
            <select aria-label="Filter by status" value={status} onChange={(event) => updateFilter(setStatus, event.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="pending">Pending</option>
            </select>
            <select
              aria-label="Filter by membership type"
              value={membershipType}
              onChange={(event) => updateFilter(setMembershipType, event.target.value)}
            >
              <option value="">All types</option>
              {membershipTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
            <button type="button" className="icon-button refresh-button" aria-label="Refresh members" onClick={() => { setLoading(true); setRefresh((value) => value + 1) }}>
              <RotateCw size={17} />
            </button>
          </div>
        </div>

        {notice && <div className="inline-notice" role="status">{notice}</div>}
        {error && <div className="inline-error" role="alert">{error}</div>}

        {loading ? (
          <div className="table-state">Loading members…</div>
        ) : members.length === 0 ? (
          <div className="table-state table-empty-state">
            <span className="empty-icon"><Search size={21} /></span>
            <strong>No members found</strong>
            <span>Try changing your search or filters, or add a new member.</span>
            <Link className="button button-secondary" to="/members/new"><Plus size={16} /> Add member</Link>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Member</th><th>Membership ID</th><th>Type</th><th>Joined</th><th>Expires</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member._id}>
                      <td>
                        <div className="member-cell">
                          <span className="table-avatar">{member.fullName.slice(0, 1).toUpperCase()}</span>
                          <div><strong>{member.fullName}</strong><span>{member.email}</span></div>
                        </div>
                      </td>
                      <td className="mono-cell">{member.membershipId}</td>
                      <td>{member.membershipType}</td>
                      <td>{new Date(member.joinDate).toLocaleDateString()}</td>
                      <td>{new Date(member.expiryDate).toLocaleDateString()}</td>
                      <td><span className={`status-pill status-${member.status}`}>{member.status}</span></td>
                      <td>
                        <div className="table-actions">
                          <Link className="icon-button" to={`/members/${member._id}`} title="View member" aria-label={`View ${member.fullName}`}>
                            <Eye size={16} />
                          </Link>
                          <Link className="icon-button" to={`/members/${member._id}/edit`} title="Edit member" aria-label={`Edit ${member.fullName}`}>
                            <span className="edit-glyph">✎</span>
                          </Link>
                          <button className="icon-button danger-icon" type="button" title="Delete member" aria-label={`Delete ${member.fullName}`} onClick={() => deleteMember(member)}>
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>
                Showing {pagination.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}
                –{Math.min(page * PAGE_SIZE, pagination.total)} of {pagination.total}
              </span>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="button button-pagination"
                  disabled={page <= 1}
                  onClick={() => { setLoading(true); setPage((value) => Math.max(1, value - 1)) }}
                >
                  <ChevronLeft size={16} /> Previous
                </button>
                <span>Page {page} of {Math.max(1, pagination.totalPages)}</span>
                <button
                  type="button"
                  className="button button-pagination"
                  disabled={page >= pagination.totalPages}
                  onClick={() => { setLoading(true); setPage((value) => value + 1) }}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

export default MembersPage
