import { Link } from 'react-router-dom'

function NotFoundPage() {
  return (
    <main className="not-found-page">
      <span className="eyebrow">404 · PAGE NOT FOUND</span>
      <h1>We can’t find that page</h1>
      <p>The page may have moved or the address may be incorrect.</p>
      <Link to="/" className="button button-primary">Return to dashboard</Link>
    </main>
  )
}

export default NotFoundPage
