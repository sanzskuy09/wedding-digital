export default function retiredRsvp(_req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.status(410).json({ error: 'Buka tautan undangan terbaru untuk mengirim RSVP.' })
}
