const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync('components/cookie-consent.tsx','utf8')
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
function mount(pathname, saved) {
  const storage=new Map(), listeners=new Map(), effects=[], slots=[];let cursor=0, events=0
  const window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:()=>{},dispatchEvent:event=>{events++;listeners.get(event.type)?.(event)}}
  const helperExports={}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/cookie-consent.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:helperExports,window})
  if (saved) storage.set(helperExports.COOKIE_CONSENT_KEY, JSON.stringify(saved))
  const jsx=(type,props)=>({type,props})
  const react={useState:initial=>{const i=cursor++; if(!(i in slots))slots[i]=initial;return [slots[i],v=>slots[i]=v]},useEffect:fn=>{effects.push(fn)}}
  const exports={},body={tagName:'BODY'}
  vm.runInNewContext(code,{exports,window,document:{body},localStorage:window.localStorage,CustomEvent:class {constructor(type,options){this.type=type;this.detail=options?.detail}},require:name=>{
    if(name==='react')return react
    if(name==='react/jsx-runtime')return {jsx,jsxs:jsx}
    if(name==='react-dom')return {createPortal:(children,target)=>({portal:true,children,target})}
    if(name==='next/navigation')return {usePathname:()=>pathname}
    if(name==='next/link')return {default:'a'}
    if(name==='lucide-react')return {Cookie:'svg',Settings2:'svg',X:'svg'}
    if(name==='@/lib/cookie-consent')return helperExports
    throw new Error(name)
  }})
  function render(){cursor=0;return exports.default()}
  function nodes(node){if(!node)return[];return [node,...(node.portal?nodes(node.children):[].concat(node.props?.children??[]).flatMap(nodes))]}
  let tree=render();effects.splice(0).forEach(fn=>fn());tree=render()
  return {render,nodes,tree,body,storage,helperExports,events:()=>events,open:()=>listeners.get(helperExports.COOKIE_PREFERENCES_OPEN_EVENT)?.()}
}
function click(app, label) {
  const button = app.nodes(app.render()).find(n => n.type === 'button' && (
    n.props['aria-label'] === label || app.nodes(n).some(child => typeof child === 'string' && child.trim() === label)
  ))
  assert.ok(button, label)
  button.props.onClick()
}
const choices = app => app.nodes(app.render()).filter(n => n.type === 'input' && n.props.type === 'checkbox')
const saved = app => JSON.parse(app.storage.get(app.helperExports.COOKIE_CONSENT_KEY))
const optional = consent => [consent.functional, consent.analytics, consent.googleAnalytics, consent.marketing, consent.googleAds]
const none = [false, false, false, false, false]

for (const pathname of ['/descopera', '/dashboard/calendar', '/superadmin', '/signup']) {
  const app = mount(pathname)
  if (pathname === '/signup') {
    assert.equal(app.tree, null)
    app.open()
  } else {
    assert.equal(choices(app).length, 0)
    assert.ok(app.nodes(app.tree).some(n => n.type === 'a' && n.props.href === '/legal/cookies'))
    click(app, 'Opțiuni')
  }
  assert.equal(app.render().portal, true)
  assert.equal(app.render().target, app.body)
  assert.deepEqual(choices(app).map(input => input.props.checked), none)
  assert.equal(app.events(), 0)
  assert.equal(app.storage.size, 0)
  choices(app)[2].props.onChange({ target: { checked: true } })
  click(app, 'Salvează')
  assert.equal(app.render(), null)
  const consent = saved(app)
  assert.equal(consent.version, 3)
  assert.equal(consent.essential, true)
  assert.deepEqual(optional(consent), [false, false, true, false, false])
  assert.equal(app.events(), 1)
  assert.equal(mount(pathname, consent).tree, null)
  app.open()
  assert.deepEqual(choices(app).map(input => input.props.checked), optional(consent))
  click(app, 'Doar necesare')
  assert.equal(app.render(), null)
  assert.deepEqual(optional(saved(app)), none)
  assert.equal(app.events(), 2)
}

const first = mount('/descopera')
click(first, 'Doar necesare')
assert.deepEqual(optional(saved(first)), none)
assert.equal(first.events(), 1)
assert.equal(first.render(), null)

const closed = mount('/descopera')
click(closed, 'Închide')
assert.equal(closed.render(), null)
assert.equal(closed.storage.size, 0)
assert.equal(closed.events(), 0)

const legacy = mount('/descopera', { version: 3, essential: true, functional: true, analytics: true, marketing: false })
click(legacy, 'Închide')
assert.deepEqual(optional(saved(legacy)), [true, true, false, false, false])
assert.equal(legacy.events(), 1)

// Visitors who answered before Google ads existed are asked once more, and
// closing keeps every earlier choice while leaving ads off.
const beforeAds = mount('/descopera', { version: 3, essential: true, functional: true, analytics: false, googleAnalytics: true, marketing: false })
assert.notEqual(beforeAds.tree, null)
click(beforeAds, 'Închide')
assert.deepEqual(optional(saved(beforeAds)), [true, false, true, false, false])

const css=fs.readFileSync('app/globals.css','utf8').split('/* Cookie choices are an overlay')[1]
assert.ok(css.includes('100dvh'))
assert.ok(css.includes('touch-action: manipulation'))
assert.ok(css.includes('overflow: auto'))
assert.ok(css.includes('min-height: 44px'))
assert.ok(css.includes('font-size: 16px'))
assert.ok(!/maximumScale|userScalable|viewport.*setAttribute|location.reload/.test(source),'consent must not reset browser zoom or reload')
console.log('PASS: actual cookie component saves/rejects once, keeps optional consent off, reopens on all routes, portals outside page transforms, and protects mobile sizing without disabling pinch zoom.')
