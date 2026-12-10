import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { TraderPage } from './pages/TraderPage'
import './index.css'

function Placeholder({ title }: { title: string }) {
  return (
    <div>
      <h1 className="display-heading">{title}</h1>
      <Link className="mt-6 inline-block text-sm font-bold text-yes hover:underline" to="/">
        Back to trader view
      </Link>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 sm:px-10">
        <header className="floor-header flex h-20 shrink-0 items-center">
          <Link to="/" className="text-xl font-black tracking-tight uppercase">
            The Floor
          </Link>
        </header>
        <main className="flex flex-1 flex-col justify-center py-12">
          <Routes>
            <Route path="/" element={<TraderPage />} />
            <Route path="/screen" element={<Placeholder title="Projector view" />} />
            <Route path="/admin" element={<Placeholder title="Host controls" />} />
            <Route path="*" element={<Placeholder title="Page not found" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  </StrictMode>,
)
