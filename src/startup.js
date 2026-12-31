// Startup animation: stripes, chevrons, then the logo assembles. Plays once per launch.
export function playStartup() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  const c = document.createElement('canvas')
  const w = window.innerWidth, h = window.innerHeight, r = window.devicePixelRatio || 1
  c.width = w * r
  c.height = h * r
  c.setAttribute('aria-hidden', 'true')
  c.style.cssText = `position:fixed;inset:0;width:${w}px;height:${h}px;z-index:9999;background:#0a0a0a;transition:opacity .25s`
  document.body.appendChild(c)
  const d = c.getContext('2d')
  d.scale(r, r)
  const layers = [[[50,70,86,80,50,96,14,80], .35, 45], [[50,52,78,63,50,75,22,63], .65, 45], [[50,3,67,46,50,58,33,46], 1, -60]]
  const poly = (p, x, y, k) => {
    d.beginPath()
    for (let i = 0; i < p.length; i += 2) d.lineTo(x + p[i] * k, y + p[i + 1] * k)
    d.fill()
  }
  let start
  const frame = (now) => {
    start = start || now
    const t = (now - start) / 1000
    d.fillStyle = '#0a0a0a'
    d.fillRect(0, 0, w, h)
    if (t < 0.5) {
      d.fillStyle = '#f5f5f5'
      for (let i = 0; i < 8; i++) {
        const p = (t - i * 0.02) / 0.36
        if (p > 0 && p < 1) d.fillRect(-w + 2 * w * p, (i * h) / 8, w, h / 8 + 1)
      }
    } else if (t < 1.05) {
      for (let i = 0; i < 9; i++) {
        const y = h + i * 130 - ((t - 0.5) / 0.55) * (h + 650)
        const g = 70 + (i % 3) * 85
        d.strokeStyle = `rgb(${g},${g},${g})`
        d.lineWidth = i % 2 ? 6 : 34
        d.beginPath()
        d.moveTo(-20, y + 120)
        d.lineTo(w / 2, y)
        d.lineTo(w + 20, y + 120)
        d.stroke()
      }
    } else {
      layers.forEach(([p, o, dy], i) => {
        const q = Math.max(0, Math.min(1, (t - 1.05 - i * 0.18) / 0.28))
        d.fillStyle = `rgba(245,245,245,${o * q})`
        poly(p, w / 2 - 100, h / 2 - 100 + dy * (1 - q) ** 3, 2)
      })
      const flash = Math.max(0, 1 - Math.abs(t - 1.85) / 0.15) * 0.3
      d.fillStyle = `rgba(255,255,255,${flash})`
      d.fillRect(0, 0, w, h)
    }
    if (t < 2.4) requestAnimationFrame(frame)
    else {
      c.style.opacity = '0'
      setTimeout(() => c.remove(), 260)
    }
  }
  requestAnimationFrame(frame)
  return true
}
