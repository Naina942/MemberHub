import { useState } from 'react'
import {
  LayoutDashboard,
  LogOut,
  Menu,
  BellRing,
  FileBadge,
  FileText,
  BarChart3,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'

const navigation = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/members', label: 'Members', icon: UsersRound },
  { to: '/renewals', label: 'Renewals', icon: RefreshCw },
  { to: '/certificates', label: 'Certificates', icon: FileBadge },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/profile', label: 'Admin profile', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function AppLayout({ children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [memberSearch, setMemberSearch] = useState('')

  function submitSearch(event) {
    event.preventDefault()
    const query = memberSearch.trim()
    if (query) navigate(`/members?search=${encodeURIComponent(query)}`)
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <span className="brand-mark"><ShieldCheck size={20} /></span>
          <span>Member<span className="brand-accent">Hub</span></span>
          <button
            type="button"
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="sidebar-section-label">Workspace</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `side-link${isActive ? ' side-link-active' : ''}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Icon size={19} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="help-dot" />
            <div>
              <strong>Workspace status</strong>
              <span>Connected and secure</span>
            </div>
          </div>
          <div className="sidebar-user">
            <div className="avatar">{user?.name?.slice(0, 1).toUpperCase() || 'A'}</div>
            <div className="sidebar-user-copy">
              <strong>{user?.name || 'Administrator'}</strong>
              <span>Administrator</span>
            </div>
            <button type="button" className="icon-button logout-button" onClick={logout} aria-label="Log out">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumb">MemberHub <span>/</span> Admin workspace</div>
          <form className="topbar-search" role="search" onSubmit={submitSearch}>
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search members"
              placeholder="Search members"
              value={memberSearch}
              onChange={(event) => setMemberSearch(event.target.value)}
            />
          </form>
          <div className="topbar-right">
            <Link className="icon-button topbar-notifications" to="/renewals" aria-label="View renewals" title="View renewals">
              <BellRing size={17} />
            </Link>
            <div className="topbar-greeting">
              <span>Signed in as</span>
              <strong>{user?.name || 'Administrator'}</strong>
            </div>
            <details className="profile-menu">
              <summary className="avatar avatar-small" aria-label="Open profile menu">
                {user?.name?.slice(0, 1).toUpperCase() || 'A'}
              </summary>
              <div className="profile-menu-panel">
                <Link to="/profile">Admin profile</Link>
                <Link to="/settings">Settings</Link>
                <button type="button" onClick={logout}><LogOut size={15} /> Log out</button>
              </div>
            </details>
          </div>
        </header>
        <main className="page-content">{children}</main>
      </div>
    </div>
  )
}

export default AppLayout
