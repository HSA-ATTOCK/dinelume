import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router'
import { MotionConfig } from 'motion/react'
import '@fontsource-variable/unbounded/index.css'
import '@fontsource-variable/onest/index.css'
import './base.css'
import { OWN } from './lib/own.ts'
import { Problem, Spinner, ToastHost } from './lib/ui.tsx'

const Landing = lazy(() => import('./site/Landing.tsx')), Account = lazy(() => import('./site/Account.tsx')), Demo = lazy(() => import('./site/Demo.tsx'))
const Book = lazy(() => import('./site/Book.tsx')), BookingPage = lazy(() => import('./site/BookingPage.tsx')), Platform = lazy(() => import('./site/Platform.tsx'))
const Forgot = lazy(() => import('./site/Password.tsx').then(m => ({ default: m.Forgot }))), Reset = lazy(() => import('./site/Password.tsx').then(m => ({ default: m.Reset })))
const Queue = lazy(() => import('./site/Queue.tsx')), Wait = lazy(() => import('./site/Queue.tsx').then(m => ({ default: m.Wait })))
const Order = lazy(() => import('./site/Order.tsx')), PickupPage = lazy(() => import('./site/Order.tsx').then(m => ({ default: m.PickupPage })))
const JoinCard = lazy(() => import('./site/Card.tsx')), CardPage = lazy(() => import('./site/Card.tsx').then(m => ({ default: m.CardPage })))
const Public = lazy(() => import('./site/Public.tsx')), Stop = lazy(() => import('./site/Stop.tsx'))
const Guest = lazy(() => import('./guest/Guest.tsx')), Staff = lazy(() => import('./staff/Staff.tsx'))

createRoot(document.getElementById('root')!).render(
  <StrictMode><MotionConfig reducedMotion="user"><ToastHost><BrowserRouter><Suspense fallback={<div style={{ height: '100dvh' }}><Spinner /></div>}><Routes>
    <Route path="/" element={OWN ? <Public own={OWN} /> : <Landing />} />
    <Route path="/login" element={<Account key="in" mode="login" />} />
    <Route path="/signup" element={<Account key="up" mode="signup" />} />
    <Route path="/forgot" element={<Forgot />} />
    <Route path="/reset" element={<Reset />} />
    <Route path="/demo" element={<Demo />} />
    <Route path="/r/:slug" element={<Public />} />
    <Route path="/book/:slug" element={<Book />} />
    <Route path="/booking/:code" element={<BookingPage />} />
    <Route path="/queue/:slug" element={<Queue />} />
    <Route path="/wait/:code" element={<Wait />} />
    <Route path="/order/:slug" element={<Order />} />
    <Route path="/pickup/:code" element={<PickupPage />} />
    <Route path="/card/:slug" element={<JoinCard />} />
    <Route path="/c/:card" element={<CardPage />} />
    <Route path="/t/:qr" element={<Guest />} />
    <Route path="/stop/:token" element={<Stop />} />
    <Route path="/app/*" element={<Staff />} />
    <Route path="/admin" element={<Platform />} />
    <Route path="/platform" element={<Navigate to="/admin" replace />} />
    <Route path="*" element={<Problem title="This page does not exist" text="The link may be old or mistyped."><Link className="btn btn-main" to="/">Go to the home page</Link></Problem>} />
  </Routes></Suspense></BrowserRouter></ToastHost></MotionConfig></StrictMode>,
)
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}))
