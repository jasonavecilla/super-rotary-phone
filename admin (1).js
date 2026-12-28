// Admin API: kailangan ang ADMIN_PASSWORD (Vercel Environment Variable) sa bawat request.
import { neon } from '@neondatabase/serverless'
import { createHash, timingSafeEqual } from 'node:crypto'

const hash = v => createHash('sha256').update(String(v)).digest()
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function makeHandler(connect) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method !== 'POST') return res.status(405).json({ ok: false })
    const secret = process.env.ADMIN_PASSWORD || ''
    const body = req.body || {}
    if (secret.length < 12) return res.status(500).json({ ok: false, error: 'Lagyan ng ADMIN_PASSWORD (12 characters pataas) sa Vercel.' })
    if (!timingSafeEqual(hash(body.password || ''), hash(secret))) {
      await new Promise(done => setTimeout(done, 1500)) // pampabagal sa panghuhula
      return res.status(401).json({ ok: false, error: 'Mali ang password.' })
    }
    try {
      const sql = connect()
      if (body.action === 'add') {
        const [title, kind, period, story] = [text(body.title, 150), text(body.kind, 40), text(body.period, 40), text(body.body, 3000)]
        if (!title || !kind || !period || !story) return res.status(400).json({ ok: false, error: 'Kumpletuhin ang lahat ng field.' })
        await sql`insert into posts (title, kind, period, body, is_current) values (${title}, ${kind}, ${period}, ${story}, ${body.is_current === true})`
      } else if (body.action === 'delete') {
        await sql`delete from posts where id = ${Number(body.id) || 0}`
      } else if (body.action === 'add_item') {
        const site = body.site === 'portfolio' ? 'portfolio' : 'startup'
        const kind = body.kind === 'bubble' ? 'bubble' : 'image'
        const label = text(body.label, 60)
        const src = kind === 'image' ? String(body.src || '') : null
        const okSrc = kind === 'bubble' || (src.length < 700000 && /^(data:image\/(jpeg|png|webp);base64,|https:\/\/|\/img\/)/.test(src))
        if (!label || !okSrc) return res.status(400).json({ ok: false, error: 'Kulang o masyadong malaki ang laman.' })
        await sql`insert into showcase (site, kind, src, label) values (${site}, ${kind}, ${src}, ${label})`
      } else if (body.action === 'delete_item') {
        await sql`delete from showcase where id = ${Number(body.id) || 0}`
      } else if (body.action === 'set_content') {
        const key = String(body.key || ''), value = text(body.value, /^(training|certificates|skills|education|testimonials)$/.test(key) ? 3000 : 600)
        if (!/^(system_(badge|title|text)|app_(badge|text)|soon_(title|badge|text)|training|certificates|skills|education|testimonials)$/.test(key)) return res.status(400).json({ ok: false, error: 'Hindi kilalang text.' })
        if (value) await sql`insert into content (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value`
        else await sql`delete from content where key = ${key}`
      } else if (body.action !== 'list') {
        return res.status(400).json({ ok: false, error: 'Hindi kilalang action.' })
      }
      const posts = await sql`select id, title, kind, period, is_current from posts order by created_at desc, id asc`
      let messages = []
      try { messages = await sql`select name, email, message, source, created_at from messages order by id desc limit 50` } catch { /* wala pang messages table */ }
      let items = []
      try { items = await sql`select id, site, kind, src, label from showcase order by site, id` } catch { /* wala pang showcase table */ }
      let content = []
      try { content = await sql`select key, value from content` } catch { /* wala pang content table */ }
      return res.status(200).json({ ok: true, posts, messages, items, content })
    } catch (error) {
      console.error(error)
      return res.status(500).json({ ok: false, error: 'Database error. Tingnan ang DATABASE_URL at blog.sql.' })
    }
  }
}

export default makeHandler(() => neon(process.env.DATABASE_URL))
