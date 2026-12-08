import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Filler, Tooltip, Legend)
ChartJS.defaults.font.family = "'Inter Variable', system-ui, sans-serif"

const reduced =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
if (reduced) ChartJS.defaults.animation = false

export const tooltip = {
  backgroundColor: 'rgba(5, 11, 7, 0.95)',
  borderColor: 'rgba(255,255,255,0.15)',
  borderWidth: 1,
  titleColor: '#fff',
  bodyColor: '#ffd23f',
  padding: 10,
  cornerRadius: 12,
}
export const tick = { color: 'rgba(255,255,255,0.55)' }
export const gridLine = { color: 'rgba(255,255,255,0.08)' }
