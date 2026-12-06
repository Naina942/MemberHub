import { useEffect, useState } from 'react'
import { Download, FileText, Trash2, Upload } from 'lucide-react'
import api from '../api/client'
import { downloadFile } from '../utils/downloadFile'

function DocumentsPage() {
  const [members, setMembers] = useState([])
  const [memberSearch, setMemberSearch] = useState('')
  const [memberId, setMemberId] = useState('')
  const [category, setCategory] = useState('document')
  const [file, setFile] = useState(null)
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.get('/members', {
      params: { page: 1, limit: 100, search: memberSearch || undefined },
    })
      .then(({ data }) => {
        if (!active) return
        setMembers(data.data.members)
        if (data.data.members.length === 0) setDocuments([])
        setMemberId((current) => {
          if (data.data.members.length === 0) return ''
          return data.data.members.some((member) => member._id === current)
            ? current
            : data.data.members[0]._id
        })
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load members.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [memberSearch])

  useEffect(() => {
    if (!memberId) return undefined
    let active = true
    api.get(`/documents/members/${memberId}`)
      .then(({ data }) => {
        if (active) setDocuments(data.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load member documents.')
      })
    return () => { active = false }
  }, [memberId])

  async function uploadDocument(event) {
    event.preventDefault()
    if (!memberId || !file) return
    const form = event.currentTarget
    setBusyId('upload')
    setError('')
    setNotice('')
    const formData = new FormData()
    formData.append('category', category)
    formData.append('file', file)
    try {
      const { data } = await api.post(`/documents/members/${memberId}`, formData)
      setDocuments((current) => [data.data, ...current])
      setFile(null)
      form.reset()
      setNotice('Document uploaded successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not upload this file.')
    } finally {
      setBusyId('')
    }
  }

  async function downloadDocument(document) {
    setBusyId(document.id)
    setError('')
    try {
      await downloadFile(`/documents/${document.id}/download`, document.originalName)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not download this document.')
    } finally {
      setBusyId('')
    }
  }

  async function deleteDocument(document) {
    if (!window.confirm(`Delete ${document.originalName}? This cannot be undone.`)) return
    setBusyId(document.id)
    setError('')
    setNotice('')
    try {
      await api.delete(`/documents/${document.id}`)
      setDocuments((current) => current.filter((item) => item.id !== document.id))
      setNotice('Document deleted successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not delete this document.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div><span className="eyebrow">MEMBER FILES</span><h1>Documents</h1><p className="page-subtitle">Securely manage member profile images and supporting documents.</p></div>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      <form className="panel document-upload-form" onSubmit={uploadDocument}>
        <label className="field">
          <span>Find a member</span>
          <input
            type="search"
            value={memberSearch}
            placeholder="Search name, email or membership ID"
            onChange={(event) => { setLoading(true); setMemberSearch(event.target.value) }}
          />
        </label>
        <label className="field">
          <span>Member</span>
          <select value={memberId} onChange={(event) => setMemberId(event.target.value)} disabled={loading || members.length === 0} required>
            {members.length === 0 && <option value="">No members available</option>}
            {members.map((member) => <option value={member._id} key={member._id}>{member.fullName} · {member.membershipId}</option>)}
          </select>
        </label>
        <label className="field">
          <span>File category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="document">Membership document</option>
            <option value="profile-image">Profile image</option>
          </select>
        </label>
        <label className="field">
          <span>Choose file</span>
          <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx" onChange={(event) => setFile(event.target.files?.[0] || null)} required />
          <small>JPG, PNG, WEBP, PDF, DOC, or DOCX · 10 MB maximum</small>
        </label>
        <button className="button button-primary" type="submit" disabled={!memberId || !file || busyId !== ''}>
          <Upload size={16} /> {busyId === 'upload' ? 'Uploading…' : 'Upload file'}
        </button>
      </form>
      <section className="panel">
        <div className="panel-heading"><div><h2>Uploaded files</h2><p>Files are visible only to authenticated administrators.</p></div></div>
        {documents.length === 0 ? (
          <div className="table-state"><FileText size={22} /> No files uploaded for this member.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>File</th><th>Category</th><th>Size</th><th>Uploaded</th><th>Actions</th></tr></thead>
              <tbody>{documents.map((document) => (
                <tr key={document.id}>
                  <td>{document.originalName}<span className="table-subtext">{document.mimeType}</span></td>
                  <td>{document.category === 'profile-image' ? 'Profile image' : 'Membership document'}</td>
                  <td>{(document.size / 1024).toFixed(1)} KB</td>
                  <td>{new Date(document.createdAt).toLocaleDateString()}</td>
                  <td><div className="table-actions">
                    <button className="icon-button" type="button" aria-label={`Download ${document.originalName}`} disabled={busyId === document.id} onClick={() => downloadDocument(document)}><Download size={16} /></button>
                    <button className="icon-button danger-icon" type="button" aria-label={`Delete ${document.originalName}`} disabled={busyId === document.id} onClick={() => deleteDocument(document)}><Trash2 size={16} /></button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default DocumentsPage
