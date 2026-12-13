import { btn, icon, esc, avatar, roleName, form, input, empty, stamp } from './ui.js'

const newPass = () =>
  input(
    'Nova lozinka',
    'password',
    '',
    'password',
    'minlength="8" maxlength="128" required autocomplete="new-password" placeholder="Najmanje 8 znakova"',
  ) +
  input(
    'Ponovi novu lozinku',
    'repeat',
    '',
    'password',
    'minlength="8" maxlength="128" required autocomplete="new-password"',
  )
export const logo = '<img src="/spl.png" width="100" height="52" alt="SPL Projects">'
export function entry(first, install = '') {
  const fields = first
    ? newPass()
    : input(
        'Nadimak',
        'username',
        '',
        'text',
        'required autocomplete="username" maxlength="32" autocapitalize="off" spellcheck="false"',
      ) +
      `<div class="passfield">${input('Lozinka', 'password', '', 'password', 'required autocomplete="current-password" maxlength="128"')}${btn('reveal', icon('Eye', 20), 'reveal', '', 'Prikaži lozinku')}</div>`
  return `<main class="entry"><div class="loginbox">${logo}
 <h1>${first ? 'Postavi novu lozinku' : 'Portal zaposlenika'}</h1>
 <p class="muted">${first ? 'Potvrdi postojeću lozinku ili odaberi novu.' : 'Prijavi se svojim nadimkom i lozinkom.'}</p>
 <form data-action="${first ? 'password' : 'login'}">${fields}<p class="error" role="alert"></p><button class="btn primary" type="submit">${first ? 'Spremi i nastavi' : 'Prijavi se'}</button></form>
 ${first ? btn('logout', 'Odjava', 'btn') : '<small>Nadimak i početnu lozinku dobivaš od direktora ili administratora.</small>'}
 ${first ? '' : install}</div><div class="construction" aria-hidden="true"></div></main>`
}
export const passwordDialog = () => [
  'Promijeni lozinku',
  form(
    'password',
    input('Trenutna lozinka', 'current', '', 'password', 'required autocomplete="current-password"') +
      newPass(),
  ),
]

export function profile(db, install = '') {
  const list = db.preview
    ? `<hr><h3>Ogledni profili</h3><small>Pregled s ovlastima odabranog zaposlenika.</small>${db.profiles.map((p) => btn('preview', avatar(p) + `<div class="flex"><strong>${esc(p.name)}</strong><small>${roleName(p)} · ${esc(p.job)}</small></div>` + (p.id === db.me.id ? icon('Check') : ''), 'person full', p.id)).join('')}`
    : ''
  return `<div class="person">${avatar(db.me)}<div class="flex"><strong>${esc(db.me.name)}</strong><small>${roleName(db.me)}</small></div></div>
 ${!db.acting && db.me.id !== 'admin' ? `<div class="nick-self"><small>Nadimak za prijavu</small><strong>${esc(db.nickname || 'Zatraži nadimak od uprave')}</strong></div>` : ''}
 <div class="actions">${db.acting ? btn('preview', 'Povratak na administratora', 'btn primary', 'admin') : btn('passwordDialog', icon('KeyRound', 16) + ' Lozinka', 'btn subtle')}${btn('logout', icon('LogOut', 16) + ' Odjava', 'btn subtle')}</div>
 ${db.director || db.lead ? btn('nav', icon('NotebookPen', 16) + (db.director ? ' Svi dnevnici' : ' Moj dnevnik'), 'btn subtle', 'diary') : ''}${db.me.role === 'director' ? `<div class="actions">${btn('nav', 'Moj raspored', 'btn subtle', 'schedule')}${btn('nav', 'Moji sati', 'btn subtle', 'hours')}</div>` : ''}<div class="actions">${install}${db.download ? btn('downloadPanel', icon('Download', 16) + ' Preuzmi aplikaciju u ZIP-u', 'btn outline') : ''}</div>${list}`
}
export function notices(db) {
  const enabled =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  const controls = db.acting
    ? '<small>Za push obavijesti prijavi se vlastitim računom.</small>'
    : enabled
      ? `<div class="push-controls">${btn('subscribe', icon(db.subscribed ? 'BellOff' : 'BellRing', 17) + (db.subscribed ? ' Isključi push' : ' Uključi push obavijesti'), 'btn subtle')}${db.subscribed ? btn('testPush', 'Testiraj', 'btn subtle') : ''}</div>`
      : '<small>Za push koristi podržani preglednik preko HTTPS-a. Na iPhoneu prvo dodaj portal na početni zaslon.</small>'
  return (
    controls +
    `<p class="error" role="alert"></p>
 ${db.alerts.some((a) => !a.read) ? btn('read', icon('CheckCheck', 17) + ' Označi sve pročitanim', 'btn') : ''}
 ${db.alerts.map((a) => btn('notice', icon(a.read ? 'Check' : 'Bell', 18) + `<span class="flex"><strong>${esc(a.text)}</strong><small>${stamp(a.stamp)}</small></span>`, 'notification ' + (a.read ? '' : 'fresh'), a.id)).join('') || empty('Nema novih obavijesti.')}`
  )
}

export async function registerPush(db, request) {
  if (!db.subscribed) {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') throw new Error('Dopusti obavijesti u postavkama preglednika.')
  }
  await navigator.serviceWorker.register('/sw.js')
  const registration = await navigator.serviceWorker.ready
  const manager = registration.pushManager
  let sub = await manager.getSubscription()
  if (db.subscribed) {
    if (sub) await sub.unsubscribe()
    return request({ action: 'subscribe', sub: null })
  }
  if (sub) await sub.unsubscribe()
  const key = Uint8Array.from(atob(db.publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  )
  sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  return request({ action: 'subscribe', sub })
}
