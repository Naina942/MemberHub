import { useEffect, useState } from 'react'
import { Download, FileBadge, Printer, RefreshCw } from 'lucide-react'
import api from '../api/client'
import { downloadFile } from '../utils/downloadFile'

function CertificatesPage() {
  const [members, setMembers] = useState([])
  const [memberSearch, setMemberSearch] = useState('')
  const [memberId, setMemberId] = useState('')
  const [certificates, setCertificates] = useState([])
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
        if (data.data.members.length === 0) setCertificates([])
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
    api.get(`/certificates/members/${memberId}`)
      .then(({ data }) => {
        if (active) setCertificates(data.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load certificates.')
      })
    return () => { active = false }
  }, [memberId])

  async function generateCertificate() {
    if (!memberId) return
    setBusyId('generate')
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/certificates/members/${memberId}`)
      setCertificates((current) => [data.data, ...current])
      const emailStatus = data.data.email?.status
      setNotice(emailStatus === 'sent'
        ? 'Certificate generated and notification email sent.'
        : emailStatus === 'not_configured'
          ? 'Certificate generated. Email delivery is not configured.'
          : emailStatus === 'disabled'
            ? 'Certificate generated. Email notifications are disabled in workspace settings.'
          : 'Certificate generated. Notification email could not be delivered.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not generate the certificate.')
    } finally {
      setBusyId('')
    }
  }

  async function regenerate(certificate) {
    setBusyId(certificate._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/certificates/${certificate._id}/regenerate`)
      setCertificates((current) => current.map((item) => item._id === certificate._id ? data.data : item))
      setNotice('Certificate regenerated successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not regenerate this certificate.')
    } finally {
      setBusyId('')
    }
  }

  async function download(certificate) {
    setBusyId(certificate._id)
    setError('')
    try {
      await downloadFile(`/certificates/${certificate._id}/download`, `${certificate.certificateNumber}.pdf`)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not download this certificate.')
    } finally {
      setBusyId('')
    }
  }

  async function printCertificate(certificate) {
    setBusyId(certificate._id)
    setError('')
    try {
      const { data } = await api.get(`/certificates/${certificate._id}/download`, {
        responseType: 'blob',
      })
      const objectUrl = URL.createObjectURL(data)
      const printWindow = window.open(objectUrl, '_blank')
      if (!printWindow) {
        URL.revokeObjectURL(objectUrl)
        throw new Error('Allow pop-ups to open the certificate for printing.')
      }
      printWindow.addEventListener('beforeunload', () => URL.revokeObjectURL(objectUrl), { once: true })
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not open this certificate for printing.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div><span className="eyebrow">MEMBERSHIP DOCUMENTS</span><h1>Certificates</h1><p className="page-subtitle">Generate, download, or regenerate member certificates.</p></div>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      <section className="panel feature-panel">
        <label className="field certificate-member-select">
          <span>Find a member</span>
          <input
            type="search"
            value={memberSearch}
            placeholder="Search name, email or membership ID"
            onChange={(event) => { setLoading(true); setMemberSearch(event.target.value) }}
          />
        </label>
        <label className="field certificate-member-select">
          <span>Select member</span>
          <select value={memberId} onChange={(event) => setMemberId(event.target.value)} disabled={loading || members.length === 0}>
            {members.length === 0 && <option value="">No members available</option>}
            {members.map((member) => <option value={member._id} key={member._id}>{member.fullName} · {member.membershipId}</option>)}
          </select>
        </label>
        <button className="button button-primary" type="button" onClick={generateCertificate} disabled={!memberId || busyId !== ''}>
          <FileBadge size={17} /> {busyId === 'generate' ? 'Generating…' : 'Generate certificate'}
        </button>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Generated certificates</h2><p>Certificates are linked to the selected member.</p></div></div>
        {certificates.length === 0 ? (
          <div className="table-state">No certificates for this member yet.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Certificate number</th><th>Issue date</th><th>Expiry date</th><th>Actions</th></tr></thead>
              <tbody>{certificates.map((certificate) => (
                <tr key={certificate._id}>
                  <td className="mono-cell">{certificate.certificateNumber}</td>
                  <td>{new Date(certificate.issueDate).toLocaleDateString()}</td>
                  <td>{new Date(certificate.expiryDate).toLocaleDateString()}</td>
                  <td><div className="table-actions">
                    <button className="button button-small button-secondary" type="button" disabled={busyId === certificate._id} onClick={() => download(certificate)}><Download size={14} /> Download</button>
                    <button className="icon-button" type="button" aria-label={`Print ${certificate.certificateNumber}`} disabled={busyId === certificate._id} onClick={() => printCertificate(certificate)}><Printer size={15} /></button>
                    <button className="icon-button" type="button" aria-label={`Regenerate ${certificate.certificateNumber}`} disabled={busyId !== ''} onClick={() => regenerate(certificate)}><RefreshCw size={15} /></button>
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

export default CertificatesPage
