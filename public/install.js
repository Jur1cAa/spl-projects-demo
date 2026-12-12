import { btn, icon } from './ui.js'

let deferred
const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  deferred = event
})
window.addEventListener('appinstalled', () => {
  deferred = undefined
  document.querySelectorAll('[data-do=install]').forEach((x) => x.remove())
})
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {})
}
export function installButton() {
  return installed() ? '' : btn('install', icon('Download', 16) + ' Instaliraj aplikaciju', 'btn subtle')
}
export async function install(openDialog, toast) {
  if (installed()) return toast('Aplikacija je već instalirana.')
  if (deferred) {
    const choice = deferred
    deferred = undefined
    try {
      await choice.prompt()
      if ((await choice.userChoice).outcome === 'accepted') toast('Instalacija je pokrenuta.')
      return
    } catch {}
  }
  const ios =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const android =
    '<p><b>Android</b><br>Otvori portal u Chromeu. U izborniku ⋮ odaberi „Dodaj na početni zaslon”, zatim „Instaliraj”.</p>'
  const apple =
    '<p><b>iPhone i iPad</b><br>Otvori portal u Safariju. Dodirni Dijeli, zatim „Dodaj na početni zaslon”. Ako se ponudi, uključi otvaranje kao web-aplikacije.</p>'
  openDialog(
    'Instaliraj SPL Projects',
    `<div class="install-help">${!window.isSecureContext ? '<p>Za instalaciju je potrebna sigurna HTTPS veza.</p>' : ''}${ios ? apple + android : android + apple}<p>Ako si otvorio poveznicu iz poruke, prvo je otvori u samom pregledniku. Nakon instalacije prijavi se i preko zvonca uključi push obavijesti.</p></div>`,
  )
}
export const downloadPanel = () =>
  `<div class="install-help"><p>Kompletan portal, upute za Render i Oracle Cloud, instalacija putem Dockera i provjere. Podaci korisnika i lozinke nisu u paketu.</p><a class="btn primary" href="/spl-portal.zip" download="SPL-Projects-Update.zip">${icon('Download', 18)} Preuzmi ZIP aplikacije</a><small>Raspakiraj ZIP i otvori NADOGRADNJA.md.</small></div>`
