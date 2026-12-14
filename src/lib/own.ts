import { HOME } from '../../shared/config.ts'

/** On a restaurant's own web address the page names that restaurant, and "/" is its website. */
export const OWN = document.querySelector<HTMLMetaElement>('meta[name="restaurant"]')?.content || null
const ours = [new URL(HOME).hostname, 'localhost', '127.0.0.1'].includes(location.hostname) || location.hostname.endsWith('.vercel.app')
/** Where "Powered by" goes. On a restaurant's own address "/" would lead back to the restaurant. Only its front page names the restaurant, so the address decides. */
export const MAKER = OWN || !ours ? HOME : '/'
