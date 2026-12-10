import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { FloorLayout } from './components/FloorLayout'
import { TraderPage } from './pages/TraderPage'
import './index.css'

const ProjectorPage = lazy(() => import('./pages/ProjectorPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))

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
        <Route path="/screen" element={
          <Suspense fallback={<p className="grid h-dvh place-items-center" role="status">Loading projector…</p>}>
            <ProjectorPage />
          </Suspense>
        } />
        <Route path="/admin" element={
          <Suspense fallback={<FloorLayout><p role="status">Loading host controls…</p></FloorLayout>}>
            <AdminPage />
          </Suspense>
        } />
        <Route path="*" element={<Placeholder title="Page not found" />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
