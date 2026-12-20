import QRCode from 'qrcode/lib/browser.js'
import { AppError, D1Store, text } from './store.mjs'
import assets from '../.sites-build/assets.mjs'
import sampleEventIds from './sample-event-ids.json' with {type:'json'}

const security = {
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})
const tokenFrom=value=>{
  let token=text(value,2048)
  if (/^https?:\/\//.test(token)) { try { token=new URL(token).searchParams.get('ticket')||'' } catch { token='' } }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) throw new AppError(400,'TICKET_CODE','Geli koodhka saxda ah.')
  return token.toLowerCase()
}
async function authorize(request,secret) {
  const supplied=request.headers.get('Authorization')?.replace(/^Bearer /,'')||''
  // Compare fixed-size digests without leaking the first differing character.
  const encode=s=>new TextEncoder().encode(s)
  const a=new Uint8Array(await crypto.subtle.digest('SHA-256',encode(supplied)))
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',encode(secret||'')))
  let difference=0; for(let i=0;i<a.length;i++) difference|=a[i]^b[i]
  if (!secret || difference) throw new AppError(401,'UNAUTHORIZED','Koodhka maamulka sax ma aha.')
}
async function body(request) {
  if (Number(request.headers.get('Content-Length'))>12288) throw new AppError(400,'VALIDATION','Xogtu way badan tahay.')
  const reader=request.body?.getReader()
  if (!reader) return {}
  let length=0,parts=[]
  while (true) {
    const {value,done}=await reader.read(); if(done) break
    length+=value.byteLength
    if(length>12288) { await reader.cancel(); throw new AppError(400,'VALIDATION','Xogtu way badan tahay.') }
    parts.push(value)
  }
  const data=new Uint8Array(length); let offset=0
  for(const part of parts) { data.set(part,offset);offset+=part.length }
  try { const parsed=JSON.parse(new TextDecoder().decode(data)||'{}'); if(!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw new Error(); return parsed }
  catch { throw new AppError(400,'VALIDATION','Geli xog sax ah.') }
}
async function throttle(request,db) {
  const ip=request.headers.get('CF-Connecting-IP')||'unknown'
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip))
  const key=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')+':'+Math.floor(Date.now()/3600000)
  const result=await db.batch([
    db.prepare('DELETE FROM request_limits WHERE expires<?').bind(Date.now()),
    db.prepare('INSERT INTO request_limits(key,hits,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=hits+1 RETURNING hits').bind(key,Date.now()+3600000)
  ])
  if(result[1].results[0].hits>60) throw new AppError(429,'RATE_LIMIT','Codsiyo badan. Fadlan sug.')
}
async function route(request,env) {
  const url=new URL(request.url),path=url.pathname,method=request.method
  if(!path.startsWith('/api/')) {
    if(method!=='GET' && method!=='HEAD') return new Response('Method not allowed',{status:405})
    const asset=assets[path] || (path==='/' || !path.split('/').pop().includes('.') ? assets['/index.html'] : null)
    if(!asset) return new Response('Not found',{status:404})
    const bytes=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0))
    return new Response(method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Cache-Control':path.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache'}})
  }
  if(method==='GET' && path==='/api/health') return json({status:'ok',name:'ka-qaybgal',database:'d1'})  if(!['GET','HEAD','OPTIONS'].includes(method)) {    const origin=request.headers.get('Origin')    if((origin && origin!==url.origin) || request.headers.get('Sec-Fetch-Site')==='cross-site') throw new AppError(403,'FORBIDDEN','Codsigan lama oggola.')  }
  const demo=false
  const owner=request.headers.get('oai-authenticated-user-id') && request.headers.get('oai-authenticated-user-email')?.toLowerCase()===env.OWNER_EMAIL?.toLowerCase()
  if(!env.DB) throw new Error('Database binding unavailable')
  const store=new D1Store(env.DB)
  if(path.startsWith('/api/admin/') && !owner) throw new AppError(401,'UNAUTHORIZED','Gal akoonka qabanqaabiyaha.')
  if(!['GET','HEAD'].includes(method)) await throttle(request,env.DB)
  if(method==='GET' && path==='/api/config') return json({demo,adminConfigured:!!env.OWNER_EMAIL,authMode:'chatgpt'})
  if(method==='GET' && path==='/api/events') return json(await store.listEvents())
  let match
  if(method==='GET' && (match=path.match(/^\/api\/events\/([^/]+)$/))) return json(await store.event(match[1]))
  if(method==='POST' && (match=path.match(/^\/api\/events\/([^/]+)\/registrations$/))) return json(await store.register(match[1],await body(request),demo),201)
  if(method==='GET' && (match=path.match(/^\/api\/tickets\/([^/]+)$/))) return json(await store.ticket(tokenFrom(match[1])))
  if(method==='POST' && (match=path.match(/^\/api\/tickets\/([^/]+)\/cancel$/))) return json(await store.cancel(tokenFrom(match[1])))
  if(method==='GET' && (match=path.match(/^\/api\/tickets\/([^/]+)\/qr.svg$/))) {
    const ticket=await store.ticket(tokenFrom(match[1]))
    const origin=env.PUBLIC_URL||url.origin
    const svg=await QRCode.toString(origin.replace(/\/$/,'')+'/?ticket='+ticket.token+'#tickets',{type:'svg',margin:2,width:240,errorCorrectionLevel:'M'})
    return new Response(svg,{headers:{'Content-Type':'image/svg+xml','Cache-Control':'no-store'}})
  }
  if(method==='GET' && path==='/api/admin/session') return json({authenticated:true,demo})
  if(method==='POST' && path==='/api/admin/events') return json(await store.createEvent(await body(request)),201)
  if(method==='POST' && path==='/api/internal/remove-samples' && env.MAINTENANCE_TOKEN) {
    await authorize(request,env.MAINTENANCE_TOKEN)
    const placeholders=sampleEventIds.map(()=>'?').join(',')
    const result=await env.DB.batch([
      env.DB.prepare('DELETE FROM registrations WHERE event_id IN ('+placeholders+')').bind(...sampleEventIds),
      env.DB.prepare('DELETE FROM events WHERE id IN ('+placeholders+')').bind(...sampleEventIds)
    ])
    return json({removedRegistrations:result[0].meta.changes,removedEvents:result[1].meta.changes})
  }
  if(method==='GET' && (match=path.match(/^\/api\/admin\/events\/([^/]+)\/attendees$/))) return json(await store.attendees(match[1]))
  if(method==='PATCH' && (match=path.match(/^\/api\/admin\/events\/([^/]+)\/capacity$/))) return json(await store.updateCapacity(match[1],(await body(request)).capacity))
  if(method==='POST' && path==='/api/admin/check-in') { const data=await body(request);return json(await store.checkIn(tokenFrom(data.code),data.eventId)) }
  if(method==='GET' && (match=path.match(/^\/api\/admin\/events\/([^/]+)\/export.csv$/))) {
    const rows=await store.attendees(match[1])
    const safe=v=>'"'+(/^[=+\-@\t\r]/.test(v)?"'":'')+v.replaceAll('"','""')+'"'
    const csv=['Name,Email,Status,Checked in at',...rows.map(r=>[r.name,r.email,r.status,r.checkedInAt||''].map(safe).join(','))].join('\r\n')
    return new Response('\uFEFF'+csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ka-qaybgal-attendees.csv"','Cache-Control':'no-store'}})
  }
  throw new AppError(404,'NOT_FOUND','Waddadan lama helin.')
}
export default {
  async fetch(request,env) {
    let response
    try { response=await route(request,env) }
    catch(error) {
      if(error instanceof AppError) response=json({code:error.code,message:error.message},error.status)
      else { console.error('API operation failed');response=json({code:'INTERNAL',message:'Cilad ayaa dhacday. Fadlan isku day mar kale.'},500) }
    }
    for(const [key,value] of Object.entries(security)) response.headers.set(key,value)
    return response
  }
}
