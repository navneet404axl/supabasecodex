import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { FloorLayout } from './components/FloorLayout'
import { TraderPage } from './pages/TraderPage'
import './index.css'

function Placeholder({ title }: { title: string }) {
  return (
    <FloorLayout>
      <h1 className="display-heading">{title}</h1>
      <Link className="mt-6 inline-block text-sm font-bold text-yes hover:underline" to="/">
        Back to trader view
      </Link>
    </FloorLayout>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<TraderPage />} />
        <Route path="/screen" element={<Placeholder title="Projector view" />} />
        <Route path="/admin" element={<Placeholder title="Host controls" />} />
        <Route path="*" element={<Placeholder title="Page not found" />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
