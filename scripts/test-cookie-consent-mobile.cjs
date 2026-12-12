const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync('components/cookie-consent.tsx','utf8')
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
function mount(pathname) {
  const storage=new Map(), listeners=new Map(), effects=[], slots=[];let cursor=0, events=0
  const window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:()=>{},dispatchEvent:event=>{events++;listeners.get(event.type)?.(event)}}
  const helperExports={}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/cookie-consent.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:helperExports,window})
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
for(const pathname of ['/descopera','/dashboard/calendar','/signup']){
 const app=mount(pathname)
 if(pathname==='/signup'){assert.equal(app.tree,null);app.open();app.tree=app.render()}
 assert.equal(app.tree.portal,true);assert.equal(app.tree.target,app.body)
 const button=app.nodes(app.tree).find(n=>n.type==='button'&&n.props.children==='Salvează alegerea')
 assert.ok(button);button.props.onClick();assert.equal(app.render(),null)
 const consent=JSON.parse(app.storage.get(app.helperExports.COOKIE_CONSENT_KEY))
 assert.equal(consent.version,3);assert.equal(consent.essential,true);assert.equal(consent.googleAnalytics,false);assert.equal(app.events(),1)
 app.open();assert.ok(app.render().portal)
 const reject=app.nodes(app.render()).find(n=>n.type==='button'&&n.props.children==='Fără opționale');reject.props.onClick()
 assert.equal(app.render(),null);assert.equal(app.events(),2)
}
const css=fs.readFileSync('app/globals.css','utf8').split('/* Cookie choices are an overlay')[1]
assert.ok(css.includes('100dvh'))
assert.ok(css.includes('touch-action: manipulation'))
assert.ok(css.includes('overflow: auto'))
assert.ok(css.includes('min-height: 44px'))
assert.ok(css.includes('font-size: 16px'))
assert.ok(!/maximumScale|userScalable|viewport.*setAttribute|location.reload/.test(source),'consent must not reset browser zoom or reload')
console.log('PASS: actual cookie component saves/rejects once, keeps optional consent off, reopens on all routes, portals outside page transforms, and protects mobile sizing without disabling pinch zoom.')
